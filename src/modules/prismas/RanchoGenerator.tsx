import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Download,
  Image as ImageIcon,
  Minus,
  PencilLine,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
  UtensilsCrossed,
} from 'lucide-react';
import {
  clampRanchoColsPerRow,
  clampRanchoFontPt,
  clampRanchoPerPage,
  clampRanchoScalePct,
  computeRanchoFittedFontPt,
  DEFAULT_RANCHO_ITEMS,
  DEFAULT_RANCHO_SETTINGS,
  generateRanchoPdfBlob,
  generateRanchoPngBlob,
  getRanchoGeometry,
  getRanchoPageBoxes,
  paginateRanchoItems,
  RANCHO_FOLD_LINE_MM,
  RANCHO_MAX_FONT_PT,
  RANCHO_MAX_SCALE_PCT,
  RANCHO_MIN_FONT_PT,
  RANCHO_MIN_SCALE_PCT,
  RANCHO_ORNAMENTO,
  RANCHO_SERIF_FONT,
  RANCHO_STANDARD_FONT_PT,
  type RanchoSettings,
} from './ranchoPdf';
import { A4_HEIGHT_MM, A4_WIDTH_MM } from './prismaPdf';
import { extractRanchoMenuFromFile, parseRanchoMenuText } from './ranchoMenuFile';
import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
import { PinchZoomSheetFrame } from '../../shared/PinchZoomSheetFrame';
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
import { fadeSlideVariants } from '../../shared/motion';
import { SiscomAlert, SiscomSegmentedTabs, SiscomSpinner } from '../../shared/ui';
import { logActivity } from '../../core/audit/activityLogger';

const STORAGE_KEY = 'siscom_rancho_state_v1';

interface RanchoItem {
  id: string;
  texto: string;
}

interface StoredRanchoState {
  items: string[];
  scalePct: number;
  fontPt: number;
  colsPerRow: 1 | 2;
  perPage: number | null;
  uppercase: boolean;
}

let ranchoIdCounter = 0;
function newRanchoItem(texto = ''): RanchoItem {
  ranchoIdCounter += 1;
  return {
    id: `rancho-${Date.now()}-${ranchoIdCounter}-${Math.random().toString(36).slice(2, 8)}`,
    texto,
  };
}

function loadInitialRanchoState(): StoredRanchoState {
  const fallback: StoredRanchoState = {
    items: [...DEFAULT_RANCHO_ITEMS],
    scalePct: DEFAULT_RANCHO_SETTINGS.scalePct,
    fontPt: DEFAULT_RANCHO_SETTINGS.fontPt,
    colsPerRow: DEFAULT_RANCHO_SETTINGS.colsPerRow,
    perPage: DEFAULT_RANCHO_SETTINGS.perPage,
    uppercase: false,
  };
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredRanchoState>;
    const items = Array.isArray(parsed.items)
      ? parsed.items.filter((t): t is string => typeof t === 'string').slice(0, 200)
      : fallback.items;
    return {
      items: items.length > 0 ? items : fallback.items,
      scalePct:
        typeof parsed.scalePct === 'number'
          ? clampRanchoScalePct(parsed.scalePct)
          : fallback.scalePct,
      fontPt:
        typeof parsed.fontPt === 'number'
          ? clampRanchoFontPt(parsed.fontPt)
          : fallback.fontPt,
      colsPerRow: clampRanchoColsPerRow(parsed.colsPerRow),
      perPage:
        parsed.perPage == null
          ? null
          : clampRanchoPerPage(parsed.perPage, 200) ?? null,
      uppercase: typeof parsed.uppercase === 'boolean' ? parsed.uppercase : false,
    };
  } catch {
    return fallback;
  }
}

const ptToMm = (pt: number) => (pt * 25.4) / 72;

interface RanchoSheetPreviewProps {
  pageItems: string[];
  settings: RanchoSettings;
  uppercase: boolean;
  pageLabel: string;
}

