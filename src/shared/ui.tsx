import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Info,
  MoreVertical,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  BLUR_ICON_REDUCED_VARIANTS,
  BLUR_ICON_VARIANTS,
  MASK_REVEAL_VARIANTS,
  PULSE_CONFIRM_KEYFRAMES,
  PULSE_CONFIRM_TRANSITION,
  SISCOM_EASE,
  SISCOM_MODAL_SCRIM_CLASS,
  modalBackdropVariants,
  modalPanelVariants,
  noticeVariants,
} from './motion';

/* ── Loading Spinner ─────────────────────────────────────────────────────── */

export interface SiscomSpinnerProps {
  className?: string;
  tone?: 'light' | 'gold' | 'olive';
}

export const SiscomSpinner: React.FC<SiscomSpinnerProps> = ({
  className = 'w-4 h-4',
  tone = 'light',
}) => {
  const toneClass =
    tone === 'gold'
      ? 'border-[#C29B56]/30 border-t-[#E5C17B]'
      : tone === 'olive'
        ? 'border-[#83B499]/30 border-t-[#83B499]'
        : 'border-white/25 border-t-white';

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block shrink-0 rounded-full border-2 animate-spin',
        toneClass,
        className
      )}
    />
  );
};

/* ── Rule 3: Icon Swap with Blur + Subtle Shrink (< 300ms) ───────────────── */

export interface BlurSwapIconProps {
  iconKey: string | number | boolean;
  children: React.ReactNode;
  className?: string;
}

export const BlurSwapIcon: React.FC<BlurSwapIconProps> = ({
  iconKey,
  children,
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();
  return (
    <span className={cn('inline-flex items-center justify-center shrink-0', className)}>
      <motion.span
        key={String(iconKey)}
        variants={prefersReducedMotion ? BLUR_ICON_REDUCED_VARIANTS : BLUR_ICON_VARIANTS}
        initial="initial"
        animate="animate"
        className="inline-flex items-center justify-center"
      >
        {children}
      </motion.span>
    </span>
  );
};

/* ── Slot-Machine Vertical Label Morph (Zero Width Jitter via Ghost Grid) ── */

export interface SiscomSlotTextProps {
  textKey: string | number;
  children: React.ReactNode;
  widthCandidates?: readonly React.ReactNode[];
  className?: string;
}

export const SiscomSlotText: React.FC<SiscomSlotTextProps> = ({
  textKey,
  children,
  widthCandidates,
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return (
      <span className={cn('inline-grid items-center justify-items-center', className)}>
        {widthCandidates?.map((candidate, idx) => (
          <span
            key={idx}
            aria-hidden="true"
            className="col-start-1 row-start-1 invisible pointer-events-none select-none whitespace-nowrap"
          >
            {candidate}
          </span>
        ))}
        <span className="col-start-1 row-start-1 whitespace-nowrap">{children}</span>
      </span>
    );
  }

  return (
    <span
      className={cn(
        'inline-grid items-center justify-items-center overflow-hidden align-middle',
        className
      )}
    >
      {widthCandidates?.map((candidate, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible pointer-events-none select-none whitespace-nowrap"
        >
          {candidate}
        </span>
      ))}
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={String(textKey)}
          initial={{ y: '80%', opacity: 0 }}
          animate={{ y: '0%', opacity: 1 }}
          exit={{ y: '-80%', opacity: 0 }}
          transition={{ duration: 0.17, ease: SISCOM_EASE }}
          className="col-start-1 row-start-1 whitespace-nowrap will-change-transform"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
};

/* ── Odometer Rolling Number (Precision Watchmaker Digit Transitions) ────── */

export interface SiscomRollingNumberProps {
  value: number;
  padStart?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export const SiscomRollingNumber: React.FC<SiscomRollingNumberProps> = ({
  value,
  padStart,
  prefix = '',
  suffix = '',
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const safeVal = Number.isFinite(value) ? Math.round(value) : 0;
  const prevRef = useRef(safeVal);
  const direction = safeVal >= prevRef.current ? 1 : -1;

  useEffect(() => {
    prevRef.current = safeVal;
  }, [safeVal]);

  const raw = padStart ? String(safeVal).padStart(padStart, '0') : String(safeVal);

  if (prefersReducedMotion) {
    return (
      <span className={cn('inline-flex items-baseline tabular-nums', className)}>
        {prefix}
        {raw}
        {suffix}
      </span>
    );
  }

  const chars = raw.split('');

  return (
    <span className={cn('inline-flex items-baseline tabular-nums', className)}>
      {prefix && <span>{prefix}</span>}
      {chars.map((char, idx) => {
        const slotIndex = chars.length - idx;
        if (!/\d/.test(char)) {
          return <span key={`sep-${slotIndex}`}>{char}</span>;
        }
        return (
          <span
            key={`pos-${slotIndex}`}
            className="relative inline-grid overflow-hidden h-[1.15em] leading-[1.15em] align-bottom"
          >
            <span
              aria-hidden="true"
              className="col-start-1 row-start-1 invisible pointer-events-none select-none"
            >
              0
            </span>
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={`${slotIndex}-${char}`}
                initial={{ y: direction > 0 ? '85%' : '-85%', opacity: 0 }}
                animate={{ y: '0%', opacity: 1 }}
                exit={{ y: direction > 0 ? '-85%' : '85%', opacity: 0 }}
                transition={{ duration: 0.22, ease: SISCOM_EASE }}
                className="col-start-1 row-start-1 inline-block text-center will-change-transform"
              >
                {char}
              </motion.span>
            </AnimatePresence>
          </span>
        );
      })}
      {suffix && <span>{suffix}</span>}
    </span>
  );
};


/* ── Rule 1: Pulse-to-Confirm Hook & Button (~250ms pulse + ~1.5s check) ── */

export function useSavePulse(durationMs = 1500) {
  const [pulsed, setPulsed] = useState(false);
  const timerRef = useRef<number | null>(null);

  const resetPulse = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPulsed(false);
  }, []);

  const triggerPulse = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    setPulsed(true);
    timerRef.current = window.setTimeout(() => {
      setPulsed(false);
      timerRef.current = null;
    }, durationMs);
  }, [durationMs]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { pulsed, triggerPulse, resetPulse };
}

export interface SiscomPulseButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  loading?: boolean;
  confirmed?: boolean;
  icon?: React.ReactNode;
  confirmedIcon?: React.ReactNode;
  label: React.ReactNode;
  loadingLabel?: React.ReactNode;
  confirmedLabel?: React.ReactNode;
  spinnerTone?: 'light' | 'gold' | 'olive';
}

export const SiscomPulseButton: React.FC<SiscomPulseButtonProps> = ({
  loading = false,
  confirmed = false,
  icon,
  confirmedIcon,
  label,
  loadingLabel,
  confirmedLabel,
  spinnerTone = 'light',
  className = 'siscom-btn siscom-btn-primary',
  disabled,
  type = 'button',
  ...rest
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [autoConfirmed, setAutoConfirmed] = useState(false);
  const wasLoadingRef = useRef(false);
  const doneTimerRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (loading) {
      wasLoadingRef.current = true;
      setAutoConfirmed(false);
      if (doneTimerRef.current !== null) {
        window.clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
      return;
    }
    if (wasLoadingRef.current && !confirmed) {
      wasLoadingRef.current = false;
      setAutoConfirmed(true);
      doneTimerRef.current = window.setTimeout(() => {
        setAutoConfirmed(false);
        doneTimerRef.current = null;
      }, 1650);
    } else if (!loading) {
      wasLoadingRef.current = false;
    }
  }, [loading, confirmed]);

  useEffect(() => {
    return () => {
      if (doneTimerRef.current !== null) {
        window.clearTimeout(doneTimerRef.current);
      }
    };
  }, []);

  const isConfirmed = confirmed || autoConfirmed;
  const iconStateKey = loading ? 'loading' : isConfirmed ? 'confirmed' : 'idle';
  const renderedIcon = loading ? (
    <SiscomSpinner className="w-3.5 h-3.5" tone={spinnerTone} />
  ) : isConfirmed ? (
    confirmedIcon ?? <CheckCircle2 className="w-4 h-4 text-[#9CE3B9] shrink-0" />
  ) : (
    icon ?? null
  );

  return (
    <motion.button
      type={type}
      disabled={disabled || loading}
      animate={
        isConfirmed && !prefersReducedMotion
          ? PULSE_CONFIRM_KEYFRAMES
          : { scale: 1 }
      }
      transition={PULSE_CONFIRM_TRANSITION}
      className={cn(
        'relative overflow-hidden',
        className,
        isConfirmed &&
          '!bg-[#1A3E2D] !text-[#E4F7EC] !border-[#8AC0A3]/75 !shadow-[0_0_0_2px_rgba(138,192,163,0.22)]'
      )}
      {...(rest as Record<string, unknown>)}
    >
      {loading && (
        <>
          <span aria-hidden="true" className="siscom-btn-progress-sweep" />
          <span aria-hidden="true" className="siscom-btn-progress-bar">
            <span className="siscom-btn-progress-bar-fill" />
          </span>
        </>
      )}
      {isConfirmed && (
        <>
          <span aria-hidden="true" className="siscom-btn-done-sheen" />
          <motion.span
            aria-hidden="true"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: SISCOM_EASE }}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] origin-left bg-[#8AC0A3]"
          />
        </>
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-[inherit]">
        {renderedIcon && <BlurSwapIcon iconKey={iconStateKey}>{renderedIcon}</BlurSwapIcon>}
        <SiscomSlotText
          textKey={iconStateKey}
          widthCandidates={[label, confirmedLabel ?? 'Pronto']}
        >
          {loading
            ? loadingLabel ?? label
            : isConfirmed
              ? confirmedLabel ?? 'Pronto'
              : label}
        </SiscomSlotText>
      </span>
    </motion.button>
  );
};

/* ── Action Progress Button: Save / Export PDF / Print ───────────────────── */

export interface SiscomProgressButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'onClick'> {
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
  loading?: boolean;
  confirmed?: boolean;
  actionKind?: 'save' | 'pdf' | 'print' | 'export';
  icon?: React.ReactNode;
  label: React.ReactNode;
  loadingLabel?: React.ReactNode;
  confirmedLabel?: React.ReactNode;
  doneLabel?: React.ReactNode;
  doneDurationMs?: number;
  spinnerTone?: 'light' | 'gold' | 'olive';
  iconOnly?: boolean;
}

