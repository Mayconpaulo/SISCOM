import React, { useEffect, useRef, useState } from 'react';
import { MaskReveal } from '../../../shared/ui';
import { ANIV_H_PX, ANIV_W_PX } from './aniversarioCard';
import { renderCommanderCardToCanvas } from './commanderCardRenderer';
import type { CommanderCardBlockKey, CommanderCardConfig } from './commanderTypes';

interface CommanderCardPreviewProps {
  config: CommanderCardConfig;
  highlightBlock?: CommanderCardBlockKey | null;
  revealKey?: string;
}

export const CommanderCardPreview: React.FC<CommanderCardPreviewProps> = ({
  config,
  highlightBlock = null,
  revealKey,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const timer = window.requestAnimationFrame(() => {
      void renderCommanderCardToCanvas(canvas, config, { highlightBlock })
        .then(() => {
          if (!cancelled) setRenderError(null);
        })
        .catch((err) => {
          if (!cancelled) {
            setRenderError(
              err instanceof Error ? err.message : 'Falha ao renderizar a prévia do cartão.'
            );
          }
        });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(timer);
    };
  }, [config, highlightBlock]);

  return (
    <div className="relative w-full">
      <MaskReveal revealKey={revealKey} className="w-full">
        <canvas
          ref={canvasRef}
          width={ANIV_W_PX}
          height={ANIV_H_PX}
          className="w-full h-auto block select-none rounded-[2px] bg-white"
          aria-label="Prévia em tempo real do cartão de aniversário do Comandante de OM"
        />
      </MaskReveal>
      {renderError && (
        <div className="absolute inset-0 bg-black/75 flex items-center justify-center p-4 text-center">
          <p className="text-xs text-red-200 max-w-xs">{renderError}</p>
        </div>
      )}
    </div>
  );
};
