import React from 'react';
import { PenTool, RotateCcw } from 'lucide-react';
import {
  DEFAULT_LIVRE_SIGNER_NAME,
  DEFAULT_LIVRE_SIGNER_TITLE,
} from '../livre/cartaoLivreTypes';
import { SiscomRangeSlider } from '../../../shared/ui';

export interface CommanderSignatureControlsProps {
  includeSignature: boolean;
  onIncludeSignatureChange: (next: boolean) => void;
  signatureScale: number;
  onSignatureScaleChange: (next: number) => void;
  signerName?: string;
  onSignerNameChange?: (next: string) => void;
  signerTitle?: string;
  onSignerTitleChange?: (next: string) => void;
  defaultSignerName?: string;
  defaultSignerTitle?: string;
  hideSignerInputs?: boolean;
  compact?: boolean;
}

export const CommanderSignatureControls: React.FC<CommanderSignatureControlsProps> = ({
  includeSignature,
  onIncludeSignatureChange,
  signatureScale,
  onSignatureScaleChange,
  signerName,
  onSignerNameChange,
  signerTitle,
  onSignerTitleChange,
  defaultSignerName = DEFAULT_LIVRE_SIGNER_NAME,
  defaultSignerTitle = DEFAULT_LIVRE_SIGNER_TITLE,
  hideSignerInputs = false,
  compact = false,
}) => {
  const safeScale = Math.max(0.5, Math.min(2.0, Number.isFinite(signatureScale) ? signatureScale : 1));
  const showSignerFields = !hideSignerInputs && Boolean(onSignerNameChange || onSignerTitleChange);

  const handleResetDefaults = () => {
    onSignatureScaleChange(1);
    if (onSignerNameChange) onSignerNameChange(defaultSignerName);
    if (onSignerTitleChange) onSignerTitleChange(defaultSignerTitle);
  };

  return (
    <div className={compact ? 'space-y-2.5' : 'space-y-3'}>
      <div className="flex items-center justify-between gap-2">
        <span className="siscom-field-label flex items-center gap-1.5">
          <PenTool className="w-3.5 h-3.5 text-[#E5C17B]" />
          Assinatura do Comandante
        </span>
        {(Math.abs(safeScale - 1) > 0.01 ||
          (showSignerFields &&
            ((signerName !== undefined && signerName !== defaultSignerName) ||
              (signerTitle !== undefined && signerTitle !== defaultSignerTitle)))) && (
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Padrão
          </button>
        )}
      </div>

      {/* Toggle Com / Sem assinatura */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onIncludeSignatureChange(true)}
          className={`min-h-[36px] rounded-lg text-xs font-medium border transition-all cursor-pointer ${
            includeSignature
              ? 'bg-[#2D5A43]/80 border-[#83B499]/65 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
              : 'bg-[#0A110E]/45 border-white/12 text-[#B8B3A6] hover:text-[#E4EAE6] hover:border-white/25'
          }`}
        >
          Com assinatura
        </button>
        <button
          type="button"
          onClick={() => onIncludeSignatureChange(false)}
          className={`min-h-[36px] rounded-lg text-xs font-medium border transition-all cursor-pointer ${
            !includeSignature
              ? 'bg-[#2D5A43]/80 border-[#83B499]/65 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
              : 'bg-[#0A110E]/45 border-white/12 text-[#B8B3A6] hover:text-[#E4EAE6] hover:border-white/25'
          }`}
        >
          Sem assinatura
        </button>
      </div>

      {/* Size slider when signature is active */}
      {includeSignature && (
        <div className="siscom-liquid-subcard rounded-lg px-3 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[#B8B3A6]">Tamanho da assinatura</span>
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-[#E5C17B]">
                {Math.round(safeScale * 100)}%
              </span>
              {Math.abs(safeScale - 1) > 0.01 && (
                <button
                  type="button"
                  onClick={() => onSignatureScaleChange(1)}
                  className="text-[10px] text-[#83B499] hover:text-[#F4E6C4] underline cursor-pointer"
                >
                  100%
                </button>
              )}
            </div>
          </div>
          <SiscomRangeSlider
            aria-label="Tamanho da assinatura do Comandante"
            scrubLabel="Tamanho da assinatura"
            scrubValueLabel={`${Math.round(safeScale * 100)}%`}
            min={0.5}
            max={2.0}
            step={0.05}
            value={safeScale}
            defaultResetValue={1}
            onChange={(next) => onSignatureScaleChange(next)}
          />
          <div className="flex items-center justify-between text-[10px] font-mono text-[#7C8D84]">
            <span>50%</span>
            <span>100%</span>
            <span>200%</span>
          </div>
        </div>
      )}

      {/* Editable signer name & title */}
      {showSignerFields && (
        <div className="space-y-2">
          {onSignerNameChange && (
            <label className="block space-y-1">
              <span className="siscom-field-label !text-[11px]">Nome de quem assina</span>
              <input
                type="text"
                value={signerName ?? ''}
                onChange={(e) => onSignerNameChange(e.target.value)}
                placeholder={defaultSignerName}
                className="siscom-input !min-h-[38px] text-xs"
              />
            </label>
          )}
          {onSignerTitleChange && (
            <label className="block space-y-1">
              <span className="siscom-field-label !text-[11px]">Cargo / Função</span>
              <input
                type="text"
                value={signerTitle ?? ''}
                onChange={(e) => onSignerTitleChange(e.target.value)}
                placeholder={defaultSignerTitle}
                className="siscom-input !min-h-[38px] text-xs"
              />
            </label>
          )}
        </div>
      )}
    </div>
  );
};