export const SiscomProgressButton: React.FC<SiscomProgressButtonProps> = ({
  onClick,
  loading: controlledLoading,
  confirmed: controlledConfirmed = false,
  actionKind = 'save',
  icon,
  label,
  loadingLabel,
  confirmedLabel,
  doneLabel,
  doneDurationMs = 1650,
  spinnerTone = 'light',
  iconOnly = false,
  className = 'siscom-btn siscom-btn-primary',
  disabled,
  type = 'button',
  ...rest
}) => {
  const prefersReducedMotion = useReducedMotion();
  const isControlled = controlledLoading !== undefined;
  const [internalPhase, setInternalPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const prevControlledLoadingRef = useRef<boolean>(Boolean(controlledLoading));
  const skipNextDoneRef = useRef<boolean>(false);
  const doneTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (doneTimerRef.current !== null) window.clearTimeout(doneTimerRef.current);
    };
  }, []);

  const triggerDonePhase = useCallback(() => {
    if (!mountedRef.current) return;
    if (doneTimerRef.current !== null) {
      window.clearTimeout(doneTimerRef.current);
    }
    setInternalPhase('done');
    doneTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) {
        setInternalPhase('idle');
      }
      doneTimerRef.current = null;
    }, doneDurationMs);
  }, [doneDurationMs]);

  useLayoutEffect(() => {
    if (!isControlled) return;
    const isNowLoading = Boolean(controlledLoading);
    if (isNowLoading) {
      skipNextDoneRef.current = false;
      if (doneTimerRef.current !== null) {
        window.clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
      setInternalPhase('idle');
    } else if (prevControlledLoadingRef.current && !isNowLoading) {
      if (skipNextDoneRef.current) {
        skipNextDoneRef.current = false;
        setInternalPhase('idle');
      } else {
        triggerDonePhase();
      }
    }
    prevControlledLoadingRef.current = isNowLoading;
  }, [isControlled, controlledLoading, triggerDonePhase]);

  const isRunning = isControlled ? Boolean(controlledLoading) : internalPhase === 'running';
  const isDone = !isRunning && (controlledConfirmed || internalPhase === 'done');

  const defaultLoadingLabel =
    actionKind === 'pdf'
      ? 'Gerando PDF...'
      : actionKind === 'print'
        ? 'Preparando...'
        : actionKind === 'export'
          ? 'Exportando...'
          : 'Salvando...';

  const defaultConfirmedLabel =
    actionKind === 'pdf'
      ? 'PDF pronto'
      : actionKind === 'print'
        ? 'Pronto'
        : actionKind === 'export'
          ? 'Pronto'
          : 'Salvo';

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled || isRunning) return;
    if (!onClick) return;

    skipNextDoneRef.current = false;
    let result: unknown;
    try {
      result = onClick(e);
    } catch {
      skipNextDoneRef.current = true;
      setInternalPhase('idle');
      return;
    }

    if (result && typeof (result as Promise<unknown>).then === 'function') {
      if (!isControlled) {
        setInternalPhase('running');
      }
      void (result as Promise<unknown>)
        .then((resolved) => {
          if (resolved === false || resolved === 'cancelled') {
            skipNextDoneRef.current = true;
            if (mountedRef.current) setInternalPhase('idle');
            return;
          }
          if (!isControlled) {
            triggerDonePhase();
          }
        })
        .catch(() => {
          skipNextDoneRef.current = true;
          if (mountedRef.current) setInternalPhase('idle');
        });
    } else if (!isControlled && actionKind !== 'save') {
      // Synchronous download/print already executed inside onClick:
      // confirm immediately instead of showing a lagging spinner afterward.
      triggerDonePhase();
    }
  };

  const iconKey = isRunning ? 'running' : isDone ? 'done' : 'idle';
  const renderedIcon = isRunning ? (
    <SiscomSpinner className="w-3.5 h-3.5" tone={spinnerTone} />
  ) : isDone ? (
    <CheckCircle2 className="w-3.5 h-3.5 text-[#9CE3B9] shrink-0" />
  ) : (
    icon ?? null
  );

  return (
    <motion.button
      type={type}
      disabled={disabled || isRunning}
      onClick={handleClick}
      animate={isDone && !prefersReducedMotion ? PULSE_CONFIRM_KEYFRAMES : { scale: 1 }}
      transition={PULSE_CONFIRM_TRANSITION}
      className={cn(
        'relative overflow-hidden',
        className,
        isDone &&
          '!bg-[#1A3E2D] !text-[#E4F7EC] !border-[#8AC0A3]/75 !shadow-[0_0_0_2px_rgba(138,192,163,0.22)]'
      )}
      {...(rest as Record<string, unknown>)}
    >
      {isRunning && (
        <>
          <span aria-hidden="true" className="siscom-btn-progress-sweep" />
          <span aria-hidden="true" className="siscom-btn-progress-bar">
            <span className="siscom-btn-progress-bar-fill" />
          </span>
        </>
      )}

      {isDone && (
        <>
          <span aria-hidden="true" className="siscom-btn-done-sheen" />
          <motion.span
            aria-hidden="true"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: SISCOM_EASE }}
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] origin-left bg-[#8AC0A3]"
          />
        </>
      )}

      <span className="relative z-10 inline-flex items-center justify-center gap-[inherit]">
        {renderedIcon && <BlurSwapIcon iconKey={iconKey}>{renderedIcon}</BlurSwapIcon>}
        {!iconOnly && (
          <SiscomSlotText
            textKey={iconKey}
            widthCandidates={[label, doneLabel ?? confirmedLabel ?? defaultConfirmedLabel]}
          >
            {isRunning
              ? loadingLabel ?? defaultLoadingLabel
              : isDone
                ? doneLabel ?? confirmedLabel ?? defaultConfirmedLabel
                : label}
          </SiscomSlotText>
        )}
      </span>
    </motion.button>
  );
};

/* ── Rule 5: Left-to-Right Curtain Mask Reveal for Images & Cards ────────── */

export interface MaskRevealProps {
  revealKey?: string | number;
  children: React.ReactNode;
  className?: string;
}

export const MaskReveal: React.FC<MaskRevealProps> = ({
  revealKey,
  children,
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      key={revealKey !== undefined ? String(revealKey) : undefined}
      variants={MASK_REVEAL_VARIANTS}
      initial="initial"
      animate="animate"
      className={cn('will-change-[clip-path]', className)}
    >
      {children}
    </motion.div>
  );
};

/* ── Rule 4: Elastic Rubber-Band Overscroll Container for Long Lists ─────── */

export interface ElasticScrollContainerProps
  extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  innerClassName?: string;
  maxPullPx?: number;
}

export const ElasticScrollContainer: React.FC<ElasticScrollContainerProps> = ({
  children,
  className,
  innerClassName,
  maxPullPx = 24,
  ...rest
}) => {
  const prefersReducedMotion = useReducedMotion();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const pullOriginYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const wheelOffsetRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);
  const clearWillChangeTimerRef = useRef<number | null>(null);

  const applyTransform = useCallback(
    (offsetPx: number, animateBack: boolean) => {
      const inner = innerRef.current;
      if (!inner) return;
      if (clearWillChangeTimerRef.current !== null) {
        window.clearTimeout(clearWillChangeTimerRef.current);
        clearWillChangeTimerRef.current = null;
      }
      const isZero = Math.abs(offsetPx) < 0.25;
      inner.style.transition = animateBack
        ? 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none';
      if (isZero) {
        inner.style.transform = '';
        if (animateBack) {
          clearWillChangeTimerRef.current = window.setTimeout(() => {
            if (innerRef.current && !pullingRef.current && wheelOffsetRef.current === 0) {
              innerRef.current.style.willChange = '';
            }
            clearWillChangeTimerRef.current = null;
          }, 270);
        } else {
          inner.style.willChange = '';
        }
      } else {
        inner.style.willChange = 'transform';
        inner.style.transform = `translate3d(0, ${offsetPx.toFixed(1)}px, 0)`;
      }
    },
    []
  );

  const dampPull = useCallback(
    (rawDelta: number) => {
      const sign = rawDelta < 0 ? -1 : 1;
      const abs = Math.abs(rawDelta);
      // Logarithmic rubber-band resistance: subtle, natural, never bouncy
      const damped = maxPullPx * (1 - Math.exp(-abs / (maxPullPx * 3.4)));
      return sign * damped;
    },
    [maxPullPx]
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || prefersReducedMotion) return;

    const isVerticallyScrollable = () => {
      if (el.scrollHeight <= el.clientHeight + 2) return false;
      const overflowY = window.getComputedStyle(el).overflowY;
      return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      pullOriginYRef.current = e.touches[0].clientY;
      pullingRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (pullOriginYRef.current === null || e.touches.length !== 1) return;
      if (!isVerticallyScrollable()) {
        if (pullingRef.current) {
          pullingRef.current = false;
          applyTransform(0, true);
        }
        return;
      }

      const currentY = e.touches[0].clientY;
      const dy = currentY - pullOriginYRef.current;
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;

      if (atTop && dy > 0) {
        if (!pullingRef.current) {
          pullOriginYRef.current = currentY;
          pullingRef.current = true;
          return;
        }
        applyTransform(dampPull(dy * 0.6), false);
      } else if (atBottom && dy < 0) {
        if (!pullingRef.current) {
          pullOriginYRef.current = currentY;
          pullingRef.current = true;
          return;
        }
        applyTransform(dampPull(dy * 0.6), false);
      } else {
        pullOriginYRef.current = currentY;
        if (pullingRef.current) {
          pullingRef.current = false;
          applyTransform(0, true);
        }
      }
    };

    const handleTouchEnd = () => {
      pullOriginYRef.current = null;
      if (pullingRef.current) {
        pullingRef.current = false;
        applyTransform(0, true);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 2) return;
      if (!isVerticallyScrollable()) {
        if (wheelOffsetRef.current !== 0) {
          wheelOffsetRef.current = 0;
          applyTransform(0, true);
        }
        return;
      }

      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      const overscrollingTop = atTop && e.deltaY < 0;
      const overscrollingBottom = atBottom && e.deltaY > 0;

      if (!overscrollingTop && !overscrollingBottom) {
        if (wheelOffsetRef.current !== 0) {
          wheelOffsetRef.current = 0;
          applyTransform(0, true);
        }
        return;
      }

      wheelOffsetRef.current = Math.max(
        -maxPullPx * 2.5,
        Math.min(maxPullPx * 2.5, wheelOffsetRef.current - e.deltaY * 0.16)
      );
      applyTransform(dampPull(wheelOffsetRef.current), false);

      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelOffsetRef.current = 0;
        applyTransform(0, true);
        wheelResetTimerRef.current = null;
      }, 110);
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    el.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchEnd);
      el.removeEventListener('wheel', handleWheel);
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      if (clearWillChangeTimerRef.current !== null) {
        window.clearTimeout(clearWillChangeTimerRef.current);
      }
    };
  }, [prefersReducedMotion, applyTransform, dampPull, maxPullPx]);

  return (
    <div ref={scrollRef} className={cn(className)} {...rest}>
      <div ref={innerRef} className={cn(innerClassName)}>
        {children}
      </div>
    </div>
  );
};

