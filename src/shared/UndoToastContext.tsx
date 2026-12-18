import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';
import { SISCOM_EASE } from './motion';

export type SiscomToastTone = 'info' | 'success' | 'warning' | 'error';

export interface UndoToastOptions {
  message: string;
  undoLabel?: string;
  durationMs?: number;
  onUndo: () => void | Promise<void>;
}

export interface SiscomToastOptions {
  message: string;
  tone?: SiscomToastTone;
  durationMs?: number;
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
  /** Optional deduplication key so repeated clicks refresh instead of spamming the stack. */
  dedupeKey?: string;
}

interface ActiveToastItem {
  id: number;
  message: string;
  tone: SiscomToastTone;
  durationMs: number;
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
  dedupeKey?: string;
}

interface UndoToastContextValue {
  showToast: (options: SiscomToastOptions) => number;
  showUndo: (options: UndoToastOptions) => void;
  dismissToast: (id: number) => void;
  dismissUndo: () => void;
}

const UndoToastContext = createContext<UndoToastContextValue>({
  showToast: () => 0,
  showUndo: () => {},
  dismissToast: () => {},
  dismissUndo: () => {},
});

export const useUndoToast = () => useContext(UndoToastContext);
export const useSiscomToast = () => useContext(UndoToastContext);

/**
 * Global Save Shortcut listener (`Ctrl+S` / `Cmd+S` dispatched by App shell).
 * Calling `useSiscomSaveShortcut` inside an active workspace lets desktop users
 * save immediately with the keyboard and see the pulse confirmation.
 */
export const SISCOM_SAVE_SHORTCUT_EVENT = 'siscom:shortcut-save';
export const SISCOM_PRINT_SHORTCUT_EVENT = 'siscom:shortcut-print';
export const SISCOM_UNDO_SHORTCUT_EVENT = 'siscom:shortcut-undo';

export function useSiscomSaveShortcut(
  onSave: () => void,
  enabled = true
): void {
  const callbackRef = useRef(onSave);
  callbackRef.current = onSave;

  useEffect(() => {
    if (!enabled) return;
    const handler = (event: Event) => {
      event.preventDefault();
      callbackRef.current();
    };
    window.addEventListener(SISCOM_SAVE_SHORTCUT_EVENT, handler);
    return () => window.removeEventListener(SISCOM_SAVE_SHORTCUT_EVENT, handler);
  }, [enabled]);
}

export function useSiscomPrintShortcut(
  onPrint: () => void,
  enabled = true
): void {
  const callbackRef = useRef(onPrint);
  callbackRef.current = onPrint;

  useEffect(() => {
    if (!enabled) return;
    const handler = (event: Event) => {
      event.preventDefault();
      callbackRef.current();
    };
    window.addEventListener(SISCOM_PRINT_SHORTCUT_EVENT, handler);
    return () => window.removeEventListener(SISCOM_PRINT_SHORTCUT_EVENT, handler);
  }, [enabled]);
}

/**
 * Registers a subtle browser `beforeunload` warning while `isDirty` is true,
 * preventing accidental tab closes when edits haven't been saved yet.
 */
export function useUnsavedLeaveGuard(isDirty: boolean): void {
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);
}

const MAX_VISIBLE_TOASTS = 3;

interface StackToastCardProps {
  item: ActiveToastItem;
  onDismiss: (id: number) => void;
}

