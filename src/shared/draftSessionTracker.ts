import type { ModuleKey } from '../core/auth/authService';
import {
  getSecureVaultItem,
  removeSecureVaultItem,
  setSecureVaultItem,
} from '../core/privacy/privacyVault';

export interface ModuleDraftMeta {
  moduleId: ModuleKey;
  updatedAt: number;
}

const DRAFT_META_PREFIX = 'siscom_draft_meta_v1:';
const DRAFT_RESUME_DISMISSED_PREFIX = 'siscom_draft_dismissed_v1:';
const MAX_DRAFT_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export const SISCOM_DRAFT_META_EVENT = 'siscom:draft-meta-changed';

export const MODULE_DRAFT_KEYS: Partial<Record<ModuleKey, readonly string[]>> = {
  prismas: ['siscom_prisma_state_v1', 'siscom_prisma_rancho_v1'],
  crachas: ['siscom_cracha_state_v2'],
  alteracao: ['siscom_alteracao_state_v2'],
  referencia: ['siscom_referencia_elogiosa_v1'],
  roteiros: ['siscom_roteiros_doc_v1'],
  documentos: ['siscom_documentos_vault_v1'],
  cartoes: [
    'siscom_cartoes_state_v1',
    'siscom_aniversario_state_v1',
    'siscom_pesames_state_v1',
  ],
  relatorio: ['siscom_relatorio_state_v1'],
};

const KEY_TO_MODULE = new Map<string, ModuleKey>();
for (const [modId, keys] of Object.entries(MODULE_DRAFT_KEYS) as Array<
  [ModuleKey, readonly string[]]
>) {
  for (const key of keys) {
    KEY_TO_MODULE.set(key, modId);
  }
}

function readDraftMetaMap(uid: string): Record<string, ModuleDraftMeta> {
  if (!uid || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(`${DRAFT_META_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ModuleDraftMeta>;
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const clean: Record<string, ModuleDraftMeta> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (
        v &&
        typeof v.moduleId === 'string' &&
        typeof v.updatedAt === 'number' &&
        now - v.updatedAt <= MAX_DRAFT_AGE_MS
      ) {
        clean[k] = v;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function writeDraftMetaMap(uid: string, map: Record<string, ModuleDraftMeta>): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${DRAFT_META_PREFIX}${uid}`, JSON.stringify(map));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SISCOM_DRAFT_META_EVENT));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function recordDraftMutationForKey(uid: string | null, storageKey: string): void {
  if (!uid) return;
  const moduleId = KEY_TO_MODULE.get(storageKey);
  if (!moduleId) return;

  const map = readDraftMetaMap(uid);
  const now = Date.now();
  const prev = map[moduleId];
  // Throttle metadata writes to avoid spamming localStorage on rapid typing
  if (prev && now - prev.updatedAt < 4000) return;

  map[moduleId] = { moduleId, updatedAt: now };
  writeDraftMetaMap(uid, map);

  // Clear home dismiss state when a brand new draft edit occurs
  try {
    localStorage.removeItem(`${DRAFT_RESUME_DISMISSED_PREFIX}${uid}`);
  } catch {
    // Ignore
  }
}

export function getModuleDraftMeta(uid: string | null, moduleId: ModuleKey): ModuleDraftMeta | null {
  if (!uid) return null;
  const keys = MODULE_DRAFT_KEYS[moduleId];
  if (!keys || keys.length === 0) return null;
  const hasAnyVaultData = keys.some((k) => Boolean(getSecureVaultItem(k)));
  if (!hasAnyVaultData) return null;

  const map = readDraftMetaMap(uid);
  return map[moduleId] ?? null;
}

export function getLatestDraftModule(
  uid: string | null,
  allowedModules: ReadonlySet<ModuleKey>
): ModuleDraftMeta | null {
  if (!uid) return null;
  const map = readDraftMetaMap(uid);
  const candidates = Object.values(map).filter((item) => {
    if (!allowedModules.has(item.moduleId)) return false;
    const keys = MODULE_DRAFT_KEYS[item.moduleId];
    return Boolean(keys && keys.some((k) => Boolean(getSecureVaultItem(k))));
  });
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.updatedAt - a.updatedAt);
  return candidates[0];
}

export function isHomeDraftBannerDismissed(uid: string | null, updatedAt: number): boolean {
  if (!uid || typeof localStorage === 'undefined') return false;
  try {
    const raw = localStorage.getItem(`${DRAFT_RESUME_DISMISSED_PREFIX}${uid}`);
    if (!raw) return false;
    return Number(raw) >= updatedAt;
  } catch {
    return false;
  }
}

export function dismissHomeDraftBanner(uid: string | null, updatedAt: number): void {
  if (!uid || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${DRAFT_RESUME_DISMISSED_PREFIX}${uid}`, String(updatedAt));
  } catch {
    // Ignore
  }
}

export function clearModuleDraftWithSnapshot(
  uid: string | null,
  moduleId: ModuleKey
): Record<string, string> {
  const keys = MODULE_DRAFT_KEYS[moduleId] ?? [];
  const snapshot: Record<string, string> = {};
  for (const key of keys) {
    const existing = getSecureVaultItem(key);
    if (existing !== null) {
      snapshot[key] = existing;
      removeSecureVaultItem(key);
    }
  }
  if (uid) {
    const map = readDraftMetaMap(uid);
    delete map[moduleId];
    writeDraftMetaMap(uid, map);
  }
  return snapshot;
}

export function restoreModuleDraftSnapshot(
  uid: string | null,
  moduleId: ModuleKey,
  snapshot: Record<string, string>
): void {
  for (const [key, value] of Object.entries(snapshot)) {
    setSecureVaultItem(key, value);
  }
  if (uid && Object.keys(snapshot).length > 0) {
    const map = readDraftMetaMap(uid);
    map[moduleId] = { moduleId, updatedAt: Date.now() };
    writeDraftMetaMap(uid, map);
  }
}

export function formatRelativeDraftTime(updatedAt: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - updatedAt) / 1000));
  if (diffSec < 45) return 'agora há pouco';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `há ${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'ontem';
  return `há ${diffDays} dias`;
}