/* ── Carregar e Revelar: Shimmer Skeleton + Smooth Content Reveal ────────── */

export interface SiscomListSkeletonProps {
  rows?: number;
  variant?: 'row' | 'card' | 'compact' | 'table' | 'grid';
  className?: string;
}

export const SiscomListSkeleton: React.FC<SiscomListSkeletonProps> = ({
  rows = 5,
  variant = 'row',
  className,
}) => {
  if (variant === 'grid') {
    return (
      <div
        role="status"
        aria-label="Carregando lista"
        className={cn(
          'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3',
          className
        )}
      >
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3 space-y-2.5"
          >
            <div className="siscom-shimmer aspect-[3/4] w-full rounded-lg" />
            <div className="siscom-shimmer h-3 rounded w-4/5 mx-auto" />
            <div className="siscom-shimmer h-2.5 rounded w-3/5 mx-auto opacity-80" />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div
        role="status"
        aria-label="Carregando tabela"
        className={cn('space-y-2', className)}
      >
        <div className="grid grid-cols-12 gap-3 px-3 py-2 border-b border-white/[0.07]">
          <div className="siscom-shimmer col-span-4 h-3 rounded" />
          <div className="siscom-shimmer col-span-3 h-3 rounded" />
          <div className="siscom-shimmer col-span-3 h-3 rounded" />
          <div className="siscom-shimmer col-span-2 h-3 rounded" />
        </div>
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="grid grid-cols-12 gap-3 items-center rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-3"
          >
            <div className="siscom-shimmer col-span-4 h-3.5 rounded" />
            <div className="siscom-shimmer col-span-3 h-3 rounded opacity-85" />
            <div className="siscom-shimmer col-span-3 h-3 rounded opacity-75" />
            <div className="siscom-shimmer col-span-2 h-3 rounded opacity-70" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Carregando lista"
      className={cn('space-y-2.5', className)}
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className={cn(
            'rounded-xl border border-white/[0.08] bg-white/[0.025]',
            variant === 'card'
              ? 'p-4 space-y-2.5'
              : variant === 'compact'
                ? 'px-3 py-2.5 flex items-center justify-between gap-3'
                : 'px-3.5 py-3 space-y-2'
          )}
        >
          <div className="flex items-center justify-between gap-3 w-full">
            <div
              className={cn(
                'siscom-shimmer h-3.5 rounded',
                i % 3 === 0
                  ? 'w-2/5 max-w-[230px]'
                  : i % 3 === 1
                    ? 'w-1/2 max-w-[260px]'
                    : 'w-1/3 max-w-[190px]'
              )}
            />
            <div className="siscom-shimmer h-3 rounded w-16 shrink-0 opacity-85" />
          </div>
          {variant !== 'compact' && (
            <div
              className={cn(
                'siscom-shimmer h-2.5 rounded opacity-80',
                i % 2 === 0 ? 'w-3/4 max-w-[340px]' : 'w-2/3 max-w-[290px]'
              )}
            />
          )}
        </div>
      ))}
    </div>
  );
};

export interface SiscomLoadRevealProps {
  loading: boolean;
  rows?: number;
  variant?: SiscomListSkeletonProps['variant'];
  skeleton?: React.ReactNode;
  skeletonClassName?: string;
  className?: string;
  children: React.ReactNode;
}

