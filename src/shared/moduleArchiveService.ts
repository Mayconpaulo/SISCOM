import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../core/auth/firebase';
import { getSecureVaultItem, setSecureVaultItem } from '../core/privacy/privacyVault';

export type ArchiveModuleKind = 'roteiros' | 'referencia';

export interface ModuleArchiveFolder {
  id: string;
  ownerUid: string;
  name: string;
  parentId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ModuleArchiveDoc<TPayload = unknown> {
  id: string;
  ownerUid: string;
  folderId: string;
  title: string;
  summary: string;
  payload: TPayload;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ModuleArchiveSnapshot<TPayload = unknown> {
  folders: ModuleArchiveFolder[];
  docs: ModuleArchiveDoc<TPayload>[];
}

const MAX_PAYLOAD_JSON_BYTES = 340_000;

interface StoredLocalArchive<TPayload> {
  folders: ModuleArchiveFolder[];
  docs: ModuleArchiveDoc<TPayload>[];
}

const localListeners = new Map<string, Set<() => void>>();

function getCollectionNames(kind: ArchiveModuleKind): {
  foldersCol: string;
  docsCol: string;
} {
  if (kind === 'roteiros') {
    return { foldersCol: 'roteiro_folders', docsCol: 'roteiro_docs' };
  }
  return { foldersCol: 'referencia_folders', docsCol: 'referencia_docs' };
}

function getLocalVaultKey(kind: ArchiveModuleKind, uid: string): string {
  return `siscom_module_archive_v1_${kind}_${uid || 'local'}`;
}

function notifyLocalListeners(key: string): void {
  const set = localListeners.get(key);
  if (!set) return;
  set.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore listener errors
    }
  });
}

function addLocalListener(key: string, cb: () => void): () => void {
  let set = localListeners.get(key);
  if (!set) {
    set = new Set();
    localListeners.set(key, set);
  }
  set.add(cb);
  return () => {
    set?.delete(cb);
  };
}

function readLocalArchive<TPayload>(
  kind: ArchiveModuleKind,
  uid: string
): StoredLocalArchive<TPayload> {
  try {
    const raw = getSecureVaultItem(getLocalVaultKey(kind, uid));
    if (!raw) return { folders: [], docs: [] };
    const parsed = JSON.parse(raw) as Partial<StoredLocalArchive<TPayload>>;
    return {
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      docs: Array.isArray(parsed.docs) ? parsed.docs : [],
    };
  } catch {
    return { folders: [], docs: [] };
  }
}

function writeLocalArchive<TPayload>(
  kind: ArchiveModuleKind,
  uid: string,
  data: StoredLocalArchive<TPayload>
): void {
  const key = getLocalVaultKey(kind, uid);
  try {
    setSecureVaultItem(key, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
  notifyLocalListeners(key);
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

function createSafeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function sortFolders(list: ModuleArchiveFolder[]): ModuleArchiveFolder[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }));
}