const StackToastCard: React.FC<StackToastCardProps> = ({ item, onDismiss }) => {
  const prefersReducedMotion = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const remainingMsRef = useRef(item.durationMs);
  const startedAtRef = useRef<number>(Date.now());
  const timerRef = useRef<number | null>(null);
  const touchReleaseTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (paused || undoing) {
      clearTimers();
      return;
    }

    startedAtRef.current = Date.now();
    const waitMs = Math.max(80, remainingMsRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      onDismiss(item.id);
    }, waitMs);

    return clearTimers;
  }, [paused, undoing, item.id, onDismiss, clearTimers]);

  useEffect(() => {
    return () => {
      clearTimers();
      if (touchReleaseTimerRef.current !== null) {
        window.clearTimeout(touchReleaseTimerRef.current);
      }
    };
  }, [clearTimers]);

  const pauseCountdown = useCallback(() => {
    if (paused || undoing) return;
    const elapsed = Date.now() - startedAtRef.current;
    remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
    setPaused(true);
  }, [paused, undoing]);

  const resumeCountdown = useCallback(() => {
    if (!paused || undoing) return;
    setPaused(false);
  }, [paused, undoing]);

  const handleTouchStart = () => {
    if (touchReleaseTimerRef.current !== null) {
      window.clearTimeout(touchReleaseTimerRef.current);
      touchReleaseTimerRef.current = null;
    }
    pauseCountdown();
  };

  const handleTouchEnd = () => {
    // Keep paused briefly after touch release so mobile users can comfortably tap "Desfazer" or "X"
    if (touchReleaseTimerRef.current !== null) {
      window.clearTimeout(touchReleaseTimerRef.current);
    }
    touchReleaseTimerRef.current = window.setTimeout(() => {
      touchReleaseTimerRef.current = null;
      resumeCountdown();
    }, 1100);
  };

  const handleUndoClick = async () => {
    if (!item.onUndo || undoing) return;
    clearTimers();
    setUndoing(true);
    try {
      await item.onUndo();
    } finally {
      onDismiss(item.id);
    }
  };

  const hasUndo = Boolean(item.onUndo);

  const borderClass = hasUndo
    ? 'border-[#C9A961]/42'
    : item.tone === 'success'
      ? 'border-[#7CB698]/42'
      : item.tone === 'error'
        ? 'border-[#E68F82]/45'
        : item.tone === 'warning'
          ? 'border-[#DFBC75]/45'
          : 'border-white/[0.15]';

  const barGradient = hasUndo
    ? 'bg-gradient-to-r from-[#DFBC75] via-[#C9A660] to-[#7CB698]'
    : item.tone === 'success'
      ? 'bg-gradient-to-r from-[#7CB698] to-[#A7E0BE]'
      : item.tone === 'error'
        ? 'bg-gradient-to-r from-[#D96B5D] to-[#F0A498]'
        : item.tone === 'warning'
          ? 'bg-gradient-to-r from-[#C9A660] to-[#F0D496]'
          : 'bg-gradient-to-r from-[#8BA698] to-[#C9D6CE]';

  const ToneIcon =
    item.tone === 'success'
      ? CheckCircle2
      : item.tone === 'error'
        ? AlertCircle
        : item.tone === 'warning'
          ? AlertTriangle
          : Info;

  const iconColor = hasUndo
    ? 'text-[#DFBC75]'
    : item.tone === 'success'
      ? 'text-[#8FD1AE]'
      : item.tone === 'error'
        ? 'text-[#F09A8E]'
        : item.tone === 'warning'
          ? 'text-[#E7C580]'
          : 'text-[#A6BEB1]';

  return (
    <motion.div
      layout
      role={item.tone === 'error' ? 'alert' : 'status'}
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
      transition={{ duration: prefersReducedMotion ? 0 : 0.18, ease: SISCOM_EASE }}
      onMouseEnter={pauseCountdown}
      onMouseLeave={resumeCountdown}
      onFocus={pauseCountdown}
      onBlur={resumeCountdown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      className={`pointer-events-auto relative overflow-hidden w-full max-w-md rounded-xl metal-elevated border ${borderClass} px-3.5 py-2.5 flex items-center gap-2.5 shadow-[0_20px_50px_-14px_rgba(0,0,0,0.88)]`}
    >
      <ToneIcon className={`w-4 h-4 shrink-0 ${iconColor}`} aria-hidden="true" />

      <span className="flex-1 min-w-0 text-xs sm:text-[13px] text-[#EDF2EE] leading-snug">
        {item.message}
      </span>

      {hasUndo && (
        <button
          type="button"
          disabled={undoing}
          onClick={() => void handleUndoClick()}
          className="siscom-btn siscom-btn-gold !min-h-[38px] sm:!min-h-[32px] !px-2.5 text-xs shrink-0"
        >
          <RotateCcw className={`w-3.5 h-3.5 shrink-0 ${undoing ? 'animate-spin' : ''}`} />
          <span>{undoing ? 'Voltando...' : item.undoLabel || 'Desfazer'}</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => onDismiss(item.id)}
        aria-label="Fechar aviso"
        className="min-w-[34px] min-h-[34px] sm:min-w-[28px] sm:min-h-[28px] -mr-1 rounded-lg flex items-center justify-center text-[#98A9A0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>

      {!undoing && (
        <div
          aria-hidden="true"
          className={`absolute bottom-0 inset-x-0 ${hasUndo ? 'h-[3px] bg-white/[0.08]' : 'h-[2px]'}`}
        >
          <div
            style={{
              animationDuration: `${item.durationMs}ms`,
              animationPlayState: paused ? 'paused' : 'running',
            }}
            className={`${
              prefersReducedMotion ? '' : 'siscom-toast-countdown-bar'
            } h-full w-full ${barGradient}`}
          />
        </div>
      )}
    </motion.div>
  );
};

export const UndoToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ActiveToastItem[]>([]);
  const idCounterRef = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissUndo = useCallback(() => {
    setToasts((prev) => prev.filter((t) => !t.onUndo));
  }, []);

  const showToast = useCallback((options: SiscomToastOptions): number => {
    idCounterRef.current += 1;
    const id = idCounterRef.current;
    const tone: SiscomToastTone = options.tone ?? (options.onUndo ? 'info' : 'success');
    const defaultDuration =
      options.onUndo
        ? 3500
        : tone === 'error'
          ? 6500
          : tone === 'warning'
            ? 5200
            : 3800;

    const nextItem: ActiveToastItem = {
      id,
      message: options.message,
      tone,
      durationMs: options.durationMs ?? defaultDuration,
      undoLabel: options.undoLabel,
      onUndo: options.onUndo,
      dedupeKey: options.dedupeKey,
    };

    setToasts((prev) => {
      const filtered = options.dedupeKey
        ? prev.filter((t) => t.dedupeKey !== options.dedupeKey)
        : prev.filter((t) => !(t.message === nextItem.message && Boolean(t.onUndo) === Boolean(nextItem.onUndo)));
      const combined = [...filtered, nextItem];
      return combined.slice(-MAX_VISIBLE_TOASTS);
    });

    return id;
  }, []);

  const showUndo = useCallback(
    (options: UndoToastOptions) => {
      showToast({
        message: options.message,
        tone: 'info',
        durationMs: options.durationMs ?? 3500,
        undoLabel: options.undoLabel,
        onUndo: options.onUndo,
      });
    },
    [showToast]
  );

  const toastsRef = useRef(toasts);
  toastsRef.current = toasts;

  useEffect(() => {
    const handleUndoShortcut = (event: Event) => {
      const latestUndo = [...toastsRef.current].reverse().find((t) => Boolean(t.onUndo));
      if (!latestUndo?.onUndo) return;
      event.preventDefault();
      dismissToast(latestUndo.id);
      void Promise.resolve(latestUndo.onUndo());
    };
    window.addEventListener(SISCOM_UNDO_SHORTCUT_EVENT, handleUndoShortcut);
    return () => window.removeEventListener(SISCOM_UNDO_SHORTCUT_EVENT, handleUndoShortcut);
  }, [dismissToast]);

  return (
    <UndoToastContext.Provider value={{ showToast, showUndo, dismissToast, dismissUndo }}>
      {children}

      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed inset-x-0 bottom-[78px] sm:inset-x-auto sm:right-5 sm:bottom-[86px] z-[180] flex flex-col items-center sm:items-end gap-2 px-3 sm:px-0 sm:w-[400px] sm:max-w-[calc(100vw-2.5rem)]"
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {toasts.map((item) => (
            <StackToastCard key={item.id} item={item} onDismiss={dismissToast} />
          ))}
        </AnimatePresence>
      </div>
    </UndoToastContext.Provider>
  );
};
