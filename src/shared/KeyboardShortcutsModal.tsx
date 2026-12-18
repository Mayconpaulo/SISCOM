import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Keyboard, X } from 'lucide-react';
import { SISCOM_MODAL_SCRIM_CLASS, modalBackdropVariants, modalPanelVariants } from './motion';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: ReadonlyArray<{
  title: string;
  items: ReadonlyArray<{ keys: readonly string[]; description: string }>;
}> = [
  {
    title: 'Navegação rápida',
    items: [
      { keys: ['Ctrl', 'K'], description: 'Abrir busca rápida de ferramentas' },
      { keys: ['Alt', '← / →'], description: 'Girar o arco superior para a função anterior / próxima' },
      { keys: ['Esc'], description: 'Fechar janelas, menus ou painéis abertos' },
    ],
  },
  {
    title: 'Edição e documentos',
    items: [
      { keys: ['Ctrl', 'S'], description: 'Salvar / confirmar rascunho atual' },
      { keys: ['Ctrl', 'P'], description: 'Imprimir ou gerar visualização de impressão' },
      { keys: ['Ctrl', 'Z'], description: 'Desfazer a última ação removida / limpa' },
      { keys: ['Ctrl', '/'], description: 'Abrir ou fechar este guia de atalhos' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  open,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="siscom-shortcuts-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Atalhos de teclado do SISCOM"
          variants={modalBackdropVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className={`no-print fixed inset-0 z-[110] flex items-center justify-center p-4 ${SISCOM_MODAL_SCRIM_CLASS}`}
        >
          <motion.div
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="metal-elevated w-full max-w-md rounded-2xl overflow-hidden border border-[#D8B46E]/30 shadow-[0_28px_72px_-16px_rgba(0,0,0,0.9)]"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.09]">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-[#DFBC75]" />
                <h2 className="font-display text-sm font-bold text-[#F6EAD0]">
                  Atalhos do Teclado
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar atalhos"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#98A9A0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[#8FA298]">
                    {group.title}
                  </div>
                  <div className="space-y-1.5">
                    {group.items.map((item) => (
                      <div
                        key={item.description}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-2"
                      >
                        <span className="text-xs text-[#E4ECE7] leading-snug">
                          {item.description}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="px-1.5 py-0.5 rounded-md border border-white/[0.14] bg-black/40 font-mono text-[10.5px] text-[#F1D89A] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                            >
                              {k}
                            </kbd>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 py-2.5 border-t border-white/[0.08] bg-black/25 text-[11px] text-[#8E9F96] flex items-center justify-between">
              <span>No Mac, substitua Ctrl por ⌘</span>
              <span className="font-mono text-[#A6B8AE]">Esc para fechar</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
