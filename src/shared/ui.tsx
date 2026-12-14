import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, Check, CheckCircle2, Info, MoreVertical, X } from 'lucide-react';
import { cn } from '../lib/utils';
import {
  BLUR_ICON_REDUCED_VARIANTS,
  BLUR_ICON_VARIANTS,
  MASK_REVEAL_VARIANTS,
  PULSE_CONFIRM_KEYFRAMES,
  PULSE_CONFIRM_TRANSITION,
  SISCOM_MODAL_SCRIM_CLASS,
  SPRING_SNAPPY,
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
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={String(iconKey)}
          variants={prefersReducedMotion ? BLUR_ICON_REDUCED_VARIANTS : BLUR_ICON_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          className="inline-flex items-center justify-center"
        >
          {children}
        </motion.span>
      </AnimatePresence>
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
  const iconStateKey = loading ? 'loading' : confirmed ? 'confirmed' : 'idle';
  const renderedIcon = loading ? (
    <SiscomSpinner className="w-4 h-4" tone={spinnerTone} />
  ) : confirmed ? (
    confirmedIcon ?? <Check className="w-4 h-4 text-[#A7E0BE]" />
  ) : (
    icon ?? null
  );

  return (
    <motion.button
      type={type}
      disabled={disabled || loading}
      animate={
        confirmed && !prefersReducedMotion
          ? PULSE_CONFIRM_KEYFRAMES
          : { scale: 1 }
      }
      transition={PULSE_CONFIRM_TRANSITION}
      className={cn(
        className,
        confirmed && '!border-[#8AC0A3]/65 !shadow-[0_0_0_2px_rgba(138,192,163,0.18)]'
      )}
      {...(rest as Record<string, unknown>)}
    >
      {renderedIcon && <BlurSwapIcon iconKey={iconStateKey}>{renderedIcon}</BlurSwapIcon>}
      <span>
        {loading
          ? loadingLabel ?? label
          : confirmed
            ? confirmedLabel ?? 'Salvo'
            : label}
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
  const touchStartYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const wheelOffsetRef = useRef(0);
  const wheelResetTimerRef = useRef<number | null>(null);

  const applyTransform = useCallback(
    (offsetPx: number, animateBack: boolean) => {
      const inner = innerRef.current;
      if (!inner) return;
      inner.style.transition = animateBack
        ? 'transform 250ms cubic-bezier(0.22, 1, 0.36, 1)'
        : 'none';
      inner.style.transform =
        Math.abs(offsetPx) < 0.25 ? '' : `translate3d(0, ${offsetPx.toFixed(1)}px, 0)`;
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

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      touchStartYRef.current = e.touches[0].clientY;
      pullingRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (touchStartYRef.current === null || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - touchStartYRef.current;
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      const hasOverflow = el.scrollHeight > el.clientHeight + 2;

      if (!hasOverflow && Math.abs(dy) > 4) {
        pullingRef.current = true;
        applyTransform(dampPull(dy * 0.55), false);
      } else if (atTop && dy > 0) {
        pullingRef.current = true;
        applyTransform(dampPull(dy * 0.6), false);
      } else if (atBottom && dy < 0) {
        pullingRef.current = true;
        applyTransform(dampPull(dy * 0.6), false);
      } else if (pullingRef.current) {
        pullingRef.current = false;
        applyTransform(0, true);
      }
    };

    const handleTouchEnd = () => {
      touchStartYRef.current = null;
      if (pullingRef.current) {
        pullingRef.current = false;
        applyTransform(0, true);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 2) return;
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
    };
  }, [prefersReducedMotion, applyTransform, dampPull, maxPullPx]);

  return (
    <div
      ref={scrollRef}
      className={cn('overscroll-contain', className)}
      {...rest}
    >
      <div ref={innerRef} className={cn('will-change-transform', innerClassName)}>
        {children}
      </div>
    </div>
  );
};

/* ── Rule 10: Instant Skeleton Placeholder for Async Lists (< 400ms feel) ── */

export interface SiscomListSkeletonProps {
  rows?: number;
  variant?: 'row' | 'card' | 'compact';
  className?: string;
}

export const SiscomListSkeleton: React.FC<SiscomListSkeletonProps> = ({
  rows = 5,
  variant = 'row',
  className,
}) => (
  <div
    role="status"
    aria-label="Carregando lista"
    className={cn('space-y-2.5', className)}
  >
    {Array.from({ length: rows }).map((_, i) => (
      <div
        key={i}
        className={cn(
          'rounded-xl border border-white/[0.08] bg-white/[0.03] animate-pulse',
          variant === 'card'
            ? 'p-4 space-y-2.5'
            : variant === 'compact'
              ? 'px-3 py-2.5 flex items-center justify-between gap-3'
              : 'px-3.5 py-3 space-y-2'
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="h-3.5 rounded bg-white/[0.08] w-2/5 max-w-[220px]" />
          <div className="h-3 rounded bg-white/[0.06] w-16 shrink-0" />
        </div>
        {variant !== 'compact' && (
          <div className="h-2.5 rounded bg-white/[0.05] w-3/4 max-w-[340px]" />
        )}
      </div>
    ))}
  </div>
);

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
        'rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2.5 shadow-[inset_0_1px_0_rgba(255,250,236,0.12)]',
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

  const titleId = labelledBy || (title ? 'siscom-modal-title' : undefined);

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
            'no-print fixed inset-0 flex items-center justify-center p-3 sm:p-4 overflow-y-auto',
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

/* ── Segmented Tab Control with Motion.dev Spring Sliding Indicator ──────── */

export interface SegmentedTabOption<T extends string> {
  value: T;
  label: string;
}

export interface SiscomSegmentedTabsProps<T extends string> {
  layoutId: string;
  options: readonly SegmentedTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
  size?: 'sm' | 'md';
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
  const minH =
    size === 'sm'
      ? 'min-h-[40px] sm:min-h-[36px] px-2 text-[11.5px]'
      : 'min-h-[44px] sm:min-h-[40px] px-3 text-xs sm:text-sm';

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn('siscom-tab-track grid gap-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'relative rounded-[9px] font-medium transition-colors whitespace-nowrap select-none cursor-pointer truncate',
              minH,
              active ? 'text-[#FAF3E3]' : 'text-[#A6B3AC] hover:text-[#EDF2EE]'
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-[9px] bg-gradient-to-b from-[#3E7C5C]/90 to-[#27523C]/95 border border-[#9CD0B4]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_6px_14px_-6px_rgba(0,0,0,0.65)]"
              />
            )}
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

/* ── Discreet Portal Dropdown Action Menu (Rules 3, 6, 8, 9) ─────────────── */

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
}

export interface SiscomActionMenuProps {
  items: readonly SiscomActionMenuItem[];
  ariaLabel?: string;
  triggerLabel?: string;
  triggerIcon?: React.ReactNode;
  triggerClassName?: string;
  align?: 'left' | 'right';
}

export const SiscomActionMenu: React.FC<SiscomActionMenuProps> = ({
  items,
  ariaLabel = 'Mais opções',
  triggerLabel,
  triggerIcon,
  triggerClassName = '',
  align = 'right',
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'bottom' | 'top' } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const visibleItems = items.filter(Boolean);

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const menuWidth = 228;
    const estimatedHeight = Math.min(340, visibleItems.length * 44 + 16);
    const spaceBelow = window.innerHeight - rect.bottom;
    const placement: 'bottom' | 'top' =
      spaceBelow < estimatedHeight && rect.top > estimatedHeight ? 'top' : 'bottom';

    const rawLeft = align === 'right' ? rect.right - menuWidth : rect.left;
    const clampedLeft = Math.max(10, Math.min(window.innerWidth - menuWidth - 10, rawLeft));
    const top = placement === 'bottom' ? rect.bottom + 6 : rect.top - 6;

    setCoords({ top, left: clampedLeft, placement });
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
                initial={{ opacity: 0, scale: 0.95, y: coords.placement === 'top' ? 6 : -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: coords.placement === 'top' ? 4 : -4 }}
                transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  left: coords.left,
                  width: 228,
                  transformOrigin:
                    coords.placement === 'top'
                      ? align === 'right'
                        ? 'bottom right'
                        : 'bottom left'
                      : align === 'right'
                        ? 'top right'
                        : 'top left',
                  ...(coords.placement === 'top' ? { translateY: '-100%' } : {}),
                }}
                className="no-print z-[95] rounded-xl metal-elevated border border-white/[0.16] p-1.5 shadow-2xl space-y-0.5"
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
