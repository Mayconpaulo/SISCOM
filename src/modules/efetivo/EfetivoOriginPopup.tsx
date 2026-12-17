import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { SISCOM_MODAL_SCRIM_CLASS } from '../../shared/motion';

export interface PopupOrigin {
  x: number;
  y: number;
}

/**
 * Computes the offset from viewport center to the center of the clicked element
 * so the pop-up smoothly zooms out of that exact cell/row and shrinks back into it on close.
 */
export function computePopupOriginFromElement(el?: HTMLElement | null): PopupOrigin {
  if (!el || typeof window === 'undefined') {
    return { x: 0, y: 0 };
  }
  const rect = el.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  return {
    x: Math.round(centerX - vw / 2),
    y: Math.round(centerY - vh / 2),
  };
}

interface EfetivoOriginPopupProps {
  open: boolean;
  origin?: PopupOrigin | null;
  title: string;
  subtitle?: string;
  ariaLabel?: string;
  zIndexClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const EfetivoOriginPopup: React.FC<EfetivoOriginPopupProps> = ({
  open,
  origin,
  title,
  subtitle,
  ariaLabel,
  zIndexClass = 'z-[140]',
  onClose,
  children,
}) => {
  const lastOriginRef = useRef<PopupOrigin>({ x: 0, y: 0 });
  if (open && origin) {
    lastOriginRef.current = origin;
  }
  const activeOrigin = open && origin ? origin : lastOriginRef.current;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="efetivo-origin-popup-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel || title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } }}
          exit={{ opacity: 0, transition: { duration: 0.2, ease: [0.4, 0, 0.2, 1] } }}
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) {
              onClose();
            }
          }}
          className={`no-print fixed inset-0 ${zIndexClass} flex items-start justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain ${SISCOM_MODAL_SCRIM_CLASS}`}
        >
          <motion.div
            key="efetivo-origin-popup-panel"
            initial={{
              opacity: 0,
              scale: 0.22,
              x: activeOrigin.x,
              y: activeOrigin.y,
            }}
            animate={{
              opacity: 1,
              scale: 1,
              x: 0,
              y: 0,
              transition: {
                type: 'spring',
                stiffness: 340,
                damping: 29,
                mass: 0.78,
              },
            }}
            exit={{
              opacity: 0,
              scale: 0.22,
              x: activeOrigin.x,
              y: activeOrigin.y,
              transition: {
                duration: 0.22,
                ease: [0.4, 0, 0.2, 1],
              },
            }}
            onClick={(e) => e.stopPropagation()}
            className="metal-elevated w-full max-w-lg max-h-[86dvh] overflow-y-auto rounded-2xl border border-[#D8B46E]/40 p-4 space-y-3 shadow-[0_24px_64px_rgba(0,0,0,0.82)] my-auto"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#F6EAD0] truncate">{title}</div>
                {subtitle && <div className="text-[11px] text-[#9EB0A6]">{subtitle}</div>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Voltar para a tela anterior"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
