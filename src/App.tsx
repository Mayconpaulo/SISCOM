import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGroup, MotionConfig, motion } from 'motion/react';
import { ArrowLeft, Keyboard, RotateCcw, Search } from 'lucide-react';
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
  registerVaultWriteListener,
} from './core/privacy/privacyVault';
import { OfflineIndicator } from './core/pwa/PWAComponents';
import { type ActivityModule, logActivity } from './core/audit/activityLogger';
import {
  ActiveScreen,
  FEATURE_MODULES,
  VALID_SCREENS,
  getScreenTitle,
  renderScreenContent,
  resetLazyModule,
} from './modules/registry';
import { EfetivoProvider } from './modules/efetivo/EfetivoContext';
import { EfetivoFloatingWidget } from './modules/efetivo/EfetivoFloatingWidget';
import { EfetivoDailyCheckinModal } from './modules/efetivo/EfetivoDailyCheckinModal';
import { EfetivoSheetsAutoSyncModal } from './modules/efetivo/EfetivoSheetsAutoSyncModal';
import { EfetivoTableModal } from './modules/efetivo/EfetivoTableModal';
import {
  CREST_LAYOUT_TRANSITION,
  MODULE_CONTENT_TRANSITION,
  MODULE_EXPAND_TRANSITION,
  SISCOM_EASE,
} from './shared/motion';
import { SiscomLiquidGlassEngine } from './shared/liquidGlass';
import { OperationalBackdrop } from './shared/OperationalBackdrop';
import { QuickToolPalette } from './shared/QuickToolPalette';
import { KeyboardShortcutsModal } from './shared/KeyboardShortcutsModal';
import { type ArcModuleItem, ModuleArcHeaderDial } from './shared/ModuleArcHeaderDial';
import {
  MODULE_DRAFT_KEYS,
  SISCOM_DRAFT_META_EVENT,
  clearModuleDraftWithSnapshot,
  formatRelativeDraftTime,
  getModuleDraftMeta,
  recordDraftMutationForKey,
  restoreModuleDraftSnapshot,
} from './shared/draftSessionTracker';
import {
  SISCOM_PRINT_SHORTCUT_EVENT,
  SISCOM_SAVE_SHORTCUT_EVENT,
  SISCOM_UNDO_SHORTCUT_EVENT,
  UndoToastProvider,
  useSiscomToast,
} from './shared/UndoToastContext';
import { SiscomFormNudgeListener, SiscomSpinner } from './shared/ui';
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
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [draftMetaTick, setDraftMetaTick] = useState(0);
  const isTabletPortrait = useTabletPortrait();
  const { showToast } = useSiscomToast();

  // Track if the user came directly from Login (to spin the crest only on subsequent logins -> Home)
  const wasOnLoginRef = useRef(false);
  const announcedDraftModulesRef = useRef<Set<string>>(new Set());
  const prevPermsSnapshotRef = useRef<{
    uid: string;
    perms: Record<ModuleKey, boolean>;
  } | null>(null);
  const headerLeftRef = useRef<HTMLDivElement | null>(null);
  const headerRightRef = useRef<HTMLDivElement | null>(null);
  const [headerSafeInsets, setHeaderSafeInsets] = useState<{ left: number; right: number }>({
    left: 112,
    right: 220,
  });

  // Measure side button widths inside module header so the full-width page-centered arc
  // always stays aligned to 50% of the page while fading out cleanly before the buttons
  useEffect(() => {
    if (activeScreen === 'home') return;
    const measureHeaderControls = () => {
      const leftEl = headerLeftRef.current;
      const rightEl = headerRightRef.current;
      const headerEl = leftEl?.parentElement ?? rightEl?.parentElement;
      if (!headerEl) return;
      const headerRect = headerEl.getBoundingClientRect();
      const leftRightEdge = leftEl
        ? Math.max(0, leftEl.getBoundingClientRect().right - headerRect.left)
        : 0;
      const rightLeftEdge = rightEl
        ? Math.max(0, headerRect.right - rightEl.getBoundingClientRect().left)
        : 0;
      const nextLeft = Math.ceil(leftRightEdge + 12);
      const nextRight = Math.ceil(rightLeftEdge + 12);
      setHeaderSafeInsets((prev) =>
        prev.left === nextLeft && prev.right === nextRight
          ? prev
          : { left: nextLeft, right: nextRight }
      );
    };

    measureHeaderControls();
    const raf = window.requestAnimationFrame(measureHeaderControls);
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(measureHeaderControls)
        : null;
    if (ro) {
      if (headerLeftRef.current) ro.observe(headerLeftRef.current);
      if (headerRightRef.current) ro.observe(headerRightRef.current);
      if (headerLeftRef.current?.parentElement) {
        ro.observe(headerLeftRef.current.parentElement);
      }
    }
    window.addEventListener('resize', measureHeaderControls);
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', measureHeaderControls);
    };
  }, [activeScreen, draftMetaTick]);

  // Prevent browser from opening dropped files in a new tab anywhere in SISCOM
  useEffect(() => {
    installGlobalFileDropGuard();
  }, []);

  // Automatically record draft edit timestamps whenever any module persists state to the local vault
  useEffect(() => {
    const unsubVault = registerVaultWriteListener((uid, key) => {
      recordDraftMutationForKey(uid, key);
    });
    const onMetaChange = () => setDraftMetaTick((t) => t + 1);
    window.addEventListener(SISCOM_DRAFT_META_EVENT, onMetaChange);
    return () => {
      unsubVault();
      window.removeEventListener(SISCOM_DRAFT_META_EVENT, onMetaChange);
    };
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
    setShortcutsModalOpen(false);
  }, [activeScreen]);

  const arcModules = useMemo<ArcModuleItem[]>(() => {
    if (!account) return [];
    const list: ArcModuleItem[] = FEATURE_MODULES.filter(
      (mod) => !mod.externalUrl && hasModuleAccess(mod.id)
    ).map((mod) => ({
      id: mod.id,
      title: mod.title,
      description: mod.description,
    }));
    if (account.role === 'admin') {
      list.push({
        id: 'admin',
        title: 'Administração',
        description: 'Contas, permissões de acesso e histórico',
      });
    }
    return list;
  }, [account, hasModuleAccess]);

  const handleClearActiveModuleDraft = useCallback(
    (targetModule: ModuleKey) => {
      if (!account?.uid) return;
      const snapshot = clearModuleDraftWithSnapshot(account.uid, targetModule);
      setModuleResetTick((tick) => tick + 1);
      setDraftMetaTick((t) => t + 1);
      showToast({
        message: `Rascunho de ${getScreenTitle(targetModule)} limpo.`,
        tone: 'info',
        durationMs: 5500,
        undoLabel: 'Desfazer',
        dedupeKey: `draft-cleared:${targetModule}`,
        onUndo:
          Object.keys(snapshot).length > 0
            ? () => {
                restoreModuleDraftSnapshot(account.uid, targetModule, snapshot);
                setModuleResetTick((tick) => tick + 1);
                setDraftMetaTick((t) => t + 1);
              }
            : undefined,
      });
    },
    [account?.uid, showToast]
  );

  // Notify once per session when resuming a module that has a previously saved draft
  useEffect(() => {
    if (!account?.uid || !isVaultReady) return;
    if (activeScreen === 'home' || activeScreen === 'admin') return;
    if (!MODULE_DRAFT_KEYS[activeScreen]) return;
    const key = `${account.uid}:${activeScreen}`;
    if (announcedDraftModulesRef.current.has(key)) return;

    const draft = getModuleDraftMeta(account.uid, activeScreen);
    if (!draft) return;

    announcedDraftModulesRef.current.add(key);
    // Only show "restored" notice if the draft is from an earlier edit (> 45s ago)
    if (Date.now() - draft.updatedAt < 45_000) return;

    const moduleAtOpen = activeScreen;
    showToast({
      message: `Rascunho de ${getScreenTitle(moduleAtOpen)} retomado (${formatRelativeDraftTime(draft.updatedAt)}).`,
      tone: 'info',
      durationMs: 5200,
      undoLabel: 'Começar limpo',
      dedupeKey: `draft-resumed:${moduleAtOpen}`,
      onUndo: () => {
        handleClearActiveModuleDraft(moduleAtOpen);
      },
    });
  }, [activeScreen, account?.uid, isVaultReady, showToast, handleClearActiveModuleDraft]);

  // Global desktop productivity shortcuts:
  // Ctrl+K (quick palette), Ctrl+S (save), Ctrl+P (print), Ctrl+Z (undo toast),
  // Alt+Left/Right (rotate top arc), Ctrl+/ or ? (shortcuts guide)
  useEffect(() => {
    if (!account || needsFirstLoginSetup) return;
    const isEditableTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target.isContentEditable
      );
    };

    const handleShortcuts = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && key === 'k' && activeScreen !== 'home') {
        e.preventDefault();
        setShortcutsModalOpen(false);
        setQuickPaletteOpen((v) => !v);
        return;
      }

      if ((mod && key === '/') || (!mod && !e.altKey && e.key === '?' && !isEditableTarget(e.target))) {
        e.preventDefault();
        setQuickPaletteOpen(false);
        setShortcutsModalOpen((v) => !v);
        return;
      }

      if (mod && key === 's' && activeScreen !== 'home') {
        e.preventDefault();
        const saveEvent = new CustomEvent(SISCOM_SAVE_SHORTCUT_EVENT, { cancelable: true });
        const notHandled = window.dispatchEvent(saveEvent);
        if (notHandled) {
          showToast({
            message: 'Rascunho salvo automaticamente.',
            tone: 'success',
            durationMs: 2400,
            dedupeKey: 'global-autosave-confirm',
          });
        }
        return;
      }

      if (mod && key === 'p' && activeScreen !== 'home' && activeScreen !== 'admin') {
        const printEvent = new CustomEvent(SISCOM_PRINT_SHORTCUT_EVENT, { cancelable: true });
        const notHandled = window.dispatchEvent(printEvent);
        if (!notHandled) {
          e.preventDefault();
        }
        return;
      }

      if (mod && !e.shiftKey && key === 'z' && !isEditableTarget(e.target)) {
        const undoEvent = new CustomEvent(SISCOM_UNDO_SHORTCUT_EVENT, { cancelable: true });
        const notHandled = window.dispatchEvent(undoEvent);
        if (!notHandled) {
          e.preventDefault();
        }
        return;
      }

      if (
        e.altKey &&
        !mod &&
        (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
        activeScreen !== 'home' &&
        arcModules.length > 1 &&
        !isEditableTarget(e.target)
      ) {
        e.preventDefault();
        const idx = arcModules.findIndex((m) => m.id === activeScreen);
        if (idx >= 0) {
          const step = e.key === 'ArrowRight' ? 1 : -1;
          const next = arcModules[(idx + step + arcModules.length) % arcModules.length];
          if (next && next.id !== activeScreen) {
            navigateToScreen(next.id);
          }
        }
      }
    };

    window.addEventListener('keydown', handleShortcuts);
    return () => window.removeEventListener('keydown', handleShortcuts);
  }, [account, needsFirstLoginSetup, activeScreen, arcModules, showToast]);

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
    // Keep browser history 1-level deep ([home -> activeModule]) so switching between
    // modules via the arc or Ctrl+K never traps Back in a chain of previous modules.
    if (activeScreen === 'home') {
      window.history.pushState(
        { siscomScreen: target, siscomDepth: 1 },
        '',
        `${getBaseUrlWithoutHash()}#${target}`
      );
    } else {
      window.history.replaceState(
        { siscomScreen: target, siscomDepth: 1 },
        '',
        `${getBaseUrlWithoutHash()}#${target}`
      );
    }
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
      className={`workspace-shell-root min-h-[100dvh] w-full overflow-x-clip bg-[#080B09] text-[#E4EAE6] flex flex-col relative selection:bg-[#2D5A43]/55 selection:text-[#F4E6C4] ${
        activeScreen !== 'home'
          ? isTabletPortrait
            ? 'h-[100dvh] overflow-hidden'
            : 'lg:h-[100dvh] lg:overflow-hidden'
          : ''
      }`}
    >
      {/* Persistent Operational Backdrop for all internal module views */}
      {activeScreen !== 'home' && <OperationalBackdrop mode="workspace" />}

      {/* Unified fast expanding translucent surface transition for all module views (~200ms) */}
      {activeScreen !== 'home' && (
        <motion.div
          layoutId={`module-surface-${activeScreen}`}
          transition={MODULE_EXPAND_TRANSITION}
          className="no-print fixed inset-0 bg-[#080B09]/25 pointer-events-none z-0"
        />
      )}

      {/* Modern Glass Top Bar (Module Views) with Page-Centered Near-180° Curved Arc Dial */}
      {activeScreen !== 'home' && (
        <header className="no-print siscom-liquid-bar sticky top-0 z-30 h-[56px] sm:h-[58px] shrink-0 px-2.5 sm:px-5 border-b border-white/[0.09] relative flex items-center justify-between gap-2">
          <motion.div
            ref={headerLeftRef}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.16, ease: SISCOM_EASE }}
            className="relative z-20 flex items-center justify-start shrink-0"
          >
            <button
              type="button"
              onClick={navigateBackToHome}
              className="group siscom-btn siscom-btn-secondary !min-h-[40px] sm:!min-h-[38px] !px-2.5 sm:!px-3.5 text-xs sm:text-sm !border-[#C9A961]/26 hover:!border-[#E5C17B]/52"
            >
              <ArrowLeft className="w-4 h-4 text-[#DFBC75] shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
              <span className="hidden xs:inline sm:inline">Voltar</span>
            </button>
          </motion.div>

          <ModuleArcHeaderDial
            activeScreen={activeScreen}
            items={arcModules}
            onSelect={navigateToScreen}
            leftSafePx={headerSafeInsets.left}
            rightSafePx={headerSafeInsets.right}
          />

          <div
            ref={headerRightRef}
            className="relative z-20 flex items-center justify-end gap-1.5 shrink-0"
          >
            {activeScreen !== 'admin' &&
              Boolean(MODULE_DRAFT_KEYS[activeScreen]) &&
              draftMetaTick >= 0 &&
              Boolean(getModuleDraftMeta(account.uid, activeScreen)) && (
                <button
                  type="button"
                  onClick={() => handleClearActiveModuleDraft(activeScreen)}
                  title="Começar rascunho limpo neste módulo"
                  aria-label="Começar rascunho limpo"
                  className="hidden xl:inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-xl siscom-liquid-chip hover:border-[#DFBC75]/45 text-[11px] text-[#9EB0A6] hover:text-[#F4E6C4] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3 text-[#DFBC75]" />
                  <span>Limpar</span>
                </button>
              )}

            <button
              type="button"
              onClick={() => setShortcutsModalOpen(true)}
              title="Atalhos do teclado (Ctrl+/)"
              aria-label="Ver atalhos do teclado"
              className="hidden lg:inline-flex items-center justify-center w-[34px] h-[34px] rounded-xl siscom-liquid-chip hover:border-[#DFBC75]/45 text-[#A8B8AF] hover:text-[#F2F6F3] transition-colors cursor-pointer"
            >
              <Keyboard className="w-3.5 h-3.5 text-[#DFBC75]" />
            </button>

            <button
              type="button"
              onClick={() => setQuickPaletteOpen(true)}
              title="Trocar de ferramenta (Ctrl+K)"
              aria-label="Ir para outra ferramenta do SISCOM"
              className="hidden md:inline-flex items-center gap-2 min-h-[34px] px-2.5 rounded-xl siscom-liquid-chip hover:border-[#DFBC75]/45 text-xs text-[#A8B8AF] hover:text-[#F2F6F3] transition-colors cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 text-[#DFBC75]" />
              <span>Ferramentas</span>
              <kbd className="font-mono text-[10px] text-[#8E9F96] pl-1 border-l border-white/[0.1]">
                Ctrl K
              </kbd>
            </button>
          </div>
        </header>
      )}

      {/* Home Dashboard & Active Module View — Standardized crisp ~190ms entry across every module */}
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
        <motion.div
          key={`screen-${activeScreen}`}
          initial={{ opacity: 0, scale: 0.988, y: 6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={MODULE_CONTENT_TRANSITION}
          className={`workspace-split-container relative z-10 flex-1 flex flex-col min-h-0 ${
            isTabletPortrait ? 'overflow-hidden' : 'lg:overflow-hidden'
          }`}
        >
          <ErrorBoundary
            key={`${activeScreen}-${moduleResetTick}`}
            inline
            scopeLabel={getScreenTitle(activeScreen)}
            onReset={() => {
              resetLazyModule(activeScreen);
              setModuleResetTick((tick) => tick + 1);
            }}
          >
            <React.Suspense
              fallback={
                <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 px-4 py-12">
                  <SiscomSpinner className="w-6 h-6" tone="gold" />
                  <span className="text-xs font-medium tracking-wide text-[#A6B5AC]">
                    Abrindo {getScreenTitle(activeScreen)}...
                  </span>
                </div>
              }
            >
              {renderScreenContent(activeScreen)}
            </React.Suspense>
          </ErrorBoundary>
        </motion.div>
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

      <KeyboardShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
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
      <SiscomLiquidGlassEngine />
      <SiscomFormNudgeListener />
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