export const SiscomLoadReveal: React.FC<SiscomLoadRevealProps> = ({
  loading,
  rows = 5,
  variant = 'row',
  skeleton,
  skeletonClassName,
  className,
  children,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence mode="wait" initial={false}>
      {loading ? (
        <motion.div
          key="siscom-load-skeleton"
          initial={{ opacity: 0.92 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.12, ease: SISCOM_EASE }}
          className={className}
        >
          {skeleton ?? (
            <SiscomListSkeleton
              rows={rows}
              variant={variant}
              className={skeletonClassName}
            />
          )}
        </motion.div>
      ) : (
        <motion.div
          key="siscom-load-content"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: SISCOM_EASE }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/* ── Semantic Alert Banner (icon + color + spring entrance/exit) ─────────── */

export interface SiscomAlertProps {
  tone?: 'success' | 'error' | 'warning' | 'info';
  children: React.ReactNode;
  className?: string;
  onDismiss?: () => void;
}

export const SiscomAlert: React.FC<SiscomAlertProps> = ({
  tone = 'info',
  children,
  className = '',
  onDismiss,
}) => {
  const styles: Record<NonNullable<SiscomAlertProps['tone']>, string> = {
    success: 'bg-[#173626]/65 backdrop-blur-xl border-[#83B499]/32 text-[#D5F0E0]',
    error: 'bg-[#2C1216]/75 backdrop-blur-xl border-red-400/35 text-red-200',
    warning: 'bg-[#282012]/75 backdrop-blur-xl border-[#C9A961]/40 text-[#F4DDA6]',
    info: 'bg-[#0F1814]/68 backdrop-blur-xl border-white/[0.14] text-[#DBE5DF]',
  };

  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'error' || tone === 'warning'
        ? AlertCircle
        : Info;

  const iconColor =
    tone === 'success'
      ? 'text-[#8AC0A3]'
      : tone === 'error'
        ? 'text-red-300'
        : tone === 'warning'
          ? 'text-[#E7C580]'
          : 'text-[#98A9A0]';

  return (
    <motion.div
      role={tone === 'error' ? 'alert' : 'status'}
      variants={noticeVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      className={cn(
        'rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2.5 shadow-[inset_0_1px_0.5px_rgba(255,252,242,0.26),0_14px_30px_-18px_rgba(0,0,0,0.72)]',
        styles[tone],
        className
      )}
    >
      <Icon className={cn('w-4 h-4 shrink-0 mt-0.5', iconColor)} aria-hidden="true" />
      <div className="flex-1 min-w-0">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Fechar aviso"
          className="p-1.5 -m-1 rounded-md text-current/70 hover:text-current hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </motion.div>
  );
};

/* ── Accessible Spring-Animated Dialog Modal (Rule 2 + Rule 6 + Rule 8) ─── */

export interface SiscomModalProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
  headerIcon?: React.ReactNode;
  labelledBy?: string;
  maxWidthClass?: string;
  dismissible?: boolean;
  zIndexClass?: string;
  panelLayoutId?: string;
  panelClassName?: string;
  children: React.ReactNode;
}

export const SiscomModal: React.FC<SiscomModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  headerIcon,
  labelledBy,
  maxWidthClass = 'max-w-md',
  dismissible = true,
  zIndexClass = 'z-50',
  panelLayoutId,
  panelClassName,
  children,
}) => {
  useEffect(() => {
    if (!open || !dismissible || !onClose) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, dismissible, onClose]);

  const generatedTitleId = useId();
  const titleId = labelledBy || (title ? `siscom-modal-title-${generatedTitleId}` : undefined);

  const modalContent = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="siscom-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          variants={modalBackdropVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          onClick={
            dismissible && onClose
              ? (e) => {
                  if (e.target === e.currentTarget) onClose();
                }
              : undefined
          }
          className={cn(
            'no-print fixed inset-0 flex items-start justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain',
            SISCOM_MODAL_SCRIM_CLASS,
            zIndexClass
          )}
        >
          <motion.div
            layoutId={panelLayoutId}
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'metal-elevated w-full rounded-2xl p-4 sm:p-6 space-y-4 my-auto',
              maxWidthClass,
              panelClassName
            )}
          >
            {title && (
              <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-white/[0.09]">
                <div className="flex items-center gap-2.5 min-w-0">
                  {headerIcon && <div className="shrink-0">{headerIcon}</div>}
                  <div className="min-w-0">
                    <h2
                      id={titleId}
                      className="font-display text-base font-semibold text-[#F6EAD0] tracking-tight truncate"
                    >
                      {title}
                    </h2>
                    {subtitle && (
                      <p className="text-[11px] text-[#98A89F] mt-0.5 truncate">{subtitle}</p>
                    )}
                  </div>
                </div>
                {dismissible && onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fechar"
                    className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] -my-1 -mr-1 inline-flex items-center justify-center rounded-xl text-[#98A9A0] hover:text-[#EDF2EE] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') {
    return modalContent;
  }

  return createPortal(modalContent, document.body);
};

/* ── Aba Deslizante: Leading-Edge-First / Trailing-Edge-Catches-Up Indicator ── */

interface SlidingTabRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface CachedSlidingTabState extends SlidingTabRect {
  index: number;
  trackWidth: number;
  trackHeight: number;
  timestamp: number;
}

const SLIDING_TAB_GEOM_CACHE = new Map<string, CachedSlidingTabState>();
const SLIDING_TAB_CACHE_TTL_MS = 1600;
const SLIDING_TAB_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SLIDING_TAB_LEAD_MS = 175;
const SLIDING_TAB_TRAIL_MS = 290;
const SLIDING_TAB_TRAIL_DELAY_MS = 75;

function buildAxisTransition(
  startProp: 'left' | 'top',
  endProp: 'right' | 'bottom',
  deltaStart: number,
  deltaEnd: number
): string {
  // Moving forward toward end edge (right/bottom): end edge leads, start edge stretches behind
  if (deltaStart > 1 || deltaEnd < -1) {
    return `${endProp} ${SLIDING_TAB_LEAD_MS}ms ${SLIDING_TAB_EASE} 0ms, ${startProp} ${SLIDING_TAB_TRAIL_MS}ms ${SLIDING_TAB_EASE} ${SLIDING_TAB_TRAIL_DELAY_MS}ms`;
  }
  // Moving backward toward start edge (left/top): start edge leads, end edge stretches behind
  if (deltaStart < -1 || deltaEnd > 1) {
    return `${startProp} ${SLIDING_TAB_LEAD_MS}ms ${SLIDING_TAB_EASE} 0ms, ${endProp} ${SLIDING_TAB_TRAIL_MS}ms ${SLIDING_TAB_EASE} ${SLIDING_TAB_TRAIL_DELAY_MS}ms`;
  }
  return `${startProp} 200ms ${SLIDING_TAB_EASE} 0ms, ${endProp} 200ms ${SLIDING_TAB_EASE} 0ms`;
}

export function useSlidingTabIndicator(
  activeIndex: number,
  count: number,
  layoutId?: string
) {
  const prefersReducedMotion = useReducedMotion();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndexRef = useRef<number>(activeIndex);
  const layoutIdRef = useRef<string | undefined>(layoutId);
  const lastTrackSizeRef = useRef<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const rafIdsRef = useRef<[number | null, number | null]>([null, null]);

  activeIndexRef.current = activeIndex;
  layoutIdRef.current = layoutId;

  const [geom, setGeom] = useState<{
    left: number;
    right: number;
    top: number;
    bottom: number;
    ready: boolean;
    transition: string;
  }>(() => {
    if (layoutId && activeIndex >= 0) {
      const cached = SLIDING_TAB_GEOM_CACHE.get(layoutId);
      if (
        cached &&
        Date.now() - cached.timestamp < SLIDING_TAB_CACHE_TTL_MS &&
        cached.index !== activeIndex
      ) {
        return {
          left: cached.left,
          right: cached.right,
          top: cached.top,
          bottom: cached.bottom,
          ready: true,
          transition: 'none',
        };
      }
    }
    return {
      left: 4,
      right: 4,
      top: 4,
      bottom: 4,
      ready: false,
      transition: 'none',
    };
  });

  const currentRectRef = useRef<SlidingTabRect | null>(
    geom.ready
      ? { left: geom.left, right: geom.right, top: geom.top, bottom: geom.bottom }
      : null
  );
  const initializedFromCacheRef = useRef<boolean>(geom.ready);

  const readActiveRect = useCallback((idx: number): (SlidingTabRect & { trackWidth: number; trackHeight: number }) | null => {
    const track = trackRef.current;
    if (!track || idx < 0) return null;
    const btn = tabRefs.current[idx];
    if (!btn) return null;
    const trackWidth = track.clientWidth;
    const trackHeight = track.clientHeight;
    if (trackWidth <= 0 || trackHeight <= 0) return null;

    return {
      left: btn.offsetLeft,
      right: Math.max(0, trackWidth - (btn.offsetLeft + btn.offsetWidth)),
      top: btn.offsetTop,
      bottom: trackHeight - (btn.offsetTop + btn.offsetHeight),
      trackWidth,
      trackHeight,
    };
  }, []);

  const cancelPendingRafs = useCallback(() => {
    if (rafIdsRef.current[0] !== null) {
      cancelAnimationFrame(rafIdsRef.current[0]);
      rafIdsRef.current[0] = null;
    }
    if (rafIdsRef.current[1] !== null) {
      cancelAnimationFrame(rafIdsRef.current[1]);
      rafIdsRef.current[1] = null;
    }
  }, []);

  const commitTarget = useCallback(
    (animate: boolean) => {
      const idx = activeIndexRef.current;
      if (idx < 0) {
        currentRectRef.current = null;
        setGeom((prev) => (prev.ready ? { ...prev, ready: false, transition: 'none' } : prev));
        return;
      }

      const next = readActiveRect(idx);
      if (!next) return;

      lastTrackSizeRef.current = { width: next.trackWidth, height: next.trackHeight };
      const prevRect = currentRectRef.current;
      currentRectRef.current = {
        left: next.left,
        right: next.right,
        top: next.top,
        bottom: next.bottom,
      };

      const lid = layoutIdRef.current;
      if (lid) {
        SLIDING_TAB_GEOM_CACHE.set(lid, {
          left: next.left,
          right: next.right,
          top: next.top,
          bottom: next.bottom,
          index: idx,
          trackWidth: next.trackWidth,
          trackHeight: next.trackHeight,
          timestamp: Date.now(),
        });
      }

      let transition = 'none';
      if (animate && !prefersReducedMotion && prevRect) {
        const dxStart = next.left - prevRect.left;
        const dxEnd = next.right - prevRect.right;
        const dyStart = next.top - prevRect.top;
        const dyEnd = next.bottom - prevRect.bottom;
        const movedX = Math.abs(dxStart) > 1 || Math.abs(dxEnd) > 1;
        const movedY = Math.abs(dyStart) > 1 || Math.abs(dyEnd) > 1;

        if (movedX || movedY) {
          const xTrans = buildAxisTransition('left', 'right', dxStart, dxEnd);
          const yTrans = buildAxisTransition('top', 'bottom', dyStart, dyEnd);
          transition = `${xTrans}, ${yTrans}`;
        }
      }

      setGeom({
        left: next.left,
        right: next.right,
        top: next.top,
        bottom: next.bottom,
        ready: true,
        transition,
      });
    },
    [prefersReducedMotion, readActiveRect]
  );

  useLayoutEffect(() => {
    cancelPendingRafs();

    // Cross-mount handoff: frame 1 paints at the previous view's cached tab position,
    // then frame 2 stretches elastically to the newly active tab.
    if (initializedFromCacheRef.current) {
      initializedFromCacheRef.current = false;
      const track = trackRef.current;
      if (track && track.clientWidth > 0) {
        lastTrackSizeRef.current = {
          width: track.clientWidth,
          height: track.clientHeight,
        };
      }
      if (prefersReducedMotion) {
        commitTarget(false);
      } else {
        rafIdsRef.current[0] = requestAnimationFrame(() => {
          rafIdsRef.current[0] = null;
          rafIdsRef.current[1] = requestAnimationFrame(() => {
            rafIdsRef.current[1] = null;
            commitTarget(true);
          });
        });
      }
      return cancelPendingRafs;
    }

    commitTarget(currentRectRef.current !== null);
    return cancelPendingRafs;
  }, [activeIndex, count, layoutId, prefersReducedMotion, commitTarget, cancelPendingRafs]);

  // Mount ResizeObserver ONCE per track and only snap-reposition if the track
  // dimensions actually changed — never stomping an in-flight tab transition.
  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      const w = track.clientWidth;
      const h = track.clientHeight;
      if (w <= 0 || h <= 0) return;
      const prev = lastTrackSizeRef.current;
      if (Math.abs(w - prev.width) <= 1 && Math.abs(h - prev.height) <= 1) {
        return;
      }
      lastTrackSizeRef.current = { width: w, height: h };
      commitTarget(false);
    });
    ro.observe(track);
    let cancelled = false;
    const fonts = typeof document !== 'undefined' ? (document as Document & { fonts?: FontFaceSet }).fonts : undefined;
    if (fonts && fonts.ready) {
      void fonts.ready.then(() => {
        if (!cancelled) commitTarget(false);
      });
    }
    return () => {
      cancelled = true;
      ro.disconnect();
      // Refresh cache timestamp on unmount so sibling views mounted right after
      // (including after AnimatePresence exit) inherit the exact last position.
      const lid = layoutIdRef.current;
      const rect = currentRectRef.current;
      if (lid && rect && activeIndexRef.current >= 0) {
        SLIDING_TAB_GEOM_CACHE.set(lid, {
          ...rect,
          index: activeIndexRef.current,
          trackWidth: lastTrackSizeRef.current.width,
          trackHeight: lastTrackSizeRef.current.height,
          timestamp: Date.now(),
        });
      }
    };
  }, [commitTarget]);

  const indicatorStyle: React.CSSProperties = geom.ready
    ? {
        left: `${geom.left}px`,
        right: `${geom.right}px`,
        top: `${geom.top}px`,
        bottom: `${geom.bottom}px`,
        transition: prefersReducedMotion ? 'none' : geom.transition,
      }
    : { opacity: 0 };

  return { trackRef, tabRefs, indicatorStyle, ready: geom.ready };
}

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: React.ReactNode;
}

export interface SiscomSegmentedTabsProps<T extends string> {
  layoutId: string;
  options: readonly SegmentedTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
  size?: 'xs' | 'sm' | 'md';
}

export function SiscomSegmentedTabs<T extends string>({
  layoutId,
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
  size = 'md',
}: SiscomSegmentedTabsProps<T>) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const { trackRef, tabRefs, indicatorStyle, ready } = useSlidingTabIndicator(
    activeIndex,
    options.length,
    layoutId
  );

  const minH =
    size === 'xs'
      ? 'min-h-[32px] px-2 text-[11px]'
      : size === 'sm'
        ? 'min-h-[40px] sm:min-h-[36px] px-2 text-[11.5px]'
        : 'min-h-[44px] sm:min-h-[40px] px-3 text-xs sm:text-sm';

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn('siscom-tab-track relative grid gap-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {ready && (
        <span
          aria-hidden="true"
          style={indicatorStyle}
          className="siscom-tab-lens pointer-events-none absolute rounded-[9px]"
        />
      )}
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'relative z-10 rounded-[9px] font-medium transition-colors duration-150 whitespace-nowrap select-none cursor-pointer truncate',
              minH,
              active ? 'text-[#FAF3E3]' : 'text-[#A6B3AC] hover:text-[#EDF2EE]'
            )}
          >
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ── Uniform Section Header for Internal Workspaces ─────────────────────── */

export interface SiscomSectionHeaderProps {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  meta?: React.ReactNode;
  action?: React.ReactNode;
  divider?: boolean;
  className?: string;
}

