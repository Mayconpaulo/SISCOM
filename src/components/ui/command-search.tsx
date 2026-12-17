import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Search, X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { SISCOM_EASE } from '../../shared/motion';

export interface CommandSearchProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  /** Starts as a magnifying-glass icon that smoothly expands into the search input */
  expandable?: boolean;
}

/**
 * Expandable Command Search ("Busca que abre"):
 * Starts as a compact glass magnifying-glass button and smoothly expands into
 * the search field on click/tap, "/" or Ctrl/Cmd+K with zero layout shift.
 */
export const CommandSearch: React.FC<CommandSearchProps> = ({
  value,
  onChange,
  onSubmit,
  onKeyDown,
  placeholder = 'O que você deseja fazer?',
  ariaLabel = 'Pesquisar funções do SISCOM',
  className,
  expandable = true,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [expanded, setExpanded] = useState(!expandable || Boolean(value));
  const formRef = useRef<HTMLFormElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isOpen = !expandable || expanded || Boolean(value);

  const openAndFocus = () => {
    setExpanded(true);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  useEffect(() => {
    if (value && !expanded) {
      setExpanded(true);
    }
  }, [value, expanded]);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setExpanded(true);
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        });
        return;
      }

      if (e.key === '/' && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setExpanded(true);
        window.requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    };

    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  useEffect(() => {
    if (!expandable || !isOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (formRef.current && target && formRef.current.contains(target)) {
        return;
      }
      if (!value.trim()) {
        setExpanded(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [expandable, isOpen, value]);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (value) {
        onChange('');
      } else {
        inputRef.current?.blur();
        if (expandable) setExpanded(false);
      }
      return;
    }
    onKeyDown?.(e);
  };

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      className={cn('w-full flex justify-end', className)}
    >
      <motion.div
        initial={false}
        animate={{
          width: isOpen ? '100%' : 44,
        }}
        transition={{
          duration: prefersReducedMotion ? 0 : 0.24,
          ease: SISCOM_EASE,
        }}
        onClick={() => {
          if (!isOpen) openAndFocus();
        }}
        className={cn(
          'siscom-liquid-pill pointer-events-auto relative flex items-center min-h-[44px] sm:min-h-[40px] h-11 sm:h-10 rounded-xl sm:rounded-2xl overflow-hidden',
          isOpen
            ? 'px-3 gap-2 !bg-[#09120D]/90 sm:!bg-transparent'
            : 'justify-center px-0 cursor-pointer hover:border-[#E7C580]/45'
        )}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (!isOpen) {
              openAndFocus();
            } else {
              inputRef.current?.focus();
            }
          }}
          aria-label={isOpen ? ariaLabel : 'Abrir busca'}
          aria-expanded={isOpen}
          title={isOpen ? ariaLabel : 'Pesquisar funções (atalho /)'}
          className={cn(
            'inline-flex items-center justify-center shrink-0 text-[#C9A961]/90 hover:text-[#F4DDA6] transition-colors cursor-pointer focus:outline-none',
            isOpen ? 'w-5 h-5' : 'w-full h-full'
          )}
        >
          <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>

        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleInputKeyDown}
          onFocus={() => {
            if (!isOpen) setExpanded(true);
          }}
          tabIndex={isOpen ? 0 : -1}
          enterKeyHint="search"
          placeholder={placeholder}
          aria-label={ariaLabel}
          className={cn(
            'min-w-0 bg-transparent text-sm text-[#F1F5F2] placeholder:text-[#84948B] focus:outline-none transition-opacity duration-150',
            isOpen ? 'flex-1 opacity-100' : 'w-0 opacity-0 pointer-events-none'
          )}
        />

        {isOpen && (value || expandable) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (value) {
                onChange('');
                inputRef.current?.focus();
              } else if (expandable) {
                inputRef.current?.blur();
                setExpanded(false);
              }
            }}
            aria-label={value ? 'Limpar pesquisa' : 'Fechar busca'}
            className="w-9 h-9 sm:w-7 sm:h-7 -mr-1 rounded-lg flex items-center justify-center text-[#98A9A0] hover:text-[#F1F5F2] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
        )}
      </motion.div>
    </form>
  );
};
