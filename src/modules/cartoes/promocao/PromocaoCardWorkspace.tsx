import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  Award,
  Calendar,
  Download,
  Image as ImageIcon,
  Layers,
  MessageSquareText,
  PenTool,
  Printer,
  RotateCcw,
  Ruler,
  User,
} from 'lucide-react';
import { logActivity } from '../../../core/audit/activityLogger';
import { getSecureVaultItem, setSecureVaultItem } from '../../../core/privacy/privacyVault';
import { PinchZoomSheetFrame } from '../../../shared/PinchZoomSheetFrame';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonRow,
  TabletRibbonSegment,
} from '../../../shared/TabletRibbonPrimitives';
import {
  TabletWorkspaceDrawer,
  WorkspaceSplitLayout,
} from '../../../shared/WorkspaceSplitLayout';
import { SiscomAlert, SiscomSegmentedTabs, SiscomSpinner } from '../../../shared/ui';
import { CARTOES_ASSETS } from '../shared/cartoesAssets';
import {
  A4_H_MM,
  A4_W_MM,
  DEFAULT_PROMOCAO_BODY,
  DEFAULT_PROMOCAO_CONFIG,
  PROMOCAO_DEFAULT_COMMANDER_NAME,
  PROMOCAO_DEFAULT_COMMANDER_TITLE,
  type PromocaoConfig,
  type PromocaoPrefixMode,
  buildPromocaoRecipientLine,
  computeCartaoLayout,
  fitPromocaoBodyText,
  formatTodayPromocaoDate,
  generatePromocaoA4PdfBlob,
  generatePromocaoA4PngBlob,
  generatePromocaoSinglePngBlob,
  getMaxCardsPerPage,
  getPromocaoCardMetrics,
} from './promocaoCard';

const STORAGE_KEY = 'siscom_cartoes_state_v1';

const COMMON_POSTOS_GRADUACOES = [
  'Gen Ex',
  'Gen Div',
  'Gen Bda',
  'Cel',
  'TC',
  'Maj',
  'Cap',
  '1º Ten',
  '2º Ten',
  'Asp Of',
  'ST',
  '1º Sgt',
  '2º Sgt',
  '3º Sgt',
  'Cb',
  'Sd',
];

function loadInitialPromocaoConfig(): PromocaoConfig {
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROMOCAO_CONFIG;
    const parsed = JSON.parse(raw) as { promocao?: Partial<PromocaoConfig> };
    const p = parsed.promocao;
    if (!p || typeof p !== 'object') return DEFAULT_PROMOCAO_CONFIG;
    return {
      cardWidthMm:
        typeof p.cardWidthMm === 'number' && Number.isFinite(p.cardWidthMm)
          ? p.cardWidthMm
          : DEFAULT_PROMOCAO_CONFIG.cardWidthMm,
      cardHeightMm:
        typeof p.cardHeightMm === 'number' && Number.isFinite(p.cardHeightMm)
          ? p.cardHeightMm
          : DEFAULT_PROMOCAO_CONFIG.cardHeightMm,
      countPerPage:
        typeof p.countPerPage === 'number' && Number.isFinite(p.countPerPage)
          ? p.countPerPage
          : DEFAULT_PROMOCAO_CONFIG.countPerPage,
      prefix:
        p.prefix === 'AO' || p.prefix === 'À' || p.prefix === 'AUTO'
          ? p.prefix
          : DEFAULT_PROMOCAO_CONFIG.prefix,
      postoGraduacao:
        typeof p.postoGraduacao === 'string'
          ? p.postoGraduacao
          : DEFAULT_PROMOCAO_CONFIG.postoGraduacao,
      armaQuadro:
        typeof p.armaQuadro === 'string' ? p.armaQuadro : DEFAULT_PROMOCAO_CONFIG.armaQuadro,
      nome: typeof p.nome === 'string' ? p.nome : DEFAULT_PROMOCAO_CONFIG.nome,
      bodyText: typeof p.bodyText === 'string' ? p.bodyText : DEFAULT_PROMOCAO_CONFIG.bodyText,
      dateText: typeof p.dateText === 'string' ? p.dateText : DEFAULT_PROMOCAO_CONFIG.dateText,
      includeSignature:
        typeof p.includeSignature === 'boolean'
          ? p.includeSignature
          : DEFAULT_PROMOCAO_CONFIG.includeSignature,
      commanderName:
        typeof p.commanderName === 'string'
          ? p.commanderName
          : DEFAULT_PROMOCAO_CONFIG.commanderName,
      commanderTitle:
        typeof p.commanderTitle === 'string'
          ? p.commanderTitle
          : DEFAULT_PROMOCAO_CONFIG.commanderTitle,
    };
  } catch {
    return DEFAULT_PROMOCAO_CONFIG;
  }
}

function sanitizeSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

interface PromocaoCardSvgProps {
  cardW: number;
  cardH: number;
  config: PromocaoConfig;
  clipId: string;
}

