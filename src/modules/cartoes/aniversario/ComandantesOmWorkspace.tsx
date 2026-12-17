import React, { useEffect, useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CalendarCheck2,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Italic,
  List,
  Move,
  Palette,
  PencilLine,
  Plus,
  RotateCcw,
  Save,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import { useAuth } from '../../../core/auth/AuthContext';
import { logActivity } from '../../../core/audit/activityLogger';
import { PinchZoomSheetFrame } from '../../../shared/PinchZoomSheetFrame';
import {
  WorkspaceSplitLayout,
  type TabletWorkspaceDrawer,
} from '../../../shared/WorkspaceSplitLayout';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonIconButton,
  TabletRibbonRow,
  TabletRibbonSegment,
} from '../../../shared/TabletRibbonPrimitives';
import {
  BlurSwapIcon,
  ElasticScrollContainer,
  SiscomActionMenu,
  SiscomAlert,
  SiscomCopyButton,
  SiscomHoldConfirmButton,
  SiscomLoadReveal,
  SiscomPreviewSheetTransition,
  SiscomProgressButton,
  SiscomPulseButton,
  SiscomRangeSlider,
  SiscomSegmentedTabs,
  SiscomSpinner,
  useSavePulse,
} from '../../../shared/ui';
import {
  useSiscomSaveShortcut,
  useUndoToast,
  useUnsavedLeaveGuard,
} from '../../../shared/UndoToastContext';
import { FileDropOverlay, useWindowFileDrop } from '../../../shared/useWindowFileDrop';
import {
  CartaoModelSwitcherSidebar,
  CartaoModelSwitcherTablet,
} from '../shared/CartaoModelSwitcher';
import { CommanderSignatureControls } from '../shared/CommanderSignatureControls';
import { SaveAsTemplateButton } from '../shared/SaveAsTemplateButton';
import { commanderToLivreConfig } from '../shared/cardTemplateConverters';
import type { AniversarioAudience } from './aniversarioCard';
import { MONTHS_PT } from './aniversariantesParser';
import { CommanderCardPreview } from './CommanderCardPreview';
import { CommanderFormModal } from './CommanderFormModal';
import { CommanderImportReviewModal } from './CommanderImportReviewModal';
import { generateCommanderCardPngBlob } from './commanderCardRenderer';
import {
  batchUpsertCommanders,
  createOmCommander,
  deleteOmCommander,
  resetCommanderCardCustomization,
  saveCommanderCardCustomization,
  subscribeOmCommanders,
  updateOmCommander,
} from './commanderStore';
import {
  COMMANDER_CARD_BLOCK_LABELS,
  COMMANDER_CARD_BLOCK_ORDER,
  COMMANDER_FONT_OPTIONS,
  DEFAULT_COMMANDER_CARD_STYLES,
  type CommanderCardBlockKey,
  type CommanderCardConfig,
  type CommanderFontFamily,
  type CommanderImportDraftRow,
  type CommanderTextAlign,
  type CommanderTextBlockStyle,
  type OmCommander,
  type OmCommanderInput,
  buildCommanderCardCustomizationDiff,
  buildDefaultCommanderCardConfig,
  formatCommanderBirthdayShort,
  formatCommanderTitleShort,
  getDaysUntilCommanderBirthday,
  getNextBirthdayYear,
  normalizeCompareKey,
  parseCommanderCardCustomization,
  resolveCommanderCardConfig,
  sanitizeCommanderFilename,
} from './commanderTypes';

interface ComandantesOmWorkspaceProps {
  onSwitchToBoasVindas: () => void;
  onSwitchToPesames: () => void;
  onSwitchToPromocao: () => void;
  onChangeAudience: (next: AniversarioAudience) => void;
  externalDownloadSignal?: number;
}

const SAMPLE_COMMANDER: OmCommanderInput = {
  fullName: 'CARLOS EDUARDO MENDES DA SILVA',
  rank: 'TC',
  branch: 'Inf',
  birthDay: new Date().getDate(),
  birthMonth: new Date().getMonth() + 1,
  birthYear: 1978,
  omName: '25º BI Pqdt',
};

