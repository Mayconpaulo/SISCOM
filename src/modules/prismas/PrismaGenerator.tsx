import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  Download,
  Image as ImageIcon,
  Minus,
  PencilLine,
  Plus,
  Printer,
  RotateCcw,
  Scissors,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  A4_HEIGHT_MM,
  A4_WIDTH_MM,
  clampPrismaFontPt,
  clampPrismaScale,
  computeFittedFontPt,
  computePrismaGridLayout,
  computePrismaLineOffsetsMm,
  DEFAULT_PRISMA_FONT_SETTINGS,
  DEFAULT_PRISMA_SCALE,
  generateA4PdfBlob,
  generateA4PngBlob,
  MAX_CUSTOM_FONT_PT,
  MAX_PRISMA_SCALE,
  MIN_CUSTOM_FONT_PT,
  MIN_PRISMA_SCALE,
  PRISMA_HEIGHT_MM,
  PRISMA_WIDTH_MM,
  scaleFromHeightMm,
  scaleFromWidthMm,
  STANDARD_FONT_PT,
  type PrismaData,
  type PrismaFontSettings,
} from './prismaPdf';
import { RanchoPrismaWorkspace } from './RanchoPrismaWorkspace';
import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
import { PinchZoomSheetFrame } from '../../shared/PinchZoomSheetFrame';
import { ProportionalDimensionSlider } from '../../shared/ProportionalDimensionSlider';
import {
  deliverPdfBlob,
  waitForNextPaint,
  type PdfDeliveryMode,
} from '../../shared/nativeShare';
import {
  WorkspaceSplitLayout,
  type TabletWorkspaceDrawer,
} from '../../shared/WorkspaceSplitLayout';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonIconButton,
  TabletRibbonRow,
  TabletRibbonSegment,
} from '../../shared/TabletRibbonPrimitives';
import {
  SiscomAlert,
  SiscomPreviewSheetTransition,
  SiscomProgressButton,
  SiscomRangeSlider,
  SiscomSegmentedTabs,
  SiscomSpinner,
} from '../../shared/ui';
import { logActivity } from '../../core/audit/activityLogger';

const DEFAULT_PRISMAS: PrismaData[] = [
  { nome: 'TEN NETO', funcao: 'CHEFE COMSOC' },
  { nome: 'CEL SANSEVERINO', funcao: 'ANTIGO COMANDANTE' },
];

const STORAGE_KEY = 'siscom_prisma_state_v1';
const MODE_STORAGE_KEY = 'siscom_prisma_mode_v1';

type PrismaMode = 'mesa' | 'rancho';

interface StoredPrismaState {
  count: number;
  prismas: PrismaData[];
  uppercase: boolean;
  fontSettings: PrismaFontSettings;
  scale: number;
}

function loadInitialMode(): PrismaMode {
  try {
    const raw = getSecureVaultItem(MODE_STORAGE_KEY);
    return raw === 'rancho' ? 'rancho' : 'mesa';
  } catch {
    return 'mesa';
  }
}

function ensurePrismaListLength(list: PrismaData[], needed: number): PrismaData[] {
  const next = list.map((p) => ({
    nome: typeof p?.nome === 'string' ? p.nome : '',
    funcao: typeof p?.funcao === 'string' ? p.funcao : '',
  }));
  while (next.length < needed) {
    const fallback = DEFAULT_PRISMAS[next.length];
    next.push(fallback ? { ...fallback } : { nome: '', funcao: '' });
  }
  return next;
}

