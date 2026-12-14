import React, { useEffect, useRef } from 'react';
import { Search, X } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface CommandSearchProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Modern Command Search bar inspired by shadcn/ui Command & 21st.dev glass inputs.
 * Supports keyboard focus via "/" or Ctrl/Cmd+K, and Escape to clear/blur.
 */
export const CommandSearch: React.FC<CommandSearchProps> = ({
  value,
  onChange,
  onSubmit,
  onKeyDown,
  placeholder = 'O que você deseja fazer?',
  ariaLabel = 'Pesquisar funções do SISCOM',
  className,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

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
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      if (e.key === '/' && !isEditable && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleGlobalKey);
    return () => window.removeEventListener('keydown', handleGlobalKey);
  }, []);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (value) {
        onChange('');
      } else {
        inputRef.current?.blur();
      }
      return;
    }
    onKeyDown?.(e);
  };

  return (
    <form onSubmit={onSubmit} className={cn('w-full', className)}>
      <div className="siscom-liquid-pill flex items-center gap-2 min-h-[44px] sm:min-h-[40px] h-11 sm:h-10 px-3 rounded-xl sm:rounded-2xl">
        <Search
          className="w-4 h-4 text-[#C9A961]/85 shrink-0 transition-colors"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={handleInputKeyDown}
          enterKeyHint="search"
          placeholder={placeholder}
          aria-label={ariaLabel}
          className="flex-1 min-w-0 bg-transparent text-sm text-[#F1F5F2] placeholder:text-[#84948B] focus:outline-none"
        />

        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              inputRef.current?.focus();
            }}
            aria-label="Limpar pesquisa"
            className="w-9 h-9 sm:w-7 sm:h-7 -mr-1 rounded-lg flex items-center justify-center text-[#98A9A0] hover:text-[#F1F5F2] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
        )}
      </div>
    </form>
  );
};
