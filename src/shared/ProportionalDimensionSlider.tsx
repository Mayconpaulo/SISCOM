import React, { useMemo, useRef } from 'react';
import { Maximize2 } from 'lucide-react';
import { SiscomRangeSlider } from './ui';

export interface ProportionalDimensionSliderProps {
  width: number;
  height: number;
  minWidth: number;
  maxWidth: number;
  minHeight: number;
  maxHeight: number;
  /** Optional default/reference width used to calculate the displayed percentage (defaults to anchored width) */
  referenceWidth?: number;
  /** Rounding precision for emitted dimensions (1 = integers, 0.5 = half-mm, 0.1 = tenths). Defaults to 1. */
  precision?: number;
  /** Optional unit label (defaults to "mm") */
  unit?: string;
  /** Optional aria-label */
  ariaLabel?: string;
  /** Compact styling for tablet drawers */
  compact?: boolean;
  onChange: (nextWidth: number, nextHeight: number) => void;
}

function roundToPrecision(value: number, precision: number): number {
  if (precision <= 0) return value;
  const inv = 1 / precision;
  return Math.round(value * inv) / inv;
}

export const ProportionalDimensionSlider: React.FC<ProportionalDimensionSliderProps> = ({
  width,
  height,
  minWidth,
  maxWidth,
  minHeight,
  maxHeight,
  referenceWidth,
  precision = 1,
  unit = 'mm',
  ariaLabel = 'Redimensionar proporcionalmente largura e altura',
  compact = false,
  onChange,
}) => {
  const safeW = Number.isFinite(width) && width > 0 ? width : Math.max(1, minWidth);
  const safeH = Number.isFinite(height) && height > 0 ? height : Math.max(1, minHeight);

  // Anchor the current aspect ratio across slider drags so rounding never drifts the ratio.
  // Automatically re-anchors whenever width or height is edited outside the slider.
  const anchorRef = useRef<{ w: number; h: number }>({ w: safeW, h: safeH });
  const lastEmittedRef = useRef<{ w: number; h: number } | null>(null);

  const emitted = lastEmittedRef.current;
  const matchesEmitted =
    emitted !== null &&
    Math.abs(emitted.w - safeW) < 0.001 &&
    Math.abs(emitted.h - safeH) < 0.001;

  if (!matchesEmitted) {
    anchorRef.current = { w: safeW, h: safeH };
  }

  const ratio = anchorRef.current.w / Math.max(0.001, anchorRef.current.h);

  const { feasibleMinW, feasibleMaxW } = useMemo(() => {
    const minW = Math.max(minWidth, minHeight * ratio);
    const maxW = Math.min(maxWidth, maxHeight * ratio);
    if (maxW < minW) {
      return { feasibleMinW: safeW, feasibleMaxW: safeW };
    }
    return { feasibleMinW: minW, feasibleMaxW: maxW };
  }, [minWidth, maxWidth, minHeight, maxHeight, ratio, safeW]);

  const clampedCurrentW = Math.min(feasibleMaxW, Math.max(feasibleMinW, safeW));
  const denom = referenceWidth && referenceWidth > 0 ? referenceWidth : anchorRef.current.w;
  const percent = Math.round((safeW / Math.max(0.001, denom)) * 100);
  const disabled = feasibleMaxW - feasibleMinW < 0.05;

  const handleSliderChange = (rawVal: number) => {
    if (!Number.isFinite(rawVal)) return;
    const boundedW = Math.min(feasibleMaxW, Math.max(feasibleMinW, rawVal));
    const rawH = boundedW / ratio;
    let nextW = roundToPrecision(boundedW, precision);
    let nextH = roundToPrecision(rawH, precision);

    // Ensure rounded values stay strictly within min/max constraints
    nextW = Math.min(maxWidth, Math.max(minWidth, nextW));
    nextH = Math.min(maxHeight, Math.max(minHeight, nextH));

    lastEmittedRef.current = { w: nextW, h: nextH };
    onChange(nextW, nextH);
  };

  const formatDim = (v: number) =>
    precision < 1 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v));

  return (
    <div
      className={
        compact
          ? 'rounded-lg bg-white/[0.03] border border-white/[0.08] px-2.5 py-2 space-y-1.5'
          : 'siscom-liquid-subcard rounded-lg px-3 py-2 space-y-1.5'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#C8D6CE]">
          <Maximize2 className="w-3 h-3 text-[#83B499] shrink-0" />
          <span>Escala proporcional</span>
        </span>
        <span className="font-mono text-[11px] text-[#F4E6C4] tabular-nums">
          {percent}%{' '}
          <span className="text-[#83B499]">
            ({formatDim(safeW)}×{formatDim(safeH)} {unit})
          </span>
        </span>
      </div>
      <SiscomRangeSlider
        aria-label={ariaLabel}
        scrubLabel="Escala proporcional"
        scrubValueLabel={`${percent}% (${formatDim(safeW)}×${formatDim(safeH)} ${unit})`}
        disabled={disabled}
        min={feasibleMinW}
        max={feasibleMaxW}
        step={Math.min(precision, 0.5)}
        value={clampedCurrentW}
        defaultResetValue={Math.min(feasibleMaxW, Math.max(feasibleMinW, denom))}
        onChange={(next) => handleSliderChange(next)}
        className="disabled:opacity-40"
      />
    </div>
  );
};
