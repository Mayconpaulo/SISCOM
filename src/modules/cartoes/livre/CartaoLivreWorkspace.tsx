import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Bookmark,
  BookmarkPlus,
  Calendar,
  CopyPlus,
  Download,
  FilePlus2,
  Image as ImageIcon,
  Italic,
  Layers,
  Move,
  PenTool,
  Pencil,
  Printer,
  RotateCcw,
  Ruler,
  Save,
  Share2,
  Trash2,
  Type,
} from 'lucide-react';
import { useAuth } from '../../../core/auth/AuthContext';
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
  TabletRibbonRow,
} from '../../../shared/TabletRibbonPrimitives';
import {
  WorkspaceSplitLayout,
  type TabletWorkspaceDrawer,
} from '../../../shared/WorkspaceSplitLayout';
import {
  SiscomAlert,
  SiscomHoldConfirmButton,
  SiscomModal,
  SiscomPreviewSheetTransition,
  SiscomProgressButton,
  SiscomRangeSlider,
  SiscomSegmentedTabs,
  SiscomSpinner,
} from '../../../shared/ui';
import { useUndoToast } from '../../../shared/UndoToastContext';
import {
  A4_H_MM,
  A4_W_MM,
  computeCartaoLayout,
  getMaxCardsPerPage,
} from '../boasVindas/boasVindasPdf';
import { CARTOES_ASSETS } from '../shared/cartoesAssets';
import { useCartaoModels } from '../shared/CartaoModelsContext';
import {
  CartaoModelSwitcherSidebar,
  CartaoModelSwitcherTablet,
} from '../shared/CartaoModelSwitcher';
import { AlignedBodyEditor } from './AlignedBodyEditor';
import { stripBodyAlignmentMarkers } from './bodyAlignment';
import {
  generateCartaoLivreA4PdfBlob,
  generateCartaoLivreA4PngBlob,
  generateCartaoLivreSinglePngBlob,
  getCartaoLivreMetrics,
  getLivreFontFamilyCss,
  layoutLivreBodyText,
} from './cartaoLivreRenderer';
import {
  createCustomCardTemplate,
  deleteCustomCardTemplate,
  updateCustomCardTemplate,
} from './cartaoLivreStore';
import {
  DEFAULT_CARTAO_LIVRE_CONFIG,
  DEFAULT_LIVRE_SIGNER_NAME,
  DEFAULT_LIVRE_SIGNER_TITLE,
  type CartaoLivreBodyFont,
  type CartaoLivreBorderStyle,
  type CartaoLivreConfig,
  type CartaoLivreTitleAlign,
  type CartaoLivreTitleFont,
  areCartaoLivreConfigsEqual,
  formatTodayLivreDate,
  sanitizeCartaoLivreConfig,
  sanitizeLivreFilename,
} from './cartaoLivreTypes';

const STORAGE_KEY = 'siscom_cartoes_state_v1';

type RightTab = 'textos' | 'posicao' | 'assinatura';
type TabletDrawerKey = 'medidas' | 'visual' | 'textos' | 'posicao' | 'assinatura' | 'modelo' | null;
type DraggableTarget = 'title' | 'body' | 'date' | 'signature';

const COLOR_SWATCHES = [
  { hex: '#0F172A', label: 'Azul-escuro' },
  { hex: '#000000', label: 'Preto' },
  { hex: '#1E3A8A', label: 'Azul institucional' },
  { hex: '#7F1D1D', label: 'Bordô' },
  { hex: '#14532D', label: 'Verde-oliva' },
  { hex: '#78350F', label: 'Dourado-escuro' },
];

const SIZE_PRESETS: { label: string; w: number; h: number; count: number }[] = [
  { label: 'Padrão', w: 134, h: 95, count: 4 },
  { label: 'Vertical', w: 95, h: 134, count: 4 },
  { label: 'A5', w: 204, h: 145, count: 2 },
  { label: 'A4', w: 204, h: 290, count: 1 },
];

function formatTemplateOperationError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message || '';
  if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
    return 'Permissão insuficiente para alterar este modelo. Atualize a página ou verifique se sua conta tem acesso ao módulo Cartões.';
  }
  if (msg.startsWith('{') && msg.includes('"error"')) {
    try {
      const parsed = JSON.parse(msg) as { error?: string };
      if (parsed.error) return parsed.error;
    } catch {
      // Fall through to fallback
    }
  }
  return msg || fallback;
}

function loadDraftFromVault(): CartaoLivreConfig {
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    if (!raw) return sanitizeCartaoLivreConfig(DEFAULT_CARTAO_LIVRE_CONFIG);
    const parsed = JSON.parse(raw) as { livre?: Partial<CartaoLivreConfig> };
    if (parsed && parsed.livre) {
      return sanitizeCartaoLivreConfig(parsed.livre);
    }
  } catch {
    // Ignore storage read error
  }
  return sanitizeCartaoLivreConfig(DEFAULT_CARTAO_LIVRE_CONFIG);
}

