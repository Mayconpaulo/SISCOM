import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../../core/auth/firebase';
import { logActivity } from '../../core/audit/activityLogger';
import {
  EFETIVO_DEFAULT_ROSTER,
  EFETIVO_STATUS_COLOR_KEYS,
  EfetivoConfig,
  EfetivoCustomStatus,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  EfetivoStatus,
  EfetivoStatusColorKey,
  formatEfetivoMemberLabel,
  formatRecordStatusLabels,
  formatShortPtBrDate,
  isValidEfetivoMemberId,
  isValidEfetivoStatusId,
  resolveEfetivoStatusMeta,
  slugifyEfetivoMemberId,
} from './efetivoTypes';

const MEMBERS_COLLECTION = 'efetivo_members';
const RECORDS_COLLECTION = 'efetivo_records';
const CONFIG_COLLECTION = 'efetivo_config';
const CONFIG_DOC_ID = 'settings';

export function buildDefaultMembersList(): EfetivoMember[] {
  return EFETIVO_DEFAULT_ROSTER.map((seed) => ({
    id: seed.id,
    rank: seed.rank,
    name: seed.name,
    order: seed.order,
    active: true,
    notifyDaily0630: true,
    canSelfEdit: true,
    linkedUid: '',
    linkedUsername: '',
    linkedDisplayName: '',
    sectionScope: 'siscom',
  }));
}

export function buildDefaultEfetivoConfig(): EfetivoConfig {
  return {
    id: 'settings',
    sectionScope: 'siscom',
    editorUids: [],
    disabledStatuses: [],
    customStatuses: [],
  };
}

function sanitizeCustomStatuses(raw: unknown): EfetivoCustomStatus[] {
  if (!Array.isArray(raw)) return [];
  const validColors = new Set<string>(EFETIVO_STATUS_COLOR_KEYS);
  const out: EfetivoCustomStatus[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<EfetivoCustomStatus>;
    const value = typeof obj.value === 'string' ? obj.value.trim() : '';
    const label = typeof obj.label === 'string' ? obj.label.replace(/\s+/g, ' ').trim().slice(0, 40) : '';
    if (!isValidEfetivoStatusId(value) || !label || seen.has(value)) continue;
    const shortLabel =
      typeof obj.shortLabel === 'string' && obj.shortLabel.trim()
        ? obj.shortLabel.replace(/\s+/g, ' ').trim().slice(0, 16)
        : label.slice(0, 16);
    const color: EfetivoStatusColorKey =
      typeof obj.color === 'string' && validColors.has(obj.color)
        ? (obj.color as EfetivoStatusColorKey)
        : 'slate';
    out.push({
      value,
      label,
      shortLabel,
      color,
      needsDetail: Boolean(obj.needsDetail),
      needsPeriod: Boolean(obj.needsPeriod),
      resetsFolga: Boolean(obj.resetsFolga),
    });
    seen.add(value);
    if (out.length >= 20) break;
  }
  return out;
}

