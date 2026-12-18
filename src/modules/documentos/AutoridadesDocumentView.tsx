import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Edit3,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../../core/auth/AuthContext';
import { logActivity } from '../../core/audit/activityLogger';
import {
  ElasticScrollContainer,
  HorizontalFadeStrip,
  SiscomActionMenu,
  SiscomAlert,
  SiscomCopyButton,
  SiscomHoldConfirmButton,
  SiscomLoadReveal,
  SiscomModal,
  SiscomProgressButton,
  SiscomPulseButton,
  SiscomSegmentedTabs,
  nudgeRequiredField,
  useSavePulse,
} from '../../shared/ui';
import { useSiscomToast } from '../../shared/UndoToastContext';
import { fadeSlideVariants, UI_TRANSITION } from '../../shared/motion';
import {
  deliverPdfBlob,
  waitForNextPaint,
  type PdfDeliveryMode,
} from '../../shared/nativeShare';
import {
  AUTORIDADES_LIMITS,
  AutoridadeConfig,
  AutoridadeEntry,
  DEFAULT_AUTORIDADES_CATEGORIES,
  DEFAULT_AUTORIDADES_CONFIG,
  DEFAULT_AUTORIDADES_ENTRIES,
  getCategorySortIndex,
  inferAutoridadeCategoryFromRank,
  normalizeKnownAutoridadeCategory,
  normalizeSearchText,
} from './autoridadesData';
import {
  deleteAutoridadeEntry,
  resetAutoridadesToDefaults,
  saveAutoridadeEntry,
  saveAutoridadesConfig,
  subscribeAutoridadesConfig,
  subscribeAutoridadesEntries,
} from './autoridadesService';
import { generateAutoridadesPdfBlob } from './autoridadesPdfExport';

type SearchScope = 'all' | 'name' | 'role' | 'rank';

interface EntryModalDraft {
  id?: string;
  category: string;
  customCategory: string;
  categoryManuallyChosen: boolean;
  rank: string;
  name: string;
  role: string;
  order: number;
}

export interface AutoridadesDocumentViewProps {
  onBackToFolder: () => void;
  externalDownloadSignal?: number;
}

const CUSTOM_CATEGORY_SENTINEL = '__custom__';

function highlightMatch(text: string, query: string): React.ReactNode {
  const cleanQuery = query.trim();
  if (!cleanQuery || !text) return text;

  const normText = normalizeSearchText(text);
  const normQuery = normalizeSearchText(cleanQuery);
  if (!normQuery) return text;

  const idx = normText.indexOf(normQuery);
  if (idx === -1) return text;

  // Map normalized index safely onto original characters when lengths match
  if (normText.length === text.length) {
    return (
      <>
        {text.slice(0, idx)}
        <mark className="bg-[#C8A461]/28 text-[#F5DFB0] rounded px-0.5">{text.slice(idx, idx + normQuery.length)}</mark>
        {text.slice(idx + normQuery.length)}
      </>
    );
  }
  return text;
}

