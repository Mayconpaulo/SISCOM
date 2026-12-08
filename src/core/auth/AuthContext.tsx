import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  DocumentSnapshot,
  collection,
  doc,
  enableNetwork,
  getDocFromServer,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ModuleKey,
  PROFILE_SYNC_CHANNEL,
  PROFILE_SYNC_STORAGE_KEY,
  UserAccount,
  ensureBootstrappedAdminProfile,
  isBootstrappedGoogleUser,
  resolveModuleAccess,
} from './authService';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from './firebase';
import { logActivity, setActivityActor } from '../audit/activityLogger';

interface AuthContextValue {
  firebaseUser: User | null;
  account: UserAccount | null;
  managedUsers: UserAccount[];
  booting: boolean;
  loadingProfile: boolean;
  unauthorizedReason: string | null;
  hasModuleAccess: (moduleKey: ModuleKey) => boolean;
  refreshProfileNow: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  account: null,
  managedUsers: [],
  booting: true,
  loadingProfile: false,
  unauthorizedReason: null,
  hasModuleAccess: () => false,
  refreshProfileNow: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [managedUsers, setManagedUsers] = useState<UserAccount[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [initialBootDone, setInitialBootDone] = useState(false);
  const [unauthorizedReason, setUnauthorizedReason] = useState<string | null>(null);
  const [listenerGeneration, setListenerGeneration] = useState(0);

  const accountRef = useRef<UserAccount | null>(null);
  const lastServerRefreshAtRef = useRef<number>(0);
  const refreshInFlightRef = useRef<boolean>(false);

  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  const applyUserSnapshot = useCallback(
    (snap: DocumentSnapshot, currentFirebaseUser: User) => {
      if (!snap.exists()) {
        setAccount(null);
        setUnauthorizedReason(
          isBootstrappedGoogleUser(currentFirebaseUser)
            ? null
            : 'Conta sem cadastro ativo. Solicite acesso ao administrador.'
        );
        setProfileLoaded(true);
        return;
      }
      const data = snap.data() as UserAccount;
      if (!data.active) {
        setAccount(data);
        setUnauthorizedReason('Seu acesso foi desativado pelo administrador.');
      } else {
        setAccount(data);
        setUnauthorizedReason(null);
      }
      setProfileLoaded(true);
    },
    []
  );

  const refreshProfileFromServer = useCallback(
    async (force = false) => {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      const now = Date.now();
      if (!force && (refreshInFlightRef.current || now - lastServerRefreshAtRef.current < 1200)) {
        return;
      }
      refreshInFlightRef.current = true;
      lastServerRefreshAtRef.current = now;
      try {
        const freshSnap = await getDocFromServer(doc(db, 'users', currentUser.uid));
        if (auth.currentUser?.uid === currentUser.uid) {
          applyUserSnapshot(freshSnap, currentUser);
        }
      } catch {
        // Offline or transient network error; live listener will keep retrying
      } finally {
        refreshInFlightRef.current = false;
      }
    },
    [applyUserSnapshot]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setUnauthorizedReason(null);

      if (!user) {
        setAccount(null);
        setManagedUsers([]);
        setProfileLoaded(true);
        setAuthReady(true);
        return;
      }

      setProfileLoaded(false);
      setAuthReady(true);

      if (isBootstrappedGoogleUser(user)) {
        try {
          await ensureBootstrappedAdminProfile(user);
        } catch (err) {
          console.error('Failed to bootstrap admin profile:', err);
        }
      }
    });