export function subscribeEfetivoConfig(
  onData: (config: EfetivoConfig) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`;
  const ref = doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID);

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(buildDefaultEfetivoConfig());
        return;
      }
      const raw = snap.data() as Partial<EfetivoConfig>;
      const editorUids = Array.isArray(raw.editorUids)
        ? raw.editorUids
            .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
            .slice(0, 40)
        : [];
      const disabledStatuses = Array.isArray(raw.disabledStatuses)
        ? Array.from(
            new Set(
              raw.disabledStatuses
                .filter((s): s is string => typeof s === 'string' && isValidEfetivoStatusId(s))
            )
          ).slice(0, 20)
        : [];
      const customStatuses = sanitizeCustomStatuses(raw.customStatuses);
      onData({
        id: 'settings',
        sectionScope: 'siscom',
        editorUids,
        disabledStatuses,
        customStatuses,
        sheetSpreadsheetId:
          typeof raw.sheetSpreadsheetId === 'string' ? raw.sheetSpreadsheetId : '',
        sheetSpreadsheetTitle:
          typeof raw.sheetSpreadsheetTitle === 'string' ? raw.sheetSpreadsheetTitle : '',
        sheetTabName: typeof raw.sheetTabName === 'string' ? raw.sheetTabName : '',
        sheetYear: typeof raw.sheetYear === 'number' ? raw.sheetYear : undefined,
        sheetMonth: typeof raw.sheetMonth === 'number' ? raw.sheetMonth : undefined,
        sheetLastSyncedAt:
          typeof raw.sheetLastSyncedAt === 'string' ? raw.sheetLastSyncedAt : '',
        sheetLastSyncedBy:
          typeof raw.sheetLastSyncedBy === 'string' ? raw.sheetLastSyncedBy : '',
        updatedByUid: raw.updatedByUid,
        updatedByName: raw.updatedByName,
        updatedAt: raw.updatedAt,
      });
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch {
        // Structured error logged
      }
    }
  );
}

export async function saveEfetivoEditorUids(params: {
  editorUids: string[];
  actorUid: string;
  actorName: string;
  auditSummary?: string;
}): Promise<void> {
  const path = `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`;
  const ref = doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID);
  const cleanUids = Array.from(
    new Set(
      params.editorUids
        .map((u) => u.trim())
        .filter((u) => /^[a-zA-Z0-9_-]{1,128}$/.test(u))
    )
  ).slice(0, 40);
  const cleanActorName = clampName(params.actorName, 'Administrador');

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        editorUids: cleanUids,
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: CONFIG_DOC_ID,
        sectionScope: 'siscom',
        editorUids: cleanUids,
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        updatedAt: serverTimestamp(),
      });
    }

    void logActivity({
      module: 'efetivo',
      action: 'update_permissions',
      summary:
        params.auditSummary ||
        `Atualizou lista de gestores autorizados no Pronto da Seção (${cleanUids.length})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveEfetivoStatusTagsConfig(params: {
  disabledStatuses: string[];
  customStatuses: EfetivoCustomStatus[];
  actorUid: string;
  actorName: string;
  auditSummary?: string;
}): Promise<void> {
  const path = `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`;
  const ref = doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID);
  const cleanDisabled = Array.from(
    new Set(
      params.disabledStatuses
        .map((s) => s.trim())
        .filter((s) => isValidEfetivoStatusId(s))
    )
  ).slice(0, 20);
  const cleanCustom = sanitizeCustomStatuses(params.customStatuses);
  const cleanActorName = clampName(params.actorName, 'Administrador');

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        disabledStatuses: cleanDisabled,
        customStatuses: cleanCustom,
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: CONFIG_DOC_ID,
        sectionScope: 'siscom',
        editorUids: [],
        disabledStatuses: cleanDisabled,
        customStatuses: cleanCustom,
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        updatedAt: serverTimestamp(),
      });
    }

    void logActivity({
      module: 'efetivo',
      action: 'update_status_tags',
      summary:
        params.auditSummary || 'Atualizou as etiquetas do Pronto da Seção',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveEfetivoSheetsConfig(params: {
  sheetSpreadsheetId: string;
  sheetSpreadsheetTitle: string;
  sheetTabName: string;
  sheetYear: number;
  sheetMonth: number;
  sheetLastSyncedAt?: string;
  sheetLastSyncedBy?: string;
  actorUid: string;
  actorName: string;
  auditSummary?: string;
}): Promise<void> {
  const path = `${CONFIG_COLLECTION}/${CONFIG_DOC_ID}`;
  const ref = doc(db, CONFIG_COLLECTION, CONFIG_DOC_ID);
  const cleanActorName = clampName(params.actorName, 'Gestor');
  const payload = {
    sheetSpreadsheetId: params.sheetSpreadsheetId.trim().slice(0, 160),
    sheetSpreadsheetTitle: params.sheetSpreadsheetTitle.trim().slice(0, 140),
    sheetTabName: params.sheetTabName.trim().slice(0, 100),
    sheetYear: Math.max(2020, Math.min(2100, Math.round(params.sheetYear))),
    sheetMonth: Math.max(1, Math.min(12, Math.round(params.sheetMonth))),
    sheetLastSyncedAt: (params.sheetLastSyncedAt ?? '').trim().slice(0, 40),
    sheetLastSyncedBy: (params.sheetLastSyncedBy ?? '').trim().slice(0, 80),
    updatedByUid: params.actorUid,
    updatedByName: cleanActorName,
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        id: CONFIG_DOC_ID,
        sectionScope: 'siscom',
        editorUids: [],
        ...payload,
      });
    }

    if (params.auditSummary) {
      void logActivity({
        module: 'efetivo',
        action: 'sheets_sync',
        summary: params.auditSummary,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function buildDefaultMembersMap(): Map<EfetivoMemberId, EfetivoMember> {
  const map = new Map<EfetivoMemberId, EfetivoMember>();
  for (const item of buildDefaultMembersList()) {
    map.set(item.id, item);
  }
  return map;
}

export function subscribeEfetivoMembers(
  onData: (allMembers: EfetivoMember[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, MEMBERS_COLLECTION),
    where('sectionScope', '==', 'siscom'),
    limit(60)
  );

  return onSnapshot(
    q,
    (snap) => {
      const merged = buildDefaultMembersMap();
      for (const d of snap.docs) {
        if (!isValidEfetivoMemberId(d.id)) continue;
        const raw = d.data() as Partial<EfetivoMember>;
        const base = merged.get(d.id);

        const cleanName =
          typeof raw.name === 'string' && raw.name.trim()
            ? raw.name.trim()
            : base?.name || '';
        if (!cleanName) continue;

        merged.set(d.id, {
          id: d.id,
          rank: typeof raw.rank === 'string' ? raw.rank.trim() : base?.rank || '',
          name: cleanName,
          order: typeof raw.order === 'number' ? raw.order : base?.order ?? 99,
          active: typeof raw.active === 'boolean' ? raw.active : true,
          notifyDaily0630:
            typeof raw.notifyDaily0630 === 'boolean' ? raw.notifyDaily0630 : true,
          canSelfEdit: typeof raw.canSelfEdit === 'boolean' ? raw.canSelfEdit : true,
          folgaOffset:
            typeof raw.folgaOffset === 'number' && Number.isFinite(raw.folgaOffset)
              ? Math.max(0, Math.min(365, Math.floor(raw.folgaOffset)))
              : base?.folgaOffset ?? 0,
          folgaOffsetDate:
            typeof raw.folgaOffsetDate === 'string' ? raw.folgaOffsetDate : base?.folgaOffsetDate || '',
          linkedUid: typeof raw.linkedUid === 'string' ? raw.linkedUid : '',
          linkedUsername: typeof raw.linkedUsername === 'string' ? raw.linkedUsername : '',
          linkedDisplayName:
            typeof raw.linkedDisplayName === 'string' ? raw.linkedDisplayName : '',
          sectionScope: 'siscom',
          updatedByUid: raw.updatedByUid,
          updatedByName: raw.updatedByName,
          updatedAt: raw.updatedAt,
        });
      }

      const list = Array.from(merged.values()).sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
      onData(list);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
      try {
        handleFirestoreError(err, OperationType.LIST, MEMBERS_COLLECTION);
      } catch {
        // Logged in structured format
      }
    }
  );
}

export function subscribeEfetivoRecords(
  onData: (records: EfetivoRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, RECORDS_COLLECTION),
    where('sectionScope', '==', 'siscom'),
    limit(500)
  );

  return onSnapshot(
    q,
    (snap) => {
      const records: EfetivoRecord[] = [];
      for (const d of snap.docs) {
        const data = d.data() as EfetivoRecord;
        if (!data || !isValidEfetivoMemberId(data.memberId)) continue;
        const cleanSecondary = Array.isArray(data.secondaryStatuses)
          ? Array.from(
              new Set(
                data.secondaryStatuses.filter(
                  (s): s is EfetivoStatus =>
                    typeof s === 'string' && isValidEfetivoStatusId(s) && s !== data.status
                )
              )
            ).slice(0, 4)
          : [];
        records.push({
          ...data,
          id: data.id || d.id,
          ...(cleanSecondary.length > 0 ? { secondaryStatuses: cleanSecondary } : {}),
        });
      }
      onData(records);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      }
      try {
        handleFirestoreError(err, OperationType.LIST, RECORDS_COLLECTION);
      } catch {
        // Logged in structured format
      }
    }
  );
}

function clampName(raw: string, fallback: string, maxLen = 80): string {
  const clean = raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
  return clean || fallback.slice(0, maxLen);
}

function clampRank(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 40);
}

/**
 * Self-claims an unlinked active member slot (and optionally fills missing rank)
 * for the currently logged-in user.
 */
export async function claimOwnEfetivoMember(params: {
  memberId: EfetivoMemberId;
  uid: string;
  username: string;
  displayName: string;
  inferredRank?: string;
}): Promise<void> {
  if (!isValidEfetivoMemberId(params.memberId)) {
    throw new Error('Militar inválido no efetivo.');
  }

  const seed = EFETIVO_DEFAULT_ROSTER.find((m) => m.id === params.memberId);
  const path = `${MEMBERS_COLLECTION}/${params.memberId}`;
  const ref = doc(db, MEMBERS_COLLECTION, params.memberId);
  const actorName = clampName(params.displayName, params.username || 'Usuário');
  const cleanRank = clampRank(params.inferredRank || '');

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Partial<EfetivoMember>;
      if (existingData.active === false) {
        throw new Error('Este militar foi removido da tabela de efetivo.');
      }
      if (existingData.linkedUid === params.uid) {
        if (!existingData.rank && cleanRank) {
          await updateDoc(ref, {
            rank: cleanRank,
            updatedByUid: params.uid,
            updatedByName: actorName,
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }
      if (existingData.linkedUid && existingData.linkedUid !== params.uid) {
        throw new Error(
          `Este militar já está vinculado a outra conta (${existingData.linkedDisplayName || existingData.linkedUsername || 'outro usuário'}).`
        );
      }
      await updateDoc(ref, {
        ...(cleanRank && !existingData.rank ? { rank: cleanRank } : {}),
        linkedUid: params.uid,
        linkedUsername: params.username.trim().slice(0, 60),
        linkedDisplayName: actorName,
        updatedByUid: params.uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      });
    } else {
      if (!seed) {
        throw new Error('Militar não encontrado na tabela de efetivo.');
      }
      await setDoc(ref, {
        id: seed.id,
        rank: cleanRank || seed.rank,
        name: seed.name,
        order: seed.order,
        active: true,
        notifyDaily0630: true,
        canSelfEdit: true,
        linkedUid: params.uid,
        linkedUsername: params.username.trim().slice(0, 60),
        linkedDisplayName: actorName,
        sectionScope: 'siscom',
        updatedByUid: params.uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('já está vinculado') || err.message.includes('foi removido'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Owner-only operation to add a new military member to the Efetivo table
 * (or reactivate an existing removed member with the same ID).
 */
export async function addEfetivoMember(params: {
  rank: string;
  name: string;
  linkedUid?: string;
  linkedUsername?: string;
  linkedDisplayName?: string;
  notifyDaily0630?: boolean;
  canSelfEdit?: boolean;
  order: number;
  existingIds: string[];
  actorUid: string;
  actorName: string;
}): Promise<EfetivoMemberId> {
  const cleanName = clampName(params.name, '', 80);
  if (!cleanName) {
    throw new Error('Informe o nome de guerra do militar.');
  }
  const cleanRank = clampRank(params.rank || '');

  let candidateId = slugifyEfetivoMemberId(cleanName);
  if (params.existingIds.includes(candidateId)) {
    const suffix = Date.now().toString(36).slice(-4);
    candidateId = `${candidateId.slice(0, 40)}_${suffix}`;
  }

  const path = `${MEMBERS_COLLECTION}/${candidateId}`;
  const ref = doc(db, MEMBERS_COLLECTION, candidateId);
  const cleanActorName = clampName(params.actorName, 'Administrador');

  try {
    await setDoc(ref, {
      id: candidateId,
      rank: cleanRank,
      name: cleanName,
      order: Math.max(1, Math.min(200, Math.round(params.order))),
      active: true,
      notifyDaily0630: params.notifyDaily0630 !== false,
      canSelfEdit: params.canSelfEdit !== false,
      linkedUid: (params.linkedUid || '').trim(),
      linkedUsername: (params.linkedUsername || '').trim().slice(0, 60),
      linkedDisplayName: (params.linkedDisplayName || '').trim().slice(0, 80),
      sectionScope: 'siscom',
      updatedByUid: params.actorUid,
      updatedByName: cleanActorName,
      updatedAt: serverTimestamp(),
    });

    const label = formatEfetivoMemberLabel({ rank: cleanRank, name: cleanName });
    void logActivity({
      module: 'efetivo',
      action: 'add_member',
      summary: `Adicionou ${label} à tabela de efetivo`,
    });

    return candidateId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

/**
 * Owner-only operation to update a military member's rank, name, account link,
 * active flag, or 06:30 notification setting.
 */
export async function upsertEfetivoMemberDetails(params: {
  memberId: EfetivoMemberId;
  rank: string;
  name: string;
  order: number;
  active?: boolean;
  notifyDaily0630?: boolean;
  canSelfEdit?: boolean;
  folgaOffset?: number;
  folgaOffsetDate?: string;
  linkedUid: string;
  linkedUsername: string;
  linkedDisplayName: string;
  actorUid: string;
  actorName: string;
  silentAudit?: boolean;
  auditAction?: string;
  auditSummary?: string;
}): Promise<void> {
  if (!isValidEfetivoMemberId(params.memberId)) {
    throw new Error('Militar inválido no efetivo.');
  }
  const cleanName = clampName(params.name, '', 80);
  if (!cleanName) {
    throw new Error('O nome de guerra do militar é obrigatório.');
  }

  const path = `${MEMBERS_COLLECTION}/${params.memberId}`;
  const ref = doc(db, MEMBERS_COLLECTION, params.memberId);
  const cleanRank = clampRank(params.rank || '');
  const cleanActorName = clampName(params.actorName, 'Administrador');
  const nextActive = params.active !== false;
  const nextNotify = params.notifyDaily0630 !== false;
  const nextSelfEdit = params.canSelfEdit !== false;
  const hasFolgaOffset = typeof params.folgaOffset === 'number' && Number.isFinite(params.folgaOffset);
  const cleanFolgaOffset = hasFolgaOffset
    ? Math.max(0, Math.min(365, Math.floor(params.folgaOffset!)))
    : undefined;
  const cleanFolgaOffsetDate =
    typeof params.folgaOffsetDate === 'string' &&
    (params.folgaOffsetDate === '' || /^\d{4}-\d{2}-\d{2}$/.test(params.folgaOffsetDate))
      ? params.folgaOffsetDate
      : undefined;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        rank: cleanRank,
        name: cleanName,
        order: Math.max(1, Math.min(200, Math.round(params.order))),
        active: nextActive,
        notifyDaily0630: nextNotify,
        canSelfEdit: nextSelfEdit,
        ...(cleanFolgaOffset !== undefined ? { folgaOffset: cleanFolgaOffset } : {}),
        ...(cleanFolgaOffsetDate !== undefined ? { folgaOffsetDate: cleanFolgaOffsetDate } : {}),
        linkedUid: params.linkedUid.trim(),
        linkedUsername: params.linkedUsername.trim().slice(0, 60),
        linkedDisplayName: params.linkedDisplayName.trim().slice(0, 80),
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: params.memberId,
        rank: cleanRank,
        name: cleanName,
        order: Math.max(1, Math.min(200, Math.round(params.order))),
        active: nextActive,
        notifyDaily0630: nextNotify,
        canSelfEdit: nextSelfEdit,
        ...(cleanFolgaOffset !== undefined ? { folgaOffset: cleanFolgaOffset } : {}),
        ...(cleanFolgaOffsetDate !== undefined ? { folgaOffsetDate: cleanFolgaOffsetDate } : {}),
        linkedUid: params.linkedUid.trim(),
        linkedUsername: params.linkedUsername.trim().slice(0, 60),
        linkedDisplayName: params.linkedDisplayName.trim().slice(0, 80),
        sectionScope: 'siscom',
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        updatedAt: serverTimestamp(),
      });
    }

    if (!params.silentAudit) {
      const label = formatEfetivoMemberLabel({ rank: cleanRank, name: cleanName });
      void logActivity({
        module: 'efetivo',
        action: params.auditAction || 'update_member',
        summary: params.auditSummary || `Atualizou dados de ${label} no efetivo`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

/**
 * Manager operation to remove a military member from the active Efetivo table.
 * Soft-removes (`active: false`, clears `linkedUid`) so historical records stay intact
 * and the removed user stops receiving popups and 06:30 notifications.
 */
export async function removeEfetivoMemberFromTable(params: {
  member: EfetivoMember;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const label = formatEfetivoMemberLabel(params.member);
  await upsertEfetivoMemberDetails({
    memberId: params.member.id,
    rank: params.member.rank,
    name: params.member.name,
    order: params.member.order,
    active: false,
    notifyDaily0630: false,
    canSelfEdit: params.member.canSelfEdit !== false,
    linkedUid: '',
    linkedUsername: '',
    linkedDisplayName: '',
    actorUid: params.actorUid,
    actorName: params.actorName,
    auditAction: 'remove_member',
    auditSummary: `Retirou ${label} da tabela de efetivo`,
  });
}

export async function restoreEfetivoMemberToTable(params: {
  member: EfetivoMember;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const label = formatEfetivoMemberLabel(params.member);
  await upsertEfetivoMemberDetails({
    memberId: params.member.id,
    rank: params.member.rank,
    name: params.member.name,
    order: params.member.order,
    active: true,
    notifyDaily0630: true,
    canSelfEdit: true,
    linkedUid: params.member.linkedUid || '',
    linkedUsername: params.member.linkedUsername || '',
    linkedDisplayName: params.member.linkedDisplayName || '',
    actorUid: params.actorUid,
    actorName: params.actorName,
    auditAction: 'restore_member',
    auditSummary: `Reincluiu ${label} na tabela de efetivo`,
  });
}

export function buildEfetivoRecordId(params: {
  memberId: EfetivoMemberId;
  status: EfetivoStatus;
  startDate: string;
  endDate: string;
  needsPeriod?: boolean;
}): string {
  const s = params.startDate.replace(/-/g, '');
  const e = params.endDate.replace(/-/g, '');
  if (params.needsPeriod || params.status === 'baixado' || params.status === 'ferias') {
    return `per_${params.memberId}_${params.status}_${s}_${e}`;
  }
  return `day_${params.memberId}_${s}`;
}

export async function saveEfetivoStatusRecord(params: {
  memberId: EfetivoMemberId;
  memberLabel: string;
  status: EfetivoStatus;
  secondaryStatuses?: EfetivoStatus[];
  detail: string;
  startDate: string;
  endDate: string;
  actorUid: string;
  actorName: string;
  existingRecordId?: string;
  customStatuses?: readonly EfetivoCustomStatus[];
}): Promise<string> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== params.actorUid) {
    throw new Error('Sessão inválida. Faça login novamente.');
  }

  if (!isValidEfetivoStatusId(params.status)) {
    throw new Error('Etiqueta de situação inválida.');
  }

  const cleanSecondary = Array.isArray(params.secondaryStatuses)
    ? Array.from(
        new Set(
          params.secondaryStatuses
            .map((s) => (typeof s === 'string' ? s.trim() : ''))
            .filter((s) => isValidEfetivoStatusId(s) && s !== params.status)
        )
      ).slice(0, 4)
    : [];

  const allStatuses: EfetivoStatus[] = [params.status, ...cleanSecondary];
  const allMetas = allStatuses.map((s) => resolveEfetivoStatusMeta(s, params.customStatuses));
  const detailRequiredMeta = allMetas.find((m) => m.needsDetail);
  const needsPeriod = allMetas.some((m) => m.needsPeriod);

  const cleanDetail = params.detail.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (detailRequiredMeta && cleanDetail.length === 0) {
    throw new Error(
      detailRequiredMeta.value === 'servico'
        ? 'Informe qual serviço você está tirando.'
        : detailRequiredMeta.value === 'missao'
        ? 'Informe qual missão você está cumprindo.'
        : `Informe o detalhe para ${detailRequiredMeta.label}.`
    );
  }

  const startDate = params.startDate.trim();
  const endDate = needsPeriod ? params.endDate.trim() || startDate : startDate;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new Error('Informe datas válidas.');
  }
  if (endDate < startDate) {
    throw new Error('A data final não pode ser anterior à data inicial.');
  }

  const explicitRecordId =
    params.existingRecordId && !params.existingRecordId.startsWith('auto_')
      ? params.existingRecordId
      : undefined;

  const recordId =
    explicitRecordId ||
    buildEfetivoRecordId({
      memberId: params.memberId,
      status: params.status,
      startDate,
      endDate,
      needsPeriod,
    });

  const path = `${RECORDS_COLLECTION}/${recordId}`;
  const ref = doc(db, RECORDS_COLLECTION, recordId);
  const cleanActorName = clampName(params.actorName, 'Usuário');

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        status: params.status,
        secondaryStatuses: cleanSecondary,
        detail: cleanDetail,
        startDate,
        endDate,
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: recordId,
        memberId: params.memberId,
        status: params.status,
        secondaryStatuses: cleanSecondary,
        detail: cleanDetail,
        startDate,
        endDate,
        sectionScope: 'siscom',
        createdByUid: params.actorUid,
        createdByName: cleanActorName,
        updatedByUid: params.actorUid,
        updatedByName: cleanActorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const periodText =
      startDate === endDate
        ? formatShortPtBrDate(startDate)
        : `${formatShortPtBrDate(startDate)} a ${formatShortPtBrDate(endDate)}`;

    const combinedLabel = allMetas.map((m) => m.label).join(' + ');

    void logActivity({
      module: 'efetivo',
      action: 'set_status',
      summary: `${params.memberLabel}: ${combinedLabel} (${periodText})`,
      detail: cleanDetail || undefined,
    });

    return recordId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteEfetivoRecord(
  record: EfetivoRecord,
  memberLabel: string,
  customStatuses?: readonly EfetivoCustomStatus[]
): Promise<void> {
  if (record.isAutoDerived || record.id.startsWith('auto_')) {
    return;
  }
  const path = `${RECORDS_COLLECTION}/${record.id}`;
  try {
    await deleteDoc(doc(db, RECORDS_COLLECTION, record.id));
    const combinedLabel = formatRecordStatusLabels(record, customStatuses, false);
    void logActivity({
      module: 'efetivo',
      action: 'delete_status',
      summary: `Removeu registro de ${memberLabel} (${combinedLabel})`,
      detail:
        record.startDate === record.endDate
          ? formatShortPtBrDate(record.startDate)
          : `${formatShortPtBrDate(record.startDate)} a ${formatShortPtBrDate(record.endDate)}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
