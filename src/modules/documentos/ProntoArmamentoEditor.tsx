import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  Shield,
  Sliders,
  Trash2,
  Type,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import {
  BRASAO_REPUBLICA_PATH,
  PORTRAIT_A4_H_MM,
  PORTRAIT_A4_W_MM,
  computeProntoPortraitMetrics,
  computeProntoValue,
  createDefaultProntoArmamentoDocument,
  generateProntoArmamentoCsvBlob,
  generateProntoArmamentoPdfBlob,
  generateProntoArmamentoWordBlob,
  getLacreCharArray,
  type ArmamentoItem,
  type LacreEntry,
  type ProntoArmamentoDocument,
} from './prontoArmamentoExport';
import {
  useTabletCanvasBounds,
  WorkspaceSplitLayout,
  type TabletWorkspaceDrawer,
} from '../../shared/WorkspaceSplitLayout';
import {
  deliverPdfBlob,
  waitForNextPaint,
  type PdfDeliveryMode,
} from '../../shared/nativeShare';
import { useTabletPortrait } from '../../shared/useTabletPortrait';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonRow,
} from '../../shared/TabletRibbonPrimitives';
import { SiscomAlert, SiscomProgressButton, SiscomSpinner } from '../../shared/ui';
import { logActivity } from '../../core/audit/activityLogger';

const PORTRAIT_A4_W_PX = (PORTRAIT_A4_W_MM / 25.4) * 96;
const PORTRAIT_A4_H_PX = (PORTRAIT_A4_H_MM / 25.4) * 96;

const MONTH_NAMES_PT_UPPER = [
  'JANEIRO',
  'FEVEREIRO',
  'MARÇO',
  'ABRIL',
  'MAIO',
  'JUNHO',
  'JULHO',
  'AGOSTO',
  'SETEMBRO',
  'OUTUBRO',
  'NOVEMBRO',
  'DEZEMBRO',
];

