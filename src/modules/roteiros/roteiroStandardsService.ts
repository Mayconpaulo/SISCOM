import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from '../../core/auth/firebase';
import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
import {
  CEREMONY_META,
  CeremonyKind,
  CustomRoteiroBox,
  RoteiroDocumentState,
  RoteiroOpeningData,
  buildLogicalRoteiroBoxes,
} from './roteirosTypes';

const SLOT_APRESENTACAO = '__SLOT_APRESENTACAO__';
const SLOT_DESPEDIDA = '__SLOT_DESPEDIDA__';

export interface RoteiroCeremonyStandard {
  standardKey: string;
  label: string;
  enabledCeremonies: CeremonyKind[];
  titleOverride: string;
  opening: RoteiroOpeningData;
  boxOrder: string[];
  apresentacaoSeparateBoxes: boolean;
  despedidaSeparateBoxes: boolean;
  despedidaIncludeTribute: boolean;
  promocaoHeaderTitle: string;
  promocaoSeparateBoxes: boolean;
  promocaoIncludeInsignia: boolean;
  promocaoIncludeReturn: boolean;
  includeSpeech: boolean;
  speechTextOverride: string;
  includeClosing: boolean;
  includeDoorGreetings: boolean;
  closingTextOverride: string;
  customBoxes: CustomRoteiroBox[];
  structuralBoxOverrides: Record<string, string>;
  fontFamily: string;
  fontSizePt: string;
  lineHeight: string;
  uppercaseMode: boolean;
  borderWidthPx: number;
  updatedAtMs: number;
}

const localStandardListeners = new Map<string, Set<() => void>>();

function getLocalVaultKey(uid: string): string {
  return `siscom_roteiro_standards_v1_${uid || 'local'}`;
}

function notifyLocalStandards(key: string): void {
  localStandardListeners.get(key)?.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore
    }
  });
}

