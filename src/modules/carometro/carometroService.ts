import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../../core/auth/firebase';
import { logActivity } from '../../core/audit/activityLogger';
import {
  CAROMETRO_LIMITS,
  CarometroConfig,
  CarometroEntry,
  DEFAULT_CAROMETRO_CONFIG,
  DEFAULT_CAROMETRO_ENTRIES,
  stripBoldMarkers,
} from './carometroTypes';

const CONFIG_COLLECTION = 'carometro_config';
const CONFIG_DOC_ID = 'main';
const ENTRIES_COLLECTION = 'carometro_entries';

export interface CarometroActor {
  uid: string;
  displayName: string;
}

function clampString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizeImageSource(raw: string, maxLen: number): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 160 && /^\/assets\/[a-zA-Z0-9_./-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (
    trimmed.length <= maxLen &&
    (trimmed.startsWith('data:image/jpeg;base64,') ||
      trimmed.startsWith('data:image/png;base64,') ||
      trimmed.startsWith('data:image/webp;base64,'))
  ) {
    return trimmed;
  }
  throw new Error('Imagem inválida ou acima do limite suportado. Tente outro arquivo.');
}

function generateEntryId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 8);
  return `cmd_${ts}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function subscribeCarometroConfig(
  onData: (config: CarometroConfig | null) => void,
  onError?: (err: Error) => void
): () => void {
  const ref = doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as CarometroConfig);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
      try {
        handleFirestoreError(err, OperationType.GET, `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export function subscribeCarometroEntries(
  onData: (entries: CarometroEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, ENTRIES_COLLECTION),
    where('sectionScope', '==', 'siscom'),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as CarometroEntry);
      onData(list);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
      try {
        handleFirestoreError(err, OperationType.LIST, ENTRIES_COLLECTION);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export async function saveCarometroConfig(
  actor: CarometroActor,
  nextConfig: Pick<CarometroConfig, 'title' | 'leftEmblemUrl' | 'rightEmblemUrl'>
): Promise<void> {
  const title = clampString(nextConfig.title, CAROMETRO_LIMITS.TITLE_MAX) || DEFAULT_CAROMETRO_CONFIG.title;
  const leftEmblemUrl = sanitizeImageSource(nextConfig.leftEmblemUrl, CAROMETRO_LIMITS.EMBLEM_URL_MAX);
  const rightEmblemUrl = sanitizeImageSource(nextConfig.rightEmblemUrl, CAROMETRO_LIMITS.EMBLEM_URL_MAX);
  const actorName = clampString(actor.displayName || 'Usuário', 80) || 'Usuário';

  const payload = {
    id: CONFIG_DOC_ID,
    title,
    leftEmblemUrl,
    rightEmblemUrl,
    sectionScope: 'siscom' as const,
    updatedByUid: actor.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID), payload);
    void logActivity({
      module: 'carometro',
      action: 'update_header',
      summary: `Atualizou o cabeçalho do Carômetro (${title})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`);
  }
}

function buildEntryPayload(entry: CarometroEntry, actor: CarometroActor) {
  const name = clampString(entry.name, CAROMETRO_LIMITS.NAME_MAX);
  if (!name) {
    throw new Error('Informe o nome do comandante.');
  }
  const role = clampString(entry.role, CAROMETRO_LIMITS.ROLE_MAX);
  const photoUrl = sanitizeImageSource(entry.photoUrl, CAROMETRO_LIMITS.PHOTO_URL_MAX);
  const actorName = clampString(actor.displayName || 'Usuário', 80) || 'Usuário';

  return {
    id: entry.id,
    row: clampInt(entry.row, CAROMETRO_LIMITS.MIN_ROW, CAROMETRO_LIMITS.MAX_ROW, 1),
    order: clampInt(entry.order, CAROMETRO_LIMITS.MIN_ORDER, CAROMETRO_LIMITS.MAX_ORDER, 1),
    name,
    role,
    photoUrl,
    photoPositionY: clampInt(entry.photoPositionY ?? 18, 0, 100, 18),
    sectionScope: 'siscom' as const,
    updatedByUid: actor.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  };
}

/**
 * Persists a created or updated commander entry.
 * If Firestore has not been seeded yet (first edit), writes the baseline set + change atomically in one batch.
 */