const PortraitA4FitStage: React.FC<{
  zoom: number;
  padTopMm: number;
  padXMm: number;
  padBottomMm: number;
  fontFamily: string;
  children: React.ReactNode;
}> = ({ zoom, padTopMm, padXMm, padBottomMm, fontFamily, children }) => {
  const tabletBounds = useTabletCanvasBounds();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(0);

  useEffect(() => {
    if (tabletBounds) return;
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setStageWidth(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [tabletBounds]);

  if (tabletBounds && tabletBounds.width > 0 && tabletBounds.height > 0) {
    const fitScale = Math.max(
      0.24,
      Math.min(
        (tabletBounds.width - 6) / PORTRAIT_A4_W_PX,
        (tabletBounds.height - 6) / PORTRAIT_A4_H_PX
      )
    );
    const effectiveScale = fitScale * (zoom / 100);
    const boxW = Math.round(PORTRAIT_A4_W_PX * effectiveScale);
    const boxH = Math.round(PORTRAIT_A4_H_PX * effectiveScale);

    return (
      <div className="w-full min-h-full overflow-auto flex items-start justify-center print-wrapper">
        <div
          style={{ width: `${boxW}px`, height: `${boxH}px` }}
          className="print-zoom-reset relative overflow-hidden shrink-0 my-auto"
        >
          <div
            style={{
              width: `${PORTRAIT_A4_W_MM}mm`,
              height: `${PORTRAIT_A4_H_MM}mm`,
              padding: `${padTopMm}mm ${padXMm}mm ${padBottomMm}mm ${padXMm}mm`,
              transform: `scale(${effectiveScale})`,
              transformOrigin: 'top left',
              fontFamily: `"${fontFamily}", "Times New Roman", serif`,
            }}
            className="print-a4-portrait bg-white text-black shadow-2xl border border-white/15 box-border flex flex-col shrink-0"
          >
            {children}
          </div>
        </div>
      </div>
    );
  }

  const baseFitScale =
    stageWidth > 0
      ? Math.min(1, Math.max(0.28, (stageWidth - 4) / PORTRAIT_A4_W_PX))
      : 1;
  const effectiveScale = baseFitScale * (zoom / 100);
  const boxW = Math.round(PORTRAIT_A4_W_PX * effectiveScale);
  const boxH = Math.round(PORTRAIT_A4_H_PX * effectiveScale);

  return (
    <div
      ref={stageRef}
      className="w-full overflow-x-auto pb-6 flex justify-center print-wrapper"
    >
      <div
        style={{ width: `${boxW}px`, height: `${boxH}px` }}
        className="print-zoom-reset relative overflow-hidden shrink-0"
      >
        <div
          style={{
            width: `${PORTRAIT_A4_W_MM}mm`,
            height: `${PORTRAIT_A4_H_MM}mm`,
            padding: `${padTopMm}mm ${padXMm}mm ${padBottomMm}mm ${padXMm}mm`,
            transform: effectiveScale !== 1 ? `scale(${effectiveScale})` : undefined,
            transformOrigin: 'top left',
            fontFamily: `"${fontFamily}", "Times New Roman", serif`,
          }}
          className="print-a4-portrait bg-white text-black shadow-2xl border border-white/15 box-border flex flex-col shrink-0"
        >
          {children}
        </div>
      </div>
    </div>
  );
};

export interface ProntoArmamentoEditorProps {
  doc: ProntoArmamentoDocument;
  onUpdate: (updater: (prev: ProntoArmamentoDocument) => ProntoArmamentoDocument) => void;
  onBackToFolder: () => void;
  externalDownloadSignal?: number;
}

export const ProntoArmamentoEditor: React.FC<ProntoArmamentoEditorProps> = ({
  doc,
  onUpdate,
  onBackToFolder,
  externalDownloadSignal,
}) => {
  const isTabletPortrait = useTabletPortrait();
  const [zoom, setZoom] = useState<number>(() => (isTabletPortrait ? 100 : 90));
  const [exporting, setExporting] = useState<'pdf' | 'share' | 'word' | 'csv' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tabletDrawer, setTabletDrawer] = useState<'itens' | 'cabecalho' | 'lacres' | null>(null);
  const [newArmamentoName, setNewArmamentoName] = useState('');
  const [sequenceStart, setSequenceStart] = useState('6350821');

  useEffect(() => {
    if (isTabletPortrait) setZoom(100);
  }, [isTabletPortrait]);

  const metrics = useMemo(() => computeProntoPortraitMetrics(doc), [doc]);

  const totals = useMemo(() => {
    let existente = 0;
    let destino = 0;
    let pronto = 0;
    for (const item of doc.items) {
      existente += parseInt(item.existente.replace(/\D/g, ''), 10) || 0;
      destino += parseInt(item.destino.replace(/\D/g, ''), 10) || 0;
      pronto += parseInt(item.pronto.replace(/\D/g, ''), 10) || 0;
    }
    return { existente, destino, pronto };
  }, [doc.items]);

  const handleExportPdf = async (delivery: PdfDeliveryMode = 'download') => {
    setExporting(delivery === 'share' ? 'share' : 'pdf');
    setNotice(null);
    try {
      if (delivery === 'download') {
        await waitForNextPaint();
      }
      const blob = await generateProntoArmamentoPdfBlob(doc);
      const slug =
        doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'pronto-armamento';
      const filename = `${slug}-a4.pdf`;
      const result = await deliverPdfBlob(blob, filename, delivery, doc.title);
      if (result === 'fallback-downloaded') {
        setNotice('PDF baixado (compartilhamento nativo indisponível neste navegador).');
      }
      if (result !== 'cancelled') {
        void logActivity({
          module: 'documentos',
          action: 'export_pdf',
          summary: `${delivery === 'share' ? 'Compartilhou' : 'Exportou'} PDF do documento: ${doc.title}`,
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

  const handleDownloadWord = () => {
    setExporting('word');
    setNotice(null);
    try {
      const blob = generateProntoArmamentoWordBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug =
        doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'pronto-armamento';
      a.download = `${slug}.doc`;
      a.click();
      URL.revokeObjectURL(url);
      void logActivity({
        module: 'documentos',
        action: 'export_word',
        summary: `Exportou Word do documento: ${doc.title}`,
      });
    } catch {
      setNotice('Erro ao gerar .doc.');
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadCsv = () => {
    setExporting('csv');
    try {
      const blob = generateProntoArmamentoCsvBlob(doc);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug =
        doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'pronto-armamento';
      a.download = `${slug}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      void logActivity({
        module: 'documentos',
        action: 'export_csv',
        summary: `Exportou CSV do documento: ${doc.title}`,
      });
    } finally {
      setExporting(null);
    }
  };

  const handleRestoreBuiltIn = () => {
    if (!doc.isBuiltIn) return;
    const restored = createDefaultProntoArmamentoDocument();
    onUpdate(() => restored);
    setNotice('Padrão restaurado.');
  };

  const handleFillTodayDate = () => {
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = MONTH_NAMES_PT_UPPER[now.getMonth()] || '';
    const year = String(now.getFullYear());
    onUpdate((prev) => ({
      ...prev,
      dateDay: day,
      dateMonth: month,
      dateYear: year,
    }));
  };

  const handleFillCurrentTime = () => {
    const now = new Date();
    onUpdate((prev) => ({
      ...prev,
      closingHour: String(now.getHours()).padStart(2, '0'),
      closingMinute: String(now.getMinutes()).padStart(2, '0'),
    }));
  };

  const handleUpdateItem = (itemId: string, patch: Partial<ArmamentoItem>) => {
    onUpdate((prev) => ({
      ...prev,
      items: prev.items.map((it) => {
        if (it.id !== itemId) return it;
        const next: ArmamentoItem = { ...it, ...patch };
        if (
          prev.autoCalcPronto &&
          (patch.existente !== undefined || patch.destino !== undefined) &&
          patch.pronto === undefined
        ) {
          next.pronto = computeProntoValue(next.existente, next.destino);
        }
        return next;
      }),
    }));
  };

  const handleAddItem = (e?: React.FormEvent) => {
    e?.preventDefault();
    const name = newArmamentoName.trim() || 'Novo Armamento / Material';
    onUpdate((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: `arm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name,
          existente: '01',
          destino: '00',
          pronto: '01',
        },
      ],
    }));
    setNewArmamentoName('');
  };

  const handleRemoveItem = (itemId: string) => {
    if (doc.items.length <= 1) return;
    onUpdate((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== itemId),
    }));
  };

  const handleUpdateLacre = (
    side: 'left' | 'right',
    rowIdx: number,
    patch: Partial<LacreEntry>
  ) => {
    onUpdate((prev) => {
      const key = side === 'left' ? 'leftLacres' : 'rightLacres';
      const arr = [...prev[key]];
      while (arr.length <= rowIdx) {
        arr.push({
          id: `lac-${side}-${Date.now()}-${arr.length}`,
          label: '',
          code: '',
        });
      }
      arr[rowIdx] = { ...arr[rowIdx], ...patch };
      return { ...prev, [key]: arr };
    });
  };

  const handleUpdateLacreDigit = (
    side: 'left' | 'right',
    rowIdx: number,
    digitIdx: number,
    rawVal: string
  ) => {
    const digits = doc.lacreDigits || 7;
    const cleaned = rawVal.replace(/\s+/g, '');
    const arr = side === 'left' ? doc.leftLacres : doc.rightLacres;
    const current = getLacreCharArray(arr[rowIdx]?.code || '', digits);

    if (cleaned.length > 1) {
      // Paste or multi-char fill starting from digitIdx
      for (let i = 0; i < cleaned.length && digitIdx + i < digits; i++) {
        current[digitIdx + i] = cleaned[i];
      }
    } else {
      current[digitIdx] = cleaned;
    }
    handleUpdateLacre(side, rowIdx, { code: current.join('') });
  };

  const handleAddLacrePair = () => {
    onUpdate((prev) => {
      const nextLeftNum = prev.leftLacres.length + 1;
      const nextRightNum = prev.leftLacres.length + prev.rightLacres.length + 2;
      return {
        ...prev,
        leftLacres: [
          ...prev.leftLacres,
          { id: `lac-l-${Date.now()}`, label: `Janela ${nextLeftNum}`, code: '' },
        ],
        rightLacres: [
          ...prev.rightLacres,
          { id: `lac-r-${Date.now()}`, label: `Ponto ${nextRightNum}`, code: '' },
        ],
      };
    });
  };

  const handleRemoveLastLacrePair = () => {
    const maxRows = Math.max(doc.leftLacres.length, doc.rightLacres.length);
    if (maxRows <= 1) return;
    onUpdate((prev) => ({
      ...prev,
      leftLacres: prev.leftLacres.slice(0, maxRows - 1),
      rightLacres: prev.rightLacres.slice(0, maxRows - 1),
    }));
  };

  const handleApplySequentialLacres = () => {
    const baseNum = parseInt(sequenceStart.replace(/\D/g, ''), 10);
    if (Number.isNaN(baseNum)) return;
    const width = Math.max(doc.lacreDigits || 7, sequenceStart.replace(/\D/g, '').length);
    onUpdate((prev) => {
      let cur = baseNum;
      const nextLeft = prev.leftLacres.map((l) => ({
        ...l,
        code: String(cur++).padStart(width, '0').slice(-prev.lacreDigits),
      }));
      const nextRight = prev.rightLacres.map((r) => ({
        ...r,
        code: String(cur++).padStart(width, '0').slice(-prev.lacreDigits),
      }));
      return {
        ...prev,
        leftLacres: nextLeft,
        rightLacres: nextRight,
      };
    });
    setNotice('Numeração sequencial de lacres aplicada.');
  };

  const toggleTabletDrawer = (key: 'itens' | 'cabecalho' | 'lacres') => {
    setTabletDrawer((prev) => (prev === key ? null : key));
  };

  const lacreRowCount = Math.max(doc.leftLacres.length, doc.rightLacres.length, 1);
  const digits = Math.max(4, Math.min(10, doc.lacreDigits || 7));

  const renderHeaderControls = () => (
    <div className="space-y-3">
      <label className="flex items-center justify-between gap-2 text-xs text-[#C7D2CC] cursor-pointer select-none">
        <span>Exibir Brasão da República</span>
        <input
          type="checkbox"
          checked={doc.showBrasao}
          onChange={(e) => onUpdate((d) => ({ ...d, showBrasao: e.target.checked }))}
          className="h-4 w-4 accent-[#2D5A43]"
        />
      </label>

      <div className="space-y-1.5">
        <label className="block text-[11px] text-[#98A89F]">Título do documento</label>
        <input
          type="text"
          value={doc.title}
          onChange={(e) => onUpdate((d) => ({ ...d, title: e.target.value }))}
          className="siscom-input w-full !min-h-[36px] px-2.5 text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[#98A89F]">Linhas do cabeçalho militar</span>
          <button
            type="button"
            onClick={() => onUpdate((d) => ({ ...d, headerLines: [...d.headerLines, ''] }))}
            className="text-[11px] text-[#83B499] hover:text-[#B4E0C7] inline-flex items-center gap-0.5 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Linha</span>
          </button>
        </div>
        <div className="space-y-1.5">
          {doc.headerLines.map((line, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <input
                type="text"
                value={line}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdate((d) => ({
                    ...d,
                    headerLines: d.headerLines.map((l, i) => (i === idx ? val : l)),
                  }));
                }}
                className="siscom-input flex-1 !min-h-[32px] px-2 text-[11px]"
              />
              {doc.headerLines.length > 1 && (
                <button
                  type="button"
                  title="Remover linha"
                  onClick={() =>
                    onUpdate((d) => ({
                      ...d,
                      headerLines: d.headerLines.filter((_, i) => i !== idx),
                    }))
                  }
                  className="siscom-btn siscom-btn-danger !min-h-[32px] !min-w-[32px] px-0 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-[#98A89F]">Campos de Visto ({doc.vistoSlots.length})</span>
          {doc.vistoSlots.length < 5 && (
            <button
              type="button"
              onClick={() =>
                onUpdate((d) => ({
                  ...d,
                  vistoSlots: [
                    ...d.vistoSlots,
                    { id: `visto-${Date.now()}`, topLabel: 'Visto', roleLabel: 'Cargo' },
                  ],
                }))
              }
              className="text-[11px] text-[#83B499] hover:text-[#B4E0C7] inline-flex items-center gap-0.5 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Visto</span>
            </button>
          )}
        </div>
        <div className="space-y-1.5">
          {doc.vistoSlots.map((slot, idx) => (
            <div key={slot.id} className="flex items-center gap-1.5">
              <input
                type="text"
                value={slot.roleLabel}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdate((d) => ({
                    ...d,
                    vistoSlots: d.vistoSlots.map((v, i) =>
                      i === idx ? { ...v, roleLabel: val } : v
                    ),
                  }));
                }}
                placeholder="Ex.: Sub CMT"
                className="siscom-input flex-1 !min-h-[32px] px-2 text-[11px]"
              />
              {doc.vistoSlots.length > 1 && (
                <button
                  type="button"
                  title="Remover visto"
                  onClick={() =>
                    onUpdate((d) => ({
                      ...d,
                      vistoSlots: d.vistoSlots.filter((_, i) => i !== idx),
                    }))
                  }
                  className="siscom-btn siscom-btn-danger !min-h-[32px] !min-w-[32px] px-0 shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const renderLacresControls = () => (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1 text-[11px] text-[#98A89F]">
          <span>Título da seção</span>
          <input
            type="text"
            value={doc.lacresTitle}
            onChange={(e) => onUpdate((d) => ({ ...d, lacresTitle: e.target.value }))}
            className="siscom-input w-full !min-h-[34px] px-2 text-xs"
          />
        </label>
        <label className="space-y-1 text-[11px] text-[#98A89F]">
          <span>Dígitos por lacre</span>
          <input
            type="number"
            min={4}
            max={10}
            value={digits}
            onChange={(e) =>
              onUpdate((d) => ({
                ...d,
                lacreDigits: Math.max(4, Math.min(10, Number(e.target.value) || 7)),
              }))
            }
            className="siscom-input w-full !min-h-[34px] px-2 font-mono text-xs"
          />
        </label>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleAddLacrePair}
          className="siscom-btn siscom-btn-secondary flex-1 !min-h-[34px] text-[11px]"
        >
          <Plus className="w-3.5 h-3.5 text-[#83B499]" />
          <span>+ Linha de lacres</span>
        </button>
        {lacreRowCount > 1 && (
          <button
            type="button"
            onClick={handleRemoveLastLacrePair}
            className="siscom-btn siscom-btn-danger !min-h-[34px] px-2.5 text-[11px]"
            title="Remover última linha de lacres"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="rounded-lg border border-white/[0.08] bg-black/25 p-2.5 space-y-2">
        <div className="text-[10px] uppercase tracking-wider text-[#DFBC75] font-semibold">
          Preencher lacres em sequência
        </div>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={sequenceStart}
            onChange={(e) => setSequenceStart(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="Ex.: 6350821"
            className="siscom-input flex-1 !min-h-[34px] px-2 font-mono text-xs"
          />
          <button
            type="button"
            onClick={handleApplySequentialLacres}
            className="siscom-btn siscom-btn-gold !min-h-[34px] px-2.5 text-[11px] shrink-0"
          >
            Numerar
          </button>
        </div>
      </div>
    </div>
  );

  const activeTabletDrawer: TabletWorkspaceDrawer | null = (() => {
    if (!tabletDrawer) return null;
    if (tabletDrawer === 'cabecalho') {
      return {
        title: 'Cabeçalho e Vistos',
        anchor: 'top',
        onClose: () => setTabletDrawer(null),
        content: renderHeaderControls(),
      };
    }
    if (tabletDrawer === 'lacres') {
      return {
        title: `Lacres (${lacreRowCount * 2} pontos)`,
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        content: renderLacresControls(),
      };
    }
    return {
      title: `Armamentos (${doc.items.length})`,
      anchor: 'top',
      onClose: () => setTabletDrawer(null),
      content: (
        <div className="space-y-3">
          <form onSubmit={handleAddItem} className="flex items-center gap-2">
            <input
              type="text"
              value={newArmamentoName}
              onChange={(e) => setNewArmamentoName(e.target.value)}
              placeholder="Nome do novo armamento/material..."
              className="siscom-input flex-1 !min-h-[36px] px-2.5 text-xs"
            />
            <button type="submit" className="siscom-btn siscom-btn-primary !min-h-[36px] px-3 text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Adicionar</span>
            </button>
          </form>
          <label className="flex items-center gap-2 text-xs text-[#C7D2CC] cursor-pointer">
            <input
              type="checkbox"
              checked={doc.autoCalcPronto}
              onChange={(e) => onUpdate((d) => ({ ...d, autoCalcPronto: e.target.checked }))}
              className="h-4 w-4 accent-[#2D5A43]"
            />
            <span>Calcular Pronto automaticamente (Existente − Destino)</span>
          </label>
        </div>
      ),
    };
  })();

  return (
    <>
      <style>{`@media print { @page { size: A4 portrait; margin: 0; } }`}</style>

      <WorkspaceSplitLayout
        sidebarWidthClass="lg:w-[300px] xl:w-[325px]"
        rightSidebarWidthClass="lg:w-[260px] xl:w-[285px]"
        tabletDrawer={activeTabletDrawer}
        tabletTopBar={
          <TabletRibbonRow className="justify-between">
            <TabletRibbonGroup>
              <TabletRibbonButton
                onClick={() => {
                  setTabletDrawer(null);
                  onBackToFolder();
                }}
                icon={<ArrowLeft className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Pasta
              </TabletRibbonButton>

              {doc.isBuiltIn && (
                <TabletRibbonButton
                  onClick={handleRestoreBuiltIn}
                  icon={<RotateCcw className="w-3.5 h-3.5 text-[#83B499]" />}
                >
                  Padrão
                </TabletRibbonButton>
              )}

              <TabletRibbonDivider />

              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'itens'}
                onClick={() => toggleTabletDrawer('itens')}
                icon={<Shield className="w-3.5 h-3.5 text-[#E5C17B]" />}
                badge={doc.items.length}
              >
                Itens
              </TabletRibbonButton>

              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'cabecalho'}
                onClick={() => toggleTabletDrawer('cabecalho')}
                icon={<Type className="w-3.5 h-3.5 text-[#E5C17B]" />}
              >
                Cabeçalho
              </TabletRibbonButton>
            </TabletRibbonGroup>

            <TabletRibbonGroup>
              {notice && (
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border whitespace-nowrap cursor-pointer ${
                    notice.toLowerCase().includes('erro')
                      ? 'bg-red-950/60 border-red-400/35 text-red-200'
                      : 'bg-[#2D5A43]/40 border-[#8AC0A3]/35 text-[#D8F0E2]'
                  }`}
                >
                  {notice}
                </button>
              )}

              <TabletRibbonButton
                variant="primary"
                disabled={exporting !== null}
                onClick={handleDownloadPdf}
                icon={
                  exporting === 'pdf' ? (
                    <SiscomSpinner tone="light" className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )
                }
              >
                {exporting === 'pdf' ? 'Gerando...' : 'PDF'}
              </TabletRibbonButton>

              <TabletRibbonButton
                variant="gold"
                disabled={exporting !== null}
                onClick={handleSharePdf}
                icon={
                  exporting === 'share' ? (
                    <SiscomSpinner tone="gold" className="w-3.5 h-3.5" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )
                }
              >
                {exporting === 'share' ? 'Abrindo...' : 'Compartilhar'}
              </TabletRibbonButton>

              <TabletRibbonButton
                disabled={exporting !== null}
                onClick={handleDownloadWord}
                icon={<FileText className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Word
              </TabletRibbonButton>

              <TabletRibbonButton
                onClick={() => window.print()}
                icon={<Printer className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Imprimir
              </TabletRibbonButton>
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        tabletBottomBar={
          <TabletRibbonRow className="justify-between">
            <TabletRibbonGroup>
              <TabletRibbonButton
                onClick={handleFillTodayDate}
                icon={<Calendar className="w-3.5 h-3.5 text-[#E5C17B]" />}
              >
                Data hoje
              </TabletRibbonButton>
              <TabletRibbonButton
                onClick={handleFillCurrentTime}
                icon={<Clock className="w-3.5 h-3.5 text-[#E5C17B]" />}
              >
                Hora atual
              </TabletRibbonButton>
              <select
                aria-label="Zoom da folha A4"
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="siscom-input !w-auto min-w-[100px] !min-h-[40px] !px-2.5 !rounded-xl font-mono text-xs shrink-0"
              >
                <option value={75}>Zoom 75%</option>
                <option value={90}>Zoom 90%</option>
                <option value={100}>Zoom 100%</option>
                <option value={115}>Zoom 115%</option>
              </select>
            </TabletRibbonGroup>

            <TabletRibbonGroup>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'lacres'}
                onClick={() => toggleTabletDrawer('lacres')}
                icon={<Lock className="w-3.5 h-3.5 text-[#E5C17B]" />}
              >
                Lacres
              </TabletRibbonButton>
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        sidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3.5">
              <button
                type="button"
                onClick={onBackToFolder}
                className="siscom-btn siscom-btn-secondary min-h-[38px] px-3 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#83B499]" />
                <span>Pasta</span>
              </button>

              {doc.isBuiltIn && (
                <button
                  type="button"
                  onClick={handleRestoreBuiltIn}
                  className="siscom-btn siscom-btn-secondary min-h-[38px] px-3 text-[11px]"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#83B499]" />
                  <span>Padrão</span>
                </button>
              )}
            </div>

            {/* Quick Data & Horário */}
            <div className="space-y-2.5">
              <span className="siscom-field-label">Data e Fechamento</span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleFillTodayDate}
                  className="siscom-btn siscom-btn-gold !min-h-[36px] text-[11px]"
                >
                  <Calendar className="w-3.5 h-3.5 text-[#E5C17B]" />
                  <span>Data de hoje</span>
                </button>
                <button
                  type="button"
                  onClick={handleFillCurrentTime}
                  className="siscom-btn siscom-btn-secondary !min-h-[36px] text-[11px]"
                >
                  <Clock className="w-3.5 h-3.5 text-[#83B499]" />
                  <span>Hora atual</span>
                </button>
              </div>
              <p className="text-[11px] text-[#8FA197] leading-relaxed">
                Clique diretamente em qualquer texto, número ou dígito de lacre na folha A4 ao lado para editar.
              </p>
            </div>

            {/* Armamentos Quick Controls */}
            <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label">Armamentos ({doc.items.length})</span>
                <span className="font-mono text-[11px] text-[#DFBC75]">
                  Ex:{totals.existente} · Pr:{totals.pronto}
                </span>
              </div>

              <form onSubmit={handleAddItem} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newArmamentoName}
                  onChange={(e) => setNewArmamentoName(e.target.value)}
                  placeholder="Adicionar item..."
                  className="siscom-input flex-1 !min-h-[36px] px-2.5 text-xs"
                />
                <button
                  type="submit"
                  title="Adicionar armamento"
                  className="siscom-btn siscom-btn-primary !min-h-[36px] !min-w-[36px] px-0 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>

              <label className="flex items-center gap-2 text-[11px] text-[#C7D2CC] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={doc.autoCalcPronto}
                  onChange={(e) => onUpdate((d) => ({ ...d, autoCalcPronto: e.target.checked }))}
                  className="h-3.5 w-3.5 accent-[#2D5A43]"
                />
                <span>Auto-calcular Pronto (Existente − Destino)</span>
              </label>
            </div>

            {/* Lacres Controls */}
            <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#DFBC75]" />
                <span className="siscom-field-label">Lacres ({lacreRowCount * 2} pontos)</span>
              </div>
              {renderLacresControls()}
            </div>

            {/* Cabeçalho & Vistos Controls */}
            <div className="space-y-2.5 pt-4 border-t border-white/[0.07]">
              <div className="flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#83B499]" />
                <span className="siscom-field-label">Cabeçalho e Vistos</span>
              </div>
              {renderHeaderControls()}
            </div>
          </div>
        }
        rightSidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
            <AnimatePresence>
              {notice && (
                <SiscomAlert
                  tone={notice.toLowerCase().includes('erro') ? 'error' : 'success'}
                  onDismiss={() => setNotice(null)}
                >
                  {notice}
                </SiscomAlert>
              )}
            </AnimatePresence>

            <div className="space-y-2">
              <span className="siscom-field-label">Exportar A4 Vertical</span>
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
                  className="siscom-btn siscom-btn-primary min-h-[42px] text-xs"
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
                  className="siscom-btn siscom-btn-gold min-h-[42px] text-xs"
                />
              </div>

              <SiscomProgressButton
                type="button"
                actionKind="export"
                loading={exporting === 'word'}
                disabled={exporting !== null && exporting !== 'word'}
                onClick={handleDownloadWord}
                icon={<FileText className="w-4 h-4 text-[#83B499]" />}
                label="Baixar Word (.doc)"
                loadingLabel="Gerando..."
                doneLabel="Word pronto"
                className="siscom-btn siscom-btn-secondary w-full min-h-[40px] text-xs"
              />

              <SiscomProgressButton
                type="button"
                actionKind="print"
                onClick={() => window.print()}
                icon={<Printer className="w-4 h-4 text-[#83B499]" />}
                label="Imprimir"
                doneLabel="Imprimindo"
                className="siscom-btn siscom-btn-secondary w-full min-h-[40px] text-xs"
              />

              <SiscomProgressButton
                type="button"
                actionKind="export"
                disabled={exporting !== null}
                onClick={handleDownloadCsv}
                icon={<FileSpreadsheet className="w-4 h-4 text-[#83B499]" />}
                label="Exportar CSV"
                doneLabel="Pronto"
                className="siscom-btn siscom-btn-secondary w-full min-h-[40px] text-xs"
              />
            </div>

            <div className="space-y-3 pt-4 border-t border-white/[0.07]">
              <span className="siscom-field-label">Tipografia e Visualização</span>
              <div className="space-y-1">
                <label htmlFor="pronto-font" className="block text-[11px] text-[#98A89F]">
                  Fonte
                </label>
                <select
                  id="pronto-font"
                  value={doc.fontFamily}
                  onChange={(e) =>
                    onUpdate((d) => ({
                      ...d,
                      fontFamily: e.target.value as ProntoArmamentoDocument['fontFamily'],
                    }))
                  }
                  className="siscom-input w-full !min-h-[38px] px-2.5 text-xs"
                >
                  <option value="Times New Roman">Times New Roman (Oficial)</option>
                  <option value="Arial">Arial</option>
                  <option value="Open Sans">Open Sans</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="pronto-zoom" className="block text-[11px] text-[#98A89F]">
                  Zoom da folha A4
                </label>
                <select
                  id="pronto-zoom"
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="siscom-input w-full !min-h-[38px] px-2.5 font-mono text-xs"
                >
                  <option value={75}>75%</option>
                  <option value={90}>90%</option>
                  <option value={100}>100%</option>
                  <option value={115}>115%</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-black/25 p-3 space-y-1.5 text-[11px] text-[#9EB0A6]">
              <div className="font-semibold text-[#F4E6C4]">Resumo do Inventário</div>
              <div className="flex justify-between">
                <span>Itens listados:</span>
                <span className="font-mono text-[#E8EEEA]">{doc.items.length}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Existente:</span>
                <span className="font-mono text-[#E8EEEA]">{totals.existente}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Destino:</span>
                <span className="font-mono text-[#E8EEEA]">{totals.destino}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Pronto:</span>
                <span className="font-mono text-emerald-300 font-semibold">{totals.pronto}</span>
              </div>
            </div>
          </div>
        }
      >
        {/* ==================== 100% EDITABLE A4 PORTRAIT SHEET ==================== */}
        <PortraitA4FitStage
          zoom={zoom}
          padTopMm={metrics.padTopMm}
          padXMm={metrics.padXMm}
          padBottomMm={metrics.padBottomMm}
          fontFamily={doc.fontFamily}
        >
          {/* 1. Brasão + Official Military Header */}
          <div className="flex flex-col items-center text-center shrink-0">
            {doc.showBrasao && (
              <img
                src={BRASAO_REPUBLICA_PATH}
                alt="Brasão da República"
                style={{
                  height: `${metrics.brasaoHMm}mm`,
                  filter: 'grayscale(100%) contrast(1.15)',
                }}
                className="w-auto object-contain mb-[0.8mm] select-none"
              />
            )}

            {doc.headerLines.map((line, idx) => (
              <input
                key={idx}
                type="text"
                aria-label={`Linha ${idx + 1} do cabeçalho`}
                value={line}
                onChange={(e) => {
                  const val = e.target.value;
                  onUpdate((d) => ({
                    ...d,
                    headerLines: d.headerLines.map((l, i) => (i === idx ? val : l)),
                  }));
                }}
                style={{
                  fontSize: `${
                    idx === 0
                      ? metrics.headerLinePt + 0.6
                      : idx === 1
                      ? metrics.headerLinePt + 0.2
                      : metrics.headerLinePt
                  }pt`,
                  lineHeight: '1.18',
                }}
                className="w-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 px-1 py-0"
              />
            ))}

            <input
              type="text"
              aria-label="Título do documento"
              value={doc.title}
              onChange={(e) => onUpdate((d) => ({ ...d, title: e.target.value }))}
              style={{ fontSize: `${metrics.titlePt}pt`, lineHeight: '1.25' }}
              className="w-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 px-1 mt-[0.5mm] mb-[0.4mm]"
            />
          </div>

          {/* 2. Vistos + Date & Horário do Fechamento Box */}
          <div
            style={{ height: `${metrics.vistoBoxHMm}mm`, fontSize: `${metrics.vistoFontPt}pt` }}
            className="w-full border border-black border-b-0 flex shrink-0"
          >
            {/* Left half: 3 Visto slots */}
            <div className="w-[49.5%] h-full border-r border-black flex items-stretch">
              {doc.vistoSlots.map((slot, idx) => (
                <div
                  key={slot.id}
                  className="flex-1 h-full flex flex-col items-center justify-between py-[1.6mm] px-[1mm]"
                >
                  <input
                    type="text"
                    aria-label={`Cabeçalho visto ${idx + 1}`}
                    value={slot.topLabel}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdate((d) => ({
                        ...d,
                        vistoSlots: d.vistoSlots.map((v, i) =>
                          i === idx ? { ...v, topLabel: val } : v
                        ),
                      }));
                    }}
                    className="w-full text-center bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-tight"
                  />
                  <div className="w-[74%] border-b border-black mt-auto mb-[0.6mm]" />
                  <input
                    type="text"
                    aria-label={`Cargo visto ${idx + 1}`}
                    value={slot.roleLabel}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdate((d) => ({
                        ...d,
                        vistoSlots: d.vistoSlots.map((v, i) =>
                          i === idx ? { ...v, roleLabel: val } : v
                        ),
                      }));
                    }}
                    className="w-full text-center bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-tight"
                  />
                </div>
              ))}
            </div>

            {/* Right half: Date line + Horário do Fechamento */}
            <div className="w-[50.5%] h-full px-[2.8mm] py-[1.8mm] flex flex-col justify-between font-bold">
              <div className="flex items-baseline gap-[1.2mm] whitespace-nowrap">
                <input
                  type="text"
                  aria-label="Dia"
                  value={doc.dateDay}
                  onChange={(e) => onUpdate((d) => ({ ...d, dateDay: e.target.value }))}
                  className="w-[11mm] text-center font-bold bg-transparent text-black border-b border-black outline-none focus:bg-amber-100/60 leading-tight"
                />
                <span>DE</span>
                <input
                  type="text"
                  aria-label="Mês"
                  value={doc.dateMonth}
                  onChange={(e) => onUpdate((d) => ({ ...d, dateMonth: e.target.value }))}
                  className="flex-1 min-w-0 text-center font-bold bg-transparent text-black border-b border-black outline-none focus:bg-amber-100/60 leading-tight"
                />
                <span>DE</span>
                <input
                  type="text"
                  aria-label="Ano"
                  value={doc.dateYear}
                  onChange={(e) => onUpdate((d) => ({ ...d, dateYear: e.target.value }))}
                  className="w-[11mm] text-center font-bold bg-transparent text-black border-b border-black outline-none focus:bg-amber-100/60 leading-tight"
                />
              </div>

              <div className="flex items-baseline gap-[1mm] whitespace-nowrap">
                <input
                  type="text"
                  aria-label="Rótulo do horário de fechamento"
                  value={doc.closingLabel}
                  onChange={(e) => onUpdate((d) => ({ ...d, closingLabel: e.target.value }))}
                  className="flex-1 min-w-0 font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-tight"
                />
                <input
                  type="text"
                  aria-label="Hora do fechamento"
                  maxLength={2}
                  value={doc.closingHour}
                  onChange={(e) => onUpdate((d) => ({ ...d, closingHour: e.target.value }))}
                  className="w-[7.5mm] text-center font-bold bg-transparent text-black border-b border-black outline-none focus:bg-amber-100/60 leading-tight"
                />
                <span>:</span>
                <input
                  type="text"
                  aria-label="Minuto do fechamento"
                  maxLength={2}
                  value={doc.closingMinute}
                  onChange={(e) => onUpdate((d) => ({ ...d, closingMinute: e.target.value }))}
                  className="w-[7.5mm] text-center font-bold bg-transparent text-black border-b border-black outline-none focus:bg-amber-100/60 leading-tight"
                />
              </div>
            </div>
          </div>

          {/* 3. Main Armaments Table */}
          <table className="w-full border-collapse table-fixed border border-black shrink-0">
            <colgroup>
              <col style={{ width: '6.4%' }} />
              <col style={{ width: '67.6%' }} />
              <col style={{ width: '8.8%' }} />
              <col style={{ width: '8.6%' }} />
              <col style={{ width: '8.6%' }} />
            </colgroup>
            <thead>
              <tr
                style={{
                  height: `${metrics.tableHeaderHMm}mm`,
                  fontSize: `${metrics.itemFontPt + 0.3}pt`,
                  backgroundColor: '#A6A6A6',
                }}
              >
                <th className="border border-black p-0 font-bold text-left">
                  <input
                    type="text"
                    aria-label="Coluna Nr"
                    value={doc.columnHeaders.nr}
                    onChange={(e) =>
                      onUpdate((d) => ({
                        ...d,
                        columnHeaders: { ...d.columnHeaders, nr: e.target.value },
                      }))
                    }
                    className="w-full h-full px-[1.4mm] font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60"
                  />
                </th>
                <th className="border border-black p-0 font-bold text-center">
                  <input
                    type="text"
                    aria-label="Coluna Armamentos"
                    value={doc.columnHeaders.name}
                    onChange={(e) =>
                      onUpdate((d) => ({
                        ...d,
                        columnHeaders: { ...d.columnHeaders, name: e.target.value },
                      }))
                    }
                    className="w-full h-full px-[1.4mm] text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60"
                  />
                </th>
                <th className="border border-black p-0 font-bold text-center">
                  <input
                    type="text"
                    aria-label="Coluna Existente"
                    value={doc.columnHeaders.existente}
                    onChange={(e) =>
                      onUpdate((d) => ({
                        ...d,
                        columnHeaders: { ...d.columnHeaders, existente: e.target.value },
                      }))
                    }
                    className="w-full h-full px-[0.8mm] text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60"
                  />
                </th>
                <th className="border border-black p-0 font-bold text-center">
                  <input
                    type="text"
                    aria-label="Coluna Destino"
                    value={doc.columnHeaders.destino}
                    onChange={(e) =>
                      onUpdate((d) => ({
                        ...d,
                        columnHeaders: { ...d.columnHeaders, destino: e.target.value },
                      }))
                    }
                    className="w-full h-full px-[0.8mm] text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60"
                  />
                </th>
                <th className="border border-black p-0 font-bold text-center">
                  <input
                    type="text"
                    aria-label="Coluna Pronto"
                    value={doc.columnHeaders.pronto}
                    onChange={(e) =>
                      onUpdate((d) => ({
                        ...d,
                        columnHeaders: { ...d.columnHeaders, pronto: e.target.value },
                      }))
                    }
                    className="w-full h-full px-[0.8mm] text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60"
                  />
                </th>
              </tr>
            </thead>
            <tbody>
              {doc.items.map((item, idx) => (
                <tr
                  key={item.id}
                  style={{
                    height: `${metrics.itemRowHMm}mm`,
                    fontSize: `${metrics.itemFontPt}pt`,
                  }}
                  className="group"
                >
                  <td className="border border-black px-[1.4mm] py-0 font-bold text-left leading-none select-none">
                    {idx + 1}
                  </td>
                  <td className="border border-black p-0 relative">
                    <input
                      type="text"
                      aria-label={`Armamento ${idx + 1}`}
                      value={item.name}
                      onChange={(e) => handleUpdateItem(item.id, { name: e.target.value })}
                      className="w-full h-full px-[1.5mm] font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                    />
                    {doc.items.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItem(item.id)}
                        title="Remover item"
                        className="print:hidden opacity-0 group-hover:opacity-100 focus:opacity-100 absolute right-[0.8mm] top-1/2 -translate-y-1/2 w-[3.4mm] h-[3.4mm] rounded bg-red-600/90 text-white flex items-center justify-center cursor-pointer transition-opacity"
                      >
                        <Trash2 className="w-[2.2mm] h-[2.2mm]" />
                      </button>
                    )}
                  </td>
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      aria-label={`Existente item ${idx + 1}`}
                      value={item.existente}
                      onChange={(e) => handleUpdateItem(item.id, { existente: e.target.value })}
                      className="w-full h-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                    />
                  </td>
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      aria-label={`Destino item ${idx + 1}`}
                      value={item.destino}
                      onChange={(e) => handleUpdateItem(item.id, { destino: e.target.value })}
                      className="w-full h-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                    />
                  </td>
                  <td className="border border-black p-0">
                    <input
                      type="text"
                      aria-label={`Pronto item ${idx + 1}`}
                      value={item.pronto}
                      onChange={(e) => handleUpdateItem(item.id, { pronto: e.target.value })}
                      className="w-full h-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* 4. LACRES Table */}
          <div
            style={{ marginTop: `${metrics.gapBeforeLacresMm}mm` }}
            className="w-full shrink-0"
          >
            <input
              type="text"
              aria-label="Título da seção de lacres"
              value={doc.lacresTitle}
              onChange={(e) => onUpdate((d) => ({ ...d, lacresTitle: e.target.value }))}
              style={{
                height: `${metrics.lacreTitleHMm}mm`,
                fontSize: `${metrics.vistoFontPt}pt`,
              }}
              className="w-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
            />

            <table className="w-full border-collapse table-fixed border border-black">
              <colgroup>
                <col style={{ width: '9.5%' }} />
                {Array.from({ length: digits }, (_, dIdx) => (
                  <col key={`lc-${dIdx}`} style={{ width: `${76 / (digits * 2)}%` }} />
                ))}
                <col style={{ width: '14.5%' }} />
                {Array.from({ length: digits }, (_, dIdx) => (
                  <col key={`rc-${dIdx}`} style={{ width: `${76 / (digits * 2)}%` }} />
                ))}
              </colgroup>
              <tbody>
                {Array.from({ length: lacreRowCount }, (_, rIdx) => {
                  const leftEntry = doc.leftLacres[rIdx];
                  const rightEntry = doc.rightLacres[rIdx];
                  const leftChars = getLacreCharArray(leftEntry?.code || '', digits);
                  const rightChars = getLacreCharArray(rightEntry?.code || '', digits);

                  return (
                    <tr
                      key={rIdx}
                      style={{
                        height: `${metrics.lacreRowHMm}mm`,
                        fontSize: `${metrics.lacreFontPt}pt`,
                      }}
                    >
                      <td className="border border-black p-0">
                        <input
                          type="text"
                          aria-label={`Lacre esquerda ${rIdx + 1}`}
                          value={leftEntry?.label || ''}
                          onChange={(e) =>
                            handleUpdateLacre('left', rIdx, { label: e.target.value })
                          }
                          className="w-full h-full px-[1.2mm] font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                        />
                      </td>
                      {leftChars.map((ch, dIdx) => (
                        <td key={`l-${rIdx}-${dIdx}`} className="border border-black p-0">
                          <input
                            type="text"
                            aria-label={`${leftEntry?.label || `Lacre E${rIdx + 1}`} dígito ${dIdx + 1}`}
                            value={ch}
                            onChange={(e) =>
                              handleUpdateLacreDigit('left', rIdx, dIdx, e.target.value)
                            }
                            className="w-full h-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                          />
                        </td>
                      ))}

                      <td className="border border-black p-0">
                        <input
                          type="text"
                          aria-label={`Lacre direita ${rIdx + 1}`}
                          value={rightEntry?.label || ''}
                          onChange={(e) =>
                            handleUpdateLacre('right', rIdx, { label: e.target.value })
                          }
                          className="w-full h-full px-[1.2mm] font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                        />
                      </td>
                      {rightChars.map((ch, dIdx) => (
                        <td key={`r-${rIdx}-${dIdx}`} className="border border-black p-0">
                          <input
                            type="text"
                            aria-label={`${rightEntry?.label || `Lacre D${rIdx + 1}`} dígito ${dIdx + 1}`}
                            value={ch}
                            onChange={(e) =>
                              handleUpdateLacreDigit('right', rIdx, dIdx, e.target.value)
                            }
                            className="w-full h-full text-center font-bold bg-transparent text-black border-none outline-none focus:bg-amber-100/60 leading-none"
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </PortraitA4FitStage>
      </WorkspaceSplitLayout>
    </>
  );
};
