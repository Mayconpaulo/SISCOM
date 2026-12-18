import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileUp,
  Image as ImageIcon,
  ListPlus,
  Minus,
  PencilLine,
  Plus,
  Printer,
  RotateCcw,
  Scissors,
  Share2,
  SlidersHorizontal,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import {
  clampRanchoFontPt,
  clampRanchoHeightMm,
  clampRanchoWidthMm,
  computeRanchoLayout,
  computeRanchoTextLayout,
  DEFAULT_RANCHO_FONT_PT,
  DEFAULT_RANCHO_HEIGHT_MM,
  DEFAULT_RANCHO_ITEMS,
  DEFAULT_RANCHO_WIDTH_MM,
  extractRanchoItemsFromFile,
  generateRanchoPdfBlob,
  generateRanchoPngBlob,
  getRanchoFaceMetrics,
  MAX_RANCHO_FONT_PT,
  MAX_RANCHO_HEIGHT_MM,
  MAX_RANCHO_WIDTH_MM,
  MIN_RANCHO_FONT_PT,
  MIN_RANCHO_HEIGHT_MM,
  MIN_RANCHO_WIDTH_MM,
  parseRanchoMenuText,
  RANCHO_A4_H_MM,
  RANCHO_A4_W_MM,
  RANCHO_FONT_FAMILY,
  RANCHO_ORNAMENT_SRC,
  type RanchoConfig,
  type RanchoItem,
  type RanchoPageLayout,
} from './ranchoPdf';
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
import { FileDropOverlay, useWindowFileDrop } from '../../shared/useWindowFileDrop';
import {
  SiscomAlert,
  SiscomHoldConfirmButton,
  SiscomPreviewSheetTransition,
  SiscomProgressButton,
  SiscomRangeSlider,
  SiscomSegmentedTabs,
  SiscomSpinner,
} from '../../shared/ui';
import { useUndoToast } from '../../shared/UndoToastContext';
import { logActivity } from '../../core/audit/activityLogger';

const RANCHO_STORAGE_KEY = 'siscom_prisma_rancho_v1';

