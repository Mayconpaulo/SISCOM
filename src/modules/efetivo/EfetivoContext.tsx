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
  buildDefaultMembersList,
  claimOwnEfetivoMember,
  deleteEfetivoRecord,
  removeEfetivoMemberFromTable,
  restoreEfetivoMemberToTable,
  saveEfetivoStatusRecord,
  subscribeEfetivoMembers,
  subscribeEfetivoRecords,
  upsertEfetivoMemberDetails,
} from './efetivoService';
import {
  EFETIVO_DAILY_NOTIFY_HOUR,
  EFETIVO_DAILY_NOTIFY_MINUTE,
  EFETIVO_POPUP_CUTOFF_HOUR,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  EfetivoStatus,
  collectCoveredDatesForMember,
  doesAccountMatchMember,
  formatEfetivoMemberLabel,
  formatLocalDateKey,
  isEfetivoNotificationDay,
  isWithinEfetivoPopupWindow,
  parseRankAndWarName,
  resolveActiveMemberForAccount,
  resolveMemberRecordForDate,
} from './efetivoTypes';

const POPUP_DISMISSED_STORAGE_PREFIX = 'siscom_efetivo_popup_dismissed_v1_';

export interface EfetivoContextValue {
  /** Active members currently on the section's Efetivo table (enriched with resolved rank). */
  members: EfetivoMember[];
  /** Removed members available for one-click restore by the owner/admin. */
  removedMembers: EfetivoMember[];
  records: EfetivoRecord[];
  loading: boolean;
  todayKey: string;
  isOwnerEditor: boolean;
  isBootstrappedOwner: boolean;
  myMember: EfetivoMember | null;
  myMemberId: EfetivoMemberId | null;
  myMemberExplicitlyLinked: boolean;
  myTodayRecord: EfetivoRecord | null;
  todayStatusByMember: Record<EfetivoMemberId, EfetivoRecord | null>;
  prontoTodayCount: number;
  informedTodayCount: number;
  popoverOpen: boolean;
  setPopoverOpen: React.Dispatch<React.SetStateAction<boolean>>;
  checkinModalOpen: boolean;
  setCheckinModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  tableModalOpen: boolean;
  setTableModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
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
  }) => Promise<EfetivoMemberId>;
  updateMemberDetails: (params: {
    memberId: EfetivoMemberId;
    rank: string;
    name: string;
    order?: number;
    notifyDaily0630?: boolean;
    linkedUid: string;
    linkedUsername: string;
    linkedDisplayName: string;
  }) => Promise<void>;
  removeMemberFromRoster: (member: EfetivoMember) => Promise<void>;
  restoreMemberToRoster: (member: EfetivoMember) => Promise<void>;
}

