import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, MoreVertical, X } from 'lucide-react';
import { cn } from '../lib/utils';
import {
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
          className="p-1 -m-0.5 rounded-md text-current/70 hover:text-current hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </motion.div>
  );
};

/* ── Accessible Spring-Animated Dialog Modal ─────────────────────────────── */

export interface SiscomModalProps {
  open: boolean;
  onClose?: () => void;
  title?: string;
  labelledBy?: string;
  maxWidthClass?: string;
  dismissible?: boolean;
  zIndexClass?: string;
  children: React.ReactNode;
}

export const SiscomModal: React.FC<SiscomModalProps> = ({
  open,
  onClose,
  title,
  labelledBy,
  maxWidthClass = 'max-w-md',
  dismissible = true,
  zIndexClass = 'z-50',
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
            'no-print fixed inset-0 flex items-center justify-center bg-[#040706]/70 backdrop-blur-xl p-4 overflow-y-auto',
            zIndexClass
          )}
        >
          <motion.div
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={cn(
              'metal-elevated w-full rounded-2xl p-5 sm:p-6 space-y-4 my-auto',
              maxWidthClass
            )}
          >
            {title && (
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/[0.09]">
                <h2
                  id={titleId}
                  className="font-display text-base font-semibold text-[#F6EAD0] tracking-tight"
                >
                  {title}
                </h2>
                {dismissible && onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Fechar"
                    className="min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-xl text-[#98A9A0] hover:text-[#EDF2EE] hover:bg-white/[0.08] transition-colors cursor-pointer"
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
    size === 'sm' ? 'min-h-[36px] px-2 text-[11.5px]' : 'min-h-[40px] px-3 text-xs sm:text-sm';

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

/* ── Discreet Portal Dropdown Action Menu (Secondary & Risk Actions) ─────── */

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
    const menuWidth = 216;
    const estimatedHeight = Math.min(320, visibleItems.length * 42 + 16);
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
    open && coords && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: coords.top,
              left: coords.left,
              width: 216,
              transform: coords.placement === 'top' ? 'translateY(-100%)' : undefined,
            }}
            className="no-print z-[90] rounded-xl metal-elevated border border-white/[0.16] p-1.5 shadow-2xl space-y-0.5"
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
                        'w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2.5 transition-colors',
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
                      onClick={() => {
                        setOpen(false);
                        item.onSelect?.();
                      }}
                      className={cn(
                        'w-full min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2.5 text-left transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed',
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
          </div>,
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
        {triggerIcon ?? <MoreVertical className="w-4 h-4 shrink-0" />}
        {triggerLabel && <span>{triggerLabel}</span>}
      </button>
      {menuPortal}
    </>
  );
};
