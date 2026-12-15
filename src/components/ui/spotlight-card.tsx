import React, { useCallback, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { cn } from '../../lib/utils';
import { SPRING_EXPRESSIVE } from '../../shared/motion';

interface SpotlightCardBaseProps {
  children: React.ReactNode;
  className?: string;
  index?: number;
  highlighted?: boolean;
  layout?: boolean | 'position';
  onPrefetch?: () => void;
}

interface SpotlightButtonCardProps extends SpotlightCardBaseProps {
  href?: undefined;
  onClick: () => void;
  ariaLabel?: string;
}

interface SpotlightLinkCardProps extends SpotlightCardBaseProps {
  href: string;
  onClick?: undefined;
  ariaLabel?: string;
}

export type SpotlightCardProps = SpotlightButtonCardProps | SpotlightLinkCardProps;

function assignMergedRef<T extends HTMLElement>(
  forwardedRef: React.ForwardedRef<HTMLElement>,
  localRef: React.MutableRefObject<HTMLElement | null>,
  node: T | null
) {
  localRef.current = node;
  if (typeof forwardedRef === 'function') {
    forwardedRef(node);
  } else if (forwardedRef) {
    forwardedRef.current = node;
  }
}

/**
 * 21st.dev-inspired interactive pointer-tracking Spotlight Card
 * paired with Motion.dev spring layout transitions.
 * Forward-refs the underlying DOM element so AnimatePresence popLayout adds/removes cards immediately.
 */
export const SpotlightCard = React.forwardRef<HTMLElement, SpotlightCardProps>(
  function SpotlightCard(
    {
      children,
      className,
      index = 0,
      highlighted = false,
      layout = true,
      href,
      onClick,
      onPrefetch,
      ariaLabel,
    },
    forwardedRef
  ) {
    const prefersReducedMotion = useReducedMotion();
    const nodeRef = useRef<HTMLElement | null>(null);

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLElement>) => {
        if (prefersReducedMotion || e.pointerType !== 'mouse') return;
        if (document.documentElement.dataset.siscomGlassTier === 'low') return;
        const el = nodeRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
        el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
        el.style.setProperty('--spot-opacity', '1');
      },
      [prefersReducedMotion]
    );

    const handlePointerDown = useCallback(
      (e: React.PointerEvent<HTMLElement>) => {
        onPrefetch?.();
        if (prefersReducedMotion || e.pointerType === 'mouse') return;
        if (document.documentElement.dataset.siscomGlassTier !== 'high') return;
        const el = nodeRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
        el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
        el.style.setProperty('--spot-opacity', '0.9');
      },
      [prefersReducedMotion, onPrefetch]
    );

    const handlePointerLeave = useCallback(() => {
      const el = nodeRef.current;
      if (!el) return;
      el.style.setProperty('--spot-opacity', '0');
    }, []);

    const sharedClassName = cn(
      'siscom-spotlight-card group rounded-2xl cursor-pointer select-none will-change-transform no-underline',
      highlighted &&
        'ring-1 ring-[#DFBC75]/65 border-[#DFBC75]/55 shadow-[inset_0_1px_0.5px_rgba(255,252,244,0.4),0_18px_36px_-14px_rgba(0,0,0,0.82)]',
      className
    );

    const motionProps = {
      layout: prefersReducedMotion ? false : layout,
      initial: false as const,
      animate: { opacity: 1, y: 0, scale: 1 },
      exit: prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, transition: { duration: 0.12 } },
      transition: prefersReducedMotion ? { duration: 0.01 } : SPRING_EXPRESSIVE,
      whileTap: prefersReducedMotion ? undefined : { scale: 0.978 },
      onMouseEnter: onPrefetch,
      onFocus: onPrefetch,
      onPointerMove: handlePointerMove,
      onPointerDown: handlePointerDown,
      onPointerUp: handlePointerLeave,
      onPointerCancel: handlePointerLeave,
      onPointerLeave: handlePointerLeave,
    };

    if (href) {
      return (
        <motion.a
          ref={(el) => assignMergedRef(forwardedRef, nodeRef, el)}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={ariaLabel}
          className={sharedClassName}
          {...motionProps}
        >
          {children}
        </motion.a>
      );
    }

    return (
      <motion.button
        ref={(el) => assignMergedRef(forwardedRef, nodeRef, el)}
        type="button"
        onClick={onClick}
        aria-label={ariaLabel}
        className={sharedClassName}
        {...motionProps}
      >
        {children}
      </motion.button>
    );
  }
);