function createRanchoItem(label: string): RanchoItem {
  return {
    id: `rancho-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    label,
  };
}

function getDefaultRanchoConfig(): RanchoConfig {
  return {
    widthMm: DEFAULT_RANCHO_WIDTH_MM,
    heightMm: DEFAULT_RANCHO_HEIGHT_MM,
    perPage: 16,
    fontSizePt: DEFAULT_RANCHO_FONT_PT,
    autoFitFont: true,
    uppercase: false,
    showCutMarks: true,
    showFoldLine: false,
    items: DEFAULT_RANCHO_ITEMS.map((item) => ({ ...item })),
  };
}

function loadInitialRanchoConfig(): RanchoConfig {
  const fallback = getDefaultRanchoConfig();
  try {
    const raw = getSecureVaultItem(RANCHO_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<RanchoConfig>;
    const items = Array.isArray(parsed.items)
      ? parsed.items
          .filter((item): item is RanchoItem => Boolean(item && typeof item.label === 'string'))
          .map((item, idx) => ({
            id: typeof item.id === 'string' && item.id ? item.id : `rancho-init-${idx}`,
            label: item.label,
          }))
      : fallback.items;

    return {
      widthMm:
        typeof parsed.widthMm === 'number'
          ? clampRanchoWidthMm(parsed.widthMm)
          : fallback.widthMm,
      heightMm:
        typeof parsed.heightMm === 'number'
          ? clampRanchoHeightMm(parsed.heightMm)
          : fallback.heightMm,
      perPage:
        typeof parsed.perPage === 'number' && parsed.perPage >= 1
          ? Math.floor(parsed.perPage)
          : fallback.perPage,
      fontSizePt:
        typeof parsed.fontSizePt === 'number'
          ? clampRanchoFontPt(parsed.fontSizePt)
          : fallback.fontSizePt,
      autoFitFont: typeof parsed.autoFitFont === 'boolean' ? parsed.autoFitFont : true,
      uppercase: typeof parsed.uppercase === 'boolean' ? parsed.uppercase : false,
      showCutMarks: typeof parsed.showCutMarks === 'boolean' ? parsed.showCutMarks : true,
      showFoldLine: typeof parsed.showFoldLine === 'boolean' ? parsed.showFoldLine : false,
      items: items.length > 0 ? items : fallback.items,
    };
  } catch {
    return fallback;
  }
}

interface RanchoSheetSvgProps {
  config: RanchoConfig;
  page: RanchoPageLayout;
}

const RanchoSheetSvg: React.FC<RanchoSheetSvgProps> = ({ config, page }) => {
  const face = getRanchoFaceMetrics(config.widthMm, config.heightMm);
  const offsetMm = 1.2;
  const tickMm = 3.0;

  return (
    <svg
      viewBox={`0 0 ${RANCHO_A4_W_MM} ${RANCHO_A4_H_MM}`}
      className="print-a4-sheet w-full h-auto bg-white block select-none"
      role="img"
      aria-label={`Folha A4 ${page.pageIndex + 1} de prismas de rancho`}
    >
      <rect x={0} y={0} width={RANCHO_A4_W_MM} height={RANCHO_A4_H_MM} fill="#FFFFFF" />

      {page.units.map((unit) => {
        const faceH = unit.heightMm / 2;
        const rawLabel = unit.item.label.trim();
        const displayLabel = config.uppercase ? rawLabel.toUpperCase() : rawLabel;
        const { lines, fontPt } = computeRanchoTextLayout({
          text: displayLabel,
          widthMm: unit.widthMm,
          heightMm: unit.heightMm,
          targetFontPt: config.fontSizePt,
          autoFitFont: config.autoFitFont,
        });
        const fontMm = (fontPt * 25.4) / 72;

        const renderFace = (faceY: number, rotated: boolean) => {
          const cx = unit.xMm + unit.widthMm / 2;
          const cy = faceY + faceH / 2;
          const tlX = unit.xMm + face.insetMm;
          const tlY = faceY + face.insetMm;
          const brX = unit.xMm + unit.widthMm - face.insetMm - face.ornamentSizeMm;
          const brY = faceY + faceH - face.insetMm - face.ornamentSizeMm;
          const brCx = brX + face.ornamentSizeMm / 2;
          const brCy = brY + face.ornamentSizeMm / 2;
          const lineHeightMm = fontMm * 1.12;

          return (
            <g
              key={rotated ? 'top' : 'bottom'}
              transform={rotated ? `rotate(180 ${cx} ${cy})` : undefined}
            >
              {/* Outer crisp black border */}
              <rect
                x={unit.xMm + face.borderMm / 2}
                y={faceY + face.borderMm / 2}
                width={unit.widthMm - face.borderMm}
                height={faceH - face.borderMm}
                fill="none"
                stroke="#000000"
                strokeWidth={face.borderMm}
              />

              {/* Top-left green filigree ornament */}
              <image
                href={RANCHO_ORNAMENT_SRC}
                x={tlX}
                y={tlY}
                width={face.ornamentSizeMm}
                height={face.ornamentSizeMm}
                preserveAspectRatio="xMidYMid meet"
              />

              {/* Bottom-right green filigree ornament (rotated 180°) */}
              <image
                href={RANCHO_ORNAMENT_SRC}
                x={brX}
                y={brY}
                width={face.ornamentSizeMm}
                height={face.ornamentSizeMm}
                preserveAspectRatio="xMidYMid meet"
                transform={`rotate(180 ${brCx} ${brCy})`}
              />

              {/* Centered serif dish label */}
              {lines.length === 1 ? (
                <text
                  x={cx}
                  y={cy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#000000"
                  fontWeight={400}
                  fontSize={fontMm}
                  style={{ fontFamily: RANCHO_FONT_FAMILY }}
                >
                  {lines[0]}
                </text>
              ) : lines.length > 1 ? (
                lines.map((line, lIdx) => {
                  const yPos = cy + (lIdx - (lines.length - 1) / 2) * lineHeightMm;
                  return (
                    <text
                      key={`${unit.item.id}-${rotated ? 't' : 'b'}-${lIdx}`}
                      x={cx}
                      y={yPos}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#000000"
                      fontWeight={400}
                      fontSize={fontMm}
                      style={{ fontFamily: RANCHO_FONT_FAMILY }}
                    >
                      {line}
                    </text>
                  );
                })
              ) : null}
            </g>
          );
        };

        return (
          <g key={`${unit.item.id}-${unit.itemIndex}`}>
            {renderFace(unit.yMm, true)}
            {renderFace(unit.yMm + faceH, false)}

            {config.showFoldLine && (
              <line
                x1={unit.xMm}
                y1={unit.yMm + faceH}
                x2={unit.xMm + unit.widthMm}
                y2={unit.yMm + faceH}
                stroke="#456D3D"
                strokeOpacity={0.65}
                strokeWidth={0.18}
                strokeDasharray="1.8 1.4"
              />
            )}
          </g>
        );
      })}

      {/* External crop ticks for 1-cut separation */}
      {config.showCutMarks && (
        <g stroke="#6B7280" strokeWidth={0.22}>
          {page.verticalCutLinesMm.map((xMm, idx) => {
            const topEnd = Math.max(1.0, page.blockYMm - offsetMm);
            const topStart = Math.max(0.5, topEnd - tickMm);
            const botStart = Math.min(RANCHO_A4_H_MM - 1.0, page.blockYMm + page.blockHMm + offsetMm);
            const botEnd = Math.min(RANCHO_A4_H_MM - 0.5, botStart + tickMm);
            return (
              <React.Fragment key={`vcut-${idx}`}>
                {topEnd > topStart + 0.4 && <line x1={xMm} y1={topStart} x2={xMm} y2={topEnd} />}
                {botEnd > botStart + 0.4 && <line x1={xMm} y1={botStart} x2={xMm} y2={botEnd} />}
              </React.Fragment>
            );
          })}
          {page.horizontalCutLinesMm.map((yMm, idx) => {
            const leftEnd = Math.max(1.0, page.blockXMm - offsetMm);
            const leftStart = Math.max(0.5, leftEnd - tickMm);
            const rightStart = Math.min(RANCHO_A4_W_MM - 1.0, page.blockXMm + page.blockWMm + offsetMm);
            const rightEnd = Math.min(RANCHO_A4_W_MM - 0.5, rightStart + tickMm);
            return (
              <React.Fragment key={`hcut-${idx}`}>
                {leftEnd > leftStart + 0.4 && <line x1={leftStart} y1={yMm} x2={leftEnd} y2={yMm} />}
                {rightEnd > rightStart + 0.4 && <line x1={rightStart} y1={yMm} x2={rightEnd} y2={yMm} />}
              </React.Fragment>
            );
          })}
        </g>
      )}
    </svg>
  );
};

export interface RanchoPrismaWorkspaceProps {
  mode: 'mesa' | 'rancho';
  onModeChange: (mode: 'mesa' | 'rancho') => void;
  externalDownloadSignal?: number;
}

export const RanchoPrismaWorkspace: React.FC<RanchoPrismaWorkspaceProps> = ({
  mode,
  onModeChange,
  externalDownloadSignal,
}) => {
  const { showUndo } = useUndoToast();
  const [config, setConfig] = useState<RanchoConfig>(() => loadInitialRanchoConfig());
  const [activePage, setActivePage] = useState(0);
  const [bulkText, setBulkText] = useState('');
  const [exporting, setExporting] = useState<'pdf' | 'share' | 'png' | null>(null);
  const [importingFile, setImportingFile] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fontsTick, setFontsTick] = useState(0);
  const [tabletDrawer, setTabletDrawer] = useState<'dimensoes' | 'itens' | 'cardapio' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      setSecureVaultItem(RANCHO_STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota issues cleanly
    }
  }, [config]);

  useEffect(() => {
    const handlePurged = () => {
      setConfig(getDefaultRanchoConfig());
      setActivePage(0);
      setBulkText('');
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

  const layout = useMemo(() => {
    void fontsTick;
    return computeRanchoLayout(config);
  }, [config, fontsTick]);

  // Clamp activePage when page count shrinks
  useEffect(() => {
    if (activePage >= layout.pages.length) {
      setActivePage(Math.max(0, layout.pages.length - 1));
    }
  }, [activePage, layout.pages.length]);

  const currentPage = layout.pages[Math.min(activePage, layout.pages.length - 1)] ?? layout.pages[0];

  const handleDimensionsChange = (nextW: number, nextH: number) => {
    setConfig((prev) => {
      const clampedW = clampRanchoWidthMm(nextW);
      const clampedH = clampRanchoHeightMm(nextH);
      const maxCols = Math.max(1, Math.floor((198 + 0.01) / clampedW));
      const maxRows = Math.max(1, Math.floor((285 + 0.01) / clampedH));
      const nextMaxPerPage = maxCols * maxRows;
      return {
        ...prev,
        widthMm: clampedW,
        heightMm: clampedH,
        perPage: Math.min(prev.perPage, nextMaxPerPage),
      };
    });
  };

  const handlePerPageChange = (nextPerPage: number) => {
    const safe = Math.max(1, Math.min(layout.maxPerPage, Math.floor(nextPerPage) || 1));
    setConfig((prev) => ({ ...prev, perPage: safe }));
  };

  const handleUpdateItem = (id: string, label: string) => {
    setConfig((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, label } : item)),
    }));
  };

  const handleAddItem = (label = '') => {
    setConfig((prev) => ({
      ...prev,
      items: [...prev.items, createRanchoItem(label)],
    }));
  };

  const handleDuplicateItem = (item: RanchoItem) => {
    setConfig((prev) => {
      const idx = prev.items.findIndex((i) => i.id === item.id);
      const copy = createRanchoItem(item.label);
      if (idx < 0) return { ...prev, items: [...prev.items, copy] };
      const next = [...prev.items];
      next.splice(idx + 1, 0, copy);
      return { ...prev, items: next };
    });
  };

  const handleDeleteItem = (id: string) => {
    setConfig((prev) => {
      const remaining = prev.items.filter((i) => i.id !== id);
      return {
        ...prev,
        items: remaining.length > 0 ? remaining : [createRanchoItem('')],
      };
    });
  };

  const handleApplyBulk = (modeType: 'replace' | 'append') => {
    const parsed = parseRanchoMenuText(bulkText);
    if (parsed.length === 0) {
      setNotice('Digite ou cole pelo menos um prato do cardápio.');
      return;
    }
    const previousItems = config.items;
    const newItems = parsed.map((label) => createRanchoItem(label));
    setConfig((prev) => ({
      ...prev,
      items: modeType === 'replace' ? newItems : [...prev.items, ...newItems],
    }));
    setBulkText('');
    if (modeType === 'replace' && previousItems.length > 0) {
      showUndo({
        message: `${parsed.length} prisma(s) carregado(s) do cardápio.`,
        onUndo: () => {
          setConfig((prev) => ({ ...prev, items: previousItems }));
        },
      });
    } else {
      setNotice(
        modeType === 'replace'
          ? `${parsed.length} prisma(s) carregado(s) do cardápio.`
          : `${parsed.length} prisma(s) adicionado(s) à lista.`
      );
    }
  };

  const handleFillPage = () => {
    setConfig((prev) => {
      const source = prev.items.filter((i) => i.label.trim().length > 0);
      if (source.length === 0) return prev;
      const target = layout.effectivePerPage;
      if (prev.items.length >= target) return prev;
      const next = [...prev.items];
      let cursor = 0;
      while (next.length < target) {
        next.push(createRanchoItem(source[cursor % source.length].label));
        cursor += 1;
      }
      return { ...prev, items: next };
    });
  };

  const handleImportFile = async (file: File) => {
    setImportingFile(true);
    setNotice(null);
    try {
      const extracted = await extractRanchoItemsFromFile(file);
      if (extracted.length === 0) {
        setNotice('Nenhum item de cardápio encontrado no arquivo.');
        return;
      }
      setConfig((prev) => ({
        ...prev,
        items: extracted.map((label) => createRanchoItem(label)),
      }));
      setActivePage(0);
      setNotice(`${extracted.length} prato(s) importado(s) de ${file.name}.`);
    } catch (err) {
      setNotice(err instanceof Error ? `Erro: ${err.message}` : 'Erro ao importar arquivo.');
    } finally {
      setImportingFile(false);
    }
  };

  const { isDraggingFiles } = useWindowFileDrop({
    enabled: mode === 'rancho',
    onDropFiles: (files) => {
      if (files[0]) void handleImportFile(files[0]);
    },
  });

  const handleExportPdf = async (delivery: PdfDeliveryMode = 'download') => {
    setExporting(delivery === 'share' ? 'share' : 'pdf');
    setNotice(null);
    try {
      if (delivery === 'download') {
        await waitForNextPaint();
      }
      const blob = await generateRanchoPdfBlob(config);
      const filename = `prismas-rancho-${config.items.length}x.pdf`;
      const result = await deliverPdfBlob(
        blob,
        filename,
        delivery,
        `Prismas de Rancho (${config.items.length}x)`
      );
      if (result === 'fallback-downloaded') {
        setNotice('PDF baixado (compartilhamento nativo indisponível neste navegador).');
      }
      if (result !== 'cancelled') {
        void logActivity({
          module: 'prismas',
          action: 'export_pdf',
          summary: `${delivery === 'share' ? 'Compartilhou' : 'Exportou'} PDF de ${config.items.length} prisma(s) de rancho`,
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
    if (externalDownloadSignal && externalDownloadSignal > 0) {
      void handleDownloadPdf();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDownloadSignal]);

  const handleDownloadPng = async () => {
    setExporting('png');
    setNotice(null);
    try {
      await waitForNextPaint();
      const blob = await generateRanchoPngBlob(config, activePage);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prismas-rancho-folha-${activePage + 1}.png`;
      a.click();
      URL.revokeObjectURL(url);
      void logActivity({
        module: 'prismas',
        action: 'export_png',
        summary: `Exportou PNG de prismas de rancho (folha ${activePage + 1})`,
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
      summary: `Imprimiu ${config.items.length} prisma(s) de rancho`,
    });
    window.print();
  };

  const isCustomSize =
    Math.abs(config.widthMm - DEFAULT_RANCHO_WIDTH_MM) > 0.05 ||
    Math.abs(config.heightMm - DEFAULT_RANCHO_HEIGHT_MM) > 0.05;

  const toggleTabletDrawer = (key: 'dimensoes' | 'itens' | 'cardapio') => {
    setTabletDrawer((prev) => (prev === key ? null : key));
  };

  const activeTabletDrawer: TabletWorkspaceDrawer | null = useMemo(() => {
    if (!tabletDrawer) return null;

    if (tabletDrawer === 'dimensoes') {
      return {
        title: 'Tamanho e Disposição (Rancho)',
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        headerAction: isCustomSize ? (
          <button
            type="button"
            onClick={() => handleDimensionsChange(DEFAULT_RANCHO_WIDTH_MM, DEFAULT_RANCHO_HEIGHT_MM)}
            className="inline-flex items-center gap-1 text-[11px] font-mono text-[#83B499] hover:text-[#F4E6C4] cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Padrão
          </button>
        ) : undefined,
        content: (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="siscom-field-label !text-[11px]">Largura (mm)</label>
                <input
                  type="number"
                  min={MIN_RANCHO_WIDTH_MM}
                  max={MAX_RANCHO_WIDTH_MM}
                  step={1}
                  value={config.widthMm}
                  onChange={(e) => handleDimensionsChange(Number(e.target.value), config.heightMm)}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="siscom-field-label !text-[11px]">Altura total (mm)</label>
                <input
                  type="number"
                  min={MIN_RANCHO_HEIGHT_MM}
                  max={MAX_RANCHO_HEIGHT_MM}
                  step={1}
                  value={config.heightMm}
                  onChange={(e) => handleDimensionsChange(config.widthMm, Number(e.target.value))}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="siscom-field-label !text-[11px]">
                  Por página (máx {layout.maxPerPage})
                </label>
                <input
                  type="number"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectivePerPage}
                  onChange={(e) => handlePerPageChange(Number(e.target.value))}
                  className="siscom-input !py-1.5 font-mono text-xs"
                />
              </div>
            </div>
            <ProportionalDimensionSlider
              compact
              width={config.widthMm}
              height={config.heightMm}
              minWidth={MIN_RANCHO_WIDTH_MM}
              maxWidth={MAX_RANCHO_WIDTH_MM}
              minHeight={MIN_RANCHO_HEIGHT_MM}
              maxHeight={MAX_RANCHO_HEIGHT_MM}
              referenceWidth={DEFAULT_RANCHO_WIDTH_MM}
              precision={0.5}
              onChange={handleDimensionsChange}
            />
          </div>
        ),
      };
    }

    if (tabletDrawer === 'cardapio') {
      return {
        title: 'Importar ou Colar Cardápio',
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        content: (
          <div className="space-y-2.5">
            <textarea
              rows={3}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={'Drumet\nCarne\nArroz Branco\nFeijão'}
              className="siscom-input text-xs resize-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleApplyBulk('replace')}
                className="siscom-btn siscom-btn-primary text-xs !py-1.5"
              >
                Gerar prismas
              </button>
              <button
                type="button"
                onClick={() => handleApplyBulk('append')}
                className="siscom-btn siscom-btn-secondary text-xs !py-1.5"
              >
                Adicionar
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={importingFile}
                className="siscom-btn siscom-btn-secondary text-xs !py-1.5"
              >
                <FileUp className="w-3.5 h-3.5 text-[#83B499]" />
                <span>{importingFile ? 'Lendo...' : 'Subir arquivo'}</span>
              </button>
            </div>
          </div>
        ),
      };
    }

    return {
      title: `Itens do Cardápio (${config.items.length})`,
      anchor: 'bottom',
      onClose: () => setTabletDrawer(null),
      headerAction: (
        <button
          type="button"
          onClick={() => handleAddItem('')}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E5C17B] cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Novo
        </button>
      ),
      content: (
        <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
          {config.items.map((item, idx) => (
            <div key={item.id} className="flex items-center gap-2">
              <span className="font-mono text-[11px] text-[#83B499] w-5 text-right shrink-0">
                {idx + 1}.
              </span>
              <input
                type="text"
                value={item.label}
                onChange={(e) => handleUpdateItem(item.id, e.target.value)}
                placeholder="Nome do prato"
                className="siscom-input !py-1.5 text-xs flex-1"
              />
              <button
                type="button"
                onClick={() => handleDuplicateItem(item)}
                title="Duplicar"
                className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#A2B1A8] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDeleteItem(item.id)}
                title="Remover"
                className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-red-500/20 text-[#A2B1A8] hover:text-red-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      ),
    };
  }, [tabletDrawer, config, layout.maxPerPage, layout.effectivePerPage, isCustomSize, bulkText, importingFile]);

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.csv,.pdf,.docx,.odt"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportFile(f);
          e.target.value = '';
        }}
      />

      <FileDropOverlay
        visible={isDraggingFiles}
        title="Solte o cardápio aqui"
        subtitle="Importe TXT, CSV, PDF ou DOCX para gerar os prismas de rancho"
      />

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
                onChange={(val) => onModeChange(val as 'mesa' | 'rancho')}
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
                badge={`${config.widthMm}×${config.heightMm}mm`}
              >
                Tamanho
              </TabletRibbonButton>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'itens'}
                onClick={() => toggleTabletDrawer('itens')}
                icon={<PencilLine className="w-3.5 h-3.5 text-[#E5C17B]" />}
                badge={`${config.items.length}`}
              >
                Pratos
              </TabletRibbonButton>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'cardapio'}
                onClick={() => toggleTabletDrawer('cardapio')}
                icon={<ListPlus className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Cardápio
              </TabletRibbonButton>
            </TabletRibbonGroup>

            <TabletRibbonDivider />

            <TabletRibbonGroup>
              <div className="inline-flex items-center gap-1 bg-black/35 border border-white/[0.11] rounded-xl px-2 py-1 shrink-0">
                <span className="text-[11px] font-medium text-[#A2B1A8] px-1">Fonte</span>
                <TabletRibbonIconButton
                  className="!w-8 !h-8 !rounded-lg"
                  aria-label="Diminuir fonte"
                  disabled={config.fontSizePt <= MIN_RANCHO_FONT_PT}
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      fontSizePt: clampRanchoFontPt(prev.fontSizePt - 1),
                    }))
                  }
                >
                  <Minus className="w-3.5 h-3.5" />
                </TabletRibbonIconButton>
                <span className="font-mono text-xs text-[#F4E6C4] w-10 text-center">
                  {config.fontSizePt}pt
                </span>
                <TabletRibbonIconButton
                  className="!w-8 !h-8 !rounded-lg"
                  aria-label="Aumentar fonte"
                  disabled={config.fontSizePt >= MAX_RANCHO_FONT_PT}
                  onClick={() =>
                    setConfig((prev) => ({
                      ...prev,
                      fontSizePt: clampRanchoFontPt(prev.fontSizePt + 1),
                    }))
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                </TabletRibbonIconButton>
              </div>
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
                onChange={(val) => onModeChange(val as 'mesa' | 'rancho')}
                options={[
                  { value: 'mesa', label: 'Mesa / Autoridade' },
                  { value: 'rancho', label: 'Rancho' },
                ]}
              />
            </div>

            {/* Dimensions + Proportional Slider */}
            <div className="pt-4 border-t border-white/8 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label">Dimensões do Prisma</span>
                {isCustomSize && (
                  <button
                    type="button"
                    onClick={() =>
                      handleDimensionsChange(DEFAULT_RANCHO_WIDTH_MM, DEFAULT_RANCHO_HEIGHT_MM)
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-[#83B499] hover:text-[#F4E6C4] transition-colors cursor-pointer"
                    title="Restaurar tamanho padrão do modelo Rancho"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Padrão</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label htmlFor="rancho-width-mm" className="siscom-field-label !text-[11px]">
                    Largura (mm)
                  </label>
                  <input
                    id="rancho-width-mm"
                    type="number"
                    min={MIN_RANCHO_WIDTH_MM}
                    max={MAX_RANCHO_WIDTH_MM}
                    step={1}
                    value={config.widthMm}
                    onChange={(e) =>
                      handleDimensionsChange(Number(e.target.value), config.heightMm)
                    }
                    className="siscom-input !py-1.5 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="rancho-height-mm" className="siscom-field-label !text-[11px]">
                    Altura (mm)
                  </label>
                  <input
                    id="rancho-height-mm"
                    type="number"
                    min={MIN_RANCHO_HEIGHT_MM}
                    max={MAX_RANCHO_HEIGHT_MM}
                    step={1}
                    value={config.heightMm}
                    onChange={(e) =>
                      handleDimensionsChange(config.widthMm, Number(e.target.value))
                    }
                    className="siscom-input !py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              <ProportionalDimensionSlider
                width={config.widthMm}
                height={config.heightMm}
                minWidth={MIN_RANCHO_WIDTH_MM}
                maxWidth={MAX_RANCHO_WIDTH_MM}
                minHeight={MIN_RANCHO_HEIGHT_MM}
                maxHeight={MAX_RANCHO_HEIGHT_MM}
                referenceWidth={DEFAULT_RANCHO_WIDTH_MM}
                precision={0.5}
                ariaLabel="Redimensionar proporcionalmente o prisma de rancho"
                onChange={handleDimensionsChange}
              />

              <p className="text-[11px] text-[#98A89F]">
                Cada face dobrada mede{' '}
                <span className="font-mono text-[#E4EAE6]">
                  {config.widthMm}×{(config.heightMm / 2).toFixed(1).replace(/\.0$/, '')} mm
                </span>
                .
              </p>
            </div>

            {/* Per-Page Quantity & 1-Cut Alignment */}
            <div className="pt-4 border-t border-white/8 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label">Quantidade por página</span>
                <button
                  type="button"
                  onClick={() => handlePerPageChange(layout.maxPerPage)}
                  className="font-mono text-[11px] text-[#E5C17B] hover:underline cursor-pointer"
                  title="Usar capacidade máxima da folha A4"
                >
                  Máx: {layout.maxPerPage}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Diminuir quantidade por página"
                  disabled={layout.effectivePerPage <= 1}
                  onClick={() => handlePerPageChange(layout.effectivePerPage - 1)}
                  className="siscom-btn siscom-btn-secondary !px-2.5 !min-h-[36px] disabled:opacity-40"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectivePerPage}
                  onChange={(e) => handlePerPageChange(Number(e.target.value))}
                  aria-label="Quantidade de prismas por página"
                  className="siscom-input !py-1.5 text-center font-mono text-sm flex-1"
                />
                <button
                  type="button"
                  aria-label="Aumentar quantidade por página"
                  disabled={layout.effectivePerPage >= layout.maxPerPage}
                  onClick={() => handlePerPageChange(layout.effectivePerPage + 1)}
                  className="siscom-btn siscom-btn-secondary !px-2.5 !min-h-[36px] disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="siscom-liquid-subcard rounded-lg px-3 py-2 space-y-1 text-[11px] text-[#C8D6CE]">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Scissors className="w-3 h-3 text-[#83B499]" />
                    Grade alinhada (1 corte)
                  </span>
                  <span className="font-mono text-[#F4E6C4]">
                    {layout.maxCols} col × {layout.maxRows} lin
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#98A89F]">
                  <span>Total na lista</span>
                  <span className="font-mono text-[#E4EAE6]">
                    {config.items.length} item{config.items.length === 1 ? '' : 's'} ·{' '}
                    {layout.pages.length} folha{layout.pages.length === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              {config.items.length < layout.effectivePerPage && (
                <button
                  type="button"
                  onClick={handleFillPage}
                  className="siscom-btn siscom-btn-secondary w-full text-xs !py-2"
                >
                  <Copy className="w-3.5 h-3.5 text-[#83B499]" />
                  <span>Completar folha ({layout.effectivePerPage} prismas)</span>
                </button>
              )}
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
                  label={`PDF (${layout.pages.length} A4)`}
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
            {/* Quick Paste / File Upload */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label inline-flex items-center gap-1.5">
                  <UtensilsCrossed className="w-3.5 h-3.5 text-[#E5C17B]" />
                  Cardápio rápido
                </span>
                <button
                  type="button"
                  disabled={importingFile}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#83B499] hover:text-[#F4E6C4] transition-colors cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>{importingFile ? 'Lendo...' : 'Subir arquivo'}</span>
                </button>
              </div>

              <textarea
                rows={3}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'Cole 1 prato por linha:\nDrumet\nCarne\nArroz\nFeijão'}
                className="siscom-input text-xs resize-y min-h-[74px]"
              />

              <div className="grid grid-cols-2 gap-2">
                <SiscomHoldConfirmButton
                  onConfirm={() => handleApplyBulk('replace')}
                  fillTone="gold"
                  holdDurationMs={800}
                  label="Segure: Substituir"
                  holdingLabel="Substituindo..."
                  className="siscom-btn siscom-btn-gold text-xs !py-2"
                  title="Segure para substituir toda a lista do cardápio"
                />
                <button
                  type="button"
                  onClick={() => handleApplyBulk('append')}
                  className="siscom-btn siscom-btn-secondary text-xs !py-2"
                >
                  Adicionar itens
                </button>
              </div>
            </div>

            {/* Text & Cut Settings */}
            <div className="pt-4 border-t border-white/8 space-y-2.5">
              <span className="siscom-field-label">Texto e Corte</span>

              <div className="siscom-liquid-subcard rounded-lg px-3 py-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="rancho-font-pt" className="text-xs font-medium text-[#E4EAE6]">
                    Tamanho da fonte
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      id="rancho-font-pt"
                      type="number"
                      min={MIN_RANCHO_FONT_PT}
                      max={MAX_RANCHO_FONT_PT}
                      step={1}
                      value={config.fontSizePt}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          fontSizePt: clampRanchoFontPt(Number(e.target.value)),
                        }))
                      }
                      className="siscom-input !w-16 !min-h-[30px] !py-1 !px-2 font-mono text-center text-xs"
                    />
                    <span className="font-mono text-[11px] text-[#83B499]">pt</span>
                  </div>
                </div>
                <SiscomRangeSlider
                  aria-label="Tamanho da fonte do prisma de rancho"
                  scrubLabel="Tamanho da fonte"
                  scrubValueLabel={`${config.fontSizePt} pt`}
                  min={MIN_RANCHO_FONT_PT}
                  max={MAX_RANCHO_FONT_PT}
                  step={1}
                  value={config.fontSizePt}
                  defaultResetValue={DEFAULT_RANCHO_FONT_PT}
                  onChange={(next) =>
                    setConfig((prev) => ({
                      ...prev,
                      fontSizePt: clampRanchoFontPt(next),
                    }))
                  }
                />
              </div>

              <label className="siscom-liquid-subcard rounded-lg px-3 min-h-[38px] flex items-center justify-between gap-3 cursor-pointer select-none">
                <span className="text-xs font-medium text-[#E4EAE6]">Auto-ajustar textos longos</span>
                <input
                  type="checkbox"
                  checked={config.autoFitFont}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, autoFitFont: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#2D5A43] rounded cursor-pointer"
                />
              </label>

              <label className="siscom-liquid-subcard rounded-lg px-3 min-h-[38px] flex items-center justify-between gap-3 cursor-pointer select-none">
                <span className="text-xs font-medium text-[#E4EAE6]">Sempre maiúsculas</span>
                <input
                  type="checkbox"
                  checked={config.uppercase}
                  onChange={(e) => setConfig((prev) => ({ ...prev, uppercase: e.target.checked }))}
                  className="h-4 w-4 accent-[#2D5A43] rounded cursor-pointer"
                />
              </label>

              <label className="siscom-liquid-subcard rounded-lg px-3 min-h-[38px] flex items-center justify-between gap-3 cursor-pointer select-none">
                <span className="text-xs font-medium text-[#E4EAE6]">Marcas externas de corte</span>
                <input
                  type="checkbox"
                  checked={config.showCutMarks}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, showCutMarks: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#2D5A43] rounded cursor-pointer"
                />
              </label>

              <label className="siscom-liquid-subcard rounded-lg px-3 min-h-[38px] flex items-center justify-between gap-3 cursor-pointer select-none">
                <span className="text-xs font-medium text-[#E4EAE6]">Linha tracejada de dobra</span>
                <input
                  type="checkbox"
                  checked={config.showFoldLine}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, showFoldLine: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#2D5A43] rounded cursor-pointer"
                />
              </label>
            </div>

            {/* Individual Editable Prism Items */}
            <div className="pt-4 border-t border-white/8 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label">
                  Prismas ({config.items.length})
                </span>
                <button
                  type="button"
                  onClick={() => handleAddItem('')}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E5C17B] hover:text-[#F4E6C4] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar</span>
                </button>
              </div>

              <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                {config.items.map((item, idx) => (
                  <div key={item.id} className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-[#83B499] w-5 text-right shrink-0">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={item.label}
                      onChange={(e) => handleUpdateItem(item.id, e.target.value)}
                      placeholder="Ex: Drumet"
                      className="siscom-input !py-1.5 text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => handleDuplicateItem(item)}
                      title="Duplicar prisma"
                      className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-[#A2B1A8] hover:text-[#F4E6C4] transition-colors cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(item.id)}
                      title="Remover prisma"
                      className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-red-500/20 text-[#A2B1A8] hover:text-red-300 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        }
      >
        <div className="w-full min-h-full flex flex-col items-center gap-3 print-wrapper">
          {/* Page switcher when multi-page */}
          {layout.pages.length > 1 && (
            <div className="print:hidden inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/45 border border-white/12 text-xs text-[#E4EAE6]">
              <button
                type="button"
                disabled={activePage <= 0}
                onClick={() => setActivePage((p) => Math.max(0, p - 1))}
                className="p-1 rounded-full hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                aria-label="Folha anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-mono text-[11px]">
                Folha <strong className="text-[#F4E6C4]">{activePage + 1}</strong> de{' '}
                {layout.pages.length}
              </span>
              <button
                type="button"
                disabled={activePage >= layout.pages.length - 1}
                onClick={() => setActivePage((p) => Math.min(layout.pages.length - 1, p + 1))}
                className="p-1 rounded-full hover:bg-white/10 disabled:opacity-35 cursor-pointer"
                aria-label="Próxima folha"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Screen live preview of active sheet */}
          <PinchZoomSheetFrame
            maxWidthClass="max-w-[620px]"
            className="rounded-lg border border-white/15 shadow-2xl bg-white print:hidden"
          >
            <SiscomPreviewSheetTransition transitionKey={currentPage.pageIndex} className="w-full">
              <div className="w-full bg-white">
                <RanchoSheetSvg config={config} page={currentPage} />
              </div>
            </SiscomPreviewSheetTransition>
          </PinchZoomSheetFrame>

          {/* Hidden print-only stack of ALL pages so window.print() prints every sheet cleanly */}
          <div className="hidden print:block w-full">
            {layout.pages.map((page) => (
              <div key={`print-rancho-${page.pageIndex}`} className="print-page-item w-full bg-white">
                <RanchoSheetSvg config={config} page={page} />
              </div>
            ))}
          </div>
        </div>
      </WorkspaceSplitLayout>
    </>
  );
};