export const SiscomSectionHeader: React.FC<SiscomSectionHeaderProps> = ({
  title,
  description,
  icon,
  meta,
  action,
  divider = false,
  className = '',
}) => (
  <div
    className={cn(
      'flex items-start justify-between gap-2.5',
      divider && 'pb-3 border-b border-white/[0.08]',
      className
    )}
  >
    <div className="min-w-0 space-y-0.5">
      <div className="flex items-center gap-2 min-w-0">
        {icon && <span className="text-[#DFBC75] shrink-0">{icon}</span>}
        <h3 className="siscom-section-title truncate">{title}</h3>
      </div>
      {description && <p className="siscom-section-desc">{description}</p>}
    </div>
    {(meta || action) && (
      <div className="flex items-center gap-2 shrink-0">
        {meta && (
          <span className="text-[11px] font-mono tabular-nums text-[#8FA197] whitespace-nowrap">
            {meta}
          </span>
        )}
        {action}
      </div>
    )}
  </div>
);

/* ── Uniform Empty State Block ───────────────────────────────────────────── */

export interface SiscomEmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  className?: string;
}

export const SiscomEmptyState: React.FC<SiscomEmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}) => (
  <div
    className={cn(
      'rounded-xl border border-dashed border-white/[0.13] bg-black/20 text-center flex flex-col items-center justify-center',
      compact ? 'px-3.5 py-5 gap-1.5' : 'px-5 py-8 gap-2.5',
      className
    )}
  >
    {icon && (
      <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-white/[0.09] flex items-center justify-center text-[#8FA197]">
        {icon}
      </div>
    )}
    <p className="text-xs font-medium text-[#DDE7E1]">{title}</p>
    {description && (
      <p className="text-[11.5px] text-[#8E9F96] max-w-xs leading-relaxed">{description}</p>
    )}
    {action && <div className="pt-1">{action}</div>}
  </div>
);

/* ── Menu Que Nasce do Botão: Click-Origin Portal Action Menu ────────────── */

export interface SiscomActionMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onSelect?: () => void;
  href?: string;
  target?: string;
  tone?: 'default' | 'accent' | 'danger';
  disabled?: boolean;
  dividerBefore?: boolean;
  /** Require progressive press-and-hold before executing destructive menu actions */
  holdToConfirm?: boolean;
  holdDurationMs?: number;
}

export interface SiscomActionMenuProps {
  items: readonly SiscomActionMenuItem[];
  ariaLabel?: string;
  triggerLabel?: string;
  triggerIcon?: React.ReactNode;
  triggerClassName?: string;
  align?: 'left' | 'right';
}

const SiscomHoldMenuRow: React.FC<{
  item: SiscomActionMenuItem;
  toneClass: string;
  onExecuted: () => void;
}> = ({ item, toneClass, onExecuted }) => {
  const prefersReducedMotion = useReducedMotion();
  const [holding, setHolding] = useState(false);
  const [tapHint, setTapHint] = useState(false);
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const completedRef = useRef(false);
  const durationMs = item.holdDurationMs ?? 820;

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopRaf();
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    };
  }, [stopRaf]);

  const resetFill = useCallback(
    (showBriefHint = false) => {
      stopRaf();
      setHolding(false);
      startPosRef.current = null;
      const fill = fillRef.current;
      if (fill) {
        fill.style.transition = prefersReducedMotion
          ? 'none'
          : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
        fill.style.transform = 'scaleX(0)';
      }
      if (showBriefHint) {
        setTapHint(true);
        if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
        hintTimerRef.current = window.setTimeout(() => {
          setTapHint(false);
          hintTimerRef.current = null;
        }, 1100);
      }
    },
    [prefersReducedMotion, stopRaf]
  );

  const startHold = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (item.disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    completedRef.current = false;
    setTapHint(false);
    setHolding(true);
    startTimeRef.current = performance.now();
    startPosRef.current = { x: e.clientX, y: e.clientY };

    const fill = fillRef.current;
    if (fill) {
      fill.style.transition = 'none';
      fill.style.transform = 'scaleX(0)';
    }

    const step = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const progress = Math.min(1, elapsed / durationMs);
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }
      if (progress >= 1) {
        completedRef.current = true;
        stopRaf();
        setHolding(false);
        onExecuted();
        item.onSelect?.();
        return;
      }
      rafRef.current = window.requestAnimationFrame(step);
    };
    rafRef.current = window.requestAnimationFrame(step);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!holding || !startPosRef.current) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;
    if (Math.hypot(dx, dy) > 18) {
      resetFill(false);
    }
  };

  const handlePointerEnd = () => {
    if (completedRef.current) return;
    const elapsed = performance.now() - startTimeRef.current;
    resetFill(holding && elapsed < 260);
  };

  return (
    <button
      type="button"
      role="menuitem"
      disabled={item.disabled}
      title="Segure para confirmar"
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={startHold}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        'siscom-hold-confirm w-full min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        toneClass
      )}
    >
      <span
        ref={fillRef}
        aria-hidden="true"
        style={{ transform: 'scaleX(0)', transformOrigin: 'left center' }}
        className="pointer-events-none absolute inset-0 rounded-lg bg-gradient-to-r from-red-600/40 via-red-500/55 to-red-400/65"
      />
      <span className="relative z-10 flex items-center gap-2.5 min-w-0">
        {item.icon && <span className="shrink-0 opacity-90">{item.icon}</span>}
        <span className="truncate">
          {holding ? 'Segurando...' : tapHint ? 'Segure para confirmar' : item.label}
        </span>
      </span>
      {!holding && !tapHint && (
        <span className="relative z-10 text-[9.5px] opacity-65 shrink-0 font-normal">
          segurar
        </span>
      )}
    </button>
  );
};

export const SiscomActionMenu: React.FC<SiscomActionMenuProps> = ({
  items,
  ariaLabel = 'Mais opções',
  triggerLabel,
  triggerIcon,
  triggerClassName = '',
  align = 'right',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    placement: 'bottom' | 'top';
    originX: number;
    originY: string;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const clickPointRef = useRef<{ x: number; y: number } | null>(null);

  const visibleItems = items.filter(Boolean);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 232;
    const estimatedHeight = Math.min(340, visibleItems.length * 44 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: 'bottom' | 'top' =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight ? 'top' : 'bottom';

    const rawLeft = align === 'right' ? rect.right - menuWidth : rect.left;
    const clampedLeft = Math.max(10, Math.min(window.innerWidth - menuWidth - 10, rawLeft));
    const top = placement === 'bottom' ? rect.bottom + 6 : undefined;
    const bottom = placement === 'top' ? Math.max(10, window.innerHeight - rect.top + 6) : undefined;

    const pt = clickPointRef.current;
    const anchorX =
      pt && (pt.x !== 0 || pt.y !== 0) ? pt.x : rect.left + rect.width / 2;
    const originX = Math.max(10, Math.min(menuWidth - 10, anchorX - clampedLeft));
    const originY = placement === 'top' ? '100%' : '0%';

    setCoords({ top, bottom, left: clampedLeft, placement, originX, originY });
  }, [align, visibleItems.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        (triggerRef.current && triggerRef.current.contains(target)) ||
        (menuRef.current && menuRef.current.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const handleScrollOrResize = () => setOpen(false);

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  if (visibleItems.length === 0) return null;

  const menuPortal =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {open && coords && (
              <motion.div
                key="siscom-action-menu"
                ref={menuRef}
                role="menu"
                aria-label={ariaLabel}
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.72 }
                }
                animate={
                  prefersReducedMotion
                    ? { opacity: 1 }
                    : { opacity: 1, scale: 1 }
                }
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, scale: 0.82 }
                }
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.2,
                  ease: SISCOM_EASE,
                }}
                style={{
                  position: 'fixed',
                  ...(coords.top !== undefined ? { top: coords.top } : {}),
                  ...(coords.bottom !== undefined ? { bottom: coords.bottom } : {}),
                  left: coords.left,
                  width: 232,
                  transformOrigin: `${coords.originX.toFixed(1)}px ${coords.originY}`,
                }}
                className="no-print z-[95] rounded-xl metal-elevated border border-white/[0.16] p-1.5 shadow-2xl space-y-0.5 will-change-transform"
              >
                {visibleItems.map((item) => {
                  const toneClass =
                    item.tone === 'danger'
                      ? 'text-red-300 hover:bg-red-950/60 hover:text-red-100'
                      : item.tone === 'accent'
                        ? 'text-[#E7C580] hover:bg-[#C9A961]/15 hover:text-[#FAF0D7]'
                        : 'text-[#E1EAE4] hover:bg-white/[0.08] hover:text-white';

                  return (
                    <React.Fragment key={item.id}>
                      {item.dividerBefore && (
                        <div className="my-1 border-t border-white/[0.08]" role="separator" />
                      )}
                      {item.href ? (
                        <a
                          role="menuitem"
                          href={item.href}
                          target={item.target || '_blank'}
                          rel="noreferrer"
                          onClick={() => setOpen(false)}
                          className={cn(
                            'w-full min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2.5 transition-colors',
                            toneClass
                          )}
                        >
                          {item.icon && <span className="shrink-0 opacity-90">{item.icon}</span>}
                          <span className="truncate">{item.label}</span>
                        </a>
                      ) : item.holdToConfirm ? (
                        <SiscomHoldMenuRow
                          item={item}
                          toneClass={toneClass}
                          onExecuted={() => setOpen(false)}
                        />
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={item.disabled}
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpen(false);
                            item.onSelect?.();
                          }}
                          className={cn(
                            'w-full min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2.5 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
                            toneClass
                          )}
                        >
                          {item.icon && <span className="shrink-0 opacity-90">{item.icon}</span>}
                          <span className="truncate">{item.label}</span>
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        title={ariaLabel}
        onClick={(e) => {
          e.stopPropagation();
          clickPointRef.current = { x: e.clientX, y: e.clientY };
          setOpen((v) => !v);
        }}
        className={cn(
          triggerLabel
            ? 'siscom-btn siscom-btn-secondary siscom-btn-sm'
            : 'siscom-btn siscom-btn-ghost siscom-btn-icon',
          open && '!bg-white/[0.1] !border-white/[0.18] !text-white',
          triggerClassName
        )}
      >
        <BlurSwapIcon iconKey={open ? 'open' : 'closed'}>
          {open ? (
            <X className="w-4 h-4 shrink-0" />
          ) : (
            triggerIcon ?? <MoreVertical className="w-4 h-4 shrink-0" />
          )}
        </BlurSwapIcon>
        {triggerLabel && <span>{triggerLabel}</span>}
      </button>
      {menuPortal}
    </>
  );
};

/* ── 1-Tap Copy Button with BlurSwapIcon & Pulse Confirmation ────────────── */

async function copyPlainText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export interface SiscomCopyButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  text: string | (() => string);
  label?: string;
  copiedLabel?: string;
  iconOnly?: boolean;
  onCopied?: () => void;
}

export const SiscomCopyButton: React.FC<SiscomCopyButtonProps> = ({
  text,
  label = 'Copiar',
  copiedLabel = 'Copiado',
  iconOnly = false,
  onCopied,
  className,
  title,
  onClick,
  ...rest
}) => {
  const { pulsed: copied, triggerPulse } = useSavePulse(1600);
  const prefersReducedMotion = useReducedMotion();

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    onClick?.(e);
    const content = typeof text === 'function' ? text() : text;
    if (!content.trim()) return;
    const ok = await copyPlainText(content);
    if (ok) {
      triggerPulse();
      onCopied?.();
    }
  };

  return (
    <motion.button
      type="button"
      onClick={(e) => void handleClick(e)}
      animate={copied && !prefersReducedMotion ? PULSE_CONFIRM_KEYFRAMES : { scale: 1 }}
      transition={PULSE_CONFIRM_TRANSITION}
      title={copied ? copiedLabel : title || label}
      aria-label={copied ? copiedLabel : rest['aria-label'] || label}
      className={cn(
        'relative overflow-hidden',
        iconOnly
          ? 'siscom-btn siscom-btn-ghost siscom-btn-icon'
          : 'siscom-btn siscom-btn-secondary siscom-btn-sm',
        copied && '!text-[#9CD0B4] !border-[#8AC0A3]/55 !bg-[#1A3E2D]/70',
        className
      )}
      {...(rest as Record<string, unknown>)}
    >
      {copied && <span aria-hidden="true" className="siscom-btn-done-sheen" />}
      <span className="relative z-10 inline-flex items-center justify-center gap-[inherit]">
        <BlurSwapIcon iconKey={copied ? 'copied' : 'idle'}>
          {copied ? (
            <Check className="w-3.5 h-3.5 text-[#9CD0B4] shrink-0" />
          ) : (
            <Copy className="w-3.5 h-3.5 shrink-0" />
          )}
        </BlurSwapIcon>
        {!iconOnly && (
          <SiscomSlotText
            textKey={copied ? 'copied' : 'idle'}
            widthCandidates={[label, copiedLabel]}
          >
            {copied ? copiedLabel : label}
          </SiscomSlotText>
        )}
      </span>
    </motion.button>
  );
};

