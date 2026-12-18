import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Award,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileUp,
  Image as ImageIcon,
  Layers,
  List,
  MessageSquareText,
  PenTool,
  Plus,
  Printer,
  RotateCcw,
  Ruler,
  Share2,
  SlidersHorizontal,
  Trash2,
  User,
} from 'lucide-react';
import { logActivity } from '../../../core/audit/activityLogger';
import { getSecureVaultItem, setSecureVaultItem } from '../../../core/privacy/privacyVault';
import { PinchZoomSheetFrame } from '../../../shared/PinchZoomSheetFrame';
import { ProportionalDimensionSlider } from '../../../shared/ProportionalDimensionSlider';
import {
  deliverPdfBlob,
  waitForNextPaint,
  type PdfDeliveryMode,
} from '../../../shared/nativeShare';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonIconButton,
  TabletRibbonRow,
} from '../../../shared/TabletRibbonPrimitives';
import {
  CartaoModelSwitcherSidebar,
  CartaoModelSwitcherTablet,
} from '../shared/CartaoModelSwitcher';
import {
  TabletWorkspaceDrawer,
  WorkspaceSplitLayout,
} from '../../../shared/WorkspaceSplitLayout';
import {
  SiscomAlert,
  SiscomHoldConfirmButton,
  SiscomPreviewSheetTransition,
  SiscomProgressButton,
  SiscomRangeSlider,
  SiscomSegmentedTabs,
  SiscomSpinner,
} from '../../../shared/ui';
import { useSiscomToast } from '../../../shared/UndoToastContext';
import { FileDropOverlay, useWindowFileDrop } from '../../../shared/useWindowFileDrop';
import { CARTOES_ASSETS } from '../shared/cartoesAssets';
import { CommanderSignatureControls } from '../shared/CommanderSignatureControls';
import { SaveAsTemplateButton } from '../shared/SaveAsTemplateButton';
import { promocaoToLivreConfig } from '../shared/cardTemplateConverters';
import {
  A4_H_MM,
  A4_W_MM,
  DEFAULT_PROMOCAO_BATCH_CONFIG,
  DEFAULT_PROMOCAO_BODY,
  PROMOCAO_DEFAULT_COMMANDER_NAME,
  PROMOCAO_DEFAULT_COMMANDER_TITLE,
  type PromocaoBatchConfig,
  type PromocaoPrefixMode,
  type PromocaoRecipientCard,
  buildPromocaoRecipientSegments,
  chunkPromocaoPages,
  computeCartaoLayout,
  createDefaultPromocaoCard,
  createPromocaoCardId,
  fitPromocaoBodyText,
  formatTodayPromocaoDate,
  generatePromocaoA4PngBlob,
  generatePromocaoIndividualZipBlob,
  generatePromocaoMultiPagePdfBlob,
  generatePromocaoSinglePngBlob,
  getMaxCardsPerPage,
  getPromocaoCardMetrics,
} from './promocaoCard';
import {
  PROMOCAO_IMPORT_ACCEPT,
  type PromocaoFileImportResult,
  extractPromocoesFromFile,
} from './promocaoFileImporter';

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

function sanitizeLoadedCard(raw: unknown): PromocaoRecipientCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id : createPromocaoCardId(),
    prefix:
      obj.prefix === 'AO' ||
      obj.prefix === 'À' ||
      obj.prefix === 'AUTO' ||
      obj.prefix === 'NENHUM'
        ? obj.prefix
        : 'AUTO',
    postoGraduacao: typeof obj.postoGraduacao === 'string' ? obj.postoGraduacao : '',
    armaQuadro: typeof obj.armaQuadro === 'string' ? obj.armaQuadro : '',
    nomeCompleto:
      typeof obj.nomeCompleto === 'string'
        ? obj.nomeCompleto
        : typeof obj.nome === 'string'
          ? obj.nome
          : '',
    nomeGuerra: typeof obj.nomeGuerra === 'string' ? obj.nomeGuerra : '',
    dateText:
      typeof obj.dateText === 'string' && obj.dateText.trim()
        ? obj.dateText
        : formatTodayPromocaoDate(),
  };
}

function loadInitialPromocaoBatchConfig(): PromocaoBatchConfig {
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PROMOCAO_BATCH_CONFIG;
    const parsed = JSON.parse(raw) as { promocao?: Record<string, unknown> };
    const p = parsed.promocao;
    if (!p || typeof p !== 'object') return DEFAULT_PROMOCAO_BATCH_CONFIG;

    let cards: PromocaoRecipientCard[] = [];
    if (Array.isArray(p.cards)) {
      cards = p.cards
        .map(sanitizeLoadedCard)
        .filter((item): item is PromocaoRecipientCard => item !== null);
    } else if (typeof p.nome === 'string' || typeof p.postoGraduacao === 'string') {
      // Smooth migration from single-card v1 storage
      const migrated = sanitizeLoadedCard({
        id: 'promo_migrated_1',
        prefix: p.prefix,
        postoGraduacao: p.postoGraduacao,
        armaQuadro: p.armaQuadro,
        nomeCompleto: p.nome,
        nomeGuerra: '',
        dateText: p.dateText,
      });
      if (migrated) cards = [migrated];
    }

    if (cards.length === 0) {
      cards = [createDefaultPromocaoCard({ id: 'promo_initial_1' })];
    }

    const cardsPerPageRaw =
      typeof p.cardsPerPage === 'number' && Number.isFinite(p.cardsPerPage)
        ? p.cardsPerPage
        : typeof p.countPerPage === 'number' && Number.isFinite(p.countPerPage)
          ? p.countPerPage
          : DEFAULT_PROMOCAO_BATCH_CONFIG.cardsPerPage;

    return {
      cardWidthMm:
        typeof p.cardWidthMm === 'number' && Number.isFinite(p.cardWidthMm)
          ? p.cardWidthMm
          : DEFAULT_PROMOCAO_BATCH_CONFIG.cardWidthMm,
      cardHeightMm:
        typeof p.cardHeightMm === 'number' && Number.isFinite(p.cardHeightMm)
          ? p.cardHeightMm
          : DEFAULT_PROMOCAO_BATCH_CONFIG.cardHeightMm,
      cardsPerPage: cardsPerPageRaw,
      headerTitle:
        typeof p.headerTitle === 'string'
          ? p.headerTitle
          : DEFAULT_PROMOCAO_BATCH_CONFIG.headerTitle,
      bodyText:
        typeof p.bodyText === 'string' ? p.bodyText : DEFAULT_PROMOCAO_BATCH_CONFIG.bodyText,
      includeSignature:
        typeof p.includeSignature === 'boolean'
          ? p.includeSignature
          : DEFAULT_PROMOCAO_BATCH_CONFIG.includeSignature,
      signatureScale:
        typeof p.signatureScale === 'number' && Number.isFinite(p.signatureScale)
          ? Math.max(0.5, Math.min(2.0, p.signatureScale))
          : DEFAULT_PROMOCAO_BATCH_CONFIG.signatureScale,
      commanderName:
        typeof p.commanderName === 'string'
          ? p.commanderName
          : DEFAULT_PROMOCAO_BATCH_CONFIG.commanderName,
      commanderTitle:
        typeof p.commanderTitle === 'string'
          ? p.commanderTitle
          : DEFAULT_PROMOCAO_BATCH_CONFIG.commanderTitle,
      cards,
    };
  } catch {
    return DEFAULT_PROMOCAO_BATCH_CONFIG;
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
  sharedConfig: Omit<PromocaoBatchConfig, 'cards'>;
  card: PromocaoRecipientCard;
  clipId: string;
  isSelected?: boolean;
  onSelect?: () => void;
}