const RanchoSheetPreview: React.FC<RanchoSheetPreviewProps> = ({
  pageItems,
  settings,
  uppercase,
  pageLabel,
}) => {
  const boxes = getRanchoPageBoxes(pageItems.length, settings);
  const { faceWmm, faceHmm, ornSizeMm, ornInsetMm } = getRanchoGeometry(settings);
  const viewBox = `0 0 ${A4_WIDTH_MM} ${A4_HEIGHT_MM}`;

  return (
    <svg
      viewBox={viewBox}
      className="print-a4-sheet w-full h-auto bg-white block select-none"
      role="img"
      aria-label={`Pré-visualização da folha A4 com prismas de rancho — ${pageLabel}`}
    >
      <rect x={0} y={0} width={A4_WIDTH_MM} height={A4_HEIGHT_MM} fill="#FFFFFF" />

      {pageItems.map((rawText, idx) => {
        const box = boxes[idx];
        if (!box) return null;
        const text = uppercase ? rawText.trim().toUpperCase() : rawText.trim();
        const fittedPt = computeRanchoFittedFontPt(text, settings.fontPt, faceWmm, faceHmm, ornSizeMm, ornInsetMm);
        const fontMm = ptToMm(fittedPt);
        const centerX = box.xMm + box.wMm / 2;
        const topFaceCenterY = box.yMm + box.faceHmm / 2;
        const bottomFaceCenterY = box.yMm + box.faceHmm + box.faceHmm / 2;
        const orn = { src: RANCHO_ORNAMENTO.src, sizeMm: ornSizeMm, insetMm: ornInsetMm };
        const ornTlX = box.xMm + orn.insetMm;
        const ornTlY = box.yMm + orn.insetMm;
        const ornBrX = box.xMm + box.wMm - orn.insetMm - orn.sizeMm;
        const ornBrYBottom = box.yMm + box.hMm - orn.insetMm - orn.sizeMm;
        const ornBrYTop = box.yMm + box.faceHmm - orn.insetMm - orn.sizeMm;

        const renderOrnaments = (faceTopY: number, brY: number) => (
          <>
            <image
              href={orn.src}
              x={ornTlX}
              y={faceTopY + orn.insetMm}
              width={orn.sizeMm}
              height={orn.sizeMm}
              preserveAspectRatio="xMidYMid meet"
            />
            <image
              href={orn.src}
              x={ornBrX}
              y={brY}
              width={orn.sizeMm}
              height={orn.sizeMm}
              preserveAspectRatio="xMidYMid meet"
              transform={`rotate(180 ${ornBrX + orn.sizeMm / 2} ${brY + orn.sizeMm / 2})`}
            />
          </>
        );

        return (
          <g key={`rancho-prisma-${idx}`}>
            {/* Face de cima (girada 180°) */}
            {renderOrnaments(box.yMm, ornBrYTop)}
            <text
              x={centerX}
              y={topFaceCenterY}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#000000"
              fontWeight={400}
              fontSize={fontMm}
              style={{ fontFamily: RANCHO_SERIF_FONT }}
              transform={`rotate(180 ${centerX} ${topFaceCenterY})`}
            >
              {text}
            </text>

            {/* Face de baixo (direita) */}
            {renderOrnaments(box.yMm + box.faceHmm, ornBrYBottom)}
            <text
              x={centerX}
              y={bottomFaceCenterY}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#000000"
              fontWeight={400}
              fontSize={fontMm}
              style={{ fontFamily: RANCHO_SERIF_FONT }}
            >
              {text}
            </text>

            {/* Linha de dobra tracejada entre as faces */}
            <line
              x1={box.xMm}
              y1={box.yMm + box.faceHmm}
              x2={box.xMm + box.wMm}
              y2={box.yMm + box.faceHmm}
              stroke="#000000"
              strokeWidth={RANCHO_FOLD_LINE_MM}
              strokeDasharray="2.2 1.6"
            />

            {/* Contorno do prisma (linha de corte) */}
            <rect
              x={box.xMm}
              y={box.yMm}
              width={box.wMm}
              height={box.hMm}
              fill="none"
              stroke="#000000"
              strokeWidth={0.5}
            />
          </g>
        );
      })}
    </svg>
  );
};