/* ── Horizontal Scrollable Strip with Automatic Edge Fade Indicators ─────── */

export interface HorizontalFadeStripProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  fadeFromClass?: string;
  ariaLabel?: string;
}

export const HorizontalFadeStrip: React.FC<HorizontalFadeStripProps> = ({
  children,
  className,
  innerClassName,
  fadeFromClass = 'from-[#0B120F]',
  ariaLabel,
}) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateFades = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateFades();
    el.addEventListener('scroll', updateFades, { passive: true });
    const ro = new ResizeObserver(updateFades);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', updateFades);
      ro.disconnect();
    };
  }, [updateFades]);

  return (
    <div className={cn('relative min-w-0', className)}>
      <div
        ref={scrollerRef}
        aria-label={ariaLabel}
        className={cn(
          'flex items-center overflow-x-auto siscom-no-scrollbar scroll-smooth',
          innerClassName
        )}
      >
        {children}
      </div>
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r to-transparent transition-opacity duration-150',
          fadeFromClass,
          canLeft ? 'opacity-100' : 'opacity-0'
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l to-transparent transition-opacity duration-150',
          fadeFromClass,
          canRight ? 'opacity-100' : 'opacity-0'
        )}
      />
    </div>
  );
};

/* ── Double-Tap / Quick-Toggle Zoom Wrapper for A4 & Card Previews ───────── */

export interface ZoomablePreviewFrameProps {
  children: React.ReactNode;
  zoomScale?: number;
  className?: string;
  showControls?: boolean;
  /** Disable double-tap zoom inside inline-editable text surfaces */
  disableDoubleTapOnEditable?: boolean;
}

