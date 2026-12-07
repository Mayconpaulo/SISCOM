import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../../core/auth/AuthContext';
import { isBootstrappedGoogleUser } from '../../core/auth/authService';
import {
  type BackgroundPushStatus,
  type BrowserNotificationPermission,
  dispatchLocalEfetivoNotification,
  getBrowserNotificationPermission,
  hasEfetivoNotifiedLocallyToday,
  markEfetivoNotifiedLocallyToday,
  requestBrowserNotificationPermission,
  sendTestEfetivoNotification,
  syncEfetivoDailyPush,
} from './efetivoNotifications';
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
import type { EscalaSyncPlan } from './efetivoSheetsService';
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
  isEfetivoNotificationDay,
  isWithinEfetivoPopupWindow,
  parseRankAndWarName,
  resolveActiveMemberForAccount,
  resolveEfetivoStatusMeta,
  resolveMemberRecordForDate,
  slugifyEfetivoStatusId,
} from './efetivoTypes';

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
  notificationPermission: BrowserNotificationPermission;
  efetivoPushStatus: BackgroundPushStatus;
  enableDailyNotification: () => Promise<BrowserNotificationPermission>;
  sendTestDailyNotification: () => Promise<boolean>;
  canEditMember: (memberId: EfetivoMemberId) => boolean;
  dismissDailyCheckinForToday: () => void;
  saveMemberStatus: (params: {
    memberId: EfetivoMemberId;
    status: EfetivoStatus;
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
  const [rawAllMembers, setRawAllMembers] = useState<EfetivoMember[]>(DEFAULT_MEMBERS);
  const [records, setRecords] = useState<EfetivoRecord[]>([]);
  const [efetivoConfig, setEfetivoConfig] = useState<EfetivoConfig>(DEFAULT_CONFIG);
  const [membersReady, setMembersReady] = useState(false);
  const [recordsReady, setRecordsReady] = useState(false);

  const [todayKey, setTodayKey] = useState<string>(() => formatLocalDateKey(new Date()));
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [checkinModalOpen, setCheckinModalOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableManagePanelOpen, setTableManagePanelOpen] = useState(false);
  const [tableSheetsPanelOpen, setTableSheetsPanelOpen] = useState(false);
  const [hasPendingSheetSync, setHasPendingSheetSync] = useState(false);

  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermission>(() => getBrowserNotificationPermission());
  const [efetivoPushStatus, setEfetivoPushStatus] = useState<BackgroundPushStatus>('inactive');

  const autoPopupTriggeredForKeyRef = useRef<string | null>(null);
  const ownerHydratedMembersRef = useRef<Set<string>>(new Set());

  // Keep todayKey fresh past midnight
  useEffect(() => {
    const timer = window.setInterval(() => {
      const next = formatLocalDateKey(new Date());
      setTodayKey((prev) => (prev === next ? prev : next));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Open daily check-in modal directly when launched from a 06:30 mobile push notification
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('openEfetivoCheckin') === '1') {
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

    if (!('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'SISCOM_OPEN_EFETIVO_CHECKIN') {
        setCheckinModalOpen(true);
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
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
    setPopoverOpen(false);
    setTableSheetsPanelOpen(false);
    setTableManagePanelOpen(true);
    setTableModalOpen(true);
  }, []);

  const openTableSheetsSync = useCallback(() => {
    setPopoverOpen(false);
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
        if (rec.status === 'pronto') pronto++;
      }
    }
    return { prontoTodayCount: pronto, informedTodayCount: informed };
  }, [members, todayStatusByMember]);

  // Automatic first-visit-of-the-day popup:
  // ONLY triggers for military personnel who are ACTIVE in the Efetivo table
  // AND ONLY when entering BEFORE 07:00 AM (00:00–06:59).
  useEffect(() => {
    if (!firebaseUser || !account?.active) return;
    if (!membersReady || !recordsReady) return;
    if (account.mustChangePassword || account.securityQuestionSetup === false) return;

    // Only show automatically to active members listed in the Efetivo table
    // who are allowed to update their own status (or are managers)
    if (!myMember) return;
    if (!isOwnerEditor && myMember.canSelfEdit === false) return;

    const triggerKey = `${account.uid}_${myMember.id}_${todayKey}`;
    if (autoPopupTriggeredForKeyRef.current === triggerKey) return;
    autoPopupTriggeredForKeyRef.current = triggerKey;

    // Do NOT auto-open the popup at or after 07:00 AM
    if (!isWithinEfetivoPopupWindow(new Date())) {
      return;
    }

    if (myTodayRecord) {
      // Already informed today OR covered by active Baixado/Férias period
      return;
    }

    if (wasPopupDismissedToday(account.uid, todayKey)) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (isWithinEfetivoPopupWindow(new Date())) {
        setCheckinModalOpen(true);
      }
    }, 380);
    return () => window.clearTimeout(timer);
  }, [
    firebaseUser,
    account?.active,
    account?.uid,
    account?.mustChangePassword,
    account?.securityQuestionSetup,
    membersReady,
    recordsReady,
    myMember,
    isOwnerEditor,
    todayKey,
    myTodayRecord,
  ]);

  // Synchronize standardized 06:30 daily mobile push notification schedule for active roster members
  const syncMyEfetivoNotificationSchedule = useCallback(async (): Promise<BackgroundPushStatus> => {
    if (!firebaseUser || !account?.active) {
      setEfetivoPushStatus('inactive');
      return 'inactive';
    }

    const canSelfUpdate = Boolean(myMember && (isOwnerEditor || myMember.canSelfEdit !== false));
    const enabled = Boolean(canSelfUpdate && myMember?.notifyDaily0630 !== false);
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
    if (!membersReady || !recordsReady) return;
    void syncMyEfetivoNotificationSchedule();
  }, [membersReady, recordsReady, notificationPermission, syncMyEfetivoNotificationSchedule]);

  // Foreground 06:30 safety check while the app is open (Mon–Fri only, excluding Brazilian holidays)
  useEffect(() => {
    if (
      !account?.active ||
      !myMember ||
      myMember.notifyDaily0630 === false ||
      (!isOwnerEditor && myMember.canSelfEdit === false)
    ) {
      return;
    }

    const checkForeground0630 = () => {
      setNotificationPermission(getBrowserNotificationPermission());
      if (getBrowserNotificationPermission() !== 'granted') return;
      if (myTodayRecord) return;

      const now = new Date();
      if (!isEfetivoNotificationDay(now)) return;

      const nowKey = formatLocalDateKey(now);
      const localMinutes = now.getHours() * 60 + now.getMinutes();
      const targetMinutes = EFETIVO_DAILY_NOTIFY_HOUR * 60 + EFETIVO_DAILY_NOTIFY_MINUTE;

      if (
        localMinutes >= targetMinutes &&
        localMinutes < EFETIVO_POPUP_CUTOFF_HOUR * 60 &&
        !hasEfetivoNotifiedLocallyToday(account.uid, nowKey)
      ) {
        markEfetivoNotifiedLocallyToday(account.uid, nowKey);
        void dispatchLocalEfetivoNotification(formatEfetivoMemberLabel(myMember), nowKey, false);
      }
    };

    checkForeground0630();
    const interval = window.setInterval(checkForeground0630, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        checkForeground0630();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [account?.active, account?.uid, myMember, isOwnerEditor, myTodayRecord]);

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

  const sendTestDailyNotification = useCallback(async () => {
    const idToken = firebaseUser ? await firebaseUser.getIdToken().catch(() => null) : null;
    const label = myMember
      ? formatEfetivoMemberLabel(myMember)
      : account?.displayName || 'Militar';
    return sendTestEfetivoNotification({
      idToken,
      memberLabel: label,
      todayKey,
    });
  }, [firebaseUser, myMember, account?.displayName, todayKey]);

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
  }, [account?.uid, todayKey]);

  const saveMemberStatus = useCallback(
    async (params: {
      memberId: EfetivoMemberId;
      status: EfetivoStatus;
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

      await saveEfetivoStatusRecord({
        memberId: params.memberId,
        memberLabel: formatEfetivoMemberLabel(targetMember),
        status: params.status,
        detail: params.detail,
        startDate: params.startDate,
        endDate: params.endDate,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
        existingRecordId: params.existingRecordId,
        customStatuses: efetivoConfig.customStatuses,
      });

      if (efetivoConfig.sheetSpreadsheetId) {
        setHasPendingSheetSync(true);
      }

      if (
        params.memberId === myMemberId &&
        params.startDate <= todayKey &&
        params.endDate >= todayKey
      ) {
        markPopupDismissedStorage(account.uid, todayKey);
      }
    },
    [
      account,
      members,
      isOwnerEditor,
      myMemberId,
      todayKey,
      efetivoConfig.sheetSpreadsheetId,
      efetivoConfig.customStatuses,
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
      if (efetivoConfig.sheetSpreadsheetId) {
        setHasPendingSheetSync(true);
      }
    },
    [
      canEditMember,
      members,
      removedMembers,
      efetivoConfig.sheetSpreadsheetId,
      efetivoConfig.customStatuses,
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
      return addEfetivoMember({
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
    },
    [account, isOwnerEditor, rawAllMembers]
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
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente gestores autorizados podem importar alterações da planilha para o SISCOM.');
      }
      const actorName = account.displayName || account.username;
      let addedMembers = 0;
      let updatedRecords = 0;
      let updatedOffsets = 0;

      // 1. Add military names present in the spreadsheet but missing from SISCOM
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

        for (const [dk, status] of Object.entries(item.row.statusesByDate)) {
          await saveEfetivoStatusRecord({
            memberId: newId,
            memberLabel: item.cleanName,
            status,
            detail:
              status === 'servico'
                ? 'Serviço (Planilha)'
                : status === 'missao'
                ? 'Missão (Planilha)'
                : '',
            startDate: dk,
            endDate: dk,
            actorUid: account.uid,
            actorName,
          });
          updatedRecords++;
        }
      }

      // 2. Update folga offsets inferred from the spreadsheet for existing members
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

      // 3. Upsert pulled statuses (EXPD., ADM, BAIXADO, FÉRIAS, SV, etc.) into SISCOM
      for (const rec of plan.recordsToPullToSiscom) {
        const member = members.find((m) => m.id === rec.memberId);
        const label = member ? formatEfetivoMemberLabel(member) : rec.memberName;
        await saveEfetivoStatusRecord({
          memberId: rec.memberId,
          memberLabel: label,
          status: rec.status,
          detail: rec.detail,
          startDate: rec.dateKey,
          endDate: rec.dateKey,
          actorUid: account.uid,
          actorName,
        });
        updatedRecords++;
      }

      return { addedMembers, updatedRecords, updatedOffsets };
    },
    [account, isOwnerEditor, rawAllMembers, members]
  );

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
      notificationPermission,
      efetivoPushStatus,
      enableDailyNotification,
      sendTestDailyNotification,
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
      tableModalOpen,
      tableManagePanelOpen,
      tableSheetsPanelOpen,
      openTableManager,
      openTableSheetsSync,
      hasPendingSheetSync,
      clearPendingSheetSync,
      notificationPermission,
      efetivoPushStatus,
      enableDailyNotification,
      sendTestDailyNotification,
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
