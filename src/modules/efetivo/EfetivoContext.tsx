import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../core/auth/AuthContext';
import { isBootstrappedGoogleUser } from '../../core/auth/authService';
import {
  type BackgroundPushStatus,
  type BrowserNotificationPermission,
  type EfetivoQuickAction,
  dispatchEfetivoQuickConfirmNotification,
  dispatchLocalEfetivoNotification,
  dispatchTestInteractiveEfetivoNotification,
  getBrowserNotificationPermission,
  hasEfetivoNotifiedLocallyToday,
  markEfetivoNotifiedLocallyToday,
  requestBrowserNotificationPermission,
  syncEfetivoDailyPush,
} from './efetivoNotifications';
import { useSiscomToast } from '../../shared/UndoToastContext';
import {
  addEfetivoMember,
  buildDefaultEfetivoConfig,
  buildDefaultMembersList,
  claimOwnEfetivoMember,
  deleteEfetivoRecord,
  removeEfetivoMemberFromTable,
  restoreEfetivoMemberToTable,
  saveEfetivoEditorUids,
  saveEfetivoSheetsConfig,
  saveEfetivoStatusRecord,
  saveEfetivoStatusTagsConfig,
  subscribeEfetivoConfig,
  subscribeEfetivoMembers,
  subscribeEfetivoRecords,
  upsertEfetivoMemberDetails,
} from './efetivoService';
import {
  type GoogleCalendarSession,
  connectGoogleCalendar,
  disconnectGoogleCalendarSession,
  subscribeGoogleCalendarSession,
} from '../agenda/googleCalendarService';
import {
  type EscalaSyncPlan,
  applyPushToGoogleSheet,
  buildEscalaSyncPlan,
  getDefaultMonthYearForToday,
  parseEscalaGrid,
  readEscalaSheetValues,
} from './efetivoSheetsService';
import {
  EFETIVO_DAILY_NOTIFY_HOUR,
  EFETIVO_DAILY_NOTIFY_MINUTE,
  EFETIVO_POPUP_CUTOFF_HOUR,
  EFETIVO_STATUS_ORDER,
  EfetivoConfig,
  EfetivoCustomStatus,
  EfetivoFolgaDayCell,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  EfetivoStatus,
  EfetivoStatusColorKey,
  EfetivoStatusMeta,
  buildActiveEfetivoStatuses,
  buildHiddenBuiltInEfetivoStatuses,
  collectCoveredDatesForMember,
  computeMemberFolgaMap,
  doesAccountMatchMember,
  formatEfetivoMemberLabel,
  formatLocalDateKey,
  formatShortPtBrDate,
  isWithinEfetivoDailyWindow,
  parseRankAndWarName,
  recordHasStatus,
  resolveActiveMemberForAccount,
  resolveEfetivoStatusMeta,
  resolveMemberRecordForDate,
  slugifyEfetivoStatusId,
  statusesToSheetCode,
} from './efetivoTypes';

export interface PendingAutoSheetPush {
  spreadsheetId: string;
  spreadsheetTitle: string;
  tabName: string;
  triggerLabel: string;
  plan: EscalaSyncPlan;
}

export interface SheetAutoSyncToast {
  tone: 'success' | 'info' | 'error';
  message: string;
}

export type EfetivoCheckinMode = 'quick' | 'servico' | 'full';

const POPUP_DISMISSED_STORAGE_PREFIX = 'siscom_efetivo_popup_dismissed_v1_';

export interface EfetivoContextValue {
  /** Active members currently on the section's Efetivo table (enriched with resolved rank). */
  members: EfetivoMember[];
  /** Removed members available for one-click restore by managers. */
  removedMembers: EfetivoMember[];
  records: EfetivoRecord[];
  efetivoConfig: EfetivoConfig;
  activeStatuses: EfetivoStatusMeta[];
  hiddenBuiltInStatuses: EfetivoStatusMeta[];
  resolveStatusMeta: (status: string) => EfetivoStatusMeta;
  loading: boolean;
  todayKey: string;
  /** True for SISCOM Admins (bootstrapped owner or role === 'admin') — can delegate who edits all. */
  isEfetivoAdmin: boolean;
  /** True for SISCOM Admins + delegated editors — can edit all members, roster, and records. */
  isOwnerEditor: boolean;
  isBootstrappedOwner: boolean;
  myMember: EfetivoMember | null;
  myMemberId: EfetivoMemberId | null;
  myMemberExplicitlyLinked: boolean;
  myTodayRecord: EfetivoRecord | null;
  todayStatusByMember: Record<EfetivoMemberId, EfetivoRecord | null>;
  todayFolgaByMember: Record<EfetivoMemberId, EfetivoFolgaDayCell>;
  prontoTodayCount: number;
  informedTodayCount: number;
  popoverOpen: boolean;
  setPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  checkinModalOpen: boolean;
  setCheckinModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  checkinMode: EfetivoCheckinMode;
  setCheckinMode: React.Dispatch<React.SetStateAction<EfetivoCheckinMode>>;
  quickActionBusy: EfetivoQuickAction | null;
  executeQuickEfetivoAction: (
    action: EfetivoQuickAction,
    opts?: { dateKey?: string; background?: boolean; memberId?: EfetivoMemberId }
  ) => Promise<void>;
  sendTestDailyNotification: () => Promise<boolean>;
  tableModalOpen: boolean;
  setTableModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tableManagePanelOpen: boolean;
  setTableManagePanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tableSheetsPanelOpen: boolean;
  setTableSheetsPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openTableManager: () => void;
  openTableSheetsSync: () => void;
  hasPendingSheetSync: boolean;
  clearPendingSheetSync: () => void;
  googleSheetsSession: GoogleCalendarSession;
  sheetAutoSyncBusy: boolean;
  sheetAutoSyncToast: SheetAutoSyncToast | null;
  dismissSheetAutoSyncToast: () => void;
  pendingAutoSheetPush: PendingAutoSheetPush | null;
  confirmingAutoSheetPush: boolean;
  connectGoogleSheets: () => Promise<GoogleCalendarSession>;
  disconnectGoogleSheets: () => Promise<void>;
  syncPullFromSheetNow: (options?: {
    offerPushAfter?: boolean;
    silentIfUnchanged?: boolean;
  }) => Promise<void>;
  confirmPendingAutoSheetPush: () => Promise<void>;
  dismissPendingAutoSheetPush: () => void;
  notificationPermission: BrowserNotificationPermission;
  efetivoPushStatus: BackgroundPushStatus;
  enableDailyNotification: () => Promise<BrowserNotificationPermission>;
  canEditMember: (memberId: EfetivoMemberId) => boolean;
  dismissDailyCheckinForToday: () => void;
  saveMemberStatus: (params: {
    memberId: EfetivoMemberId;
    status: EfetivoStatus;
    secondaryStatuses?: EfetivoStatus[];
    detail: string;
    startDate: string;
    endDate: string;
    existingRecordId?: string;
  }) => Promise<void>;
  removeMemberRecord: (record: EfetivoRecord) => Promise<void>;
  addMemberToRoster: (params: {
    rank: string;
    name: string;
    linkedUid?: string;
    linkedUsername?: string;
    linkedDisplayName?: string;
    notifyDaily0630?: boolean;
    canSelfEdit?: boolean;
  }) => Promise<EfetivoMemberId>;
  updateMemberDetails: (params: {
    memberId: EfetivoMemberId;
    rank: string;
    name: string;
    order?: number;
    notifyDaily0630?: boolean;
    canSelfEdit?: boolean;
    folgaOffset?: number;
    folgaOffsetDate?: string;
    linkedUid: string;
    linkedUsername: string;
    linkedDisplayName: string;
  }) => Promise<void>;
  reorderMemberInRoster: (memberId: EfetivoMemberId, direction: -1 | 1) => Promise<void>;
  removeMemberFromRoster: (member: EfetivoMember) => Promise<void>;
  restoreMemberToRoster: (member: EfetivoMember) => Promise<void>;
  toggleGlobalEditorPermission: (
    targetUid: string,
    targetLabel: string,
    allow: boolean
  ) => Promise<void>;
  addCustomStatusTag: (params: {
    label: string;
    shortLabel?: string;
    color: EfetivoStatusColorKey;
    needsDetail: boolean;
    needsPeriod: boolean;
    resetsFolga: boolean;
  }) => Promise<string>;
  removeStatusTag: (statusValue: string) => Promise<void>;
  restoreBuiltInStatusTag: (statusValue: string) => Promise<void>;
  saveSheetsConfig: (params: {
    sheetSpreadsheetId: string;
    sheetSpreadsheetTitle: string;
    sheetTabName: string;
    sheetYear: number;
    sheetMonth: number;
    sheetLastSyncedAt?: string;
    sheetLastSyncedBy?: string;
    auditSummary?: string;
  }) => Promise<void>;
  applySheetPullToSiscom: (plan: EscalaSyncPlan) => Promise<{
    addedMembers: number;
    updatedRecords: number;
    updatedOffsets: number;
  }>;
}

