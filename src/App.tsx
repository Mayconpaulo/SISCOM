import React, { useEffect, useRef, useState } from 'react';
import { LayoutGroup, MotionConfig, motion } from 'motion/react';
import { ArrowLeft, Search } from 'lucide-react';
import { ErrorBoundary } from './core/ErrorBoundary';
import { HomeDashboard } from './core/HomeDashboard';
import { AuthProvider, useAuth } from './core/auth/AuthContext';
import { FirstLoginOnboarding } from './core/auth/FirstLoginOnboarding';
import { LoginScreen } from './core/auth/LoginScreen';
import {
  ALL_MODULE_KEYS,
  MODULE_LABELS,
  type ModuleKey,
  isBootstrappedGoogleUser,
  resolveModuleAccess,
} from './core/auth/authService';
import {
  hydratePrivacyVaultForUser,
  purgeAllSensitiveLocalData,
} from './core/privacy/privacyVault';
import { OfflineIndicator } from './core/pwa/PWAComponents';
import { type ActivityModule, logActivity } from './core/audit/activityLogger';
import {
  ActiveScreen,
  FEATURE_MODULES,
  VALID_SCREENS,
  getScreenDescription,
  getScreenTitle,
  renderScreenContent,
  renderScreenIcon,
} from './modules/registry';
import { EfetivoProvider } from './modules/efetivo/EfetivoContext';
import { EfetivoFloatingWidget } from './modules/efetivo/EfetivoFloatingWidget';
import { EfetivoDailyCheckinModal } from './modules/efetivo/EfetivoDailyCheckinModal';
import { EfetivoSheetsAutoSyncModal } from './modules/efetivo/EfetivoSheetsAutoSyncModal';
import { EfetivoTableModal } from './modules/efetivo/EfetivoTableModal';
import {
  CREST_LAYOUT_TRANSITION,
  FREQUENT_MODULE_IDS,
  INSTANT_TRANSITION,
  MODULE_EXPAND_TRANSITION,
  MODULE_LOCKUP_TRANSITION,
  SISCOM_EASE,
} from './shared/motion';
import { OperationalBackdrop } from './shared/OperationalBackdrop';
import { QuickToolPalette } from './shared/QuickToolPalette';
import { SISCOM_SAVE_SHORTCUT_EVENT, UndoToastProvider } from './shared/UndoToastContext';
import { SiscomSpinner } from './shared/ui';
import { useTabletPortrait } from './shared/useTabletPortrait';
import { installGlobalFileDropGuard } from './shared/useWindowFileDrop';

type ViewStage = 'boot' | 'login' | 'onboarding' | 'home' | 'module';

function getBaseUrlWithoutHash(): string {
  return `${window.location.pathname}${window.location.search}`;
}