const DEFAULT_MEMBERS: EfetivoMember[] = buildDefaultMembersList();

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
  const [membersReady, setMembersReady] = useState(false);
  const [recordsReady, setRecordsReady] = useState(false);

  const [todayKey, setTodayKey] = useState<string>(() => formatLocalDateKey(new Date()));
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [checkinModalOpen, setCheckinModalOpen] = useState(false);
  const [tableModalOpen, setTableModalOpen] = useState(false);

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

  // Subscribe to shared Efetivo roster and records once signed in with an active account
  useEffect(() => {
    if (!firebaseUser || !account?.active) {
      setRawAllMembers(DEFAULT_MEMBERS);
      setRecords([]);
      setMembersReady(false);
      setRecordsReady(false);
      setPopoverOpen(false);
      setCheckinModalOpen(false);
      setTableModalOpen(false);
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

    return () => {
      unsubMembers();
      unsubRecords();
    };
  }, [firebaseUser, account?.active]);

  const loading = Boolean(firebaseUser && account?.active && (!membersReady || !recordsReady));

  const pauloMember = useMemo(
    () => rawAllMembers.find((m) => m.id === 'paulo_silva') ?? null,
    [rawAllMembers]
  );

  // ONLY the owner (bootstrapped Google email mayconpaulo6000@gmail.com, or an admin account
  // explicitly linked by the owner to paulo_silva) can edit other members or add/remove from roster.
  const isOwnerEditor = useMemo(() => {
    if (isBootstrappedOwner) return true;
    if (
      account?.active &&
      account.role === 'admin' &&
      pauloMember?.linkedUid &&
      pauloMember.linkedUid === account.uid
    ) {
      return true;
    }
    return false;
  }, [isBootstrappedOwner, account?.active, account?.role, account?.uid, pauloMember?.linkedUid]);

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
    if (!myMember) return;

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
    todayKey,
    myTodayRecord,
  ]);

  // Synchronize standardized 06:30 daily mobile push notification schedule for active roster members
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
    if (!membersReady || !recordsReady) return;
    void syncMyEfetivoNotificationSchedule();
  }, [membersReady, recordsReady, notificationPermission, syncMyEfetivoNotificationSchedule]);

  // Foreground 06:30 safety check while the app is open (Mon–Fri only, excluding Brazilian holidays)
  useEffect(() => {
    if (!account?.active || !myMember || myMember.notifyDaily0630 === false) return;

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
  }, [account?.active, account?.uid, myMember, myTodayRecord]);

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
      if (myMemberId === memberId) {
        const slot = members.find((m) => m.id === memberId);
        if (!slot || slot.active === false) return false;
        if (slot.linkedUid === account.uid) return true;
        if (!slot.linkedUid && memberId !== 'paulo_silva') return true;
      }
      return false;
    },
    [account?.active, account?.uid, isOwnerEditor, myMemberId, members]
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

      if (!isOwnerEditor) {
        if (targetMember.linkedUid && targetMember.linkedUid !== account.uid) {
          throw new Error('Você só pode alterar o seu próprio pronto.');
        }
        if (params.memberId === 'paulo_silva') {
          throw new Error(
            'Somente o administrador principal pode alterar o pronto de outros militares.'
          );
        }
        if (!targetMember.linkedUid || (!targetMember.rank && parsedOwn.rank)) {
          await claimOwnEfetivoMember({
            memberId: params.memberId,
            uid: account.uid,
            username: account.username,
            displayName: account.displayName,
            inferredRank: parsedOwn.rank,
          });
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
      });

      if (
        params.memberId === myMemberId &&
        params.startDate <= todayKey &&
        params.endDate >= todayKey
      ) {
        markPopupDismissedStorage(account.uid, todayKey);
      }
    },
    [account, members, isOwnerEditor, myMemberId, todayKey]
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
      await deleteEfetivoRecord(record, label);
    },
    [canEditMember, members, removedMembers]
  );

  const addMemberToRoster = useCallback(
    async (params: {
      rank: string;
      name: string;
      linkedUid?: string;
      linkedUsername?: string;
      linkedDisplayName?: string;
    }) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente o administrador pode adicionar militares à tabela.');
      }
      const maxOrder = rawAllMembers.reduce((max, m) => Math.max(max, m.order || 0), 0);
      return addEfetivoMember({
        rank: params.rank,
        name: params.name,
        linkedUid: params.linkedUid,
        linkedUsername: params.linkedUsername,
        linkedDisplayName: params.linkedDisplayName,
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
      linkedUid: string;
      linkedUsername: string;
      linkedDisplayName: string;
    }) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente o administrador pode editar militares do efetivo.');
      }
      const existing = rawAllMembers.find((m) => m.id === params.memberId);
      await upsertEfetivoMemberDetails({
        memberId: params.memberId,
        rank: params.rank,
        name: params.name,
        order: params.order ?? existing?.order ?? 10,
        active: existing?.active !== false,
        notifyDaily0630: params.notifyDaily0630 ?? existing?.notifyDaily0630 ?? true,
        linkedUid: params.linkedUid,
        linkedUsername: params.linkedUsername,
        linkedDisplayName: params.linkedDisplayName,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
      });
    },
    [account, isOwnerEditor, rawAllMembers]
  );

  const removeMemberFromRoster = useCallback(
    async (member: EfetivoMember) => {
      if (!account?.uid || !isOwnerEditor) {
        throw new Error('Somente o administrador pode retirar militares da tabela.');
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
        throw new Error('Somente o administrador pode reincluir militares na tabela.');
      }
      await restoreEfetivoMemberToTable({
        member,
        actorUid: account.uid,
        actorName: account.displayName || account.username,
      });
    },
    [account, isOwnerEditor]
  );

  const value: EfetivoContextValue = useMemo(
    () => ({
      members,
      removedMembers,
      records,
      loading,
      todayKey,
      isOwnerEditor,
      isBootstrappedOwner,
      myMember,
      myMemberId,
      myMemberExplicitlyLinked,
      myTodayRecord,
      todayStatusByMember,
      prontoTodayCount,
      informedTodayCount,
      popoverOpen,
      setPopoverOpen,
      checkinModalOpen,
      setCheckinModalOpen,
      tableModalOpen,
      setTableModalOpen,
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
      removeMemberFromRoster,
      restoreMemberToRoster,
    }),
    [
      members,
      removedMembers,
      records,
      loading,
      todayKey,
      isOwnerEditor,
      isBootstrappedOwner,
      myMember,
      myMemberId,
      myMemberExplicitlyLinked,
      myTodayRecord,
      todayStatusByMember,
      prontoTodayCount,
      informedTodayCount,
      popoverOpen,
      checkinModalOpen,
      tableModalOpen,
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
      removeMemberFromRoster,
      restoreMemberToRoster,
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