export const AutoridadesDocumentView: React.FC<AutoridadesDocumentViewProps> = ({
  onBackToFolder,
  externalDownloadSignal,
}) => {
  const { firebaseUser, account } = useAuth();
  const { showToast, showUndo } = useSiscomToast();
  const [cloudConfig, setCloudConfig] = useState<AutoridadeConfig | null>(null);
  const [cloudEntries, setCloudEntries] = useState<AutoridadeEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const [editingDraft, setEditingDraft] = useState<EntryModalDraft | null>(null);
  const [confirmDeleteInModal, setConfirmDeleteInModal] = useState(false);
  const [savingEntry, setSavingEntry] = useState(false);

  const [headerModalOpen, setHeaderModalOpen] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState('');
  const [headerSubtitleDraft, setHeaderSubtitleDraft] = useState('');
  const [savingHeader, setSavingHeader] = useState(false);

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const {
    pulsed: entrySavedPulse,
    triggerPulse: triggerEntrySavedPulse,
    resetPulse: resetEntrySavedPulse,
  } = useSavePulse(1500);
  const {
    pulsed: headerSavedPulse,
    triggerPulse: triggerHeaderSavedPulse,
    resetPulse: resetHeaderSavedPulse,
  } = useSavePulse(1500);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubConfig = subscribeAutoridadesConfig(
      (cfg) => {
        setCloudConfig(cfg);
      },
      () => {
        setLoadError('Não foi possível sincronizar o cabeçalho de Autoridades.');
      }
    );
    const unsubEntries = subscribeAutoridadesEntries(
      (entries) => {
        setCloudEntries(entries);
        setLoadError(null);
      },
      () => {
        setLoadError('Não foi possível carregar os registros sincronizados de Autoridades.');
      }
    );
    return () => {
      unsubConfig();
      unsubEntries();
    };
  }, [firebaseUser]);

  const loadingAutoridades = Boolean(firebaseUser) && cloudEntries === null && !loadError;

  const isCloudInitialized = Boolean(
    cloudConfig?.initialized || (cloudEntries && cloudEntries.length > 0)
  );

  const activeConfig = useMemo(
    () => ({
      title: cloudConfig?.title || DEFAULT_AUTORIDADES_CONFIG.title,
      subtitle:
        typeof cloudConfig?.subtitle === 'string'
          ? cloudConfig.subtitle
          : DEFAULT_AUTORIDADES_CONFIG.subtitle,
    }),
    [cloudConfig]
  );

  const allEntries = useMemo<AutoridadeEntry[]>(() => {
    const source = isCloudInitialized && cloudEntries ? cloudEntries : [...DEFAULT_AUTORIDADES_ENTRIES];
    return [...source].sort((a, b) => {
      const catDiff = getCategorySortIndex(a.category) - getCategorySortIndex(b.category);
      if (catDiff !== 0) return catDiff;
      if (a.category !== b.category) return a.category.localeCompare(b.category, 'pt-BR');
      if (a.order !== b.order) return a.order - b.order;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  }, [cloudEntries, isCloudInitialized]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of allEntries) {
      map.set(item.category, (map.get(item.category) || 0) + 1);
    }
    return map;
  }, [allEntries]);

  /** Apenas seções com ao menos 1 registro aparecem nos filtros e na nominata. */
  const activeCategories = useMemo(() => {
    const set = new Set<string>();
    for (const item of allEntries) {
      const cat = item.category.trim();
      if (cat) set.add(cat);
    }
    return Array.from(set).sort((a, b) => {
      const diff = getCategorySortIndex(a) - getCategorySortIndex(b);
      if (diff !== 0) return diff;
      return a.localeCompare(b, 'pt-BR');
    });
  }, [allEntries]);

  /** Seções disponíveis no seletor do formulário (existentes + padrão + seção inferida do posto). */
  const availableCategories = useMemo(() => {
    const set = new Set<string>(DEFAULT_AUTORIDADES_CATEGORIES);
    for (const item of allEntries) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return Array.from(set).sort((a, b) => {
      const diff = getCategorySortIndex(a) - getCategorySortIndex(b);
      if (diff !== 0) return diff;
      return a.localeCompare(b, 'pt-BR');
    });
  }, [allEntries]);

  useEffect(() => {
    if (selectedCategory !== 'all' && !categoryCounts.has(selectedCategory)) {
      setSelectedCategory('all');
    }
  }, [selectedCategory, categoryCounts]);

  const inferredRankCategory = useMemo(() => {
    if (!editingDraft?.rank.trim()) return null;
    return inferAutoridadeCategoryFromRank(editingDraft.rank, {
      includeSecurityForces: true,
    });
  }, [editingDraft?.rank]);

  const modalCategoryOptions = useMemo(() => {
    const set = new Set<string>(availableCategories);
    if (inferredRankCategory) set.add(inferredRankCategory);
    if (
      editingDraft &&
      editingDraft.category &&
      editingDraft.category !== CUSTOM_CATEGORY_SENTINEL
    ) {
      set.add(editingDraft.category);
    }
    return Array.from(set).sort((a, b) => {
      const diff = getCategorySortIndex(a) - getCategorySortIndex(b);
      if (diff !== 0) return diff;
      return a.localeCompare(b, 'pt-BR');
    });
  }, [availableCategories, inferredRankCategory, editingDraft]);

  const filteredEntries = useMemo(() => {
    const tokens = normalizeSearchText(searchTerm)
      .split(/\s+/)
      .filter(Boolean);

    return allEntries.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (tokens.length === 0) return true;

      const haystack =
        searchScope === 'name'
          ? normalizeSearchText(item.name)
          : searchScope === 'role'
          ? normalizeSearchText(item.role)
          : searchScope === 'rank'
          ? normalizeSearchText(item.rank)
          : normalizeSearchText(`${item.rank} ${item.name} ${item.role} ${item.category}`);

      return tokens.every((token) => haystack.includes(token));
    });
  }, [allEntries, searchTerm, searchScope, selectedCategory]);

  const groupedEntries = useMemo(() => {
    const groups: Array<{ category: string; entries: AutoridadeEntry[] }> = [];
    const indexMap = new Map<string, number>();

    for (const item of filteredEntries) {
      const existingIdx = indexMap.get(item.category);
      if (existingIdx === undefined) {
        indexMap.set(item.category, groups.length);
        groups.push({ category: item.category, entries: [item] });
      } else {
        groups[existingIdx].entries.push(item);
      }
    }
    return groups;
  }, [filteredEntries]);

  const actor = useMemo(
    () => ({
      uid: firebaseUser?.uid || '',
      displayName: account?.displayName || firebaseUser?.displayName || 'Usuário',
    }),
    [firebaseUser, account]
  );

  const hasActiveFilter = searchTerm.trim().length > 0 || selectedCategory !== 'all';

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (selectedCategory !== 'all') {
      parts.push(`Grupo: ${selectedCategory}`);
    }
    if (searchTerm.trim()) {
      const scopeLabel =
        searchScope === 'name'
          ? 'Nome'
          : searchScope === 'role'
          ? 'Função'
          : searchScope === 'rank'
          ? 'Posto/Cargo'
          : 'Busca';
      parts.push(`${scopeLabel}: "${searchTerm.trim()}"`);
    }
    return parts.join(' · ');
  }, [selectedCategory, searchTerm, searchScope]);

  const handleExportPdf = async (delivery: PdfDeliveryMode = 'download') => {
    if (groupedEntries.length === 0) {
      setNotice({ tone: 'error', text: 'Nenhuma autoridade encontrada para exportar.' });
      return false;
    }
    if (delivery === 'share') {
      setSharingPdf(true);
    } else {
      setExportingPdf(true);
    }
    setNotice(null);
    try {
      if (delivery === 'download') {
        await waitForNextPaint();
      }
      const blob = generateAutoridadesPdfBlob({
        title: activeConfig.title,
        subtitle: activeConfig.subtitle,
        filterSummary: filterSummaryText || undefined,
        groups: groupedEntries,
        totalCount: filteredEntries.length,
      });
      const slug =
        activeConfig.title
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 40) || 'autoridades';
      const filename = `${slug}.pdf`;
      const result = await deliverPdfBlob(blob, filename, delivery, activeConfig.title);
      if (result === 'fallback-downloaded') {
        setNotice({
          tone: 'success',
          text: 'PDF baixado (compartilhamento nativo indisponível neste navegador).',
        });
      }
      if (result !== 'cancelled') {
        void logActivity({
          module: 'documentos',
          action: 'export_autoridades_pdf',
          summary: `${delivery === 'share' ? 'Compartilhou' : 'Exportou'} PDF de Autoridades (${filteredEntries.length} registros)`,
        });
      }
      return result;
    } catch {
      setNotice({ tone: 'error', text: 'Erro ao gerar o PDF de Autoridades.' });
      return false;
    } finally {
      setExportingPdf(false);
      setSharingPdf(false);
    }
  };

  useEffect(() => {
    if (externalDownloadSignal && externalDownloadSignal > 0) {
      void handleExportPdf('download');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDownloadSignal]);

  const openNewEntryModal = () => {
    const defaultCat =
      selectedCategory !== 'all'
        ? selectedCategory
        : DEFAULT_AUTORIDADES_CATEGORIES[DEFAULT_AUTORIDADES_CATEGORIES.length - 1];
    const maxOrder = allEntries.reduce((acc, item) => Math.max(acc, item.order), 0);
    setConfirmDeleteInModal(false);
    resetEntrySavedPulse();
    setEditingDraft({
      category: defaultCat,
      customCategory: '',
      categoryManuallyChosen: false,
      rank: '',
      name: '',
      role: '',
      order: maxOrder + 1,
    });
  };

  const openEditEntryModal = (entry: AutoridadeEntry) => {
    setConfirmDeleteInModal(false);
    resetEntrySavedPulse();
    const isKnown = availableCategories.includes(entry.category);
    setEditingDraft({
      id: entry.id,
      category: isKnown ? entry.category : CUSTOM_CATEGORY_SENTINEL,
      customCategory: isKnown ? '' : entry.category,
      categoryManuallyChosen: true,
      rank: entry.rank,
      name: entry.name,
      role: entry.role,
      order: entry.order,
    });
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDraft || !actor.uid) return;

    const rawCategory =
      editingDraft.category === CUSTOM_CATEGORY_SENTINEL
        ? editingDraft.customCategory.trim()
        : !editingDraft.id && !editingDraft.categoryManuallyChosen
        ? inferAutoridadeCategoryFromRank(editingDraft.rank, {
            includeSecurityForces: true,
          }) || editingDraft.category.trim()
        : editingDraft.category.trim();

    const resolvedCategory =
      (rawCategory && normalizeKnownAutoridadeCategory(rawCategory)) || rawCategory;

    if (!resolvedCategory) {
      setNotice({ tone: 'error', text: 'Informe o grupo/categoria da autoridade.' });
      nudgeRequiredField('#aut-custom-category');
      return;
    }
    if (!editingDraft.name.trim()) {
      setNotice({ tone: 'error', text: 'Informe o nome da autoridade.' });
      nudgeRequiredField('#aut-name');
      return;
    }

    setSavingEntry(true);
    setNotice(null);
    try {
      await saveAutoridadeEntry({
        actor,
        entry: {
          id: editingDraft.id,
          category: resolvedCategory,
          rank: editingDraft.rank.trim(),
          name: editingDraft.name.trim(),
          role: editingDraft.role.trim(),
          order: editingDraft.order,
        },
        currentConfig: activeConfig,
        currentVisibleEntries: allEntries,
        isCloudInitialized,
      });
      setSavingEntry(false);
      triggerEntrySavedPulse();
      window.setTimeout(() => {
        setEditingDraft(null);
      }, 520);
    } catch (err) {
      setSavingEntry(false);
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível salvar a autoridade.',
      });
    }
  };

  const handleDeleteEntry = async () => {
    if (!editingDraft?.id || !actor.uid) return;
    const target = allEntries.find((item) => item.id === editingDraft.id);
    if (!target) return;

    setSavingEntry(true);
    setNotice(null);
    try {
      await deleteAutoridadeEntry({
        actor,
        entry: target,
        currentConfig: activeConfig,
        currentVisibleEntries: allEntries,
        isCloudInitialized,
      });
      showUndo({
        message: `${target.name} removido da lista.`,
        onUndo: async () => {
          await saveAutoridadeEntry({
            actor,
            entry: {
              id: target.id,
              category: target.category,
              rank: target.rank,
              name: target.name,
              role: target.role,
              order: target.order,
            },
            currentConfig: activeConfig,
            currentVisibleEntries: allEntries.filter((e) => e.id !== target.id),
            isCloudInitialized: true,
          });
        },
      });
      setEditingDraft(null);
      setConfirmDeleteInModal(false);
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível remover este registro.',
      });
    } finally {
      setSavingEntry(false);
    }
  };

  const openHeaderModal = () => {
    resetHeaderSavedPulse();
    setHeaderTitleDraft(activeConfig.title);
    setHeaderSubtitleDraft(activeConfig.subtitle);
    setHeaderModalOpen(true);
  };

  const handleSaveHeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actor.uid) return;
    if (!headerTitleDraft.trim()) {
      setNotice({ tone: 'error', text: 'Informe o título do documento.' });
      nudgeRequiredField('#aut-header-title');
      return;
    }

    setSavingHeader(true);
    setNotice(null);
    try {
      await saveAutoridadesConfig({
        actor,
        title: headerTitleDraft.trim(),
        subtitle: headerSubtitleDraft.trim(),
        initialized: isCloudInitialized,
      });
      setSavingHeader(false);
      triggerHeaderSavedPulse();
      window.setTimeout(() => {
        setHeaderModalOpen(false);
      }, 520);
    } catch (err) {
      setSavingHeader(false);
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar o cabeçalho.',
      });
    }
  };

  const handleResetDefaults = async () => {
    if (!actor.uid) return;
    setResetting(true);
    setNotice(null);
    try {
      await resetAutoridadesToDefaults({
        actor,
        existingCloudEntries: cloudEntries || [],
      });
      setConfirmReset(false);
      setSearchTerm('');
      setSelectedCategory('all');
      setNotice({
        tone: 'success',
        text: `Lista original restaurada (${DEFAULT_AUTORIDADES_ENTRIES.length} autoridades).`,
      });
    } catch (err) {
      setNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível restaurar a lista original.',
      });
    } finally {
      setResetting(false);
    }
  };

  let screenRowCounter = 0;
  let printRowCounter = 0;

  return (
    <>
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 12mm 10mm;
          }
          body {
            background: #ffffff !important;
            color: #111111 !important;
          }
          .autoridades-print-sheet {
            display: block !important;
            width: 100% !important;
            background: #ffffff !important;
            color: #111111 !important;
          }
          .autoridades-print-sheet table {
            width: 100% !important;
            border-collapse: collapse !important;
            font-family: Arial, Helvetica, sans-serif !important;
            font-size: 8.2pt !important;
          }
          .autoridades-print-sheet thead {
            display: table-header-group !important;
          }
          .autoridades-print-sheet tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .autoridades-print-sheet th,
          .autoridades-print-sheet td {
            border: 0.6pt solid #9ca8a1 !important;
            padding: 3.5pt 5pt !important;
            text-align: left !important;
            vertical-align: top !important;
          }
          .autoridades-print-cat {
            background: #2d5a43 !important;
            color: #ffffff !important;
            font-weight: 700 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .autoridades-print-th {
            background: #ebf1ed !important;
            color: #183024 !important;
            font-weight: 700 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* ==================== INTERACTIVE SCREEN VIEW ==================== */}
      <ElasticScrollContainer className="workspace-scroll-pane no-print flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden">
        <motion.main
          key="doc-autoridades"
          variants={fadeSlideVariants}
          initial={false}
          animate="animate"
          transition={UI_TRANSITION}
          className="max-w-6xl w-full mx-auto px-3 py-3.5 sm:p-6 pb-24 sm:pb-6 space-y-4 sm:space-y-5 box-border"
        >
          {/* Top Document Bar */}
          <div className="metal-surface rounded-xl p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 w-full min-w-0 overflow-hidden">
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3.5 lg:gap-4 min-w-0">
              {/* Navigation + Title Block */}
              <div className="flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 sm:contents">
                  <button
                    type="button"
                    onClick={onBackToFolder}
                    title="Voltar para Documentos"
                    className="siscom-btn siscom-btn-secondary siscom-btn-sm shrink-0 whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 text-[#83B499] shrink-0" />
                    <span>Pasta</span>
                  </button>
                </div>

                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-[15px] sm:text-lg font-semibold text-[#E8EEEA] leading-snug break-words min-w-0">
                    {activeConfig.title}
                  </h2>
                  {activeConfig.subtitle && (
                    <p className="text-xs text-[#98A89F] mt-0.5 leading-relaxed break-words">
                      {activeConfig.subtitle}
                    </p>
                  )}
                  <p className="text-xs text-[#83B499] font-mono tabular-nums mt-1.5">
                    {hasActiveFilter
                      ? `${filteredEntries.length} de ${allEntries.length} autoridades`
                      : `${allEntries.length} autoridades`}
                    {' · '}
                    {groupedEntries.length} {groupedEntries.length === 1 ? 'grupo' : 'grupos'}
                  </p>
                </div>
              </div>

              {/* Rule 9 (Hick's Law): 2 primary actions visible + discreet overflow menu */}
              <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openNewEntryModal}
                  className="siscom-btn siscom-btn-primary flex-1 sm:flex-initial text-xs justify-center whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Adicionar autoridade</span>
                </button>

                {!confirmReset ? (
                  <>
                    <SiscomProgressButton
                      type="button"
                      actionKind="pdf"
                      loading={exportingPdf}
                      disabled={sharingPdf}
                      onClick={() => handleExportPdf('download')}
                      icon={<Download className="w-3.5 h-3.5 text-[#83B499] shrink-0" />}
                      label="PDF"
                      loadingLabel="Gerando..."
                      doneLabel="PDF pronto"
                      className="siscom-btn siscom-btn-secondary text-xs justify-center whitespace-nowrap"
                    />

                    <SiscomProgressButton
                      type="button"
                      actionKind="export"
                      loading={sharingPdf}
                      disabled={exportingPdf}
                      onClick={() => handleExportPdf('share')}
                      icon={<Share2 className="w-3.5 h-3.5 shrink-0" />}
                      label="Compartilhar"
                      loadingLabel="Abrindo..."
                      doneLabel="Pronto"
                      className="siscom-btn siscom-btn-gold text-xs justify-center whitespace-nowrap"
                    />

                    <SiscomActionMenu
                      ariaLabel="Mais opções da lista de Autoridades"
                      items={[
                        {
                          id: 'print',
                          label: 'Imprimir lista A4',
                          icon: <Printer className="w-3.5 h-3.5 text-[#83B499]" />,
                          onSelect: () => window.print(),
                        },
                        {
                          id: 'edit-header',
                          label: 'Editar título e subtítulo',
                          icon: <Edit3 className="w-3.5 h-3.5 text-[#E5C17B]" />,
                          onSelect: openHeaderModal,
                        },
                        {
                          id: 'reset',
                          label: 'Restaurar lista original',
                          icon: <RotateCcw className="w-3.5 h-3.5" />,
                          tone: 'danger',
                          dividerBefore: true,
                          holdToConfirm: true,
                          holdDurationMs: 1100,
                          onSelect: () => void handleResetDefaults(),
                        },
                      ]}
                    />
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 bg-red-950/55 border border-red-400/35 rounded-lg px-3 py-1.5 w-full sm:w-auto">
                    <span className="text-[11px] text-red-100">
                      Restaurar 96 originais?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <SiscomHoldConfirmButton
                        onConfirm={() => void handleResetDefaults()}
                        disabled={resetting}
                        holdDurationMs={1100}
                        label={resetting ? 'Restaurando...' : 'Segure p/ restaurar'}
                        holdingLabel="Solte p/ cancelar"
                        className="siscom-btn siscom-btn-danger !min-h-[34px] !px-2.5 text-[11px]"
                      />
                      <button
                        type="button"
                        disabled={resetting}
                        onClick={() => setConfirmReset(false)}
                        className="min-h-[34px] px-2 rounded-md text-red-200 hover:bg-white/10 text-[11px] cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Search & Category Filter Row */}
            <div className="pt-3.5 border-t border-white/[0.07] grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 items-center min-w-0">
              <div className="lg:col-span-6 min-w-0 relative">
                <Search className="w-4 h-4 text-[#83B499] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  enterKeyHint="search"
                  placeholder="Pesquisar por nome, função, posto ou órgão..."
                  aria-label="Pesquisar autoridades"
                  className="siscom-input w-full min-w-0 min-h-[40px] sm:min-h-[42px] pl-10 pr-9 text-sm"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Limpar busca"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="lg:col-span-3 min-w-0">
                <SiscomSegmentedTabs
                  layoutId="autoridades-search-scope"
                  ariaLabel="Escopo da busca de autoridades"
                  value={searchScope}
                  onChange={setSearchScope}
                  options={[
                    { value: 'all', label: 'Todos' },
                    { value: 'name', label: 'Nome' },
                    { value: 'role', label: 'Função' },
                    { value: 'rank', label: 'Posto' },
                  ]}
                />
              </div>

              <div className="lg:col-span-3 min-w-0">
                <select
                  aria-label="Filtrar por categoria"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="siscom-input w-full min-w-0 max-w-full min-h-[40px] sm:min-h-[42px] px-3 text-xs truncate"
                >
                  <option value="all">Todas as categorias ({allEntries.length})</option>
                  {activeCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat} ({categoryCounts.get(cat) || 0})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeCategories.length > 1 && (
              <HorizontalFadeStrip
                ariaLabel="Atalho de categorias"
                fadeFromClass="from-[#101A15]"
                innerClassName="gap-1.5 pt-2.5 mt-2.5 border-t border-white/[0.06]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedCategory('all')}
                  className={`shrink-0 min-h-[32px] px-2.5 rounded-lg text-[11.5px] font-medium border transition-colors cursor-pointer ${
                    selectedCategory === 'all'
                      ? 'bg-[#2D5A43]/80 border-[#83B499]/55 text-white'
                      : 'bg-black/25 border-white/[0.09] text-[#A2B3AA] hover:text-white hover:border-white/20'
                  }`}
                >
                  Todas ({allEntries.length})
                </button>
                {activeCategories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`shrink-0 min-h-[32px] px-2.5 rounded-lg text-[11.5px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#2D5A43]/80 border-[#83B499]/55 text-white'
                          : 'bg-black/25 border-white/[0.09] text-[#A2B3AA] hover:text-white hover:border-white/20'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </HorizontalFadeStrip>
            )}
          </div>

          <AnimatePresence>
            {loadError && (
              <SiscomAlert tone="error" onDismiss={() => setLoadError(null)}>
                {loadError}
              </SiscomAlert>
            )}
            {notice && (
              <SiscomAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
                {notice.text}
              </SiscomAlert>
            )}
          </AnimatePresence>

          {/* Directory Table / Empty State */}
          <SiscomLoadReveal
            loading={loadingAutoridades}
            rows={7}
            variant="table"
            skeletonClassName="metal-surface rounded-xl p-4 sm:p-5"
          >
          {groupedEntries.length === 0 ? (
            <div className="metal-surface rounded-xl p-8 sm:p-10 text-center space-y-3">
              <p className="font-display text-base font-medium text-[#E8EEEA]">
                Nenhuma autoridade encontrada
              </p>
              <p className="text-xs text-[#98A89F] max-w-md mx-auto">
                Ajuste os termos de pesquisa ou limpe os filtros para visualizar a lista completa, ou adicione uma nova autoridade.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchTerm('');
                      setSelectedCategory('all');
                      setSearchScope('all');
                    }}
                    className="siscom-btn siscom-btn-secondary min-h-[40px] px-4 text-xs"
                  >
                    Limpar filtros
                  </button>
                )}
                <button
                  type="button"
                  onClick={openNewEntryModal}
                  className="siscom-btn siscom-btn-primary min-h-[40px] px-4 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar autoridade</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 sm:space-y-5 w-full min-w-0">
              {groupedEntries.map((group) => (
                <section
                  key={group.category}
                  className="metal-surface rounded-xl overflow-hidden w-full min-w-0"
                >
                  {/* Group Heading */}
                  <div className="px-3.5 sm:px-5 py-2.5 sm:py-3 bg-white/[0.05] border-b border-white/[0.1] flex items-center justify-between gap-3 min-w-0">
                    <h3 className="font-display text-[13.5px] sm:text-[15px] font-semibold text-[#E8EEEA] leading-snug break-words min-w-0">
                      {group.category}
                    </h3>
                    <span className="font-mono tabular-nums text-[11px] sm:text-xs text-[#83B499] shrink-0 whitespace-nowrap">
                      {group.entries.length}{' '}
                      {group.entries.length === 1 ? 'registro' : 'registros'}
                    </span>
                  </div>

                  {/* Desktop High-Density Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-white/[0.07] text-[11px] font-medium text-[#8FA89B] bg-black/15">
                          <th className="py-2.5 pl-5 pr-2 w-12 font-mono tabular-nums">Nº</th>
                          <th className="py-2.5 px-3 w-[23%]">Posto / Graduação / Cargo</th>
                          <th className="py-2.5 px-3 w-[30%]">Nome</th>
                          <th className="py-2.5 px-3">Função</th>
                          <th className="py-2.5 pl-2 pr-5 w-24 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06] text-[13px]">
                        {group.entries.map((entry) => {
                          screenRowCounter += 1;
                          const copyLine = [
                            [entry.rank, entry.name].filter(Boolean).join(' '),
                            entry.role,
                          ]
                            .filter(Boolean)
                            .join(' — ');
                          return (
                            <tr
                              key={entry.id}
                              onClick={() => openEditEntryModal(entry)}
                              className="group hover:bg-[#2D5A43]/18 transition-colors cursor-pointer"
                            >
                              <td className="py-3 pl-5 pr-2 font-mono tabular-nums text-xs text-[#7F978B] align-top">
                                {screenRowCounter}
                              </td>
                              <td className="py-3 px-3 text-[#C8D5CE] align-top leading-snug">
                                {highlightMatch(entry.rank || '—', searchScope === 'name' || searchScope === 'role' ? '' : searchTerm)}
                              </td>
                              <td className="py-3 px-3 font-medium text-[#EEF3F0] align-top leading-snug">
                                {highlightMatch(entry.name, searchScope === 'role' || searchScope === 'rank' ? '' : searchTerm)}
                              </td>
                              <td className="py-3 px-3 text-[#B6C5BD] align-top leading-snug">
                                {highlightMatch(entry.role || '—', searchScope === 'name' || searchScope === 'rank' ? '' : searchTerm)}
                              </td>
                              <td className="py-2.5 pl-2 pr-5 text-right align-top">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <SiscomCopyButton
                                    iconOnly
                                    text={copyLine}
                                    title={`Copiar dados de ${entry.name}`}
                                    aria-label={`Copiar dados de ${entry.name}`}
                                    className="!min-h-[32px] !min-w-[32px] !w-8 !h-8 !border-transparent hover:!bg-white/[0.07]"
                                  />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEditEntryModal(entry);
                                    }}
                                    aria-label={`Editar ${entry.name}`}
                                    title="Editar registro"
                                    className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg text-[#83B499] hover:text-[#E5C17B] hover:bg-white/[0.07] transition-colors cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Compact Stacked List */}
                  <div className="md:hidden divide-y divide-white/[0.07]">
                    {group.entries.map((entry) => {
                      const copyLine = [
                        [entry.rank, entry.name].filter(Boolean).join(' '),
                        entry.role,
                      ]
                        .filter(Boolean)
                        .join(' — ');
                      return (
                        <div
                          key={entry.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => openEditEntryModal(entry)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openEditEntryModal(entry);
                            }
                          }}
                          className="w-full text-left px-3.5 py-3 space-y-1 hover:bg-[#2D5A43]/18 active:bg-[#2D5A43]/28 transition-colors cursor-pointer block min-w-0"
                        >
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <span className="text-[11.5px] font-medium text-[#83B499] leading-snug break-words min-w-0 flex-1 pt-0.5">
                              {highlightMatch(entry.rank || 'Sem posto/cargo', searchScope === 'name' || searchScope === 'role' ? '' : searchTerm)}
                            </span>
                            <div className="flex items-center gap-1 shrink-0 -my-1 -mr-1">
                              <SiscomCopyButton
                                iconOnly
                                text={copyLine}
                                title={`Copiar dados de ${entry.name}`}
                                aria-label={`Copiar dados de ${entry.name}`}
                                className="!min-h-[34px] !min-w-[34px] !w-[34px] !h-[34px] !border-transparent"
                              />
                              <span
                                aria-hidden="true"
                                className="w-7 h-7 inline-flex items-center justify-center text-[#7F978B]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </div>
                          <p className="text-[13.5px] font-semibold text-[#EEF3F0] leading-snug break-words">
                            {highlightMatch(entry.name, searchScope === 'role' || searchScope === 'rank' ? '' : searchTerm)}
                          </p>
                          {entry.role && (
                            <p className="text-xs text-[#B6C5BD] leading-relaxed break-words">
                              {highlightMatch(entry.role, searchScope === 'name' || searchScope === 'rank' ? '' : searchTerm)}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
          </SiscomLoadReveal>
        </motion.main>
      </ElasticScrollContainer>

      {/* Rule 8: Mobile Thumb-Zone Bottom CTA Bar */}
      <div className="siscom-mobile-bottom-cta no-print sm:hidden">
        <button
          type="button"
          onClick={openNewEntryModal}
          className="siscom-btn siscom-btn-primary flex-1 text-xs"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Adicionar autoridade</span>
        </button>
        <SiscomProgressButton
          type="button"
          actionKind="pdf"
          loading={exportingPdf}
          disabled={sharingPdf}
          onClick={() => handleExportPdf('download')}
          icon={<Download className="w-4 h-4 text-[#83B499] shrink-0" />}
          label="PDF"
          loadingLabel="PDF..."
          doneLabel="Pronto"
          className="siscom-btn siscom-btn-secondary shrink-0 text-xs"
        />
        <SiscomProgressButton
          type="button"
          actionKind="export"
          loading={sharingPdf}
          disabled={exportingPdf}
          onClick={() => handleExportPdf('share')}
          aria-label="Compartilhar PDF"
          icon={<Share2 className="w-4 h-4 shrink-0" />}
          label="Compartilhar"
          loadingLabel="Abrindo..."
          doneLabel="Pronto"
          className="siscom-btn siscom-btn-gold shrink-0 text-xs"
        />
      </div>

      {/* ==================== CLEAN A4 PRINT SHEET ==================== */}
      <div className="hidden print:block autoridades-print-sheet">
        <div className="mb-3 pb-2 border-b-2 border-[#2D5A43] text-center">
          <h1 className="text-base font-bold tracking-tight text-black">
            {activeConfig.title}
          </h1>
          {activeConfig.subtitle && (
            <p className="text-[10pt] text-[#33443b] mt-0.5">{activeConfig.subtitle}</p>
          )}
          <p className="text-[8pt] text-[#4c5b53] mt-1">
            Total exibido: {filteredEntries.length} autoridade(s)
            {filterSummaryText ? ` · ${filterSummaryText}` : ''}
            {` · Emitido em ${new Date().toLocaleDateString('pt-BR')}`}
          </p>
        </div>

        <table>
          <thead>
            <tr>
              <th className="autoridades-print-th" style={{ width: '6%' }}>
                Nº
              </th>
              <th className="autoridades-print-th" style={{ width: '24%' }}>
                Posto / Graduação / Cargo
              </th>
              <th className="autoridades-print-th" style={{ width: '32%' }}>
                Nome
              </th>
              <th className="autoridades-print-th" style={{ width: '38%' }}>
                Função
              </th>
            </tr>
          </thead>
          <tbody>
            {groupedEntries.map((group) => (
              <React.Fragment key={group.category}>
                <tr>
                  <td colSpan={4} className="autoridades-print-cat">
                    {group.category.toUpperCase()} ({group.entries.length})
                  </td>
                </tr>
                {group.entries.map((entry) => {
                  printRowCounter += 1;
                  return (
                    <tr key={entry.id}>
                      <td style={{ textAlign: 'center' }}>{printRowCounter}</td>
                      <td>{entry.rank || '—'}</td>
                      <td style={{ fontWeight: 700 }}>{entry.name}</td>
                      <td>{entry.role || '—'}</td>
                    </tr>
                  );
                })}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* ==================== ADD / EDIT AUTHORITY MODAL (Rule 1 + Rule 6) ==================== */}
      <SiscomModal
        open={Boolean(editingDraft)}
        onClose={savingEntry ? undefined : () => setEditingDraft(null)}
        dismissible={!savingEntry}
        title={editingDraft?.id ? 'Editar autoridade' : 'Adicionar autoridade'}
        maxWidthClass="max-w-lg"
      >
        {editingDraft && (
          <form onSubmit={handleSaveEntry} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="aut-rank" className="siscom-field-label">
                Posto / Graduação / Cargo
              </label>
              <input
                id="aut-rank"
                type="text"
                maxLength={AUTORIDADES_LIMITS.RANK_MAX}
                value={editingDraft.rank}
                onChange={(e) => {
                  const nextRank = e.target.value;
                  setEditingDraft((prev) => {
                    if (!prev) return null;
                    if (!prev.id && !prev.categoryManuallyChosen) {
                      const inferred = inferAutoridadeCategoryFromRank(nextRank, {
                        includeSecurityForces: true,
                      });
                      if (inferred) {
                        return { ...prev, rank: nextRank, category: inferred };
                      }
                    }
                    return { ...prev, rank: nextRank };
                  });
                }}
                placeholder="Ex.: General de Brigada, Major, Capitão, Coronel PM, Juiz Federal..."
                className="siscom-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="aut-category" className="siscom-field-label">
                Grupo / Categoria
              </label>
              <select
                id="aut-category"
                value={editingDraft.category}
                onChange={(e) =>
                  setEditingDraft((prev) =>
                    prev
                      ? {
                          ...prev,
                          category: e.target.value,
                          categoryManuallyChosen: true,
                        }
                      : null
                  )
                }
                className="siscom-input w-full min-h-[42px] px-3 text-sm"
              >
                {modalCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                    {!categoryCounts.has(cat) ? ' (nova seção)' : ''}
                  </option>
                ))}
                <option value={CUSTOM_CATEGORY_SENTINEL}>
                  + Outra categoria personalizada...
                </option>
              </select>
              {editingDraft.category !== CUSTOM_CATEGORY_SENTINEL &&
                !categoryCounts.has(editingDraft.category) && (
                  <p className="text-[11px] text-[#83B499] leading-snug">
                    A seção &ldquo;{editingDraft.category}&rdquo; será criada automaticamente na ordem hierárquica ao salvar.
                  </p>
                )}
              {editingDraft.id &&
                inferredRankCategory &&
                editingDraft.category !== inferredRankCategory && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditingDraft((prev) =>
                        prev
                          ? {
                              ...prev,
                              category: inferredRankCategory,
                              categoryManuallyChosen: true,
                            }
                          : null
                      )
                    }
                    className="text-[11px] text-[#E5C17B] hover:text-[#F5DFB0] underline underline-offset-2 cursor-pointer"
                  >
                    Mover para a seção do posto ({inferredRankCategory})
                  </button>
                )}
            </div>

            {editingDraft.category === CUSTOM_CATEGORY_SENTINEL && (
              <div className="space-y-1.5">
                <label htmlFor="aut-custom-category" className="siscom-field-label">
                  Nome da nova categoria
                </label>
                <input
                  id="aut-custom-category"
                  type="text"
                  required
                  maxLength={AUTORIDADES_LIMITS.CATEGORY_MAX}
                  value={editingDraft.customCategory}
                  onChange={(e) =>
                    setEditingDraft((prev) =>
                      prev ? { ...prev, customCategory: e.target.value } : null
                    )
                  }
                  placeholder="Ex.: Majores, Capitães, Autoridades Municipais"
                  className="siscom-input w-full min-h-[42px] px-3 text-sm"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="aut-name" className="siscom-field-label">
                Nome completo
              </label>
              <input
                id="aut-name"
                type="text"
                required
                autoFocus
                maxLength={AUTORIDADES_LIMITS.NAME_MAX}
                value={editingDraft.name}
                onChange={(e) =>
                  setEditingDraft((prev) =>
                    prev ? { ...prev, name: e.target.value } : null
                  )
                }
                placeholder="Ex.: PEDRO CELSO COELHO MONTENEGRO"
                className="siscom-input w-full min-h-[42px] px-3 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="aut-role" className="siscom-field-label">
                Função / Comando / Órgão
              </label>
              <textarea
                id="aut-role"
                rows={3}
                maxLength={AUTORIDADES_LIMITS.ROLE_MAX}
                value={editingDraft.role}
                onChange={(e) =>
                  setEditingDraft((prev) =>
                    prev ? { ...prev, role: e.target.value } : null
                  )
                }
                placeholder="Ex.: Comandante Militar do Leste"
                className="siscom-input w-full px-3 py-2.5 text-sm resize-y"
              />
            </div>

            <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
              <div>
                {editingDraft.id && (
                  <SiscomHoldConfirmButton
                    disabled={savingEntry}
                    onConfirm={() => void handleDeleteEntry()}
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    label="Segure para excluir"
                    holdingLabel="Excluindo..."
                    className="siscom-btn siscom-btn-danger text-xs"
                  />
                )}
              </div>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  disabled={savingEntry}
                  onClick={() => setEditingDraft(null)}
                  className="siscom-btn siscom-btn-secondary text-xs"
                >
                  Cancelar
                </button>
                <SiscomPulseButton
                  type="submit"
                  loading={savingEntry}
                  confirmed={entrySavedPulse}
                  icon={<Save className="w-3.5 h-3.5" />}
                  label="Salvar"
                  loadingLabel="Salvando..."
                  confirmedLabel="Salvo"
                  className="siscom-btn siscom-btn-primary text-xs"
                />
              </div>
            </div>
          </form>
        )}
      </SiscomModal>

      {/* ==================== EDIT HEADER MODAL (Rule 1 + Rule 6) ==================== */}
      <SiscomModal
        open={headerModalOpen}
        onClose={savingHeader ? undefined : () => setHeaderModalOpen(false)}
        dismissible={!savingHeader}
        title="Editar cabeçalho do documento"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveHeader} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="aut-header-title" className="siscom-field-label">
              Título
            </label>
            <input
              id="aut-header-title"
              type="text"
              required
              autoFocus
              maxLength={AUTORIDADES_LIMITS.TITLE_MAX}
              value={headerTitleDraft}
              onChange={(e) => setHeaderTitleDraft(e.target.value)}
              className="siscom-input w-full min-h-[42px] px-3 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="aut-header-subtitle" className="siscom-field-label">
              Subtítulo (opcional)
            </label>
            <input
              id="aut-header-subtitle"
              type="text"
              maxLength={AUTORIDADES_LIMITS.SUBTITLE_MAX}
              value={headerSubtitleDraft}
              onChange={(e) => setHeaderSubtitleDraft(e.target.value)}
              className="siscom-input w-full min-h-[42px] px-3 text-sm"
            />
          </div>

          <div className="pt-2 border-t border-white/[0.08] flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={savingHeader}
              onClick={() => setHeaderModalOpen(false)}
              className="siscom-btn siscom-btn-secondary text-xs"
            >
              Cancelar
            </button>
            <SiscomPulseButton
              type="submit"
              loading={savingHeader}
              confirmed={headerSavedPulse}
              icon={<Save className="w-3.5 h-3.5" />}
              label="Salvar"
              loadingLabel="Salvando..."
              confirmedLabel="Salvo"
              className="siscom-btn siscom-btn-primary text-xs"
            />
          </div>
        </form>
      </SiscomModal>
    </>
  );
};