const PromocaoCardSvg: React.FC<PromocaoCardSvgProps> = ({ cardW, cardH, config, clipId }) => {
  const m = useMemo(() => getPromocaoCardMetrics(cardW, cardH), [cardW, cardH]);
  const recipientLine = useMemo(() => buildPromocaoRecipientLine(config), [config]);
  const fittedBody = useMemo(
    () => fitPromocaoBodyText(config.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit),
    [config.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit]
  );

  // Scale down recipient line font cleanly in SVG when name is very long
  const recipientScaledSize = useMemo(() => {
    const estWidth = recipientLine.length * (m.recipientSize * 0.62 + m.recipientTracking);
    if (estWidth > m.recipientMaxW && estWidth > 0) {
      return Math.max(m.recipientSize * 0.48, m.recipientSize * (m.recipientMaxW / estWidth));
    }
    return m.recipientSize;
  }, [recipientLine, m.recipientSize, m.recipientTracking, m.recipientMaxW]);

  const recipientScaledTracking = useMemo(() => {
    const ratio = recipientScaledSize / Math.max(0.1, m.recipientSize);
    return m.recipientTracking * ratio;
  }, [recipientScaledSize, m.recipientSize, m.recipientTracking]);

  const dateLine = config.dateText.trim();
  const cmdName = config.commanderName.trim() || PROMOCAO_DEFAULT_COMMANDER_NAME;
  const cmdTitle = config.commanderTitle.trim() || PROMOCAO_DEFAULT_COMMANDER_TITLE;

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={cardW} height={cardH} />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        {/* White Base */}
        <rect x={0} y={0} width={cardW} height={cardH} fill="#FFFFFF" />

        {/* Outer Blue Border (#4A94FA) directly touching Inner Red Border (#FC2902) */}
        <rect
          x={m.blueBorder / 2}
          y={m.blueBorder / 2}
          width={Math.max(0, cardW - m.blueBorder)}
          height={Math.max(0, cardH - m.blueBorder)}
          fill="none"
          stroke="#4A94FA"
          strokeWidth={m.blueBorder}
        />
        <rect
          x={m.blueBorder + m.redBorder / 2}
          y={m.blueBorder + m.redBorder / 2}
          width={Math.max(0, cardW - (m.blueBorder + m.redBorder / 2) * 2)}
          height={Math.max(0, cardH - (m.blueBorder + m.redBorder / 2) * 2)}
          fill="none"
          stroke="#FC2902"
          strokeWidth={m.redBorder}
        />

        {/* Regimento Sampaio Watermark */}
        <image
          href={CARTOES_ASSETS.marcaDagua}
          x={m.innerLeft}
          y={m.innerTop + 30 * m.unit}
          width={m.innerW}
          height={Math.max(5, m.innerH - 30 * m.unit)}
          opacity={0.45}
          preserveAspectRatio="none"
        />

        {/* Top-left 1º BI MEC & Top-right FEB patches */}
        <image
          href={CARTOES_ASSETS.distintivo1BiMec}
          x={m.leftPatch.x}
          y={m.leftPatch.y}
          width={m.leftPatch.w}
          height={m.leftPatch.h}
          preserveAspectRatio="xMidYMid meet"
        />
        <image
          href={CARTOES_ASSETS.distintivoFeb}
          x={m.rightPatch.x}
          y={m.rightPatch.y}
          width={m.rightPatch.w}
          height={m.rightPatch.h}
          preserveAspectRatio="xMidYMid meet"
        />

        {/* Recipient Line */}
        <text
          x={cardW / 2}
          y={m.recipientY}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#111111"
          fontFamily='"Times New Roman", Georgia, serif'
          fontWeight={400}
          fontSize={recipientScaledSize}
          letterSpacing={recipientScaledTracking}
        >
          {recipientLine}
        </text>

        {/* Justified Italic Open Sans Body Paragraph */}
        <g
          fill="#111111"
          fontFamily='"Open Sans", "Plus Jakarta Sans", Arial, sans-serif'
          fontStyle="italic"
          fontWeight={400}
          fontSize={fittedBody.fontSizeMm}
        >
          {fittedBody.lines.map((line, lIdx) => {
            const ly = m.bodyY + lIdx * fittedBody.lineHeightMm + fittedBody.fontSizeMm * 0.85;
            return (
              <g key={lIdx}>
                {line.words.map((w, wIdx) => (
                  <text key={wIdx} x={m.bodyX + w.xOffsetMm} y={ly} textAnchor="start">
                    {w.text}
                  </text>
                ))}
              </g>
            );
          })}
        </g>

        {/* Date Line */}
        {dateLine && (
          <text
            x={cardW / 2}
            y={m.dateY}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#111111"
            fontFamily='"Times New Roman", Georgia, serif'
            fontWeight={400}
            fontSize={m.dateSize}
            textLength={
              dateLine.length * m.dateSize * 0.48 > m.dateMaxW ? m.dateMaxW : undefined
            }
            lengthAdjust="spacingAndGlyphs"
          >
            {dateLine}
          </text>
        )}

        {/* Optional Commander Digital Signature */}
        {config.includeSignature && (
          <image
            href={CARTOES_ASSETS.assinaturaCmt}
            x={m.sigBox.x}
            y={m.sigBox.y}
            width={m.sigBox.w}
            height={m.sigBox.h}
            preserveAspectRatio="xMidYMid meet"
          />
        )}

        {/* Commander Name & Role */}
        <text
          x={cardW / 2}
          y={m.cmdNameY}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#000000"
          fontFamily='"Times New Roman", Georgia, serif'
          fontWeight={700}
          fontSize={m.cmdNameSize}
          textLength={cmdName.length * m.cmdNameSize * 0.54 > m.cmdMaxW ? m.cmdMaxW : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {cmdName}
        </text>
        <text
          x={cardW / 2}
          y={m.cmdTitleY}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#000000"
          fontFamily='"Times New Roman", Georgia, serif'
          fontWeight={400}
          fontSize={m.cmdTitleSize}
          textLength={cmdTitle.length * m.cmdTitleSize * 0.46 > m.cmdMaxW ? m.cmdMaxW : undefined}
          lengthAdjust="spacingAndGlyphs"
        >
          {cmdTitle}
        </text>
      </g>
    </g>
  );
};