    return () => unsub();
  }, []);

  // Mark initial page boot complete once the first auth + profile check settles
  useEffect(() => {
    if (!initialBootDone && authReady && (!firebaseUser || profileLoaded)) {
      setInitialBootDone(true);
    }
  }, [initialBootDone, authReady, firebaseUser, profileLoaded]);

  // Self-healing real-time listener on the logged-in user's own profile & permissions
  useEffect(() => {
    if (!firebaseUser) return;

    let cancelled = false;
    let retryTimer: number | null = null;
    const userDocPath = `users/${firebaseUser.uid}`;
    const userDocRef = doc(db, 'users', firebaseUser.uid);

    const unsub = onSnapshot(
      userDocRef,
      (snap) => {
        if (cancelled) return;
        applyUserSnapshot(snap, firebaseUser);
      },
      (err) => {
        if (cancelled) return;
        try {
          handleFirestoreError(err, OperationType.GET, userDocPath);
        } catch {
          // Structured error logged via handleFirestoreError; recover UI state cleanly
        }
        // If we already have a valid profile loaded, keep the session alive and auto-reattach
        // the real-time stream instead of dropping the user or leaving permissions stale.
        if (!accountRef.current) {
          setAccount(null);
          setUnauthorizedReason('Não foi possível carregar seu perfil de acesso. Tente novamente.');
          setProfileLoaded(true);
        }
        retryTimer = window.setTimeout(() => {
          if (!cancelled) {
            setListenerGeneration((g) => g + 1);
          }
        }, 2500);
      }
    );

    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
      unsub();
    };
  }, [firebaseUser, listenerGeneration, applyUserSnapshot]);

  // Instant wake-up & cross-tab sync: ensures mobile/PWA/backgrounded tabs immediately
  // pull fresh permissions the moment the user returns, reconnects, or another tab updates them.
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;

    const handleWakeSync = () => {
      if (document.visibilityState === 'hidden') return;
      void refreshProfileFromServer(false);
    };

    const handleOnline = () => {
      void enableNetwork(db).catch(() => undefined);
      setListenerGeneration((g) => g + 1);
      void refreshProfileFromServer(true);
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== PROFILE_SYNC_STORAGE_KEY || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as { targetUid?: string };
        if (!parsed.targetUid || parsed.targetUid === uid) {
          void refreshProfileFromServer(true);
        }
      } catch {
        // Ignore malformed ping
      }
    };

    document.addEventListener('visibilitychange', handleWakeSync);
    window.addEventListener('focus', handleWakeSync);
    window.addEventListener('pageshow', handleWakeSync);
    window.addEventListener('online', handleOnline);
    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel(PROFILE_SYNC_CHANNEL);
        channel.onmessage = (event) => {
          const data = event.data as { targetUid?: string } | null;
          if (!data?.targetUid || data.targetUid === uid) {
            void refreshProfileFromServer(true);
          }
        };
      }
    } catch {
      // Ignore BroadcastChannel errors
    }

    return () => {
      document.removeEventListener('visibilitychange', handleWakeSync);
      window.removeEventListener('focus', handleWakeSync);
      window.removeEventListener('pageshow', handleWakeSync);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('storage', handleStorage);
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  }, [firebaseUser, refreshProfileFromServer]);

  // Keep central activity logger synchronized with active user and log login once per browser session
  useEffect(() => {
    if (!firebaseUser || !account || !account.active) {
      setActivityActor(null);
      return;
    }
    setActivityActor(account);
    const sessionKey = `siscom_activity_login_${account.uid}`;
    try {
      if (!sessionStorage.getItem(sessionKey)) {
        sessionStorage.setItem(sessionKey, '1');
        void logActivity({
          module: 'auth',
          action: 'login',
          summary: 'Entrou no sistema',
          actorOverride: {
            uid: account.uid,
            username: account.username,
            displayName: account.displayName,
            role: account.role,
          },
        });
      }
    } catch {
      // Ignore storage access errors
    }
  }, [firebaseUser, account]);

  // Real-time listener for all managed users when signed in as Admin
  useEffect(() => {
    if (!firebaseUser || account?.role !== 'admin') {
      setManagedUsers([]);
      return;
    }

    const usersQuery = isBootstrappedGoogleUser(firebaseUser)
      ? collection(db, 'users')
      : query(
          collection(db, 'users'),
          where('adminUids', 'array-contains', firebaseUser.uid)
        );

    const unsub = onSnapshot(
      usersQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as UserAccount)
          .sort((a, b) => {
            if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
            return a.username.localeCompare(b.username);
          });
        setManagedUsers(list);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'users');
        } catch {
          // Structured error logged via handleFirestoreError
        }
      }
    );

    return () => unsub();
  }, [firebaseUser, account?.role]);

  const hasModuleAccess = useCallback(
    (moduleKey: ModuleKey): boolean => resolveModuleAccess(account, moduleKey),
    [account]
  );

  const refreshProfileNow = useCallback(async () => {
    await refreshProfileFromServer(true);
  }, [refreshProfileFromServer]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        account,
        managedUsers,
        booting: !initialBootDone,
        loadingProfile: Boolean(firebaseUser) && !profileLoaded,
        unauthorizedReason,
        hasModuleAccess,
        refreshProfileNow,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