function getScreenFromHistoryOrHash(state: unknown): ActiveScreen {
  if (state && typeof state === 'object' && 'siscomScreen' in state) {
    const candidate = (state as { siscomScreen?: unknown }).siscomScreen;
    if (typeof candidate === 'string' && VALID_SCREENS.has(candidate as ActiveScreen)) {
      return candidate as ActiveScreen;
    }
  }
  const rawHash = window.location.hash.replace(/^#/, '').split('/')[0];
  if (rawHash && VALID_SCREENS.has(rawHash as ActiveScreen)) {
    return rawHash as ActiveScreen;
  }
  return 'home';
}

function getTimeGreeting(date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Bom dia';
  if (hour >= 12 && hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function WorkspaceShell() {
  const {
    firebaseUser,
    account,
    booting,
    loadingProfile,
    unauthorizedReason,
    hasModuleAccess,
  } = useAuth();
  const [activeScreen, setActiveScreen] = useState<ActiveScreen>('home');
  const [moduleResetTick, setModuleResetTick] = useState<number>(0);
  const [greeting, setGreeting] = useState<string>(() => getTimeGreeting());
  const [accessNotice, setAccessNotice] = useState<{
    message: string;
    tone: 'warning' | 'success';
  } | null>(null);
  const [vaultHydratedUid, setVaultHydratedUid] = useState<string | null>(null);
  const [quickPaletteOpen, setQuickPaletteOpen] = useState(false);
  const isTabletPortrait = useTabletPortrait();

  // Track if the user came directly from Login (to spin the crest only on subsequent logins -> Home)
  const wasOnLoginRef = useRef(false);
  const prevPermsSnapshotRef = useRef<{
    uid: string;
    perms: Record<ModuleKey, boolean>;
  } | null>(null);

  // Prevent browser from opening dropped files in a new tab anywhere in SISCOM
  useEffect(() => {
    installGlobalFileDropGuard();
  }, []);

  // Remove legacy auto-lock preference if present from older versions
  useEffect(() => {
    try {
      localStorage.removeItem('siscom_pref_autolock_min');
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Hydrate encrypted local vault strictly for authenticated & active user;
  // only purge sensitive local data once auth/profile state has settled as signed-out or deactivated.
  useEffect(() => {
    if (booting || loadingProfile) return;

    let cancelled = false;
    if (!firebaseUser || !account || !account.active || unauthorizedReason) {
      purgeAllSensitiveLocalData();
      setVaultHydratedUid(null);
      return;
    }

    const uid = account.uid;
    if (vaultHydratedUid === uid) return;

    void hydratePrivacyVaultForUser(uid).then(() => {
      if (!cancelled) {
        setVaultHydratedUid(uid);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [booting, loadingProfile, firebaseUser, account, unauthorizedReason, vaultHydratedUid]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setGreeting(getTimeGreeting());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Real-time access enforcement & instant live permission update notice
  useEffect(() => {
    if (!account) {
      prevPermsSnapshotRef.current = null;
      setActiveScreen('home');
      return;
    }

    const currentPerms = ALL_MODULE_KEYS.reduce(
      (acc, mod) => {
        acc[mod] = resolveModuleAccess(account, mod);
        return acc;
      },
      {} as Record<ModuleKey, boolean>
    );

    const prev = prevPermsSnapshotRef.current;
    if (prev && prev.uid === account.uid) {
      const added = ALL_MODULE_KEYS.filter((mod) => !prev.perms[mod] && currentPerms[mod]);
      const removed = ALL_MODULE_KEYS.filter((mod) => prev.perms[mod] && !currentPerms[mod]);

      if (removed.length > 0 && activeScreen === 'home') {
        const names = removed.map((m) => MODULE_LABELS[m]).join(', ');
        setAccessNotice({
          message:
            removed.length === 1
              ? `Acesso a ${names} removido pelo administrador.`
              : `Acessos removidos pelo administrador: ${names}.`,
          tone: 'warning',
        });
      } else if (added.length > 0) {
        const names = added.map((m) => MODULE_LABELS[m]).join(', ');
        setAccessNotice({
          message:
            added.length === 1
              ? `Função ${names} liberada pelo administrador.`
              : `Funções liberadas pelo administrador: ${names}.`,
          tone: 'success',
        });
      }
    }
    prevPermsSnapshotRef.current = { uid: account.uid, perms: currentPerms };

    if (activeScreen === 'admin' && account.role !== 'admin') {
      window.history.replaceState(
        { siscomScreen: 'home', siscomDepth: 0 },
        '',
        getBaseUrlWithoutHash()
      );
      setActiveScreen('home');
      return;
    }
    if (activeScreen !== 'home' && activeScreen !== 'admin' && !hasModuleAccess(activeScreen)) {
      setAccessNotice({
        message: `Acesso a ${getScreenTitle(activeScreen)} removido pelo administrador.`,
        tone: 'warning',
      });
      window.history.replaceState(
        { siscomScreen: 'home', siscomDepth: 0 },
        '',
        getBaseUrlWithoutHash()
      );
      setActiveScreen('home');
    }
  }, [account, activeScreen, hasModuleAccess]);

  // Auto-dismiss transient access change notices after a few seconds
  useEffect(() => {
    if (!accessNotice) return;
    const timeoutMs = accessNotice.tone === 'success' ? 4000 : 6000;
    const timer = window.setTimeout(() => {
      setAccessNotice(null);
    }, timeoutMs);
    return () => window.clearTimeout(timer);
  }, [accessNotice]);

  const needsFirstLoginSetup = Boolean(
    firebaseUser &&
      account &&
      !isBootstrappedGoogleUser(firebaseUser) &&
      (account.mustChangePassword === true || account.securityQuestionSetup === false)
  );

  const isVaultReady = Boolean(account && vaultHydratedUid === account.uid);

  let currentView: ViewStage = 'boot';
  if (booting) {
    currentView = 'boot';
  } else if (
    !firebaseUser ||
    loadingProfile ||
    !account ||
    !account.active ||
    unauthorizedReason
  ) {
    currentView = 'login';
  } else if (!isVaultReady) {
    currentView = 'boot';
  } else if (needsFirstLoginSetup) {
    currentView = 'onboarding';
  } else if (activeScreen === 'home') {
    currentView = 'home';
  } else {
    currentView = 'module';
  }

  const shouldSpinCrest = currentView === 'home' && wasOnLoginRef.current;

  useEffect(() => {
    if (currentView === 'login') {
      wasOnLoginRef.current = true;
    } else if (currentView === 'onboarding' || currentView === 'home' || currentView === 'module') {
      wasOnLoginRef.current = false;
    }
  }, [currentView]);

  // Anchor the Home screen in browser history so mobile back gesture stays inside the site
  useEffect(() => {
    if (currentView === 'home') {
      const state = window.history.state as { siscomScreen?: unknown } | null;
      if (state?.siscomScreen !== 'home' || window.location.hash) {
        window.history.replaceState(
          { siscomScreen: 'home', siscomDepth: 0 },
          '',
          getBaseUrlWithoutHash()
        );
      }
    }
  }, [currentView]);

  // Ensure every screen transition opens cleanly at the top of the viewport (prevents mid-page entry on mobile)
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    setQuickPaletteOpen(false);
  }, [activeScreen]);

  // Global desktop productivity shortcuts: Ctrl+K (quick tool switch) & Ctrl+S (save active editor)
  useEffect(() => {
    if (!account || needsFirstLoginSetup) return;
    const handleShortcuts = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'k' && activeScreen !== 'home') {
        e.preventDefault();
        setQuickPaletteOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && key === 's' && activeScreen !== 'home') {
        const saveEvent = new CustomEvent(SISCOM_SAVE_SHORTCUT_EVENT, { cancelable: true });
        window.dispatchEvent(saveEvent);
        // Always prevent browser "Save Webpage" dialog inside SISCOM workspaces
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, [account, needsFirstLoginSetup, activeScreen]);

  // Handle system/mobile back & forward gestures
  useEffect(() => {
    const handlePopState = (event: PopStateEvent) => {
      if (!account || needsFirstLoginSetup) return;
      setAccessNotice(null);
      const target = getScreenFromHistoryOrHash(event.state);

      if (target === 'admin' && account.role !== 'admin') {
        window.history.replaceState(
          { siscomScreen: 'home', siscomDepth: 0 },
          '',
          getBaseUrlWithoutHash()
        );
        setActiveScreen('home');
        return;
      }
      if (target !== 'home' && target !== 'admin' && !hasModuleAccess(target)) {
        window.history.replaceState(
          { siscomScreen: 'home', siscomDepth: 0 },
          '',
          getBaseUrlWithoutHash()
        );
        setActiveScreen('home');
        return;
      }

      setActiveScreen(target);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [account, needsFirstLoginSetup, hasModuleAccess]);

  const navigateBackToHome = () => {
    setAccessNotice(null);
    const state = window.history.state as { siscomDepth?: unknown } | null;
    if (typeof state?.siscomDepth === 'number' && state.siscomDepth > 0) {
      window.history.back();
      return;
    }
    window.history.replaceState(
      { siscomScreen: 'home', siscomDepth: 0 },
      '',
      getBaseUrlWithoutHash()
    );
    setActiveScreen('home');
  };

  const navigateToScreen = (target: ActiveScreen) => {
    setAccessNotice(null);
    if (target === activeScreen) return;
    if (target === 'home') {
      navigateBackToHome();
      return;
    }
    window.history.pushState(
      { siscomScreen: target, siscomDepth: 1 },
      '',
      `${getBaseUrlWithoutHash()}#${target}`
    );
    setActiveScreen(target);
    void logActivity(
      {
        module: target as ActivityModule,
        action: 'open_module',
        summary: `Acessou ${getScreenTitle(target)}`,
      },
      { dedupeKey: `nav:${target}`, cooldownMs: 5000 }
    );
  };

  if (currentView === 'boot') {
    return (
      <div className="min-h-screen bg-[#080B09] text-[#E4EAE6] flex flex-col items-center justify-center gap-4 relative">
        <OperationalBackdrop mode="auth" />
        <motion.div
          layoutId="siscom-crest"
          transition={CREST_LAYOUT_TRANSITION}
          className="relative z-10 w-16 h-16 flex items-center justify-center"
        >
          <img
            src="/assets/logo_arma_comunicacoes.png"
            alt="SISCOM"
            className="w-full h-full object-contain opacity-95"
          />
        </motion.div>
        <div className="relative z-10 inline-flex items-center gap-2 text-xs text-[#B8B3A6]">
          <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
          <span className="font-mono tracking-wide">Carregando...</span>
        </div>
      </div>
    );
  }

  if (currentView === 'login') {
    return (
      <LoginScreen
        unauthorizedReason={unauthorizedReason}
        hasFirebaseUser={Boolean(firebaseUser)}
        isLoadingProfile={loadingProfile}
      />
    );
  }

  if (currentView === 'onboarding' && firebaseUser && account) {
    return <FirstLoginOnboarding user={firebaseUser} account={account} />;
  }

  if (!account) {
    return null;
  }

  const visibleCards = FEATURE_MODULES.filter((mod) => hasModuleAccess(mod.id));

  return (
    <EfetivoProvider>
    <div
      data-tablet-portrait={isTabletPortrait ? 'true' : undefined}
      className={`workspace-shell-root min-h-screen w-full overflow-x-hidden bg-[#080B09] text-[#E4EAE6] flex flex-col relative selection:bg-[#2D5A43]/55 selection:text-[#F4E6C4] ${
        activeScreen !== 'home'
          ? isTabletPortrait
            ? 'h-[100dvh] overflow-hidden'
            : 'lg:h-screen lg:overflow-hidden'
          : isTabletPortrait
          ? 'min-h-[100dvh]'
          : ''
      }`}
    >
      {/* Persistent Operational Backdrop for all internal module views */}
      {activeScreen !== 'home' && <OperationalBackdrop mode="workspace" />}

      {/* Expanding translucent surface transition only for occasional modules (Rule 2 + Rule 7) */}
      {activeScreen !== 'home' && !FREQUENT_MODULE_IDS.has(activeScreen) && (
        <motion.div
          layoutId={`module-surface-${activeScreen}`}
          transition={MODULE_EXPAND_TRANSITION}
          className="no-print fixed inset-0 bg-[#080B09]/25 pointer-events-none z-0"
        />
      )}

      {/* Modern Glass Top Bar (Module Views) */}
      {activeScreen !== 'home' && (() => {
        const isFrequent = FREQUENT_MODULE_IDS.has(activeScreen);
        return (
          <header className="no-print siscom-liquid-bar sticky top-0 z-30 h-14 sm:h-[58px] shrink-0 px-3.5 sm:px-6 border-b border-white/[0.09] grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <motion.div
              initial={isFrequent ? false : { opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={isFrequent ? INSTANT_TRANSITION : { duration: 0.16, ease: SISCOM_EASE }}
              className="flex items-center justify-start"
            >
              <button
                type="button"
                onClick={navigateBackToHome}
                className="group siscom-btn siscom-btn-secondary !min-h-[44px] sm:!min-h-[38px] !px-3 sm:!px-3.5 text-xs sm:text-sm !border-[#C9A961]/26 hover:!border-[#E5C17B]/52"
              >
                <ArrowLeft className="w-4 h-4 text-[#DFBC75] shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
                <span>Voltar</span>
              </button>
            </motion.div>

            <div className="inline-flex items-center justify-center gap-2.5 min-w-0">
              <motion.div
                layoutId={isFrequent ? undefined : `module-icon-${activeScreen}`}
                transition={isFrequent ? INSTANT_TRANSITION : MODULE_LOCKUP_TRANSITION}
                className="siscom-icon-vessel w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-xl flex items-center justify-center text-[#E7C580]"
              >
                {renderScreenIcon(activeScreen, 'w-4 h-4 sm:w-[19px] sm:h-[19px]')}
              </motion.div>
              <div className="min-w-0 text-left">
                <motion.h1
                  layoutId={isFrequent ? undefined : `module-title-${activeScreen}`}
                  transition={isFrequent ? INSTANT_TRANSITION : MODULE_LOCKUP_TRANSITION}
                  className="font-display text-sm sm:text-[15.5px] font-bold leading-tight tracking-[-0.015em] text-[#F6EAD0] truncate whitespace-nowrap drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)]"
                >
                  {getScreenTitle(activeScreen)}
                </motion.h1>
                <p className="hidden md:block text-[11px] leading-tight text-[#94A59B] truncate mt-0.5">
                  {getScreenDescription(activeScreen)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setQuickPaletteOpen(true)}
                title="Trocar de ferramenta (Ctrl+K)"
                aria-label="Ir para outra ferramenta do SISCOM"
                className="hidden md:inline-flex items-center gap-2 min-h-[34px] px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] hover:border-[#C9A961]/35 text-xs text-[#9EB0A6] hover:text-[#EDF2EE] transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5 text-[#DFBC75]" />
                <span>Ferramentas</span>
                <kbd className="font-mono text-[10px] text-[#8E9F96] pl-1 border-l border-white/[0.1]">
                  Ctrl K
                </kbd>
              </button>
            </div>
          </header>
        );
      })()}

      {/* Home Dashboard & Active Module View — Rule 7: frequent flows open instantaneously without mode="wait" delay */}
      {activeScreen === 'home' ? (
        <div key="screen-home" className="flex-1 flex flex-col min-h-screen">
          <HomeDashboard
            account={account}
            greeting={greeting}
            shouldSpinCrest={shouldSpinCrest}
            visibleCards={visibleCards}
            hasAgendaAccess={hasModuleAccess('agenda')}
            accessNotice={accessNotice}
            onDismissAccessNotice={() => setAccessNotice(null)}
            onNavigate={navigateToScreen}
          />
        </div>
      ) : (activeScreen === 'admin' ? account.role === 'admin' : hasModuleAccess(activeScreen)) ? (
        (() => {
          const isFrequent = FREQUENT_MODULE_IDS.has(activeScreen);
          return (
            <motion.div
              key={`screen-${activeScreen}`}
              initial={isFrequent ? false : { opacity: 0, scale: 0.985, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={
                isFrequent
                  ? INSTANT_TRANSITION
                  : { duration: 0.22, ease: SISCOM_EASE }
              }
              className={`workspace-split-container relative z-10 flex-1 flex flex-col min-h-0 ${
                isTabletPortrait ? 'overflow-hidden' : 'lg:overflow-hidden'
              }`}
            >
              <ErrorBoundary
                key={`${activeScreen}-${moduleResetTick}`}
                inline
                scopeLabel={getScreenTitle(activeScreen)}
                onReset={() => setModuleResetTick((tick) => tick + 1)}
              >
                {renderScreenContent(activeScreen)}
              </ErrorBoundary>
            </motion.div>
          );
        })()
      ) : null}

      <div className="no-print relative z-10">
        <OfflineIndicator />
      </div>

      <QuickToolPalette
        open={quickPaletteOpen}
        activeScreen={activeScreen}
        canAccessModule={(id) => (id === 'home' ? true : id === 'admin' ? account.role === 'admin' : hasModuleAccess(id))}
        isAdmin={account.role === 'admin'}
        onNavigate={navigateToScreen}
        onClose={() => setQuickPaletteOpen(false)}
      />

      <EfetivoFloatingWidget activeScreen={activeScreen} />
      <EfetivoDailyCheckinModal />
      <EfetivoTableModal />
      <EfetivoSheetsAutoSyncModal />
    </div>
    </EfetivoProvider>
  );
}

export default function App() {
  const [resetKey, setResetKey] = useState(0);

  return (
    <ErrorBoundary key={resetKey} onReset={() => setResetKey((k) => k + 1)}>
      <MotionConfig reducedMotion="user">
        <LayoutGroup>
          <UndoToastProvider>
            <AuthProvider>
              <WorkspaceShell />
            </AuthProvider>
          </UndoToastProvider>
        </LayoutGroup>
      </MotionConfig>
    </ErrorBoundary>
  );
}