export async function saveCarometroEntry(params: {
  actor: CarometroActor;
  entry: Omit<CarometroEntry, 'id' | 'sectionScope'> & { id?: string };
  currentVisibleEntries: readonly CarometroEntry[];
  hasCloudEntries: boolean;
}): Promise<string> {
  const { actor, currentVisibleEntries, hasCloudEntries } = params;
  const entryId = params.entry.id?.trim() || generateEntryId();
  const normalized: CarometroEntry = {
    id: entryId,
    row: params.entry.row,
    order: params.entry.order,
    name: params.entry.name,
    role: params.entry.role,
    photoUrl: params.entry.photoUrl,
    photoPositionY: params.entry.photoPositionY ?? 18,
    sectionScope: 'siscom',
  };

  try {
    if (!hasCloudEntries) {
      const batch = writeBatch(db);
      const mergedMap = new Map<string, CarometroEntry>();
      for (const base of currentVisibleEntries) {
        mergedMap.set(base.id, base);
      }
      mergedMap.set(entryId, normalized);
      for (const item of mergedMap.values()) {
        batch.set(doc(db, ENTRIES_COLLECTION, item.id), buildEntryPayload(item, actor));
      }
      await batch.commit();
    } else {
      await setDoc(doc(db, ENTRIES_COLLECTION, entryId), buildEntryPayload(normalized, actor));
    }

    void logActivity({
      module: 'carometro',
      action: params.entry.id ? 'update_commander' : 'add_commander',
      summary: `${params.entry.id ? 'Atualizou' : 'Adicionou'} ${stripBoldMarkers(normalized.name)} no Carômetro`,
      detail: normalized.role.slice(0, 140),
    });

    return entryId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${ENTRIES_COLLECTION}/${entryId}`);
  }
}

export async function deleteCarometroEntry(params: {
  actor: CarometroActor;
  entry: CarometroEntry;
  currentVisibleEntries: readonly CarometroEntry[];
  hasCloudEntries: boolean;
}): Promise<void> {
  const { actor, entry, currentVisibleEntries, hasCloudEntries } = params;
  try {
    if (!hasCloudEntries) {
      const batch = writeBatch(db);
      const remaining = currentVisibleEntries.filter((item) => item.id !== entry.id);
      for (const item of remaining) {
        batch.set(doc(db, ENTRIES_COLLECTION, item.id), buildEntryPayload(item, actor));
      }
      await batch.commit();
    } else {
      await deleteDoc(doc(db, ENTRIES_COLLECTION, entry.id));
    }

    void logActivity({
      module: 'carometro',
      action: 'delete_commander',
      summary: `Removeu ${stripBoldMarkers(entry.name)} do Carômetro`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${ENTRIES_COLLECTION}/${entry.id}`);
  }
}

export async function resetCarometroToDefaults(params: {
  actor: CarometroActor;
  existingCloudEntries: readonly CarometroEntry[];
}): Promise<void> {
  const { actor, existingCloudEntries } = params;
  const actorName = clampString(actor.displayName || 'Usuário', 80) || 'Usuário';

  try {
    const batch = writeBatch(db);
    const defaultIds = new Set(DEFAULT_CAROMETRO_ENTRIES.map((e) => e.id));

    for (const existing of existingCloudEntries) {
      if (!defaultIds.has(existing.id)) {
        batch.delete(doc(db, ENTRIES_COLLECTION, existing.id));
      }
    }

    batch.set(doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID), {
      id: CONFIG_DOC_ID,
      title: DEFAULT_CAROMETRO_CONFIG.title,
      leftEmblemUrl: DEFAULT_CAROMETRO_CONFIG.leftEmblemUrl,
      rightEmblemUrl: DEFAULT_CAROMETRO_CONFIG.rightEmblemUrl,
      sectionScope: 'siscom',
      updatedByUid: actor.uid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });

    for (const entry of DEFAULT_CAROMETRO_ENTRIES) {
      batch.set(doc(db, ENTRIES_COLLECTION, entry.id), buildEntryPayload(entry, actor));
    }

    await batch.commit();
    void logActivity({
      module: 'carometro',
      action: 'reset_defaults',
      summary: 'Restaurou o Carômetro para o modelo padrão',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ENTRIES_COLLECTION);
  }
}

/**
 * Compresses an uploaded portrait or emblem image client-side so it fits safely within Firestore limits
 * while preserving crisp print quality.
 */
export async function compressImageFileToDataUrl(
  file: File,
  options: {
    maxWidth: number;
    maxHeight: number;
    maxChars: number;
    preserveTransparency?: boolean;
  }
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler esta imagem.'));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error('Imagem vazia ou corrompida.');
    }

    let scale = Math.min(1, options.maxWidth / naturalW, options.maxHeight / naturalH);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Navegador sem suporte a processamento de imagem.');
    }

    const render = (targetScale: number, mime: string, quality?: number): string => {
      const w = Math.max(1, Math.round(naturalW * targetScale));
      const h = Math.max(1, Math.round(naturalH * targetScale));
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      if (mime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL(mime, quality);
    };

    if (options.preserveTransparency) {
      // Try WebP first (supports alpha + compact), fall back to PNG, shrinking slightly if needed
      for (let attempt = 0; attempt < 5; attempt++) {
        const s = scale * Math.pow(0.84, attempt);
        const webp = render(s, 'image/webp', 0.88 - attempt * 0.08);
        if (webp.startsWith('data:image/webp;base64,') && webp.length <= options.maxChars) {
          return webp;
        }
        const png = render(s, 'image/png');
        if (png.length <= options.maxChars) {
          return png;
        }
      }
    }

    // Portraits: crisp JPEG with white backdrop, stepping down quality/size until comfortably under maxChars
    const qualities = [0.86, 0.78, 0.7, 0.6, 0.5];
    for (let dimAttempt = 0; dimAttempt < 4; dimAttempt++) {
      const s = scale * Math.pow(0.82, dimAttempt);
      for (const q of qualities) {
        const dataUrl = render(s, 'image/jpeg', q);
        if (dataUrl.length <= options.maxChars) {
          return dataUrl;
        }
      }
    }

    throw new Error('Não foi possível comprimir esta imagem o suficiente. Use uma foto menor.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