interface PromocaoCardWorkspaceProps {
  onSwitchToBoasVindas: () => void;
  onSwitchToAniversario: () => void;
  onSwitchToPesames: () => void;
  externalDownloadSignal?: number;
}

export const PromocaoCardWorkspace: React.FC<PromocaoCardWorkspaceProps> = ({
  onSwitchToBoasVindas,
  onSwitchToAniversario,
  onSwitchToPesames,
  externalDownloadSignal = 0,
}) => {
  const [config, setConfig] = useState<PromocaoConfig>(() => loadInitialPromocaoConfig());
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingSinglePng, setIsExportingSinglePng] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capNotice, setCapNotice] = useState<string | null>(null);
  const [tabletDrawer, setTabletDrawer] = useState<
    'medidas' | 'quantidade' | 'militar' | 'mensagem' | null
  >(null);

  const toggleTabletDrawer = (key: 'medidas' | 'quantidade' | 'militar' | 'mensagem') => {
    setTabletDrawer((prev) => (prev === key ? null : key));
  };

  useEffect(() => {
    try {
      const raw = getSecureVaultItem(STORAGE_KEY);
      const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      setSecureVaultItem(STORAGE_KEY, JSON.stringify({ ...existing, promocao: config }));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    const handlePurged = () => {
      setConfig(DEFAULT_PROMOCAO_CONFIG);
      setErrorMsg(null);
      setCapNotice(null);
    };
    window.addEventListener('siscom:vault-purged', handlePurged);
    return () => window.removeEventListener('siscom:vault-purged', handlePurged);
  }, []);

  const layout = useMemo(
    () => computeCartaoLayout(config.cardWidthMm, config.cardHeightMm, config.countPerPage),
    [config.cardWidthMm, config.cardHeightMm, config.countPerPage]
  );

  const bodyFitInfo = useMemo(() => {
    const m = getPromocaoCardMetrics(layout.cardW, layout.cardH);
    const fitted = fitPromocaoBodyText(config.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit);
    return {
      shrunk: fitted.fontSizeMm < 36.5 * m.unit - 0.08,
      lineCount: fitted.lines.length,
    };
  }, [config.bodyText, layout.cardW, layout.cardH]);

  const handleSizeChange = (field: 'cardWidthMm' | 'cardHeightMm', rawValue: string) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const nextW = field === 'cardWidthMm' ? num : config.cardWidthMm;
    const nextH = field === 'cardHeightMm' ? num : config.cardHeightMm;
    const newMax = getMaxCardsPerPage(nextW, nextH).maxPerPage;

    setConfig((prev) => {
      const clampedCount = Math.min(prev.countPerPage, newMax);
      if (clampedCount < prev.countPerPage) {
        setCapNotice(
          `Quantidade ajustada para ${clampedCount} cartão(ões) (máximo que cabe na folha A4 com essa medida).`
        );
      } else {
        setCapNotice(null);
      }
      return {
        ...prev,
        [field]: num,
        countPerPage: clampedCount,
      };
    });
  };

  const handleCountChange = (nextCount: number) => {
    const clamped = Math.max(1, Math.min(layout.maxPerPage, Math.floor(nextCount) || 1));
    setCapNotice(
      nextCount > layout.maxPerPage
        ? `Com ${layout.cardW} × ${layout.cardH} mm cabem no máximo ${layout.maxPerPage} cartão(ões) por folha A4.`
        : null
    );
    setConfig((prev) => ({ ...prev, countPerPage: clamped }));
  };

  const filenameBase = useMemo(() => {
    const slug = sanitizeSlug(buildPromocaoRecipientLine(config));
    return slug ? `cartao-promocao-${slug}` : 'cartao-promocao';
  }, [config]);

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPdf = async () => {
    setErrorMsg(null);
    setIsExportingPdf(true);
    try {
      const blob = await generatePromocaoA4PdfBlob(config);
      triggerDownload(blob, `${filenameBase}-${layout.effectiveCount}x-a4.pdf`);
      void logActivity({
        module: 'cartoes',
        action: 'export_promocao_pdf',
        summary: `Exportou PDF de cartão de promoção (${layout.effectiveCount}x A4)`,
        detail: `${buildPromocaoRecipientLine(config)} · ${config.includeSignature ? 'Com assinatura' : 'Sem assinatura'}`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadA4Png = async () => {
    setErrorMsg(null);
    setIsExportingPng(true);
    try {
      const blob = await generatePromocaoA4PngBlob(config);
      triggerDownload(blob, `${filenameBase}-${layout.effectiveCount}x-a4.png`);
      void logActivity({
        module: 'cartoes',
        action: 'export_promocao_png_a4',
        summary: `Exportou PNG A4 de cartão de promoção (${layout.effectiveCount}x)`,
        detail: buildPromocaoRecipientLine(config),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar PNG da folha.');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleDownloadSinglePng = async () => {
    setErrorMsg(null);
    setIsExportingSinglePng(true);
    try {
      const blob = await generatePromocaoSinglePngBlob(config);
      triggerDownload(blob, `${filenameBase}.png`);
      void logActivity({
        module: 'cartoes',
        action: 'export_promocao_png_single',
        summary: `Exportou cartão de promoção individual (PNG)`,
        detail: buildPromocaoRecipientLine(config),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar PNG individual.');
    } finally {
      setIsExportingSinglePng(false);
    }
  };

  useEffect(() => {
    if (externalDownloadSignal <= 0) return;
    void handleDownloadPdf();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDownloadSignal]);

  const bx0 = layout.blockXMm;
  const by0 = layout.blockYMm;
  const bx1 = layout.blockXMm + layout.blockWMm;
  const by1 = layout.blockYMm + layout.blockHMm;
  const tickLen = 2.6;
  const tickOffset = 0.6;
  const allVerticalXs = [bx0, ...layout.sharedVerticalSeamsMm, bx1];
  const allHorizontalYs = [by0, ...layout.sharedHorizontalSeamsMm, by1];

  const recipientFieldsBlock = (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className="siscom-field-label !text-[11px]">Tratamento</span>
        <SiscomSegmentedTabs
          layoutId="promocao-prefix-tabs"
          ariaLabel="Prefixo do destinatário"
          value={config.prefix}
          onChange={(v) => setConfig((prev) => ({ ...prev, prefix: v as PromocaoPrefixMode }))}
          options={[
            { value: 'AUTO', label: 'Automático' },
            { value: 'AO', label: 'AO' },
            { value: 'À', label: 'À' },
          ]}
        />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <label className="space-y-1">
          <span className="siscom-field-label !text-[11px]">Posto / Graduação</span>
          <input
            type="text"
            list="promocao-postos-list"
            value={config.postoGraduacao}
            onChange={(e) => setConfig((prev) => ({ ...prev, postoGraduacao: e.target.value }))}
            placeholder="Ex: Cap, 3º Sgt"
            className="siscom-input !min-h-[38px] text-xs"
          />
          <datalist id="promocao-postos-list">
            {COMMON_POSTOS_GRADUACOES.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
        </label>

        <label className="space-y-1">
          <span className="siscom-field-label !text-[11px]">Arma / QM (opc.)</span>
          <input
            type="text"
            value={config.armaQuadro}
            onChange={(e) => setConfig((prev) => ({ ...prev, armaQuadro: e.target.value }))}
            placeholder="Ex: Inf, Cav, MB"
            className="siscom-input !min-h-[38px] text-xs"
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Nome completo do militar</span>
        <input
          type="text"
          value={config.nome}
          onChange={(e) => setConfig((prev) => ({ ...prev, nome: e.target.value }))}
          placeholder="Ex: Antônio Igor Ferreira da Silva"
          className="siscom-input !min-h-[40px] text-sm"
        />
      </label>

      <div className="siscom-liquid-subcard rounded-lg px-2.5 py-2 text-[11px] text-[#C6D4CC]">
        <span className="text-[#8A9A91] block text-[10px]">Prévia no cartão:</span>
        <span className="font-medium text-[#F4E6C4] break-words">
          {buildPromocaoRecipientLine(config)}
        </span>
      </div>
    </div>
  );

  const activeTabletDrawer: TabletWorkspaceDrawer | null = (() => {
    if (!tabletDrawer) return null;

    if (tabletDrawer === 'medidas') {
      return {
        title: 'Tamanho do Cartão (mm)',
        anchor: 'top',
        onClose: () => setTabletDrawer(null),
        headerAction: (
          <button
            type="button"
            onClick={() => {
              setCapNotice(null);
              setConfig((prev) => ({
                ...prev,
                cardWidthMm: DEFAULT_PROMOCAO_CONFIG.cardWidthMm,
                cardHeightMm: DEFAULT_PROMOCAO_CONFIG.cardHeightMm,
                countPerPage: 4,
              }));
            }}
            className="min-h-[32px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs text-[#83B499] hover:text-[#F4E6C4] bg-white/[0.05] border border-white/[0.1] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Padrão</span>
          </button>
        ),
        content: (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-3 items-end">
              <label className="space-y-1">
                <span className="siscom-field-label !text-[11px]">Largura (mm)</span>
                <input
                  type="number"
                  min={45}
                  max={290}
                  step={1}
                  value={config.cardWidthMm}
                  onChange={(e) => handleSizeChange('cardWidthMm', e.target.value)}
                  className="siscom-input !min-h-[40px] font-mono text-sm"
                />
              </label>

              <label className="space-y-1">
                <span className="siscom-field-label !text-[11px]">Altura (mm)</span>
                <input
                  type="number"
                  min={35}
                  max={290}
                  step={1}
                  value={config.cardHeightMm}
                  onChange={(e) => handleSizeChange('cardHeightMm', e.target.value)}
                  className="siscom-input !min-h-[40px] font-mono text-sm"
                />
              </label>

              <div className="siscom-liquid-subcard flex items-center justify-between rounded-lg px-3 min-h-[40px] text-xs">
                <span className="text-[#98A89F]">Cabem A4</span>
                <span className="font-mono font-semibold text-[#E5C17B]">
                  {layout.maxPerPage}
                </span>
              </div>
            </div>
            {layout.oversizedWarning && (
              <SiscomAlert tone="warning">{layout.oversizedWarning}</SiscomAlert>
            )}
          </div>
        ),
      };
    }

    if (tabletDrawer === 'quantidade') {
      return {
        title: `Cartões por Folha A4 (${layout.effectiveCount} de ${layout.maxPerPage})`,
        anchor: 'top',
        onClose: () => setTabletDrawer(null),
        content: (
          <div className="space-y-3">
            {layout.maxPerPage <= 6 ? (
              <div className="grid grid-cols-6 gap-2">
                {Array.from({ length: layout.maxPerPage }, (_, idx) => idx + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleCountChange(n)}
                    className={`min-h-[42px] rounded-lg text-sm font-mono font-semibold border cursor-pointer ${
                      layout.effectiveCount === n
                        ? 'bg-[#2D5A43]/80 border-[#83B499]/65 text-white'
                        : 'bg-[#0A110E]/45 border-white/12 text-[#B8B3A6]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectiveCount}
                  onChange={(e) => handleCountChange(Number(e.target.value))}
                  className="flex-1 accent-[#2D5A43]"
                />
                <input
                  type="number"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectiveCount}
                  onChange={(e) => handleCountChange(Number(e.target.value))}
                  className="siscom-input !w-20 !min-h-[40px] !px-2 font-mono text-center text-sm"
                />
              </div>
            )}
            {capNotice && <SiscomAlert tone="warning">{capNotice}</SiscomAlert>}
          </div>
        ),
      };
    }

    if (tabletDrawer === 'militar') {
      return {
        title: 'Militar Promovido e Assinatura',
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        content: (
          <div className="space-y-4">
            {recipientFieldsBlock}
            <div className="space-y-2 pt-3 border-t border-white/10">
              <span className="siscom-field-label !text-[11px]">Assinatura do Comandante</span>
              <SiscomSegmentedTabs
                layoutId="promocao-sig-tablet"
                ariaLabel="Assinatura digital no cartão"
                value={config.includeSignature ? 'digital' : 'manual'}
                onChange={(v) =>
                  setConfig((prev) => ({ ...prev, includeSignature: v === 'digital' }))
                }
                options={[
                  { value: 'digital', label: 'Assinatura Digital' },
                  { value: 'manual', label: 'Sem Assinatura' },
                ]}
              />
            </div>
          </div>
        ),
      };
    }

    return {
      title: 'Mensagem do Cartão de Promoção',
      anchor: 'bottom',
      onClose: () => setTabletDrawer(null),
      headerAction: (
        <button
          type="button"
          onClick={() => setConfig((prev) => ({ ...prev, bodyText: DEFAULT_PROMOCAO_BODY }))}
          className="min-h-[32px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs text-[#83B499] hover:text-[#F4E6C4] bg-white/[0.05] border border-white/[0.1] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Padrão</span>
        </button>
      ),
      content: (
        <div className="space-y-2">
          <textarea
            rows={5}
            aria-label="Mensagem de promoção"
            value={config.bodyText}
            onChange={(e) => setConfig((prev) => ({ ...prev, bodyText: e.target.value }))}
            className="siscom-input !min-h-[120px] py-2.5 text-xs sm:text-sm leading-relaxed resize-y"
          />
          {bodyFitInfo.shrunk && (
            <p className="text-[11px] text-[#83B499]">Ajustado ({bodyFitInfo.lineCount} linhas)</p>
          )}
        </div>
      ),
    };
  })();

  return (
    <WorkspaceSplitLayout
      sidebarWidthClass="lg:w-[295px] xl:w-[315px]"
      rightSidebarWidthClass="lg:w-[295px] xl:w-[320px]"
      tabletDrawer={activeTabletDrawer}
      tabletTopBar={
        <TabletRibbonRow className="justify-between">
          <TabletRibbonGroup>
            <TabletRibbonSegment
              ariaLabel="Modelo de cartão"
              value="promocao"
              onChange={(val) => {
                if (val === 'boas_vindas') onSwitchToBoasVindas();
                if (val === 'aniversario') onSwitchToAniversario();
                if (val === 'pesames') onSwitchToPesames();
              }}
              options={[
                { value: 'boas_vindas', label: 'Boas-Vindas' },
                { value: 'aniversario', label: 'Aniversário' },
                { value: 'pesames', label: 'Pêsames' },
                { value: 'promocao', label: 'Promoção' },
              ]}
            />

            <TabletRibbonDivider />

            <TabletRibbonButton
              chevron
              open={tabletDrawer === 'medidas'}
              onClick={() => toggleTabletDrawer('medidas')}
              icon={<Ruler className="w-3.5 h-3.5 text-[#83B499]" />}
            >
              {config.cardWidthMm}×{config.cardHeightMm}mm
            </TabletRibbonButton>

            <TabletRibbonButton
              chevron
              open={tabletDrawer === 'quantidade'}
              onClick={() => toggleTabletDrawer('quantidade')}
              icon={<Layers className="w-3.5 h-3.5 text-[#E5C17B]" />}
              badge={`${layout.effectiveCount}/${layout.maxPerPage}`}
            >
              Por folha
            </TabletRibbonButton>
          </TabletRibbonGroup>

          <TabletRibbonGroup>
            <TabletRibbonButton
              variant="primary"
              onClick={() => void handleDownloadPdf()}
              disabled={isExportingPdf}
              icon={
                isExportingPdf ? (
                  <SiscomSpinner className="w-3.5 h-3.5" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )
              }
            >
              PDF
            </TabletRibbonButton>

            <TabletRibbonButton
              onClick={() => void handleDownloadSinglePng()}
              disabled={isExportingSinglePng}
              icon={
                isExportingSinglePng ? (
                  <SiscomSpinner className="w-3.5 h-3.5" tone="olive" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-[#83B499]" />
                )
              }
            >
              PNG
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
              chevron
              open={tabletDrawer === 'militar'}
              onClick={() => toggleTabletDrawer('militar')}
              icon={<User className="w-3.5 h-3.5 text-[#E5C17B]" />}
            >
              {config.nome.trim()
                ? `${config.postoGraduacao ? `${config.postoGraduacao} ` : ''}${config.nome.trim().slice(0, 18)}`
                : 'Militar'}
            </TabletRibbonButton>

            <TabletRibbonButton
              variant={config.includeSignature ? 'active' : 'default'}
              onClick={() =>
                setConfig((prev) => ({ ...prev, includeSignature: !prev.includeSignature }))
              }
              icon={<PenTool className="w-3.5 h-3.5 text-[#83B499]" />}
            >
              {config.includeSignature ? 'Com assinatura' : 'Sem assinatura'}
            </TabletRibbonButton>
          </TabletRibbonGroup>

          <TabletRibbonGroup>
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-[#83B499] shrink-0" />
              <input
                type="text"
                aria-label="Data do cartão de promoção"
                value={config.dateText}
                onChange={(e) => setConfig((prev) => ({ ...prev, dateText: e.target.value }))}
                className="siscom-input !w-[200px] !min-h-[38px] !rounded-xl text-xs"
              />
            </div>

            <TabletRibbonButton
              chevron
              open={tabletDrawer === 'mensagem'}
              onClick={() => toggleTabletDrawer('mensagem')}
              icon={<MessageSquareText className="w-3.5 h-3.5 text-[#E5C17B]" />}
            >
              Texto
            </TabletRibbonButton>
          </TabletRibbonGroup>
        </TabletRibbonRow>
      }
      sidebar={
        <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
          {/* 4-way Card Model Switcher */}
          <div className="space-y-2">
            <span className="siscom-field-label">Modelo</span>
            <div className="siscom-tab-track grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={onSwitchToBoasVindas}
                className="min-h-[38px] rounded-[7px] text-xs font-medium transition-colors px-2 text-[#98A89F] hover:text-[#E4EAE6] whitespace-nowrap cursor-pointer"
              >
                Boas-Vindas
              </button>
              <button
                type="button"
                onClick={onSwitchToAniversario}
                className="min-h-[38px] rounded-[7px] text-xs font-medium transition-colors px-2 text-[#98A89F] hover:text-[#E4EAE6] whitespace-nowrap cursor-pointer"
              >
                Aniversário
              </button>
              <button
                type="button"
                onClick={onSwitchToPesames}
                className="min-h-[38px] rounded-[7px] text-xs font-medium transition-colors px-2 text-[#98A89F] hover:text-[#E4EAE6] whitespace-nowrap cursor-pointer"
              >
                Pêsames
              </button>
              <button
                type="button"
                aria-current="page"
                className="min-h-[38px] rounded-[7px] text-xs font-medium transition-all px-2 bg-[#2D5A43] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_2px_8px_-2px_rgba(0,0,0,0.5)] whitespace-nowrap"
              >
                Promoção
              </button>
            </div>
          </div>

          {/* Size Controls + Live A4 Capacity Readout */}
          <section className="space-y-3 border-t border-white/8 pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5 text-[#83B499]" />
                Tamanho do Cartão (mm)
              </span>
              <button
                type="button"
                onClick={() => {
                  setCapNotice(null);
                  setConfig((prev) => ({
                    ...prev,
                    cardWidthMm: DEFAULT_PROMOCAO_CONFIG.cardWidthMm,
                    cardHeightMm: DEFAULT_PROMOCAO_CONFIG.cardHeightMm,
                    countPerPage: 4,
                  }));
                }}
                className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Padrão
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="siscom-field-label !text-[11px]">Largura (mm)</span>
                <input
                  type="number"
                  min={45}
                  max={290}
                  step={1}
                  value={config.cardWidthMm}
                  onChange={(e) => handleSizeChange('cardWidthMm', e.target.value)}
                  className="siscom-input !min-h-[40px] font-mono text-sm"
                />
              </label>

              <label className="space-y-1.5">
                <span className="siscom-field-label !text-[11px]">Altura (mm)</span>
                <input
                  type="number"
                  min={35}
                  max={290}
                  step={1}
                  value={config.cardHeightMm}
                  onChange={(e) => handleSizeChange('cardHeightMm', e.target.value)}
                  className="siscom-input !min-h-[40px] font-mono text-sm"
                />
              </label>
            </div>

            <div className="siscom-liquid-subcard flex items-center justify-between rounded-lg px-3 py-2.5 text-xs border border-[#C9A660]/25">
              <span className="text-[#C6D4CC]">Cabem na folha A4:</span>
              <span className="font-mono font-semibold text-[#E5C17B]">
                {layout.maxPerPage} {layout.maxPerPage === 1 ? 'cartão' : 'cartões'}
              </span>
            </div>

            <AnimatePresence>
              {layout.oversizedWarning && (
                <SiscomAlert tone="warning">{layout.oversizedWarning}</SiscomAlert>
              )}
            </AnimatePresence>
          </section>

          {/* Count Per A4 Page */}
          <section className="space-y-3 border-t border-white/8 pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-[#83B499]" />
                Cartões por folha
              </span>
              <span className="font-mono text-xs text-[#83B499]">
                {layout.effectiveCount} / {layout.maxPerPage}
              </span>
            </div>

            {layout.maxPerPage <= 6 ? (
              <div className="grid grid-cols-6 gap-1.5">
                {Array.from({ length: layout.maxPerPage }, (_, idx) => idx + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => handleCountChange(n)}
                    className={`min-h-[40px] rounded-lg text-sm font-mono font-semibold transition-all active:scale-[0.96] border cursor-pointer ${
                      layout.effectiveCount === n
                        ? 'bg-[#2D5A43]/80 border-[#83B499]/65 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                        : 'bg-[#0A110E]/45 backdrop-blur-md border-white/12 text-[#B8B3A6] hover:text-[#E4EAE6] hover:border-white/25'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectiveCount}
                  onChange={(e) => handleCountChange(Number(e.target.value))}
                  className="flex-1 accent-[#2D5A43]"
                />
                <input
                  type="number"
                  min={1}
                  max={layout.maxPerPage}
                  value={layout.effectiveCount}
                  onChange={(e) => handleCountChange(Number(e.target.value))}
                  className="siscom-input !w-20 !min-h-[40px] !px-2 font-mono text-center text-sm"
                />
              </div>
            )}

            <AnimatePresence>
              {capNotice && <SiscomAlert tone="warning">{capNotice}</SiscomAlert>}
            </AnimatePresence>
          </section>

          {/* Export Buttons */}
          <section className="space-y-2.5 border-t border-white/8 pt-4">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={isExportingPdf}
              className="siscom-btn siscom-btn-primary w-full text-sm"
            >
              {isExportingPdf ? (
                <SiscomSpinner className="w-4 h-4" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {isExportingPdf ? 'Gerando PDF...' : `Baixar PDF (${layout.effectiveCount}× A4)`}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadA4Png()}
                disabled={isExportingPng}
                className="siscom-btn siscom-btn-secondary !min-h-[40px] text-xs"
              >
                {isExportingPng ? (
                  <SiscomSpinner className="w-3.5 h-3.5" tone="olive" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-[#83B499]" />
                )}
                <span>{isExportingPng ? 'Gerando...' : 'PNG (A4)'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadSinglePng()}
                disabled={isExportingSinglePng}
                className="siscom-btn siscom-btn-gold !min-h-[40px] text-xs"
              >
                {isExportingSinglePng ? (
                  <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
                ) : (
                  <Award className="w-3.5 h-3.5" />
                )}
                <span>{isExportingSinglePng ? 'Gerando...' : 'PNG (1 un.)'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="siscom-btn siscom-btn-secondary w-full !min-h-[38px] text-xs"
            >
              <Printer className="w-3.5 h-3.5 text-[#83B499]" />
              <span>Imprimir Folha A4</span>
            </button>

            <AnimatePresence>
              {errorMsg && (
                <SiscomAlert tone="error" onDismiss={() => setErrorMsg(null)}>
                  {errorMsg}
                </SiscomAlert>
              )}
            </AnimatePresence>
          </section>
        </div>
      }
      rightSidebar={
        <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E5C17B]">
              Dados da Promoção
            </span>
            <span className="font-mono text-[10px] text-[#98A89F]">
              {layout.effectiveCount}× · A4
            </span>
          </div>

          {/* Recipient Fields */}
          <section>{recipientFieldsBlock}</section>

          {/* Editable Date */}
          <section className="space-y-2 border-t border-white/8 pt-4">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="promocao-data-input"
                className="siscom-field-label flex items-center gap-1.5"
              >
                <Calendar className="w-3.5 h-3.5 text-[#83B499]" />
                Data
              </label>
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({ ...prev, dateText: formatTodayPromocaoDate() }))
                }
                className="text-[11px] text-[#E5C17B] hover:text-[#F4E6C4] transition-colors cursor-pointer"
              >
                Hoje
              </button>
            </div>

            <input
              id="promocao-data-input"
              type="text"
              value={config.dateText}
              onChange={(e) => setConfig((prev) => ({ ...prev, dateText: e.target.value }))}
              placeholder="Quartel na Vila Militar, RJ, ..."
              className="siscom-input text-xs sm:text-sm"
            />
          </section>

          {/* Digital Signature Toggle */}
          <section className="space-y-2.5 border-t border-white/8 pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="siscom-field-label flex items-center gap-1.5">
                <PenTool className="w-3.5 h-3.5 text-[#E5C17B]" />
                Assinatura do Comandante
              </span>
            </div>

            <SiscomSegmentedTabs
              layoutId="promocao-sig-desktop"
              ariaLabel="Opção de assinatura no cartão de promoção"
              value={config.includeSignature ? 'digital' : 'manual'}
              onChange={(v) =>
                setConfig((prev) => ({ ...prev, includeSignature: v === 'digital' }))
              }
              options={[
                { value: 'digital', label: 'Assinatura Digital' },
                { value: 'manual', label: 'Sem Assinatura' },
              ]}
            />

            <p className="text-[11px] text-[#8E9F96] leading-snug">
              {config.includeSignature
                ? 'O cartão será gerado já com a assinatura digital do Comandante.'
                : 'O espaço acima do nome fica limpo para assinatura manual à caneta.'}
            </p>
          </section>

          {/* Editable Body Message */}
          <section className="space-y-2.5 border-t border-white/8 pt-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="promocao-texto-input" className="siscom-field-label">
                Mensagem
              </label>
              <button
                type="button"
                onClick={() =>
                  setConfig((prev) => ({ ...prev, bodyText: DEFAULT_PROMOCAO_BODY }))
                }
                className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Padrão
              </button>
            </div>

            <textarea
              id="promocao-texto-input"
              rows={5}
              value={config.bodyText}
              onChange={(e) => setConfig((prev) => ({ ...prev, bodyText: e.target.value }))}
              className="siscom-input !min-h-[120px] py-2.5 text-xs leading-relaxed resize-y"
            />

            {bodyFitInfo.shrunk && (
              <p className="text-[11px] text-[#83B499]">
                Ajustado automaticamente ({bodyFitInfo.lineCount} linhas)
              </p>
            )}
          </section>
        </div>
      }
    >
      {/* Center Live A4 Sheet Preview */}
      <div className="w-full min-h-full flex flex-col items-center print-wrapper">
        <PinchZoomSheetFrame
          maxWidthClass="max-w-[680px]"
          className="rounded-xl shadow-2xl border border-white/10 bg-white"
        >
          <svg
            viewBox={`0 0 ${A4_W_MM} ${A4_H_MM}`}
            className="print-a4-sheet w-full h-auto bg-white block select-none"
            role="img"
            aria-label={`Prévia da folha A4 com ${layout.effectiveCount} cartão(ões) de promoção`}
          >
            <rect x={0} y={0} width={A4_W_MM} height={A4_H_MM} fill="#FFFFFF" />

            {layout.placedCards.map((unit) => {
              const clipId = `promocao-clip-${unit.index}`;
              const transform = unit.rotated90
                ? `translate(${unit.xMm + unit.slotW}, ${unit.yMm}) rotate(90)`
                : `translate(${unit.xMm}, ${unit.yMm})`;
              return (
                <g key={unit.index} transform={transform}>
                  <PromocaoCardSvg
                    cardW={unit.cardW}
                    cardH={unit.cardH}
                    config={config}
                    clipId={clipId}
                  />
                </g>
              );
            })}

            {/* External crop ticks */}
            <g stroke="rgba(15, 23, 42, 0.55)" strokeWidth={0.2}>
              {allVerticalXs.map((vx, idx) => (
                <React.Fragment key={`vx-${idx}`}>
                  <line
                    x1={vx}
                    y1={Math.max(0, by0 - tickOffset - tickLen)}
                    x2={vx}
                    y2={Math.max(0, by0 - tickOffset)}
                  />
                  <line
                    x1={vx}
                    y1={Math.min(A4_H_MM, by1 + tickOffset)}
                    x2={vx}
                    y2={Math.min(A4_H_MM, by1 + tickOffset + tickLen)}
                  />
                </React.Fragment>
              ))}
              {allHorizontalYs.map((hy, idx) => (
                <React.Fragment key={`hy-${idx}`}>
                  <line
                    x1={Math.max(0, bx0 - tickOffset - tickLen)}
                    y1={hy}
                    x2={Math.max(0, bx0 - tickOffset)}
                    y2={hy}
                  />
                  <line
                    x1={Math.min(A4_W_MM, bx1 + tickOffset)}
                    y1={hy}
                    x2={Math.min(A4_W_MM, bx1 + tickOffset + tickLen)}
                    y2={hy}
                  />
                </React.Fragment>
              ))}
            </g>

            {/* Shared cut seams between glued cards */}
            <g stroke="rgba(0, 0, 0, 0.35)" strokeWidth={0.18}>
              {layout.sharedVerticalSeamsMm.map((vx, idx) => (
                <line key={`sv-${idx}`} x1={vx} y1={by0} x2={vx} y2={by1} />
              ))}
              {layout.sharedHorizontalSeamsMm.map((hy, idx) => (
                <line key={`sh-${idx}`} x1={bx0} y1={hy} x2={bx1} y2={hy} />
              ))}
            </g>
          </svg>
        </PinchZoomSheetFrame>
      </div>
    </WorkspaceSplitLayout>
  );
};