const DEFAULT_MEMBERS: EfetivoMember[] = buildDefaultMembersList();
const DEFAULT_CONFIG: EfetivoConfig = buildDefaultEfetivoConfig();

const EfetivoContext = createContext<EfetivoContextValue | null>(null);

function markPopupDismissedStorage(uid: string, dateKey: string): void {
  try {
    localStorage.setItem(`${POPUP_DISMISSED_STORAGE_PREFIX}${uid}_${dateKey}`, '1');
  } catch {
    // Ignore storage errors
  }
}

function wasPopupDismissedToday(uid: string, dateKey: string): boolean {
  try {
    return localStorage.getItem(`${POPUP_DISMISSED_STORAGE_PREFIX}${uid}_${dateKey}`) === '1';
  } catch {
    return false;
  }
}

export const EfetivoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { firebaseUser, account, managedUsers } = useAuth();
  const { showToast } = useSiscomToast();
  const [rawAllMembers, setRawAllMembers] = useState<EfetivoMember[]>(DEFAULT_MEMBERS);
  const [records, setRecords] = useState<EfetivoRecord[]>([]);
  const [efetivoConfig, setEfetivoConfig] = useState<EfetivoConfig>(DEFAULT_CONFIG);
  const [membersReady, setMembersReady] = useState(false);
  const [recordsReady, setRecordsReady] = useState(false);

  const [todayKey, setTodayKey] = useState<string>(() => formatLocalDateKey(new Date()));
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [checkinModalOpen, setCheckinModalOpen] = useState(false);
  const [checkinMode, setCheckinMode] = useState<EfetivoCheckinMode>('quick');
  const [quickActionBusy, setQuickActionBusy] = useState<EfetivoQuickAction | null>(null);
  const [pendingQuickAction, setPendingQuickAction] = useState<{
    action: EfetivoQuickAction;
    dateKey?: string;
    background?: boolean;
  } | null>(null);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableManagePanelOpen, setTableManagePanelOpen] = useState(false);
  const [tableSheetsPanelOpen, setTableSheetsPanelOpen] = useState(false);
  const [hasPendingSheetSync, setHasPendingSheetSync] = useState(false);

  const [googleSheetsSession, setGoogleSheetsSession] = useState<GoogleCalendarSession>({
    connected: false,
    email: null,
    displayName: null,
  });
  const [sheetAutoSyncBusy, setSheetAutoSyncBusy] = useState(false);
  const [sheetAutoSyncToast, setSheetAutoSyncToast] = useState<SheetAutoSyncToast | null>(null);
  const [pendingAutoSheetPush, setPendingAutoSheetPush] = useState<PendingAutoSheetPush | null>(null);
  const [confirmingAutoSheetPush, setConfirmingAutoSheetPush] = useState(false);

  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermission>(() => getBrowserNotificationPermission());
  const [efetivoPushStatus, setEfetivoPushStatus] = useState<BackgroundPushStatus>('inactive');

  const autoPopupTriggeredForKeyRef = useRef<string | null>(null);
  const ownerHydratedMembersRef = useRef<Set<string>>(new Set());
  const lastAutoLoginSyncedKeyRef = useRef<string>('');
  const lastAutoPullMsRef = useRef<number>(0);
  const sheetSyncInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    return subscribeGoogleCalendarSession(setGoogleSheetsSession);
  }, []);

  useEffect(() => {
    if (!sheetAutoSyncToast) return;
    const timeoutMs = sheetAutoSyncToast.tone === 'error' ? 9000 : 5500;
    const timer = window.setTimeout(() => {
      setSheetAutoSyncToast(null);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [sheetAutoSyncToast]);

  // Keep todayKey fresh past midnight
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = formatLocalDateKey(new Date());
      setTodayKey((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Handle interactive daily notification actions & direct check-in launches (URL + Service Worker)
  useEffect(() => {
    const parseQuickAction = (raw: string | null): EfetivoQuickAction | null => {
      if (raw === 'pronto' || raw === 'dispensado' || raw === 'servico' || raw === 'outros') {
        return raw;
      }
      return null;
    };

    try {
      const url = new URL(window.location.href);
      const quickParam = parseQuickAction(url.searchParams.get('quickEfetivoAction'));
      const quickDate = url.searchParams.get('quickEfetivoDate') || undefined;
      const openFlag = url.searchParams.get('openEfetivoCheckin') === '1';

      if (quickParam) {
        setPendingQuickAction({ action: quickParam, dateKey: quickDate, background: false });
        url.searchParams.delete('quickEfetivoAction');
        url.searchParams.delete('quickEfetivoDate');
        url.searchParams.delete('openEfetivoCheckin');
        window.history.replaceState(
          window.history.state,
          '',
          `${url.pathname}${url.search}${url.hash}`
        );
      } else if (openFlag) {
        setCheckinMode('quick');
        setCheckinModalOpen(true);
        url.searchParams.delete('openEfetivoCheckin');
        window.history.replaceState(
          window.history.state,
          '',
          `${url.pathname}${url.search}${url.hash}`
        );
      }
    } catch {
      // ignore URL errors
    }

    const handleFallbackWindowOpen = () => {
      setCheckinMode('quick');
      setCheckinModalOpen(true);
    };
    window.addEventListener('siscom-open-efetivo-checkin', handleFallbackWindowOpen);

    const handleSwMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== 'object') return;
      if (event.data.type === 'SISCOM_QUICK_EFETIVO_ACTION') {
        const parsed = parseQuickAction(
          typeof event.data.action === 'string' ? event.data.action : null
        );
        if (parsed) {
          setPendingQuickAction({
            action: parsed,
            dateKey: typeof event.data.dateKey === 'string' ? event.data.dateKey : undefined,
            background: Boolean(event.data.background),
          });
        }
        return;
      }
      if (event.data.type === 'SISCOM_OPEN_EFETIVO_CHECKIN') {
        setCheckinMode('quick');
        setCheckinModalOpen(true);
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.removeEventListener('siscom-open-efetivo-checkin', handleFallbackWindowOpen);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, []);

  const isBootstrappedOwner = useMemo(
    () => isBootstrappedGoogleUser(firebaseUser),
    [firebaseUser]
  );

  // Subscribe to shared Efetivo roster, records, and permissions config once signed in
  useEffect(() => {
    if (!firebaseUser || !account?.active) {
      setRawAllMembers(DEFAULT_MEMBERS);
      setRecords([]);
      setEfetivoConfig(DEFAULT_CONFIG);
      setMembersReady(false);
      setRecordsReady(false);
      setPopoverOpen(false);
      setCheckinModalOpen(false);
      setTableModalOpen(false);
      setTableManagePanelOpen(false);
      autoPopupTriggeredForKeyRef.current = null;
      ownerHydratedMembersRef.current.clear();
      return;
    }

    const unsubMembers = subscribeEfetivoMembers(
      (list) => {
        setRawAllMembers(list);
        setMembersReady(true);
      },
      () => {
        setMembersReady(true);
      }
    );

    const unsubRecords = subscribeEfetivoRecords(
      (list) => {
        setRecords(list);
        setRecordsReady(true);
      },
      () => {
        setRecordsReady(true);
      }
    );

    const unsubConfig = subscribeEfetivoConfig(
      (cfg) => {
        setEfetivoConfig(cfg);
      },
      () => {
        setEfetivoConfig(DEFAULT_CONFIG);
      }
    );

    return () => {
      unsubMembers();
      unsubRecords();
      unsubConfig();
    };
  }, [firebaseUser, account?.active]);

  const loading = Boolean(firebaseUser && account?.active && (!membersReady || !recordsReady));

  // SISCOM Admins (bootstrapped Google owner OR any active account with role === 'admin')
  // always have full control over everything, including delegating who else can edit all.
  const isEfetivoAdmin = useMemo(() => {
    if (isBootstrappedOwner) return true;
    return Boolean(account?.active && account.role === 'admin');
  }, [isBootstrappedOwner, account?.active, account?.role]);

  // Managers who can edit ALL military members' statuses, periods, and table participation:
  // SISCOM Admins + any user explicitly authorized in /efetivo_config/settings.editorUids.
  const isOwnerEditor = useMemo(() => {
    if (isEfetivoAdmin) return true;
    if (account?.active && efetivoConfig.editorUids.includes(account.uid)) {
      return true;
    }
    return false;
  }, [isEfetivoAdmin, account?.active, account?.uid, efetivoConfig.editorUids]);

  const openTableManager = useCallback(() => {
    setTableSheetsPanelOpen(false);
    setTableManagePanelOpen(true);
    setTableModalOpen(true);
  }, []);

  const openTableSheetsSync = useCallback(() => {
    setTableManagePanelOpen(false);
    setTableSheetsPanelOpen(true);
    setTableModalOpen(true);
  }, []);

  const clearPendingSheetSync = useCallback(() => {
    setHasPendingSheetSync(false);
  }, []);

  // Enrich active/removed members with rank parsed from linked/matched SISCOM accounts
  const { members, removedMembers } = useMemo(() => {
    const activeAccounts = managedUsers.filter((u) => u.active);
    const enriched = rawAllMembers.map((m) => {
      let resolvedRank = m.rank;

      // 1. Try from linkedDisplayName already persisted on the Efetivo doc
      if (!resolvedRank && m.linkedDisplayName) {
        const parsed = parseRankAndWarName(m.linkedDisplayName);
        if (parsed.rank) resolvedRank = parsed.rank;
      }

      // 2. If admin has managedUsers loaded, match by linkedUid or smart war-name match
      if (!resolvedRank && activeAccounts.length > 0) {
        const matchedUser =
          (m.linkedUid ? activeAccounts.find((u) => u.uid === m.linkedUid) : undefined) ||
          activeAccounts.find((u) =>
            doesAccountMatchMember(
              {
                uid: u.uid,
                username: u.username,
                displayName: u.displayName,
              },
              m
            )
          );
        if (matchedUser) {
          const parsed = parseRankAndWarName(matchedUser.displayName);
          if (parsed.rank) resolvedRank = parsed.rank;
        }
      }

      // 3. If current logged-in user matches this slot, use their own account displayName rank
      if (
        !resolvedRank &&
        account?.displayName &&
        doesAccountMatchMember(
          {
            uid: account.uid,
            username: account.username,
            displayName: account.displayName,
            email: firebaseUser?.email,
            isBootstrappedOwner,
          },
          m
        )
      ) {
        const parsed = parseRankAndWarName(account.displayName);
        if (parsed.rank) resolvedRank = parsed.rank;
      }

      return resolvedRank === m.rank ? m : { ...m, rank: resolvedRank };
    });

    return {
      members: enriched.filter((m) => m.active !== false),
      removedMembers: enriched.filter((m) => m.active === false),
    };
  }, [rawAllMembers, managedUsers, account, firebaseUser?.email, isBootstrappedOwner]);

  // Guarded once-per-session owner sync: automatically persists missing ranks & account links
  // from existing SISCOM user accounts into Firestore so EVERY section member sees ranks too.
  useEffect(() => {
    if (!isOwnerEditor || !account?.uid || !membersReady || managedUsers.length === 0) return;

    const activeAccounts = managedUsers.filter((u) => u.active);
    if (activeAccounts.length === 0) return;

    const usedUids = new Set(
      rawAllMembers.filter((m) => m.active !== false && m.linkedUid).map((m) => m.linkedUid)
    );

    const pendingUpdates: Array<{
      member: EfetivoMember;
      nextRank: string;
      linkedUid: string;
      linkedUsername: string;
      linkedDisplayName: string;
    }> = [];

    for (const m of rawAllMembers) {
      if (m.active === false) continue;
      if (ownerHydratedMembersRef.current.has(m.id)) continue;

      const byUid = m.linkedUid ? activeAccounts.find((u) => u.uid === m.linkedUid) : undefined;
      const byName = !byUid
        ? activeAccounts.find(
            (u) =>
              !usedUids.has(u.uid) &&
              doesAccountMatchMember(
                {
                  uid: u.uid,
                  username: u.username,
                  displayName: u.displayName,
                },
                m
              )
          )
        : undefined;

      const matched = byUid || byName;
      if (!matched) continue;

      const parsed = parseRankAndWarName(matched.displayName);
      const nextRank = m.rank || parsed.rank;
      const nextUid = m.linkedUid || matched.uid;
      const nextUsername = m.linkedUsername || matched.username;
      const nextDisplayName = m.linkedDisplayName || matched.displayName;

      const needsWrite =
        (Boolean(nextRank) && nextRank !== m.rank) ||
        (Boolean(nextUid) && nextUid !== m.linkedUid);

      if (needsWrite) {
        ownerHydratedMembersRef.current.add(m.id);
        if (nextUid) usedUids.add(nextUid);
        pendingUpdates.push({
          member: m,
          nextRank,
          linkedUid: nextUid,
          linkedUsername: nextUsername,
          linkedDisplayName: nextDisplayName,
        });
      }
    }

    if (pendingUpdates.length === 0) return;

    for (const item of pendingUpdates) {
      void upsertEfetivoMemberDetails({
        memberId: item.member.id,
        rank: item.nextRank,
        name: item.member.name,
        order: item.member.order,
        active: true,
        notifyDaily0630: item.member.notifyDaily0630 !== false,
        canSelfEdit: item.member.canSelfEdit !== false,
        linkedUid: item.linkedUid,
        linkedUsername: item.linkedUsername,
        linkedDisplayName: item.linkedDisplayName,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
        silentAudit: true,
      }).catch(() => {
        // Non-fatal background rank sync
      });
    }
  }, [isOwnerEditor, account?.uid, account?.displayName, account?.username, membersReady, managedUsers, rawAllMembers]);

  // Identify logged-in user's active member slot strictly among ACTIVE roster members
  const { member: myMember, explicitlyLinked: myMemberExplicitlyLinked } = useMemo(
    () =>
      resolveActiveMemberForAccount(members, {
        uid: account?.uid,
        username: account?.username,
        displayName: account?.displayName,
        email: firebaseUser?.email,
        isBootstrappedOwner,
      }),
    [
      members,
      account?.uid,
      account?.username,
      account?.displayName,
      firebaseUser?.email,
      isBootstrappedOwner,
    ]
  );

  const myMemberId = myMember?.id ?? null;

  const todayStatusByMember = useMemo(() => {
    const map: Record<EfetivoMemberId, EfetivoRecord | null> = {};
    for (const m of members) {
      map[m.id] = resolveMemberRecordForDate(m.id, todayKey, records);
    }
    return map;
  }, [members, records, todayKey]);

  const activeStatuses = useMemo(
    () => buildActiveEfetivoStatuses(efetivoConfig),
    [efetivoConfig]
  );

  const hiddenBuiltInStatuses = useMemo(
    () => buildHiddenBuiltInEfetivoStatuses(efetivoConfig),
    [efetivoConfig]
  );

  const resolveStatusMeta = useCallback(
    (status: string) => resolveEfetivoStatusMeta(status, efetivoConfig.customStatuses),
    [efetivoConfig.customStatuses]
  );

  const todayFolgaByMember = useMemo(() => {
    const map: Record<EfetivoMemberId, EfetivoFolgaDayCell> = {};
    for (const m of members) {
      const computed = computeMemberFolgaMap(m, [todayKey], records, efetivoConfig.customStatuses);
      map[m.id] = computed[todayKey] || {
        folgaCount: 0,
        isOffDayX: false,
        sheetCode: '',
      };
    }
    return map;
  }, [members, records, todayKey, efetivoConfig.customStatuses]);

  const myTodayRecord = myMemberId ? todayStatusByMember[myMemberId] ?? null : null;

  const { prontoTodayCount, informedTodayCount } = useMemo(() => {
    let pronto = 0;
    let informed = 0;
    for (const m of members) {
      const rec = todayStatusByMember[m.id];
      if (rec) {
        informed++;
        if (recordHasStatus(rec, 'pronto')) pronto++;
      }
    }
    return { prontoTodayCount: pronto, informedTodayCount: informed };
  }, [members, todayStatusByMember]);

  // Daily 06:30–07:00 check-in prompt + OS notification strictly for active members
  // on the Efetivo roster, every day on every logged-in device (regardless of OS permission).
  useEffect(() => {
    if (!firebaseUser || !account?.active) return;
    if (!membersReady || !recordsReady) return;
    if (account.mustChangePassword || account.securityQuestionSetup === false) return;
    if (!myMember || myMember.notifyDaily0630 === false) return;

    const runDailyWindowCheck = () => {
      const perm = getBrowserNotificationPermission();
      setNotificationPermission(perm);

      const now = new Date();
      if (!isWithinEfetivoDailyWindow(now)) return;

      const nowKey = formatLocalDateKey(now);
      if (myTodayRecord) {
        // Already informed today OR covered by an active multi-day status
        return;
      }

      // 1. Always show the in-app Situação do Dia prompt on every logged-in device of this Efetivo member (06:30–07:00),
      // even when OS notifications were not authorized or are blocked.
      const triggerKey = `${account.uid}_${myMember.id}_${nowKey}`;
      if (
        autoPopupTriggeredForKeyRef.current !== triggerKey &&
        !wasPopupDismissedToday(account.uid, nowKey)
      ) {
        autoPopupTriggeredForKeyRef.current = triggerKey;
        setCheckinMode('quick');
        setCheckinModalOpen(true);
      }

      // 2. Also fire the interactive OS notification once per day when permission is granted.
      if (perm === 'granted' && !hasEfetivoNotifiedLocallyToday(account.uid, nowKey)) {
        markEfetivoNotifiedLocallyToday(account.uid, nowKey);
        void dispatchLocalEfetivoNotification(formatEfetivoMemberLabel(myMember), nowKey);
      }
    };

    const initialTimer = window.setTimeout(runDailyWindowCheck, 350);
    const interval = window.setInterval(runDailyWindowCheck, 30_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        runDailyWindowCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [
    firebaseUser,
    account?.active,
    account?.uid,
    account?.mustChangePassword,
    account?.securityQuestionSetup,
    membersReady,
    recordsReady,
    myMember,
    myTodayRecord,
  ]);

  // Synchronize daily 06:30–07:00 push schedule strictly for active Efetivo roster members
  const syncMyEfetivoNotificationSchedule = useCallback(async (): Promise<BackgroundPushStatus> => {
    if (!firebaseUser || !account?.active) {
      setEfetivoPushStatus('inactive');
      return 'inactive';
    }

    const enabled = Boolean(myMember && myMember.notifyDaily0630 !== false);
    const alreadyUpdatedDates = myMember
      ? collectCoveredDatesForMember(myMember.id, todayKey, records, 45)
      : [];

    const payload = {
      enabled,
      memberId: myMember?.id || '',
      memberLabel: myMember ? formatEfetivoMemberLabel(myMember) : '',
      targetHour: EFETIVO_DAILY_NOTIFY_HOUR,
      targetMinute: EFETIVO_DAILY_NOTIFY_MINUTE,
      alreadyUpdatedDates,
    };

    try {
      const idToken = await firebaseUser.getIdToken();
      const status = await syncEfetivoDailyPush({
        idToken,
        userId: account.uid,
        payload,
      });
      setEfetivoPushStatus(status);
      return status;
    } catch {
      setEfetivoPushStatus('sw-only');
      return 'sw-only';
    }
  }, [firebaseUser, account?.active, account?.uid, myMember, todayKey, records]);

  useEffect(() => {
    if (!firebaseUser || !account?.active) return;
    if (!membersReady || !recordsReady) return;
    void syncMyEfetivoNotificationSchedule();
  }, [
    firebaseUser,
    account?.active,
    membersReady,
    recordsReady,
    notificationPermission,
    syncMyEfetivoNotificationSchedule,
  ]);

  // Automatically offer OS notification enrollment once per device for active Efetivo roster members
  // on first interaction (browsers require a user gesture to show the native permission dialog).
  useEffect(() => {
    if (!firebaseUser || !account?.active) return;
    if (!membersReady || !myMember || myMember.notifyDaily0630 === false) return;
    if (account.mustChangePassword || account.securityQuestionSetup === false) return;
    if (getBrowserNotificationPermission() !== 'default') return;

    const autoPromptKey = `siscom_efetivo_auto_notif_ask_v1_${account.uid}`;
    try {
      if (localStorage.getItem(autoPromptKey) === '1') return;
    } catch {
      // ignore storage errors
    }

    let triggered = false;
    const handleFirstGesture = () => {
      if (triggered) return;
      triggered = true;
      window.removeEventListener('pointerdown', handleFirstGesture, true);
      window.removeEventListener('keydown', handleFirstGesture, true);
      try {
        localStorage.setItem(autoPromptKey, '1');
      } catch {
        // ignore storage errors
      }
      if (getBrowserNotificationPermission() !== 'default') return;
      void requestBrowserNotificationPermission().then((perm) => {
        setNotificationPermission(perm);
        if (perm === 'granted') {
          void syncMyEfetivoNotificationSchedule();
        } else if (perm === 'unsupported') {
          setEfetivoPushStatus('unsupported');
        } else {
          setEfetivoPushStatus('inactive');
        }
      });
    };

    window.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { capture: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture, true);
      window.removeEventListener('keydown', handleFirstGesture, true);
    };
  }, [
    firebaseUser,
    account?.active,
    account?.uid,
    account?.mustChangePassword,
    account?.securityQuestionSetup,
    membersReady,
    myMember,
    syncMyEfetivoNotificationSchedule,
  ]);

  const enableDailyNotification = useCallback(async () => {
    const perm = await requestBrowserNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      await syncMyEfetivoNotificationSchedule();
    } else if (perm === 'unsupported') {
      setEfetivoPushStatus('unsupported');
    } else {
      setEfetivoPushStatus('inactive');
    }
    return perm;
  }, [syncMyEfetivoNotificationSchedule]);

  const canEditMember = useCallback(
    (memberId: EfetivoMemberId): boolean => {
      if (!account?.active) return false;
      if (isOwnerEditor) return true;
      const slot = members.find((m) => m.id === memberId);
      return Boolean(slot && slot.active !== false);
    },
    [account?.active, isOwnerEditor, members]
  );

  const dismissDailyCheckinForToday = useCallback(() => {
    if (account?.uid) {
      markPopupDismissedStorage(account.uid, todayKey);
    }
    setCheckinModalOpen(false);
    setCheckinMode('quick');
  }, [account?.uid, todayKey]);

  const dismissSheetAutoSyncToast = useCallback(() => {
    setSheetAutoSyncToast(null);
  }, []);

  const dismissPendingAutoSheetPush = useCallback(() => {
    setPendingAutoSheetPush(null);
  }, []);

  const connectGoogleSheets = useCallback(async () => {
    return connectGoogleCalendar('');
  }, []);

  const disconnectGoogleSheets = useCallback(async () => {
    await disconnectGoogleCalendarSession();
    setPendingAutoSheetPush(null);
    lastAutoLoginSyncedKeyRef.current = '';
  }, []);

  const prepareAutoSheetPushAfterEdit = useCallback(
    async (
      nextRecords: EfetivoRecord[],
      nextMembers: EfetivoMember[],
      triggerLabel: string
    ) => {
      const spreadsheetId = (efetivoConfig.sheetSpreadsheetId || '').trim();
      const tabName = (efetivoConfig.sheetTabName || '').trim();
      if (!spreadsheetId || !tabName) return;

      if (!googleSheetsSession.connected) {
        setHasPendingSheetSync(true);
        return;
      }

      if (sheetSyncInFlightRef.current) {
        setHasPendingSheetSync(true);
        return;
      }

      sheetSyncInFlightRef.current = true;
      setSheetAutoSyncBusy(true);
      try {
        const fallback = getDefaultMonthYearForToday(todayKey);
        const grid = await readEscalaSheetValues(spreadsheetId, tabName);
        const parsed = parseEscalaGrid(
          grid,
          efetivoConfig.sheetYear || fallback.year,
          efetivoConfig.sheetMonth || fallback.month,
          efetivoConfig.customStatuses
        );
        const plan = buildEscalaSyncPlan({
          parsed,
          tabName,
          members: nextMembers,
          records: nextRecords,
          includePullFromSheet: false,
          customStatuses: efetivoConfig.customStatuses,
        });

        if (plan.totalSheetCellsToWrite > 0) {
          setHasPendingSheetSync(true);
          setPendingAutoSheetPush({
            spreadsheetId,
            spreadsheetTitle: efetivoConfig.sheetSpreadsheetTitle || 'Planilha de Escala',
            tabName,
            triggerLabel,
            plan,
          });
        } else {
          setHasPendingSheetSync(false);
        }
      } catch (err) {
        setHasPendingSheetSync(true);
        setSheetAutoSyncToast({
          tone: 'error',
          message:
            err instanceof Error
              ? `Planilha: ${err.message}`
              : 'Não foi possível preparar a atualização automática da planilha.',
        });
      } finally {
        sheetSyncInFlightRef.current = false;
        setSheetAutoSyncBusy(false);
      }
    },
    [
      efetivoConfig.sheetSpreadsheetId,
      efetivoConfig.sheetSpreadsheetTitle,
      efetivoConfig.sheetTabName,
      efetivoConfig.sheetYear,
      efetivoConfig.sheetMonth,
      efetivoConfig.customStatuses,
      googleSheetsSession.connected,
      todayKey,
    ]
  );

  const saveMemberStatus = useCallback(
    async (params: {
      memberId: EfetivoMemberId;
      status: EfetivoStatus;
      secondaryStatuses?: EfetivoStatus[];
      detail: string;
      startDate: string;
      endDate: string;
      existingRecordId?: string;
    }) => {
      if (!account?.uid) throw new Error('Faça login para salvar o pronto.');
      const targetMember = members.find((m) => m.id === params.memberId);
      if (!targetMember) throw new Error('Militar não encontrado no efetivo ativo.');

      const parsedOwn = parseRankAndWarName(account.displayName || '');

      if (
        !isOwnerEditor &&
        params.memberId === myMemberId &&
        params.memberId !== 'paulo_silva' &&
        targetMember.canSelfEdit !== false &&
        (!targetMember.linkedUid ||
          (targetMember.linkedUid === account.uid && !targetMember.rank && parsedOwn.rank))
      ) {
        try {
          await claimOwnEfetivoMember({
            memberId: params.memberId,
            uid: account.uid,
            username: account.username,
            displayName: account.displayName,
            inferredRank: parsedOwn.rank,
          });
        } catch {
          // Non-fatal: status update still proceeds for any active user
        }
      }

      const cleanSecondary = Array.isArray(params.secondaryStatuses)
        ? Array.from(new Set(params.secondaryStatuses.filter((s) => s && s !== params.status))).slice(0, 4)
        : [];

      const savedId = await saveEfetivoStatusRecord({
        memberId: params.memberId,
        memberLabel: formatEfetivoMemberLabel(targetMember),
        status: params.status,
        secondaryStatuses: cleanSecondary,
        detail: params.detail,
        startDate: params.startDate,
        endDate: params.endDate,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
        existingRecordId: params.existingRecordId,
        customStatuses: efetivoConfig.customStatuses,
      });

      if (
        params.memberId === myMemberId &&
        params.startDate <= todayKey &&
        params.endDate >= todayKey
      ) {
        markPopupDismissedStorage(account.uid, todayKey);
      }

      if (efetivoConfig.sheetSpreadsheetId && efetivoConfig.sheetTabName) {
        const optimisticRecord: EfetivoRecord = {
          id: savedId,
          memberId: params.memberId,
          status: params.status,
          ...(cleanSecondary.length > 0 ? { secondaryStatuses: cleanSecondary } : {}),
          detail: params.detail,
          startDate: params.startDate,
          endDate: params.endDate,
          sectionScope: 'siscom',
          createdByUid: account.uid,
          createdByName: account.displayName || account.username,
          updatedByUid: account.uid,
          updatedByName: account.displayName || account.username,
        };
        const nextRecords = [
          ...records.filter(
            (r) =>
              r.id !== savedId &&
              !(
                r.memberId === params.memberId &&
                r.startDate === params.startDate &&
                r.endDate === params.endDate
              )
          ),
          optimisticRecord,
        ];
        const allStatuses: EfetivoStatus[] = [params.status, ...cleanSecondary];
        const combinedLabel = allStatuses
          .map((s) => resolveEfetivoStatusMeta(s, efetivoConfig.customStatuses).label)
          .join(' + ');
        const sheetToken = statusesToSheetCode(allStatuses, efetivoConfig.customStatuses);
        const dateLabel =
          params.startDate === params.endDate
            ? formatShortPtBrDate(params.startDate)
            : `${formatShortPtBrDate(params.startDate)} a ${formatShortPtBrDate(params.endDate)}`;
        void prepareAutoSheetPushAfterEdit(
          nextRecords,
          members,
          `${formatEfetivoMemberLabel(targetMember)} · ${dateLabel} → ${combinedLabel} (${sheetToken} na planilha)`
        );
      } else if (efetivoConfig.sheetSpreadsheetId) {
        setHasPendingSheetSync(true);
      }
    },
    [
      account,
      members,
      records,
      isOwnerEditor,
      myMemberId,
      todayKey,
      efetivoConfig.sheetSpreadsheetId,
      efetivoConfig.sheetTabName,
      efetivoConfig.customStatuses,
      prepareAutoSheetPushAfterEdit,
    ]
  );

  const removeMemberRecord = useCallback(
    async (record: EfetivoRecord) => {
      if (!canEditMember(record.memberId)) {
        throw new Error('Você não tem permissão para remover este registro.');
      }
      const target =
        members.find((m) => m.id === record.memberId) ||
        removedMembers.find((m) => m.id === record.memberId);
      const label = target ? formatEfetivoMemberLabel(target) : record.memberId;
      await deleteEfetivoRecord(record, label, efetivoConfig.customStatuses);
      if (efetivoConfig.sheetSpreadsheetId && efetivoConfig.sheetTabName) {
        const nextRecords = records.filter((r) => r.id !== record.id);
        void prepareAutoSheetPushAfterEdit(
          nextRecords,
          members,
          `Registro removido: ${label} (${formatShortPtBrDate(record.startDate)})`
        );
      } else if (efetivoConfig.sheetSpreadsheetId) {
        setHasPendingSheetSync(true);
      }
    },
    [
      canEditMember,
      members,
      removedMembers,
      records,
      efetivoConfig.sheetSpreadsheetId,
      efetivoConfig.sheetTabName,
      efetivoConfig.customStatuses,
      prepareAutoSheetPushAfterEdit,
    ]
  );

  const addMemberToRoster = useCallback(
    async (params: {
      rank: string;
      name: string;
      linkedUid?: string;
      linkedUsername?: string;
      linkedDisplayName?: string;
      notifyDaily0630?: boolean;
      canSelfEdit?: boolean;
    }) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente gestores autorizados podem adicionar militares à tabela.');
      }
      const maxOrder = rawAllMembers.reduce((max, m) => Math.max(max, m.order || 0), 0);
      const newId = await addEfetivoMember({
        rank: params.rank,
        name: params.name,
        linkedUid: params.linkedUid,
        linkedUsername: params.linkedUsername,
        linkedDisplayName: params.linkedDisplayName,
        notifyDaily0630: params.notifyDaily0630,
        canSelfEdit: params.canSelfEdit,
        order: maxOrder + 1,
        existingIds: rawAllMembers.map((m) => m.id),
        actorUid: account.uid,
        actorName: account.displayName || account.username,
      });

      if (efetivoConfig.sheetSpreadsheetId && efetivoConfig.sheetTabName) {
        const newMember: EfetivoMember = {
          id: newId,
          rank: params.rank,
          name: params.name,
          order: maxOrder + 1,
          active: true,
          notifyDaily0630: params.notifyDaily0630 !== false,
          canSelfEdit: params.canSelfEdit !== false,
          linkedUid: params.linkedUid || '',
          linkedUsername: params.linkedUsername || '',
          linkedDisplayName: params.linkedDisplayName || '',
          sectionScope: 'siscom',
        };
        void prepareAutoSheetPushAfterEdit(
          records,
          [...members, newMember],
          `Novo militar adicionado ao efetivo: ${formatEfetivoMemberLabel(newMember)}`
        );
      }

      return newId;
    },
    [
      account,
      isOwnerEditor,
      rawAllMembers,
      members,
      records,
      efetivoConfig.sheetSpreadsheetId,
      efetivoConfig.sheetTabName,
      prepareAutoSheetPushAfterEdit,
    ]
  );

  const updateMemberDetails = useCallback(
    async (params: {
      memberId: EfetivoMemberId;
      rank: string;
      name: string;
      order?: number;
      notifyDaily0630?: boolean;
      canSelfEdit?: boolean;
      folgaOffset?: number;
      folgaOffsetDate?: string;
      linkedUid: string;
      linkedUsername: string;
      linkedDisplayName: string;
    }) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente gestores autorizados podem editar militares do efetivo.');
      }
      const existing = rawAllMembers.find((m) => m.id === params.memberId);
      await upsertEfetivoMemberDetails({
        memberId: params.memberId,
        rank: params.rank,
        name: params.name,
        order: params.order ?? existing?.order ?? 10,
        active: existing?.active !== false,
        notifyDaily0630: params.notifyDaily0630 ?? existing?.notifyDaily0630 ?? true,
        canSelfEdit: params.canSelfEdit ?? existing?.canSelfEdit ?? true,
        folgaOffset: params.folgaOffset ?? existing?.folgaOffset,
        folgaOffsetDate: params.folgaOffsetDate ?? existing?.folgaOffsetDate,
        linkedUid: params.linkedUid,
        linkedUsername: params.linkedUsername,
        linkedDisplayName: params.linkedDisplayName,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
      });
    },
    [account, isOwnerEditor, rawAllMembers]
  );

  const reorderMemberInRoster = useCallback(
    async (memberId: EfetivoMemberId, direction: -1 | 1) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente gestores autorizados podem reordenar a tabela.');
      }
      const idx = members.findIndex((m) => m.id === memberId);
      if (idx < 0) return;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= members.length) return;

      const current = members[idx];
      const neighbor = members[targetIdx];
      // Assign distinct sequential orders based on current display order
      const currentNewOrder = targetIdx + 1;
      const neighborNewOrder = idx + 1;
      const actorName = account.displayName || account.username;

      await Promise.all([
        upsertEfetivoMemberDetails({
          memberId: current.id,
          rank: current.rank,
          name: current.name,
          order: currentNewOrder,
          active: true,
          notifyDaily0630: current.notifyDaily0630 !== false,
          canSelfEdit: current.canSelfEdit !== false,
          linkedUid: current.linkedUid || '',
          linkedUsername: current.linkedUsername || '',
          linkedDisplayName: current.linkedDisplayName || '',
          actorUid: account.uid,
          actorName,
          silentAudit: true,
        }),
        upsertEfetivoMemberDetails({
          memberId: neighbor.id,
          rank: neighbor.rank,
          name: neighbor.name,
          order: neighborNewOrder,
          active: true,
          notifyDaily0630: neighbor.notifyDaily0630 !== false,
          canSelfEdit: neighbor.canSelfEdit !== false,
          linkedUid: neighbor.linkedUid || '',
          linkedUsername: neighbor.linkedUsername || '',
          linkedDisplayName: neighbor.linkedDisplayName || '',
          actorUid: account.uid,
          actorName,
          silentAudit: true,
        }),
      ]);
    },
    [account, isOwnerEditor, members]
  );

  const removeMemberFromRoster = useCallback(
    async (member: EfetivoMember) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente gestores autorizados podem retirar militares da tabela.');
      }
      await removeEfetivoMemberFromTable({
        member,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
      });
    },
    [account, isOwnerEditor]
  );

  const restoreMemberToRoster = useCallback(
    async (member: EfetivoMember) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente gestores autorizados podem reincluir militares na tabela.');
      }
      await restoreEfetivoMemberToTable({
        member,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
      });
    },
    [account, isOwnerEditor]
  );

  const toggleGlobalEditorPermission = useCallback(
    async (targetUid: string, targetLabel: string, allow: boolean) => {
      if (!account?.uid || !isEfetivoAdmin) {
        throw new Error('Somente administradores podem alterar quem pode editar o efetivo de todos.');
      }
      const next = allow
        ? Array.from(new Set([...efetivoConfig.editorUids, targetUid]))
        : efetivoConfig.editorUids.filter((id) => id !== targetUid);
      await saveEfetivoEditorUids({
        editorUids: next,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
        auditSummary: allow
          ? `Autorizou ${targetLabel} a alterar o Pronto da Seção de todos`
          : `Removeu permissão de edição geral de ${targetLabel} no Pronto da Seção`,
      });
    },
    [account, isEfetivoAdmin, efetivoConfig.editorUids]
  );

  const addCustomStatusTag = useCallback(
    async (params: {
      label: string;
      shortLabel?: string;
      color: EfetivoStatusColorKey;
      needsDetail: boolean;
      needsPeriod: boolean;
      resetsFolga: boolean;
    }): Promise<string> => {
      if (!account?.uid || !isEfetivoAdmin) {
        throw new Error('Somente administradores podem adicionar etiquetas.');
      }
      const cleanLabel = params.label.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!cleanLabel) {
        throw new Error('Informe o nome da nova etiqueta.');
      }
      const cleanShort =
        (params.shortLabel || '').replace(/\s+/g, ' ').trim().slice(0, 16) ||
        cleanLabel.slice(0, 14);

      const currentDisabled = efetivoConfig.disabledStatuses || [];
      const currentCustom = efetivoConfig.customStatuses || [];
      if (currentCustom.length >= 20) {
        throw new Error('Limite máximo de 20 etiquetas personalizadas atingido.');
      }

      const baseSlug = slugifyEfetivoStatusId(cleanLabel);
      const isBuiltIn = (EFETIVO_STATUS_ORDER as readonly string[]).includes(baseSlug);

      // If it matches a currently hidden built-in status, simply restore it
      if (isBuiltIn && currentDisabled.includes(baseSlug)) {
        const nextDisabled = currentDisabled.filter((s) => s !== baseSlug);
        await saveEfetivoStatusTagsConfig({
          disabledStatuses: nextDisabled,
          customStatuses: currentCustom,
          actorUid: account.uid,
          actorName: account.displayName || account.username,
          auditSummary: `Reativou etiqueta "${cleanLabel}" no Pronto da Seção`,
        });
        return baseSlug;
      }

      const usedIds = new Set<string>([
        ...EFETIVO_STATUS_ORDER,
        ...currentCustom.map((c) => c.value),
      ]);
      let candidateId = baseSlug;
      let suffix = 2;
      while (usedIds.has(candidateId) && suffix < 99) {
        candidateId = `${baseSlug.slice(0, 28)}_${suffix}`;
        suffix++;
      }

      const newTag: EfetivoCustomStatus = {
        value: candidateId,
        label: cleanLabel,
        shortLabel: cleanShort,
        color: params.color,
        needsDetail: Boolean(params.needsDetail),
        needsPeriod: Boolean(params.needsPeriod),
        resetsFolga: Boolean(params.resetsFolga),
      };

      await saveEfetivoStatusTagsConfig({
        disabledStatuses: currentDisabled,
        customStatuses: [...currentCustom, newTag],
        actorUid: account.uid,
        actorName: account.displayName || account.username,
        auditSummary: `Adicionou etiqueta "${cleanLabel}" no Pronto da Seção`,
      });
      return candidateId;
    },
    [account, isEfetivoAdmin, efetivoConfig.disabledStatuses, efetivoConfig.customStatuses]
  );

  const removeStatusTag = useCallback(
    async (statusValue: string) => {
      if (!account?.uid || !isEfetivoAdmin) {
        throw new Error('Somente administradores podem remover etiquetas.');
      }
      if (activeStatuses.length <= 1) {
        throw new Error('Mantenha pelo menos uma etiqueta ativa no Pronto da Seção.');
      }
      const currentDisabled = efetivoConfig.disabledStatuses || [];
      const currentCustom = efetivoConfig.customStatuses || [];
      const meta = resolveEfetivoStatusMeta(statusValue, currentCustom);
      const isBuiltIn = (EFETIVO_STATUS_ORDER as readonly string[]).includes(statusValue);

      if (isBuiltIn) {
        const nextDisabled = Array.from(new Set([...currentDisabled, statusValue]));
        await saveEfetivoStatusTagsConfig({
          disabledStatuses: nextDisabled,
          customStatuses: currentCustom,
          actorUid: account.uid,
          actorName: account.displayName || account.username,
          auditSummary: `Removeu etiqueta "${meta.label}" do Pronto da Seção`,
        });
      } else {
        const nextCustom = currentCustom.filter((c) => c.value !== statusValue);
        await saveEfetivoStatusTagsConfig({
          disabledStatuses: currentDisabled,
          customStatuses: nextCustom,
          actorUid: account.uid,
          actorName: account.displayName || account.username,
          auditSummary: `Removeu etiqueta personalizada "${meta.label}" do Pronto da Seção`,
        });
      }
    },
    [
      account,
      isEfetivoAdmin,
      activeStatuses.length,
      efetivoConfig.disabledStatuses,
      efetivoConfig.customStatuses,
    ]
  );

  const restoreBuiltInStatusTag = useCallback(
    async (statusValue: string) => {
      if (!account?.uid || !isEfetivoAdmin) {
        throw new Error('Somente administradores podem restaurar etiquetas.');
      }
      const currentDisabled = efetivoConfig.disabledStatuses || [];
      const currentCustom = efetivoConfig.customStatuses || [];
      const meta = resolveEfetivoStatusMeta(statusValue, currentCustom);
      const nextDisabled = currentDisabled.filter((s) => s !== statusValue);
      await saveEfetivoStatusTagsConfig({
        disabledStatuses: nextDisabled,
        customStatuses: currentCustom,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
        auditSummary: `Restaurou etiqueta "${meta.label}" no Pronto da Seção`,
      });
    },
    [account, isEfetivoAdmin, efetivoConfig.disabledStatuses, efetivoConfig.customStatuses]
  );

  const saveSheetsConfig = useCallback(
    async (params: {
      sheetSpreadsheetId: string;
      sheetSpreadsheetTitle: string;
      sheetTabName: string;
      sheetYear: number;
      sheetMonth: number;
      sheetLastSyncedAt?: string;
      sheetLastSyncedBy?: string;
      auditSummary?: string;
    }) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente gestores autorizados podem configurar a sincronização com o Google Sheets.');
      }
      await saveEfetivoSheetsConfig({
        ...params,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
      });
    },
    [account, isOwnerEditor]
  );

  const applySheetPullToSiscom = useCallback(
    async (plan: EscalaSyncPlan) => {
      if (!account?.uid || !account.active) {
        throw new Error('Faça login no SISCOM para importar alterações da planilha.');
      }
      const actorName = account.displayName || account.username;
      let addedMembers = 0;
      let updatedRecords = 0;
      let updatedOffsets = 0;

      // 1. Add military names present in the spreadsheet but missing from SISCOM (managers only)
      if (isOwnerEditor && plan.newMembersForSiscom.length > 0) {
        const existingIds = rawAllMembers.map((m) => m.id);
        let nextOrder = rawAllMembers.reduce((max, m) => Math.max(max, m.order || 0), 0) + 1;

        for (const item of plan.newMembersForSiscom) {
          const newId = await addEfetivoMember({
            rank: '',
            name: item.cleanName,
            notifyDaily0630: true,
            canSelfEdit: true,
            order: nextOrder++,
            existingIds,
            actorUid: account.uid,
            actorName,
          });
          existingIds.push(newId);
          addedMembers++;

          if (
            typeof item.row.inferredFolgaOffset === 'number' &&
            item.row.inferredFolgaOffsetDate
          ) {
            await upsertEfetivoMemberDetails({
              memberId: newId,
              rank: '',
              name: item.cleanName,
              order: nextOrder - 1,
              active: true,
              notifyDaily0630: true,
              canSelfEdit: true,
              folgaOffset: item.row.inferredFolgaOffset,
              folgaOffsetDate: item.row.inferredFolgaOffsetDate,
              linkedUid: '',
              linkedUsername: '',
              linkedDisplayName: '',
              actorUid: account.uid,
              actorName,
              silentAudit: true,
            });
            updatedOffsets++;
          }

          for (const [dk, statuses] of Object.entries(item.row.statusesByDate)) {
            if (!Array.isArray(statuses) || statuses.length === 0) continue;
            const primary = statuses[0];
            const secondary = statuses.slice(1);
            await saveEfetivoStatusRecord({
              memberId: newId,
              memberLabel: item.cleanName,
              status: primary,
              secondaryStatuses: secondary,
              detail: statuses.includes('servico')
                ? 'Serviço (Planilha)'
                : statuses.includes('missao')
                ? 'Missão (Planilha)'
                : '',
              startDate: dk,
              endDate: dk,
              actorUid: account.uid,
              actorName,
              customStatuses: efetivoConfig.customStatuses,
            });
            updatedRecords++;
          }
        }
      }

      // 2. Update folga offsets inferred from the spreadsheet for existing members (managers only)
      if (isOwnerEditor && plan.folgaOffsetsToPull.length > 0) {
        for (const off of plan.folgaOffsetsToPull) {
          const member = rawAllMembers.find((m) => m.id === off.memberId);
          if (!member) continue;
          await upsertEfetivoMemberDetails({
            memberId: member.id,
            rank: member.rank,
            name: member.name,
            order: member.order,
            active: member.active !== false,
            notifyDaily0630: member.notifyDaily0630 !== false,
            canSelfEdit: member.canSelfEdit !== false,
            folgaOffset: off.folgaOffset,
            folgaOffsetDate: off.folgaOffsetDate,
            linkedUid: member.linkedUid || '',
            linkedUsername: member.linkedUsername || '',
            linkedDisplayName: member.linkedDisplayName || '',
            actorUid: account.uid,
            actorName,
            silentAudit: true,
          });
          updatedOffsets++;
        }
      }

      // 3. Upsert pulled statuses (EXPD. -> Pronto, DISP. -> Dispensado, weekday X -> Serviço, SSV, MISSÃO, BAIXADO, FÉRIAS, combined +) into SISCOM
      for (const rec of plan.recordsToPullToSiscom) {
        const member = members.find((m) => m.id === rec.memberId);
        const label = member ? formatEfetivoMemberLabel(member) : rec.memberName;
        await saveEfetivoStatusRecord({
          memberId: rec.memberId,
          memberLabel: label,
          status: rec.status,
          secondaryStatuses: rec.secondaryStatuses,
          detail: rec.detail,
          startDate: rec.dateKey,
          endDate: rec.dateKey,
          actorUid: account.uid,
          actorName,
          customStatuses: efetivoConfig.customStatuses,
        });
        updatedRecords++;
      }

      return { addedMembers, updatedRecords, updatedOffsets };
    },
    [account, isOwnerEditor, rawAllMembers, members, efetivoConfig.customStatuses]
  );

  const syncPullFromSheetNow = useCallback(
    async (options?: { offerPushAfter?: boolean; silentIfUnchanged?: boolean }) => {
      const spreadsheetId = (efetivoConfig.sheetSpreadsheetId || '').trim();
      const tabName = (efetivoConfig.sheetTabName || '').trim();
      if (!googleSheetsSession.connected || !spreadsheetId || !tabName || !account?.active) return;
      if (!membersReady || !recordsReady) return;
      if (sheetSyncInFlightRef.current) return;

      sheetSyncInFlightRef.current = true;
      setSheetAutoSyncBusy(true);
      lastAutoPullMsRef.current = Date.now();
      try {
        const fallback = getDefaultMonthYearForToday(todayKey);
        const grid = await readEscalaSheetValues(spreadsheetId, tabName);
        const parsed = parseEscalaGrid(
          grid,
          efetivoConfig.sheetYear || fallback.year,
          efetivoConfig.sheetMonth || fallback.month,
          efetivoConfig.customStatuses
        );
        const plan = buildEscalaSyncPlan({
          parsed,
          tabName,
          members,
          records,
          includePullFromSheet: true,
          customStatuses: efetivoConfig.customStatuses,
        });

        const hasPullWork =
          plan.recordsToPullToSiscom.length > 0 ||
          (isOwnerEditor &&
            (plan.newMembersForSiscom.length > 0 || plan.folgaOffsetsToPull.length > 0));

        let pulledStats = { addedMembers: 0, updatedRecords: 0, updatedOffsets: 0 };
        if (hasPullWork) {
          pulledStats = await applySheetPullToSiscom(plan);
        }

        const pulledParts: string[] = [];
        if (pulledStats.addedMembers > 0) {
          pulledParts.push(`+${pulledStats.addedMembers} militar(es)`);
        }
        if (pulledStats.updatedRecords > 0) {
          pulledParts.push(`${pulledStats.updatedRecords} condição(ões)`);
        }
        if (pulledStats.updatedOffsets > 0) {
          pulledParts.push(`${pulledStats.updatedOffsets} folga(s) calibrada(s)`);
        }

        if (pulledParts.length > 0) {
          setSheetAutoSyncToast({
            tone: 'success',
            message: `Planilha sincronizada automaticamente: ${pulledParts.join(' · ')}.`,
          });
        } else if (!options?.silentIfUnchanged) {
          setSheetAutoSyncToast({
            tone: 'info',
            message:
              plan.totalSheetCellsToWrite > 0
                ? 'Planilha lida. Confirme abaixo para enviar as alterações do SISCOM.'
                : 'Planilha verificada automaticamente — SISCOM já está em dia.',
          });
        }

        if (options?.offerPushAfter && plan.totalSheetCellsToWrite > 0) {
          setHasPendingSheetSync(true);
          setPendingAutoSheetPush({
            spreadsheetId,
            spreadsheetTitle: efetivoConfig.sheetSpreadsheetTitle || 'Planilha de Escala',
            tabName,
            triggerLabel:
              pulledParts.length > 0
                ? 'Planilha importada · enviar alterações pendentes do SISCOM'
                : 'Alterações do SISCOM prontas para enviar à planilha',
            plan,
          });
        } else if (plan.totalSheetCellsToWrite === 0) {
          setHasPendingSheetSync(false);
        }
      } catch (err) {
        if (!options?.silentIfUnchanged) {
          setSheetAutoSyncToast({
            tone: 'error',
            message:
              err instanceof Error
                ? `Sincronização da planilha: ${err.message}`
                : 'Erro ao sincronizar automaticamente com a planilha.',
          });
        }
      } finally {
        sheetSyncInFlightRef.current = false;
        setSheetAutoSyncBusy(false);
      }
    },
    [
      efetivoConfig.sheetSpreadsheetId,
      efetivoConfig.sheetSpreadsheetTitle,
      efetivoConfig.sheetTabName,
      efetivoConfig.sheetYear,
      efetivoConfig.sheetMonth,
      efetivoConfig.customStatuses,
      googleSheetsSession.connected,
      account?.active,
      membersReady,
      recordsReady,
      todayKey,
      members,
      records,
      isOwnerEditor,
      applySheetPullToSiscom,
    ]
  );

  const confirmPendingAutoSheetPush = useCallback(async () => {
    if (!pendingAutoSheetPush || !account?.uid) return;
    setConfirmingAutoSheetPush(true);
    try {
      const { spreadsheetId, spreadsheetTitle, tabName, plan } = pendingAutoSheetPush;
      const writtenCells = await applyPushToGoogleSheet(spreadsheetId, plan.sheetRowWrites);
      setHasPendingSheetSync(false);
      setPendingAutoSheetPush(null);

      if (isOwnerEditor) {
        try {
          await saveSheetsConfig({
            sheetSpreadsheetId: spreadsheetId,
            sheetSpreadsheetTitle: spreadsheetTitle,
            sheetTabName: tabName,
            sheetYear: plan.year,
            sheetMonth: plan.month,
            sheetLastSyncedAt: new Date().toISOString(),
            sheetLastSyncedBy: account.displayName || account.username,
            auditSummary: `Sincronizou SISCOM → Planilha (${writtenCells} célula(s) atualizada(s))`,
          });
        } catch {
          // Non-fatal metadata timestamp update
        }
      }

      setSheetAutoSyncToast({
        tone: 'success',
        message: `Planilha atualizada com sucesso (${writtenCells} célula${
          writtenCells === 1 ? '' : 's'
        }).`,
      });
    } catch (err) {
      setSheetAutoSyncToast({
        tone: 'error',
        message:
          err instanceof Error
            ? `Erro ao gravar na planilha: ${err.message}`
            : 'Erro ao atualizar a planilha no Google Sheets.',
      });
    } finally {
      setConfirmingAutoSheetPush(false);
    }
  }, [pendingAutoSheetPush, account, isOwnerEditor, saveSheetsConfig]);

  // Automatic Planilha -> SISCOM pull immediately upon Google login (and offer push if SISCOM has updates)
  useEffect(() => {
    if (!googleSheetsSession.connected) {
      lastAutoLoginSyncedKeyRef.current = '';
      setPendingAutoSheetPush(null);
      return;
    }
    const spreadsheetId = (efetivoConfig.sheetSpreadsheetId || '').trim();
    const tabName = (efetivoConfig.sheetTabName || '').trim();
    if (!spreadsheetId || !tabName || !membersReady || !recordsReady || !account?.active) {
      return;
    }

    const sessionSyncKey = `${googleSheetsSession.email || 'connected'}::${spreadsheetId}::${tabName}`;
    if (lastAutoLoginSyncedKeyRef.current === sessionSyncKey) return;
    lastAutoLoginSyncedKeyRef.current = sessionSyncKey;

    void syncPullFromSheetNow({ offerPushAfter: true, silentIfUnchanged: false });
  }, [
    googleSheetsSession.connected,
    googleSheetsSession.email,
    efetivoConfig.sheetSpreadsheetId,
    efetivoConfig.sheetTabName,
    membersReady,
    recordsReady,
    account?.active,
    syncPullFromSheetNow,
  ]);

  // Automatic background Planilha -> SISCOM pull when returning to the app tab (throttled to 30s)
  useEffect(() => {
    const spreadsheetId = (efetivoConfig.sheetSpreadsheetId || '').trim();
    const tabName = (efetivoConfig.sheetTabName || '').trim();
    if (!googleSheetsSession.connected || !spreadsheetId || !tabName || !account?.active) {
      return;
    }

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (pendingAutoSheetPush) return;
      if (Date.now() - lastAutoPullMsRef.current < 30_000) return;
      void syncPullFromSheetNow({ offerPushAfter: false, silentIfUnchanged: true });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [
    googleSheetsSession.connected,
    efetivoConfig.sheetSpreadsheetId,
    efetivoConfig.sheetTabName,
    account?.active,
    pendingAutoSheetPush,
    syncPullFromSheetNow,
  ]);

  const executeQuickEfetivoAction = useCallback(
    async (
      action: EfetivoQuickAction,
      opts?: { dateKey?: string; background?: boolean; memberId?: EfetivoMemberId }
    ) => {
      if (action === 'servico') {
        setCheckinMode('servico');
        setCheckinModalOpen(true);
        return;
      }

      if (action === 'outros') {
        setCheckinMode('full');
        setCheckinModalOpen(true);
        return;
      }

      const targetMember =
        (opts?.memberId ? members.find((m) => m.id === opts.memberId) : undefined) || myMember;

      if (!targetMember) {
        // Open the modal so the user can pick their name in the roster and confirm right away
        setCheckinMode('quick');
        setCheckinModalOpen(true);
        showToast({
          message: 'Selecione seu nome no Efetivo para registrar sua situação de hoje.',
          tone: 'info',
          durationMs: 4200,
        });
        return;
      }

      const targetDate = opts?.dateKey || todayKey;
      const statusLabel = action === 'pronto' ? 'Pronto' : 'Dispensado';
      const memberLabel = formatEfetivoMemberLabel(targetMember);

      setQuickActionBusy(action);
      try {
        await saveMemberStatus({
          memberId: targetMember.id,
          status: action,
          secondaryStatuses: [],
          detail: '',
          startDate: targetDate,
          endDate: targetDate,
        });
        dismissDailyCheckinForToday();
        showToast({
          message: `Situação de hoje confirmada: ${statusLabel}.`,
          tone: 'success',
          durationMs: 3600,
        });
        if (opts?.background) {
          void dispatchEfetivoQuickConfirmNotification(statusLabel, memberLabel, targetDate);
        }
      } catch (err) {
        showToast({
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível registrar sua situação agora.',
          tone: 'info',
          durationMs: 4500,
        });
      } finally {
        setQuickActionBusy(null);
      }
    },
    [members, myMember, todayKey, saveMemberStatus, dismissDailyCheckinForToday, showToast]
  );

  // Execute queued notification quick action once session & Efetivo roster are hydrated
  useEffect(() => {
    if (!pendingQuickAction) return;
    if (!firebaseUser || !account?.active || !membersReady || !recordsReady) return;
    const queued = pendingQuickAction;
    setPendingQuickAction(null);
    void executeQuickEfetivoAction(queued.action, {
      dateKey: queued.dateKey,
      background: queued.background,
    });
  }, [
    pendingQuickAction,
    firebaseUser,
    account?.active,
    membersReady,
    recordsReady,
    executeQuickEfetivoAction,
  ]);

  const sendTestDailyNotification = useCallback(async (): Promise<boolean> => {
    let perm = getBrowserNotificationPermission();
    if (perm === 'default') {
      perm = await enableDailyNotification();
    }
    if (perm !== 'granted') return false;
    const label = myMember ? formatEfetivoMemberLabel(myMember) : account?.displayName || '';
    return dispatchTestInteractiveEfetivoNotification(label, todayKey);
  }, [enableDailyNotification, myMember, account?.displayName, todayKey]);

  const value: EfetivoContextValue = useMemo(
    () => ({
      members,
      removedMembers,
      records,
      efetivoConfig,
      activeStatuses,
      hiddenBuiltInStatuses,
      resolveStatusMeta,
      loading,
      todayKey,
      isEfetivoAdmin,
      isOwnerEditor,
      isBootstrappedOwner,
      myMember,
      myMemberId,
      myMemberExplicitlyLinked,
      myTodayRecord,
      todayStatusByMember,
      todayFolgaByMember,
      prontoTodayCount,
      informedTodayCount,
      popoverOpen,
      setPopoverOpen,
      checkinModalOpen,
      setCheckinModalOpen,
      checkinMode,
      setCheckinMode,
      quickActionBusy,
      executeQuickEfetivoAction,
      sendTestDailyNotification,
      tableModalOpen,
      setTableModalOpen,
      tableManagePanelOpen,
      setTableManagePanelOpen,
      tableSheetsPanelOpen,
      setTableSheetsPanelOpen,
      openTableManager,
      openTableSheetsSync,
      hasPendingSheetSync,
      clearPendingSheetSync,
      googleSheetsSession,
      sheetAutoSyncBusy,
      sheetAutoSyncToast,
      dismissSheetAutoSyncToast,
      pendingAutoSheetPush,
      confirmingAutoSheetPush,
      connectGoogleSheets,
      disconnectGoogleSheets,
      syncPullFromSheetNow,
      confirmPendingAutoSheetPush,
      dismissPendingAutoSheetPush,
      notificationPermission,
      efetivoPushStatus,
      enableDailyNotification,
      canEditMember,
      dismissDailyCheckinForToday,
      saveMemberStatus,
      removeMemberRecord,
      addMemberToRoster,
      updateMemberDetails,
      reorderMemberInRoster,
      removeMemberFromRoster,
      restoreMemberToRoster,
      toggleGlobalEditorPermission,
      addCustomStatusTag,
      removeStatusTag,
      restoreBuiltInStatusTag,
      saveSheetsConfig,
      applySheetPullToSiscom,
    }),
    [
      members,
      removedMembers,
      records,
      efetivoConfig,
      activeStatuses,
      hiddenBuiltInStatuses,
      resolveStatusMeta,
      loading,
      todayKey,
      isEfetivoAdmin,
      isOwnerEditor,
      isBootstrappedOwner,
      myMember,
      myMemberId,
      myMemberExplicitlyLinked,
      myTodayRecord,
      todayStatusByMember,
      todayFolgaByMember,
      prontoTodayCount,
      informedTodayCount,
      popoverOpen,
      checkinModalOpen,
      checkinMode,
      quickActionBusy,
      executeQuickEfetivoAction,
      sendTestDailyNotification,
      tableModalOpen,
      tableManagePanelOpen,
      tableSheetsPanelOpen,
      openTableManager,
      openTableSheetsSync,
      hasPendingSheetSync,
      clearPendingSheetSync,
      googleSheetsSession,
      sheetAutoSyncBusy,
      sheetAutoSyncToast,
      dismissSheetAutoSyncToast,
      pendingAutoSheetPush,
      confirmingAutoSheetPush,
      connectGoogleSheets,
      disconnectGoogleSheets,
      syncPullFromSheetNow,
      confirmPendingAutoSheetPush,
      dismissPendingAutoSheetPush,
      notificationPermission,
      efetivoPushStatus,
      enableDailyNotification,
      canEditMember,
      dismissDailyCheckinForToday,
      saveMemberStatus,
      removeMemberRecord,
      addMemberToRoster,
      updateMemberDetails,
      reorderMemberInRoster,
      removeMemberFromRoster,
      restoreMemberToRoster,
      toggleGlobalEditorPermission,
      addCustomStatusTag,
      removeStatusTag,
      restoreBuiltInStatusTag,
      saveSheetsConfig,
      applySheetPullToSiscom,
    ]
  );

  return <EfetivoContext.Provider value={value}>{children}</EfetivoContext.Provider>;
};

export function useEfetivo(): EfetivoContextValue {
  const ctx = useContext(EfetivoContext);
  if (!ctx) {
    throw new Error('useEfetivo must be used within EfetivoProvider');
  }
  return ctx;
}