function addLocalStandardListener(key: string, cb: () => void): () => void {
  let set = localStandardListeners.get(key);
  if (!set) {
    set = new Set();
    localStandardListeners.set(key, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
  };
}

function readLocalStandards(uid: string): Record<string, RoteiroCeremonyStandard> {
  try {
    const raw = getSecureVaultItem(getLocalVaultKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, RoteiroCeremonyStandard>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalStandards(
  uid: string,
  map: Record<string, RoteiroCeremonyStandard>
): void {
  const key = getLocalVaultKey(uid);
  try {
    setSecureVaultItem(key, JSON.stringify(map));
  } catch {
    // Ignore
  }
  notifyLocalStandards(key);
}

function toMillis(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    try {
      return (value as { toMillis: () => number }).toMillis();
    } catch {
      return Date.now();
    }
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return Date.now();
}

/**
 * Produces a deterministic, Firestore-safe document ID for any ceremony or combination
 * (e.g. "apresentacao", "despedida", "aniversariantes", "promocao", "aniversariantes__apresentacao").
 */
export function getRoteiroStandardKey(ceremonies: CeremonyKind[]): string {
  if (!ceremonies || ceremonies.length === 0) return 'geral';
  if (ceremonies.length === 1) return ceremonies[0];
  return [...ceremonies].sort().join('__');
}

export function getRoteiroStandardLabel(ceremonies: CeremonyKind[]): string {
  if (!ceremonies || ceremonies.length === 0) return 'Solenidade Geral';
  return ceremonies.map((c) => CEREMONY_META[c].fullLabel).join(' + ');
}

function isStructuralBoxId(boxId: string): boolean {
  return (
    boxId === 'opening' ||
    boxId === 'purpose' ||
    boxId === 'ceremony_apresentacao_destaque' ||
    boxId === 'speech' ||
    boxId === 'closing' ||
    boxId.startsWith('custom_')
  );
}

/**
 * Converts live box IDs into canonical template order tokens so person-specific IDs
 * (e.g. ceremony_apresentacao_apres_xyz) generalize cleanly to any future list of people.
 */
function canonicalizeBoxOrder(state: RoteiroDocumentState): string[] {
  const liveBoxes = buildLogicalRoteiroBoxes(state);
  const tokens: string[] = [];
  const seenSlots = new Set<string>();

  for (const box of liveBoxes) {
    if (
      box.id.startsWith('ceremony_apresentacao_') &&
      box.id !== 'ceremony_apresentacao_destaque'
    ) {
      if (!seenSlots.has(SLOT_APRESENTACAO)) {
        seenSlots.add(SLOT_APRESENTACAO);
        tokens.push(SLOT_APRESENTACAO);
      }
      continue;
    }
    if (box.id.startsWith('despedida_')) {
      if (!seenSlots.has(SLOT_DESPEDIDA)) {
        seenSlots.add(SLOT_DESPEDIDA);
        tokens.push(SLOT_DESPEDIDA);
      }
      continue;
    }
    tokens.push(box.id);
  }
  return tokens;
}

/**
 * Expands canonical standard boxOrder tokens back onto a concrete document state
 * containing the current military entries.
 */
function expandCanonicalBoxOrder(
  canonicalOrder: string[],
  targetState: RoteiroDocumentState
): string[] {
  if (!Array.isArray(canonicalOrder) || canonicalOrder.length === 0) return [];

  const naturalBoxes = buildLogicalRoteiroBoxes({
    ...targetState,
    boxOrder: [],
  });

  const hasDestaqueBox = naturalBoxes.some((b) => b.id === 'ceremony_apresentacao_destaque');
  const orderHasExplicitDestaque = canonicalOrder.includes('ceremony_apresentacao_destaque');

  const apresentacaoIds = naturalBoxes
    .filter(
      (b) =>
        b.id === 'ceremony_apresentacao' ||
        (b.id.startsWith('ceremony_apresentacao_') && b.id !== 'ceremony_apresentacao_destaque')
    )
    .map((b) => b.id);
  const despedidaIds = naturalBoxes
    .filter((b) => b.id === 'ceremony_despedida_empty' || b.id.startsWith('despedida_'))
    .map((b) => b.id);

  const expanded: string[] = [];
  for (const token of canonicalOrder) {
    if (token === SLOT_APRESENTACAO || token === 'ceremony_apresentacao') {
      if (hasDestaqueBox && !orderHasExplicitDestaque) {
        expanded.push('ceremony_apresentacao_destaque');
      }
      expanded.push(...apresentacaoIds);
    } else if (token === SLOT_DESPEDIDA || token === 'ceremony_despedida_empty') {
      expanded.push(...despedidaIds);
    } else {
      expanded.push(token);
    }
  }
  return expanded;
}

/**
 * Extracts ONLY structural configuration, box order, custom boxes, typography, and non-person
 * manual overrides from the current roteiro state — strictly excluding personal names/lists.
 */
export function extractStandardFromRoteiroState(
  state: RoteiroDocumentState
): RoteiroCeremonyStandard {
  const standardKey = getRoteiroStandardKey(state.enabledCeremonies);
  const structuralBoxOverrides: Record<string, string> = {};

  for (const [boxId, html] of Object.entries(state.manualBoxOverrides || {})) {
    if (isStructuralBoxId(boxId) && typeof html === 'string') {
      structuralBoxOverrides[boxId] = html;
    }
  }

  return {
    standardKey,
    label: getRoteiroStandardLabel(state.enabledCeremonies),
    enabledCeremonies: [...state.enabledCeremonies],
    titleOverride: state.titleOverride,
    opening: { ...state.opening },
    boxOrder: canonicalizeBoxOrder(state),
    apresentacaoSeparateBoxes: state.apresentacaoSeparateBoxes,
    despedidaSeparateBoxes: state.despedidaSeparateBoxes,
    despedidaIncludeTribute: state.despedidaIncludeTribute,
    promocaoHeaderTitle: state.promocaoHeaderTitle,
    promocaoSeparateBoxes: state.promocaoSeparateBoxes,
    promocaoIncludeInsignia: state.promocaoIncludeInsignia,
    promocaoIncludeReturn: state.promocaoIncludeReturn,
    includeSpeech: state.includeSpeech,
    speechTextOverride: state.speechTextOverride,
    includeClosing: state.includeClosing,
    includeDoorGreetings: state.includeDoorGreetings,
    closingTextOverride: state.closingTextOverride,
    customBoxes: (state.customBoxes || []).map((b) => ({ ...b })),
    structuralBoxOverrides,
    fontFamily: state.fontFamily,
    fontSizePt: state.fontSizePt,
    lineHeight: state.lineHeight,
    uppercaseMode: state.uppercaseMode,
    borderWidthPx: state.borderWidthPx,
    updatedAtMs: Date.now(),
  };
}

/**
 * Applies a saved ceremony standard onto the current roteiro state while preserving
 * all military lists (people's names, courses, bulletins, celebrants).
 */
export function applyStandardToRoteiroState(
  baseState: RoteiroDocumentState,
  standard: RoteiroCeremonyStandard
): RoteiroDocumentState {
  // Keep any person-specific overrides from baseState, replace structural overrides with standard's
  const nextOverrides: Record<string, string> = {};
  for (const [k, v] of Object.entries(baseState.manualBoxOverrides || {})) {
    if (!isStructuralBoxId(k)) {
      nextOverrides[k] = v;
    }
  }
  for (const [k, v] of Object.entries(standard.structuralBoxOverrides || {})) {
    if (isStructuralBoxId(k)) {
      nextOverrides[k] = v;
    }
  }

  const intermediate: RoteiroDocumentState = {
    ...baseState,
    titleOverride: standard.titleOverride,
    opening: { ...standard.opening },
    enabledCeremonies:
      standard.enabledCeremonies.length > 0
        ? [...standard.enabledCeremonies]
        : baseState.enabledCeremonies,
    apresentacaoSeparateBoxes: standard.apresentacaoSeparateBoxes,
    despedidaSeparateBoxes: standard.despedidaSeparateBoxes,
    despedidaIncludeTribute: standard.despedidaIncludeTribute,
    promocaoHeaderTitle: standard.promocaoHeaderTitle,
    promocaoSeparateBoxes: standard.promocaoSeparateBoxes,
    promocaoIncludeInsignia: standard.promocaoIncludeInsignia,
    promocaoIncludeReturn: standard.promocaoIncludeReturn,
    includeSpeech: standard.includeSpeech,
    speechTextOverride: standard.speechTextOverride,
    includeClosing: standard.includeClosing,
    includeDoorGreetings: standard.includeDoorGreetings,
    closingTextOverride: standard.closingTextOverride,
    customBoxes: (standard.customBoxes || []).map((b) => ({ ...b })),
    manualBoxOverrides: nextOverrides,
    fontFamily: standard.fontFamily,
    fontSizePt: standard.fontSizePt,
    lineHeight: standard.lineHeight,
    uppercaseMode: standard.uppercaseMode,
    borderWidthPx: standard.borderWidthPx,
    boxOrder: [],
  };

  return {
    ...intermediate,
    boxOrder: expandCanonicalBoxOrder(standard.boxOrder || [], intermediate),
  };
}

/**
 * Dual-layer subscription for per-ceremony updated standards.
 */
export function subscribeRoteiroStandards(
  uid: string | null | undefined,
  onChange: (standards: Record<string, RoteiroCeremonyStandard>) => void
): () => void {
  const effectiveUid = (uid || '').trim() || 'local';
  const vaultKey = getLocalVaultKey(effectiveUid);

  const emitLocal = () => {
    onChange(readLocalStandards(effectiveUid));
  };

  emitLocal();
  const unsubLocal = addLocalStandardListener(vaultKey, emitLocal);

  if (!uid || !uid.trim()) {
    return unsubLocal;
  }

  const unsubCloud = onSnapshot(
    query(collection(db, 'users', uid, 'roteiro_standards'), where('ownerUid', '==', uid)),
    (snap) => {
      const cloudMap: Record<string, RoteiroCeremonyStandard> = {};
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const standardJson = typeof d.standardJson === 'string' ? d.standardJson : '';
        if (!standardJson) return;
        try {
          const parsed = JSON.parse(standardJson) as RoteiroCeremonyStandard;
          if (parsed && typeof parsed.standardKey === 'string') {
            cloudMap[docSnap.id] = {
              ...parsed,
              standardKey: docSnap.id,
              updatedAtMs: toMillis(d.updatedAt),
            };
          }
        } catch {
          // Skip malformed
        }
      });
      try {
        setSecureVaultItem(vaultKey, JSON.stringify(cloudMap));
      } catch {
        // Ignore
      }
      onChange(cloudMap);
    },
    () => {
      // Silently stay on encrypted local vault if Firestore rules block or offline
    }
  );

  return () => {
    unsubLocal();
    unsubCloud();
  };
}

/**
 * Saves an explicit standard snapshot (used for updates and instant Undo restoration).
 */
export async function saveRoteiroStandardSnapshot(
  uid: string | null | undefined,
  standard: RoteiroCeremonyStandard
): Promise<RoteiroCeremonyStandard> {
  const effectiveUid = (uid || '').trim() || 'local';

  const current = readLocalStandards(effectiveUid);
  writeLocalStandards(effectiveUid, {
    ...current,
    [standard.standardKey]: standard,
  });

  if (uid && uid.trim()) {
    try {
      const standardJson = JSON.stringify(standard);
      await setDoc(doc(db, 'users', uid, 'roteiro_standards', standard.standardKey), {
        id: standard.standardKey,
        ownerUid: uid,
        label: standard.label.slice(0, 160),
        standardJson,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local encrypted save silently
    }
  }

  return standard;
}

/**
 * Overwrites (updates in place) the active standard for a ceremony type.
 */
export async function updateRoteiroStandardInPlace(
  uid: string | null | undefined,
  state: RoteiroDocumentState
): Promise<RoteiroCeremonyStandard> {
  const standard = extractStandardFromRoteiroState(state);
  return saveRoteiroStandardSnapshot(uid, standard);
}

/**
 * Deletes the customized standard for a ceremony key, reverting to SISCOM's factory default.
 */
export async function resetRoteiroStandardToFactory(
  uid: string | null | undefined,
  standardKey: string
): Promise<void> {
  const effectiveUid = (uid || '').trim() || 'local';
  const current = readLocalStandards(effectiveUid);
  if (standardKey in current) {
    const next = { ...current };
    delete next[standardKey];
    writeLocalStandards(effectiveUid, next);
  }

  if (uid && uid.trim()) {
    try {
      await deleteDoc(doc(db, 'users', uid, 'roteiro_standards', standardKey));
    } catch {
      // Keep local deletion silently
    }
  }
}
