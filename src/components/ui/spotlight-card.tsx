import React, { useCallback, useRef } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { cn } from '../../lib/utils';
import { SISCOM_EASE, SPRING_EXPRESSIVE } from '../../shared/motion';

interface SpotlightCardBaseProps {
  children: React.ReactNode;
  className?: string;
  index?: number;
  disableStagger?: boolean;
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

const TILT_MAX_DEG = 2.8;
const TILT_SPRING = { stiffness: 320, damping: 26, mass: 0.45 };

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
 * Interactive pointer-tracking Spotlight Card with subtle desktop 3D micro-tilt,
 * luminous masked hairline border, staggered first-mount entrance, and Motion spring layout.
 */
export const SpotlightCard = React.forwardRef<HTMLElement, SpotlightCardProps>(
  function SpotlightCard(
    {
      children,
      className,
      index = 0,
      disableStagger = false,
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

    const rawRotateX = useMotionValue(0);
    const rawRotateY = useMotionValue(0);
    const rotateX = useSpring(rawRotateX, TILT_SPRING);
    const rotateY = useSpring(rawRotateY, TILT_SPRING);

    const handlePointerMove = useCallback(
      (e: React.PointerEvent<HTMLElement>) => {
        if (prefersReducedMotion || e.pointerType !== 'mouse') return;
        if (document.documentElement.dataset.siscomGlassTier === 'low') return;
        const el = nodeRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        el.style.setProperty('--spot-x', `${x}px`);
        el.style.setProperty('--spot-y', `${y}px`);
        el.style.setProperty('--spot-opacity', '1');

        if (rect.width > 0 && rect.height > 0) {
          const nx = Math.max(-1, Math.min(1, (x / rect.width) * 2 - 1));
          const ny = Math.max(-1, Math.min(1, (y / rect.height) * 2 - 1));
          rawRotateX.set(-ny * TILT_MAX_DEG);
          rawRotateY.set(nx * TILT_MAX_DEG);
        }
      },
      [prefersReducedMotion, rawRotateX, rawRotateY]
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
      rawRotateX.set(0);
      rawRotateY.set(0);
      const el = nodeRef.current;
      if (!el) return;
      el.style.setProperty('--spot-opacity', '0');
    }, [rawRotateX, rawRotateY]);

    const sharedClassName = cn(
      'siscom-spotlight-card group rounded-2xl cursor-pointer select-none will-change-transform no-underline',
      highlighted &&
        'ring-1 ring-[#DFBC75]/65 border-[#DFBC75]/55 shadow-[inset_0_1px_0.5px_rgba(255,252,244,0.4),0_18px_36px_-14px_rgba(0,0,0,0.82)]',
      className
    );

    const staggerDelay =
      prefersReducedMotion || disableStagger ? 0 : Math.min(index * 0.022, 0.22);

    const motionProps = {
      layout: prefersReducedMotion ? false : layout,
      initial: prefersReducedMotion
        ? (false as const)
        : { opacity: 0, y: 10, scale: 0.982 },
      animate: { opacity: 1, y: 0, scale: 1 },
      exit: prefersReducedMotion
        ? { opacity: 0 }
        : { opacity: 0, scale: 0.96, transition: { duration: 0.12 } },
      transition: prefersReducedMotion
        ? { duration: 0.01 }
        : {
            layout: SPRING_EXPRESSIVE,
            opacity: { duration: 0.2, delay: staggerDelay, ease: SISCOM_EASE },
            y: { duration: 0.24, delay: staggerDelay, ease: SISCOM_EASE },
            scale: { duration: 0.22, delay: staggerDelay, ease: SISCOM_EASE },
          },
      whileHover: prefersReducedMotion ? undefined : { y: -2.5 },
      whileTap: prefersReducedMotion ? undefined : { scale: 0.976 },
      style: prefersReducedMotion
        ? undefined
        : {
            rotateX,
            rotateY,
            transformPerspective: 900,
          },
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
