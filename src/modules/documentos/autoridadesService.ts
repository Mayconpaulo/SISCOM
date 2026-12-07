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
  AUTORIDADES_LIMITS,
  AutoridadeConfig,
  AutoridadeEntry,
  DEFAULT_AUTORIDADES_CONFIG,
  DEFAULT_AUTORIDADES_ENTRIES,
} from './autoridadesData';

const CONFIG_COLLECTION = 'autoridades_config';
const CONFIG_DOC_ID = 'main';
const ENTRIES_COLLECTION = 'autoridades_entries';
const MAX_BATCH_OPS = 420;

export interface AutoridadesActor {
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

function generateEntryId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 8);
  return `aut_${ts}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function buildConfigPayload(
  actor: AutoridadesActor,
  config: Pick<AutoridadeConfig, 'title' | 'subtitle' | 'initialized'>
) {
  const title =
    clampString(config.title, AUTORIDADES_LIMITS.TITLE_MAX) || DEFAULT_AUTORIDADES_CONFIG.title;
  const subtitle = clampString(config.subtitle, AUTORIDADES_LIMITS.SUBTITLE_MAX);
  const actorName = clampString(actor.displayName || 'Usuário', 80) || 'Usuário';

  return {
    id: CONFIG_DOC_ID,
    title,
    subtitle,
    initialized: Boolean(config.initialized),
    sectionScope: 'siscom' as const,
    updatedByUid: actor.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  };
}

function buildEntryPayload(entry: AutoridadeEntry, actor: AutoridadesActor) {
  const category =
    clampString(entry.category, AUTORIDADES_LIMITS.CATEGORY_MAX) ||
    'Autoridades Civis, Judiciário e Segurança Pública';
  const rank = clampString(entry.rank, AUTORIDADES_LIMITS.RANK_MAX);
  const name = clampString(entry.name, AUTORIDADES_LIMITS.NAME_MAX);
  if (!name) {
    throw new Error('Informe o nome da autoridade.');
  }
  const role = clampString(entry.role, AUTORIDADES_LIMITS.ROLE_MAX);
  const actorName = clampString(actor.displayName || 'Usuário', 80) || 'Usuário';

  return {
    id: entry.id,
    category,
    rank,
    name,
    role,
    order: clampInt(
      entry.order,
      AUTORIDADES_LIMITS.MIN_ORDER,
      AUTORIDADES_LIMITS.MAX_ORDER,
      1
    ),
    sectionScope: 'siscom' as const,
    updatedByUid: actor.uid,
    updatedByName: actorName,
    updatedAt: serverTimestamp(),
  };
}

async function commitChunkedOperations(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
): Promise<void> {
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + MAX_BATCH_OPS);
    for (const applyOp of slice) {
      applyOp(batch);
    }
    await batch.commit();
  }
}

export function subscribeAutoridadesConfig(
  onData: (config: AutoridadeConfig | null) => void,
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
      onData(snap.data() as AutoridadeConfig);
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

export function subscribeAutoridadesEntries(
  onData: (entries: AutoridadeEntry[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, ENTRIES_COLLECTION),
    where('sectionScope', '==', 'siscom'),
    limit(400)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as AutoridadeEntry);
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

export async function saveAutoridadesConfig(params: {
  actor: AutoridadesActor;
  title: string;
  subtitle: string;
  initialized: boolean;
}): Promise<void> {
  const { actor, title, subtitle, initialized } = params;
  const payload = buildConfigPayload(actor, { title, subtitle, initialized });
  try {
    await setDoc(doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID), payload);
    void logActivity({
      module: 'documentos',
      action: 'update_autoridades_header',
      summary: `Atualizou o cabeçalho do documento Autoridades (${payload.title})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`);
  }
}

/**
 * Saves (adds or updates) a single authority.
 * If Firestore has not been initialized yet (zero writes on mount), seeds the 96 baseline entries
 * + this change atomically in a single batch and sets `autoridades_config/main.initialized = true`.
 */
export async function saveAutoridadeEntry(params: {
  actor: AutoridadesActor;
  entry: Omit<AutoridadeEntry, 'id' | 'sectionScope'> & { id?: string };
  currentConfig: Pick<AutoridadeConfig, 'title' | 'subtitle'>;
  currentVisibleEntries: readonly AutoridadeEntry[];
  isCloudInitialized: boolean;
}): Promise<string> {
  const { actor, currentConfig, currentVisibleEntries, isCloudInitialized } = params;
  const isEditing = Boolean(params.entry.id?.trim());
  const entryId = params.entry.id?.trim() || generateEntryId();

  const normalized: AutoridadeEntry = {
    id: entryId,
    category: params.entry.category,
    rank: params.entry.rank,
    name: params.entry.name,
    role: params.entry.role,
    order: params.entry.order,
    sectionScope: 'siscom',
  };

  try {
    if (!isCloudInitialized) {
      const mergedMap = new Map<string, AutoridadeEntry>();
      for (const base of currentVisibleEntries) {
        mergedMap.set(base.id, base);
      }
      mergedMap.set(entryId, normalized);

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) =>
          batch.set(
            doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID),
            buildConfigPayload(actor, {
              title: currentConfig.title,
              subtitle: currentConfig.subtitle,
              initialized: true,
            })
          ),
      ];

      for (const item of mergedMap.values()) {
        const payload = buildEntryPayload(item, actor);
        ops.push((batch) => batch.set(doc(db, ENTRIES_COLLECTION, item.id), payload));
      }

      await commitChunkedOperations(ops);
    } else {
      await setDoc(doc(db, ENTRIES_COLLECTION, entryId), buildEntryPayload(normalized, actor));
    }

    void logActivity({
      module: 'documentos',
      action: isEditing ? 'update_autoridade' : 'add_autoridade',
      summary: `${isEditing ? 'Atualizou' : 'Adicionou'} autoridade: ${normalized.name.trim()}`,
      detail: `${normalized.rank.trim()} · ${normalized.role.trim()}`.slice(0, 200),
    });

    return entryId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${ENTRIES_COLLECTION}/${entryId}`);
  }
}

