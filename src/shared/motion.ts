import type { Transition, Variants } from 'motion/react';

/**
 * SISCOM Motion System
 * Senior product choreography: subtle, crisp, strictly < 400ms,
 * compositor-only properties, and fully respects prefers-reduced-motion.
 */
export const SISCOM_EASE = [0.22, 1, 0.36, 1] as const;

/** Unified duration budget (Rule 10: every interaction responds well under 400ms) */
export const SISCOM_DURATIONS = {
  instant: 0,
  micro: 0.15,
  iconSwap: 0.2,
  pulse: 0.25,
  ui: 0.2,
  modal: 0.2,
  cardExpand: 0.24,
  maskReveal: 0.34,
  elasticReturn: 0.26,
} as const;

/** Rule 6: Unified modal/dialog/sheet scrim (~60% dark + light blur) */
export const SISCOM_MODAL_SCRIM_CLASS = 'bg-[#040706]/62 backdrop-blur-md';

/** Rule 7: Frequently used modules open instantaneously with zero entry animation delay */
export const FREQUENT_MODULE_IDS = new Set<string>([
  'agenda',
  'documentos',
  'cartoes',
  'referencia',
  'roteiros',
]);

export const INSTANT_TRANSITION: Transition = {
  duration: 0,
};

/** Snappy Spring: buttons, tabs, segmented indicators, toggles */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.68,
};

/** Gentle Spring: dialogs, sheets, popovers, card-to-detail expansions (< 300ms settle) */
export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 30,
  mass: 0.78,
};

/** Expressive Spring: grid reflow & card choreography */
export const SPRING_EXPRESSIVE: Transition = {
  type: 'spring',
  stiffness: 380,
  damping: 29,
  mass: 0.72,
};

/** 150ms: buttons, tabs, checkboxes, feedback indicators */
export const MICRO_TRANSITION: Transition = SPRING_SNAPPY;

/** 200ms: panels, step changes, cards, alerts */
export const UI_TRANSITION: Transition = {
  duration: SISCOM_DURATIONS.ui,
  ease: SISCOM_EASE,
};

/** 220–260ms: modals, sheets, module view transitions */
export const MODAL_TRANSITION: Transition = SPRING_GENTLE;

export const CREST_LAYOUT_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 280,
  damping: 28,
  mass: 0.82,
};

export const MODULE_EXPAND_TRANSITION: Transition = {
  duration: SISCOM_DURATIONS.cardExpand,
  ease: SISCOM_EASE,
};

export const MODULE_LOCKUP_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 350,
  damping: 31,
  mass: 0.78,
};

/** Rule 1: Pulse-to-confirm subtle scale bump (~250ms) */
export const PULSE_CONFIRM_KEYFRAMES = {
  scale: [1, 1.04, 1],
};

export const PULSE_CONFIRM_TRANSITION: Transition = {
  duration: SISCOM_DURATIONS.pulse,
  ease: SISCOM_EASE,
};

/** Rule 3: Icon state swap with blur + subtle shrink (< 280ms total) */
export const BLUR_ICON_VARIANTS: Variants = {
  initial: { opacity: 0, scale: 0.82, filter: 'blur(4px)' },
  animate: {
    opacity: 1,
    scale: 1,
    filter: 'blur(0px)',
    transition: { duration: 0.16, ease: SISCOM_EASE },
  },
  exit: {
    opacity: 0,
    scale: 0.82,
    filter: 'blur(4px)',
    transition: { duration: 0.1, ease: SISCOM_EASE },
  },
};

export const BLUR_ICON_REDUCED_VARIANTS: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.01 } },
  exit: { opacity: 0, transition: { duration: 0.01 } },
};

/** Rule 5: Curtain mask reveal from left to right for images & birthday cards */
export const MASK_REVEAL_VARIANTS: Variants = {
  initial: {
    clipPath: 'inset(0 100% 0 0)',
    opacity: 0.94,
  },
  animate: {
    clipPath: 'inset(0 0% 0 0)',
    opacity: 1,
    transition: {
      duration: SISCOM_DURATIONS.maskReveal,
      ease: SISCOM_EASE,
    },
  },
};

export const fadeSlideVariants: Variants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: UI_TRANSITION },
  exit: { opacity: 0, y: -4, transition: { duration: 0.13, ease: SISCOM_EASE } },
};

export const stepSlideVariants: Variants = {
  initial: { opacity: 0, x: 10 },
  animate: { opacity: 1, x: 0, transition: { duration: 0.2, ease: SISCOM_EASE } },
  exit: { opacity: 0, x: -8, transition: { duration: 0.13, ease: SISCOM_EASE } },
};

export const modalBackdropVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.18, ease: SISCOM_EASE } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: SISCOM_EASE } },
};

export const modalPanelVariants: Variants = {
  initial: { opacity: 0, scale: 0.96, y: 10 },
  animate: { opacity: 1, scale: 1, y: 0, transition: SPRING_GENTLE },
  exit: { opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.14, ease: SISCOM_EASE } },
};

export const noticeVariants: Variants = {
  initial: { opacity: 0, y: -6, scale: 0.99 },
  animate: { opacity: 1, y: 0, scale: 1, transition: SPRING_SNAPPY },
  exit: { opacity: 0, y: -4, scale: 0.99, transition: { duration: 0.13, ease: SISCOM_EASE } },
};