export const ZoomablePreviewFrame: React.FC<ZoomablePreviewFrameProps> = ({
  children,
  zoomScale = 1.65,
  className,
  showControls = true,
  disableDoubleTapOnEditable = true,
}) => {
  const [zoomed, setZoomed] = useState(false);
  const [origin, setOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 25 });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const lastTapRef = useRef<number>(0);

  const isInteractiveTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof HTMLElement)) return false;
    if (
      target.closest(
        'button, a, input, textarea, select, [data-no-preview-zoom="true"]'
      )
    ) {
      return true;
    }
    if (
      disableDoubleTapOnEditable &&
      (target.isContentEditable || Boolean(target.closest('[contenteditable="true"]')))
    ) {
      return true;
    }
    return false;
  };

  const toggleZoomAtPoint = (clientX: number, clientY: number) => {
    if (zoomed) {
      setZoomed(false);
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (rect && rect.width > 0 && rect.height > 0) {
      const px = Math.max(10, Math.min(90, ((clientX - rect.left) / rect.width) * 100));
      const py = Math.max(8, Math.min(92, ((clientY - rect.top) / rect.height) * 100));
      setOrigin({ x: px, y: py });
    } else {
      setOrigin({ x: 50, y: 25 });
    }
    setZoomed(true);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isInteractiveTarget(e.target)) return;
    toggleZoomAtPoint(e.clientX, e.clientY);
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.changedTouches.length !== 1) return;
    if (isInteractiveTarget(e.target)) return;
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      const touch = e.changedTouches[0];
      lastTapRef.current = 0;
      toggleZoomAtPoint(touch.clientX, touch.clientY);
    } else {
      lastTapRef.current = now;
    }
  };

  return (
    <div
      ref={containerRef}
      onDoubleClick={handleDoubleClick}
      onTouchEnd={handleTouchEnd}
      className={cn(
        'relative w-full',
        zoomed ? 'overflow-auto cursor-zoom-out' : 'overflow-visible'
      )}
    >
      {showControls && (
        <div
          data-no-preview-zoom="true"
          className="no-print sticky top-2 z-20 w-full flex justify-end pointer-events-none px-1 -mb-10 sm:-mb-9"
        >
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            title={zoomed ? 'Voltar ao tamanho normal (1×)' : `Ampliar prévia (${zoomScale}×) — ou toque 2×`}
            aria-label={zoomed ? 'Reduzir zoom da prévia' : 'Ampliar prévia'}
            className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] px-2.5 rounded-lg bg-[#0B120F]/88 backdrop-blur-md border border-[#D8B46E]/35 text-[11px] font-medium text-[#F4E6C4] hover:border-[#E7C580]/65 shadow-lg cursor-pointer transition-colors"
          >
            <BlurSwapIcon iconKey={zoomed ? 'zoom-out' : 'zoom-in'}>
              {zoomed ? (
                <ZoomOut className="w-3.5 h-3.5 text-[#DFBC75]" />
              ) : (
                <ZoomIn className="w-3.5 h-3.5 text-[#DFBC75]" />
              )}
            </BlurSwapIcon>
            <span className="font-mono tabular-nums">{zoomed ? '1×' : `${zoomScale}×`}</span>
          </button>
        </div>
      )}

      <div
        className={cn(
          'print-zoom-reset transition-transform duration-200 ease-out will-change-transform',
          className
        )}
        style={
          zoomed
            ? {
                transform: `scale(${zoomScale})`,
                transformOrigin: `${origin.x}% ${origin.y}%`,
              }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
};

/* ── Uniform Tactile Range Slider with Fill Track, Double-Tap Reset & Live Translucent Scrubbing ── */

export interface SiscomRangeSliderProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'onChange'> {
  min: number;
  max: number;
  step?: number;
  value: number;
  defaultResetValue?: number;
  /** Optional label displayed in the top floating readout pill while scrubbing on mobile/tablet */
  scrubLabel?: string;
  /** Optional formatted value displayed in the floating readout pill while scrubbing */
  scrubValueLabel?: string;
  /** Disable the mobile/tablet translucent preview peek-through for a specific slider */
  disableScrubPreview?: boolean;
  onChange: (next: number) => void;
  onReset?: () => void;
}

export const SiscomRangeSlider: React.FC<SiscomRangeSliderProps> = ({
  min,
  max,
  step = 1,
  value,
  defaultResetValue,
  scrubLabel,
  scrubValueLabel,
  disableScrubPreview = false,
  onChange,
  onReset,
  className,
  style,
  title,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onDoubleClick,
  ...rest
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastTapRef = useRef(0);
  const pointerDownRef = useRef(false);
  const startXRef = useRef(0);
  const dragMovedRef = useRef(false);
  const scrubbingActiveRef = useRef(false);
  const touchedNodesRef = useRef<Array<{ el: HTMLElement; attr: string }>>([]);
  const resetTimerRef = useRef<number | null>(null);
  const scrubExitTimerRef = useRef<number | null>(null);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [justReset, setJustReset] = useState(false);

  const clamped = Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  const canReset = Boolean(onReset || defaultResetValue !== undefined);

  const cleanupScrubDom = useCallback(() => {
    if (scrubExitTimerRef.current !== null) {
      window.clearTimeout(scrubExitTimerRef.current);
      scrubExitTimerRef.current = null;
    }
    if (typeof document !== 'undefined') {
      document.documentElement.removeAttribute('data-siscom-scrubbing');
      document.documentElement.removeAttribute('data-siscom-scrub-exiting');
    }
    for (const { el, attr } of touchedNodesRef.current) {
      el.removeAttribute(attr);
    }
    touchedNodesRef.current = [];
  }, []);

  const stopScrubbing = useCallback(
    (immediate = false) => {
      if (!scrubbingActiveRef.current) return;
      scrubbingActiveRef.current = false;
      setIsScrubbing(false);

      if (immediate || typeof document === 'undefined' || typeof window === 'undefined') {
        cleanupScrubDom();
        return;
      }

      const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) {
        cleanupScrubDom();
        return;
      }

      document.documentElement.setAttribute('data-siscom-scrub-exiting', 'true');
      if (scrubExitTimerRef.current !== null) {
        window.clearTimeout(scrubExitTimerRef.current);
      }
      scrubExitTimerRef.current = window.setTimeout(() => {
        cleanupScrubDom();
      }, 320);
    },
    [cleanupScrubDom]
  );

  const startScrubbing = useCallback(() => {
    if (disableScrubPreview || typeof window === 'undefined') return;

    // If re-grabbed during soft fade-out, cancel exit and resume seamlessly
    if (scrubExitTimerRef.current !== null) {
      window.clearTimeout(scrubExitTimerRef.current);
      scrubExitTimerRef.current = null;
      document.documentElement.removeAttribute('data-siscom-scrub-exiting');
      scrubbingActiveRef.current = true;
      setIsScrubbing(true);
      return;
    }

    if (scrubbingActiveRef.current) return;
    const input = inputRef.current;
    if (!input) return;

    const panel = input.closest<HTMLElement>('[data-siscom-scrub-panel="true"]');
    if (!panel) return;

    const mode = panel.getAttribute('data-siscom-scrub-mode');
    // Activate peek-through on Tablet Portrait floating drawers ('overlay') or Phone/narrow stacked panels (< 1024px)
    const shouldPeek = mode === 'overlay' || (mode === 'stacked' && window.innerWidth < 1024);
    if (!shouldPeek) return;

    scrubbingActiveRef.current = true;
    setIsScrubbing(true);

    const mark = (el: HTMLElement, attr: string) => {
      el.setAttribute(attr, 'true');
      touchedNodesRef.current.push({ el, attr });
    };

    // Identify the compact control block around the slider so label + value stay readable with the slider
    const candidateHost = input.closest<HTMLElement>('label, .siscom-liquid-subcard');
    const host =
      candidateHost && candidateHost !== panel && panel.contains(candidateHost)
        ? candidateHost
        : input.parentElement && input.parentElement !== panel && panel.contains(input.parentElement)
          ? input.parentElement
          : input;

    mark(host, 'data-siscom-scrub-host');

    // Walk up to panel: keep ancestor chain transparent & dim only direct non-path siblings
    let cur: HTMLElement | null = host;
    while (cur && cur !== panel) {
      const parent: HTMLElement | null = cur.parentElement;
      if (!parent) break;
      if (parent !== panel) {
        mark(parent, 'data-siscom-scrub-branch');
      }
      for (const child of Array.from(parent.children)) {
        if (child !== cur && child instanceof HTMLElement) {
          mark(child, 'data-siscom-scrub-dim');
        }
      }
      cur = parent;
    }

    mark(panel, 'data-siscom-scrub-active-panel');
    document.documentElement.removeAttribute('data-siscom-scrub-exiting');
    document.documentElement.setAttribute('data-siscom-scrubbing', 'true');
  }, [disableScrubPreview]);

  useEffect(() => {
    const finishGesture = () => {
      pointerDownRef.current = false;
      stopScrubbing(false);
    };
    window.addEventListener('pointerup', finishGesture, true);
    window.addEventListener('pointercancel', finishGesture, true);
    window.addEventListener('touchend', finishGesture, true);
    window.addEventListener('blur', finishGesture);
    return () => {
      window.removeEventListener('pointerup', finishGesture, true);
      window.removeEventListener('pointercancel', finishGesture, true);
      window.removeEventListener('touchend', finishGesture, true);
      window.removeEventListener('blur', finishGesture);
      cleanupScrubDom();
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, [stopScrubbing, cleanupScrubDom]);

  const triggerReset = () => {
    if (!canReset) return;
    stopScrubbing();
    if (onReset) {
      onReset();
    } else if (defaultResetValue !== undefined) {
      onChange(defaultResetValue);
    }
    setJustReset(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setJustReset(false);
      resetTimerRef.current = null;
    }, 1150);
  };

  const displayLabel = scrubLabel || rest['aria-label'] || 'Ajuste';
  const displayValue =
    scrubValueLabel ??
    (Number.isInteger(step) ? String(Math.round(value)) : Number(value).toFixed(step < 0.1 ? 2 : 1));

  return (
    <>
      <input
        ref={inputRef}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        data-siscom-just-reset={justReset ? 'true' : undefined}
        onChange={(e) => {
          if (pointerDownRef.current) {
            dragMovedRef.current = true;
            startScrubbing();
          }
          onChange(Number(e.target.value));
        }}
        onPointerDown={(e) => {
          pointerDownRef.current = true;
          startXRef.current = e.clientX;
          dragMovedRef.current = false;
          onPointerDown?.(e);
        }}
        onPointerMove={(e) => {
          if (pointerDownRef.current && Math.abs(e.clientX - startXRef.current) > 5) {
            dragMovedRef.current = true;
            startScrubbing();
          }
          onPointerMove?.(e);
        }}
        onPointerUp={(e) => {
          const wasDrag = dragMovedRef.current;
          pointerDownRef.current = false;
          stopScrubbing();
          if (canReset && !wasDrag && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
            const now = Date.now();
            if (now - lastTapRef.current < 320) {
              lastTapRef.current = 0;
              triggerReset();
            } else {
              lastTapRef.current = now;
            }
          }
          onPointerUp?.(e);
        }}
        onPointerCancel={(e) => {
          pointerDownRef.current = false;
          stopScrubbing();
          onPointerCancel?.(e);
        }}
        onDoubleClick={(e) => {
          if (canReset) {
            triggerReset();
          }
          onDoubleClick?.(e);
        }}
        title={
          title ||
          (canReset ? 'Arraste para ajustar · 2 toques/cliques para restaurar o padrão' : undefined)
        }
        className={cn('w-full', className)}
        style={
          {
            ...style,
            '--range-fill': `${pct.toFixed(1)}%`,
          } as React.CSSProperties
        }
        {...rest}
      />

      {typeof document !== 'undefined' &&
        (isScrubbing || justReset) &&
        createPortal(
          <div
            aria-live="polite"
            className="no-print pointer-events-none fixed inset-x-0 top-[64px] sm:top-[66px] z-[95] flex justify-center px-3"
          >
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0A110E]/88 backdrop-blur-md border border-[#D8B46E]/45 px-3.5 py-1.5 text-xs shadow-[0_12px_30px_-8px_rgba(0,0,0,0.85)]">
              {justReset ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#8AC0A3] shrink-0" />
                  <span className="font-medium text-[#EDF2EE]">Padrão restaurado</span>
                </>
              ) : (
                <>
                  <span className="text-[#B8C7BE] truncate max-w-[180px]">{displayLabel}</span>
                  <span className="w-1 h-1 rounded-full bg-[#C9A660]/70 shrink-0" aria-hidden="true" />
                  <span className="font-mono font-semibold text-[#F4DDA6] tabular-nums shrink-0">
                    {displayValue}
                  </span>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

/* ── Interruptor Elástico: Elastic-Thumb Toggle Switch ───────────────────── */

export interface SiscomElasticSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  tone?: 'emerald' | 'gold';
  ariaLabel?: string;
  title?: string;
  className?: string;
}

export const SiscomElasticSwitch: React.FC<SiscomElasticSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  size = 'sm',
  tone = 'emerald',
  ariaLabel,
  title,
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const thumbInnerRef = useRef<HTMLSpanElement | null>(null);
  const prevCheckedRef = useRef<boolean>(checked);

  useEffect(() => {
    if (prevCheckedRef.current === checked) return;
    prevCheckedRef.current = checked;
    if (prefersReducedMotion) return;
    const el = thumbInnerRef.current;
    if (!el || typeof el.animate !== 'function') return;

    try {
      el.getAnimations().forEach((a) => a.cancel());
      el.animate(
        [
          { transform: 'scaleX(1) scaleY(1)' },
          { transform: 'scaleX(1.42) scaleY(0.86)', offset: 0.36 },
          { transform: 'scaleX(0.93) scaleY(1.04)', offset: 0.76 },
          { transform: 'scaleX(1) scaleY(1)' },
        ],
        {
          duration: 260,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        }
      );
    } catch {
      // Fallback: smooth slide without WAAPI stretch
    }
  }, [checked, prefersReducedMotion]);

  const trackDims = size === 'md' ? 'w-11 h-6' : 'w-9 h-5';
  const thumbDims = size === 'md' ? 'w-[18px] h-[18px]' : 'w-3.5 h-3.5';
  const travelX = size === 'md' ? 20 : 16;

  const activeTrackClass =
    tone === 'gold'
      ? 'bg-[#C9A961]/38 border-[#E5C17B]/60'
      : 'bg-[#2D6A4A]/65 border-[#83B499]/55';

  const thumbColorClass = checked
    ? tone === 'gold'
      ? 'bg-[#FAF0D7] shadow-[0_1px_4px_rgba(0,0,0,0.5)]'
      : 'bg-[#EDF7F1] shadow-[0_1px_4px_rgba(0,0,0,0.5)]'
    : 'bg-[#A8B7AE] shadow-[0_1px_3px_rgba(0,0,0,0.45)]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (!disabled) onChange(!checked);
      }}
      className={cn(
        'relative inline-flex items-center shrink-0 rounded-full border p-[2px] transition-colors duration-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
        'before:content-[""] before:absolute before:-inset-2 before:rounded-full',
        trackDims,
        checked
          ? activeTrackClass
          : 'bg-black/45 border-white/[0.16] hover:border-white/[0.26]',
        className
      )}
    >
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={{ x: checked ? travelX : 0 }}
        transition={
          prefersReducedMotion
            ? { duration: 0 }
            : { type: 'spring', stiffness: 460, damping: 32, mass: 0.72 }
        }
        className="pointer-events-none block will-change-transform"
      >
        <span
          ref={thumbInnerRef}
          className={cn('block rounded-full will-change-transform', thumbDims, thumbColorClass)}
        />
      </motion.span>
    </button>
  );
};

/* ── Segurar pra Confirmar: Progressive Press-and-Hold Destructive Button ── */

export interface SiscomHoldConfirmButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'children'> {
  onConfirm: () => void | Promise<unknown>;
  holdDurationMs?: number;
  label?: React.ReactNode;
  holdingLabel?: React.ReactNode;
  confirmedLabel?: React.ReactNode;
  icon?: React.ReactNode;
  loading?: boolean;
  iconOnly?: boolean;
  fillTone?: 'danger' | 'gold';
}

export const SiscomHoldConfirmButton: React.FC<SiscomHoldConfirmButtonProps> = ({
  onConfirm,
  holdDurationMs = 850,
  label,
  holdingLabel = 'Segurando...',
  confirmedLabel = 'Confirmado',
  icon,
  loading = false,
  iconOnly = false,
  fillTone = 'danger',
  className = 'siscom-btn siscom-btn-danger siscom-btn-sm',
  disabled,
  title,
  type = 'button',
  ...rest
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [holding, setHolding] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [briefTapHint, setBriefTapHint] = useState(false);
  const fillRef = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const completedRef = useRef(false);
  const hintTimerRef = useRef<number | null>(null);
  const confirmTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopRaf();
      if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
      if (confirmTimerRef.current !== null) window.clearTimeout(confirmTimerRef.current);
    };
  }, [stopRaf]);

  const cancelHold = useCallback(
    (showHint: boolean) => {
      stopRaf();
      setHolding(false);
      startPosRef.current = null;
      const fill = fillRef.current;
      if (fill) {
        fill.style.transition = prefersReducedMotion
          ? 'none'
          : 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)';
        fill.style.transform = 'scaleX(0)';
      }
      if (showHint) {
        setBriefTapHint(true);
        if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
        hintTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) setBriefTapHint(false);
          hintTimerRef.current = null;
        }, 1200);
      }
    },
    [prefersReducedMotion, stopRaf]
  );

  const beginHold = useCallback(
    (clientX?: number, clientY?: number) => {
      if (disabled || loading || confirmed) return;
      completedRef.current = false;
      setBriefTapHint(false);
      setHolding(true);
      startTimeRef.current = performance.now();
      startPosRef.current =
        clientX !== undefined && clientY !== undefined ? { x: clientX, y: clientY } : null;

      const fill = fillRef.current;
      if (fill) {
        fill.style.transition = 'none';
        fill.style.transform = 'scaleX(0)';
      }

      const tick = (now: number) => {
        const elapsed = now - startTimeRef.current;
        const progress = Math.min(1, elapsed / holdDurationMs);
        if (fillRef.current) {
          fillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
        }
        if (progress >= 1) {
          completedRef.current = true;
          stopRaf();
          setHolding(false);
          setConfirmed(true);
          try {
            void onConfirm();
          } finally {
            if (confirmTimerRef.current !== null) {
              window.clearTimeout(confirmTimerRef.current);
            }
            confirmTimerRef.current = window.setTimeout(() => {
              if (!mountedRef.current) return;
              setConfirmed(false);
              if (fillRef.current) {
                fillRef.current.style.transition = prefersReducedMotion
                  ? 'none'
                  : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
                fillRef.current.style.transform = 'scaleX(0)';
              }
              confirmTimerRef.current = null;
            }, 900);
          }
          return;
        }
        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [disabled, loading, confirmed, holdDurationMs, stopRaf, onConfirm, prefersReducedMotion]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    beginHold(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!holding || !startPosRef.current) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;
    if (Math.hypot(dx, dy) > 18) {
      cancelHold(false);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (completedRef.current) return;
    if (!holding) return;
    const elapsed = performance.now() - startTimeRef.current;
    cancelHold(elapsed < 280);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      beginHold();
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (!completedRef.current && holding) {
        const elapsed = performance.now() - startTimeRef.current;
        cancelHold(elapsed < 280);
      }
    }
  };

  const fillGradient =
    fillTone === 'gold'
      ? 'bg-gradient-to-r from-[#C9A961]/35 via-[#DFBC75]/55 to-[#F4DDA6]/65'
      : 'bg-gradient-to-r from-red-700/45 via-red-600/65 to-red-500/75';

  const activeText = loading
    ? label
    : confirmed
      ? confirmedLabel
      : holding
        ? holdingLabel
        : briefTapHint
          ? 'Segure...'
          : label;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      title={title ? `${title} (segure para confirmar)` : 'Segure para confirmar'}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onKeyDown={handleKeyDown}
      onKeyUp={handleKeyUp}
      className={cn(
        'siscom-hold-confirm',
        className,
        holding && (fillTone === 'gold' ? '!border-[#F4DDA6]/65' : '!border-red-400/65'),
        briefTapHint && (fillTone === 'gold' ? '!border-[#E5C17B]/70' : '!border-red-300/70')
      )}
      {...rest}
    >
      <span
        ref={fillRef}
        aria-hidden="true"
        style={{ transform: 'scaleX(0)', transformOrigin: 'left center' }}
        className={cn(
          'pointer-events-none absolute inset-0 rounded-[inherit] will-change-transform',
          fillGradient
        )}
      />
      <span className="relative z-10 inline-flex items-center justify-center gap-[inherit]">
        {loading ? (
          <SiscomSpinner className="w-3.5 h-3.5" />
        ) : confirmed ? (
          <Check className="w-3.5 h-3.5 text-[#A7E0BE] shrink-0" />
        ) : (
          icon ?? null
        )}
        {!iconOnly && label !== undefined && (
          <span className="inline-grid items-center justify-items-center">
            <span className="col-start-1 row-start-1 invisible pointer-events-none" aria-hidden="true">
              {label}
            </span>
            <span className="col-start-1 row-start-1">{activeText}</span>
          </span>
        )}
      </span>
    </button>
  );
};