function sortDocs<TPayload>(list: ModuleArchiveDoc<TPayload>[]): ModuleArchiveDoc<TPayload>[] {
  return [...list].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

/**
 * Dual-layer realtime subscription:
 * - Reads encrypted local vault immediately (zero flicker, works even offline or if rules aren't deployed yet).
 * - Mirrors live Firestore snapshots when authenticated and permitted, syncing across devices seamlessly.
 */
export function subscribeModuleArchive<TPayload>(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  onChange: (snapshot: ModuleArchiveSnapshot<TPayload>) => void
): () => void {
  const effectiveUid = (uid || '').trim() || 'local';
  const vaultKey = getLocalVaultKey(kind, effectiveUid);

  const emitLocal = () => {
    const local = readLocalArchive<TPayload>(kind, effectiveUid);
    onChange({
      folders: sortFolders(local.folders),
      docs: sortDocs(local.docs),
    });
  };

  emitLocal();
  const unsubLocal = addLocalListener(vaultKey, emitLocal);

  if (!uid || !uid.trim()) {
    return unsubLocal;
  }

  const { foldersCol, docsCol } = getCollectionNames(kind);
  let cloudFolders: ModuleArchiveFolder[] | null = null;
  let cloudDocs: ModuleArchiveDoc<TPayload>[] | null = null;

  const mergeCloudIntoLocal = () => {
    const current = readLocalArchive<TPayload>(kind, effectiveUid);
    const nextFolders = cloudFolders !== null ? cloudFolders : current.folders;
    const nextDocs = cloudDocs !== null ? cloudDocs : current.docs;
    const merged = {
      folders: sortFolders(nextFolders),
      docs: sortDocs(nextDocs),
    };
    try {
      setSecureVaultItem(vaultKey, JSON.stringify(merged));
    } catch {
      // Ignore
    }
    onChange(merged);
  };

  const unsubFolders = onSnapshot(
    query(collection(db, 'users', uid, foldersCol), where('ownerUid', '==', uid)),
    (snap) => {
      const parsed: ModuleArchiveFolder[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const name = typeof d.name === 'string' ? d.name.trim() : '';
        if (!name) return;
        parsed.push({
          id: docSnap.id,
          ownerUid: typeof d.ownerUid === 'string' ? d.ownerUid : uid,
          name,
          parentId: typeof d.parentId === 'string' ? d.parentId : '',
          createdAtMs: toMillis(d.createdAt),
          updatedAtMs: toMillis(d.updatedAt),
        });
      });
      cloudFolders = parsed;
      mergeCloudIntoLocal();
    },
    () => {
      // Silently stay on local encrypted vault if Firestore rules block or offline
    }
  );

  const unsubDocs = onSnapshot(
    query(collection(db, 'users', uid, docsCol), where('ownerUid', '==', uid)),
    (snap) => {
      const parsed: ModuleArchiveDoc<TPayload>[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        const title = typeof d.title === 'string' ? d.title.trim() : '';
        const payloadJson = typeof d.payloadJson === 'string' ? d.payloadJson : '';
        if (!title || !payloadJson) return;
        try {
          const payload = JSON.parse(payloadJson) as TPayload;
          parsed.push({
            id: docSnap.id,
            ownerUid: typeof d.ownerUid === 'string' ? d.ownerUid : uid,
            folderId: typeof d.folderId === 'string' ? d.folderId : '',
            title,
            summary: typeof d.summary === 'string' ? d.summary : '',
            payload,
            createdAtMs: toMillis(d.createdAt),
            updatedAtMs: toMillis(d.updatedAt),
          });
        } catch {
          // Skip malformed payload
        }
      });
      cloudDocs = parsed;
      mergeCloudIntoLocal();
    },
    () => {
      // Silently stay on local encrypted vault if Firestore rules block or offline
    }
  );

  return () => {
    unsubLocal();
    unsubFolders();
    unsubDocs();
  };
}