function loadInitialPrismaState(): StoredPrismaState {
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    if (!raw) {
      return {
        count: 2,
        prismas: DEFAULT_PRISMAS.map((p) => ({ ...p })),
        uppercase: true,
        fontSettings: { ...DEFAULT_PRISMA_FONT_SETTINGS },
        scale: DEFAULT_PRISMA_SCALE,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredPrismaState>;
    const scale =
      typeof parsed.scale === 'number' ? clampPrismaScale(parsed.scale) : DEFAULT_PRISMA_SCALE;
    const layout = computePrismaGridLayout(
      typeof parsed.count === 'number' && parsed.count >= 1 ? parsed.count : 2,
      scale
    );
    const count = layout.effectiveCount;
    const rawList = Array.isArray(parsed.prismas) ? parsed.prismas : DEFAULT_PRISMAS;
    const prismas = ensurePrismaListLength(rawList, Math.max(2, count));
    const uppercase = typeof parsed.uppercase === 'boolean' ? parsed.uppercase : true;
    const fontSettings: PrismaFontSettings = {
      nomePt:
        typeof parsed.fontSettings?.nomePt === 'number'
          ? clampPrismaFontPt(parsed.fontSettings.nomePt)
          : STANDARD_FONT_PT,
      funcaoPt:
        typeof parsed.fontSettings?.funcaoPt === 'number'
          ? clampPrismaFontPt(parsed.fontSettings.funcaoPt)
          : STANDARD_FONT_PT,
    };
    return { count, prismas, uppercase, fontSettings, scale };
  } catch {
    return {
      count: 2,
      prismas: DEFAULT_PRISMAS.map((p) => ({ ...p })),
      uppercase: true,
      fontSettings: { ...DEFAULT_PRISMA_FONT_SETTINGS },
      scale: DEFAULT_PRISMA_SCALE,
    };
  }
}

interface PrismaSheetPreviewProps {
  count: number;
  prismas: PrismaData[];
  uppercase: boolean;
  fontSettings: PrismaFontSettings;
  scale: number;
}

const PrismaSheetPreview: React.FC<PrismaSheetPreviewProps> = ({
  count,
  prismas,
  uppercase,
  fontSettings,
  scale,
}) => {
  const layout = computePrismaGridLayout(count, scale);
  const { metrics } = layout;
  const viewBox = `0 0 ${A4_WIDTH_MM} ${A4_HEIGHT_MM}`;
  const offsetMm = 1.4;
  const tickMm = 3.2;

  return (
    <svg
      viewBox={viewBox}
      className="print-a4-sheet w-full h-auto bg-white block select-none"
      role="img"
      aria-label="Pré-visualização da folha A4 com prismas centralizados"
    >
      <rect x={0} y={0} width={A4_WIDTH_MM} height={A4_HEIGHT_MM} fill="#FFFFFF" />

      {layout.placed.map((unit) => {
        const item = prismas[unit.index] ?? { nome: '', funcao: '' };
        const rawNome = item.nome.trim();
        const rawFuncao = item.funcao.trim();
        const nome = uppercase ? rawNome.toUpperCase() : rawNome;
        const funcao = uppercase ? rawFuncao.toUpperCase() : rawFuncao;

        const nomePt = computeFittedFontPt(nome, '700', fontSettings.nomePt, metrics.scale);
        const funcaoPt = computeFittedFontPt(funcao, '400', fontSettings.funcaoPt, metrics.scale);
        const { nomeOffsetMm, funcaoOffsetMm } = computePrismaLineOffsetsMm(
          nomePt,
          funcaoPt,
          metrics.scale
        );

        const nomeMm = (nomePt * 25.4) / 72;
        const funcaoMm = (funcaoPt * 25.4) / 72;

        const renderFace = (faceTopY: number, rotated: boolean) => {
          const leftCrestX = unit.xMm + metrics.leftCrest.insetLeftMm;
          const leftCrestY = faceTopY + (metrics.faceHeightMm - metrics.leftCrest.heightMm) / 2;

          const rightCrestX =
            unit.xMm + metrics.widthMm - metrics.rightCrest.insetRightMm - metrics.rightCrest.widthMm;
          const rightCrestY = faceTopY + (metrics.faceHeightMm - metrics.rightCrest.heightMm) / 2;

          const textX = unit.xMm + metrics.textCenterXMm;
          const faceCenterY = faceTopY + metrics.faceHeightMm / 2;

          return (
            <g key={rotated ? 'top' : 'bottom'}>
              <image
                href={metrics.leftCrest.src}
                x={leftCrestX}
                y={leftCrestY}
                width={metrics.leftCrest.widthMm}
                height={metrics.leftCrest.heightMm}
                preserveAspectRatio="xMidYMid meet"
                transform={
                  rotated
                    ? `rotate(180 ${leftCrestX + metrics.leftCrest.widthMm / 2} ${leftCrestY + metrics.leftCrest.heightMm / 2})`
                    : undefined
                }
              />

              <image
                href={metrics.rightCrest.src}
                x={rightCrestX}
                y={rightCrestY}
                width={metrics.rightCrest.widthMm}
                height={metrics.rightCrest.heightMm}
                preserveAspectRatio="xMidYMid meet"
                transform={
                  rotated
                    ? `rotate(180 ${rightCrestX + metrics.rightCrest.widthMm / 2} ${rightCrestY + metrics.rightCrest.heightMm / 2})`
                    : undefined
                }
              />

              <g
                transform={rotated ? `rotate(180 ${textX} ${faceCenterY})` : undefined}
                style={{ fontFamily: '"Open Sans", Arial, sans-serif' }}
              >
                {nome && funcao ? (
                  <>
                    <text
                      x={textX}
                      y={faceCenterY + nomeOffsetMm}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#000000"
                      fontWeight={700}
                      fontSize={nomeMm}
                    >
                      {nome}
                    </text>
                    <text
                      x={textX}
                      y={faceCenterY + funcaoOffsetMm}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#000000"
                      fontWeight={400}
                      fontSize={funcaoMm}
                    >
                      {funcao}
                    </text>
                  </>
                ) : nome ? (
                  <text
                    x={textX}
                    y={faceCenterY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#000000"
                    fontWeight={700}
                    fontSize={nomeMm}
                  >
                    {nome}
                  </text>
                ) : funcao ? (
                  <text
                    x={textX}
                    y={faceCenterY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#000000"
                    fontWeight={400}
                    fontSize={funcaoMm}
                  >
                    {funcao}
                  </text>
                ) : null}
              </g>
            </g>
          );
        };

        return (
          <g key={`prisma-${unit.index}`}>
            {renderFace(unit.yMm, true)}
            {renderFace(unit.yMm + metrics.faceHeightMm, false)}

            <rect
              x={unit.xMm + metrics.borderMm / 2}
              y={unit.yMm + metrics.borderMm / 2}
              width={metrics.widthMm - metrics.borderMm}
              height={metrics.heightMm - metrics.borderMm}
              fill="none"
              stroke="#000000"
              strokeWidth={metrics.borderMm}
            />
          </g>
        );
      })}

      {/* External crop ticks for 1-cut separation */}
      {layout.effectiveCount > 1 && (
        <g stroke="#6B7280" strokeWidth={0.22}>
          {layout.verticalCutLinesMm.map((xMm, idx) => {
            const topEnd = Math.max(1.2, layout.blockYMm - offsetMm);
            const topStart = Math.max(0.6, topEnd - tickMm);
            const botStart = Math.min(A4_HEIGHT_MM - 1.2, layout.blockYMm + layout.blockHMm + offsetMm);
            const botEnd = Math.min(A4_HEIGHT_MM - 0.6, botStart + tickMm);
            return (
              <React.Fragment key={`vcut-${idx}`}>
                {topEnd > topStart + 0.5 && <line x1={xMm} y1={topStart} x2={xMm} y2={topEnd} />}
                {botEnd > botStart + 0.5 && <line x1={xMm} y1={botStart} x2={xMm} y2={botEnd} />}
              </React.Fragment>
            );
          })}
          {layout.horizontalCutLinesMm.map((yMm, idx) => {
            const leftEnd = Math.max(1.2, layout.blockXMm - offsetMm);
            const leftStart = Math.max(0.6, leftEnd - tickMm);
            const rightStart = Math.min(A4_WIDTH_MM - 1.2, layout.blockXMm + layout.blockWMm + offsetMm);
            const rightEnd = Math.min(A4_WIDTH_MM - 0.6, rightStart + tickMm);
            return (
              <React.Fragment key={`hcut-${idx}`}>
                {leftEnd > leftStart + 0.5 && <line x1={leftStart} y1={yMm} x2={leftEnd} y2={yMm} />}
                {rightEnd > rightStart + 0.5 && <line x1={rightStart} y1={yMm} x2={rightEnd} y2={yMm} />}
              </React.Fragment>
            );
          })}
        </g>
      )}
    </svg>
  );
};

interface FontSizeControlProps {
  id: string;
  label: string;
  sliderAriaLabel: string;
  value: number;
  defaultValue: number;
  onChange: (next: number) => void;
}

const FontSizeControl: React.FC<FontSizeControlProps> = ({
  id,
  label,
  sliderAriaLabel,
  value,
  defaultValue,
  onChange,
}) => {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commitDraft = () => {
    const parsed = Number(draft.replace(',', '.'));
    if (!draft.trim() || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = clampPrismaFontPt(parsed);
    onChange(clamped);
    setDraft(String(clamped));
  };

  return (
    <div className="siscom-liquid-subcard rounded-lg px-3 py-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-[#E4EAE6]">
          {label}
        </label>
        <div className="flex items-center gap-1">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={MIN_CUSTOM_FONT_PT}
            max={MAX_CUSTOM_FONT_PT}
            step={1}
            value={draft}
            onChange={(e) => {
              const raw = e.target.value;
              setDraft(raw);
              const parsed = Number(raw.replace(',', '.'));
              if (
                raw.trim() !== '' &&
                Number.isFinite(parsed) &&
                parsed >= MIN_CUSTOM_FONT_PT &&
                parsed <= MAX_CUSTOM_FONT_PT
              ) {
                onChange(clampPrismaFontPt(parsed));
              }
            }}
            onBlur={commitDraft}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitDraft();
              }
            }}
            className="siscom-input !w-16 !min-h-[30px] !py-1 !px-2 font-mono text-center text-xs"
          />
          <span className="font-mono text-[11px] text-[#83B499]">pt</span>
        </div>
      </div>
      <SiscomRangeSlider
        aria-label={sliderAriaLabel}
        scrubLabel={label}
        scrubValueLabel={`${value} pt`}
        min={MIN_CUSTOM_FONT_PT}
        max={MAX_CUSTOM_FONT_PT}
        step={1}
        value={value}
        defaultResetValue={defaultValue}
        onChange={(next) => onChange(next)}
      />
    </div>
  );
};

export interface PrismaGeneratorProps {
  externalDownloadSignal?: number;
}

const MIN_WIDTH_MM = Math.round(PRISMA_WIDTH_MM * MIN_PRISMA_SCALE * 10) / 10;
const MAX_WIDTH_MM = Math.round(PRISMA_WIDTH_MM * MAX_PRISMA_SCALE * 10) / 10;
const MIN_HEIGHT_MM = Math.round(PRISMA_HEIGHT_MM * MIN_PRISMA_SCALE * 10) / 10;
const MAX_HEIGHT_MM = Math.round(PRISMA_HEIGHT_MM * MAX_PRISMA_SCALE * 10) / 10;

export const PrismaGenerator: React.FC<PrismaGeneratorProps> = ({ externalDownloadSignal }) => {
  const [mode, setMode] = useState<PrismaMode>(() => loadInitialMode());
  const initial = useMemo(() => loadInitialPrismaState(), []);
  const [count, setCount] = useState<number>(initial.count);
  const [prismas, setPrismas] = useState<PrismaData[]>(initial.prismas);
  const [uppercase, setUppercase] = useState(initial.uppercase);
  const [fontSettings, setFontSettings] = useState<PrismaFontSettings>(initial.fontSettings);
  const [scale, setScale] = useState<number>(initial.scale);
  const [exporting, setExporting] = useState<'pdf' | 'share' | 'png' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fontsTick, setFontsTick] = useState(0);
  const [tabletDrawer, setTabletDrawer] = useState<'dimensoes' | 'itens' | null>(null);

  const handleModeChange = (nextMode: PrismaMode) => {
    setMode(nextMode);
    try {
      setSecureVaultItem(MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    try {
      setSecureVaultItem(
        STORAGE_KEY,
        JSON.stringify({ count, prismas, uppercase, fontSettings, scale })
      );
    } catch {
      // Ignore storage quota issues cleanly
    }
  }, [count, prismas, uppercase, fontSettings, scale]);

  useEffect(() => {
    const handlePurged = () => {
      setCount(2);
      setPrismas(DEFAULT_PRISMAS.map((p) => ({ ...p })));
      setUppercase(true);
      setFontSettings({ ...DEFAULT_PRISMA_FONT_SETTINGS });
      setScale(DEFAULT_PRISMA_SCALE);
      setNotice(null);
    };
    window.addEventListener('siscom:vault-purged', handlePurged);
    return () => window.removeEventListener('siscom:vault-purged', handlePurged);
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.ready.then(() => {
        if (active) setFontsTick((t) => t + 1);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  const layout = useMemo(() => computePrismaGridLayout(count, scale), [count, scale]);
  const currentWidthMm = Math.round(layout.metrics.widthMm * 10) / 10;
  const currentHeightMm = Math.round(layout.metrics.heightMm * 10) / 10;

  const applyCount = (nextRaw: number) => {
    const clamped = Math.max(1, Math.min(layout.maxPerPage, Math.floor(nextRaw) || 1));
    setCount(clamped);
    setPrismas((prev) => ensurePrismaListLength(prev, clamped));
  };

  const applyScale = (nextScale: number) => {
    const clampedScale = clampPrismaScale(nextScale);
    setScale(clampedScale);
    const nextLayout = computePrismaGridLayout(count, clampedScale);
    if (count > nextLayout.maxPerPage) {
      setCount(nextLayout.maxPerPage);
    }
  };

  const updatePrisma = (index: number, field: keyof PrismaData, value: string) => {
    setPrismas((prev) => {
      const next = ensurePrismaListLength(prev, index + 1);
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const sizeDiagnostics = useMemo(() => {
    void fontsTick;
    return layout.placed.map((unit) => {
      const p = prismas[unit.index] ?? { nome: '', funcao: '' };
      const n = uppercase ? p.nome.trim().toUpperCase() : p.nome.trim();
      const f = uppercase ? p.funcao.trim().toUpperCase() : p.funcao.trim();
      const nomePt = computeFittedFontPt(n, '700', fontSettings.nomePt, layout.metrics.scale);
      const funcaoPt = computeFittedFontPt(f, '400', fontSettings.funcaoPt, layout.metrics.scale);
      return {
        nomePt,
        funcaoPt,
        sameSize: nomePt === funcaoPt,
      };
    });
  }, [layout, prismas, uppercase, fontSettings, fontsTick]);

  const isCustomFontSize =
    fontSettings.nomePt !== STANDARD_FONT_PT || fontSettings.funcaoPt !== STANDARD_FONT_PT;
  const isCustomScale = Math.abs(scale - DEFAULT_PRISMA_SCALE) > 0.005;

  const updateFontPt = (field: keyof PrismaFontSettings, rawValue: number) => {
    if (!Number.isFinite(rawValue)) return;
    setFontSettings((prev) => ({
      ...prev,
      [field]: clampPrismaFontPt(rawValue),
    }));
  };

  const handleExportPdf = async (delivery: PdfDeliveryMode = 'download') => {
    setExporting(delivery === 'share' ? 'share' : 'pdf');
    setNotice(null);
    try {
      if (delivery === 'download') {
        await waitForNextPaint();
      }
      const blob = await generateA4PdfBlob(
        layout.effectiveCount,
        prismas,
        uppercase,
        fontSettings,
        scale
      );
      const filename = `prismas-a4-${layout.effectiveCount}x.pdf`;
      const result = await deliverPdfBlob(
        blob,
        filename,
        delivery,
        `Prismas (${layout.effectiveCount}x)`
      );
      if (result === 'fallback-downloaded') {
        setNotice('PDF baixado (compartilhamento nativo indisponível neste navegador).');
      }
      if (result !== 'cancelled') {
        void logActivity({
          module: 'prismas',
          action: 'export_pdf',
          summary: `${delivery === 'share' ? 'Compartilhou' : 'Exportou'} PDF de ${layout.effectiveCount} prisma(s)`,
        });
      }
      return result;
    } catch {
      setNotice('Erro ao gerar PDF.');
      return false;
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPdf = () => handleExportPdf('download');
  const handleSharePdf = () => handleExportPdf('share');

  useEffect(() => {
    if (mode === 'mesa' && externalDownloadSignal && externalDownloadSignal > 0) {
      void handleDownloadPdf();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDownloadSignal, mode]);

  const handleDownloadPng = async () => {
    setExporting('png');
    setNotice(null);
    try {
      await waitForNextPaint();
      const blob = await generateA4PngBlob(
        layout.effectiveCount,
        prismas,
        uppercase,
        fontSettings,
        scale
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prismas-a4-${layout.effectiveCount}x.png`;
      a.click();
      URL.revokeObjectURL(url);
      void logActivity({
        module: 'prismas',
        action: 'export_png',
        summary: `Exportou PNG de ${layout.effectiveCount} prisma(s)`,
      });
      return true;
    } catch {
      setNotice('Erro ao gerar PNG.');
      return false;
    } finally {
      setExporting(null);
    }
  };

  const handlePrint = () => {
    setNotice(null);
    void logActivity({
      module: 'prismas',
      action: 'print',
      summary: `Imprimiu ${layout.effectiveCount} prisma(s)`,
    });
    window.print();
  };

  const toggleTabletDrawer = (key: 'dimensoes' | 'itens') => {
    setTabletDrawer((prev) => (prev === key ? null : key));
  };

  const activeTabletDrawer: TabletWorkspaceDrawer | null = useMemo(() => {
    if (!tabletDrawer) return null;

    if (tabletDrawer === 'dimensoes') {
      return {
        title: 'Tamanho Proporcional do Prisma',
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        headerAction: isCustomScale ? (
          <button
            type="button"
            onClick={() => applyScale(DEFAULT_PRISMA_SCALE)}
            className="inline-flex items-center gap-1 text-[11px] font-mono text-[#83B499] hover:text-[#F4E6C4] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            100%
          </button>
        ) : undefined,
        content: (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="siscom-field-label !text-[11px]">Largura (mm)</label>
                <input
                  type="number"
                  min={MIN_WIDTH_MM}
                  max={MAX_WIDTH_MM}
                  step={1}
                  value={currentWidthMm}
                  onChange={(e) => applyScale(scaleFromWidthMm(Number(e.target.value)))}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="siscom-field-label !text-[11px]">Altura (mm)</label>
                <input
                  type="number"
                  min={MIN_HEIGHT_MM}
                  max={MAX_HEIGHT_MM}
                  step={1}
                  value={currentHeightMm}
                  onChange={(e) => applyScale(scaleFromHeightMm(Number(e.target.value)))}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="siscom-field-label !text-[11px]">
                  Por folha (máx {layout.maxPerPage})
                </label>
                <input
                  type="number"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectiveCount}
                  onChange={(e) => applyCount(Number(e.target.value))}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <ProportionalDimensionSlider
              compact
              width={currentWidthMm}
              height={currentHeightMm}
              minWidth={MIN_WIDTH_MM}
              maxWidth={MAX_WIDTH_MM}
              minHeight={MIN_HEIGHT_MM}
              maxHeight={MAX_HEIGHT_MM}
              referenceWidth={PRISMA_WIDTH_MM}
              precision={0.5}
              onChange={(nextW) => applyScale(scaleFromWidthMm(nextW))}
            />
          </div>
        ),
      };
    }

    return {
      title: `Prismas (${layout.effectiveCount})`,
      anchor: 'bottom',
      onClose: () => setTabletDrawer(null),
      content: (
        <div className="max-h-60 overflow-y-auto space-y-3 pr-1">
          {layout.placed.map((unit) => {
            const p = prismas[unit.index] ?? { nome: '', funcao: '' };
            return (
              <div key={`tablet-p-${unit.index}`} className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="siscom-field-label !text-[11px]">
                    Prisma {unit.index + 1} — Nome
                  </label>
                  <input
                    type="text"
                    value={p.nome}
                    onChange={(e) => updatePrisma(unit.index, 'nome', e.target.value)}
                    placeholder="TEN NETO"
                    className="siscom-input !py-1.5 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="siscom-field-label !text-[11px]">Função</label>
                  <input
                    type="text"
                    value={p.funcao}
                    onChange={(e) => updatePrisma(unit.index, 'funcao', e.target.value)}
                    placeholder="CHEFE COMSOC"
                    className="siscom-input !py-1.5 text-xs"
                  />
                </div>
              </div>
            );
          })}
        </div>
      ),
    };
  }, [tabletDrawer, isCustomScale, currentWidthMm, currentHeightMm, layout, prismas]);

  if (mode === 'rancho') {
    return (
      <RanchoPrismaWorkspace
        mode={mode}
        onModeChange={handleModeChange}
        externalDownloadSignal={externalDownloadSignal}
      />
    );
  }

  return (
    <WorkspaceSplitLayout
      sidebarWidthClass="lg:w-[295px] xl:w-[320px]"
      rightSidebarWidthClass="lg:w-[295px] xl:w-[325px]"
      tabletDrawer={activeTabletDrawer}
      tabletTopBar={
        <TabletRibbonRow className="justify-between">
          <TabletRibbonGroup>
            <TabletRibbonSegment
              layoutId="tablet-prisma-mode-tabs"
              ariaLabel="Tipo de prisma"
              value={mode}
              onChange={(val) => handleModeChange(val as PrismaMode)}
              options={[
                { value: 'mesa', label: 'Mesa' },
                { value: 'rancho', label: 'Rancho' },
              ]}
            />
            {notice && (
              <button
                type="button"
                onClick={() => setNotice(null)}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border whitespace-nowrap cursor-pointer ${
                  notice.startsWith('Erro')
                    ? 'bg-red-950/60 border-red-400/35 text-red-200'
                    : 'bg-[#2D5A43]/40 border-[#8AC0A3]/35 text-[#D8F0E2]'
                }`}
              >
                {notice}
              </button>
            )}
          </TabletRibbonGroup>

          <TabletRibbonGroup>
            <TabletRibbonButton
              variant="primary"
              disabled={exporting !== null}
              onClick={handleDownloadPdf}
              icon={
                exporting === 'pdf' ? (
                  <SiscomSpinner className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )
              }
            >
              {exporting === 'pdf' ? 'Gerando...' : 'PDF'}
            </TabletRibbonButton>
            <TabletRibbonButton
              disabled={exporting !== null}
              onClick={handleSharePdf}
              icon={
                exporting === 'share' ? (
                  <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 text-[#E5C17B]" />
                )
              }
            >
              {exporting === 'share' ? 'Preparando...' : 'Compartilhar'}
            </TabletRibbonButton>
            <TabletRibbonButton
              disabled={exporting !== null}
              onClick={handleDownloadPng}
              icon={
                exporting === 'png' ? (
                  <SiscomSpinner className="w-3.5 h-3.5" tone="olive" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-[#83B499]" />
                )
              }
            >
              PNG
            </TabletRibbonButton>
            <TabletRibbonButton
              onClick={handlePrint}
              icon={<Printer className="w-3.5 h-3.5 text-[#83B499]" />}
            >
              Imprimir
            </TabletRibbonButton>
          </TabletRibbonGroup>
        </TabletRibbonRow>
      }
      tabletBottomBar={
        <TabletRibbonRow>
          <TabletRibbonGroup>
            <TabletRibbonButton
              chevron
              open={tabletDrawer === 'dimensoes'}
              onClick={() => toggleTabletDrawer('dimensoes')}
              icon={<SlidersHorizontal className="w-3.5 h-3.5 text-[#E5C17B]" />}
              badge={`${Math.round(scale * 100)}%`}
            >
              Tamanho
            </TabletRibbonButton>

            <TabletRibbonButton
              chevron
              open={tabletDrawer === 'itens'}
              onClick={() => toggleTabletDrawer('itens')}
              icon={<PencilLine className="w-3.5 h-3.5 text-[#E5C17B]" />}
              badge={`${layout.effectiveCount}x`}
            >
              Prismas
            </TabletRibbonButton>
          </TabletRibbonGroup>

          <TabletRibbonDivider />

          <TabletRibbonGroup>
            <TabletRibbonButton
              variant={uppercase ? 'active' : 'default'}
              onClick={() => setUppercase((prev) => !prev)}
            >
              AA Maiúsculas
            </TabletRibbonButton>
          </TabletRibbonGroup>

          <TabletRibbonDivider />

          <TabletRibbonGroup>
            <div className="inline-flex items-center gap-1 bg-black/35 border border-white/[0.11] rounded-xl px-2 py-1 shrink-0">
              <span className="text-[11px] font-medium text-[#A2B1A8] px-1">Nome</span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Diminuir tamanho do nome"
                disabled={fontSettings.nomePt <= MIN_CUSTOM_FONT_PT}
                onClick={() => updateFontPt('nomePt', fontSettings.nomePt - 1)}
              >
                <Minus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
              <span className="font-mono text-xs text-[#F4E6C4] w-11 text-center">
                {fontSettings.nomePt}pt
              </span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Aumentar tamanho do nome"
                disabled={fontSettings.nomePt >= MAX_CUSTOM_FONT_PT}
                onClick={() => updateFontPt('nomePt', fontSettings.nomePt + 1)}
              >
                <Plus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
            </div>

            <div className="inline-flex items-center gap-1 bg-black/35 border border-white/[0.11] rounded-xl px-2 py-1 shrink-0">
              <span className="text-[11px] font-medium text-[#A2B1A8] px-1">Função</span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Diminuir tamanho da função"
                disabled={fontSettings.funcaoPt <= MIN_CUSTOM_FONT_PT}
                onClick={() => updateFontPt('funcaoPt', fontSettings.funcaoPt - 1)}
              >
                <Minus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
              <span className="font-mono text-xs text-[#F4E6C4] w-11 text-center">
                {fontSettings.funcaoPt}pt
              </span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Aumentar tamanho da função"
                disabled={fontSettings.funcaoPt >= MAX_CUSTOM_FONT_PT}
                onClick={() => updateFontPt('funcaoPt', fontSettings.funcaoPt + 1)}
              >
                <Plus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
            </div>

            {isCustomFontSize && (
              <TabletRibbonButton
                onClick={() => setFontSettings({ ...DEFAULT_PRISMA_FONT_SETTINGS })}
                icon={<RotateCcw className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                {STANDARD_FONT_PT}pt
              </TabletRibbonButton>
            )}
          </TabletRibbonGroup>
        </TabletRibbonRow>
      }
      sidebar={
        <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
          {/* Mode Switcher */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label">Tipo de Prisma</span>
              <span className="font-mono text-[10px] text-[#E5C17B]">A4 210×297mm</span>
            </div>
            <SiscomSegmentedTabs
              layoutId="prisma-mode-tabs"
              ariaLabel="Tipo de prisma"
              value={mode}
              onChange={(val) => handleModeChange(val as PrismaMode)}
              options={[
                { value: 'mesa', label: 'Mesa / Autoridade' },
                { value: 'rancho', label: 'Rancho' },
              ]}
            />
          </div>

          {/* Proportional Whole-Prisma Dimensions */}
          <div className="pt-4 border-t border-white/8 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label">Tamanho do Prisma</span>
              {isCustomScale && (
                <button
                  type="button"
                  onClick={() => applyScale(DEFAULT_PRISMA_SCALE)}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#83B499] hover:text-[#F4E6C4] transition-colors cursor-pointer"
                  title="Restaurar tamanho padrão (153,8 × 102,5 mm)"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>100%</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label htmlFor="prisma-width-mm" className="siscom-field-label !text-[11px]">
                  Largura (mm)
                </label>
                <input
                  id="prisma-width-mm"
                  type="number"
                  min={MIN_WIDTH_MM}
                  max={MAX_WIDTH_MM}
                  step={1}
                  value={currentWidthMm}
                  onChange={(e) => applyScale(scaleFromWidthMm(Number(e.target.value)))}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="prisma-height-mm" className="siscom-field-label !text-[11px]">
                  Altura (mm)
                </label>
                <input
                  id="prisma-height-mm"
                  type="number"
                  min={MIN_HEIGHT_MM}
                  max={MAX_HEIGHT_MM}
                  step={1}
                  value={currentHeightMm}
                  onChange={(e) => applyScale(scaleFromHeightMm(Number(e.target.value)))}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
            </div>

            <ProportionalDimensionSlider
              width={currentWidthMm}
              height={currentHeightMm}
              minWidth={MIN_WIDTH_MM}
              maxWidth={MAX_WIDTH_MM}
              minHeight={MIN_HEIGHT_MM}
              maxHeight={MAX_HEIGHT_MM}
              referenceWidth={PRISMA_WIDTH_MM}
              precision={0.5}
              ariaLabel="Redimensionar proporcionalmente todo o prisma"
              onChange={(nextW) => applyScale(scaleFromWidthMm(nextW))}
            />

            <p className="text-[11px] text-[#98A89F]">
              Brasões, borda e texto escalam proporcionalmente juntos.
            </p>
          </div>

          {/* Dynamic Quantity per Page */}
          <div className="pt-4 border-t border-white/8 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label">Quantidade por folha</span>
              <button
                type="button"
                onClick={() => applyCount(layout.maxPerPage)}
                className="font-mono text-[11px] text-[#E5C17B] hover:underline cursor-pointer"
              >
                Máx: {layout.maxPerPage}
              </button>
            </div>

            {layout.maxPerPage <= 2 ? (
              <SiscomSegmentedTabs
                layoutId="prisma-count-tabs"
                ariaLabel="Quantidade de prismas por folha"
                value={String(layout.effectiveCount) as '1' | '2'}
                onChange={(val) => applyCount(Number(val))}
                options={
                  layout.maxPerPage === 1
                    ? [{ value: '1', label: '1 Prisma' }]
                    : [
                        { value: '1', label: '1 Prisma' },
                        { value: '2', label: '2 Prismas' },
                      ]
                }
              />
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Diminuir quantidade por folha"
                  disabled={layout.effectiveCount <= 1}
                  onClick={() => applyCount(layout.effectiveCount - 1)}
                  className="siscom-btn siscom-btn-secondary !px-2.5 !min-h-[36px] disabled:opacity-40"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectiveCount}
                  onChange={(e) => applyCount(Number(e.target.value))}
                  aria-label="Quantidade de prismas por folha"
                  className="siscom-input !py-1.5 text-center font-mono text-sm flex-1"
                />
                <button
                  type="button"
                  aria-label="Aumentar quantidade por folha"
                  disabled={layout.effectiveCount >= layout.maxPerPage}
                  onClick={() => applyCount(layout.effectiveCount + 1)}
                  className="siscom-btn siscom-btn-secondary !px-2.5 !min-h-[36px] disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="siscom-liquid-subcard rounded-lg px-3 py-2 flex items-center justify-between text-[11px] text-[#C8D6CE]">
              <span className="inline-flex items-center gap-1.5">
                <Scissors className="w-3 h-3 text-[#83B499]" />
                Corte único alinhado
              </span>
              <span className="font-mono text-[#F4E6C4]">
                {layout.cols} col × {layout.rows} lin
              </span>
            </div>
          </div>

          {/* Export / Print Actions */}
          <div className="pt-4 border-t border-white/8 space-y-2.5">
            <span className="siscom-field-label">Exportar</span>
            <div className="grid grid-cols-2 gap-2">
              <SiscomProgressButton
                type="button"
                actionKind="pdf"
                loading={exporting === 'pdf'}
                disabled={exporting !== null && exporting !== 'pdf'}
                onClick={handleDownloadPdf}
                icon={<Download className="w-3.5 h-3.5" />}
                label="Baixar PDF"
                loadingLabel="Gerando..."
                doneLabel="PDF pronto"
                className="siscom-btn siscom-btn-primary text-xs"
              />

              <SiscomProgressButton
                type="button"
                actionKind="export"
                loading={exporting === 'share'}
                disabled={exporting !== null && exporting !== 'share'}
                onClick={handleSharePdf}
                icon={<Share2 className="w-3.5 h-3.5" />}
                label="Compartilhar"
                loadingLabel="Abrindo..."
                doneLabel="Pronto"
                className="siscom-btn siscom-btn-gold text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <SiscomProgressButton
                type="button"
                actionKind="export"
                loading={exporting === 'png'}
                disabled={exporting !== null && exporting !== 'png'}
                onClick={handleDownloadPng}
                icon={<ImageIcon className="w-3.5 h-3.5 text-[#83B499]" />}
                label="PNG"
                loadingLabel="Gerando..."
                doneLabel="Pronto"
                className="siscom-btn siscom-btn-secondary text-xs"
              />

              <SiscomProgressButton
                type="button"
                actionKind="print"
                onClick={handlePrint}
                icon={<Printer className="w-3.5 h-3.5 text-[#83B499]" />}
                label="Imprimir"
                doneLabel="Imprimindo"
                className="siscom-btn siscom-btn-secondary text-xs"
              />
            </div>
          </div>

          <AnimatePresence>
            {notice && (
              <SiscomAlert
                tone={notice.startsWith('Erro') ? 'error' : 'success'}
                onDismiss={() => setNotice(null)}
              >
                {notice}
              </SiscomAlert>
            )}
          </AnimatePresence>
        </div>
      }
      rightSidebar={
        <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
          {/* Uppercase & Font Size options */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label">Texto e Estilo</span>
              {isCustomFontSize && (
                <button
                  type="button"
                  onClick={() => setFontSettings({ ...DEFAULT_PRISMA_FONT_SETTINGS })}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#83B499] hover:text-[#F4E6C4] transition-colors cursor-pointer"
                  title="Restaurar 20 pt"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{STANDARD_FONT_PT} pt</span>
                </button>
              )}
            </div>
            <label
              htmlFor="uppercase-toggle"
              className="siscom-liquid-subcard rounded-lg px-3 min-h-[42px] flex items-center justify-between gap-3 cursor-pointer select-none"
            >
              <span className="text-xs font-medium text-[#E4EAE6]">Sempre maiúsculas</span>
              <input
                id="uppercase-toggle"
                type="checkbox"
                checked={uppercase}
                onChange={(e) => setUppercase(e.target.checked)}
                className="h-4 w-4 accent-[#2D5A43] rounded cursor-pointer"
              />
            </label>

            <FontSizeControl
              id="prisma-font-nome"
              label="Tamanho do Nome"
              sliderAriaLabel="Tamanho da fonte do nome"
              value={fontSettings.nomePt}
              defaultValue={DEFAULT_PRISMA_FONT_SETTINGS.nomePt}
              onChange={(next) => updateFontPt('nomePt', next)}
            />

            <FontSizeControl
              id="prisma-font-funcao"
              label="Tamanho da Função"
              sliderAriaLabel="Tamanho da fonte da função"
              value={fontSettings.funcaoPt}
              defaultValue={DEFAULT_PRISMA_FONT_SETTINGS.funcaoPt}
              onChange={(next) => updateFontPt('funcaoPt', next)}
            />
          </div>

          {/* Dynamic Prisma Inputs for all placed prismas */}
          <div className="space-y-4">
            {layout.placed.map((unit, diagIdx) => {
              const item = prismas[unit.index] ?? { nome: '', funcao: '' };
              const diag = sizeDiagnostics[diagIdx];
              return (
                <div
                  key={`prisma-input-${unit.index}`}
                  className="space-y-3 pt-4 border-t border-white/8"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-display font-semibold text-[#F4E6C4]">
                      {layout.effectiveCount === 1 ? 'Prisma' : `Prisma ${unit.index + 1}`}
                    </span>
                    <span className="font-mono text-[11px] text-[#83B499]">
                      {diag
                        ? diag.sameSize
                          ? `${diag.nomePt} pt`
                          : `${diag.nomePt} / ${diag.funcaoPt} pt`
                        : `${fontSettings.nomePt} pt`}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor={`p${unit.index + 1}-nome`} className="siscom-field-label">
                      Nome
                    </label>
                    <input
                      id={`p${unit.index + 1}-nome`}
                      type="text"
                      value={item.nome}
                      onChange={(e) => updatePrisma(unit.index, 'nome', e.target.value)}
                      placeholder={unit.index === 0 ? 'TEN NETO' : 'CEL SANSEVERINO'}
                      className="siscom-input"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor={`p${unit.index + 1}-funcao`} className="siscom-field-label">
                      Função
                    </label>
                    <input
                      id={`p${unit.index + 1}-funcao`}
                      type="text"
                      value={item.funcao}
                      onChange={(e) => updatePrisma(unit.index, 'funcao', e.target.value)}
                      placeholder={unit.index === 0 ? 'CHEFE COMSOC' : 'ANTIGO COMANDANTE'}
                      className="siscom-input"
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      }
    >
      <div className="w-full min-h-full flex flex-col items-center print-wrapper">
        <PinchZoomSheetFrame
          maxWidthClass="max-w-[620px]"
          className="rounded-lg border border-white/15 shadow-2xl bg-white"
        >
          <SiscomPreviewSheetTransition transitionKey={layout.effectiveCount} className="w-full">
            <div className="print-page-item w-full bg-white">
              <PrismaSheetPreview
                count={layout.effectiveCount}
                prismas={prismas}
                uppercase={uppercase}
                fontSettings={fontSettings}
                scale={scale}
              />
            </div>
          </SiscomPreviewSheetTransition>
        </PinchZoomSheetFrame>
      </div>
    </WorkspaceSplitLayout>
  );
};
