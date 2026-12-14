import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RotateCcw, X } from 'lucide-react';
import { SISCOM_EASE } from './motion';

export interface UndoToastOptions {
  message: string;
  undoLabel?: string;
  durationMs?: number;
  onUndo: () => void | Promise<void>;
}

interface ActiveUndoToast extends UndoToastOptions {
  id: number;
  durationMs: number;
}

interface UndoToastContextValue {
  showUndo: (options: UndoToastOptions) => void;
  dismissUndo: () => void;
}

const UndoToastContext = createContext<UndoToastContextValue>({
  showUndo: () => {},
  dismissUndo: () => {},
});

export const useUndoToast = () => useContext(UndoToastContext);

/**
 * Global Save Shortcut listener (`Ctrl+S` / `Cmd+S` dispatched by App shell).
 * Calling `useSiscomSaveShortcut` inside an active workspace lets desktop users
 * save immediately with the keyboard and see the pulse confirmation.
 */
export const SISCOM_SAVE_SHORTCUT_EVENT = 'siscom:shortcut-save';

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

export const UndoToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [active, setActive] = useState<ActiveUndoToast | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [paused, setPaused] = useState(false);
  const timerRef = useRef<number | null>(null);
  const idCounterRef = useRef(0);
  const prefersReducedMotion = useReducedMotion();

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismissUndo = useCallback(() => {
    clearTimer();
    setActive(null);
    setUndoing(false);
    setPaused(false);
  }, [clearTimer]);

  const showUndo = useCallback(
    (options: UndoToastOptions) => {
      clearTimer();
      idCounterRef.current += 1;
      const durationMs = options.durationMs ?? 5200;
      setUndoing(false);
      setPaused(false);
      setActive({
        ...options,
        id: idCounterRef.current,
        durationMs,
      });
    },
    [clearTimer]
  );

  useEffect(() => {
    if (!active || paused || undoing) return;
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setActive(null);
      timerRef.current = null;
    }, active.durationMs);
    return clearTimer;
  }, [active, paused, undoing, clearTimer]);

  const handleUndoClick = async () => {
    if (!active || undoing) return;
    clearTimer();
    setUndoing(true);
    try {
      await active.onUndo();
    } finally {
      setActive(null);
      setUndoing(false);
      setPaused(false);
    }
  };

  return (
    <UndoToastContext.Provider value={{ showUndo, dismissUndo }}>
      {children}

      <div
        aria-live="polite"
        className="no-print pointer-events-none fixed inset-x-0 bottom-[74px] sm:bottom-5 z-[110] flex justify-center px-3"
      >
        <AnimatePresence>
          {active && (
            <motion.div
              key={active.id}
              role="status"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
              transition={{ duration: 0.18, ease: SISCOM_EASE }}
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
              className="pointer-events-auto relative overflow-hidden w-full max-w-md rounded-xl metal-elevated border border-[#C9A961]/35 px-3.5 py-2.5 flex items-center gap-3 shadow-[0_20px_50px_-14px_rgba(0,0,0,0.88)]"
            >
              <span className="flex-1 min-w-0 text-xs sm:text-[13px] text-[#EDF2EE] leading-snug">
                {active.message}
              </span>

              <button
                type="button"
                disabled={undoing}
                onClick={() => void handleUndoClick()}
                className="siscom-btn siscom-btn-gold !min-h-[40px] sm:!min-h-[34px] !px-3 text-xs shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>{active.undoLabel || 'Desfazer'}</span>
              </button>

              <button
                type="button"
                onClick={dismissUndo}
                aria-label="Fechar aviso"
                className="min-w-[36px] min-h-[36px] sm:min-w-[30px] sm:min-h-[30px] -mr-1 rounded-lg flex items-center justify-center text-[#98A9A0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {!prefersReducedMotion && !paused && !undoing && (
                <motion.div
                  key={`bar-${active.id}`}
                  aria-hidden="true"
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: active.durationMs / 1000, ease: 'linear' }}
                  style={{ transformOrigin: 'left center' }}
                  className="absolute bottom-0 inset-x-0 h-[2px] bg-gradient-to-r from-[#DFBC75] via-[#C9A660] to-[#7CB698]"
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </UndoToastContext.Provider>
  );
};
