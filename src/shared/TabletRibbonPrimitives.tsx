import React from 'react';
import { ChevronDown } from 'lucide-react';
import { useSlidingTabIndicator } from './ui';

export const TabletRibbonRow: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`flex flex-wrap items-center gap-x-2.5 gap-y-2.5 w-full select-none ${className}`}
  >
    {children}
  </div>
);

export const TabletRibbonGroup: React.FC<{
  children: React.ReactNode;
  className?: string;
  label?: string;
}> = ({ children, className = '', label }) => (
  <div className={`flex flex-wrap items-center gap-2 ${className}`}>
    {label && (
      <span className="text-[11px] font-medium text-[#98A89F] tracking-wide mr-0.5 select-none">
        {label}
      </span>
    )}
    {children}
  </div>
);

export const TabletRibbonDivider: React.FC = () => (
  <span
    aria-hidden="true"
    className="w-px h-7 bg-white/[0.14] mx-0.5 shrink-0"
  />
);

export type TabletRibbonButtonVariant =
  | 'default'
  | 'primary'
  | 'gold'
  | 'active'
  | 'danger';

export interface TabletRibbonButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: TabletRibbonButtonVariant;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  chevron?: boolean;
  open?: boolean;
}

const VARIANT_CLASSES: Record<TabletRibbonButtonVariant, string> = {
  default: 'siscom-btn-secondary',
  primary: 'siscom-btn-primary',
  gold: 'siscom-btn-gold',
  active: 'siscom-apple-glass-selected text-[#FAF5E8]',
  danger: 'siscom-btn-danger',
};

export const TabletRibbonButton: React.FC<TabletRibbonButtonProps> = ({
  variant = 'default',
  icon,
  badge,
  chevron = false,
  open = false,
  children,
  className = '',
  type = 'button',
  ...rest
}) => {
  const effectiveVariant: TabletRibbonButtonVariant = open
    ? 'active'
    : variant;

  return (
    <button
      type={type}
      className={`min-h-[44px] px-3.5 py-2 rounded-xl inline-flex items-center justify-center gap-2 text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLASSES[effectiveVariant]} ${className}`}
      {...rest}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      {children && <span>{children}</span>}
      {badge !== undefined && badge !== null && badge !== '' && (
        <span
          className={`px-1.5 py-0.5 rounded-md text-[11px] font-mono leading-none ${
            effectiveVariant === 'active' || effectiveVariant === 'primary'
              ? 'bg-black/28 text-[#F4E6C4]'
              : 'bg-white/[0.1] text-[#D8B870]'
          }`}
        >
          {badge}
        </span>
      )}
      {chevron && (
        <ChevronDown
          className={`w-4 h-4 shrink-0 opacity-80 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      )}
    </button>
  );
};

export interface TabletRibbonIconButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
}

export const TabletRibbonIconButton: React.FC<TabletRibbonIconButtonProps> = ({
  active = false,
  className = '',
  type = 'button',
  children,
  ...rest
}) => (
  <button
    type={type}
    className={`w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-[0.95] disabled:opacity-40 ${
      active
        ? 'siscom-apple-glass-selected text-white'
        : 'siscom-btn-secondary !p-0 text-[#DCE5DF]'
    } ${className}`}
    {...rest}
  >
    {children}
  </button>
);

export interface TabletRibbonSegmentOption<T extends string> {
  value: T;
  label: string;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
}

export function TabletRibbonSegment<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  layoutId,
}: {
  options: readonly TabletRibbonSegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  layoutId?: string;
}) {
  const activeIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );
  const { trackRef, tabRefs, indicatorStyle, ready } = useSlidingTabIndicator(
    activeIndex,
    options.length,
    layoutId
  );

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      className="siscom-tab-track relative inline-flex items-center p-1 rounded-xl gap-1 shrink-0"
    >
      {ready && (
        <span
          aria-hidden="true"
          style={indicatorStyle}
          className="siscom-tab-lens pointer-events-none absolute rounded-lg"
        />
      )}
      {options.map((opt, idx) => {
        const isActive = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 min-h-[36px] px-3 rounded-lg inline-flex items-center justify-center gap-1.5 text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 ${
              isActive
                ? 'text-white'
                : 'text-[#A2B1A8] hover:text-[#EEF3F0]'
            }`}
          >
            {opt.icon && <span className="shrink-0 flex items-center">{opt.icon}</span>}
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono leading-none ${
                  isActive
                    ? 'bg-black/28 text-[#F4E6C4]'
                    : 'bg-white/[0.08] text-[#98A89F]'
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