const PromocaoCardSvg: React.FC<PromocaoCardSvgProps> = ({
  cardW,
  cardH,
  sharedConfig,
  card,
  clipId,
  isSelected = false,
  onSelect,
}) => {
  const m = useMemo(
    () => getPromocaoCardMetrics(cardW, cardH, sharedConfig.signatureScale),
    [cardW, cardH, sharedConfig.signatureScale]
  );
  const recipientInfo = useMemo(() => buildPromocaoRecipientSegments(card), [card]);
  const fittedBody = useMemo(
    () => fitPromocaoBodyText(sharedConfig.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit),
    [sharedConfig.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit]
  );

  const recipientScaledSize = useMemo(() => {
    const estWidth = recipientInfo.fullText.length * (m.recipientSize * 0.64 + m.recipientTracking);
    if (estWidth > m.recipientMaxW && estWidth > 0) {
      return Math.max(m.recipientSize * 0.46, m.recipientSize * (m.recipientMaxW / estWidth));
    }
    return m.recipientSize;
  }, [recipientInfo.fullText, m.recipientSize, m.recipientTracking, m.recipientMaxW]);

  const recipientScaledTracking = useMemo(() => {
    const ratio = recipientScaledSize / Math.max(0.1, m.recipientSize);
    return m.recipientTracking * ratio;
  }, [recipientScaledSize, m.recipientSize, m.recipientTracking]);

  const headerTitleLine = (sharedConfig.headerTitle ?? '').trim();
  const dateLine = card.dateText.trim();
  const cmdName = sharedConfig.commanderName.trim();
  const cmdTitle = sharedConfig.commanderTitle.trim();

  return (
    <g
      onClick={onSelect}
      className={onSelect ? 'cursor-pointer' : undefined}
    >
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

        {/* Optional Header Title between patches */}
        {headerTitleLine && (
          <text
            x={cardW / 2}
            y={m.headerTitleY}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#0F172A"
            fontFamily='"Times New Roman", Georgia, serif'
            fontWeight={700}
            fontSize={m.headerTitleSize}
            textLength={
              headerTitleLine.length * m.headerTitleSize * 0.56 > m.headerTitleMaxW
                ? m.headerTitleMaxW
                : undefined
            }
            lengthAdjust="spacingAndGlyphs"
          >
            {headerTitleLine}
          </text>
        )}

        {/* Recipient Line with Bold Nome de Guerra */}
        <text
          x={cardW / 2}
          y={m.recipientY}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#111111"
          fontFamily='"Times New Roman", Georgia, serif'
          fontSize={recipientScaledSize}
          letterSpacing={recipientScaledTracking}
        >
          {recipientInfo.segments.map((seg, sIdx) => (
            <tspan key={sIdx} fontWeight={seg.bold ? 700 : 400}>
              {seg.text}
            </tspan>
          ))}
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

        {/* Per-Card Date Line */}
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
        {sharedConfig.includeSignature && (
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
        {cmdName && (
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
        )}
        {cmdTitle && (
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
        )}

        {/* Subtle interactive selection frame (hidden during print) */}
        {isSelected && (
          <rect
            className="no-print"
            x={0.8}
            y={0.8}
            width={Math.max(0, cardW - 1.6)}
            height={Math.max(0, cardH - 1.6)}
            fill="none"
            stroke="#10B981"
            strokeWidth={1.1}
            strokeDasharray="3.2 2"
          />
        )}
      </g>
    </g>
  );
};

interface PromocaoA4SheetSvgProps {
  config: PromocaoBatchConfig;
  pageCards: PromocaoRecipientCard[];
  pageIndex: number;
  selectedCardId?: string;
  onSelectCard?: (id: string) => void;
  idPrefix: string;
  className?: string;
}

const PromocaoA4SheetSvg: React.FC<PromocaoA4SheetSvgProps> = ({
  config,
  pageCards,
  pageIndex,
  selectedCardId,
  onSelectCard,
  idPrefix,
  className = 'w-full h-auto bg-white block select-none',
}) => {
  const layout = useMemo(
    () => computeCartaoLayout(config.cardWidthMm, config.cardHeightMm, Math.max(1, pageCards.length)),
    [config.cardWidthMm, config.cardHeightMm, pageCards.length]
  );

  const bx0 = layout.blockXMm;
  const by0 = layout.blockYMm;
  const bx1 = layout.blockXMm + layout.blockWMm;
  const by1 = layout.blockYMm + layout.blockHMm;
  const tickLen = 2.6;
  const tickOffset = 0.6;
  const allVerticalXs = [bx0, ...layout.sharedVerticalSeamsMm, bx1];
  const allHorizontalYs = [by0, ...layout.sharedHorizontalSeamsMm, by1];

  return (
    <svg
      viewBox={`0 0 ${A4_W_MM} ${A4_H_MM}`}
      className={className}
      role="img"
      aria-label={`Folha A4 ${pageIndex + 1} com ${pageCards.length} cartão(ões) de promoção`}
    >
      <rect x={0} y={0} width={A4_W_MM} height={A4_H_MM} fill="#FFFFFF" />

      {layout.placedCards.map((unit) => {
        const card = pageCards[unit.index];
        if (!card) return null;
        const clipId = `${idPrefix}-p${pageIndex}-c${unit.index}`;
        const transform = unit.rotated90
          ? `translate(${unit.xMm + unit.slotW}, ${unit.yMm}) rotate(90)`
          : `translate(${unit.xMm}, ${unit.yMm})`;
        return (
          <g key={card.id} transform={transform}>
            <PromocaoCardSvg
              cardW={unit.cardW}
              cardH={unit.cardH}
              sharedConfig={config}
              card={card}
              clipId={clipId}
              isSelected={Boolean(selectedCardId && card.id === selectedCardId)}
              onSelect={onSelectCard ? () => onSelectCard(card.id) : undefined}
            />
          </g>
        );
      })}

      {/* External crop ticks */}
      <g stroke="rgba(15, 23, 42, 0.55)" strokeWidth={0.2}>
        {allVerticalXs.map((vx, idx) => (
          <React.Fragment key={`tv-${idx}`}>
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
          <React.Fragment key={`th-${idx}`}>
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
  );
};

interface PromocaoCardWorkspaceProps {
  onSwitchToBoasVindas: () => void;
  onSwitchToAniversario: () => void;
  onSwitchToPesames: () => void;
  externalDownloadSignal?: number;
}

export const PromocaoCardWorkspace: React.FC<PromocaoCardWorkspaceProps> = ({
  externalDownloadSignal = 0,
}) => {
  const [config, setConfig] = useState<PromocaoBatchConfig>(() => loadInitialPromocaoBatchConfig());
  const [selectedCardId, setSelectedCardId] = useState<string>(
    () => loadInitialPromocaoBatchConfig().cards[0]?.id || ''
  );
  const [rightTab, setRightTab] = useState<'individual' | 'lote'>('individual');
  const [activePageIndex, setActivePageIndex] = useState(0);

  // Batch edit controls
  const [batchPosto, setBatchPosto] = useState('Cb');
  const [batchArma, setBatchArma] = useState('');
  const [batchPrefix, setBatchPrefix] = useState<PromocaoPrefixMode>('AUTO');
  const [batchDate, setBatchDate] = useState(() => formatTodayPromocaoDate());
  const [quickPasteText, setQuickPasteText] = useState('');
  const [batchFeedback, setBatchFeedback] = useState<string | null>(null);

  // File import states
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importProgress, setImportProgress] = useState<{ pct: number; label: string } | null>(null);
  const [pendingImport, setPendingImport] = useState<PromocaoFileImportResult | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Export states
  const [pdfProgress, setPdfProgress] = useState<{ current: number; total: number } | null>(null);
  const [pdfDeliveryMode, setPdfDeliveryMode] = useState<PdfDeliveryMode | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isExportingSinglePng, setIsExportingSinglePng] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ current: number; total: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capNotice, setCapNotice] = useState<string | null>(null);

  // Tablet drawers
  const [tabletDrawer, setTabletDrawer] = useState<
    'lista' | 'medidas' | 'individual' | 'lote' | null
  >(null);
  const toggleTabletDrawer = (key: 'lista' | 'medidas' | 'individual' | 'lote') => {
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
      const fresh = {
        ...DEFAULT_PROMOCAO_BATCH_CONFIG,
        cards: [createDefaultPromocaoCard()],
      };
      setConfig(fresh);
      setSelectedCardId(fresh.cards[0].id);
      setActivePageIndex(0);
      setErrorMsg(null);
      setCapNotice(null);
      setImportNotice(null);
      setPendingImport(null);
    };
    window.addEventListener('siscom:vault-purged', handlePurged);
    return () => window.removeEventListener('siscom:vault-purged', handlePurged);
  }, []);

  // Keep selectedCardId valid whenever cards list changes
  const selectedCardIndex = useMemo(() => {
    const idx = config.cards.findIndex((c) => c.id === selectedCardId);
    return idx >= 0 ? idx : 0;
  }, [config.cards, selectedCardId]);

  const selectedCard: PromocaoRecipientCard =
    config.cards[selectedCardIndex] || config.cards[0] || createDefaultPromocaoCard();

  useEffect(() => {
    if (config.cards.length > 0 && !config.cards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(config.cards[0].id);
    }
  }, [config.cards, selectedCardId]);

  // Capacity & multi-page chunking
  const capacityInfo = useMemo(
    () => getMaxCardsPerPage(config.cardWidthMm, config.cardHeightMm),
    [config.cardWidthMm, config.cardHeightMm]
  );

  const effectiveCardsPerPage = Math.max(
    1,
    Math.min(capacityInfo.maxPerPage, Math.floor(config.cardsPerPage) || 1)
  );

  const pages = useMemo(
    () =>
      chunkPromocaoPages(
        config.cards,
        effectiveCardsPerPage,
        config.cardWidthMm,
        config.cardHeightMm
      ),
    [config.cards, effectiveCardsPerPage, config.cardWidthMm, config.cardHeightMm]
  );

  const totalPages = Math.max(1, pages.length);
  const safePageIndex = Math.min(activePageIndex, totalPages - 1);
  const activePageCards = pages[safePageIndex] || config.cards.slice(0, effectiveCardsPerPage);

  useEffect(() => {
    if (activePageIndex >= totalPages) {
      setActivePageIndex(Math.max(0, totalPages - 1));
    }
  }, [activePageIndex, totalPages]);

  const activeLayoutMeta = useMemo(
    () =>
      computeCartaoLayout(
        config.cardWidthMm,
        config.cardHeightMm,
        Math.max(1, activePageCards.length)
      ),
    [config.cardWidthMm, config.cardHeightMm, activePageCards.length]
  );

  const bodyFitInfo = useMemo(() => {
    const m = getPromocaoCardMetrics(activeLayoutMeta.cardW, activeLayoutMeta.cardH);
    const fitted = fitPromocaoBodyText(config.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit);
    return {
      shrunk: fitted.fontSizeMm < 36.5 * m.unit - 0.08,
      lineCount: fitted.lines.length,
    };
  }, [config.bodyText, activeLayoutMeta.cardW, activeLayoutMeta.cardH]);

  const selectedRecipientInfo = useMemo(
    () => buildPromocaoRecipientSegments(selectedCard),
    [selectedCard]
  );

  const isTemplateModified = useMemo(
    () =>
      config.headerTitle.trim() !== '' ||
      config.bodyText !== DEFAULT_PROMOCAO_BODY ||
      !config.includeSignature ||
      Math.abs(config.signatureScale - 1) > 0.01 ||
      config.commanderName !== PROMOCAO_DEFAULT_COMMANDER_NAME ||
      config.commanderTitle !== PROMOCAO_DEFAULT_COMMANDER_TITLE,
    [config]
  );

  const buildPromocaoTemplateConfig = () =>
    promocaoToLivreConfig({
      cardWidthMm: config.cardWidthMm,
      cardHeightMm: config.cardHeightMm,
      countPerPage: effectiveCardsPerPage,
      headerTitle: config.headerTitle,
      recipientLine: selectedRecipientInfo.fullText,
      bodyText: config.bodyText,
      dateText: selectedCard.dateText,
      includeSignature: config.includeSignature,
      signatureScale: config.signatureScale,
      commanderName: config.commanderName,
      commanderTitle: config.commanderTitle,
    });

  const { showToast, showUndo } = useSiscomToast();

  const showBatchToast = (msg: string) => {
    setBatchFeedback(msg);
    showToast({ message: msg, tone: 'success' });
    window.setTimeout(() => {
      setBatchFeedback((prev) => (prev === msg ? null : prev));
    }, 4500);
  };

  // Select card and jump preview to its page
  const handleSelectCard = (id: string) => {
    setSelectedCardId(id);
    const idx = config.cards.findIndex((c) => c.id === id);
    if (idx >= 0) {
      setActivePageIndex(Math.floor(idx / effectiveCardsPerPage));
    }
  };

  const stepSelectedCard = (delta: -1 | 1) => {
    if (config.cards.length === 0) return;
    const nextIdx = (selectedCardIndex + delta + config.cards.length) % config.cards.length;
    handleSelectCard(config.cards[nextIdx].id);
  };

  const handleUpdateSelectedCard = (patch: Partial<PromocaoRecipientCard>) => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => (c.id === selectedCard.id ? { ...c, ...patch } : c)),
    }));
  };

  const handleAddBlankCard = () => {
    const newCard = createDefaultPromocaoCard({
      postoGraduacao: selectedCard.postoGraduacao,
      armaQuadro: selectedCard.armaQuadro,
      nomeCompleto: '',
      nomeGuerra: '',
      dateText: selectedCard.dateText || formatTodayPromocaoDate(),
      prefix: 'AUTO',
    });
    setConfig((prev) => {
      const nextCards = [...prev.cards, newCard];
      setActivePageIndex(Math.floor((nextCards.length - 1) / effectiveCardsPerPage));
      return { ...prev, cards: nextCards };
    });
    setSelectedCardId(newCard.id);
    setRightTab('individual');
  };

  const handleDuplicateCard = (card: PromocaoRecipientCard) => {
    const copy: PromocaoRecipientCard = {
      ...card,
      id: createPromocaoCardId(),
    };
    setConfig((prev) => {
      const idx = prev.cards.findIndex((c) => c.id === card.id);
      const nextCards = [...prev.cards];
      nextCards.splice(idx >= 0 ? idx + 1 : nextCards.length, 0, copy);
      const nextIdx = idx >= 0 ? idx + 1 : nextCards.length - 1;
      setActivePageIndex(Math.floor(nextIdx / effectiveCardsPerPage));
      return { ...prev, cards: nextCards };
    });
    setSelectedCardId(copy.id);
  };

  const handleRemoveCard = (id: string) => {
    setConfig((prev) => {
      if (prev.cards.length <= 1) {
        const fresh = createDefaultPromocaoCard({
          postoGraduacao: '',
          armaQuadro: '',
          nomeCompleto: '',
          nomeGuerra: '',
          dateText: prev.cards[0]?.dateText || formatTodayPromocaoDate(),
        });
        setSelectedCardId(fresh.id);
        setActivePageIndex(0);
        return { ...prev, cards: [fresh] };
      }
      const idx = prev.cards.findIndex((c) => c.id === id);
      const nextCards = prev.cards.filter((c) => c.id !== id);
      if (selectedCardId === id) {
        const fallback = nextCards[Math.min(idx, nextCards.length - 1)] || nextCards[0];
        if (fallback) {
          setSelectedCardId(fallback.id);
          const fIdx = nextCards.findIndex((c) => c.id === fallback.id);
          setActivePageIndex(Math.floor(Math.max(0, fIdx) / effectiveCardsPerPage));
        }
      }
      return { ...prev, cards: nextCards };
    });
  };

  const handleSizeChange = (field: 'cardWidthMm' | 'cardHeightMm', rawValue: string) => {
    const num = Number(rawValue);
    if (!Number.isFinite(num)) return;
    const nextW = field === 'cardWidthMm' ? num : config.cardWidthMm;
    const nextH = field === 'cardHeightMm' ? num : config.cardHeightMm;
    const newMax = getMaxCardsPerPage(nextW, nextH).maxPerPage;

    setConfig((prev) => {
      const clampedCount = Math.min(prev.cardsPerPage, newMax);
      if (clampedCount < prev.cardsPerPage) {
        setCapNotice(
          `Quantidade por folha ajustada para ${clampedCount} (máximo que cabe em A4 nesta medida).`
        );
      } else {
        setCapNotice(null);
      }
      return {
        ...prev,
        [field]: num,
        cardsPerPage: clampedCount,
      };
    });
  };

  const handleProportionalSizeChange = (nextW: number, nextH: number) => {
    const clampedW = Math.min(290, Math.max(45, Math.round(nextW)));
    const clampedH = Math.min(290, Math.max(35, Math.round(nextH)));
    const newMax = getMaxCardsPerPage(clampedW, clampedH).maxPerPage;

    setConfig((prev) => {
      const clampedCount = Math.min(prev.cardsPerPage, newMax);
      if (clampedCount < prev.cardsPerPage) {
        setCapNotice(
          `Quantidade por folha ajustada para ${clampedCount} (máximo que cabe em A4 nesta medida).`
        );
      } else {
        setCapNotice(null);
      }
      return {
        ...prev,
        cardWidthMm: clampedW,
        cardHeightMm: clampedH,
        cardsPerPage: clampedCount,
      };
    });
  };

  const handleCardsPerPageChange = (nextCount: number) => {
    const clamped = Math.max(1, Math.min(capacityInfo.maxPerPage, Math.floor(nextCount) || 1));
    setCapNotice(
      nextCount > capacityInfo.maxPerPage
        ? `Com ${activeLayoutMeta.cardW} × ${activeLayoutMeta.cardH} mm cabem no máximo ${capacityInfo.maxPerPage} cartão(ões) por folha A4.`
        : null
    );
    setConfig((prev) => ({ ...prev, cardsPerPage: clamped }));
  };

  // Batch edit actions
  const handleApplyBatchDate = () => {
    const val = batchDate.trim();
    if (!val) return;
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => ({ ...c, dateText: val })),
    }));
    showBatchToast(`Data aplicada a todos os ${config.cards.length} cartão(ões).`);
  };

  const handleApplyBatchPosto = () => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => ({ ...c, postoGraduacao: batchPosto.trim() })),
    }));
    showBatchToast(
      `Graduação "${batchPosto.trim() || '(vazio)'}" aplicada a todos os ${config.cards.length} cartão(ões).`
    );
  };

  const handleApplyBatchArma = () => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => ({ ...c, armaQuadro: batchArma.trim() })),
    }));
    showBatchToast(
      `Arma/QM "${batchArma.trim() || '(vazio)'}" aplicada a todos os ${config.cards.length} cartão(ões).`
    );
  };

  const handleApplyBatchPrefix = () => {
    setConfig((prev) => ({
      ...prev,
      cards: prev.cards.map((c) => ({ ...c, prefix: batchPrefix })),
    }));
    showBatchToast(`Tratamento atualizado em todos os ${config.cards.length} cartão(ões).`);
  };

  const handleImportQuickPaste = (mode: 'replace' | 'append') => {
    const lines = quickPasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const newCards: PromocaoRecipientCard[] = lines.map((line) => {
      // Support optional separators: "Nome Completo | Nome de Guerra" or "Cb | Nome Completo | Nome de Guerra"
      const parts = line.split(/[|;\t]/).map((s) => s.trim());
      if (parts.length >= 3) {
        return createDefaultPromocaoCard({
          prefix: batchPrefix,
          postoGraduacao: parts[0] || batchPosto.trim(),
          armaQuadro: batchArma.trim(),
          nomeCompleto: parts[1],
          nomeGuerra: parts[2],
          dateText: batchDate.trim() || formatTodayPromocaoDate(),
        });
      }
      if (parts.length === 2) {
        return createDefaultPromocaoCard({
          prefix: batchPrefix,
          postoGraduacao: batchPosto.trim(),
          armaQuadro: batchArma.trim(),
          nomeCompleto: parts[0],
          nomeGuerra: parts[1],
          dateText: batchDate.trim() || formatTodayPromocaoDate(),
        });
      }
      return createDefaultPromocaoCard({
        prefix: batchPrefix,
        postoGraduacao: batchPosto.trim(),
        armaQuadro: batchArma.trim(),
        nomeCompleto: line,
        nomeGuerra: '',
        dateText: batchDate.trim() || formatTodayPromocaoDate(),
      });
    });

    const previousCards = config.cards;
    const previousSelectedId = selectedCardId;
    setConfig((prev) => {
      const nextCards = mode === 'replace' ? newCards : [...prev.cards, ...newCards];
      return { ...prev, cards: nextCards };
    });
    if (newCards[0]) {
      setSelectedCardId(newCards[0].id);
      if (mode === 'replace') setActivePageIndex(0);
    }
    setQuickPasteText('');
    if (mode === 'replace' && previousCards.length > 0) {
      showUndo({
        message: `Lista substituída (${newCards.length} cartão(ões)).`,
        onUndo: () => {
          setConfig((prev) => ({ ...prev, cards: previousCards }));
          setSelectedCardId(previousSelectedId);
        },
      });
    } else {
      showBatchToast(
        `${newCards.length} cartão(ões) ${mode === 'replace' ? 'gerados' : 'adicionados'} a partir da lista colada.`
      );
    }
  };

  // File import handler (PDF, Word, LibreOffice, Excel, CSV, TXT, Images)
  const applyImportedResult = (result: PromocaoFileImportResult, mode: 'replace' | 'append') => {
    const previousCards = config.cards;
    const previousSelectedId = selectedCardId;
    setConfig((prev) => {
      const nextCards = mode === 'replace' ? result.cards : [...prev.cards, ...result.cards];
      return { ...prev, cards: nextCards };
    });
    if (result.cards[0]) {
      setSelectedCardId(result.cards[0].id);
      if (mode === 'replace') setActivePageIndex(0);
    }
    if (result.detectedDateText) setBatchDate(result.detectedDateText);
    if (result.detectedPostoGraduacao) setBatchPosto(result.detectedPostoGraduacao);

    const sheetCount = Math.ceil(
      (mode === 'replace' ? result.cards.length : config.cards.length + result.cards.length) /
        effectiveCardsPerPage
    );
    setImportNotice(
      `${result.cards.length} cartão(ões) importado(s) de "${result.fileName}" (${sheetCount} folha(s) A4).`
    );
    setPendingImport(null);
    if (mode === 'replace' && previousCards.length > 0) {
      showUndo({
        message: `Lista substituída por "${result.fileName}".`,
        onUndo: () => {
          setConfig((prev) => ({ ...prev, cards: previousCards }));
          setSelectedCardId(previousSelectedId);
        },
      });
    }
  };

  const handleUploadFile = async (file: File) => {
    setErrorMsg(null);
    setImportNotice(null);
    setPendingImport(null);
    setImportProgress({ pct: 5, label: `Preparando "${file.name}"...` });

    try {
      const fallbackDate = selectedCard.dateText || batchDate || formatTodayPromocaoDate();
      const result = await extractPromocoesFromFile(file, fallbackDate, (pct, label) => {
        setImportProgress({ pct, label });
      });

      if (result.cards.length === 0) {
        setErrorMsg(
          'Nenhum militar foi identificado neste arquivo. Verifique se o documento contém os nomes legíveis.'
        );
        return;
      }

      // If user only has the initial example card (or 1 empty card), load directly; otherwise ask Replace vs Append
      const isInitialSingle =
        config.cards.length <= 1 &&
        (config.cards[0]?.id === 'promo_initial_1' || !config.cards[0]?.nomeCompleto.trim());

      if (isInitialSingle) {
        applyImportedResult(result, 'replace');
      } else {
        setPendingImport(result);
      }

      void logActivity({
        module: 'cartoes',
        action: 'import_promocao_file',
        summary: `Importou ${result.cards.length} militar(es) para cartões de promoção`,
        detail: file.name,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível ler o arquivo enviado.'
      );
    } finally {
      setImportProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const { isDraggingFiles } = useWindowFileDrop({
    enabled: !importProgress,
    onDropFiles: (files) => {
      const file = files[0];
      if (!file) return;
      void handleUploadFile(file);
    },
  });

  // Exports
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

  const handleExportPdf = async (delivery: PdfDeliveryMode = 'download') => {
    setErrorMsg(null);
    setPdfDeliveryMode(delivery);
    setPdfProgress({ current: 0, total: totalPages });
    try {
      if (delivery === 'download') {
        await waitForNextPaint();
      }
      const blob = await generatePromocaoMultiPagePdfBlob(config, (current, total) => {
        setPdfProgress({ current, total });
      });
      const baseSlug =
        config.cards.length === 1
          ? sanitizeSlug(selectedRecipientInfo.fullText) || 'militar'
          : `${config.cards.length}-cartoes-${totalPages}-folhas`;
      const filename = `cartoes-promocao-${baseSlug}-a4.pdf`;
      const result = await deliverPdfBlob(
        blob,
        filename,
        delivery,
        `Cartões de Promoção (${config.cards.length}x)`
      );
      if (result !== 'cancelled') {
        void logActivity({
          module: 'cartoes',
          action: 'export_promocao_pdf',
          summary: `${delivery === 'share' ? 'Compartilhou' : 'Exportou'} PDF de promoção (${config.cards.length} cartão(ões) em ${totalPages} folha(s) A4)`,
          detail: config.includeSignature ? 'Com assinatura digital' : 'Sem assinatura',
        });
      }
      return result;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar PDF.');
      return false;
    } finally {
      setPdfProgress(null);
      setPdfDeliveryMode(null);
    }
  };

  const handleDownloadPdf = () => handleExportPdf('download');
  const handleSharePdf = () => handleExportPdf('share');

  const handleDownloadCurrentSheetPng = async () => {
    setErrorMsg(null);
    setIsExportingPng(true);
    try {
      await waitForNextPaint();
      const blob = await generatePromocaoA4PngBlob(config, activePageCards);
      triggerDownload(blob, `cartoes-promocao-folha-${safePageIndex + 1}-a4.png`);
      void logActivity({
        module: 'cartoes',
        action: 'export_promocao_png_a4',
        summary: `Exportou folha A4 #${safePageIndex + 1} de promoção (PNG)`,
      });
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar PNG da folha.');
      return false;
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleDownloadSinglePng = async () => {
    setErrorMsg(null);
    setIsExportingSinglePng(true);
    try {
      await waitForNextPaint();
      const blob = await generatePromocaoSinglePngBlob(config, selectedCard);
      const slug = sanitizeSlug(selectedRecipientInfo.fullText) || 'militar';
      triggerDownload(blob, `cartao-promocao-${slug}.png`);
      void logActivity({
        module: 'cartoes',
        action: 'export_promocao_png_single',
        summary: `Exportou cartão individual de promoção: ${selectedRecipientInfo.fullText}`,
      });
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar PNG individual.');
      return false;
    } finally {
      setIsExportingSinglePng(false);
    }
  };

  const handleDownloadAllZip = async () => {
    if (config.cards.length === 0) return false;
    setErrorMsg(null);
    setZipProgress({ current: 0, total: config.cards.length });
    try {
      await waitForNextPaint();
      const blob = await generatePromocaoIndividualZipBlob(config, (current, total) => {
        setZipProgress({ current, total });
      });
      triggerDownload(blob, `cartoes-promocao-individuais-${config.cards.length}x.zip`);
      void logActivity({
        module: 'cartoes',
        action: 'export_promocao_zip',
        summary: `Exportou ZIP com ${config.cards.length} cartões individuais de promoção`,
      });
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar ZIP.');
      return false;
    } finally {
      setZipProgress(null);
    }
  };

  useEffect(() => {
    if (externalDownloadSignal <= 0) return;
    void handleDownloadPdf();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDownloadSignal]);

  // Reusable Individual Editor Controls
  const renderIndividualEditor = () => (
    <div className="space-y-3.5">
      {/* Card selector / step header */}
      <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] border border-white/10 px-2.5 py-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={config.cards.length <= 1}
            onClick={() => stepSelectedCard(-1)}
            aria-label="Cartão anterior"
            className="w-7 h-7 rounded-md bg-white/[0.05] hover:bg-white/[0.12] disabled:opacity-35 text-[#E4EAE6] flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono font-semibold text-[#E5C17B] px-1.5">
            #{selectedCardIndex + 1} / {config.cards.length}
          </span>
          <button
            type="button"
            disabled={config.cards.length <= 1}
            onClick={() => stepSelectedCard(1)}
            aria-label="Próximo cartão"
            className="w-7 h-7 rounded-md bg-white/[0.05] hover:bg-white/[0.12] disabled:opacity-35 text-[#E4EAE6] flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleDuplicateCard(selectedCard)}
            title="Duplicar este cartão"
            className="w-7 h-7 rounded-md bg-white/[0.05] hover:bg-white/[0.12] text-[#83B499] flex items-center justify-center cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleRemoveCard(selectedCard.id)}
            title="Remover este cartão"
            className="w-7 h-7 rounded-md bg-red-950/40 hover:bg-red-900/60 text-red-300 flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tratamento */}
      <div className="space-y-1.5">
        <span className="siscom-field-label !text-[11px]">Tratamento</span>
        <SiscomSegmentedTabs
          layoutId="promocao-prefix-tabs"
          size="sm"
          ariaLabel="Prefixo do destinatário"
          value={selectedCard.prefix}
          onChange={(v) => handleUpdateSelectedCard({ prefix: v as PromocaoPrefixMode })}
          options={[
            { value: 'AUTO', label: 'Auto' },
            { value: 'AO', label: 'AO' },
            { value: 'À', label: 'À' },
            { value: 'NENHUM', label: 'Nenhum' },
          ]}
        />
      </div>

      {/* Graduação / Posto & Arma/QM (free text inputs!) */}
      <div className="grid grid-cols-2 gap-2.5">
        <label className="space-y-1">
          <span className="siscom-field-label !text-[11px]">Graduação / Posto</span>
          <input
            type="text"
            list="promocao-postos-list"
            value={selectedCard.postoGraduacao}
            onChange={(e) => handleUpdateSelectedCard({ postoGraduacao: e.target.value })}
            placeholder="Ex: Cb, 3º Sgt, Cap"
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
            value={selectedCard.armaQuadro}
            onChange={(e) => handleUpdateSelectedCard({ armaQuadro: e.target.value })}
            placeholder="Ex: Inf, Com"
            className="siscom-input !min-h-[38px] text-xs"
          />
        </label>
      </div>

      {/* Nome completo */}
      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Nome completo</span>
        <input
          type="text"
          value={selectedCard.nomeCompleto}
          onChange={(e) => handleUpdateSelectedCard({ nomeCompleto: e.target.value })}
          placeholder="Ex: Lucas Ferreira da Silva"
          className="siscom-input !min-h-[38px] text-xs"
        />
      </label>

      {/* Nome de guerra (em negrito) */}
      <div className="space-y-1">
        <label className="block space-y-1">
          <span className="siscom-field-label !text-[11px]">Nome de guerra (em negrito)</span>
          <input
            type="text"
            value={selectedCard.nomeGuerra}
            onChange={(e) => handleUpdateSelectedCard({ nomeGuerra: e.target.value })}
            placeholder="Ex: Ferreira (ou João Silva)"
            className="siscom-input !min-h-[38px] text-xs"
          />
        </label>
        {selectedCard.nomeGuerra.trim() && selectedCard.nomeCompleto.trim() && (
          <p
            className={`text-[10.5px] leading-snug ${
              selectedRecipientInfo.warNameMatched ? 'text-[#83B499]' : 'text-amber-300'
            }`}
          >
            {selectedRecipientInfo.warNameMatched
              ? 'Nome de guerra destacado em negrito no cartão.'
              : 'Trecho não encontrado no nome completo — verifique a grafia.'}
          </p>
        )}
      </div>

      {/* Live recipient preview line */}
      <div className="rounded-lg bg-white/[0.03] border border-white/8 px-3 py-2 text-[11px] text-[#E4EAE6] leading-snug">
        <span className="block text-[9.5px] uppercase tracking-wider text-[#98A89F] mb-0.5">
          Prévia da linha no cartão
        </span>
        <span className="font-serif tracking-wide">
          {selectedRecipientInfo.segments.map((seg, i) =>
            seg.bold ? (
              <strong key={i} className="font-bold text-white">
                {seg.text}
              </strong>
            ) : (
              <span key={i}>{seg.text}</span>
            )
          )}
        </span>
      </div>

      {/* Per-card date */}
      <div className="space-y-1.5 border-t border-white/8 pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="siscom-field-label !text-[11px]">Data deste cartão</span>
          <button
            type="button"
            onClick={() => handleUpdateSelectedCard({ dateText: formatTodayPromocaoDate() })}
            className="text-[11px] text-[#E5C17B] hover:text-[#F4E6C4] transition-colors cursor-pointer"
          >
            Hoje
          </button>
        </div>
        <input
          type="text"
          aria-label="Data deste cartão"
          value={selectedCard.dateText}
          onChange={(e) => handleUpdateSelectedCard({ dateText: e.target.value })}
          placeholder="Quartel na Vila Militar, RJ, 1º de Dezembro de 2026"
          className="siscom-input !min-h-[38px] text-xs"
        />
      </div>
    </div>
  );

  // Reusable Batch Editor Controls
  const renderBatchEditor = () => (
    <div className="space-y-4">
      {batchFeedback && (
        <div className="rounded-lg bg-[#1D3B2C]/80 border border-[#83B499]/50 px-3 py-2 text-[11px] text-[#D7EFE0] flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-[#83B499] shrink-0" />
          <span>{batchFeedback}</span>
        </div>
      )}

      {/* Batch Date */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="siscom-field-label !text-[11px]">Data para todos os cartões</span>
          <button
            type="button"
            onClick={() => setBatchDate(formatTodayPromocaoDate())}
            className="text-[11px] text-[#E5C17B] hover:text-[#F4E6C4] cursor-pointer"
          >
            Hoje
          </button>
        </div>
        <input
          type="text"
          value={batchDate}
          onChange={(e) => setBatchDate(e.target.value)}
          placeholder="Quartel na Vila Militar, RJ, 1º de Dezembro de 2026"
          className="siscom-input !min-h-[38px] text-xs"
        />
        <button
          type="button"
          onClick={handleApplyBatchDate}
          className="siscom-btn siscom-btn-secondary w-full !min-h-[34px] text-xs cursor-pointer"
        >
          <Calendar className="w-3.5 h-3.5 text-[#83B499]" />
          <span>Aplicar data em todos ({config.cards.length})</span>
        </button>
      </div>

      {/* Batch Rank & Arma/QM */}
      <div className="space-y-2.5 border-t border-white/8 pt-3.5">
        <span className="siscom-field-label !text-[11px]">Graduação / Posto em lote</span>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            list="promocao-postos-list"
            value={batchPosto}
            onChange={(e) => setBatchPosto(e.target.value)}
            placeholder="Ex: Cb, 3º Sgt"
            className="siscom-input flex-1 !min-h-[36px] text-xs"
          />
          <button
            type="button"
            onClick={handleApplyBatchPosto}
            className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs shrink-0 cursor-pointer"
          >
            Aplicar
          </button>
        </div>

        <span className="siscom-field-label !text-[11px] block pt-1">Arma / QM em lote</span>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={batchArma}
            onChange={(e) => setBatchArma(e.target.value)}
            placeholder="Vazio para limpar ou ex: Inf"
            className="siscom-input flex-1 !min-h-[36px] text-xs"
          />
          <button
            type="button"
            onClick={handleApplyBatchArma}
            className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs shrink-0 cursor-pointer"
          >
            Aplicar
          </button>
        </div>

        <div className="pt-1 space-y-1.5">
          <span className="siscom-field-label !text-[11px]">Tratamento em lote</span>
          <div className="flex items-center gap-1.5">
            <div className="flex-1">
              <SiscomSegmentedTabs
                layoutId="promocao-batch-prefix-tabs"
                size="sm"
                ariaLabel="Tratamento em lote"
                value={batchPrefix}
                onChange={(v) => setBatchPrefix(v as PromocaoPrefixMode)}
                options={[
                  { value: 'AUTO', label: 'Auto' },
                  { value: 'AO', label: 'AO' },
                  { value: 'À', label: 'À' },
                  { value: 'NENHUM', label: 'Nenhum' },
                ]}
              />
            </div>
            <button
              type="button"
              onClick={handleApplyBatchPrefix}
              className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-2.5 text-xs shrink-0 cursor-pointer"
            >
              Aplicar
            </button>
          </div>
        </div>
      </div>

      {/* Quick Paste List */}
      <div className="space-y-2 border-t border-white/8 pt-3.5">
        <span className="siscom-field-label !text-[11px]">Colar lista rápida (1 por linha)</span>
        <textarea
          rows={3}
          value={quickPasteText}
          onChange={(e) => setQuickPasteText(e.target.value)}
          placeholder={'Lucas Ferreira da Silva | Ferreira\nPedro Henrique Santos | Santos'}
          className="siscom-input !min-h-[78px] py-2 text-xs leading-relaxed resize-y"
        />
        <p className="text-[10.5px] text-[#98A89F]">
          Use <span className="font-mono text-[#C6D4CC]">Nome Completo | Nome de Guerra</span> ou apenas o nome completo (usa a graduação e data acima).
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!quickPasteText.trim()}
            onClick={() => handleImportQuickPaste('append')}
            className="siscom-btn siscom-btn-secondary !min-h-[34px] text-xs disabled:opacity-40 cursor-pointer"
          >
            Adicionar à lista
          </button>
          <SiscomHoldConfirmButton
            disabled={!quickPasteText.trim()}
            onConfirm={() => handleImportQuickPaste('replace')}
            fillTone="gold"
            holdDurationMs={800}
            label="Segure: Substituir"
            holdingLabel="Substituindo..."
            className="siscom-btn siscom-btn-gold !min-h-[34px] text-xs"
            title="Segure para substituir toda a lista atual"
          />
        </div>
      </div>

      {/* Commander Signature Toggle, Size & Signer Info */}
      <div className="border-t border-white/8 pt-3.5">
        <CommanderSignatureControls
          includeSignature={config.includeSignature}
          onIncludeSignatureChange={(next) =>
            setConfig((prev) => ({ ...prev, includeSignature: next }))
          }
          signatureScale={config.signatureScale}
          onSignatureScaleChange={(next) =>
            setConfig((prev) => ({ ...prev, signatureScale: next }))
          }
          signerName={config.commanderName}
          onSignerNameChange={(next) => setConfig((prev) => ({ ...prev, commanderName: next }))}
          signerTitle={config.commanderTitle}
          onSignerTitleChange={(next) => setConfig((prev) => ({ ...prev, commanderTitle: next }))}
          defaultSignerName={PROMOCAO_DEFAULT_COMMANDER_NAME}
          defaultSignerTitle={PROMOCAO_DEFAULT_COMMANDER_TITLE}
        />
      </div>

      {/* Optional Header Title & Shared Message */}
      <div className="space-y-3 border-t border-white/8 pt-3.5">
        <label className="block space-y-1">
          <span className="siscom-field-label !text-[11px]">Título superior (opcional)</span>
          <input
            type="text"
            value={config.headerTitle}
            onChange={(e) => setConfig((prev) => ({ ...prev, headerTitle: e.target.value }))}
            placeholder="Ex.: PROMOÇÃO, CUMPRIMENTOS..."
            className="siscom-input !min-h-[36px] text-xs"
          />
        </label>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="siscom-field-label !text-[11px]">Mensagem de promoção</span>
            <button
              type="button"
              onClick={() => setConfig((prev) => ({ ...prev, bodyText: DEFAULT_PROMOCAO_BODY }))}
              className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Padrão
            </button>
          </div>
          <textarea
            rows={5}
            value={config.bodyText}
            onChange={(e) => setConfig((prev) => ({ ...prev, bodyText: e.target.value }))}
            className="siscom-input !min-h-[110px] py-2 text-xs leading-relaxed resize-y"
          />
          {bodyFitInfo.shrunk && (
            <p className="text-[11px] text-[#83B499]">
              Ajustado automaticamente ({bodyFitInfo.lineCount} linhas)
            </p>
          )}
        </div>
      </div>
    </div>
  );

  // Reusable Cards List Panel
  const renderCardsList = (compactForDrawer = false) => (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={Boolean(importProgress)}
          onClick={() => fileInputRef.current?.click()}
          className="siscom-btn siscom-btn-secondary !min-h-[38px] !px-2.5 text-xs font-medium border-[#E5C17B]/35 text-[#F4E6C4] hover:border-[#E5C17B]/60 cursor-pointer disabled:opacity-50"
        >
          {importProgress ? (
            <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
          ) : (
            <FileUp className="w-3.5 h-3.5 text-[#E5C17B]" />
          )}
          <span>{importProgress ? `${importProgress.pct}%` : 'Subir arquivo'}</span>
        </button>

        <button
          type="button"
          onClick={handleAddBlankCard}
          className="siscom-btn siscom-btn-primary !min-h-[38px] !px-2.5 text-xs font-medium cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Novo cartão</span>
        </button>
      </div>

      {importProgress && (
        <div className="rounded-lg bg-white/[0.04] border border-white/10 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-[#E4EAE6]">
            <span className="truncate">{importProgress.label}</span>
            <span className="font-mono text-[#E5C17B] shrink-0">{importProgress.pct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#E5C17B] transition-all duration-300"
              style={{ width: `${importProgress.pct}%` }}
            />
          </div>
        </div>
      )}

      {pendingImport && (
        <div className="rounded-xl bg-[#1A2F24]/90 border border-[#E5C17B]/45 p-3 space-y-2.5">
          <p className="text-xs text-[#F4E6C4] font-medium leading-snug">
            {pendingImport.cards.length} militar(es) encontrados em "{pendingImport.fileName}". Como deseja importar?
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <SiscomHoldConfirmButton
              onConfirm={() => applyImportedResult(pendingImport, 'replace')}
              fillTone="gold"
              holdDurationMs={800}
              label="Segure: Substituir"
              holdingLabel="Substituindo..."
              className="siscom-btn siscom-btn-gold !min-h-[34px] text-xs"
              title="Segure para substituir toda a lista atual"
            />
            <button
              type="button"
              onClick={() => applyImportedResult(pendingImport, 'append')}
              className="siscom-btn siscom-btn-secondary !min-h-[34px] text-xs cursor-pointer"
            >
              Adicionar ao fim
            </button>
          </div>
          <button
            type="button"
            onClick={() => setPendingImport(null)}
            className="w-full text-[11px] text-[#98A89F] hover:text-white cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      )}

      {importNotice && (
        <div className="rounded-lg bg-[#1D3B2C]/70 border border-[#83B499]/40 px-2.5 py-2 text-[11px] text-[#D7EFE0] flex items-start justify-between gap-2">
          <span>{importNotice}</span>
          <button
            type="button"
            onClick={() => setImportNotice(null)}
            className="text-[#83B499] hover:text-white shrink-0 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* Cards scrollable list */}
      <div
        className={
          compactForDrawer
            ? 'grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[300px] overflow-y-auto pr-1'
            : 'space-y-1.5 max-h-[245px] overflow-y-auto pr-1'
        }
      >
        {config.cards.map((card, idx) => {
          const isSel = card.id === selectedCard.id;
          const pageNum = Math.floor(idx / effectiveCardsPerPage) + 1;
          const info = buildPromocaoRecipientSegments(card);
          return (
            <div
              key={card.id}
              className={`rounded-lg border transition-colors flex items-center justify-between gap-1.5 px-2.5 py-2 ${
                isSel
                  ? 'bg-[#1D3B2C]/85 border-[#83B499]/60 text-white'
                  : 'bg-white/[0.025] border-white/[0.08] hover:bg-white/[0.06] text-[#C6D4CC]'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  handleSelectCard(card.id);
                  if (compactForDrawer) setTabletDrawer(null);
                }}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[10px] text-[#83B499] shrink-0">
                    {idx + 1}.
                  </span>
                  <span className="text-[11.5px] truncate">
                    {info.segments.map((seg, si) =>
                      seg.bold ? (
                        <strong key={si} className="font-bold text-white">
                          {seg.text}
                        </strong>
                      ) : (
                        <span key={si}>{seg.text}</span>
                      )
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 mt-0.5 text-[10px] text-[#98A89F]">
                  <span className="font-mono text-[#E5C17B]/90">Folha {pageNum}</span>
                  <span className="truncate">{card.dateText.replace(/^Quartel na Vila Militar,\s*RJ,\s*/i, '')}</span>
                </div>
              </button>

              <button
                type="button"
                title="Remover cartão"
                onClick={() => handleRemoveCard(card.id)}
                className="w-6 h-6 rounded-md bg-white/[0.04] hover:bg-red-950/60 text-[#98A89F] hover:text-red-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );

  // Tablet Drawer Definition
  const activeTabletDrawer: TabletWorkspaceDrawer | null = (() => {
    if (!tabletDrawer) return null;

    if (tabletDrawer === 'lista') {
      return {
        title: `Militares Promovidos (${config.cards.length} · ${totalPages} folha(s) A4)`,
        anchor: 'top',
        onClose: () => setTabletDrawer(null),
        content: renderCardsList(true),
      };
    }

    if (tabletDrawer === 'medidas') {
      return {
        title: 'Tamanho do Cartão & Aproveitamento A4',
        anchor: 'top',
        onClose: () => setTabletDrawer(null),
        headerAction: (
          <button
            type="button"
            onClick={() => {
              setCapNotice(null);
              setConfig((prev) => ({
                ...prev,
                cardWidthMm: DEFAULT_PROMOCAO_BATCH_CONFIG.cardWidthMm,
                cardHeightMm: DEFAULT_PROMOCAO_BATCH_CONFIG.cardHeightMm,
                cardsPerPage: 4,
              }));
            }}
            className="min-h-[30px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs text-[#83B499] bg-white/[0.05] border border-white/[0.1] cursor-pointer"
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
                  className="siscom-input !min-h-[38px] font-mono text-sm"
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
                  className="siscom-input !min-h-[38px] font-mono text-sm"
                />
              </label>
              <div className="siscom-liquid-subcard flex items-center justify-between rounded-lg px-3 min-h-[38px] text-xs">
                <span className="text-[#98A89F]">Cabem/A4</span>
                <span className="font-mono font-semibold text-[#83B499]">
                  {capacityInfo.maxPerPage}
                </span>
              </div>
            </div>

            <ProportionalDimensionSlider
              compact
              width={config.cardWidthMm}
              height={config.cardHeightMm}
              minWidth={45}
              maxWidth={290}
              minHeight={35}
              maxHeight={290}
              referenceWidth={DEFAULT_PROMOCAO_BATCH_CONFIG.cardWidthMm}
              precision={1}
              ariaLabel="Redimensionar proporcionalmente o cartão de promoção"
              onChange={handleProportionalSizeChange}
            />

            <div className="space-y-1.5">
              <span className="siscom-field-label !text-[11px]">
                Cartões por folha A4 ({effectiveCardsPerPage} de {capacityInfo.maxPerPage})
              </span>
              <div className="flex items-center gap-2">
                <SiscomRangeSlider
                  aria-label="Cartões por folha A4"
                  scrubLabel="Cartões por folha"
                  scrubValueLabel={`${effectiveCardsPerPage} / ${capacityInfo.maxPerPage}`}
                  min={1}
                  max={capacityInfo.maxPerPage}
                  step={1}
                  value={effectiveCardsPerPage}
                  defaultResetValue={Math.min(DEFAULT_PROMOCAO_BATCH_CONFIG.cardsPerPage, capacityInfo.maxPerPage)}
                  onChange={(next) => handleCardsPerPageChange(next)}
                  className="flex-1"
                />
                <span className="font-mono text-xs text-[#E5C17B] shrink-0">
                  {totalPages} folha(s)
                </span>
              </div>
            </div>
            {capNotice && <SiscomAlert tone="warning">{capNotice}</SiscomAlert>}
          </div>
        ),
      };
    }

    if (tabletDrawer === 'individual') {
      return {
        title: `Cartão #${selectedCardIndex + 1} de ${config.cards.length}`,
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        content: <div className="max-h-[45vh] overflow-y-auto pr-1">{renderIndividualEditor()}</div>,
      };
    }

    return {
      title: 'Edição em Lote, Assinatura e Mensagem',
      anchor: 'bottom',
      onClose: () => setTabletDrawer(null),
      content: (
        <div className="max-h-[45vh] overflow-y-auto pr-1 space-y-4">
          {renderBatchEditor()}
          <div className="border-t border-white/8 pt-3">
            <SaveAsTemplateButton
              isModified={isTemplateModified}
              suggestedName={config.headerTitle.trim() || 'Promoção Personalizada'}
              buildConfig={buildPromocaoTemplateConfig}
            />
          </div>
        </div>
      ),
    };
  })();

  return (
    <>
      <FileDropOverlay
        visible={isDraggingFiles}
        title="Solte o arquivo com a relação de promovidos"
        subtitle="Aceita PDF, Word, LibreOffice, Excel, CSV, TXT ou imagem para gerar todos os cartões"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept={PROMOCAO_IMPORT_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleUploadFile(file);
        }}
      />

      <WorkspaceSplitLayout
        sidebarWidthClass="lg:w-[308px] xl:w-[330px]"
        rightSidebarWidthClass="lg:w-[295px] xl:w-[320px]"
        tabletDrawer={activeTabletDrawer}
        tabletTopBar={
          <TabletRibbonRow className="justify-between">
            <TabletRibbonGroup>
              <CartaoModelSwitcherTablet />

              <TabletRibbonDivider />

              <TabletRibbonButton
                variant="gold"
                disabled={Boolean(importProgress)}
                onClick={() => fileInputRef.current?.click()}
                icon={
                  importProgress ? (
                    <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
                  ) : (
                    <FileUp className="w-3.5 h-3.5" />
                  )
                }
              >
                {importProgress ? `${importProgress.pct}%` : 'Arquivo'}
              </TabletRibbonButton>

              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'lista'}
                onClick={() => toggleTabletDrawer('lista')}
                icon={<List className="w-3.5 h-3.5 text-[#83B499]" />}
                badge={config.cards.length}
              >
                Lista
              </TabletRibbonButton>

              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'medidas'}
                onClick={() => toggleTabletDrawer('medidas')}
                icon={<Ruler className="w-3.5 h-3.5 text-[#83B499]" />}
                badge={`${effectiveCardsPerPage}/A4`}
              >
                {config.cardWidthMm}×{config.cardHeightMm}
              </TabletRibbonButton>
            </TabletRibbonGroup>

            <TabletRibbonGroup>
              {errorMsg && (
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border bg-red-950/60 border-red-400/35 text-red-200 whitespace-nowrap cursor-pointer"
                >
                  {errorMsg}
                </button>
              )}

              <TabletRibbonButton
                variant="primary"
                onClick={handleDownloadPdf}
                disabled={Boolean(pdfProgress)}
                icon={
                  pdfProgress && pdfDeliveryMode !== 'share' ? (
                    <SiscomSpinner className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )
                }
                badge={totalPages > 1 ? `${totalPages}p` : undefined}
              >
                PDF
              </TabletRibbonButton>

              <TabletRibbonButton
                variant="gold"
                onClick={handleSharePdf}
                disabled={Boolean(pdfProgress)}
                icon={
                  pdfProgress && pdfDeliveryMode === 'share' ? (
                    <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )
                }
              >
                {pdfProgress && pdfDeliveryMode === 'share' ? 'Abrindo...' : 'Compartilhar'}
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
              {config.cards.length > 1 && (
                <TabletRibbonIconButton
                  aria-label="Cartão anterior"
                  onClick={() => stepSelectedCard(-1)}
                >
                  <ChevronLeft className="w-4 h-4" />
                </TabletRibbonIconButton>
              )}

              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'individual'}
                onClick={() => toggleTabletDrawer('individual')}
                icon={<User className="w-3.5 h-3.5 text-[#E5C17B]" />}
                badge={`${selectedCardIndex + 1}/${config.cards.length}`}
              >
                <span className="max-w-[180px] truncate inline-block align-bottom">
                  {selectedCard.nomeCompleto || selectedCard.nomeGuerra || 'Editar cartão'}
                </span>
              </TabletRibbonButton>

              {config.cards.length > 1 && (
                <TabletRibbonIconButton
                  aria-label="Próximo cartão"
                  onClick={() => stepSelectedCard(1)}
                >
                  <ChevronRight className="w-4 h-4" />
                </TabletRibbonIconButton>
              )}
            </TabletRibbonGroup>

            <TabletRibbonGroup>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'lote'}
                onClick={() => toggleTabletDrawer('lote')}
                icon={<SlidersHorizontal className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Em lote
              </TabletRibbonButton>

              <TabletRibbonButton
                onClick={() =>
                  setConfig((prev) => ({ ...prev, includeSignature: !prev.includeSignature }))
                }
                variant={config.includeSignature ? 'gold' : 'default'}
                icon={<PenTool className="w-3.5 h-3.5" />}
              >
                {config.includeSignature
                  ? `Assin. ${Math.round(config.signatureScale * 100)}%`
                  : 'Sem assin.'}
              </TabletRibbonButton>

              <SaveAsTemplateButton
                compact
                isModified={isTemplateModified}
                suggestedName={config.headerTitle.trim() || 'Promoção Personalizada'}
                buildConfig={buildPromocaoTemplateConfig}
              />
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        sidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
            {/* Card Model Switcher */}
            <CartaoModelSwitcherSidebar />

            {/* Individual Cards List & File Upload */}
            <section className="space-y-2.5 border-t border-white/8 pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label">
                  Promovidos ({config.cards.length})
                </span>
                <span className="text-[11px] font-mono text-[#E5C17B]">
                  {totalPages} folha{totalPages > 1 ? 's' : ''} A4
                </span>
              </div>
              {renderCardsList(false)}
            </section>

            {/* Size & A4 Imposition Controls */}
            <section className="space-y-3 border-t border-white/8 pt-4">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label">Tamanho & Folha A4</span>
                <button
                  type="button"
                  onClick={() => {
                    setCapNotice(null);
                    setConfig((prev) => ({
                      ...prev,
                      cardWidthMm: DEFAULT_PROMOCAO_BATCH_CONFIG.cardWidthMm,
                      cardHeightMm: DEFAULT_PROMOCAO_BATCH_CONFIG.cardHeightMm,
                      cardsPerPage: 4,
                    }));
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Padrão
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="block text-[11px] text-[#98A89F]">Largura (mm)</span>
                  <input
                    type="number"
                    min={45}
                    max={290}
                    step={1}
                    value={config.cardWidthMm}
                    onChange={(e) => handleSizeChange('cardWidthMm', e.target.value)}
                    className="siscom-input !min-h-[38px] font-mono text-sm"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] text-[#98A89F]">Altura (mm)</span>
                  <input
                    type="number"
                    min={35}
                    max={290}
                    step={1}
                    value={config.cardHeightMm}
                    onChange={(e) => handleSizeChange('cardHeightMm', e.target.value)}
                    className="siscom-input !min-h-[38px] font-mono text-sm"
                  />
                </label>
              </div>

              <ProportionalDimensionSlider
                width={config.cardWidthMm}
                height={config.cardHeightMm}
                minWidth={45}
                maxWidth={290}
                minHeight={35}
                maxHeight={290}
                referenceWidth={DEFAULT_PROMOCAO_BATCH_CONFIG.cardWidthMm}
                precision={1}
                ariaLabel="Redimensionar proporcionalmente o cartão de promoção"
                onChange={handleProportionalSizeChange}
              />

              <div className="siscom-liquid-subcard rounded-lg px-3 py-2 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[#98A89F]">Cabem nesta medida (A4)</span>
                  <span className="font-mono font-semibold text-[#83B499]">
                    até {capacityInfo.maxPerPage} / folha
                  </span>
                </div>
                <p className="text-[11px] text-[#B8C4BC]">
                  Usando {effectiveCardsPerPage} por folha → {totalPages} folha{totalPages > 1 ? 's' : ''} A4 ({activeLayoutMeta.cols}×{activeLayoutMeta.rows} na folha atual)
                </p>
              </div>

              {/* Cards per page selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#98A89F]">Cartões por folha A4</span>
                  <span className="font-mono text-[#E5C17B]">
                    {effectiveCardsPerPage} / {capacityInfo.maxPerPage}
                  </span>
                </div>

                {capacityInfo.maxPerPage <= 6 ? (
                  <div
                    className="grid gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${Math.min(6, capacityInfo.maxPerPage)}, minmax(0, 1fr))`,
                    }}
                  >
                    {Array.from({ length: capacityInfo.maxPerPage }, (_, idx) => idx + 1).map(
                      (n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => handleCardsPerPageChange(n)}
                          className={`min-h-[36px] rounded-lg text-xs font-mono font-semibold transition-all active:scale-[0.96] border cursor-pointer ${
                            effectiveCardsPerPage === n
                              ? 'bg-[#2D5A43]/85 border-[#83B499]/65 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'bg-[#0A110E]/45 border-white/12 text-[#B8B3A6] hover:text-[#E4EAE6] hover:border-white/25'
                          }`}
                        >
                          {n}
                        </button>
                      )
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5">
                    <SiscomRangeSlider
                      aria-label="Cartões por folha A4"
                      scrubLabel="Cartões por folha"
                      scrubValueLabel={`${effectiveCardsPerPage} / ${capacityInfo.maxPerPage}`}
                      min={1}
                      max={capacityInfo.maxPerPage}
                      step={1}
                      value={effectiveCardsPerPage}
                      defaultResetValue={Math.min(DEFAULT_PROMOCAO_BATCH_CONFIG.cardsPerPage, capacityInfo.maxPerPage)}
                      onChange={(next) => handleCardsPerPageChange(next)}
                      className="flex-1"
                    />
                    <input
                      type="number"
                      min={1}
                      max={capacityInfo.maxPerPage}
                      value={effectiveCardsPerPage}
                      onChange={(e) => handleCardsPerPageChange(Number(e.target.value))}
                      className="siscom-input !w-16 !min-h-[36px] !px-2 font-mono text-center text-xs"
                    />
                  </div>
                )}

                {activeLayoutMeta.oversizedWarning && (
                  <SiscomAlert tone="warning">{activeLayoutMeta.oversizedWarning}</SiscomAlert>
                )}
                {capNotice && <SiscomAlert tone="warning">{capNotice}</SiscomAlert>}
              </div>
            </section>

            {/* Export Actions */}
            <section className="space-y-2 border-t border-white/8 pt-4">
              <span className="siscom-field-label">Exportação</span>

              {errorMsg && <SiscomAlert tone="error">{errorMsg}</SiscomAlert>}

              <div className="grid grid-cols-2 gap-1.5">
                <SiscomProgressButton
                  type="button"
                  actionKind="pdf"
                  loading={Boolean(pdfProgress && pdfDeliveryMode !== 'share')}
                  disabled={Boolean(pdfProgress && pdfDeliveryMode === 'share')}
                  onClick={handleDownloadPdf}
                  icon={<Download className="w-3.5 h-3.5" />}
                  label={`PDF (${totalPages} A4)`}
                  loadingLabel={
                    pdfProgress ? `(${pdfProgress.current}/${pdfProgress.total})` : 'Gerando...'
                  }
                  doneLabel="PDF pronto"
                  className="siscom-btn siscom-btn-primary !min-h-[42px] text-xs font-semibold cursor-pointer"
                />

                <SiscomProgressButton
                  type="button"
                  actionKind="export"
                  loading={Boolean(pdfProgress && pdfDeliveryMode === 'share')}
                  disabled={Boolean(pdfProgress && pdfDeliveryMode !== 'share')}
                  onClick={handleSharePdf}
                  icon={<Share2 className="w-3.5 h-3.5" />}
                  label="Compartilhar"
                  loadingLabel={
                    pdfProgress ? `(${pdfProgress.current}/${pdfProgress.total})` : 'Abrindo...'
                  }
                  doneLabel="Pronto"
                  className="siscom-btn siscom-btn-gold !min-h-[42px] text-xs font-semibold cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <SiscomProgressButton
                  type="button"
                  actionKind="export"
                  loading={isExportingPng}
                  onClick={handleDownloadCurrentSheetPng}
                  icon={<ImageIcon className="w-3.5 h-3.5 text-[#83B499]" />}
                  label={`PNG Folha ${safePageIndex + 1}`}
                  loadingLabel="Gerando..."
                  doneLabel="Pronto"
                  className="siscom-btn siscom-btn-secondary !min-h-[38px] text-[11.5px] cursor-pointer"
                />

                <SiscomProgressButton
                  type="button"
                  actionKind="export"
                  loading={isExportingSinglePng}
                  onClick={handleDownloadSinglePng}
                  icon={<Award className="w-3.5 h-3.5 text-[#E5C17B]" />}
                  label={`PNG Cartão #${selectedCardIndex + 1}`}
                  loadingLabel="Gerando..."
                  doneLabel="Pronto"
                  className="siscom-btn siscom-btn-secondary !min-h-[38px] text-[11.5px] cursor-pointer"
                />
              </div>

              {config.cards.length > 1 && (
                <SiscomProgressButton
                  type="button"
                  actionKind="export"
                  loading={Boolean(zipProgress)}
                  onClick={handleDownloadAllZip}
                  icon={<Archive className="w-3.5 h-3.5 text-[#E5C17B]" />}
                  label={`Baixar ZIP (${config.cards.length} cartões individuais)`}
                  loadingLabel={
                    zipProgress
                      ? `Gerando ZIP (${zipProgress.current}/${zipProgress.total})...`
                      : 'Gerando ZIP...'
                  }
                  doneLabel="ZIP pronto"
                  className="siscom-btn siscom-btn-secondary w-full !min-h-[38px] text-xs cursor-pointer"
                />
              )}

              <SiscomProgressButton
                type="button"
                actionKind="print"
                onClick={() => window.print()}
                icon={<Printer className="w-3.5 h-3.5 text-[#83B499]" />}
                label={`Imprimir (${totalPages} folha${totalPages > 1 ? 's' : ''} A4)`}
                doneLabel="Imprimindo"
                className="siscom-btn siscom-btn-secondary w-full !min-h-[38px] text-xs cursor-pointer"
              />
            </section>
          </div>
        }
        rightSidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-4">
            <SiscomSegmentedTabs
              layoutId="promocao-right-editor-tabs"
              ariaLabel="Modo de edição dos cartões de promoção"
              value={rightTab}
              onChange={(v) => setRightTab(v as 'individual' | 'lote')}
              options={[
                { value: 'individual', label: `Individual (#${selectedCardIndex + 1})` },
                { value: 'lote', label: 'Lote & Assin.' },
              ]}
            />

            {rightTab === 'individual' ? (
              <div className="space-y-4">
                {renderIndividualEditor()}
                <div className="border-t border-white/8 pt-3.5">
                  <CommanderSignatureControls
                    compact
                    includeSignature={config.includeSignature}
                    onIncludeSignatureChange={(next) =>
                      setConfig((prev) => ({ ...prev, includeSignature: next }))
                    }
                    signatureScale={config.signatureScale}
                    onSignatureScaleChange={(next) =>
                      setConfig((prev) => ({ ...prev, signatureScale: next }))
                    }
                    signerName={config.commanderName}
                    onSignerNameChange={(next) =>
                      setConfig((prev) => ({ ...prev, commanderName: next }))
                    }
                    signerTitle={config.commanderTitle}
                    onSignerTitleChange={(next) =>
                      setConfig((prev) => ({ ...prev, commanderTitle: next }))
                    }
                    defaultSignerName={PROMOCAO_DEFAULT_COMMANDER_NAME}
                    defaultSignerTitle={PROMOCAO_DEFAULT_COMMANDER_TITLE}
                  />
                </div>
              </div>
            ) : (
              renderBatchEditor()
            )}

            <div className="border-t border-white/8 pt-3.5">
              <SaveAsTemplateButton
                isModified={isTemplateModified}
                suggestedName={config.headerTitle.trim() || 'Promoção Personalizada'}
                buildConfig={buildPromocaoTemplateConfig}
              />
            </div>
          </div>
        }
      >
        {/* Center Interactive Screen Preview (single active A4 sheet with page navigation) */}
        <div className="no-print w-full min-h-full flex flex-col items-center gap-3">
          {/* Sheet Pagination & Hint Bar */}
          <div className="w-full max-w-[680px] flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="inline-flex items-center gap-1.5 text-xs text-[#C6D4CC]">
              <Layers className="w-3.5 h-3.5 text-[#83B499]" />
              <span>
                <strong className="text-white">{config.cards.length}</strong>{' '}
                {config.cards.length === 1 ? 'cartão' : 'cartões'} ·{' '}
                <strong className="text-[#E5C17B]">{activePageCards.length}</strong> nesta folha
              </span>
            </div>

            {totalPages > 1 ? (
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D1612]/80 border border-white/12 px-1.5 py-1">
                <button
                  type="button"
                  disabled={safePageIndex <= 0}
                  onClick={() => setActivePageIndex((p) => Math.max(0, p - 1))}
                  aria-label="Folha anterior"
                  className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-35 text-[#E4EAE6] flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-[#E4EAE6] px-1.5">
                  Folha <strong className="text-[#E5C17B]">{safePageIndex + 1}</strong> de{' '}
                  {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePageIndex >= totalPages - 1}
                  onClick={() => setActivePageIndex((p) => Math.min(totalPages - 1, p + 1))}
                  aria-label="Próxima folha"
                  className="w-7 h-7 rounded-md hover:bg-white/10 disabled:opacity-35 text-[#E4EAE6] flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <span className="text-[11px] text-[#98A89F]">
                Clique em um cartão para editar individualmente
              </span>
            )}
          </div>

          <PinchZoomSheetFrame
            maxWidthClass="max-w-[680px]"
            className="rounded-xl shadow-2xl border border-white/10 bg-white"
          >
            <SiscomPreviewSheetTransition transitionKey={safePageIndex} className="w-full">
              <PromocaoA4SheetSvg
                config={config}
                pageCards={activePageCards}
                pageIndex={safePageIndex}
                selectedCardId={selectedCard.id}
                onSelectCard={(id) => {
                  setSelectedCardId(id);
                  setRightTab('individual');
                }}
                idPrefix="promo-screen"
              />
            </SiscomPreviewSheetTransition>
          </PinchZoomSheetFrame>
        </div>

        {/* Print-only Full Multi-Page A4 Output (all sheets rendered cleanly for window.print) */}
        <div className="hidden print:block print-wrapper">
          {pages.map((pCards, pIdx) => (
            <div key={pIdx} className="print-page-item">
              <PromocaoA4SheetSvg
                config={config}
                pageCards={pCards}
                pageIndex={pIdx}
                idPrefix="promo-print"
                className="print-a4-sheet w-full h-auto bg-white block"
              />
            </div>
          ))}
        </div>
      </WorkspaceSplitLayout>
    </>
  );
};