interface RanchoSliderControlProps {
  id: string;
  label: string;
  sliderAriaLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (next: number) => void;
}

const RanchoSliderControl: React.FC<RanchoSliderControlProps> = ({
  id,
  label,
  sliderAriaLabel,
  value,
  min,
  max,
  step,
  unit,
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
    const clamped = Math.min(max, Math.max(min, parsed));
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
            min={min}
            max={max}
            step={step}
            value={draft}
            onChange={(e) => {
              const raw = e.target.value;
              setDraft(raw);
              const parsed = Number(raw.replace(',', '.'));
              if (
                raw.trim() !== '' &&
                Number.isFinite(parsed) &&
                parsed >= min &&
                parsed <= max
              ) {
                onChange(parsed);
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
          <span className="font-mono text-[11px] text-[#83B499]">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        aria-label={sliderAriaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-[#2D5A43] cursor-pointer"
      />
    </div>
  );
};

interface RanchoMenuPanelProps {
  menuDraft: string;
  onMenuDraftChange: (next: string) => void;
  onSeparate: () => void;
  items: RanchoItem[];
  onItemChange: (id: string, texto: string) => void;
  onItemDelete: (id: string) => void;
  onAddItem: () => void;
  onUploadClick: () => void;
  uploading: boolean;
}

const RanchoMenuPanel: React.FC<RanchoMenuPanelProps> = ({
  menuDraft,
  onMenuDraftChange,
  onSeparate,
  items,
  onItemChange,
  onItemDelete,
  onAddItem,
  onUploadClick,
  uploading,
}) => (
  <div className="space-y-4">
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="siscom-field-label">Colar o cardápio</span>
        <span className="font-mono text-[10px] text-[#E5C17B]">1 item por linha</span>
      </div>
      <textarea
        value={menuDraft}
        onChange={(e) => onMenuDraftChange(e.target.value)}
        rows={7}
        placeholder={'Vinagrete\nArroz\nCarne\nDrumet\nLinguiça\nFrango\nLombo Suíno\nBatata Frita\nPão de Alho'}
        className="siscom-input w-full resize-y min-h-[120px] leading-relaxed"
        aria-label="Cardápio colado, um item por linha"
      />
      <button type="button" onClick={onSeparate} className="siscom-btn siscom-btn-primary w-full text-xs">
        <UtensilsCrossed className="w-3.5 h-3.5" />
        <span>Separar itens</span>
      </button>
      <button
        type="button"
        onClick={onUploadClick}
        disabled={uploading}
        className="siscom-btn siscom-btn-secondary w-full text-xs"
      >
        {uploading ? (
          <SiscomSpinner className="w-3.5 h-3.5" tone="olive" />
        ) : (
          <Upload className="w-3.5 h-3.5 text-[#83B499]" />
        )}
        <span>{uploading ? 'Lendo arquivo...' : 'Subir arquivo (.txt ou .pdf)'}</span>
      </button>
    </div>

    <div className="space-y-2 pt-4 border-t border-white/8">
      <div className="flex items-center justify-between gap-2">
        <span className="siscom-field-label">Itens ({items.length})</span>
        <button
          type="button"
          onClick={onAddItem}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#83B499] hover:text-[#F4E6C4] transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Adicionar item</span>
        </button>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-[#A2B1A8] leading-relaxed">
          Nenhum item ainda. Cole o cardápio acima e toque em “Separar itens”, ou suba um arquivo.
        </p>
      ) : (
        <div className="space-y-1.5 max-h-[320px] overflow-y-auto pr-1">
          <AnimatePresence initial={false}>
            {items.map((item, idx) => (
              <motion.div
                key={item.id}
                variants={fadeSlideVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="flex items-center gap-1.5"
              >
                <span className="font-mono text-[11px] text-[#83B499] w-5 shrink-0 text-right">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={item.texto}
                  onChange={(e) => onItemChange(item.id, e.target.value)}
                  placeholder="Nome da comida"
                  aria-label={`Item ${idx + 1} do cardápio`}
                  className="siscom-input !min-h-[34px] flex-1 min-w-0"
                />
                <button
                  type="button"
                  onClick={() => onItemDelete(item.id)}
                  aria-label={`Remover item ${idx + 1}`}
                  className="shrink-0 w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#A2B1A8] hover:text-red-300 hover:bg-red-950/50 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  </div>
);

export const RanchoGenerator: React.FC = () => {
  const initial = useMemo(() => loadInitialRanchoState(), []);
  const [items, setItems] = useState<RanchoItem[]>(() =>
    initial.items.map((texto) => newRanchoItem(texto))
  );
  const [menuDraft, setMenuDraft] = useState(initial.items.join('\n'));
  const [settings, setSettings] = useState<RanchoSettings>({
    scalePct: initial.scalePct,
    fontPt: initial.fontPt,
    colsPerRow: initial.colsPerRow,
    perPage: initial.perPage,
  });
  const [uppercase, setUppercase] = useState(initial.uppercase);
  const [exporting, setExporting] = useState<'pdf' | 'png' | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [fontsTick, setFontsTick] = useState(0);
  const [menuDrawerOpen, setMenuDrawerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const nonEmptyTexts = useMemo(
    () => items.map((item) => item.texto.trim()).filter((t) => t.length > 0),
    [items]
  );

  const geometry = useMemo(() => getRanchoGeometry(settings), [settings]);
  const pages = useMemo(
    () => paginateRanchoItems(nonEmptyTexts, settings),
    [nonEmptyTexts, settings]
  );

  const perPageControl = (
    <div className="space-y-2">
      <RanchoSliderControl
        id="rancho-per-page"
        label="Prismas por página"
        sliderAriaLabel="Quantidade de prismas por página"
        value={geometry.perPage}
        min={1}
        max={geometry.capacityPerPage}
        step={1}
        unit=""
        onChange={(next) =>
          setSettings((prev) => ({
            ...prev,
            perPage: clampRanchoPerPage(next, geometry.capacityPerPage),
          }))
        }
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-[#A2B1A8]">
          {geometry.perPageAuto
            ? `Automático: ${geometry.perPage} por folha`
            : 'Quantidade definida por você'}
        </span>
        {!geometry.perPageAuto && (
          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, perPage: null }))}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#83B499] hover:text-[#F4E6C4] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Automático</span>
          </button>
        )}
      </div>
    </div>
  );

  const isCustomSettings =
    settings.scalePct !== DEFAULT_RANCHO_SETTINGS.scalePct ||
    settings.fontPt !== DEFAULT_RANCHO_SETTINGS.fontPt ||
    settings.colsPerRow !== DEFAULT_RANCHO_SETTINGS.colsPerRow ||
    settings.perPage !== DEFAULT_RANCHO_SETTINGS.perPage;

  useEffect(() => {
    try {
      setSecureVaultItem(
        STORAGE_KEY,
        JSON.stringify({
          items: items.map((item) => item.texto),
          scalePct: settings.scalePct,
          fontPt: settings.fontPt,
          colsPerRow: settings.colsPerRow,
          perPage: settings.perPage,
          uppercase,
        })
      );
    } catch {
      // Ignore storage quota issues cleanly
    }
  }, [items, settings, uppercase]);

  useEffect(() => {
    const handlePurged = () => {
      setItems(DEFAULT_RANCHO_ITEMS.map((texto) => newRanchoItem(texto)));
      setMenuDraft(DEFAULT_RANCHO_ITEMS.join('\n'));
      setSettings({ ...DEFAULT_RANCHO_SETTINGS });
      setUppercase(false);
      setNotice(null);
    };
    window.addEventListener('siscom:vault-purged', handlePurged);
    return () => window.removeEventListener('siscom:vault-purged', handlePurged);
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof document !== 'undefined' && document.fonts) {
      // Dispara o carregamento da CMU Serif (fonte local) para a prévia.
      try {
        void document.fonts.load(`400 40px ${RANCHO_SERIF_FONT}`);
      } catch {
        // Segue com a fonte de fallback se o carregamento falhar.
      }
      document.fonts.ready.then(() => {
        if (active) setFontsTick((t) => t + 1);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  void fontsTick;

  const handleSeparate = () => {
    const parsed = parseRanchoMenuText(menuDraft);
    if (parsed.length === 0) {
      setNotice('Cole o cardápio primeiro: um item por linha.');
      return;
    }
    setItems(parsed.map((texto) => newRanchoItem(texto)));
    setNotice(`${parsed.length} ${parsed.length === 1 ? 'item separado' : 'itens separados'}.`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setNotice(null);
    try {
      const parsed = await extractRanchoMenuFromFile(file);
      if (parsed.length === 0) {
        setNotice('Não encontrei itens de cardápio nesse arquivo.');
        return;
      }
      setItems(parsed.map((texto) => newRanchoItem(texto)));
      setMenuDraft(parsed.join('\n'));
      setNotice(`${parsed.length} ${parsed.length === 1 ? 'item importado' : 'itens importados'} de ${file.name}.`);
    } catch {
      setNotice('Não consegui ler esse arquivo. Envie um .txt ou .pdf com o cardápio.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (nonEmptyTexts.length === 0) {
      setNotice('Adicione ao menos um item ao cardápio para gerar o PDF.');
      return;
    }
    setExporting('pdf');
    setNotice(null);
    try {
      const blob = await generateRanchoPdfBlob(nonEmptyTexts, settings, uppercase);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `prismas-rancho-a4-${pages.length}f.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`PDF gerado: ${pages.length} ${pages.length === 1 ? 'folha' : 'folhas'}.`);
      void logActivity({
        module: 'prismas',
        action: 'export_rancho_pdf',
        summary: `Exportou PDF de Rancho com ${nonEmptyTexts.length} itens em ${pages.length} folha(s)`,
      });
    } catch {
      setNotice('Erro ao gerar PDF.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPng = async () => {
    if (nonEmptyTexts.length === 0) {
      setNotice('Adicione ao menos um item ao cardápio para gerar o PNG.');
      return;
    }
    setExporting('png');
    setNotice(null);
    try {
      for (let i = 0; i < pages.length; i++) {
        const blob = await generateRanchoPngBlob(pages[i], settings, uppercase);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `prismas-rancho-a4-pagina-${i + 1}.png`;
        a.click();
        URL.revokeObjectURL(url);
        if (i < pages.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
      setNotice(`PNG gerado: ${pages.length} ${pages.length === 1 ? 'folha' : 'folhas'}.`);
      void logActivity({
        module: 'prismas',
        action: 'export_rancho_png',
        summary: `Exportou PNG de Rancho com ${nonEmptyTexts.length} itens em ${pages.length} folha(s)`,
      });
    } catch {
      setNotice('Erro ao gerar PNG.');
    } finally {
      setExporting(null);
    }
  };

  const handlePrint = () => {
    if (nonEmptyTexts.length === 0) {
      setNotice('Adicione ao menos um item ao cardápio para imprimir.');
      return;
    }
    setNotice(null);
    void logActivity({
      module: 'prismas',
      action: 'print_rancho',
      summary: `Imprimiu Rancho com ${nonEmptyTexts.length} itens em ${pages.length} folha(s)`,
    });
    window.print();
  };

  const updateItem = (id: string, texto: string) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, texto } : item)));
  };

  const deleteItem = (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const menuPanel = (
    <RanchoMenuPanel
      menuDraft={menuDraft}
      onMenuDraftChange={setMenuDraft}
      onSeparate={handleSeparate}
      items={items}
      onItemChange={updateItem}
      onItemDelete={deleteItem}
      onAddItem={() => setItems((prev) => [...prev, newRanchoItem('')])}
      onUploadClick={() => fileInputRef.current?.click()}
      uploading={uploading}
    />
  );

  const tabletDrawer: TabletWorkspaceDrawer | null = menuDrawerOpen
    ? {
        title: `Cardápio (${items.length})`,
        anchor: 'bottom',
        onClose: () => setMenuDrawerOpen(false),
        content: (
          <div className="space-y-5">
            {menuPanel}
            <div className="space-y-3 pt-4 border-t border-white/8">
              <span className="siscom-field-label">Folha A4</span>
              {perPageControl}
            </div>
          </div>
        ),
      }
    : null;

  const resetSettings = () => setSettings({ ...DEFAULT_RANCHO_SETTINGS });

  return (
    <WorkspaceSplitLayout
      sidebarWidthClass="lg:w-[285px] xl:w-[310px]"
      rightSidebarWidthClass="lg:w-[285px] xl:w-[315px]"
      tabletDrawer={tabletDrawer}
      tabletTopBar={
        <TabletRibbonRow className="justify-between">
          <TabletRibbonGroup>
            <TabletRibbonButton
              chevron
              open={menuDrawerOpen}
              onClick={() => setMenuDrawerOpen((prev) => !prev)}
              icon={<PencilLine className="w-3.5 h-3.5 text-[#E5C17B]" />}
              badge={`${items.length} ${items.length === 1 ? 'item' : 'itens'}`}
            >
              Cardápio
            </TabletRibbonButton>
            {notice && (
              <button
                type="button"
                onClick={() => setNotice(null)}
                className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border whitespace-nowrap cursor-pointer ${
                  notice.startsWith('Erro') || notice.startsWith('Não')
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
              disabled={exporting !== null || nonEmptyTexts.length === 0}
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
              disabled={exporting !== null || nonEmptyTexts.length === 0}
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
              disabled={nonEmptyTexts.length === 0}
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
              variant={uppercase ? 'active' : 'default'}
              onClick={() => setUppercase((prev) => !prev)}
            >
              AA Maiúsculas
            </TabletRibbonButton>
          </TabletRibbonGroup>

          <TabletRibbonDivider />

          <TabletRibbonGroup>
            <TabletRibbonSegment
              ariaLabel="Prismas por linha"
              value={String(geometry.cols) as '1' | '2'}
              onChange={(val) =>
                setSettings((prev) => ({
                  ...prev,
                  colsPerRow: clampRanchoColsPerRow(Number(val)),
                }))
              }
              options={[
                { value: '1', label: '1/linha' },
                { value: '2', label: '2/linha' },
              ]}
            />
          </TabletRibbonGroup>

          <TabletRibbonDivider />

          <TabletRibbonGroup>
            <div className="inline-flex items-center gap-1 bg-black/35 border border-white/[0.11] rounded-xl px-2 py-1 shrink-0">
              <span className="text-[11px] font-medium text-[#A2B1A8] px-1">Prisma</span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Diminuir tamanho do prisma"
                disabled={settings.scalePct <= RANCHO_MIN_SCALE_PCT}
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    scalePct: clampRanchoScalePct(prev.scalePct - 10),
                  }))
                }
              >
                <Minus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
              <span className="font-mono text-xs text-[#F4E6C4] w-11 text-center">
                {settings.scalePct}%
              </span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Aumentar tamanho do prisma"
                disabled={settings.scalePct >= RANCHO_MAX_SCALE_PCT}
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    scalePct: clampRanchoScalePct(prev.scalePct + 10),
                  }))
                }
              >
                <Plus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
            </div>

            <div className="inline-flex items-center gap-1 bg-black/35 border border-white/[0.11] rounded-xl px-2 py-1 shrink-0">
              <span className="text-[11px] font-medium text-[#A2B1A8] px-1">Texto</span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Diminuir tamanho do texto"
                disabled={settings.fontPt <= RANCHO_MIN_FONT_PT}
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    fontPt: clampRanchoFontPt(prev.fontPt - 2),
                  }))
                }
              >
                <Minus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
              <span className="font-mono text-xs text-[#F4E6C4] w-11 text-center">
                {settings.fontPt}pt
              </span>
              <TabletRibbonIconButton
                className="!w-8 !h-8 !rounded-lg"
                aria-label="Aumentar tamanho do texto"
                disabled={settings.fontPt >= RANCHO_MAX_FONT_PT}
                onClick={() =>
                  setSettings((prev) => ({
                    ...prev,
                    fontPt: clampRanchoFontPt(prev.fontPt + 2),
                  }))
                }
              >
                <Plus className="w-3.5 h-3.5" />
              </TabletRibbonIconButton>
            </div>

            {isCustomSettings && (
              <TabletRibbonButton
                onClick={resetSettings}
                icon={<RotateCcw className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Padrão
              </TabletRibbonButton>
            )}
          </TabletRibbonGroup>
        </TabletRibbonRow>
      }
      sidebar={
        <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
          <div className="flex items-center gap-2">
            <UtensilsCrossed className="w-4 h-4 text-[#E5C17B]" />
            <span className="font-display font-semibold text-[#F4E6C4] text-sm">Rancho</span>
            <span className="font-mono text-[10px] text-[#E5C17B]">A4 210×297mm</span>
          </div>

          {menuPanel}

          <div className="pt-4 border-t border-white/8 space-y-2.5">
            <span className="siscom-field-label">Exportar</span>
            <button
              type="button"
              disabled={exporting !== null || nonEmptyTexts.length === 0}
              onClick={handleDownloadPdf}
              className="siscom-btn siscom-btn-primary w-full text-xs"
            >
              {exporting === 'pdf' ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>
                {exporting === 'pdf'
                  ? 'Gerando...'
                  : `Baixar PDF (${pages.length} ${pages.length === 1 ? 'folha' : 'folhas'})`}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exporting !== null || nonEmptyTexts.length === 0}
                onClick={handleDownloadPng}
                className="siscom-btn siscom-btn-secondary text-xs"
              >
                {exporting === 'png' ? (
                  <SiscomSpinner className="w-3.5 h-3.5" tone="olive" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-[#83B499]" />
                )}
                <span>{exporting === 'png' ? 'Gerando...' : 'PNG'}</span>
              </button>

              <button
                type="button"
                disabled={nonEmptyTexts.length === 0}
                onClick={handlePrint}
                className="siscom-btn siscom-btn-secondary text-xs"
              >
                <Printer className="w-3.5 h-3.5 text-[#83B499]" />
                <span>Imprimir</span>
              </button>
            </div>
          </div>

          <AnimatePresence>
            {notice && (
              <SiscomAlert
                tone={notice.startsWith('Erro') || notice.startsWith('Não') ? 'error' : 'success'}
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
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label">Texto e Estilo</span>
              {isCustomSettings && (
                <button
                  type="button"
                  onClick={resetSettings}
                  className="inline-flex items-center gap-1 text-[11px] font-mono text-[#83B499] hover:text-[#F4E6C4] transition-colors cursor-pointer"
                  title="Restaurar tamanho padrão"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Padrão</span>
                </button>
              )}
            </div>
            <label
              htmlFor="rancho-uppercase-toggle"
              className="siscom-liquid-subcard rounded-lg px-3 min-h-[42px] flex items-center justify-between gap-3 cursor-pointer select-none"
            >
              <span className="text-xs font-medium text-[#E4EAE6]">Sempre maiúsculas</span>
              <input
                id="rancho-uppercase-toggle"
                type="checkbox"
                checked={uppercase}
                onChange={(e) => setUppercase(e.target.checked)}
                className="h-4 w-4 accent-[#2D5A43] rounded cursor-pointer"
              />
            </label>

            <RanchoSliderControl
              id="rancho-font"
              label="Tamanho do texto"
              sliderAriaLabel="Tamanho da fonte do texto do rancho"
              value={settings.fontPt}
              min={RANCHO_MIN_FONT_PT}
              max={RANCHO_MAX_FONT_PT}
              step={1}
              unit="pt"
              onChange={(next) =>
                setSettings((prev) => ({ ...prev, fontPt: clampRanchoFontPt(next) }))
              }
            />

            <RanchoSliderControl
              id="rancho-scale"
              label="Tamanho do prisma"
              sliderAriaLabel="Tamanho do prisma do rancho em porcentagem"
              value={settings.scalePct}
              min={RANCHO_MIN_SCALE_PCT}
              max={RANCHO_MAX_SCALE_PCT}
              step={5}
              unit="%"
              onChange={(next) =>
                setSettings((prev) => ({ ...prev, scalePct: clampRanchoScalePct(next) }))
              }
            />
          </div>

          <div className="space-y-3 pt-4 border-t border-white/8">
            <span className="siscom-field-label">Folha A4</span>
            <div className="space-y-2">
              <span className="siscom-field-label">Prismas por linha</span>
              <SiscomSegmentedTabs
                layoutId="rancho-cols-tabs"
                ariaLabel="Prismas por linha"
                value={String(geometry.cols) as '1' | '2'}
                onChange={(val) =>
                  setSettings((prev) => ({
                    ...prev,
                    colsPerRow: clampRanchoColsPerRow(Number(val)),
                  }))
                }
                options={[
                  { value: '1', label: '1 por linha' },
                  { value: '2', label: '2 por linha' },
                ]}
              />
              {geometry.maxCols === 1 && (
                <p className="text-[11px] text-[#A2B1A8] leading-relaxed">
                  No tamanho atual só cabe 1 prisma por linha.
                </p>
              )}
            </div>
            {perPageControl}
            <p className="text-xs text-[#A2B1A8] leading-relaxed">
              {geometry.cols === 2
                ? '2 prismas por linha, dividindo a linha central de corte.'
                : '1 prisma por linha, centralizado.'}{' '}
              {pages.length} {pages.length === 1 ? 'folha' : 'folhas'} no total.
            </p>
            <p className="text-xs text-[#A2B1A8] leading-relaxed">
              Cada prisma tem a comida nas duas faces: a de cima sai invertida para ficar
              certa quando você dobrar na linha tracejada.
            </p>
          </div>
        </div>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.pdf"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={handleFileChange}
      />
      <div className="w-full min-h-full flex flex-col items-center print-wrapper">
        {nonEmptyTexts.length === 0 ? (
          <div className="no-print w-full max-w-[520px] mt-10 rounded-xl border border-white/15 bg-white/[0.04] p-6 text-center space-y-2">
            <UtensilsCrossed className="w-6 h-6 text-[#E5C17B] mx-auto" />
            <p className="text-sm font-medium text-[#F4E6C4]">Monte o cardápio do rancho</p>
            <p className="text-xs text-[#A2B1A8] leading-relaxed">
              Cole o cardápio ao lado (um item por linha) e toque em “Separar itens”, ou suba
              um arquivo .txt ou .pdf com o cardápio. Cada item vira um prisma com a comida
              escrita nas duas faces.
            </p>
          </div>
        ) : (
          pages.map((pageItems, pageIdx) => (
            <div key={`rancho-page-${pageIdx}`} className="w-full flex flex-col items-center">
              <span className="no-print font-mono text-[11px] text-[#83B499] mb-2">
                Folha {pageIdx + 1} de {pages.length}
              </span>
              <PinchZoomSheetFrame
                maxWidthClass="max-w-[620px]"
                className="rounded-lg border border-white/15 shadow-2xl bg-white"
              >
                <div className="print-page-item w-full bg-white">
                  <RanchoSheetPreview
                    pageItems={pageItems}
                    settings={settings}
                    uppercase={uppercase}
                    pageLabel={`folha ${pageIdx + 1} de ${pages.length}`}
                  />
                </div>
              </PinchZoomSheetFrame>
            </div>
          ))
        )}
      </div>
    </WorkspaceSplitLayout>
  );
};