const QUICK_TEXT_COLORS = [
  { hex: '#111111', label: 'Grafite padrão' },
  { hex: '#000000', label: 'Preto' },
  { hex: '#1C3E6E', label: 'Azul institucional' },
  { hex: '#2D5A43', label: 'Verde Oliva' },
  { hex: '#8B1E1E', label: 'Bordô' },
  { hex: '#4B5563', label: 'Cinza escuro' },
];

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const ComandantesOmWorkspace: React.FC<ComandantesOmWorkspaceProps> = ({
  onChangeAudience,
  externalDownloadSignal = 0,
}) => {
  const { account } = useAuth();

  const [commanders, setCommanders] = useState<OmCommander[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<string>('all'); // 'all' | 'upcoming' | '1'..'12'

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingCommander, setEditingCommander] = useState<OmCommander | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [droppedImportFile, setDroppedImportFile] = useState<File | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Card editor state (isolated per selected commander)
  const [editorTab, setEditorTab] = useState<'textos' | 'estilo'>('textos');
  const [selectedStyleBlock, setSelectedStyleBlock] =
    useState<CommanderCardBlockKey>('recipientLine');
  const [draftConfig, setDraftConfig] = useState<CommanderCardConfig>(() =>
    buildDefaultCommanderCardConfig(SAMPLE_COMMANDER)
  );

  // Feedback & busy states
  const [isSavingCard, setIsSavingCard] = useState(false);
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Tablet drawers
  const [tabletDrawer, setTabletDrawer] = useState<
    'lista' | 'textos' | 'estilo' | null
  >(null);
  const toggleTabletDrawer = (key: 'lista' | 'textos' | 'estilo') => {
    setTabletDrawer((prev) => (prev === key ? null : key));
  };

  // Subscribe to Firestore om_commanders
  useEffect(() => {
    setLoadingList(true);
    const unsub = subscribeOmCommanders(
      (list) => {
        setCommanders(list);
        setLoadingList(false);
      },
      (err) => {
        setErrorMsg(err.message || 'Falha ao carregar comandantes de OM.');
        setLoadingList(false);
      }
    );
    return () => unsub();
  }, []);

  // Auto-select first commander when list loads or current selection was removed
  useEffect(() => {
    if (commanders.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !commanders.some((c) => c.id === selectedId)) {
      setSelectedId(commanders[0].id);
    }
  }, [commanders, selectedId]);

  const selectedCommander = useMemo(
    () => commanders.find((c) => c.id === selectedId) ?? null,
    [commanders, selectedId]
  );

  // Rebuild card draft whenever the selected commander or its persisted fields change
  useEffect(() => {
    if (!selectedCommander) {
      setDraftConfig(buildDefaultCommanderCardConfig(SAMPLE_COMMANDER));
      return;
    }
    const targetYear = getNextBirthdayYear(
      selectedCommander.birthDay,
      selectedCommander.birthMonth
    );
    const custom = parseCommanderCardCustomization(selectedCommander.customCardConfigJson);
    setDraftConfig(resolveCommanderCardConfig(selectedCommander, custom, targetYear));
  }, [
    selectedCommander?.id,
    selectedCommander?.fullName,
    selectedCommander?.rank,
    selectedCommander?.branch,
    selectedCommander?.birthDay,
    selectedCommander?.birthMonth,
    selectedCommander?.omName,
    selectedCommander?.customCardConfigJson,
  ]);

  // Filtered and ordered commanders list
  const filteredCommanders = useMemo(() => {
    const q = normalizeCompareKey(searchQuery);
    const now = new Date();

    let list = commanders.filter((c) => {
      if (filterMode !== 'all' && filterMode !== 'upcoming') {
        const targetMonth = parseInt(filterMode, 10);
        if (c.birthMonth !== targetMonth) return false;
      }
      if (!q) return true;
      const haystack = normalizeCompareKey(
        `${c.omName} ${c.rank} ${c.branch} ${c.fullName} ${formatCommanderBirthdayShort(c.birthDay, c.birthMonth, c.birthYear)}`
      );
      return haystack.includes(q);
    });

    if (filterMode === 'upcoming') {
      list = [...list].sort((a, b) => {
        const da = getDaysUntilCommanderBirthday(a.birthDay, a.birthMonth, now);
        const db = getDaysUntilCommanderBirthday(b.birthDay, b.birthMonth, now);
        if (da !== db) return da - db;
        return a.omName.localeCompare(b.omName, 'pt-BR');
      });
    }

    return list;
  }, [commanders, searchQuery, filterMode]);

  const hasUnsavedCardChanges = useMemo(() => {
    if (!selectedCommander) return false;
    const targetYear = getNextBirthdayYear(
      selectedCommander.birthDay,
      selectedCommander.birthMonth
    );
    const currentDiff = buildCommanderCardCustomizationDiff(
      draftConfig,
      selectedCommander,
      targetYear
    );
    const currentJson = currentDiff ? JSON.stringify(currentDiff) : '';
    return currentJson !== (selectedCommander.customCardConfigJson || '');
  }, [selectedCommander, draftConfig]);

  const hasCustomCardOverride = useMemo(() => {
    if (!selectedCommander) return false;
    const targetYear = getNextBirthdayYear(
      selectedCommander.birthDay,
      selectedCommander.birthMonth
    );
    return (
      buildCommanderCardCustomizationDiff(draftConfig, selectedCommander, targetYear) !== null
    );
  }, [selectedCommander, draftConfig]);

  const { showToast, showUndo } = useUndoToast();

  const showSuccessToast = (msg: string) => {
    setErrorMsg(null);
    setSuccessMsg(msg);
    showToast({ message: msg, tone: 'success' });
    window.setTimeout(() => {
      setSuccessMsg((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  // Drag-and-drop file anywhere on window -> opens Smart Import modal
  const { isDraggingFiles } = useWindowFileDrop({
    enabled: !formModalOpen,
    onDropFiles: (files) => {
      const file = files[0];
      if (!file) return;
      setDroppedImportFile(file);
      setImportModalOpen(true);
    },
  });

  // Update text / signature field in draft config
  const updateTextField = <
    K extends
      | 'headerTitle'
      | 'recipientLine'
      | 'omSubtitle'
      | 'greetingLine'
      | 'bodyText'
      | 'dateLine'
      | 'signerName'
      | 'signerTitle'
      | 'showSignatureImage'
      | 'signatureScale',
  >(
    field: K,
    value: CommanderCardConfig[K]
  ) => {
    setDraftConfig((prev) => ({ ...prev, [field]: value }));
  };

  const buildCommanderTemplateConfig = () =>
    commanderToLivreConfig({
      recipientLine: draftConfig.recipientLine,
      titleLine: draftConfig.headerTitle,
      bodyText: [draftConfig.omSubtitle, draftConfig.greetingLine, draftConfig.bodyText]
        .map((s) => s.trim())
        .filter(Boolean)
        .join('\n\n'),
      mottoLine: '',
      closingLine: '',
      dateLine: draftConfig.dateLine,
      showSignatureImage: draftConfig.showSignatureImage,
      signatureScale: draftConfig.signatureScale,
      signerName: draftConfig.signerName,
      signerTitle: draftConfig.signerTitle,
    });

  const updateBlockStyle = (
    blockKey: CommanderCardBlockKey,
    patch: Partial<CommanderTextBlockStyle>
  ) => {
    setDraftConfig((prev) => ({
      ...prev,
      styles: {
        ...prev.styles,
        [blockKey]: {
          ...prev.styles[blockKey],
          ...patch,
        },
      },
    }));
  };

  useUnsavedLeaveGuard(hasUnsavedCardChanges);

  const handleResetSingleBlockStyle = (blockKey: CommanderCardBlockKey) => {
    const previousStyle = { ...draftConfig.styles[blockKey] };
    updateBlockStyle(blockKey, { ...DEFAULT_COMMANDER_CARD_STYLES[blockKey] });
    showUndo({
      message: 'Estilo deste bloco restaurado para o padrão.',
      onUndo: () => updateBlockStyle(blockKey, previousStyle),
    });
  };

  const handleResetFullDefaultTemplate = async () => {
    const previousConfig = draftConfig;
    if (!selectedCommander) {
      setDraftConfig(buildDefaultCommanderCardConfig(SAMPLE_COMMANDER));
      showUndo({
        message: 'Modelo padrão restaurado na prévia.',
        onUndo: () => setDraftConfig(previousConfig),
      });
      return;
    }
    const targetYear = getNextBirthdayYear(
      selectedCommander.birthDay,
      selectedCommander.birthMonth
    );
    const freshDefault = buildDefaultCommanderCardConfig(selectedCommander, targetYear);
    setDraftConfig(freshDefault);

    if (selectedCommander.customCardConfigJson && account) {
      const targetCommander = selectedCommander;
      setIsSavingCard(true);
      try {
        await resetCommanderCardCustomization(targetCommander, account);
        showUndo({
          message: 'Modelo padrão restaurado na Agenda.',
          onUndo: async () => {
            setDraftConfig(previousConfig);
            await saveCommanderCardCustomization(targetCommander, previousConfig, account);
            showSuccessToast('Personalização anterior do cartão restaurada.');
          },
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Erro ao restaurar o modelo padrão.'
        );
      } finally {
        setIsSavingCard(false);
      }
    } else {
      showUndo({
        message: 'Modelo padrão restaurado na prévia.',
        onUndo: () => setDraftConfig(previousConfig),
      });
    }
  };

  const { pulsed: cardSavedPulse, triggerPulse: triggerCardSavedPulse } = useSavePulse(1500);

  const handleSaveCardCustomization = async () => {
    if (!selectedCommander || !account) return;
    setErrorMsg(null);
    setIsSavingCard(true);
    try {
      await saveCommanderCardCustomization(selectedCommander, draftConfig, account);
      triggerCardSavedPulse();
      showSuccessToast(
        'Cartão personalizado salvo e anexo atualizado automaticamente na Agenda.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Falha ao salvar a personalização do cartão.'
      );
    } finally {
      setIsSavingCard(false);
    }
  };

  useSiscomSaveShortcut(() => {
    if (isSavingCard || !selectedCommander || !account) return;
    void handleSaveCardCustomization();
  }, Boolean(selectedCommander && account && !formModalOpen && !importModalOpen));

  const handleDownloadPng = async () => {
    setErrorMsg(null);
    setIsExportingPng(true);
    try {
      const blob = await generateCommanderCardPngBlob(draftConfig);
      const base = selectedCommander
        ? sanitizeCommanderFilename(`${selectedCommander.omName}-${selectedCommander.fullName}`)
        : 'comandante-om';
      triggerBlobDownload(blob, `cartao-aniversario-cmt-${base || 'om'}.png`);
      void logActivity({
        module: 'cartoes',
        action: 'export_commander_card_png',
        summary: `Baixou cartão de aniversário de Comandante de OM: ${
          selectedCommander ? selectedCommander.omName : 'Prévia'
        }`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao gerar imagem PNG.');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleShareCard = async () => {
    setErrorMsg(null);
    setIsSharing(true);
    try {
      const blob = await generateCommanderCardPngBlob(draftConfig);
      const base = selectedCommander
        ? sanitizeCommanderFilename(`${selectedCommander.omName}-${selectedCommander.fullName}`)
        : 'comandante-om';
      const fileName = `cartao-aniversario-cmt-${base || 'om'}.png`;
      const pngFile = new File([blob], fileName, { type: 'image/png' });

      const shareTitle = selectedCommander
        ? `Cartão de Aniversário — Cmt ${selectedCommander.omName}`
        : 'Cartão de Aniversário — Comandante de OM';
      const shareText = selectedCommander
        ? `Cartão de aniversário de ${formatCommanderTitleShort(selectedCommander)} (${selectedCommander.omName}).`
        : 'Cartão de aniversário institucional.';

      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };

      if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [pngFile] }))) {
        await nav.share({
          title: shareTitle,
          text: shareText,
          files: [pngFile],
        });
        showSuccessToast('Cartão compartilhado com sucesso.');
      } else {
        triggerBlobDownload(blob, fileName);
        showSuccessToast(
          'Compartilhamento direto indisponível neste navegador — o cartão PNG foi baixado pronto para envio.'
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User cancelled share sheet silently
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Não foi possível compartilhar o cartão.'
        );
      }
    } finally {
      setIsSharing(false);
    }
  };

  useEffect(() => {
    if (externalDownloadSignal > 0) {
      void handleDownloadPng();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDownloadSignal]);

  const handleSubmitForm = async (
    input: OmCommanderInput,
    targetUpdateCommander?: OmCommander | null
  ) => {
    if (!account) {
      throw new Error('Sessão expirada. Faça login novamente para salvar.');
    }
    if (targetUpdateCommander) {
      const updated = await updateOmCommander(targetUpdateCommander, input, account);
      setSelectedId(updated.id);
      showSuccessToast(
        `Comandante atualizado (${updated.omName}) e evento sincronizado na Agenda.`
      );
    } else {
      const created = await createOmCommander(input, account);
      setSelectedId(created.id);
      showSuccessToast(
        `Comandante cadastrado (${created.omName}) e aniversário agendado automaticamente na Agenda.`
      );
    }
  };

  const handleConfirmDelete = async (commander: OmCommander) => {
    if (!account) return;
    setIsDeletingId(commander.id);
    setErrorMsg(null);
    try {
      await deleteOmCommander(commander, account);
      setConfirmDeleteId(null);
      showSuccessToast(
        `Comandante ${commander.fullName} (${commander.omName}) e evento da Agenda removidos.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível excluir o comandante.'
      );
    } finally {
      setIsDeletingId(null);
    }
  };

  const handleConfirmImport = async (
    rows: CommanderImportDraftRow[],
    onProgress: (current: number, total: number, label: string) => void
  ) => {
    if (!account) {
      throw new Error('Faça login novamente para concluir a importação.');
    }
    const result = await batchUpsertCommanders(rows, commanders, account, onProgress);
    if (result.lastSavedId) {
      setSelectedId(result.lastSavedId);
    }
    if (result.errors.length === 0) {
      const parts: string[] = [];
      if (result.createdCount > 0) parts.push(`${result.createdCount} cadastrado(s)`);
      if (result.updatedCount > 0) parts.push(`${result.updatedCount} atualizado(s)`);
      if (result.skippedCount > 0) parts.push(`${result.skippedCount} ignorado(s)`);
      showSuccessToast(
        `Importação concluída (${parts.join(', ')}) e sincronizada na Agenda COMSOC.`
      );
    }
    return result;
  };

  const selectedIdx = selectedCommander
    ? filteredCommanders.findIndex((c) => c.id === selectedCommander.id)
    : -1;

  const stepSelectedCommander = (delta: -1 | 1) => {
    if (filteredCommanders.length === 0) return;
    const base = selectedIdx < 0 ? 0 : selectedIdx;
    const nextIdx = (base + delta + filteredCommanders.length) % filteredCommanders.length;
    setSelectedId(filteredCommanders[nextIdx].id);
  };

  // Reusable Text Editor Content (shared between Desktop Right Sidebar and Tablet Drawer)
  const renderTextEditorControls = () => (
    <div className="space-y-3">
      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Título superior (opcional)</span>
        <input
          type="text"
          value={draftConfig.headerTitle}
          onChange={(e) => updateTextField('headerTitle', e.target.value)}
          placeholder="Ex.: FELIZ ANIVERSÁRIO"
          className="siscom-input !min-h-[36px] text-xs"
        />
      </label>

      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Destinatário (Posto / Nome)</span>
        <input
          type="text"
          value={draftConfig.recipientLine}
          onChange={(e) => updateTextField('recipientLine', e.target.value)}
          className="siscom-input !min-h-[36px] text-xs"
        />
      </label>

      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Subtítulo da OM</span>
        <input
          type="text"
          value={draftConfig.omSubtitle}
          onChange={(e) => updateTextField('omSubtitle', e.target.value)}
          placeholder="Ex.: Comandante do 25º BI Pqdt"
          className="siscom-input !min-h-[36px] text-xs"
        />
      </label>

      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Saudação</span>
        <input
          type="text"
          value={draftConfig.greetingLine}
          onChange={(e) => updateTextField('greetingLine', e.target.value)}
          placeholder="Ex.: Prezado Comandante,"
          className="siscom-input !min-h-[36px] text-xs"
        />
      </label>

      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Corpo da mensagem</span>
        <textarea
          rows={5}
          value={draftConfig.bodyText}
          onChange={(e) => updateTextField('bodyText', e.target.value)}
          className="siscom-input !min-h-[118px] py-2 text-xs leading-relaxed resize-y"
        />
      </label>

      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Local e data</span>
        <input
          type="text"
          value={draftConfig.dateLine}
          onChange={(e) => updateTextField('dateLine', e.target.value)}
          className="siscom-input !min-h-[36px] text-xs"
        />
      </label>

      <div className="border-t border-white/8 pt-3">
        <CommanderSignatureControls
          compact
          includeSignature={draftConfig.showSignatureImage}
          onIncludeSignatureChange={(next) => updateTextField('showSignatureImage', next)}
          signatureScale={draftConfig.signatureScale}
          onSignatureScaleChange={(next) => updateTextField('signatureScale', next)}
          signerName={draftConfig.signerName}
          onSignerNameChange={(next) => updateTextField('signerName', next)}
          signerTitle={draftConfig.signerTitle}
          onSignerTitleChange={(next) => updateTextField('signerTitle', next)}
        />
      </div>
    </div>
  );

  // Reusable Style & Position Controls
  const activeStyle = draftConfig.styles[selectedStyleBlock];

  const renderStyleEditorControls = () => (
    <div className="space-y-3.5">
      <label className="block space-y-1">
        <span className="siscom-field-label !text-[11px]">Elemento selecionado</span>
        <select
          value={selectedStyleBlock}
          onChange={(e) => setSelectedStyleBlock(e.target.value as CommanderCardBlockKey)}
          className="siscom-input !min-h-[38px] text-xs"
        >
          {COMMANDER_CARD_BLOCK_ORDER.map((key) => (
            <option key={key} value={key}>
              {COMMANDER_CARD_BLOCK_LABELS[key]}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1">
        <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">Fonte</span>
        <select
          value={activeStyle.fontFamily}
          onChange={(e) =>
            updateBlockStyle(selectedStyleBlock, {
              fontFamily: e.target.value as CommanderFontFamily,
            })
          }
          className="siscom-input !min-h-[36px] text-xs"
        >
          {COMMANDER_FONT_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>

      {/* Size + Bold / Italic */}
      <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[10px] text-[#98A89F]">
            <span className="uppercase tracking-wider">Tamanho</span>
            <span className="font-mono text-[#E5C17B]">{activeStyle.fontSize}px</span>
          </div>
          <SiscomRangeSlider
            aria-label="Tamanho da fonte"
            min={14}
            max={68}
            step={1}
            value={activeStyle.fontSize}
            defaultResetValue={DEFAULT_COMMANDER_CARD_STYLES[selectedStyleBlock].fontSize}
            onChange={(next) =>
              updateBlockStyle(selectedStyleBlock, { fontSize: next })
            }
          />
        </label>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              updateBlockStyle(selectedStyleBlock, { bold: !activeStyle.bold })
            }
            title="Negrito"
            className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
              activeStyle.bold
                ? 'bg-[#2D5A43] border-[#83B499]/60 text-white'
                : 'bg-white/[0.04] border-white/10 text-[#98A89F] hover:text-white'
            }`}
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              updateBlockStyle(selectedStyleBlock, { italic: !activeStyle.italic })
            }
            title="Itálico"
            className={`w-9 h-9 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
              activeStyle.italic
                ? 'bg-[#2D5A43] border-[#83B499]/60 text-white'
                : 'bg-white/[0.04] border-white/10 text-[#98A89F] hover:text-white'
            }`}
          >
            <Italic className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Alignment */}
      <div className="space-y-1.5">
        <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
          Alinhamento
        </span>
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { val: 'left', icon: AlignLeft, label: 'Esquerda' },
              { val: 'center', icon: AlignCenter, label: 'Centro' },
              { val: 'right', icon: AlignRight, label: 'Direita' },
              { val: 'justify', icon: AlignJustify, label: 'Justificado' },
            ] as { val: CommanderTextAlign; icon: React.FC<{ className?: string }>; label: string }[]
          ).map((item) => {
            const Icon = item.icon;
            const active = activeStyle.align === item.val;
            return (
              <button
                key={item.val}
                type="button"
                title={item.label}
                onClick={() => updateBlockStyle(selectedStyleBlock, { align: item.val })}
                className={`min-h-[34px] rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#2D5A43] border-[#83B499]/60 text-white'
                    : 'bg-white/[0.04] border-white/10 text-[#98A89F] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>
      </div>

      {/* Color */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#98A89F]">Cor do texto</span>
          <span className="font-mono text-[10px] text-[#C6D4CC] uppercase">
            {activeStyle.color}
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="color"
            aria-label="Cor personalizada do texto"
            value={activeStyle.color}
            onChange={(e) => updateBlockStyle(selectedStyleBlock, { color: e.target.value })}
            className="w-8 h-8 rounded-lg border border-white/15 bg-transparent cursor-pointer p-0.5"
          />
          {QUICK_TEXT_COLORS.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              title={swatch.label}
              onClick={() => updateBlockStyle(selectedStyleBlock, { color: swatch.hex })}
              className={`w-6 h-6 rounded-md border cursor-pointer transition-transform ${
                activeStyle.color.toLowerCase() === swatch.hex.toLowerCase()
                  ? 'border-[#E5C17B] scale-110 ring-1 ring-[#E5C17B]'
                  : 'border-white/25 hover:scale-105'
              }`}
              style={{ backgroundColor: swatch.hex }}
            />
          ))}
        </div>
      </div>

      {/* Letter Spacing */}
      <label className="block space-y-1">
        <div className="flex items-center justify-between text-[10px] text-[#98A89F]">
          <span className="uppercase tracking-wider">Espaçamento letras</span>
          <span className="font-mono text-[#C6D4CC]">{activeStyle.letterSpacing.toFixed(1)}px</span>
        </div>
        <SiscomRangeSlider
          aria-label="Espaçamento entre letras"
          min={0}
          max={8}
          step={0.2}
          value={activeStyle.letterSpacing}
          defaultResetValue={DEFAULT_COMMANDER_CARD_STYLES[selectedStyleBlock].letterSpacing}
          onChange={(next) =>
            updateBlockStyle(selectedStyleBlock, { letterSpacing: next })
          }
        />
      </label>

      {/* Positioning X / Y */}
      <div className="border-t border-white/8 pt-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-[#98A89F] inline-flex items-center gap-1">
            <Move className="w-3 h-3 text-[#83B499]" />
            Posicionamento
          </span>
          {(activeStyle.offsetX !== 0 || activeStyle.offsetY !== 0) && (
            <button
              type="button"
              onClick={() => updateBlockStyle(selectedStyleBlock, { offsetX: 0, offsetY: 0 })}
              className="text-[10px] text-[#83B499] hover:text-white cursor-pointer"
            >
              Zerar (0, 0)
            </button>
          )}
        </div>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[10px] text-[#98A89F]">
            <span>Horizontal (X)</span>
            <span className="font-mono text-[#C6D4CC]">
              {activeStyle.offsetX > 0 ? `+${activeStyle.offsetX}` : activeStyle.offsetX}px
            </span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição horizontal"
            min={-280}
            max={280}
            step={2}
            value={activeStyle.offsetX}
            defaultResetValue={DEFAULT_COMMANDER_CARD_STYLES[selectedStyleBlock].offsetX}
            onChange={(next) =>
              updateBlockStyle(selectedStyleBlock, { offsetX: next })
            }
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[10px] text-[#98A89F]">
            <span>Vertical (Y)</span>
            <span className="font-mono text-[#C6D4CC]">
              {activeStyle.offsetY > 0 ? `+${activeStyle.offsetY}` : activeStyle.offsetY}px
            </span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição vertical"
            min={-220}
            max={220}
            step={2}
            value={activeStyle.offsetY}
            defaultResetValue={DEFAULT_COMMANDER_CARD_STYLES[selectedStyleBlock].offsetY}
            onChange={(next) =>
              updateBlockStyle(selectedStyleBlock, { offsetY: next })
            }
          />
        </label>
      </div>

      <button
        type="button"
        onClick={() => handleResetSingleBlockStyle(selectedStyleBlock)}
        className="w-full min-h-[34px] rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] font-medium text-[#C6D4CC] inline-flex items-center justify-center gap-1.5 cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5 text-[#83B499]" />
        <span>Restaurar estilo deste elemento</span>
      </button>
    </div>
  );

  // Reusable Commander List (used in Desktop Left Sidebar and Tablet Top Drawer)
  const renderCommandersList = (compactForDrawer = false) => (
    <div className="space-y-3">
      {/* Search + Month Filter */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#98A89F] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nome ou OM..."
            className="siscom-input !min-h-[38px] !pl-8 !pr-3 text-xs"
          />
        </div>

        <select
          aria-label="Filtrar comandantes por período"
          value={filterMode}
          onChange={(e) => setFilterMode(e.target.value)}
          className="siscom-input !min-h-[36px] !px-2.5 text-xs"
        >
          <option value="all">Todos os meses ({commanders.length})</option>
          <option value="upcoming">Próximos aniversários</option>
          {MONTHS_PT.map((label, idx) => (
            <option key={label} value={String(idx + 1)}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      <SiscomLoadReveal loading={loadingList} rows={6} variant="row">
      {filteredCommanders.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/12 bg-white/[0.02] p-4 text-center space-y-2">
          <ShieldCheck className="w-6 h-6 text-[#83B499]/70 mx-auto" />
          <p className="text-xs text-[#C6D4CC] font-medium">
            {commanders.length === 0
              ? 'Nenhum comandante cadastrado ainda.'
              : 'Nenhum comandante encontrado para esta busca.'}
          </p>
          <p className="text-[11px] text-[#98A89F]">
            {commanders.length === 0
              ? 'Cadastre manualmente ou importe uma relação (PDF, Word, Excel, CSV ou TXT).'
              : 'Tente pesquisar por outra OM ou limpar o filtro.'}
          </p>
        </div>
      ) : (
        <ElasticScrollContainer
          className={
            compactForDrawer
              ? 'max-h-[340px] overflow-y-auto pr-1'
              : 'max-h-[420px] overflow-y-auto pr-1'
          }
          innerClassName={
            compactForDrawer
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-2'
              : 'space-y-1.5'
          }
        >
          {filteredCommanders.map((cmd) => {
            const isSel = cmd.id === selectedCommander?.id;
            const daysUntil = getDaysUntilCommanderBirthday(cmd.birthDay, cmd.birthMonth);
            const isConfirmingDel = confirmDeleteId === cmd.id;

            return (
              <div
                key={cmd.id}
                className={`rounded-xl border transition-colors ${
                  isSel
                    ? 'bg-[#1D3B2C]/85 border-[#83B499]/55 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.5)]'
                    : 'bg-white/[0.025] border-white/[0.08] hover:bg-white/[0.055]'
                }`}
              >
                <div className="p-2.5 flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(cmd.id);
                      setConfirmDeleteId(null);
                      if (compactForDrawer) setTabletDrawer(null);
                    }}
                    className="flex-1 text-left min-w-0 cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-[#E5C17B] truncate">
                        {cmd.omName}
                      </span>
                      {daysUntil === 0 && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/35">
                          Hoje
                        </span>
                      )}
                      {daysUntil > 0 && daysUntil <= 14 && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/30">
                          Em {daysUntil}d
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-white font-medium truncate mt-0.5">
                      {formatCommanderTitleShort(cmd)}
                    </p>
                    <div className="flex items-center gap-2 mt-1 text-[11px] text-[#98A89F]">
                      <span className="font-mono text-[#83B499]">
                        {formatCommanderBirthdayShort(cmd.birthDay, cmd.birthMonth, cmd.birthYear)}
                      </span>
                      {cmd.customCardConfigJson && (
                        <span className="text-[10px] text-[#E5C17B]/90">• Cartão editado</span>
                      )}
                    </div>
                  </button>

                  <div className="shrink-0">
                    <SiscomActionMenu
                      ariaLabel={`Opções para ${cmd.omName}`}
                      items={[
                        {
                          id: 'edit',
                          label: 'Editar cadastro',
                          icon: <PencilLine className="w-3.5 h-3.5 text-[#E5C17B]" />,
                          onSelect: () => {
                            setEditingCommander(cmd);
                            setFormModalOpen(true);
                          },
                        },
                        {
                          id: 'delete',
                          label: 'Excluir comandante',
                          icon: <Trash2 className="w-3.5 h-3.5" />,
                          tone: 'danger',
                          dividerBefore: true,
                          holdToConfirm: true,
                          onSelect: () => void handleConfirmDelete(cmd),
                        },
                      ]}
                    />
                  </div>
                </div>

                {isConfirmingDel && (
                  <div className="px-2.5 pb-2.5 pt-1 border-t border-red-400/20 flex items-center justify-between gap-2 bg-red-950/30 rounded-b-xl">
                    <span className="text-[11px] text-red-200">
                      Excluir comandante e evento da Agenda?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isDeletingId === cmd.id}
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1 rounded text-[11px] bg-white/10 text-[#C6D4CC] cursor-pointer"
                      >
                        Não
                      </button>
                      <SiscomHoldConfirmButton
                        disabled={isDeletingId === cmd.id}
                        onConfirm={() => void handleConfirmDelete(cmd)}
                        label={isDeletingId === cmd.id ? 'Excluindo...' : 'Segure p/ excluir'}
                        holdingLabel="Solte p/ cancelar"
                        className="siscom-btn siscom-btn-danger !min-h-[30px] !px-2.5 text-[11px]"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </ElasticScrollContainer>
      )}
      </SiscomLoadReveal>
    </div>
  );

  // Tablet Drawers
  const activeTabletDrawer: TabletWorkspaceDrawer | null = (() => {
    if (!tabletDrawer) return null;

    if (tabletDrawer === 'lista') {
      return {
        title: `Comandantes de OM (${commanders.length})`,
        anchor: 'top',
        onClose: () => setTabletDrawer(null),
        headerAction: (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTabletDrawer(null);
                setDroppedImportFile(null);
                setImportModalOpen(true);
              }}
              className="min-h-[30px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium bg-[#E5C17B]/15 hover:bg-[#E5C17B]/25 text-[#F4E6C4] border border-[#E5C17B]/35 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Importar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTabletDrawer(null);
                setEditingCommander(null);
                setFormModalOpen(true);
              }}
              className="min-h-[30px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs font-medium bg-[#2D5A43] hover:bg-[#3A7456] text-white border border-[#83B499]/40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo</span>
            </button>
          </div>
        ),
        content: renderCommandersList(true),
      };
    }

    if (tabletDrawer === 'textos') {
      return {
        title: 'Editar Textos do Cartão',
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        headerAction: hasCustomCardOverride ? (
          <SiscomHoldConfirmButton
            disabled={isSavingCard}
            onConfirm={() => void handleResetFullDefaultTemplate()}
            fillTone="danger"
            holdDurationMs={900}
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            label="Segure: Padrão"
            holdingLabel="Restaurando..."
            className="min-h-[30px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs text-[#83B499] bg-white/[0.05] border border-white/10"
          />
        ) : undefined,
        content: <div className="max-h-[42vh] overflow-y-auto pr-1">{renderTextEditorControls()}</div>,
      };
    }

    if (tabletDrawer === 'estilo') {
      return {
        title: 'Estilo, Fonte e Posicionamento',
        anchor: 'bottom',
        onClose: () => setTabletDrawer(null),
        content: (
          <div className="max-h-[42vh] overflow-y-auto pr-1">{renderStyleEditorControls()}</div>
        ),
      };
    }

    return null;
  })();

  return (
    <>
      <FileDropOverlay
        visible={isDraggingFiles}
        title="Solte a relação de Comandantes de OM"
        subtitle="Aceita PDF, Word, Excel, CSV, TXT ou imagem para leitura com IA + OCR"
      />

      <CommanderFormModal
        open={formModalOpen}
        editingCommander={editingCommander}
        existingCommanders={commanders}
        onClose={() => {
          setFormModalOpen(false);
          setEditingCommander(null);
        }}
        onSubmit={handleSubmitForm}
      />

      <CommanderImportReviewModal
        open={importModalOpen}
        initialFile={droppedImportFile}
        existingCommanders={commanders}
        onClose={() => {
          setImportModalOpen(false);
          setDroppedImportFile(null);
        }}
        onConfirmImport={handleConfirmImport}
      />

      <WorkspaceSplitLayout
        sidebarWidthClass="lg:w-[315px] xl:w-[340px]"
        rightSidebarWidthClass="lg:w-[300px] xl:w-[325px]"
        tabletDrawer={activeTabletDrawer}
        tabletTopBar={
          <TabletRibbonRow>
            <TabletRibbonGroup>
              <CartaoModelSwitcherTablet />
            </TabletRibbonGroup>

            <TabletRibbonDivider />

            <TabletRibbonGroup>
              <TabletRibbonSegment
                ariaLabel="Destinatário"
                value="comandantes_om"
                onChange={(val) => onChangeAudience(val as AniversarioAudience)}
                options={[
                  { value: 'batalhao', label: 'Militares' },
                  { value: 'eterno_comandante', label: 'Eterno Cmt' },
                  { value: 'comandantes_om', label: 'Cmt OM' },
                ]}
              />

              <TabletRibbonButton
                chevron
                open={tabletDrawer === 'lista'}
                onClick={() => toggleTabletDrawer('lista')}
                icon={<List className="w-3.5 h-3.5 text-[#83B499]" />}
                badge={commanders.length}
              >
                Comandantes
              </TabletRibbonButton>

              <TabletRibbonButton
                variant="gold"
                onClick={() => {
                  setDroppedImportFile(null);
                  setImportModalOpen(true);
                }}
                icon={<FileUp className="w-3.5 h-3.5" />}
              >
                Importar IA
              </TabletRibbonButton>
            </TabletRibbonGroup>

            <TabletRibbonDivider />

            <TabletRibbonGroup>
              <TabletRibbonButton
                variant="primary"
                onClick={() => void handleDownloadPng()}
                disabled={isExportingPng}
                icon={
                  isExportingPng ? (
                    <SiscomSpinner className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )
                }
              >
                PNG
              </TabletRibbonButton>

              <TabletRibbonButton
                onClick={() => void handleShareCard()}
                disabled={isSharing}
                icon={<Share2 className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Enviar
              </TabletRibbonButton>
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        tabletBottomBar={
          <TabletRibbonRow className="justify-between">
            <TabletRibbonGroup>
              {filteredCommanders.length > 1 && (
                <TabletRibbonIconButton
                  aria-label="Comandante anterior"
                  onClick={() => stepSelectedCommander(-1)}
                >
                  <ChevronLeft className="w-4 h-4" />
                </TabletRibbonIconButton>
              )}

              <TabletRibbonButton
                onClick={() => {
                  setEditingCommander(null);
                  setFormModalOpen(true);
                }}
                icon={<Plus className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                {selectedCommander
                  ? `${selectedCommander.omName.slice(0, 18)}`
                  : 'Novo Cmt'}
              </TabletRibbonButton>

              {filteredCommanders.length > 1 && (
                <TabletRibbonIconButton
                  aria-label="Próximo comandante"
                  onClick={() => stepSelectedCommander(1)}
                >
                  <ChevronRight className="w-4 h-4" />
                </TabletRibbonIconButton>
              )}
            </TabletRibbonGroup>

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
                open={tabletDrawer === 'estilo'}
                onClick={() => toggleTabletDrawer('estilo')}
                icon={<Palette className="w-3.5 h-3.5 text-[#83B499]" />}
              >
                Estilo
              </TabletRibbonButton>

              <SaveAsTemplateButton
                compact
                isModified={hasCustomCardOverride || hasUnsavedCardChanges}
                suggestedName={
                  draftConfig.headerTitle.trim() ||
                  (selectedCommander
                    ? `Aniversário ${selectedCommander.omName}`
                    : 'Aniversário Cmt OM')
                }
                buildConfig={buildCommanderTemplateConfig}
              />

              {selectedCommander && (
                <TabletRibbonButton
                  variant={hasUnsavedCardChanges ? 'gold' : 'primary'}
                  disabled={isSavingCard}
                  onClick={() => void handleSaveCardCustomization()}
                  icon={
                    <BlurSwapIcon
                      iconKey={isSavingCard ? 'saving' : cardSavedPulse ? 'saved' : 'idle'}
                    >
                      {isSavingCard ? (
                        <SiscomSpinner className="w-3.5 h-3.5" />
                      ) : cardSavedPulse ? (
                        <Check className="w-3.5 h-3.5 text-[#A7E0BE]" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                    </BlurSwapIcon>
                  }
                >
                  {cardSavedPulse ? 'Salvo' : 'Salvar'}
                </TabletRibbonButton>
              )}
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        sidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
            {/* Card Model Switcher */}
            <CartaoModelSwitcherSidebar />

            {/* Audience Switcher */}
            <section className="space-y-2 border-t border-white/8 pt-4">
              <span className="siscom-field-label">Destinatário</span>
              <SiscomSegmentedTabs
                layoutId="aniv-audience-tabs"
                ariaLabel="Destinatário do cartão de aniversário"
                value="comandantes_om"
                onChange={(val) => onChangeAudience(val as AniversarioAudience)}
                options={[
                  { value: 'batalhao', label: 'Militares' },
                  { value: 'eterno_comandante', label: 'Eterno Cmt' },
                  { value: 'comandantes_om', label: 'Cmt OM' },
                ]}
              />
            </section>

            {/* Registration & Smart Import Actions */}
            <section className="space-y-2.5 border-t border-white/8 pt-4">
              <div className="flex items-center justify-between">
                <span className="siscom-field-label">Comandantes de OM</span>
                <span className="text-[11px] font-mono text-[#83B499]">
                  {commanders.length} cadastrado(s)
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCommander(null);
                    setFormModalOpen(true);
                  }}
                  className="min-h-[40px] px-3 rounded-xl text-xs font-semibold bg-[#2D5A43] hover:bg-[#3A7456] text-white border border-[#83B499]/40 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Novo Cmt</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDroppedImportFile(null);
                    setImportModalOpen(true);
                  }}
                  className="min-h-[40px] px-3 rounded-xl text-xs font-semibold bg-[#E5C17B]/15 hover:bg-[#E5C17B]/25 text-[#F4E6C4] border border-[#E5C17B]/35 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Importar IA</span>
                </button>
              </div>

              {renderCommandersList(false)}
            </section>
          </div>
        }
        rightSidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="siscom-field-label">Editor Completo do Cartão</span>
                {hasCustomCardOverride && (
                  <SiscomHoldConfirmButton
                    disabled={isSavingCard}
                    onConfirm={() => void handleResetFullDefaultTemplate()}
                    fillTone="danger"
                    holdDurationMs={900}
                    icon={<RotateCcw className="w-3 h-3" />}
                    label="Segure: Padrão"
                    holdingLabel="Restaurando..."
                    className="min-h-[26px] px-2 rounded-md text-[11px] text-[#83B499] hover:text-[#F4E6C4] border border-white/10 bg-white/[0.03]"
                  />
                )}
              </div>

              <SiscomSegmentedTabs
                layoutId="commander-card-editor-tabs"
                ariaLabel="Abas do editor do cartão"
                value={editorTab}
                onChange={(val) => setEditorTab(val as 'textos' | 'estilo')}
                options={[
                  { value: 'textos', label: 'Textos' },
                  { value: 'estilo', label: 'Estilo & Posição' },
                ]}
              />
            </div>

            {editorTab === 'textos'
              ? renderTextEditorControls()
              : renderStyleEditorControls()}

            <div className="border-t border-white/8 pt-3 space-y-2.5">
              {selectedCommander && (
                <SiscomPulseButton
                  type="button"
                  loading={isSavingCard}
                  confirmed={cardSavedPulse}
                  spinnerTone={hasUnsavedCardChanges ? 'olive' : 'light'}
                  icon={
                    hasUnsavedCardChanges ? (
                      <Save className="w-4 h-4" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )
                  }
                  label={
                    hasUnsavedCardChanges
                      ? 'Salvar alterações & Atualizar Agenda'
                      : 'Regerar e sincronizar na Agenda'
                  }
                  loadingLabel="Salvando e atualizando Agenda..."
                  confirmedLabel="Salvo na Agenda"
                  onClick={() => void handleSaveCardCustomization()}
                  className={`w-full siscom-btn text-xs ${
                    hasUnsavedCardChanges ? 'siscom-btn-gold' : 'siscom-btn-primary'
                  }`}
                />
              )}

              <SaveAsTemplateButton
                isModified={hasCustomCardOverride || hasUnsavedCardChanges}
                suggestedName={
                  draftConfig.headerTitle.trim() ||
                  (selectedCommander
                    ? `Aniversário ${selectedCommander.omName}`
                    : 'Aniversário Cmt OM')
                }
                buildConfig={buildCommanderTemplateConfig}
              />

              <p className="text-[11px] text-[#98A89F] leading-relaxed">
                Alterações feitas aqui valem apenas para este comandante. Você também pode criar um novo modelo reutilizável a partir deste cartão.
              </p>
            </div>
          </div>
        }
      >
        <div className="flex flex-col items-center w-full min-h-full gap-3">
          {/* Status Banners */}
          {errorMsg && (
            <div className="w-full max-w-[920px]">
              <SiscomAlert tone="error">{errorMsg}</SiscomAlert>
            </div>
          )}
          {successMsg && (
            <div className="w-full max-w-[920px]">
              <SiscomAlert tone="success">{successMsg}</SiscomAlert>
            </div>
          )}

          {/* Selected Commander Summary & Quick Actions */}
          <div className="w-full max-w-[920px] rounded-xl bg-white/[0.03] border border-white/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            {selectedCommander ? (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-semibold text-white truncate">
                    {selectedCommander.omName}
                  </span>
                  <span className="text-[11px] font-mono text-[#83B499] bg-[#1D3B2C]/60 border border-[#83B499]/30 rounded px-2 py-0.5">
                    Aniversário:{' '}
                    {formatCommanderBirthdayShort(
                      selectedCommander.birthDay,
                      selectedCommander.birthMonth,
                      selectedCommander.birthYear
                    )}
                  </span>
                  {selectedCommander.agendaEventId && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#83B499]">
                      <CalendarCheck2 className="w-3.5 h-3.5" />
                      <span>Na Agenda anual</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#C6D4CC] truncate mt-0.5">
                  {formatCommanderTitleShort(selectedCommander)}
                </p>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-semibold text-white">
                  Prévia do Modelo Padrão — Comandantes de OM
                </p>
                <p className="text-[11px] text-[#98A89F]">
                  Cadastre um comandante ou importe uma relação para gerar cartões e agendar aniversários automaticamente.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {selectedCommander && (
                <SiscomCopyButton
                  text={() =>
                    `${formatCommanderTitleShort(selectedCommander)} — ${selectedCommander.omName} · Aniversário: ${formatCommanderBirthdayShort(
                      selectedCommander.birthDay,
                      selectedCommander.birthMonth,
                      selectedCommander.birthYear
                    )}`
                  }
                  label="Copiar dados"
                  copiedLabel="Copiado"
                  title="Copiar nome, OM e aniversário para a área de transferência"
                />
              )}

              <SiscomProgressButton
                type="button"
                actionKind="export"
                loading={isExportingPng}
                onClick={() => handleDownloadPng()}
                icon={<Download className="w-3.5 h-3.5" />}
                label="Baixar PNG"
                loadingLabel="Gerando PNG..."
                doneLabel="PNG pronto"
                className="siscom-btn siscom-btn-primary siscom-btn-sm"
              />

              <SiscomProgressButton
                type="button"
                actionKind="export"
                loading={isSharing}
                onClick={() => handleShareCard()}
                icon={<Share2 className="w-3.5 h-3.5" />}
                label="Compartilhar"
                loadingLabel="Preparando..."
                doneLabel="Pronto"
                className="siscom-btn siscom-btn-gold siscom-btn-sm"
              />

              {selectedCommander && (
                <SiscomActionMenu
                  ariaLabel="Mais ações para este comandante"
                  items={[
                    {
                      id: 'edit-data',
                      label: 'Editar dados cadastrais',
                      icon: <PencilLine className="w-3.5 h-3.5 text-[#E5C17B]" />,
                      onSelect: () => {
                        setEditingCommander(selectedCommander);
                        setFormModalOpen(true);
                      },
                    },
                    ...(hasCustomCardOverride
                      ? [
                          {
                            id: 'reset-card',
                            label: 'Restaurar cartão padrão',
                            icon: <RotateCcw className="w-3.5 h-3.5" />,
                            tone: 'danger' as const,
                            holdToConfirm: true,
                            disabled: isSavingCard,
                            dividerBefore: true,
                            onSelect: () => void handleResetFullDefaultTemplate(),
                          },
                        ]
                      : []),
                  ]}
                />
              )}
            </div>
          </div>

          {/* Live Card Preview Frame */}
          <PinchZoomSheetFrame
            maxWidthClass="max-w-[920px]"
            sheetAspectRatio={1600 / 1135}
            className="rounded-xl shadow-2xl border border-white/10 bg-white mb-16 sm:mb-0"
          >
            <SiscomPreviewSheetTransition
              transitionKey={selectedCommander?.id ?? 'sample'}
              className="w-full"
            >
              <CommanderCardPreview
                config={draftConfig}
                revealKey={selectedCommander?.id ?? 'sample'}
                highlightBlock={
                  editorTab === 'estilo' || tabletDrawer === 'estilo'
                    ? selectedStyleBlock
                    : null
                }
              />
            </SiscomPreviewSheetTransition>
          </PinchZoomSheetFrame>
        </div>
      </WorkspaceSplitLayout>

      {/* Rule 8: Mobile Thumb-Zone Bottom CTA Bar */}
      <div className="siscom-mobile-bottom-cta sm:hidden">
        <button
          type="button"
          onClick={() => {
            setEditingCommander(null);
            setFormModalOpen(true);
          }}
          className="siscom-btn siscom-btn-secondary flex-1 text-xs"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Novo Cmt</span>
        </button>

        {selectedCommander && hasUnsavedCardChanges ? (
          <SiscomPulseButton
            type="button"
            loading={isSavingCard}
            confirmed={cardSavedPulse}
            icon={<Save className="w-4 h-4" />}
            label="Salvar"
            loadingLabel="Salvando..."
            confirmedLabel="Salvo"
            onClick={() => void handleSaveCardCustomization()}
            className="siscom-btn siscom-btn-gold flex-1 text-xs"
          />
        ) : (
          <SiscomProgressButton
            type="button"
            actionKind="export"
            loading={isExportingPng}
            onClick={() => handleDownloadPng()}
            icon={<Download className="w-4 h-4 shrink-0" />}
            label="Baixar PNG"
            loadingLabel="Gerando..."
            doneLabel="Pronto"
            className="siscom-btn siscom-btn-primary flex-1 text-xs"
          />
        )}
      </div>
    </>
  );
};