export async function deleteAutoridadeEntry(params: {
  actor: AutoridadesActor;
  entry: AutoridadeEntry;
  currentConfig: Pick<AutoridadeConfig, 'title' | 'subtitle'>;
  currentVisibleEntries: readonly AutoridadeEntry[];
  isCloudInitialized: boolean;
}): Promise<void> {
  const { actor, entry, currentConfig, currentVisibleEntries, isCloudInitialized } = params;
  try {
    if (!isCloudInitialized) {
      const remaining = currentVisibleEntries.filter((item) => item.id !== entry.id);
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
        (batch) =>
          batch.set(
            doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID),
            buildConfigPayload(actor, {
              title: currentConfig.title,
              subtitle: currentConfig.subtitle,
              initialized: true,
            })
          ),
      ];

      for (const item of remaining) {
        const payload = buildEntryPayload(item, actor);
        ops.push((batch) => batch.set(doc(db, ENTRIES_COLLECTION, item.id), payload));
      }

      await commitChunkedOperations(ops);
    } else {
      await deleteDoc(doc(db, ENTRIES_COLLECTION, entry.id));
    }

    void logActivity({
      module: 'documentos',
      action: 'delete_autoridade',
      summary: `Removeu autoridade: ${entry.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${ENTRIES_COLLECTION}/${entry.id}`);
  }
}

export async function resetAutoridadesToDefaults(params: {
  actor: AutoridadesActor;
  existingCloudEntries: readonly AutoridadeEntry[];
}): Promise<void> {
  const { actor, existingCloudEntries } = params;
  try {
    const defaultIds = new Set(DEFAULT_AUTORIDADES_ENTRIES.map((e) => e.id));
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    for (const existing of existingCloudEntries) {
      if (!defaultIds.has(existing.id)) {
        ops.push((batch) => batch.delete(doc(db, ENTRIES_COLLECTION, existing.id)));
      }
    }

    ops.push((batch) =>
      batch.set(
        doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID),
        buildConfigPayload(actor, {
          title: DEFAULT_AUTORIDADES_CONFIG.title,
          subtitle: DEFAULT_AUTORIDADES_CONFIG.subtitle,
          initialized: true,
        })
      )
    );

    for (const entry of DEFAULT_AUTORIDADES_ENTRIES) {
      const payload = buildEntryPayload(entry, actor);
      ops.push((batch) => batch.set(doc(db, ENTRIES_COLLECTION, entry.id), payload));
    }

    await commitChunkedOperations(ops);
    void logActivity({
      module: 'documentos',
      action: 'reset_autoridades',
      summary: 'Restaurou a lista original de Autoridades (96 registros)',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, ENTRIES_COLLECTION);
  }
}