function saveDraftToVault(config: CartaoLivreConfig): void {
  try {
    const raw = getSecureVaultItem(STORAGE_KEY);
    const existing = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    setSecureVaultItem(STORAGE_KEY, JSON.stringify({ ...existing, livre: config }));
  } catch {
    // Ignore storage write error
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clampVal(v: number, min: number, max: number): number {
  return Math.round(Math.min(max, Math.max(min, v)) * 10) / 10;
}

export interface CartaoLivreWorkspaceProps {
  externalDownloadSignal?: number;
}

export const CartaoLivreWorkspace: React.FC<CartaoLivreWorkspaceProps> = ({
  externalDownloadSignal = 0,
}) => {
  const { showUndo } = useUndoToast();
  const { account } = useAuth();
  const {
    activeTemplateId,
    templates,
    registerAndSelectTemplate,
    createNewFreeCard,
  } = useCartaoModels();

  const activeTemplate = useMemo(
    () => (activeTemplateId ? templates.find((t) => t.id === activeTemplateId) ?? null : null),
    [activeTemplateId, templates]
  );

  const [config, setConfig] = useState<CartaoLivreConfig>(() =>
    activeTemplate ? sanitizeCartaoLivreConfig(activeTemplate.config) : loadDraftFromVault()
  );

  const [rightTab, setRightTab] = useState<RightTab>('textos');
  const [tabletDrawer, setTabletDrawer] = useState<TabletDrawerKey>(null);
  const [capNotice, setCapNotice] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );

  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isSharingPdf, setIsSharingPdf] = useState(false);
  const [isExportingA4Png, setIsExportingA4Png] = useState(false);
  const [isExportingSinglePng, setIsExportingSinglePng] = useState(false);

  // Template modals
  const [saveModalMode, setSaveModalMode] = useState<'create' | 'rename' | null>(null);
  const [templateNameInput, setTemplateNameInput] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [isDeletingTemplate, setIsDeletingTemplate] = useState(false);

  // Dragging state on the first card
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingTarget, setDraggingTarget] = useState<DraggableTarget | null>(null);
  const [snapCenterX, setSnapCenterX] = useState(false);
  const dragSessionRef = useRef<{
    target: DraggableTarget;
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
    rotated90: boolean;
  } | null>(null);

  // Sync config when switching between saved templates or returning to unsaved free draft
  const prevLoadedTemplateKeyRef = useRef<string | null>(activeTemplateId);
  useEffect(() => {
    if (prevLoadedTemplateKeyRef.current !== activeTemplateId) {
      prevLoadedTemplateKeyRef.current = activeTemplateId;
      setCapNotice(null);
      setStatusNotice(null);
      if (activeTemplate) {
        setConfig(sanitizeCartaoLivreConfig(activeTemplate.config));
      } else {
        setConfig(loadDraftFromVault());
      }
    }
  }, [activeTemplateId, activeTemplate]);

  // If activeTemplateId arrived before templates finished loading from Firestore, load once ready
  const hydratedTemplateIdRef = useRef<string | null>(activeTemplate ? activeTemplate.id : null);
  useEffect(() => {
    if (activeTemplate && hydratedTemplateIdRef.current !== activeTemplate.id) {
      hydratedTemplateIdRef.current = activeTemplate.id;
      setConfig(sanitizeCartaoLivreConfig(activeTemplate.config));
    } else if (!activeTemplateId) {
      hydratedTemplateIdRef.current = null;
    }
  }, [activeTemplate, activeTemplateId]);

  // Persist unsaved free draft locally
  useEffect(() => {
    if (!activeTemplateId) {
      saveDraftToVault(config);
    }
  }, [config, activeTemplateId]);

  // Reset on vault purge
  useEffect(() => {
    const handlePurged = () => {
      if (!activeTemplateId) {
        setConfig(sanitizeCartaoLivreConfig(DEFAULT_CARTAO_LIVRE_CONFIG));
      }
    };
    window.addEventListener('siscom:vault-purged', handlePurged);
    return () => window.removeEventListener('siscom:vault-purged', handlePurged);
  }, [activeTemplateId]);

  const isDirtyTemplate = useMemo(() => {
    if (!activeTemplate) return false;
    return !areCartaoLivreConfigsEqual(
      sanitizeCartaoLivreConfig(config),
      sanitizeCartaoLivreConfig(activeTemplate.config)
    );
  }, [activeTemplate, config]);

  const layout = useMemo(
    () => computeCartaoLayout(config.cardWidthMm, config.cardHeightMm, config.countPerPage),
    [config.cardWidthMm, config.cardHeightMm, config.countPerPage]
  );

  const effectiveCardConfig = useMemo<CartaoLivreConfig>(
    () => ({
      ...config,
      cardWidthMm: layout.cardW,
      cardHeightMm: layout.cardH,
    }),
    [config, layout.cardW, layout.cardH]
  );

  const metrics = useMemo(() => getCartaoLivreMetrics(effectiveCardConfig), [effectiveCardConfig]);

  const bodyLayout = useMemo(
    () =>
      layoutLivreBodyText(
        effectiveCardConfig.bodyText,
        metrics.bodyMaxW,
        metrics.bodyBaseFontSizeMm,
        effectiveCardConfig.bodyFontFamily,
        effectiveCardConfig.bodyBold,
        effectiveCardConfig.bodyItalic,
        effectiveCardConfig.bodyAlign
      ),
    [
      effectiveCardConfig.bodyText,
      metrics.bodyMaxW,
      metrics.bodyBaseFontSizeMm,
      effectiveCardConfig.bodyFontFamily,
      effectiveCardConfig.bodyBold,
      effectiveCardConfig.bodyItalic,
      effectiveCardConfig.bodyAlign,
    ]
  );

  const updateConfig = useCallback((patch: Partial<CartaoLivreConfig>) => {
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSizeChange = (field: 'cardWidthMm' | 'cardHeightMm', rawValue: string) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const min = field === 'cardWidthMm' ? 45 : 35;
    const clamped = Math.min(290, Math.max(min, Math.round(parsed)));
    setConfig((prev) => {
      const nextW = field === 'cardWidthMm' ? clamped : prev.cardWidthMm;
      const nextH = field === 'cardHeightMm' ? clamped : prev.cardHeightMm;
      const limits = getMaxCardsPerPage(nextW, nextH);
      const nextCount = Math.min(prev.countPerPage, limits.maxPerPage);
      if (nextCount < prev.countPerPage) {
        setCapNotice(`Quantidade ajustada para ${nextCount} por folha devido às medidas.`);
      } else {
        setCapNotice(null);
      }
      return {
        ...prev,
        [field]: clamped,
        countPerPage: Math.max(1, nextCount),
      };
    });
  };

  const handleProportionalSizeChange = (nextW: number, nextH: number) => {
    const clampedW = Math.min(290, Math.max(45, Math.round(nextW)));
    const clampedH = Math.min(290, Math.max(35, Math.round(nextH)));
    setConfig((prev) => {
      const limits = getMaxCardsPerPage(clampedW, clampedH);
      const nextCount = Math.min(prev.countPerPage, limits.maxPerPage);
      if (nextCount < prev.countPerPage) {
        setCapNotice(`Quantidade ajustada para ${nextCount} por folha devido às medidas.`);
      } else {
        setCapNotice(null);
      }
      return {
        ...prev,
        cardWidthMm: clampedW,
        cardHeightMm: clampedH,
        countPerPage: Math.max(1, nextCount),
      };
    });
  };

  const handleCountChange = (nextCount: number) => {
    const maxAllowed = layout.maxPerPage;
    if (nextCount > maxAllowed) {
      setCapNotice(`Máximo físico na folha A4 para este tamanho: ${maxAllowed}.`);
      updateConfig({ countPerPage: maxAllowed });
      return;
    }
    setCapNotice(null);
    updateConfig({ countPerPage: Math.max(1, Math.min(24, Math.floor(nextCount))) });
  };

  const getExportBaseName = useCallback(() => {
    const raw = activeTemplate?.name || config.titleText || 'cartao-livre';
    return sanitizeLivreFilename(raw) || 'cartao-livre';
  }, [activeTemplate?.name, config.titleText]);

  const handleExportPdf = useCallback(
    async (delivery: PdfDeliveryMode = 'download') => {
      if (delivery === 'share') {
        setIsSharingPdf(true);
      } else {
        setIsExportingPdf(true);
      }
      setStatusNotice(null);
      try {
        if (delivery === 'download') {
          await waitForNextPaint();
        }
        const blob = await generateCartaoLivreA4PdfBlob(effectiveCardConfig);
        const filename = `${getExportBaseName()}-a4.pdf`;
        const result = await deliverPdfBlob(
          blob,
          filename,
          delivery,
          activeTemplate?.name || config.titleText || 'Cartão'
        );
        if (result === 'fallback-downloaded') {
          setStatusNotice({
            tone: 'success',
            text: 'PDF baixado (compartilhamento nativo indisponível neste navegador).',
          });
        }
        return result;
      } catch (err) {
        setStatusNotice({
          tone: 'error',
          text: err instanceof Error ? err.message : 'Erro ao gerar PDF.',
        });
        return false;
      } finally {
        setIsExportingPdf(false);
        setIsSharingPdf(false);
      }
    },
    [effectiveCardConfig, getExportBaseName, activeTemplate?.name, config.titleText]
  );

  const handleDownloadPdf = useCallback(() => handleExportPdf('download'), [handleExportPdf]);
  const handleSharePdf = useCallback(() => handleExportPdf('share'), [handleExportPdf]);

  const handleDownloadA4Png = useCallback(async () => {
    setIsExportingA4Png(true);
    setStatusNotice(null);
    try {
      await waitForNextPaint();
      const blob = await generateCartaoLivreA4PngBlob(effectiveCardConfig);
      triggerBlobDownload(blob, `${getExportBaseName()}-a4.png`);
      return true;
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erro ao gerar PNG da folha.',
      });
      return false;
    } finally {
      setIsExportingA4Png(false);
    }
  }, [effectiveCardConfig, getExportBaseName]);

  const handleDownloadSinglePng = useCallback(async () => {
    setIsExportingSinglePng(true);
    setStatusNotice(null);
    try {
      await waitForNextPaint();
      const blob = await generateCartaoLivreSinglePngBlob(effectiveCardConfig);
      triggerBlobDownload(blob, `${getExportBaseName()}.png`);
      return true;
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erro ao gerar PNG do cartão.',
      });
      return false;
    } finally {
      setIsExportingSinglePng(false);
    }
  }, [effectiveCardConfig, getExportBaseName]);

  // Listen to external header download signal
  const lastDownloadSignalRef = useRef<number>(externalDownloadSignal);
  useEffect(() => {
    if (externalDownloadSignal > 0 && externalDownloadSignal !== lastDownloadSignalRef.current) {
      lastDownloadSignalRef.current = externalDownloadSignal;
      void handleDownloadPdf();
    }
  }, [externalDownloadSignal, handleDownloadPdf]);

  // Template CRUD handlers
  const openCreateTemplateModal = () => {
    const suggested = activeTemplate
      ? `${activeTemplate.name} (Cópia)`
      : config.showTitle && config.titleText.trim()
        ? config.titleText.trim().split('\n')[0].slice(0, 50)
        : '';
    setTemplateNameInput(suggested);
    setSaveModalMode('create');
  };

  const openRenameTemplateModal = () => {
    if (!activeTemplate) return;
    setTemplateNameInput(activeTemplate.name);
    setSaveModalMode('rename');
  };

  const handleSaveTemplateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) {
      setStatusNotice({ tone: 'error', text: 'Faça login para salvar modelos.' });
      return;
    }
    const trimmed = templateNameInput.trim();
    if (!trimmed) {
      setStatusNotice({ tone: 'error', text: 'Digite um nome para o modelo.' });
      return;
    }

    setIsSavingTemplate(true);
    setStatusNotice(null);
    try {
      if (saveModalMode === 'rename' && activeTemplate) {
        const updated = await updateCustomCardTemplate(activeTemplate, trimmed, config, account);
        registerAndSelectTemplate(updated, false);
        setSaveModalMode(null);
        setStatusNotice({
          tone: 'success',
          text: `Modelo "${updated.name}" renomeado e salvo.`,
        });
      } else {
        const created = await createCustomCardTemplate(trimmed, config, account);
        setSaveModalMode(null);
        registerAndSelectTemplate(created, true);
        setStatusNotice({
          tone: 'success',
          text: `Modelo "${created.name}" salvo! Ele já aparece na lista de modelos.`,
        });
      }
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text: formatTemplateOperationError(err, 'Não foi possível salvar o modelo.'),
      });
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleQuickUpdateActiveTemplate = async () => {
    if (!account || !activeTemplate) return;
    setIsSavingTemplate(true);
    setStatusNotice(null);
    try {
      const updated = await updateCustomCardTemplate(
        activeTemplate,
        activeTemplate.name,
        config,
        account
      );
      registerAndSelectTemplate(updated, false);
      setStatusNotice({
        tone: 'success',
        text: `Alterações salvas no modelo "${updated.name}".`,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text: formatTemplateOperationError(err, 'Erro ao atualizar o modelo.'),
      });
    } finally {
      setIsSavingTemplate(false);
    }
  };

  const handleConfirmDeleteTemplate = async () => {
    if (!account || !activeTemplate) return;
    setIsDeletingTemplate(true);
    setStatusNotice(null);
    try {
      const deletedName = activeTemplate.name;
      await deleteCustomCardTemplate(activeTemplate, account);
      setDeleteModalOpen(false);
      createNewFreeCard();
      setStatusNotice({
        tone: 'success',
        text: `Modelo "${deletedName}" removido.`,
      });
    } catch (err) {
      setStatusNotice({
        tone: 'error',
        text: formatTemplateOperationError(err, 'Erro ao excluir o modelo.'),
      });
    } finally {
      setIsDeletingTemplate(false);
    }
  };

  const handleResetToBlank = () => {
    const previousConfig = config;
    const fresh = sanitizeCartaoLivreConfig({
      ...DEFAULT_CARTAO_LIVRE_CONFIG,
      dateText: formatTodayLivreDate(),
    });
    createNewFreeCard();
    setConfig(fresh);
    saveDraftToVault(fresh);
    setCapNotice(null);
    setStatusNotice(null);
    showUndo({
      message: 'Novo cartão livre iniciado.',
      onUndo: () => {
        setConfig(previousConfig);
        saveDraftToVault(previousConfig);
      },
    });
  };

  const handleResetPositions = () => {
    const prevOffsets = {
      titleOffsetX: config.titleOffsetX,
      titleOffsetY: config.titleOffsetY,
      bodyOffsetX: config.bodyOffsetX,
      bodyOffsetY: config.bodyOffsetY,
      dateOffsetX: config.dateOffsetX,
      dateOffsetY: config.dateOffsetY,
      signatureOffsetX: config.signatureOffsetX,
      signatureOffsetY: config.signatureOffsetY,
    };
    updateConfig({
      titleOffsetX: 0,
      titleOffsetY: 0,
      bodyOffsetX: 0,
      bodyOffsetY: 0,
      dateOffsetX: 0,
      dateOffsetY: 0,
      signatureOffsetX: 0,
      signatureOffsetY: 0,
    });
    showUndo({
      message: 'Posições dos elementos zeradas.',
      onUndo: () => updateConfig(prevOffsets),
    });
  };

  // Pointer drag handlers on the first placed card
  const handleStartDrag = (
    target: DraggableTarget,
    rotated90: boolean,
    e: React.PointerEvent<SVGGElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const targetEl = e.currentTarget;
    try {
      targetEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }

    const startOffsetX =
      target === 'title'
        ? config.titleOffsetX
        : target === 'body'
          ? config.bodyOffsetX
          : target === 'date'
            ? config.dateOffsetX
            : config.signatureOffsetX;
    const startOffsetY =
      target === 'title'
        ? config.titleOffsetY
        : target === 'body'
          ? config.bodyOffsetY
          : target === 'date'
            ? config.dateOffsetY
            : config.signatureOffsetY;

    dragSessionRef.current = {
      target,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX,
      startOffsetY,
      rotated90,
    };
    setDraggingTarget(target);
  };

  const handlePointerMoveDrag = (e: React.PointerEvent<SVGGElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    const svg = svgRef.current;
    if (!svg) return;

    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const mmPerPxX = A4_W_MM / rect.width;
    const mmPerPxY = A4_H_MM / rect.height;
    const sheetDx = (e.clientX - session.startClientX) * mmPerPxX;
    const sheetDy = (e.clientY - session.startClientY) * mmPerPxY;

    // Account for 90° clockwise rotation if placed card is rotated on A4
    const cardDx = session.rotated90 ? sheetDy : sheetDx;
    const cardDy = session.rotated90 ? -sheetDx : sheetDy;

    let nextX = session.startOffsetX + cardDx;
    const nextY = session.startOffsetY + cardDy;

    if (Math.abs(nextX) <= 1.2) {
      nextX = 0;
      setSnapCenterX(true);
    } else {
      setSnapCenterX(false);
    }

    if (session.target === 'title') {
      updateConfig({
        titleOffsetX: clampVal(nextX, -60, 60),
        titleOffsetY: clampVal(nextY, -45, 60),
      });
    } else if (session.target === 'body') {
      updateConfig({
        bodyOffsetX: clampVal(nextX, -50, 50),
        bodyOffsetY: clampVal(nextY, -40, 50),
      });
    } else if (session.target === 'date') {
      updateConfig({
        dateOffsetX: clampVal(nextX, -50, 50),
        dateOffsetY: clampVal(nextY, -45, 45),
      });
    } else {
      updateConfig({
        signatureOffsetX: clampVal(nextX, -50, 50),
        signatureOffsetY: clampVal(nextY, -45, 45),
      });
    }
  };

  const handleEndDrag = (e: React.PointerEvent<SVGGElement>) => {
    const session = dragSessionRef.current;
    if (!session || session.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    dragSessionRef.current = null;
    setDraggingTarget(null);
    setSnapCenterX(false);
  };

  // Render a single card SVG content inside (0..cardW, 0..cardH)
  const renderCardInteriorSvg = (cardIndex: number, rotated90: boolean, interactive: boolean) => {
    const cardW = layout.cardW;
    const cardH = layout.cardH;
    const clipId = `livre-clip-${interactive ? 'pv' : 'pr'}-${cardIndex}`;
    const titleLines = effectiveCardConfig.titleText.replace(/\r\n/g, '\n').split('\n');
    const titleCss = getLivreFontFamilyCss(effectiveCardConfig.titleFontFamily);
    const bodyCss = getLivreFontFamilyCss(effectiveCardConfig.bodyFontFamily);
    const titleAnchorSvg =
      effectiveCardConfig.titleAlign === 'left'
        ? 'start'
        : effectiveCardConfig.titleAlign === 'right'
          ? 'end'
          : 'middle';

    const canDrag = interactive && cardIndex === 0;

    const titleDragProps = canDrag
      ? {
          onPointerDown: (e: React.PointerEvent<SVGGElement>) =>
            handleStartDrag('title', rotated90, e),
          onPointerMove: handlePointerMoveDrag,
          onPointerUp: handleEndDrag,
          onPointerCancel: handleEndDrag,
          style: { cursor: draggingTarget === 'title' ? 'grabbing' : 'grab', touchAction: 'none' },
        }
      : {};

    const bodyDragProps = canDrag
      ? {
          onPointerDown: (e: React.PointerEvent<SVGGElement>) =>
            handleStartDrag('body', rotated90, e),
          onPointerMove: handlePointerMoveDrag,
          onPointerUp: handleEndDrag,
          onPointerCancel: handleEndDrag,
          style: { cursor: draggingTarget === 'body' ? 'grabbing' : 'grab', touchAction: 'none' },
        }
      : {};

    const dateDragProps = canDrag
      ? {
          onPointerDown: (e: React.PointerEvent<SVGGElement>) =>
            handleStartDrag('date', rotated90, e),
          onPointerMove: handlePointerMoveDrag,
          onPointerUp: handleEndDrag,
          onPointerCancel: handleEndDrag,
          style: { cursor: draggingTarget === 'date' ? 'grabbing' : 'grab', touchAction: 'none' },
        }
      : {};

    const sigDragProps = canDrag
      ? {
          onPointerDown: (e: React.PointerEvent<SVGGElement>) =>
            handleStartDrag('signature', rotated90, e),
          onPointerMove: handlePointerMoveDrag,
          onPointerUp: handleEndDrag,
          onPointerCancel: handleEndDrag,
          style: {
            cursor: draggingTarget === 'signature' ? 'grabbing' : 'grab',
            touchAction: 'none',
          },
        }
      : {};

    const titleHitW = Math.min(cardW * 0.86, metrics.titleMaxW + 8);
    const titleHitX =
      effectiveCardConfig.titleAlign === 'left'
        ? metrics.titleBaseX - 2
        : effectiveCardConfig.titleAlign === 'right'
          ? metrics.titleBaseX - titleHitW + 2
          : metrics.titleBaseX - titleHitW / 2;
    const titleHitH = Math.max(
      metrics.titleLineHeightMm * Math.max(1, titleLines.length),
      metrics.titleFontSizeMm * 1.4
    );

    return (
      <g>
        <defs>
          <clipPath id={clipId}>
            <rect x={0} y={0} width={cardW} height={cardH} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          {/* Base white card */}
          <rect x={0} y={0} width={cardW} height={cardH} fill="#FFFFFF" />

          {/* Border */}
          {metrics.hasBorder && (
            <>
              <rect
                x={metrics.outerThickness / 2}
                y={metrics.outerThickness / 2}
                width={cardW - metrics.outerThickness}
                height={cardH - metrics.outerThickness}
                fill="none"
                stroke={effectiveCardConfig.borderStyle === 'luto' ? '#111111' : '#4A94FA'}
                strokeWidth={metrics.outerThickness}
              />
              <rect
                x={metrics.innerInset + metrics.innerThickness / 2}
                y={metrics.innerInset + metrics.innerThickness / 2}
                width={cardW - (metrics.innerInset + metrics.innerThickness / 2) * 2}
                height={cardH - (metrics.innerInset + metrics.innerThickness / 2) * 2}
                fill="none"
                stroke={effectiveCardConfig.borderStyle === 'luto' ? '#52525B' : '#FC2902'}
                strokeWidth={metrics.innerThickness}
              />
            </>
          )}

          {/* Watermark */}
          {effectiveCardConfig.showWatermark && (
            <image
              href={CARTOES_ASSETS.marcaDagua}
              x={metrics.watermarkBox.x}
              y={metrics.watermarkBox.y}
              width={metrics.watermarkBox.w}
              height={metrics.watermarkBox.h}
              opacity={effectiveCardConfig.borderStyle === 'luto' ? 0.22 : 0.42}
              preserveAspectRatio="xMidYMid meet"
              pointerEvents="none"
            />
          )}

          {/* Top patches */}
          {effectiveCardConfig.showPatches && (
            <>
              <image
                href={CARTOES_ASSETS.distintivo1BiMec}
                x={metrics.leftPatch.x}
                y={metrics.leftPatch.y}
                width={metrics.leftPatch.w}
                height={metrics.leftPatch.h}
                preserveAspectRatio="xMidYMid meet"
                pointerEvents="none"
              />
              <image
                href={CARTOES_ASSETS.distintivoFeb}
                x={metrics.rightPatch.x}
                y={metrics.rightPatch.y}
                width={metrics.rightPatch.w}
                height={metrics.rightPatch.h}
                preserveAspectRatio="xMidYMid meet"
                pointerEvents="none"
              />
            </>
          )}

          {/* Snap center-X helper guide while dragging */}
          {canDrag && draggingTarget && snapCenterX && (
            <line
              x1={cardW / 2}
              y1={metrics.innerTop}
              x2={cardW / 2}
              y2={cardH - metrics.innerTop}
              stroke="#2D5A43"
              strokeWidth={0.35}
              strokeDasharray="1.5 1.2"
              pointerEvents="none"
            />
          )}

          {/* Title */}
          {effectiveCardConfig.showTitle && effectiveCardConfig.titleText.trim() && (
            <g {...titleDragProps}>
              {canDrag && (
                <rect
                  x={titleHitX}
                  y={metrics.titleBaseY - metrics.titleFontSizeMm * 0.7}
                  width={titleHitW}
                  height={titleHitH + 1.5}
                  rx={1}
                  fill={draggingTarget === 'title' ? 'rgba(45,90,67,0.08)' : 'transparent'}
                  stroke={draggingTarget === 'title' ? '#2D5A43' : 'transparent'}
                  strokeWidth={0.35}
                  strokeDasharray="1.5 1"
                />
              )}
              {titleLines.map((lineText, idx) => {
                const cleaned = lineText.trim();
                if (!cleaned) return null;
                return (
                  <text
                    key={idx}
                    x={metrics.titleBaseX}
                    y={metrics.titleBaseY + idx * metrics.titleLineHeightMm}
                    fill={effectiveCardConfig.titleColor}
                    fontSize={metrics.titleFontSizeMm}
                    fontFamily={titleCss}
                    fontWeight={effectiveCardConfig.titleBold ? 700 : 400}
                    fontStyle={effectiveCardConfig.titleItalic ? 'italic' : 'normal'}
                    textAnchor={titleAnchorSvg}
                    dominantBaseline="central"
                    style={{ userSelect: 'none' }}
                  >
                    {cleaned}
                  </text>
                );
              })}
            </g>
          )}

          {/* Body text */}
          {stripBodyAlignmentMarkers(effectiveCardConfig.bodyText).trim() && (
            <g {...bodyDragProps}>
              {canDrag && (
                <rect
                  x={metrics.bodyX - 1.5}
                  y={metrics.bodyY - 1.5}
                  width={metrics.bodyMaxW + 3}
                  height={Math.max(8, bodyLayout.totalHeightMm + 3)}
                  rx={1}
                  fill={draggingTarget === 'body' ? 'rgba(45,90,67,0.08)' : 'transparent'}
                  stroke={draggingTarget === 'body' ? '#2D5A43' : 'transparent'}
                  strokeWidth={0.35}
                  strokeDasharray="1.5 1"
                />
              )}
              {bodyLayout.lines.map((line, lineIdx) => {
                const lineY = metrics.bodyY + lineIdx * bodyLayout.lineHeightMm;
                return (
                  <g key={lineIdx}>
                    {line.words.map((w, wi) => (
                      <text
                        key={wi}
                        x={metrics.bodyX + w.xOffsetMm}
                        y={lineY}
                        fill={effectiveCardConfig.bodyColor}
                        fontSize={bodyLayout.fontSizeMm}
                        fontFamily={bodyCss}
                        fontWeight={effectiveCardConfig.bodyBold ? 700 : 400}
                        fontStyle={effectiveCardConfig.bodyItalic ? 'italic' : 'normal'}
                        dominantBaseline="hanging"
                        style={{ userSelect: 'none' }}
                      >
                        {w.text}
                      </text>
                    ))}
                  </g>
                );
              })}
            </g>
          )}

          {/* Date */}
          {effectiveCardConfig.showDate && effectiveCardConfig.dateText.trim() && (
            <g {...dateDragProps}>
              {canDrag && (
                <rect
                  x={metrics.dateX - metrics.dateMaxW / 2}
                  y={metrics.dateY - metrics.dateFontSizeMm * 0.9}
                  width={metrics.dateMaxW}
                  height={metrics.dateFontSizeMm * 1.9}
                  rx={1}
                  fill={draggingTarget === 'date' ? 'rgba(45,90,67,0.08)' : 'transparent'}
                  stroke={draggingTarget === 'date' ? '#2D5A43' : 'transparent'}
                  strokeWidth={0.35}
                  strokeDasharray="1.5 1"
                />
              )}
              <text
                x={metrics.dateX}
                y={metrics.dateY}
                fill={effectiveCardConfig.bodyColor}
                fontSize={metrics.dateFontSizeMm}
                fontFamily='"Open Sans", "Plus Jakarta Sans", Arial, sans-serif'
                fontStyle="italic"
                textAnchor="middle"
                dominantBaseline="central"
                style={{ userSelect: 'none' }}
              >
                {effectiveCardConfig.dateText.trim()}
              </text>
            </g>
          )}

          {/* Signature block */}
          {effectiveCardConfig.showSignatureBlock && (
            <g {...sigDragProps}>
              {canDrag && (
                <rect
                  x={metrics.sigCenterX - metrics.signerMaxW / 2}
                  y={metrics.sigGroupTopY - 1}
                  width={metrics.signerMaxW}
                  height={Math.max(10, metrics.sigGroupBottomY - metrics.sigGroupTopY + 2)}
                  rx={1}
                  fill={draggingTarget === 'signature' ? 'rgba(45,90,67,0.08)' : 'transparent'}
                  stroke={draggingTarget === 'signature' ? '#2D5A43' : 'transparent'}
                  strokeWidth={0.35}
                  strokeDasharray="1.5 1"
                />
              )}
              {effectiveCardConfig.includeCommanderSignature && (
                <image
                  href={CARTOES_ASSETS.assinaturaCmt}
                  x={metrics.sigImgBox.x}
                  y={metrics.sigImgBox.y}
                  width={metrics.sigImgBox.w}
                  height={metrics.sigImgBox.h}
                  preserveAspectRatio="xMidYMid meet"
                />
              )}
              {effectiveCardConfig.signerName.trim() && (
                <text
                  x={metrics.sigCenterX}
                  y={metrics.signerNameY}
                  fill="#000000"
                  fontSize={metrics.signerNameSizeMm}
                  fontFamily='"Times New Roman", Georgia, serif'
                  fontWeight={700}
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={{ userSelect: 'none' }}
                >
                  {effectiveCardConfig.signerName.trim()}
                </text>
              )}
              {effectiveCardConfig.signerTitle.trim() && (
                <text
                  x={metrics.sigCenterX}
                  y={metrics.signerTitleY}
                  fill="#000000"
                  fontSize={metrics.signerTitleSizeMm}
                  fontFamily='"Times New Roman", Georgia, serif'
                  fontWeight={400}
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={{ userSelect: 'none' }}
                >
                  {effectiveCardConfig.signerTitle.trim()}
                </text>
              )}
            </g>
          )}
        </g>

        {/* Subtle border when sem_borda so preview edge is visible */}
        {interactive && !metrics.hasBorder && (
          <rect
            x={0.1}
            y={0.1}
            width={cardW - 0.2}
            height={cardH - 0.2}
            fill="none"
            stroke="rgba(15,23,42,0.18)"
            strokeWidth={0.22}
            strokeDasharray="1.2 1.2"
            pointerEvents="none"
          />
        )}
      </g>
    );
  };

  const renderA4SheetSvg = (interactive: boolean) => {
    const tickLen = 2.6;
    const tickOffset = 0.6;
    const bx0 = layout.blockXMm;
    const by0 = layout.blockYMm;
    const bx1 = layout.blockXMm + layout.blockWMm;
    const by1 = layout.blockYMm + layout.blockHMm;
    const allVerticalXs = [bx0, ...layout.sharedVerticalSeamsMm, bx1];
    const allHorizontalYs = [by0, ...layout.sharedHorizontalSeamsMm, by1];

    return (
      <svg
        ref={interactive ? svgRef : undefined}
        viewBox={`0 0 ${A4_W_MM} ${A4_H_MM}`}
        className="w-full h-auto block select-none bg-white"
        role="img"
        aria-label={
          activeTemplate
            ? `Folha A4 do modelo ${activeTemplate.name}`
            : 'Folha A4 do Cartão Livre'
        }
      >
        <rect x={0} y={0} width={A4_W_MM} height={A4_H_MM} fill="#FFFFFF" />

        {layout.placedCards.map((unit) => (
          <g
            key={unit.index}
            transform={
              unit.rotated90
                ? `translate(${unit.xMm + unit.slotW}, ${unit.yMm}) rotate(90)`
                : `translate(${unit.xMm}, ${unit.yMm})`
            }
          >
            {renderCardInteriorSvg(unit.index, unit.rotated90, interactive)}
          </g>
        ))}

        {/* External crop ticks */}
        <g stroke="rgba(15, 23, 42, 0.55)" strokeWidth={0.18} pointerEvents="none">
          {allVerticalXs.map((vx, i) => (
            <React.Fragment key={`vt-${i}`}>
              <line x1={vx} y1={Math.max(0, by0 - tickOffset - tickLen)} x2={vx} y2={Math.max(0, by0 - tickOffset)} />
              <line x1={vx} y1={Math.min(A4_H_MM, by1 + tickOffset)} x2={vx} y2={Math.min(A4_H_MM, by1 + tickOffset + tickLen)} />
            </React.Fragment>
          ))}
          {allHorizontalYs.map((hy, i) => (
            <React.Fragment key={`ht-${i}`}>
              <line x1={Math.max(0, bx0 - tickOffset - tickLen)} y1={hy} x2={Math.max(0, bx0 - tickOffset)} y2={hy} />
              <line x1={Math.min(A4_W_MM, bx1 + tickOffset)} y1={hy} x2={Math.min(A4_W_MM, bx1 + tickOffset + tickLen)} y2={hy} />
            </React.Fragment>
          ))}
        </g>

        {/* Shared cut seams */}
        <g stroke="rgba(0, 0, 0, 0.32)" strokeWidth={0.16} pointerEvents="none">
          {layout.sharedVerticalSeamsMm.map((vx, i) => (
            <line key={`vs-${i}`} x1={vx} y1={by0} x2={vx} y2={by1} />
          ))}
          {layout.sharedHorizontalSeamsMm.map((hy, i) => (
            <line key={`hs-${i}`} x1={bx0} y1={hy} x2={bx1} y2={hy} />
          ))}
        </g>
      </svg>
    );
  };

  /* ── Shared Control Sections (used in desktop right sidebar + tablet drawers) ── */

  const textosControls = (
    <div className="space-y-4">
      {/* Title Controls */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="siscom-field-label">Título</span>
          <label className="inline-flex items-center gap-2 text-xs text-[#C8D3CD] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.showTitle}
              onChange={(e) => updateConfig({ showTitle: e.target.checked })}
              className="accent-[#2D5A43] w-4 h-4 rounded cursor-pointer"
            />
            <span>Exibir</span>
          </label>
        </div>

        {config.showTitle && (
          <div className="space-y-2.5">
            <textarea
              rows={2}
              aria-label="Texto do título"
              value={config.titleText}
              maxLength={220}
              placeholder="Ex.: NOTA DE FALECIMENTO, CONVITE, AGRADECIMENTO..."
              onChange={(e) => updateConfig({ titleText: e.target.value })}
              className="siscom-input !min-h-[58px] py-2 text-xs leading-snug resize-y"
            />

            <div className="grid grid-cols-3 gap-1 siscom-tab-track">
              {(
                [
                  { id: 'serif', label: 'Serifa' },
                  { id: 'sans', label: 'Sans' },
                  { id: 'cursive', label: 'Cursiva' },
                ] as { id: CartaoLivreTitleFont; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => updateConfig({ titleFontFamily: f.id })}
                  className={`min-h-[30px] rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer ${
                    config.titleFontFamily === f.id
                      ? 'bg-[#2D5A43] text-white'
                      : 'text-[#98A89F] hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between gap-1.5">
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  title="Negrito"
                  onClick={() => updateConfig({ titleBold: !config.titleBold })}
                  className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                    config.titleBold
                      ? 'bg-[#2D5A43] border-[#83B499]/50 text-white'
                      : 'bg-white/[0.04] border-white/[0.1] text-[#98A89F] hover:text-white'
                  }`}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Itálico"
                  onClick={() => updateConfig({ titleItalic: !config.titleItalic })}
                  className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                    config.titleItalic
                      ? 'bg-[#2D5A43] border-[#83B499]/50 text-white'
                      : 'bg-white/[0.04] border-white/[0.1] text-[#98A89F] hover:text-white'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="inline-flex items-center gap-1">
                {(
                  [
                    { id: 'left', icon: AlignLeft, label: 'Alinhar à esquerda' },
                    { id: 'center', icon: AlignCenter, label: 'Centralizar' },
                    { id: 'right', icon: AlignRight, label: 'Alinhar à direita' },
                  ] as { id: CartaoLivreTitleAlign; icon: typeof AlignLeft; label: string }[]
                ).map((a) => {
                  const Icon = a.icon;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      title={a.label}
                      onClick={() => updateConfig({ titleAlign: a.id })}
                      className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                        config.titleAlign === a.id
                          ? 'bg-[#2D5A43] border-[#83B499]/50 text-white'
                          : 'bg-white/[0.04] border-white/[0.1] text-[#98A89F] hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.label}
                    onClick={() => updateConfig({ titleColor: sw.hex })}
                    style={{ backgroundColor: sw.hex }}
                    className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                      config.titleColor.toLowerCase() === sw.hex.toLowerCase()
                        ? 'border-[#E5C17B] scale-110 ring-1 ring-[#E5C17B]'
                        : 'border-white/30 hover:scale-105'
                    }`}
                  />
                ))}
              </div>
              <input
                type="color"
                aria-label="Cor personalizada do título"
                value={config.titleColor}
                onChange={(e) => updateConfig({ titleColor: e.target.value })}
                className="w-7 h-7 rounded bg-transparent border border-white/15 cursor-pointer"
              />
            </div>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#98A89F]">Tamanho do título</span>
                <span className="font-mono text-[#E5C17B]">
                  {Math.round(config.titleSizeScale * 100)}%
                </span>
              </div>
              <SiscomRangeSlider
                aria-label="Tamanho do título"
                scrubLabel="Tamanho do título"
                scrubValueLabel={`${Math.round(config.titleSizeScale * 100)}%`}
                min={0.4}
                max={2.4}
                step={0.05}
                value={config.titleSizeScale}
                defaultResetValue={1}
                onChange={(next) => updateConfig({ titleSizeScale: next })}
              />
            </label>
          </div>
        )}
      </div>

      {/* Body Text Controls */}
      <div className="space-y-2.5 border-t border-white/8 pt-3.5">
        <span className="siscom-field-label">Texto principal</span>
        <AlignedBodyEditor
          value={config.bodyText}
          defaultAlign={config.bodyAlign}
          bold={config.bodyBold}
          italic={config.bodyItalic}
          maxLength={4500}
          placeholder="Escreva livremente o texto do seu cartão..."
          onChange={(nextBodyText, nextDefaultAlign) => {
            if (nextDefaultAlign && nextDefaultAlign !== config.bodyAlign) {
              updateConfig({ bodyText: nextBodyText, bodyAlign: nextDefaultAlign });
            } else {
              updateConfig({ bodyText: nextBodyText });
            }
          }}
          onToggleBold={() => updateConfig({ bodyBold: !config.bodyBold })}
          onToggleItalic={() => updateConfig({ bodyItalic: !config.bodyItalic })}
        />

        <div className="grid grid-cols-2 gap-1 siscom-tab-track">
          {(
            [
              { id: 'sans', label: 'Sans-serif' },
              { id: 'serif', label: 'Serifa' },
            ] as { id: CartaoLivreBodyFont; label: string }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => updateConfig({ bodyFontFamily: f.id })}
              className={`min-h-[30px] rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer ${
                config.bodyFontFamily === f.id
                  ? 'bg-[#2D5A43] text-white'
                  : 'text-[#98A89F] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {COLOR_SWATCHES.map((sw) => (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                onClick={() => updateConfig({ bodyColor: sw.hex })}
                style={{ backgroundColor: sw.hex }}
                className={`w-5 h-5 rounded-full border transition-transform cursor-pointer ${
                  config.bodyColor.toLowerCase() === sw.hex.toLowerCase()
                    ? 'border-[#E5C17B] scale-110 ring-1 ring-[#E5C17B]'
                    : 'border-white/30 hover:scale-105'
                }`}
              />
            ))}
          </div>
          <input
            type="color"
            aria-label="Cor personalizada do texto"
            value={config.bodyColor}
            onChange={(e) => updateConfig({ bodyColor: e.target.value })}
            className="w-7 h-7 rounded bg-transparent border border-white/15 cursor-pointer"
          />
        </div>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#98A89F]">Tamanho do texto</span>
            <span className="font-mono text-[#E5C17B]">
              {Math.round(config.bodySizeScale * 100)}%
            </span>
          </div>
          <SiscomRangeSlider
            aria-label="Tamanho do texto"
            scrubLabel="Tamanho do texto"
            scrubValueLabel={`${Math.round(config.bodySizeScale * 100)}%`}
            min={0.4}
            max={2.0}
            step={0.05}
            value={config.bodySizeScale}
            defaultResetValue={1}
            onChange={(next) => updateConfig({ bodySizeScale: next })}
          />
        </label>
      </div>

      {/* Date Controls */}
      <div className="space-y-2.5 border-t border-white/8 pt-3.5">
        <div className="flex items-center justify-between gap-2">
          <span className="siscom-field-label">Data</span>
          <label className="inline-flex items-center gap-2 text-xs text-[#C8D3CD] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.showDate}
              onChange={(e) => updateConfig({ showDate: e.target.checked })}
              className="accent-[#2D5A43] w-4 h-4 rounded cursor-pointer"
            />
            <span>Exibir</span>
          </label>
        </div>

        {config.showDate && (
          <div className="space-y-2">
            <div className="flex gap-1.5">
              <input
                type="text"
                aria-label="Data do cartão"
                value={config.dateText}
                maxLength={220}
                onChange={(e) => updateConfig({ dateText: e.target.value })}
                placeholder="Quartel na Vila Militar, RJ..."
                className="siscom-input !min-h-[38px] text-xs flex-1"
              />
              <button
                type="button"
                onClick={() => updateConfig({ dateText: formatTodayLivreDate() })}
                className="px-2.5 rounded-lg border border-[#C9A961]/38 bg-[#C9A961]/14 hover:bg-[#C9A961]/24 text-[11px] font-medium text-[#F4E6C4] whitespace-nowrap cursor-pointer"
              >
                Hoje
              </button>
            </div>
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#98A89F]">Tamanho da data</span>
                <span className="font-mono text-[#E5C17B]">
                  {Math.round(config.dateSizeScale * 100)}%
                </span>
              </div>
              <SiscomRangeSlider
                aria-label="Tamanho da data"
                scrubLabel="Tamanho da data"
                scrubValueLabel={`${Math.round(config.dateSizeScale * 100)}%`}
                min={0.5}
                max={1.8}
                step={0.05}
                value={config.dateSizeScale}
                defaultResetValue={1}
                onChange={(next) => updateConfig({ dateSizeScale: next })}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );

  const posicaoControls = (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 text-[11px] text-[#B7C4BD] leading-relaxed">
        Arraste <strong className="text-[#F4E6C4]">Título</strong>,{' '}
        <strong className="text-[#F4E6C4]">Texto</strong>,{' '}
        <strong className="text-[#F4E6C4]">Data</strong> ou{' '}
        <strong className="text-[#F4E6C4]">Assinatura</strong> diretamente no 1º cartão ou ajuste
        com precisão abaixo.
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleResetPositions}
          className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#B9E2CB] cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Centralizar tudo
        </button>
      </div>

      {/* Title Position */}
      <div className="space-y-2 border-t border-white/8 pt-3">
        <div className="flex items-center justify-between">
          <span className="siscom-field-label !text-[11px]">Posição do Título</span>
          <button
            type="button"
            onClick={() => updateConfig({ titleOffsetX: 0, titleOffsetY: 0 })}
            className="text-[10px] text-[#98A89F] hover:text-white cursor-pointer"
          >
            Zerar
          </button>
        </div>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Horizontal (X)</span>
            <span className="font-mono text-[#E5C17B]">{config.titleOffsetX} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição horizontal do título"
            scrubLabel="Título (X)"
            scrubValueLabel={`${config.titleOffsetX} mm`}
            min={-60}
            max={60}
            step={0.5}
            value={config.titleOffsetX}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ titleOffsetX: next })}
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Vertical (Y)</span>
            <span className="font-mono text-[#E5C17B]">{config.titleOffsetY} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição vertical do título"
            scrubLabel="Título (Y)"
            scrubValueLabel={`${config.titleOffsetY} mm`}
            min={-45}
            max={60}
            step={0.5}
            value={config.titleOffsetY}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ titleOffsetY: next })}
          />
        </label>
      </div>

      {/* Body Position */}
      <div className="space-y-2 border-t border-white/8 pt-3">
        <div className="flex items-center justify-between">
          <span className="siscom-field-label !text-[11px]">Posição do Texto</span>
          <button
            type="button"
            onClick={() => updateConfig({ bodyOffsetX: 0, bodyOffsetY: 0 })}
            className="text-[10px] text-[#98A89F] hover:text-white cursor-pointer"
          >
            Zerar
          </button>
        </div>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Horizontal (X)</span>
            <span className="font-mono text-[#E5C17B]">{config.bodyOffsetX} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição horizontal do texto"
            scrubLabel="Texto (X)"
            scrubValueLabel={`${config.bodyOffsetX} mm`}
            min={-50}
            max={50}
            step={0.5}
            value={config.bodyOffsetX}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ bodyOffsetX: next })}
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Vertical (Y)</span>
            <span className="font-mono text-[#E5C17B]">{config.bodyOffsetY} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição vertical do texto"
            scrubLabel="Texto (Y)"
            scrubValueLabel={`${config.bodyOffsetY} mm`}
            min={-40}
            max={50}
            step={0.5}
            value={config.bodyOffsetY}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ bodyOffsetY: next })}
          />
        </label>
      </div>

      {/* Date Position */}
      <div className="space-y-2 border-t border-white/8 pt-3">
        <div className="flex items-center justify-between">
          <span className="siscom-field-label !text-[11px]">Posição da Data</span>
          <button
            type="button"
            onClick={() => updateConfig({ dateOffsetX: 0, dateOffsetY: 0 })}
            className="text-[10px] text-[#98A89F] hover:text-white cursor-pointer"
          >
            Zerar
          </button>
        </div>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Horizontal (X)</span>
            <span className="font-mono text-[#E5C17B]">{config.dateOffsetX} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição horizontal da data"
            scrubLabel="Data (X)"
            scrubValueLabel={`${config.dateOffsetX} mm`}
            min={-50}
            max={50}
            step={0.5}
            value={config.dateOffsetX}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ dateOffsetX: next })}
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Vertical (Y)</span>
            <span className="font-mono text-[#E5C17B]">{config.dateOffsetY} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição vertical da data"
            scrubLabel="Data (Y)"
            scrubValueLabel={`${config.dateOffsetY} mm`}
            min={-45}
            max={45}
            step={0.5}
            value={config.dateOffsetY}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ dateOffsetY: next })}
          />
        </label>
      </div>

      {/* Signature Position */}
      <div className="space-y-2 border-t border-white/8 pt-3">
        <div className="flex items-center justify-between">
          <span className="siscom-field-label !text-[11px]">Posição da Assinatura</span>
          <button
            type="button"
            onClick={() => updateConfig({ signatureOffsetX: 0, signatureOffsetY: 0 })}
            className="text-[10px] text-[#98A89F] hover:text-white cursor-pointer"
          >
            Zerar
          </button>
        </div>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Horizontal (X)</span>
            <span className="font-mono text-[#E5C17B]">{config.signatureOffsetX} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição horizontal da assinatura"
            scrubLabel="Assinatura (X)"
            scrubValueLabel={`${config.signatureOffsetX} mm`}
            min={-50}
            max={50}
            step={0.5}
            value={config.signatureOffsetX}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ signatureOffsetX: next })}
          />
        </label>
        <label className="block space-y-1">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#98A89F]">Vertical (Y)</span>
            <span className="font-mono text-[#E5C17B]">{config.signatureOffsetY} mm</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição vertical da assinatura"
            scrubLabel="Assinatura (Y)"
            scrubValueLabel={`${config.signatureOffsetY} mm`}
            min={-45}
            max={45}
            step={0.5}
            value={config.signatureOffsetY}
            defaultResetValue={0}
            onChange={(next) => updateConfig({ signatureOffsetY: next })}
          />
        </label>
      </div>
    </div>
  );

  const assinaturaControls = (
    <div className="space-y-4">
      <label className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 cursor-pointer select-none">
        <span className="text-xs font-medium text-[#E4EAE6]">Exibir bloco de assinatura</span>
        <input
          type="checkbox"
          checked={config.showSignatureBlock}
          onChange={(e) => updateConfig({ showSignatureBlock: e.target.checked })}
          className="accent-[#2D5A43] w-4 h-4 cursor-pointer"
        />
      </label>

      {config.showSignatureBlock && (
        <>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-[#C9A961]/25 bg-[#C9A961]/[0.06] px-3 py-2.5 cursor-pointer select-none">
            <div className="space-y-0.5">
              <span className="text-xs font-medium text-[#F4E6C4] block">
                Assinatura digital do Comandante
              </span>
              <span className="text-[10px] text-[#B7C4BD] block">
                Desmarque para assinar à mão após imprimir
              </span>
            </div>
            <input
              type="checkbox"
              checked={config.includeCommanderSignature}
              onChange={(e) => updateConfig({ includeCommanderSignature: e.target.checked })}
              className="accent-[#2D5A43] w-4 h-4 shrink-0 cursor-pointer"
            />
          </label>

          {config.includeCommanderSignature && (
            <div className="siscom-liquid-subcard rounded-lg px-3 py-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#B8B3A6]">Tamanho da assinatura</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-[#E5C17B]">
                    {Math.round(config.signatureScale * 100)}%
                  </span>
                  {Math.abs(config.signatureScale - 1) > 0.01 && (
                    <button
                      type="button"
                      onClick={() => updateConfig({ signatureScale: 1 })}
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
                scrubValueLabel={`${Math.round(config.signatureScale * 100)}%`}
                min={0.5}
                max={2.0}
                step={0.05}
                value={config.signatureScale}
                defaultResetValue={1}
                onChange={(next) => updateConfig({ signatureScale: next })}
              />
              <div className="flex items-center justify-between text-[10px] font-mono text-[#7C8D84]">
                <span>50%</span>
                <span>100%</span>
                <span>200%</span>
              </div>
            </div>
          )}

          <div className="space-y-2 border-t border-white/8 pt-3">
            <div className="flex items-center justify-between">
              <span className="siscom-field-label !text-[11px]">Quem assina</span>
              <button
                type="button"
                onClick={() =>
                  updateConfig({
                    signerName: DEFAULT_LIVRE_SIGNER_NAME,
                    signerTitle: DEFAULT_LIVRE_SIGNER_TITLE,
                  })
                }
                className="text-[11px] text-[#83B499] hover:text-[#B9E2CB] cursor-pointer"
              >
                Padrão Cmt
              </button>
            </div>

            <input
              type="text"
              aria-label="Nome de quem assina"
              value={config.signerName}
              maxLength={180}
              placeholder="Nome completo e posto/graduação"
              onChange={(e) => updateConfig({ signerName: e.target.value })}
              className="siscom-input !min-h-[38px] text-xs"
            />

            <label className="block space-y-1">
              <span className="siscom-field-label !text-[11px]">Cargo / Função</span>
              <input
                type="text"
                aria-label="Cargo ou função de quem assina"
                value={config.signerTitle}
                maxLength={220}
                placeholder="Ex.: Comandante do 1º BI Mec (Es)"
                onChange={(e) => updateConfig({ signerTitle: e.target.value })}
                className="siscom-input !min-h-[38px] text-xs"
              />
            </label>

            <label className="block space-y-1 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[#98A89F]">Tamanho do nome e cargo</span>
                <span className="font-mono text-[#E5C17B]">
                  {Math.round(config.signerSizeScale * 100)}%
                </span>
              </div>
              <SiscomRangeSlider
                aria-label="Tamanho do nome e cargo"
                scrubLabel="Nome e cargo"
                scrubValueLabel={`${Math.round(config.signerSizeScale * 100)}%`}
                min={0.5}
                max={1.8}
                step={0.05}
                value={config.signerSizeScale}
                defaultResetValue={1}
                onChange={(next) => updateConfig({ signerSizeScale: next })}
              />
            </label>
          </div>
        </>
      )}
    </div>
  );

  const medidasControls = (
    <div className="space-y-3">
      <div className="grid grid-cols-4 gap-1">
        {SIZE_PRESETS.map((p) => {
          const active = config.cardWidthMm === p.w && config.cardHeightMm === p.h;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setCapNotice(null);
                updateConfig({
                  cardWidthMm: p.w,
                  cardHeightMm: p.h,
                  countPerPage: p.count,
                });
              }}
              className={`min-h-[30px] rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#2D5A43] border-[#83B499]/50 text-white'
                  : 'bg-white/[0.04] border-white/[0.1] text-[#A2B1A8] hover:text-white'
              }`}
            >
              {p.label}
            </button>
          );
        })}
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

      <ProportionalDimensionSlider
        width={config.cardWidthMm}
        height={config.cardHeightMm}
        minWidth={45}
        maxWidth={290}
        minHeight={35}
        maxHeight={290}
        referenceWidth={140}
        precision={1}
        ariaLabel="Redimensionar proporcionalmente o cartão"
        onChange={handleProportionalSizeChange}
      />

      <div className="siscom-liquid-subcard flex items-center justify-between rounded-lg px-3 py-2 text-xs">
        <span className="text-[#98A89F]">Cartões por folha A4</span>
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleCountChange(config.countPerPage - 1)}
            disabled={config.countPerPage <= 1}
            className="w-7 h-7 rounded-md border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-white font-semibold disabled:opacity-35 cursor-pointer"
          >
            −
          </button>
          <span className="font-mono font-semibold text-[#F4E6C4] min-w-[36px] text-center">
            {layout.effectiveCount}/{layout.maxPerPage}
          </span>
          <button
            type="button"
            onClick={() => handleCountChange(config.countPerPage + 1)}
            disabled={config.countPerPage >= layout.maxPerPage}
            className="w-7 h-7 rounded-md border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-white font-semibold disabled:opacity-35 cursor-pointer"
          >
            +
          </button>
        </div>
      </div>

      <AnimatePresence>
        {layout.oversizedWarning && (
          <SiscomAlert tone="warning">{layout.oversizedWarning}</SiscomAlert>
        )}
        {capNotice && <SiscomAlert tone="info">{capNotice}</SiscomAlert>}
      </AnimatePresence>
    </div>
  );

  const visualControls = (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className="siscom-field-label !text-[11px]">Moldura</span>
        <div className="grid grid-cols-3 gap-1 siscom-tab-track">
          {(
            [
              { id: 'oficial', label: 'Oficial' },
              { id: 'luto', label: 'Luto' },
              { id: 'sem_borda', label: 'Sem borda' },
            ] as { id: CartaoLivreBorderStyle; label: string }[]
          ).map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => updateConfig({ borderStyle: b.id })}
              className={`min-h-[32px] rounded-[6px] text-[11px] font-medium transition-colors cursor-pointer ${
                config.borderStyle === b.id
                  ? 'bg-[#2D5A43] text-white'
                  : 'text-[#98A89F] hover:text-white'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center justify-between gap-2 text-xs text-[#C8D3CD] cursor-pointer select-none">
        <span>Distintivos (1º BI Mec / FEB)</span>
        <input
          type="checkbox"
          checked={config.showPatches}
          onChange={(e) => updateConfig({ showPatches: e.target.checked })}
          className="accent-[#2D5A43] w-4 h-4 cursor-pointer"
        />
      </label>

      <label className="flex items-center justify-between gap-2 text-xs text-[#C8D3CD] cursor-pointer select-none">
        <span>Marca d&apos;água de fundo</span>
        <input
          type="checkbox"
          checked={config.showWatermark}
          onChange={(e) => updateConfig({ showWatermark: e.target.checked })}
          className="accent-[#2D5A43] w-4 h-4 cursor-pointer"
        />
      </label>
    </div>
  );

  const modeloActionsPanel = (
    <div className="space-y-2.5">
      {activeTemplate ? (
        <div className="rounded-xl border border-[#C9A961]/35 bg-[#C9A961]/[0.08] p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <span className="text-[10px] uppercase tracking-wider text-[#E5C17B] font-semibold flex items-center gap-1">
                <Bookmark className="w-3 h-3 shrink-0" />
                Modelo salvo
              </span>
              <p className="text-sm font-semibold text-white truncate mt-0.5">
                {activeTemplate.name}
              </p>
            </div>
            {isDirtyTemplate && (
              <span className="px-1.5 py-0.5 rounded bg-[#C9A961]/25 text-[10px] font-medium text-[#F4E6C4] shrink-0">
                Editado
              </span>
            )}
          </div>

          {isDirtyTemplate && (
            <p className="text-[11px] leading-snug text-[#F4E3B8]">
              Texto alterado: atualize este modelo ou crie um novo modelo a partir das suas edições.
            </p>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleQuickUpdateActiveTemplate}
              disabled={isSavingTemplate || !isDirtyTemplate}
              className="min-h-[34px] px-2.5 rounded-lg bg-[#2D5A43] hover:bg-[#386E52] disabled:opacity-45 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {isSavingTemplate ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Atualizar</span>
            </button>

            <button
              type="button"
              onClick={openCreateTemplateModal}
              className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isDirtyTemplate
                  ? 'border-[#E5C17B]/60 bg-[#C9A961]/25 hover:bg-[#C9A961]/35 text-[#FFF2D1]'
                  : 'border-white/14 bg-white/[0.06] hover:bg-white/[0.12] text-[#E4EAE6]'
              }`}
            >
              <CopyPlus className="w-3.5 h-3.5" />
              <span>Criar novo</span>
            </button>

            <button
              type="button"
              onClick={openRenameTemplateModal}
              className="min-h-[32px] px-2.5 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] text-[#C8D3CD] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>Renomear</span>
            </button>

            <button
              type="button"
              onClick={() => setDeleteModalOpen(true)}
              className="min-h-[32px] px-2.5 rounded-lg border border-red-400/30 bg-red-950/45 hover:bg-red-900/60 text-red-200 text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              <span>Excluir</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            onClick={openCreateTemplateModal}
            className="w-full min-h-[40px] px-3 rounded-xl border border-[#C9A961]/48 bg-gradient-to-b from-[#C9A961]/26 to-[#241C10]/85 hover:from-[#D8B870]/34 text-[#F6E4B7] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>Salvar como modelo</span>
          </button>
          <p className="text-[11px] text-[#98A89F] leading-snug">
            Salve este cartão para que ele apareça permanentemente junto aos modelos do SISCOM.
          </p>
        </div>
      )}
    </div>
  );

  const toggleTabletDrawer = (key: Exclude<TabletDrawerKey, null>) => {
    setTabletDrawer((prev) => (prev === key ? null : key));
  };

  const activeTabletDrawer: TabletWorkspaceDrawer | null = (() => {
    if (!tabletDrawer) return null;
    if (tabletDrawer === 'medidas') {
      return {
        title: 'Medidas e Folha A4',
        onClose: () => setTabletDrawer(null),
        content: medidasControls,
      };
    }
    if (tabletDrawer === 'visual') {
      return {
        title: 'Visual e Moldura',
        onClose: () => setTabletDrawer(null),
        content: visualControls,
      };
    }
    if (tabletDrawer === 'textos') {
      return {
        title: 'Título, Texto e Data',
        onClose: () => setTabletDrawer(null),
        content: textosControls,
      };
    }
    if (tabletDrawer === 'posicao') {
      return {
        title: 'Posição dos Elementos',
        onClose: () => setTabletDrawer(null),
        content: posicaoControls,
      };
    }
    if (tabletDrawer === 'assinatura') {
      return {
        title: 'Assinatura',
        onClose: () => setTabletDrawer(null),
        content: assinaturaControls,
      };
    }
    return {
      title: 'Salvar / Gerenciar Modelo',
      onClose: () => setTabletDrawer(null),
      content: modeloActionsPanel,
    };
  })();

  return (
    <>
      <WorkspaceSplitLayout
        sidebarWidthClass="lg:w-[295px] xl:w-[315px]"
        rightSidebarWidthClass="lg:w-[286px] xl:w-[310px]"
        tabletDrawer={activeTabletDrawer}
        tabletTopBar={
          <TabletRibbonRow className="justify-between">
            <TabletRibbonGroup>
              <CartaoModelSwitcherTablet />
              <TabletRibbonDivider />
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'modelo'}
                variant="gold"
                onClick={() => toggleTabletDrawer('modelo')}
                icon={<BookmarkPlus className="w-3.5 h-3.5" />}
              >
                {activeTemplate ? activeTemplate.name : 'Salvar modelo'}
              </TabletRibbonButton>
            </TabletRibbonGroup>

            <TabletRibbonGroup>
              <TabletRibbonButton
                variant="primary"
                onClick={handleDownloadPdf}
                disabled={isExportingPdf || isSharingPdf}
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
                variant="gold"
                onClick={handleSharePdf}
                disabled={isExportingPdf || isSharingPdf}
                icon={
                  isSharingPdf ? (
                    <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )
                }
              >
                {isSharingPdf ? 'Abrindo...' : 'Compartilhar'}
              </TabletRibbonButton>
              <TabletRibbonButton
                onClick={handleDownloadSinglePng}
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
                open={tabletDrawer === 'textos'}
                onClick={() => toggleTabletDrawer('textos')}
                icon={<Type className="w-3.5 h-3.5 text-[#E5C17B]" />}
              >
                Textos
              </TabletRibbonButton>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'posicao'}
                onClick={() => toggleTabletDrawer('posicao')}
                icon={<Move className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Posição
              </TabletRibbonButton>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'assinatura'}
                onClick={() => toggleTabletDrawer('assinatura')}
                icon={<PenTool className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Assinatura
              </TabletRibbonButton>
            </TabletRibbonGroup>

            <TabletRibbonGroup>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'medidas'}
                onClick={() => toggleTabletDrawer('medidas')}
                icon={<Ruler className="w-3.5 h-3.5 text-[#83B499]" />}
                badge={`${config.cardWidthMm}×${config.cardHeightMm}`}
              >
                Medidas
              </TabletRibbonButton>
              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'visual'}
                onClick={() => toggleTabletDrawer('visual')}
                icon={<Layers className="w-3.5 h-3.5 text-[#E5C17B]" />}
              >
                Visual
              </TabletRibbonButton>
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        sidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
            <CartaoModelSwitcherSidebar />

            {/* Save / Manage Template */}
            <section className="space-y-2.5 border-t border-white/8 pt-4">
              <div className="flex items-center justify-between">
                <span className="siscom-field-label">Modelo Personalizado</span>
                <SiscomHoldConfirmButton
                  onConfirm={handleResetToBlank}
                  fillTone="danger"
                  holdDurationMs={850}
                  icon={<FilePlus2 className="w-3 h-3" />}
                  label="Segure: Novo"
                  holdingLabel="Limpando..."
                  title="Segure para começar um cartão livre novo em branco"
                  className="siscom-btn siscom-btn-secondary !min-h-[28px] !px-2 text-[11px]"
                />
              </div>
              {modeloActionsPanel}
            </section>

            {/* Size & Imposition */}
            <section className="space-y-3 border-t border-white/8 pt-4">
              <span className="siscom-field-label">Tamanho e Folha A4</span>
              {medidasControls}
            </section>

            {/* Visual Style */}
            <section className="space-y-3 border-t border-white/8 pt-4">
              <span className="siscom-field-label">Visual do Cartão</span>
              {visualControls}
            </section>

            {/* Export Actions */}
            <section className="space-y-2.5 border-t border-white/8 pt-4">
              <span className="siscom-field-label">Exportar</span>

              <div className="grid grid-cols-2 gap-2">
                <SiscomProgressButton
                  type="button"
                  actionKind="pdf"
                  loading={isExportingPdf}
                  disabled={isSharingPdf}
                  onClick={handleDownloadPdf}
                  icon={<Download className="w-3.5 h-3.5" />}
                  label="Baixar PDF"
                  loadingLabel="Gerando..."
                  doneLabel="PDF pronto"
                  className="siscom-btn siscom-btn-primary min-h-[42px] text-xs cursor-pointer"
                />
                <SiscomProgressButton
                  type="button"
                  actionKind="export"
                  loading={isSharingPdf}
                  disabled={isExportingPdf}
                  onClick={handleSharePdf}
                  icon={<Share2 className="w-3.5 h-3.5" />}
                  label="Compartilhar"
                  loadingLabel="Abrindo..."
                  doneLabel="Pronto"
                  className="siscom-btn siscom-btn-gold min-h-[42px] text-xs cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <SiscomProgressButton
                  type="button"
                  actionKind="export"
                  loading={isExportingA4Png}
                  onClick={handleDownloadA4Png}
                  icon={<ImageIcon className="w-3.5 h-3.5" />}
                  label="PNG Folha"
                  loadingLabel="Gerando..."
                  doneLabel="Pronto"
                  className="siscom-btn-secondary min-h-[38px] text-xs cursor-pointer"
                />
                <SiscomProgressButton
                  type="button"
                  actionKind="export"
                  loading={isExportingSinglePng}
                  onClick={handleDownloadSinglePng}
                  icon={<ImageIcon className="w-3.5 h-3.5" />}
                  label="PNG Cartão"
                  loadingLabel="Gerando..."
                  doneLabel="Pronto"
                  className="siscom-btn-secondary min-h-[38px] text-xs cursor-pointer"
                />
              </div>

              <SiscomProgressButton
                type="button"
                actionKind="print"
                onClick={() => window.print()}
                icon={<Printer className="w-3.5 h-3.5" />}
                label="Imprimir Folha A4"
                doneLabel="Imprimindo"
                className="siscom-btn-secondary w-full min-h-[38px] text-xs cursor-pointer"
              />
            </section>

            <AnimatePresence>
              {statusNotice && (
                <SiscomAlert
                  tone={statusNotice.tone}
                  onDismiss={() => setStatusNotice(null)}
                >
                  {statusNotice.text}
                </SiscomAlert>
              )}
            </AnimatePresence>
          </div>
        }
        rightSidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-4">
            <SiscomSegmentedTabs<RightTab>
              layoutId="cartao-livre-right-tabs"
              size="sm"
              ariaLabel="Controles do Cartão Livre"
              value={rightTab}
              onChange={setRightTab}
              options={[
                { value: 'textos', label: 'Textos' },
                { value: 'posicao', label: 'Posição' },
                { value: 'assinatura', label: 'Assinatura' },
              ]}
            />

            {rightTab === 'textos'
              ? textosControls
              : rightTab === 'posicao'
                ? posicaoControls
                : assinaturaControls}
          </div>
        }
      >
        {/* Center A4 Interactive Preview */}
        <div className="w-full flex flex-col items-center">
          <div className="no-print mb-2.5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#98A89F]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[#DCE5DF]">
              <Calendar className="w-3 h-3 text-[#C9A961]" />
              {activeTemplate ? `Modelo: ${activeTemplate.name}` : 'Cartão Livre'}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] font-mono">
              {layout.cardW} × {layout.cardH} mm · {layout.effectiveCount}{' '}
              {layout.effectiveCount === 1 ? 'por folha' : 'por folha'}
            </span>
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[#83B499]">
              <Move className="w-3 h-3" />
              Arraste os textos no 1º cartão
            </span>
          </div>

          <PinchZoomSheetFrame maxWidthClass="max-w-[620px]" sheetAspectRatio={A4_W_MM / A4_H_MM}>
            <SiscomPreviewSheetTransition
              transitionKey={activeTemplate?.id ?? 'free'}
              className="w-full"
            >
              <div className="rounded-lg overflow-hidden shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] ring-1 ring-white/15 bg-white">
                {renderA4SheetSvg(true)}
              </div>
            </SiscomPreviewSheetTransition>
          </PinchZoomSheetFrame>
        </div>
      </WorkspaceSplitLayout>

      {/* Dedicated Print-Only A4 Page */}
      <div className="hidden print:block cartoes-print-page">{renderA4SheetSvg(false)}</div>

      {/* Save / Rename Template Modal */}
      <SiscomModal
        open={saveModalMode !== null}
        onClose={() => !isSavingTemplate && setSaveModalMode(null)}
        title={
          saveModalMode === 'rename'
            ? 'Renomear modelo de cartão'
            : 'Salvar cartão como modelo'
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveTemplateSubmit} className="space-y-4">
          <p className="text-xs text-[#B7C4BD] leading-relaxed">
            {saveModalMode === 'rename'
              ? 'Altere o nome de exibição deste modelo na aba de Cartões.'
              : 'Ao salvar, este cartão ficará disponível automaticamente como um modelo selecionável junto a Boas-Vindas, Aniversário, Pêsames e Promoção.'}
          </p>

          <label className="block space-y-1.5">
            <span className="siscom-field-label">Nome do modelo</span>
            <input
              type="text"
              autoFocus
              required
              maxLength={60}
              value={templateNameInput}
              onChange={(e) => setTemplateNameInput(e.target.value)}
              placeholder="Ex.: Falecimento, Convite Oficial, Agradecimento..."
              className="siscom-input"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isSavingTemplate}
              onClick={() => setSaveModalMode(null)}
              className="siscom-btn-secondary min-h-[38px] px-4 text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSavingTemplate || !templateNameInput.trim()}
              className="siscom-btn-primary min-h-[38px] px-4 text-xs cursor-pointer"
            >
              {isSavingTemplate ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{saveModalMode === 'rename' ? 'Salvar nome' : 'Salvar modelo'}</span>
            </button>
          </div>
        </form>
      </SiscomModal>

      {/* Delete Template Confirmation Modal */}
      <SiscomModal
        open={deleteModalOpen}
        onClose={() => !isDeletingTemplate && setDeleteModalOpen(false)}
        title="Excluir modelo salvo"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-[#C8D3CD] leading-relaxed">
            Tem certeza que deseja excluir o modelo{' '}
            <strong className="text-[#F4E6C4]">{activeTemplate?.name}</strong>? Esta ação não pode
            ser desfeita.
          </p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={isDeletingTemplate}
              onClick={() => setDeleteModalOpen(false)}
              className="siscom-btn-secondary min-h-[38px] px-4 text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <SiscomHoldConfirmButton
              disabled={isDeletingTemplate}
              onConfirm={handleConfirmDeleteTemplate}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              label={isDeletingTemplate ? 'Excluindo...' : 'Segure para excluir'}
              holdingLabel="Solte para cancelar"
              className="siscom-btn siscom-btn-danger min-h-[38px] px-4 text-xs"
            />
          </div>
        </div>
      </SiscomModal>
    </>
  );
};
