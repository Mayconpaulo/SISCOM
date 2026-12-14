import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Home, Search, Shield, X } from 'lucide-react';
import {
  ActiveScreen,
  FEATURE_MODULES,
  renderScreenIcon,
} from '../modules/registry';
import { SISCOM_MODAL_SCRIM_CLASS, modalBackdropVariants, modalPanelVariants } from './motion';

interface QuickToolPaletteProps {
  open: boolean;
  activeScreen: ActiveScreen;
  canAccessModule: (id: ActiveScreen) => boolean;
  isAdmin: boolean;
  onNavigate: (target: ActiveScreen) => void;
  onClose: () => void;
}

interface PaletteItem {
  id: ActiveScreen;
  title: string;
  description: string;
  keywords: string;
}

function normalizeQuery(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const QuickToolPalette: React.FC<QuickToolPaletteProps> = ({
  open,
  activeScreen,
  canAccessModule,
  isAdmin,
  onNavigate,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [
      {
        id: 'home',
        title: 'Tela Inicial',
        description: 'Voltar ao painel principal do SISCOM',
        keywords: 'inicio home painel principal voltar menu',
      },
    ];

    for (const mod of FEATURE_MODULES) {
      if (canAccessModule(mod.id)) {
        list.push({
          id: mod.id,
          title: mod.title,
          description: mod.description,
          keywords: `${mod.title} ${mod.description} ${mod.keywords.join(' ')}`,
        });
      }
    }

    if (isAdmin) {
      list.push({
        id: 'admin',
        title: 'Administração',
        description: 'Usuários, permissões e registro de atividades',
        keywords: 'admin administracao usuarios permissoes auditoria logs',
      });
    }

    return list;
  }, [canAccessModule, isAdmin]);

  const filtered = useMemo(() => {
    const norm = normalizeQuery(query);
    if (!norm) return items;
    return items.filter((item) => normalizeQuery(`${item.title} ${item.keywords}`).includes(norm));
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setHighlightedIdx(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, onClose]);

  const handleSelect = (target: ActiveScreen) => {
    onClose();
    if (target !== activeScreen) {
      onNavigate(target);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (e.key === 'Enter' && filtered.length > 0) {
      e.preventDefault();
      const chosen = filtered[highlightedIdx] ?? filtered[0];
      if (chosen) handleSelect(chosen.id);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          key="siscom-quick-palette-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Ir para ferramenta do SISCOM"
          variants={modalBackdropVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className={`no-print fixed inset-0 z-[100] flex items-start justify-center pt-[12vh] px-3 sm:px-4 ${SISCOM_MODAL_SCRIM_CLASS}`}
        >
          <motion.div
            variants={modalPanelVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="metal-elevated w-full max-w-lg rounded-2xl overflow-hidden border border-[#D8B46E]/30 shadow-[0_28px_72px_-16px_rgba(0,0,0,0.9)]"
          >
            <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-white/[0.09]">
              <Search className="w-4 h-4 text-[#DFBC75] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ir para ferramenta (Agenda, Cartões, Roteiros, Autoridades...)"
                aria-label="Filtrar ferramentas do SISCOM"
                className="flex-1 min-w-0 bg-transparent text-sm text-[#F1F5F2] placeholder:text-[#86968D] focus:outline-none"
              />
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar navegação rápida"
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#98A9A0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[54vh] overflow-y-auto p-2 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#91A298]">
                  Nenhuma ferramenta encontrada para &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const isCurrent = item.id === activeScreen;
                  const isHighlighted = idx === highlightedIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setHighlightedIdx(idx)}
                      onClick={() => handleSelect(item.id)}
                      className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-[#2F6349]/35 border border-[#8AC0A3]/35 text-white'
                          : 'border border-transparent text-[#DCE5DF] hover:bg-white/[0.05]'
                      }`}
                    >
                      <span className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.09] flex items-center justify-center text-[#DFBC75] shrink-0">
                        {item.id === 'home' ? (
                          <Home className="w-4 h-4" />
                        ) : item.id === 'admin' ? (
                          <Shield className="w-4 h-4" />
                        ) : (
                          renderScreenIcon(item.id, 'w-4 h-4')
                        )}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs sm:text-[13px] font-medium text-[#F2F6F3] truncate flex items-center gap-2">
                          <span>{item.title}</span>
                          {isCurrent && (
                            <span className="text-[10.5px] font-normal text-[#8AC0A3]">
                              · aberto
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#93A49B] truncate">
                          {item.description}
                        </div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 text-[#8FA197] shrink-0" />
                    </button>
                  );
                })
              )}
            </div>

            <div className="px-3.5 py-2 border-t border-white/[0.08] bg-black/25 flex items-center justify-between gap-2 text-[11px] text-[#8D9E95]">
              <span>Navegação entre ferramentas do SISCOM</span>
              <span className="hidden sm:inline font-mono text-[10.5px] text-[#A4B4AB]">
                ↑↓ escolher · Enter abrir · Esc fechar
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