export async function createModuleFolder(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  name: string,
  parentId = ''
): Promise<ModuleArchiveFolder> {
  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Informe um nome válido para a pasta.');
  }

  const effectiveUid = (uid || '').trim() || 'local';
  const now = Date.now();
  const id = createSafeId('fld');
  const folder: ModuleArchiveFolder = {
    id,
    ownerUid: effectiveUid,
    name: cleanName,
    parentId: parentId.trim(),
    createdAtMs: now,
    updatedAtMs: now,
  };

  const local = readLocalArchive(kind, effectiveUid);
  writeLocalArchive(kind, effectiveUid, {
    ...local,
    folders: [...local.folders, folder],
  });

  if (uid && uid.trim()) {
    const { foldersCol } = getCollectionNames(kind);
    try {
      await setDoc(doc(db, 'users', uid, foldersCol, id), {
        id,
        ownerUid: uid,
        name: cleanName,
        parentId: parentId.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local encrypted save silently
    }
  }

  return folder;
}

export async function renameModuleFolder(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  folderId: string,
  newName: string
): Promise<void> {
  const cleanName = newName.trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Informe um nome válido para a pasta.');
  }
  const effectiveUid = (uid || '').trim() || 'local';
  const now = Date.now();

  const local = readLocalArchive(kind, effectiveUid);
  writeLocalArchive(kind, effectiveUid, {
    ...local,
    folders: local.folders.map((f) =>
      f.id === folderId ? { ...f, name: cleanName, updatedAtMs: now } : f
    ),
  });

  if (uid && uid.trim()) {
    const { foldersCol } = getCollectionNames(kind);
    try {
      await updateDoc(doc(db, 'users', uid, foldersCol, folderId), {
        name: cleanName,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local encrypted save silently
    }
  }
}

export async function moveModuleFolder(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  folderId: string,
  newParentId: string
): Promise<void> {
  if (folderId === newParentId) return;
  const effectiveUid = (uid || '').trim() || 'local';
  const now = Date.now();

  const local = readLocalArchive(kind, effectiveUid);
  writeLocalArchive(kind, effectiveUid, {
    ...local,
    folders: local.folders.map((f) =>
      f.id === folderId ? { ...f, parentId: newParentId.trim(), updatedAtMs: now } : f
    ),
  });

  if (uid && uid.trim()) {
    const { foldersCol } = getCollectionNames(kind);
    try {
      await updateDoc(doc(db, 'users', uid, foldersCol, folderId), {
        parentId: newParentId.trim(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local encrypted save silently
    }
  }
}

export async function deleteModuleFolderCascade(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  folderId: string,
  allFolders: ModuleArchiveFolder[],
  allDocs: ModuleArchiveDoc[]
): Promise<void> {
  const folderIdsToDelete = new Set<string>([folderId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const f of allFolders) {
      if (f.parentId && folderIdsToDelete.has(f.parentId) && !folderIdsToDelete.has(f.id)) {
        folderIdsToDelete.add(f.id);
        expanded = true;
      }
    }
  }

  const docIdsToDelete = allDocs
    .filter((d) => d.folderId && folderIdsToDelete.has(d.folderId))
    .map((d) => d.id);
  const docIdSet = new Set(docIdsToDelete);

  const effectiveUid = (uid || '').trim() || 'local';
  const local = readLocalArchive(kind, effectiveUid);
  writeLocalArchive(kind, effectiveUid, {
    folders: local.folders.filter((f) => !folderIdsToDelete.has(f.id)),
    docs: local.docs.filter((d) => !docIdSet.has(d.id)),
  });

  if (uid && uid.trim()) {
    const { foldersCol, docsCol } = getCollectionNames(kind);
    try {
      const refs = [
        ...docIdsToDelete.map((id) => doc(db, 'users', uid, docsCol, id)),
        ...Array.from(folderIdsToDelete).map((id) => doc(db, 'users', uid, foldersCol, id)),
      ];
      for (let i = 0; i < refs.length; i += 400) {
        const batch = writeBatch(db);
        for (const ref of refs.slice(i, i + 400)) {
          batch.delete(ref);
        }
        await batch.commit();
      }
    } catch {
      // Keep local encrypted deletion silently
    }
  }
}

export async function saveModuleArchiveDoc<TPayload>(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  input: {
    existingDocId?: string;
    folderId: string;
    title: string;
    summary: string;
    payload: TPayload;
  }
): Promise<ModuleArchiveDoc<TPayload>> {
  const cleanTitle = input.title.trim().slice(0, 160);
  if (!cleanTitle) {
    throw new Error('Informe um título para salvar o documento.');
  }

  const cleanSummary = input.summary.trim().slice(0, 200);
  const payloadJson = JSON.stringify(input.payload);
  const effectiveUid = (uid || '').trim() || 'local';
  const now = Date.now();
  const docId = input.existingDocId?.trim() || createSafeId('doc');

  const local = readLocalArchive<TPayload>(kind, effectiveUid);
  const existing = local.docs.find((d) => d.id === docId);

  const savedDoc: ModuleArchiveDoc<TPayload> = {
    id: docId,
    ownerUid: effectiveUid,
    folderId: input.folderId.trim(),
    title: cleanTitle,
    summary: cleanSummary,
    payload: JSON.parse(payloadJson) as TPayload,
    createdAtMs: existing?.createdAtMs || now,
    updatedAtMs: now,
  };

  const nextDocs = existing
    ? local.docs.map((d) => (d.id === docId ? savedDoc : d))
    : [savedDoc, ...local.docs];

  writeLocalArchive<TPayload>(kind, effectiveUid, {
    ...local,
    docs: nextDocs,
  });

  if (uid && uid.trim() && payloadJson.length <= MAX_PAYLOAD_JSON_BYTES) {
    const { docsCol } = getCollectionNames(kind);
    try {
      if (existing) {
        await updateDoc(doc(db, 'users', uid, docsCol, docId), {
          folderId: input.folderId.trim(),
          title: cleanTitle,
          summary: cleanSummary,
          payloadJson,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'users', uid, docsCol, docId), {
          id: docId,
          ownerUid: uid,
          folderId: input.folderId.trim(),
          title: cleanTitle,
          summary: cleanSummary,
          payloadJson,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Fallback: if updateDoc failed because doc didn't exist in Firestore yet, try setDoc
      try {
        await setDoc(doc(db, 'users', uid, docsCol, docId), {
          id: docId,
          ownerUid: uid,
          folderId: input.folderId.trim(),
          title: cleanTitle,
          summary: cleanSummary,
          payloadJson,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Keep local encrypted save silently
      }
    }
  }

  return savedDoc;
}

export async function renameModuleArchiveDoc(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  docId: string,
  newTitle: string
): Promise<void> {
  const cleanTitle = newTitle.trim().slice(0, 160);
  if (!cleanTitle) {
    throw new Error('Informe um título válido.');
  }
  const effectiveUid = (uid || '').trim() || 'local';
  const now = Date.now();

  const local = readLocalArchive(kind, effectiveUid);
  writeLocalArchive(kind, effectiveUid, {
    ...local,
    docs: local.docs.map((d) =>
      d.id === docId ? { ...d, title: cleanTitle, updatedAtMs: now } : d
    ),
  });

  if (uid && uid.trim()) {
    const { docsCol } = getCollectionNames(kind);
    try {
      await updateDoc(doc(db, 'users', uid, docsCol, docId), {
        title: cleanTitle,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local encrypted save silently
    }
  }
}

export async function moveModuleArchiveDoc(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  docId: string,
  newFolderId: string
): Promise<void> {
  const effectiveUid = (uid || '').trim() || 'local';
  const now = Date.now();

  const local = readLocalArchive(kind, effectiveUid);
  writeLocalArchive(kind, effectiveUid, {
    ...local,
    docs: local.docs.map((d) =>
      d.id === docId ? { ...d, folderId: newFolderId.trim(), updatedAtMs: now } : d
    ),
  });

  if (uid && uid.trim()) {
    const { docsCol } = getCollectionNames(kind);
    try {
      await updateDoc(doc(db, 'users', uid, docsCol, docId), {
        folderId: newFolderId.trim(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Keep local encrypted save silently
    }
  }
}

export async function deleteModuleArchiveDoc(
  kind: ArchiveModuleKind,
  uid: string | null | undefined,
  docId: string
): Promise<void> {
  const effectiveUid = (uid || '').trim() || 'local';

  const local = readLocalArchive(kind, effectiveUid);
  writeLocalArchive(kind, effectiveUid, {
    ...local,
    docs: local.docs.filter((d) => d.id !== docId),
  });

  if (uid && uid.trim()) {
    const { docsCol } = getCollectionNames(kind);
    try {
      await deleteDoc(doc(db, 'users', uid, docsCol, docId));
    } catch {
      // Keep local encrypted deletion silently
    }
  }
}

/* ── Tree & Breadcrumb Helpers ─────────────────────────────────────────── */

export function buildModuleFolderBreadcrumb(
  folders: ModuleArchiveFolder[],
  currentFolderId: string
): ModuleArchiveFolder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const chain: ModuleArchiveFolder[] = [];
  const visited = new Set<string>();
  let cursor = currentFolderId;
  while (cursor && !visited.has(cursor)) {
    visited.add(cursor);
    const f = byId.get(cursor);
    if (!f) break;
    chain.unshift(f);
    cursor = f.parentId;
  }
  return chain;
}

export function getDescendantModuleFolderIds(
  folders: ModuleArchiveFolder[],
  folderId: string
): Set<string> {
  const result = new Set<string>([folderId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        added = true;
      }
    }
  }
  return result;
}

export interface ModuleFolderTreeOption {
  id: string;
  label: string;
  depth: number;
}

export function buildModuleFolderTreeOptions(
  folders: ModuleArchiveFolder[],
  excludeIds?: Set<string>
): ModuleFolderTreeOption[] {
  const childrenByParent = new Map<string, ModuleArchiveFolder[]>();
  for (const f of folders) {
    if (excludeIds?.has(f.id)) continue;
    const parent = f.parentId || '';
    const arr = childrenByParent.get(parent) || [];
    arr.push(f);
    childrenByParent.set(parent, arr);
  }

  const options: ModuleFolderTreeOption[] = [];
  const walk = (parentId: string, depth: number) => {
    const kids = sortFolders(childrenByParent.get(parentId) || []);
    for (const kid of kids) {
      const prefix = depth > 0 ? `${'— '.repeat(depth)}` : '';
      options.push({
        id: kid.id,
        label: `${prefix}${kid.name}`,
        depth,
      });
      walk(kid.id, depth + 1);
    }
  };
  walk('', 0);
  return options;
}

export function formatArchiveTimestampPtBr(ms: number): string {
  try {
    return new Date(ms).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}