/* ── Fluid Collapsible & Disclosure Sections (#3) ────────────────────────── */

export interface SiscomCollapsibleProps {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

export const SiscomCollapsible: React.FC<SiscomCollapsibleProps> = ({
  open,
  children,
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { height: 0, opacity: 0 }}
          animate={prefersReducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.21, ease: SISCOM_EASE }}
          style={{ overflow: 'hidden' }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export interface SiscomDisclosureProps {
  summary: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  summaryClassName?: string;
  contentClassName?: string;
  chevronClassName?: string;
  hideChevron?: boolean;
}

export const SiscomDisclosure: React.FC<SiscomDisclosureProps> = ({
  summary,
  children,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  className,
  summaryClassName,
  contentClassName,
  chevronClassName,
  hideChevron = false,
}) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;
  const prefersReducedMotion = useReducedMotion();

  const toggle = () => {
    const next = !isOpen;
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <div className={className} data-open={isOpen ? 'true' : 'false'}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className={cn(
          'w-full flex items-center justify-between gap-2 text-left cursor-pointer select-none',
          summaryClassName
        )}
      >
        <span className="flex-1 min-w-0 flex items-center gap-2">{summary}</span>
        {!hideChevron && (
          <ChevronDown
            aria-hidden="true"
            className={cn(
              'w-3.5 h-3.5 shrink-0 transition-transform',
              prefersReducedMotion ? 'duration-0' : 'duration-200',
              isOpen && 'rotate-180',
              chevronClassName
            )}
          />
        )}
      </button>
      <SiscomCollapsible open={isOpen} className={contentClassName}>
        {children}
      </SiscomCollapsible>
    </div>
  );
};

/* ── Gentle Required Field Validation Nudge (#4) ─────────────────────────── */

const nudgeCleanupMap = new WeakMap<HTMLElement, number>();

export function nudgeRequiredField(
  target: HTMLElement | string | null | undefined,
  container?: ParentNode | null
): boolean {
  if (typeof window === 'undefined') return false;
  const el: HTMLElement | null =
    typeof target === 'string'
      ? ((container ?? document).querySelector(target) as HTMLElement | null)
      : target ?? null;

  if (!el) return false;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  try {
    el.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'center',
      inline: 'nearest',
    });
  } catch {
    // Ignore scroll errors on detached nodes
  }

  try {
    el.focus({ preventScroll: true });
  } catch {
    // Non-focusable element
  }

  const prevTimer = nudgeCleanupMap.get(el);
  if (prevTimer !== undefined) {
    window.clearTimeout(prevTimer);
  }

  el.classList.remove('siscom-field-nudge');
  // Force style flush so repeated submit attempts replay the subtle nudge cleanly
  void el.offsetWidth;
  el.classList.add('siscom-field-nudge');

  const cleanup = () => {
    el.classList.remove('siscom-field-nudge');
    const active = nudgeCleanupMap.get(el);
    if (active !== undefined) {
      window.clearTimeout(active);
      nudgeCleanupMap.delete(el);
    }
  };

  el.addEventListener('input', cleanup, { once: true });
  el.addEventListener('change', cleanup, { once: true });

  const timer = window.setTimeout(cleanup, 1650);
  nudgeCleanupMap.set(el, timer);
  return true;
}

/**
 * Passive document-level listener that enhances native HTML5 `required` form validation:
 * on invalid submission, smoothly scrolls to the first missing field and applies the
 * gentle border highlight + 2.5px micro-oscillation without altering form behavior.
 */
export const SiscomFormNudgeListener: React.FC = () => {
  useEffect(() => {
    let lastHandledAt = 0;

    const handleInvalid = (event: Event) => {
      const now = performance.now();
      // Only scroll & nudge the FIRST invalid field of a given submission batch
      if (now - lastHandledAt < 90) return;
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      lastHandledAt = now;
      nudgeRequiredField(target);
    };

    document.addEventListener('invalid', handleInvalid, true);
    return () => {
      document.removeEventListener('invalid', handleInvalid, true);
    };
  }, []);

  return null;
};

/* ── Smooth Preview Sheet Cross-Fade Transition (#5) ─────────────────────── */

export interface SiscomPreviewSheetTransitionProps {
  transitionKey: string | number;
  children: React.ReactNode;
  className?: string;
}

export const SiscomPreviewSheetTransition: React.FC<SiscomPreviewSheetTransitionProps> = ({
  transitionKey,
  children,
  className,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={String(transitionKey)}
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16, ease: SISCOM_EASE }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};

/* ── Global Auto-Fill Helper Style for Native Range Inputs ───────────────── */

export function rangeFillStyle(value: number, min: number, max: number): React.CSSProperties {
  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  return { '--range-fill': `${pct.toFixed(1)}%` } as React.CSSProperties;
}


