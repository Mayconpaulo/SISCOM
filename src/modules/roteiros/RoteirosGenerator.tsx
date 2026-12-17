import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bold,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardPaste,
  Eraser,
  FileDown,
  FilePlus2,
  FileText,
  FileUp,
  FolderOpen,
  Highlighter,
  Italic,
  Loader2,
  Palette,
  Plus,
  Printer,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { logActivity } from '../../core/audit/activityLogger';
import { useAuth } from '../../core/auth/AuthContext';
import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
import { ModuleArchivePanel } from '../../shared/ModuleArchivePanel';
import { ModuleArchiveDoc } from '../../shared/moduleArchiveService';
import {
  TabletWorkspaceDrawer,
  WorkspaceSplitLayout,
  useTabletCanvasBounds,
} from '../../shared/WorkspaceSplitLayout';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonIconButton,
  TabletRibbonRow,
  TabletRibbonSegment,
} from '../../shared/TabletRibbonPrimitives';
import { useTabletPortrait } from '../../shared/useTabletPortrait';
import {
  SiscomAlert,
  SiscomElasticSwitch,
  SiscomHoldConfirmButton,
  SiscomPreviewSheetTransition,
  SiscomProgressButton,
  SiscomSectionHeader,
  SiscomSegmentedTabs,
  ZoomablePreviewFrame,
} from '../../shared/ui';
import { useUndoToast } from '../../shared/UndoToastContext';
import {
  sanitizeAlteracaoHtml,
  sanitizeCssFontFamily,
  sanitizeCssFontSizePt,
  sanitizeCssLineHeight,
} from '../../shared/htmlSanitizer';
import {
  AniversarianteEntry,
  ApresentacaoChild,
  ApresentacaoMilitary,
  CEREMONY_META,
  CeremonyKind,
  DespedidaMilitary,
  LOCAL_PRESETS,
  MONTHS_PT,
  MilitaryGender,
  PaginatedBoxSlice,
  PaginatedRoteiroPage,
  PromocaoBulletinBlock,
  PromocaoMilitary,
  RANK_SUGGESTIONS,
  ROTEIRO_STORAGE_KEY,
  RoteiroDocumentState,
  SavedRoteiroTemplate,
  buildAutoPromocaoBulletinText,
  buildDefaultRoteiroTitle,
  buildLogicalRoteiroBoxes,
  createDefaultRoteiroState,
  createRoteiroId,
  getEffectiveRoteiroTitle,
  inferPersonGenderFromName,
  paginateRoteiroBoxesToA4Pages,
  parseBulkAniversariantesText,
  shouldShowExternalPage1Title,
} from './roteirosTypes';
import { exportRoteiroToWordDoc } from './roteirosExport';
import { CommanderCardsStage } from './CommanderCardsStage';
import {
  COMMANDER_CEREMONY_META,
  COMMANDER_FONT_SIZE_CONFIG,
  CommanderCeremonyKind,
  CommanderFontSizePreset,
  buildCommanderCardDocument,
  exportCommanderCardToWordDoc,
  paginateCommanderCardToA4Pages,
} from './commanderCardBuilder';
import {
  ROTEIRO_PROMOCAO_IMPORT_ACCEPT,
  extractRoteiroPromocaoFromFile,
} from './roteiroPromocaoImporter';
import {
  ROTEIRO_ANIVERSARIANTES_IMPORT_ACCEPT,
  extractAniversariantesFromFile,
  sortAniversariantesByHierarchy,
} from './roteiroAniversariantesImporter';
import { ApresentacaoFormsPicker } from './ApresentacaoFormsPicker';
import {
  FormApresentacaoSubmission,
  normalizeMilitaryFullNameKey,
} from './apresentacaoFormsService';
import { organizeCoursesAndInternshipsByYearDetailed } from './coursesOrganizer';
import {
  RoteiroCeremonyStandard,
  applyStandardToRoteiroState,
  getRoteiroStandardKey,
  getRoteiroStandardLabel,
  resetRoteiroStandardToFactory,
  saveRoteiroStandardSnapshot,
  subscribeRoteiroStandards,
  updateRoteiroStandardInPlace,
} from './roteiroStandardsService';

type RoteiroViewMode = 'cerimonial' | 'comandante';
type LeftTab = 'abertura' | 'solenidades' | 'fecho' | 'salvos';
type CommanderLeftTab = 'dados' | 'salvos';
type TabletDrawerKind =
  | 'abertura'
  | 'solenidades'
  | 'fecho'
  | 'salvos'
  | 'estilo'
  | 'comandante_dados'
  | null;

const COMMANDER_CEREMONY_KINDS: readonly CommanderCeremonyKind[] = [
  'apresentacao',
  'despedida',
  'promocao',
];

const ALL_CEREMONY_KINDS: readonly CeremonyKind[] = [
  'aniversariantes',
  'apresentacao',
  'despedida',
  'promocao',
];

const FONT_OPTIONS = ['Arial', 'Calibri', 'Times New Roman', 'Georgia', 'Courier New'] as const;
const SIZE_OPTIONS = ['10pt', '11pt', '12pt', '13pt', '14pt', '16pt'] as const;
const LINE_HEIGHT_OPTIONS = ['1.35', '1.5', '1.65', '1.8', '2.0'] as const;
const ZOOM_OPTIONS = [70, 85, 100, 115, 130] as const;

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;

interface EditableRoteiroBoxProps {
  slice: PaginatedBoxSlice;
  borderWidthPx: number;
  fontFamily: string;
  fontSizePt: string;
  lineHeight: string;
  uppercaseMode: boolean;
  isSelected: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  registerEl: (sliceKey: string, el: HTMLDivElement | null) => void;
  onSelect: (boxId: string, sliceKey: string) => void;
  onCommitSliceEdit: (boxId: string) => void;
  onRestoreAuto: (boxId: string) => void;
  onMoveBox: (boxId: string, direction: -1 | 1) => void;
}

const EditableRoteiroBox: React.FC<EditableRoteiroBoxProps> = React.memo(
  ({
    slice,
    borderWidthPx,
    fontFamily,
    fontSizePt,
    lineHeight,
    uppercaseMode,
    isSelected,
    canMoveUp,
    canMoveDown,
    registerEl,
    onSelect,
    onCommitSliceEdit,
    onRestoreAuto,
    onMoveBox,
  }) => {
    const innerRef = useRef<HTMLDivElement | null>(null);
    const isFocusedRef = useRef(false);

    useEffect(() => {
      const el = innerRef.current;
      if (!el) return;
      if (isFocusedRef.current) return;
      if (el.innerHTML !== slice.html) {
        el.innerHTML = slice.html;
      }
    }, [slice.html]);

    const setRefs = useCallback(
      (node: HTMLDivElement | null) => {
        innerRef.current = node;
        registerEl(slice.sliceKey, node);
      },
      [registerEl, slice.sliceKey]
    );

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const text = e.clipboardData.getData('text/plain');
      if (!text) return;
      document.execCommand('insertText', false, text);
    };

    return (
      <div
        className={`roteiro-box-wrapper group relative transition-shadow ${
          isSelected ? 'ring-2 ring-[#3B7A57]/45 ring-offset-2 ring-offset-white' : ''
        }`}
        style={{
          border: `${borderWidthPx}px solid #000000`,
          padding: '11px 15px',
          marginBottom: '20px',
          backgroundColor: '#ffffff',
        }}
      >
        {/* Non-printing helper bar on hover/selection */}
        <div
          className={`no-print absolute -top-6 right-0 flex items-center gap-1 transition-opacity ${
            isSelected || slice.isManualOverride
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100'
          }`}
        >
          <span className="px-2 py-0.5 rounded bg-[#111B16]/90 text-[10px] font-medium text-[#D8E5DD] border border-white/15 shadow-sm select-none">
            {slice.label}
            {slice.isManualOverride ? ' • Editado na folha' : ''}
          </span>
          {slice.partIndex === 0 && (canMoveUp || canMoveDown) && (
            <div className="inline-flex items-center rounded bg-[#111B16]/90 border border-white/15 shadow-sm overflow-hidden">
              <button
                type="button"
                disabled={!canMoveUp}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onMoveBox(slice.boxId, -1)}
                title="Mover quadrado para cima"
                className="px-1.5 py-0.5 text-[#D8E5DD] hover:bg-white/15 disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onMoveBox(slice.boxId, 1)}
                title="Mover quadrado para baixo"
                className="px-1.5 py-0.5 text-[#D8E5DD] hover:bg-white/15 disabled:opacity-30 cursor-pointer border-l border-white/10"
              >
                <ArrowDown className="w-2.5 h-2.5" />
              </button>
            </div>
          )}
          {slice.isManualOverride && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onRestoreAuto(slice.boxId)}
              title="Restaurar texto automático gerado pelos campos"
              className="px-2 py-0.5 rounded bg-amber-950/90 hover:bg-amber-900 text-[10px] font-medium text-amber-200 border border-amber-400/35 inline-flex items-center gap-1 cursor-pointer shadow-sm"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              Restaurar
            </button>
          )}
        </div>

        <div
          ref={setRefs}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          lang="pt-BR"
          onFocus={() => {
            isFocusedRef.current = true;
            onSelect(slice.boxId, slice.sliceKey);
          }}
          onClick={() => onSelect(slice.boxId, slice.sliceKey)}
          onBlur={() => {
            isFocusedRef.current = false;
            onCommitSliceEdit(slice.boxId);
          }}
          onPaste={handlePaste}
          className="roteiro-editor outline-none text-black min-h-[26px]"
          style={{
            fontFamily: `${sanitizeCssFontFamily(fontFamily)}, Arial, sans-serif`,
            fontSize: sanitizeCssFontSizePt(fontSizePt),
            lineHeight: sanitizeCssLineHeight(lineHeight),
            textTransform: uppercaseMode ? 'uppercase' : 'none',
            wordBreak: 'break-word',
          }}
        />
      </div>
    );
  }
);

EditableRoteiroBox.displayName = 'EditableRoteiroBox';

export const RoteirosGenerator: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { showUndo } = useUndoToast();
  const userUid = firebaseUser?.uid || null;
  const isTabletPortrait = useTabletPortrait();
  const [state, setState] = useState<RoteiroDocumentState>(() => createDefaultRoteiroState());
  const [vaultHydrated, setVaultHydrated] = useState(false);

  // Per-ceremony updated standards + saved archive doc state
  const [standardsMap, setStandardsMap] = useState<Record<string, RoteiroCeremonyStandard>>({});
  const [savingStandard, setSavingStandard] = useState(false);
  const [activeArchiveMeta, setActiveArchiveMeta] = useState<{
    id: string;
    title: string;
    folderId: string;
  } | null>(null);

  const [viewMode, setViewMode] = useState<RoteiroViewMode>('cerimonial');
  const [commanderCeremonies, setCommanderCeremonies] = useState<CommanderCeremonyKind[]>([
    'apresentacao',
  ]);
  const [commanderLeftTab, setCommanderLeftTab] = useState<CommanderLeftTab>('dados');
  const [commanderFontPreset, setCommanderFontPreset] = useState<CommanderFontSizePreset>('large');
  const [leftTab, setLeftTab] = useState<LeftTab>('abertura');
  const [tabletDrawer, setTabletDrawer] = useState<TabletDrawerKind>(null);
  const [zoomPercent, setZoomPercent] = useState<number>(100);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>('opening');
  const [selectedSliceKey, setSelectedSliceKey] = useState<string | null>('opening__0');
  const [textColor, setTextColor] = useState('#000000');
  const [highlightColor, setHighlightColor] = useState('#fef08a');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Quick-add & file import state for Aniversariantes
  const [newAnivRank, setNewAnivRank] = useState('');
  const [newAnivName, setNewAnivName] = useState('');
  const [showBulkPaste, setShowBulkPaste] = useState(false);
  const [bulkPasteText, setBulkPasteText] = useState('');
  const [anivImporting, setAnivImporting] = useState(false);
  const [anivImportProgress, setAnivImportProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [anivImportError, setAnivImportError] = useState<string | null>(null);
  const [anivImportMode, setAnivImportMode] = useState<'replace' | 'append'>('replace');
  const [anivDragOver, setAnivDragOver] = useState(false);
  const anivFileInputRef = useRef<HTMLInputElement | null>(null);

  // Saved template name input
  const [saveTemplateName, setSaveTemplateName] = useState('');

  // Promoção bulletin/portaria file import state
  const [promocaoImporting, setPromocaoImporting] = useState(false);
  const [promocaoImportProgress, setPromocaoImportProgress] = useState<{
    percent: number;
    label: string;
  } | null>(null);
  const [promocaoImportError, setPromocaoImportError] = useState<string | null>(null);
  const [promocaoImportMode, setPromocaoImportMode] = useState<'replace' | 'append'>('replace');
  const [promocaoDragOver, setPromocaoDragOver] = useState(false);
  const promocaoFileInputRef = useRef<HTMLInputElement | null>(null);

  // Map of sliceKey -> live contentEditable DOM node
  const sliceElMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const titleElRef = useRef<HTMLDivElement | null>(null);
  const titleFocusedRef = useRef(false);

  // Measure live center canvas width so A4 sheets scale proportionally on mobile & narrow screens
  const stagePaneRef = useRef<HTMLDivElement | null>(null);
  const [stageAvailableWidth, setStageAvailableWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(240, window.innerWidth - 28) : A4_WIDTH_PX
  );

  useEffect(() => {
    const measure = () => {
      const pane = stagePaneRef.current;
      if (pane && pane.clientWidth > 0) {
        const style = window.getComputedStyle(pane);
        const padX =
          (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
        const inner = Math.max(220, Math.floor(pane.clientWidth - padX - 8));
        setStageAvailableWidth((prev) => (Math.abs(prev - inner) <= 1 ? prev : inner));
      } else if (typeof window !== 'undefined') {
        const fallback = Math.max(220, Math.floor(window.innerWidth - 28));
        setStageAvailableWidth((prev) => (Math.abs(prev - fallback) <= 1 ? prev : fallback));
      }
    };

    measure();
    const pane = stagePaneRef.current;
    let ro: ResizeObserver | null = null;
    if (pane && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(pane);
    }
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isTabletPortrait]);

  // Hydrate encrypted vault on mount
  useEffect(() => {
    try {
      const raw = getSecureVaultItem(ROTEIRO_STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<RoteiroDocumentState>;
        const defaults = createDefaultRoteiroState();
        setState({
          ...defaults,
          ...saved,
          opening: {
            ...defaults.opening,
            ...(saved.opening || {}),
          },
          enabledCeremonies:
            Array.isArray(saved.enabledCeremonies) && saved.enabledCeremonies.length > 0
              ? saved.enabledCeremonies
              : defaults.enabledCeremonies,
          aniversariantesList: Array.isArray(saved.aniversariantesList)
            ? saved.aniversariantesList
            : defaults.aniversariantesList,
          apresentacaoList: Array.isArray(saved.apresentacaoList)
            ? saved.apresentacaoList.map((item) => {
                const gender: MilitaryGender = item.gender === 'F' ? 'F' : 'M';
                const spouseName = item.spouseName ?? '';
                const children: ApresentacaoChild[] = Array.isArray(item.children)
                  ? item.children.map((c) => ({
                      id: c.id || createRoteiroId('filho'),
                      name: c.name ?? '',
                      gender: c.gender === 'F' ? 'F' : 'M',
                    }))
                  : [];
                return {
                  ...item,
                  gender,
                  birthDate: item.birthDate ?? '',
                  birthCityState: item.birthCityState ?? '',
                  hasSpouse:
                    typeof item.hasSpouse === 'boolean'
                      ? item.hasSpouse
                      : Boolean(spouseName.trim()),
                  spouseGender:
                    item.spouseGender === 'M' || item.spouseGender === 'F'
                      ? item.spouseGender
                      : gender === 'F'
                        ? 'M'
                        : 'F',
                  spouseName,
                  hasChildren:
                    typeof item.hasChildren === 'boolean'
                      ? item.hasChildren
                      : children.length > 0,
                  children,
                  coursesAndInternships: item.coursesAndInternships ?? '',
                };
              })
            : defaults.apresentacaoList,
          despedidaList: Array.isArray(saved.despedidaList)
            ? saved.despedidaList.map((item) => ({
                ...item,
                gender: item.gender === 'F' ? 'F' : 'M',
                readerGender: item.readerGender === 'F' ? 'F' : 'M',
                readerRank: item.readerRank ?? 'TENENTE-CORONEL',
                readerWarName: item.readerWarName ?? 'FERREIRA GOMES',
                readerRole: item.readerRole ?? 'COMANDANTE DO BATALHÃO',
                giftPresenterOverride: item.giftPresenterOverride ?? '',
              }))
            : defaults.despedidaList,
          promocaoHeaderTitle:
            typeof saved.promocaoHeaderTitle === 'string' && saved.promocaoHeaderTitle.trim()
              ? saved.promocaoHeaderTitle
              : defaults.promocaoHeaderTitle,
          promocaoList: Array.isArray(saved.promocaoList)
            ? saved.promocaoList.map((item) => ({
                ...item,
                warName: item.warName ?? '',
              }))
            : defaults.promocaoList,
          promocaoBulletins: Array.isArray(saved.promocaoBulletins)
            ? saved.promocaoBulletins
            : defaults.promocaoBulletins,
          promocaoIncludeReturn:
            typeof saved.promocaoIncludeReturn === 'boolean'
              ? saved.promocaoIncludeReturn
              : defaults.promocaoIncludeReturn,
          customBoxes: Array.isArray(saved.customBoxes) ? saved.customBoxes : [],
          boxOrder: Array.isArray(saved.boxOrder) ? saved.boxOrder : [],
          manualBoxOverrides:
            saved.manualBoxOverrides && typeof saved.manualBoxOverrides === 'object'
              ? saved.manualBoxOverrides
              : {},
          savedTemplates: Array.isArray(saved.savedTemplates) ? saved.savedTemplates : [],
        });
      }
    } catch {
      // Ignore malformed draft
    } finally {
      setVaultHydrated(true);
    }
  }, []);

  // Subscribe to per-ceremony updated standards (Firestore + local encrypted vault)
  useEffect(() => {
    return subscribeRoteiroStandards(userUid, setStandardsMap);
  }, [userUid]);

  // Persist draft to encrypted vault (debounced)
  useEffect(() => {
    if (!vaultHydrated) return;
    const timer = window.setTimeout(() => {
      setSecureVaultItem(ROTEIRO_STORAGE_KEY, JSON.stringify(state));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [state, vaultHydrated]);

  const showStatus = useCallback((msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const logicalBoxes = useMemo(() => buildLogicalRoteiroBoxes(state), [state]);
  const showExternalTopTitle = useMemo(() => shouldShowExternalPage1Title(state), [state]);

  const pages: PaginatedRoteiroPage[] = useMemo(
    () =>
      paginateRoteiroBoxesToA4Pages(
        logicalBoxes,
        state.fontSizePt,
        state.lineHeight,
        showExternalTopTitle
      ),
    [logicalBoxes, state.fontSizePt, state.lineHeight, showExternalTopTitle]
  );

  const effectiveTitle = useMemo(() => getEffectiveRoteiroTitle(state), [state]);
  const defaultTitle = useMemo(() => buildDefaultRoteiroTitle(state), [state]);

  const commanderDoc = useMemo(
    () => buildCommanderCardDocument(state, commanderCeremonies),
    [state, commanderCeremonies]
  );
  const commanderPages = useMemo(
    () => paginateCommanderCardToA4Pages(commanderDoc, commanderFontPreset),
    [commanderDoc, commanderFontPreset]
  );

  const toggleCommanderCeremony = useCallback((kind: CommanderCeremonyKind) => {
    setCommanderCeremonies((prev) => {
      if (prev.includes(kind)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== kind);
      }
      return [...prev, kind];
    });
  }, []);

  const moveCommanderCeremonyOrder = useCallback(
    (kind: CommanderCeremonyKind, direction: -1 | 1) => {
      setCommanderCeremonies((prev) => {
        const idx = prev.indexOf(kind);
        if (idx === -1) return prev;
        const targetIdx = idx + direction;
        if (targetIdx < 0 || targetIdx >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(idx, 1);
        copy.splice(targetIdx, 0, moved);
        return copy;
      });
    },
    []
  );

  const handleSwitchViewMode = useCallback(
    (nextMode: RoteiroViewMode) => {
      setViewMode(nextMode);
      setTabletDrawer(null);
      if (nextMode === 'comandante') {
        const enabledCommander = state.enabledCeremonies.filter(
          (c): c is CommanderCeremonyKind =>
            c === 'apresentacao' || c === 'despedida' || c === 'promocao'
        );
        if (enabledCommander.length > 0) {
          setCommanderCeremonies(enabledCommander);
        }
      }
    },
    [state.enabledCeremonies]
  );

  // Keep editable Page 1 title synced when not actively focused
  useEffect(() => {
    if (!showExternalTopTitle) return;
    const el = titleElRef.current;
    if (!el || titleFocusedRef.current) return;
    if (el.textContent !== effectiveTitle) {
      el.textContent = effectiveTitle;
    }
  }, [effectiveTitle, showExternalTopTitle]);

  const registerSliceEl = useCallback((sliceKey: string, el: HTMLDivElement | null) => {
    if (el) {
      sliceElMapRef.current.set(sliceKey, el);
    } else {
      sliceElMapRef.current.delete(sliceKey);
    }
  }, []);

  const handleSelectBox = useCallback((boxId: string, sliceKey: string) => {
    setSelectedBoxId(boxId);
    setSelectedSliceKey(sliceKey);
  }, []);

  // Merge all slices belonging to boxId (supports multi-page boxes cleanly) and store manual override
  const handleCommitSliceEdit = useCallback(
    (boxId: string) => {
      const boxSlices: PaginatedBoxSlice[] = [];
      pages.forEach((p) => {
        p.slices.forEach((s) => {
          if (s.boxId === boxId) boxSlices.push(s);
        });
      });
      if (boxSlices.length === 0) return;

      boxSlices.sort((a, b) => a.partIndex - b.partIndex);
      const mergedRawHtml = boxSlices
        .map((s) => {
          const domEl = sliceElMapRef.current.get(s.sliceKey);
          return domEl ? domEl.innerHTML : s.html;
        })
        .join('');

      const cleanMerged = sanitizeAlteracaoHtml(mergedRawHtml);
      const targetBox = logicalBoxes.find((b) => b.id === boxId);

      setState((prev) => {
        if (targetBox && cleanMerged === targetBox.autoHtml) {
          if (!(boxId in prev.manualBoxOverrides)) return prev;
          const nextOverrides = { ...prev.manualBoxOverrides };
          delete nextOverrides[boxId];
          return { ...prev, manualBoxOverrides: nextOverrides };
        }
        if (prev.manualBoxOverrides[boxId] === cleanMerged) return prev;
        return {
          ...prev,
          manualBoxOverrides: {
            ...prev.manualBoxOverrides,
            [boxId]: cleanMerged,
          },
        };
      });
    },
    [logicalBoxes, pages]
  );

  const handleRestoreBoxAuto = useCallback(
    (boxId: string) => {
      setState((prev) => {
        if (!(boxId in prev.manualBoxOverrides)) return prev;
        const nextOverrides = { ...prev.manualBoxOverrides };
        delete nextOverrides[boxId];
        return { ...prev, manualBoxOverrides: nextOverrides };
      });
      showStatus('Quadrado restaurado para o texto automático.');
    },
    [showStatus]
  );

  const handleRestoreAllManualOverrides = useCallback(() => {
    const previousOverrides = { ...state.manualBoxOverrides };
    setState((prev) => ({ ...prev, manualBoxOverrides: {} }));
    showStatus('Todos os quadrados restaurados ao modo automático.');
    showUndo({
      message: 'Edições manuais restauradas ao modo automático.',
      onUndo: () => {
        setState((prev) => ({ ...prev, manualBoxOverrides: previousOverrides }));
        showStatus('Edições manuais anteriores restauradas.');
      },
    });
  }, [showStatus, showUndo, state.manualBoxOverrides]);

  // Execute Word formatting command on the currently active editable box
  const execWordCommand = useCallback(
    (command: string, value?: string) => {
      const activeEl = selectedSliceKey ? sliceElMapRef.current.get(selectedSliceKey) : null;
      if (activeEl && document.activeElement !== activeEl) {
        activeEl.focus();
      }
      try {
        document.execCommand(command, false, value);
        if (selectedBoxId) {
          handleCommitSliceEdit(selectedBoxId);
        }
      } catch {
        // Ignore unsupported browser command
      }
    },
    [handleCommitSliceEdit, selectedBoxId, selectedSliceKey]
  );

  const currentStandardKey = useMemo(
    () => getRoteiroStandardKey(state.enabledCeremonies),
    [state.enabledCeremonies]
  );
  const currentStandardLabel = useMemo(
    () => getRoteiroStandardLabel(state.enabledCeremonies),
    [state.enabledCeremonies]
  );
  const activeCustomStandard = standardsMap[currentStandardKey] || null;

  // Move any box up or down in the roteiro order
  const handleMoveBox = useCallback(
    (boxId: string, direction: -1 | 1) => {
      setState((prev) => {
        const currentIds = buildLogicalRoteiroBoxes(prev).map((b) => b.id);
        const idx = currentIds.indexOf(boxId);
        if (idx === -1) return prev;
        const target = idx + direction;
        if (target < 0 || target >= currentIds.length) return prev;
        const reordered = [...currentIds];
        const [moved] = reordered.splice(idx, 1);
        reordered.splice(target, 0, moved);
        return {
          ...prev,
          boxOrder: reordered,
        };
      });
    },
    []
  );

  // Update the existing built-in standard IN PLACE for the active ceremony/combination
  const handleUpdateStandardInPlace = async () => {
    const previousStandard = activeCustomStandard ? { ...activeCustomStandard } : null;
    const standardKeySnapshot = currentStandardKey;
    const labelSnapshot = currentStandardLabel;
    setSavingStandard(true);
    try {
      const updated = await updateRoteiroStandardInPlace(userUid, state);
      showStatus(`Padrão de "${updated.label}" atualizado!`);
      void logActivity({
        module: 'roteiros',
        action: 'update_standard',
        summary: `Atualizou padrão oficial do roteiro: ${updated.label}`,
        detail: `Chave: ${updated.standardKey}`,
      });
      showUndo({
        message: `Novo padrão definido para ${updated.label}.`,
        onUndo: async () => {
          if (previousStandard) {
            await saveRoteiroStandardSnapshot(userUid, previousStandard);
          } else {
            await resetRoteiroStandardToFactory(userUid, standardKeySnapshot);
          }
          showStatus(`Padrão anterior de "${labelSnapshot}" restaurado.`);
        },
      });
    } catch {
      showStatus('Não foi possível atualizar o padrão agora.');
    } finally {
      setSavingStandard(false);
    }
  };

  const handleApplySavedStandard = () => {
    if (!activeCustomStandard) return;
    const previousState = state;
    setState((prev) => applyStandardToRoteiroState(prev, activeCustomStandard));
    showStatus(`Padrão atualizado de "${activeCustomStandard.label}" aplicado.`);
    showUndo({
      message: `Padrão de "${activeCustomStandard.label}" aplicado.`,
      onUndo: () => {
        setState(previousState);
        showStatus('Roteiro anterior restaurado.');
      },
    });
  };

  const handleResetStandardToOriginal = async () => {
    const previousStandard = activeCustomStandard ? { ...activeCustomStandard } : null;
    const previousState = state;
    await resetRoteiroStandardToFactory(userUid, currentStandardKey);
    setState((prev) => {
      const factory = createDefaultRoteiroState();
      return {
        ...prev,
        titleOverride: '',
        opening: factory.opening,
        boxOrder: [],
        apresentacaoSeparateBoxes: factory.apresentacaoSeparateBoxes,
        despedidaSeparateBoxes: factory.despedidaSeparateBoxes,
        despedidaIncludeTribute: factory.despedidaIncludeTribute,
        promocaoHeaderTitle: factory.promocaoHeaderTitle,
        promocaoSeparateBoxes: factory.promocaoSeparateBoxes,
        promocaoIncludeInsignia: factory.promocaoIncludeInsignia,
        promocaoIncludeReturn: factory.promocaoIncludeReturn,
        includeSpeech: factory.includeSpeech,
        speechTextOverride: '',
        includeClosing: factory.includeClosing,
        includeDoorGreetings: factory.includeDoorGreetings,
        closingTextOverride: '',
        customBoxes: [],
        manualBoxOverrides: {},
        fontFamily: factory.fontFamily,
        fontSizePt: factory.fontSizePt,
        lineHeight: factory.lineHeight,
        uppercaseMode: factory.uppercaseMode,
        borderWidthPx: factory.borderWidthPx,
      };
    });
    showStatus(`Padrão original de "${currentStandardLabel}" restaurado.`);
    showUndo({
      message: `Padrão original de "${currentStandardLabel}" restaurado.`,
      onUndo: async () => {
        if (previousStandard) {
          await saveRoteiroStandardSnapshot(userUid, previousStandard);
        }
        setState(previousState);
        showStatus('Padrão personalizado restaurado.');
      },
    });
  };

  // Ceremony toggling & ordering (auto-applies updated standard for that ceremony while keeping people)
  const toggleCeremony = useCallback(
    (kind: CeremonyKind) => {
      setState((prev) => {
        const exists = prev.enabledCeremonies.includes(kind);
        const nextCeremonies = exists
          ? prev.enabledCeremonies.filter((c) => c !== kind)
          : [...prev.enabledCeremonies, kind];
        const nextKey = getRoteiroStandardKey(nextCeremonies);
        const matchingStandard = standardsMap[nextKey];
        const baseNext: RoteiroDocumentState = {
          ...prev,
          enabledCeremonies: nextCeremonies,
          boxOrder: [],
        };
        if (matchingStandard && nextCeremonies.length > 0) {
          return applyStandardToRoteiroState(baseNext, {
            ...matchingStandard,
            enabledCeremonies: nextCeremonies,
          });
        }
        return baseNext;
      });
    },
    [standardsMap]
  );

  const moveCeremonyOrder = useCallback((kind: CeremonyKind, direction: -1 | 1) => {
    setState((prev) => {
      const idx = prev.enabledCeremonies.indexOf(kind);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.enabledCeremonies.length) return prev;
      const copy = [...prev.enabledCeremonies];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return { ...prev, enabledCeremonies: copy, boxOrder: [] };
    });
  }, []);

  // Opening field helper
  const updateOpening = useCallback(
    <K extends keyof RoteiroDocumentState['opening']>(
      field: K,
      value: RoteiroDocumentState['opening'][K]
    ) => {
      setState((prev) => ({
        ...prev,
        opening: {
          ...prev.opening,
          [field]: value,
        },
      }));
    },
    []
  );

  // Aniversariantes helpers
  const addAniversariante = () => {
    if (!newAnivRank.trim() && !newAnivName.trim()) return;
    const entry: AniversarianteEntry = {
      id: createRoteiroId('aniv'),
      rank: newAnivRank.trim().toUpperCase(),
      name: newAnivName.trim().toUpperCase(),
    };
    setState((prev) => ({
      ...prev,
      aniversariantesList: [...prev.aniversariantesList, entry],
    }));
    setNewAnivRank('');
    setNewAnivName('');
  };

  const applyBulkAniversariantes = (mode: 'replace' | 'append') => {
    const parsed = parseBulkAniversariantesText(bulkPasteText);
    if (parsed.length === 0) {
      showStatus('Nenhum nome identificado no texto colado.');
      return;
    }
    const previousList = [...state.aniversariantesList];
    setState((prev) => ({
      ...prev,
      aniversariantesList:
        mode === 'replace' ? parsed : [...prev.aniversariantesList, ...parsed],
    }));
    if (mode === 'replace' && previousList.length > 0) {
      showUndo({
        message: 'Lista de aniversariantes substituída.',
        onUndo: () => {
          setState((prev) => ({ ...prev, aniversariantesList: previousList }));
        },
      });
    }
    setBulkPasteText('');
    setShowBulkPaste(false);
    showStatus(
      `${parsed.length} ${parsed.length === 1 ? 'aniversariante importado' : 'aniversariantes importados'}.`
    );
  };

  const handleImportAniversariantesFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f && f.size > 0);
    if (fileArr.length === 0 || anivImporting) return;

    setAnivImporting(true);
    setAnivImportError(null);

    const extractedEntries: AniversarianteEntry[] = [];
    let detectedMonth: string | null = null;
    const errors: string[] = [];

    try {
      for (let i = 0; i < fileArr.length; i++) {
        const file = fileArr[i];
        const filePrefix = fileArr.length > 1 ? `(${i + 1}/${fileArr.length}) ` : '';
        try {
          const result = await extractAniversariantesFromFile(file, (percent, label) => {
            const overall = Math.round(((i + percent / 100) / fileArr.length) * 100);
            setAnivImportProgress({
              percent: overall,
              label: `${filePrefix}${file.name}: ${label}`,
            });
          });
          extractedEntries.push(...result.entries);
          if (!detectedMonth && result.detectedMonth) {
            detectedMonth = result.detectedMonth;
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Erro inesperado na leitura.';
          errors.push(`${file.name}: ${msg}`);
        }
      }

      if (extractedEntries.length === 0) {
        setAnivImportError(
          errors.length > 0
            ? errors.join(' | ')
            : 'Nenhum posto/graduação e nome de guerra foi encontrado nos arquivos enviados.'
        );
        return;
      }

      setState((prev) => {
        const nextList =
          anivImportMode === 'append'
            ? [...prev.aniversariantesList, ...extractedEntries]
            : extractedEntries;

        const cleanedOverrides = { ...prev.manualBoxOverrides };
        delete cleanedOverrides.ceremony_aniversariantes;
        if (detectedMonth) {
          delete cleanedOverrides.purpose;
        }

        return {
          ...prev,
          aniversariantesMonth: detectedMonth || prev.aniversariantesMonth,
          aniversariantesList: nextList,
          manualBoxOverrides: cleanedOverrides,
        };
      });

      if (errors.length > 0) {
        setAnivImportError(`Alguns arquivos falharam: ${errors.join(' | ')}`);
      }

      showStatus(
        detectedMonth
          ? `${extractedEntries.length} aniversariante(s) extraído(s) (${detectedMonth}).`
          : `${extractedEntries.length} aniversariante(s) extraído(s) do arquivo.`
      );
      void logActivity({
        module: 'roteiros',
        action: 'import_aniversariantes',
        summary: `Importou ${extractedEntries.length} aniversariante(s) de ${fileArr.length} arquivo(s)`,
        detail: detectedMonth ? `Mês detectado: ${detectedMonth}` : fileArr.map((f) => f.name).join(', '),
      });
    } finally {
      setAnivImporting(false);
      setAnivImportProgress(null);
      if (anivFileInputRef.current) {
        anivFileInputRef.current.value = '';
      }
    }
  };

  const handleSortAniversariantesByHierarchy = () => {
    setState((prev) => ({
      ...prev,
      aniversariantesList: sortAniversariantesByHierarchy(prev.aniversariantesList),
    }));
    showStatus('Lista ordenada por posto/graduação.');
  };

  // Apresentação helpers
  const addApresentacaoMilitary = () => {
    const nextItem: ApresentacaoMilitary = {
      id: createRoteiroId('apres'),
      gender: 'M',
      rank: '',
      branch: 'DE INFANTARIA',
      fullName: '',
      warName: '',
      originOm: '',
      reasonOrRole: '',
      birthDate: '',
      birthCityState: '',
      hasSpouse: false,
      spouseGender: 'F',
      spouseName: '',
      hasChildren: false,
      children: [],
      coursesAndInternships: '',
    };
    setState((prev) => ({
      ...prev,
      apresentacaoList: [...prev.apresentacaoList, nextItem],
    }));
  };

  const handleOrganizeCoursesByYear = (militaryId: string, rawText: string) => {
    const result = organizeCoursesAndInternshipsByYearDetailed(rawText);
    if (!result.formatted) {
      showStatus('Cole ou digite os cursos e estágios antes de organizar.');
      return;
    }
    updateApresentacaoMilitary(militaryId, { coursesAndInternships: result.formatted });
    if (result.yearsCount > 0) {
      showStatus(
        `Cursos organizados por ano: ${result.yearsCount} ano(s), ${result.itemsCount} item(ns).`
      );
    } else {
      showStatus(`Lista limpa (${result.itemsCount} item(ns), nenhum ano identificado).`);
    }
  };

  const updateApresentacaoMilitary = (
    id: string,
    patch: Partial<ApresentacaoMilitary>
  ) => {
    setState((prev) => ({
      ...prev,
      apresentacaoList: prev.apresentacaoList.map((m) =>
        m.id === id ? { ...m, ...patch } : m
      ),
    }));
  };

  const removeApresentacaoMilitary = (id: string) => {
    setState((prev) => ({
      ...prev,
      apresentacaoList: prev.apresentacaoList.filter((m) => m.id !== id),
    }));
  };

  const addApresentacaoChild = (militaryId: string) => {
    const newChild: ApresentacaoChild = {
      id: createRoteiroId('filho'),
      name: '',
      gender: 'M',
    };
    setState((prev) => ({
      ...prev,
      apresentacaoList: prev.apresentacaoList.map((m) =>
        m.id === militaryId
          ? {
              ...m,
              hasChildren: true,
              children: [...(m.children || []), newChild],
            }
          : m
      ),
    }));
  };

  const updateApresentacaoChild = (
    militaryId: string,
    childId: string,
    patch: Partial<ApresentacaoChild>
  ) => {
    setState((prev) => ({
      ...prev,
      apresentacaoList: prev.apresentacaoList.map((m) =>
        m.id === militaryId
          ? {
              ...m,
              children: (m.children || []).map((c) =>
                c.id === childId ? { ...c, ...patch } : c
              ),
            }
          : m
      ),
    }));
  };

  const removeApresentacaoChild = (militaryId: string, childId: string) => {
    setState((prev) => ({
      ...prev,
      apresentacaoList: prev.apresentacaoList.map((m) =>
        m.id === militaryId
          ? {
              ...m,
              children: (m.children || []).filter((c) => c.id !== childId),
            }
          : m
      ),
    }));
  };

  const clearApresentacaoBoxOverrides = (overrides: Record<string, string>) => {
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(overrides)) {
      if (k !== 'ceremony_apresentacao' && !k.startsWith('ceremony_apresentacao_')) {
        cleaned[k] = v;
      }
    }
    return cleaned;
  };

  const handleToggleFormApresentacaoSubmission = useCallback(
    (
      submission: FormApresentacaoSubmission,
      isCurrentlySelected: boolean,
      militaryEntry: ApresentacaoMilitary
    ) => {
      const targetNameKey = normalizeMilitaryFullNameKey(submission.fullName);

      setState((prev) => {
        const cleanedOverrides = clearApresentacaoBoxOverrides(prev.manualBoxOverrides);

        if (isCurrentlySelected) {
          const nextList = prev.apresentacaoList.filter((item) => {
            if (item.formResponseId && item.formResponseId === submission.responseId) {
              return false;
            }
            const itemNameKey = normalizeMilitaryFullNameKey(item.fullName);
            if (targetNameKey && itemNameKey === targetNameKey) {
              return false;
            }
            return true;
          });
          return {
            ...prev,
            apresentacaoList: nextList,
            manualBoxOverrides: cleanedOverrides,
          };
        }

        // Replace blank placeholder or untouched default sample row when selecting real Form entries
        const isDefaultSampleRow = (item: ApresentacaoMilitary) =>
          !item.formResponseId &&
          item.fullName.trim().toUpperCase() === 'JOÃO CARLOS MENDES' &&
          item.originOm.trim().toUpperCase() ===
            '2º BATALHÃO DE INFANTARIA MOTORIZADO (ESCOLA)';

        const meaningfulExisting = prev.apresentacaoList.filter(
          (item) =>
            !isDefaultSampleRow(item) &&
            (item.fullName.trim() || item.rank.trim() || item.originOm.trim())
        );

        const alreadyPresent = meaningfulExisting.some(
          (item) =>
            (item.formResponseId && item.formResponseId === submission.responseId) ||
            (targetNameKey && normalizeMilitaryFullNameKey(item.fullName) === targetNameKey)
        );
        if (alreadyPresent) return prev;

        return {
          ...prev,
          apresentacaoList: [...meaningfulExisting, militaryEntry],
          manualBoxOverrides: cleanedOverrides,
        };
      });
    },
    []
  );

  const handleAddMultipleFormSubmissions = useCallback(
    (entries: ApresentacaoMilitary[]) => {
      if (entries.length === 0) return;
      setState((prev) => {
        const isDefaultSampleRow = (item: ApresentacaoMilitary) =>
          !item.formResponseId &&
          item.fullName.trim().toUpperCase() === 'JOÃO CARLOS MENDES' &&
          item.originOm.trim().toUpperCase() ===
            '2º BATALHÃO DE INFANTARIA MOTORIZADO (ESCOLA)';

        const meaningfulExisting = prev.apresentacaoList.filter(
          (item) =>
            !isDefaultSampleRow(item) &&
            (item.fullName.trim() || item.rank.trim() || item.originOm.trim())
        );
        const existingRespIds = new Set(
          meaningfulExisting.map((m) => m.formResponseId).filter(Boolean)
        );
        const existingNameKeys = new Set(
          meaningfulExisting.map((m) => normalizeMilitaryFullNameKey(m.fullName)).filter(Boolean)
        );

        const freshEntries = entries.filter((entry) => {
          if (entry.formResponseId && existingRespIds.has(entry.formResponseId)) return false;
          const k = normalizeMilitaryFullNameKey(entry.fullName);
          if (k && existingNameKeys.has(k)) return false;
          if (entry.formResponseId) existingRespIds.add(entry.formResponseId);
          if (k) existingNameKeys.add(k);
          return true;
        });

        if (freshEntries.length === 0) return prev;

        return {
          ...prev,
          apresentacaoList: [...meaningfulExisting, ...freshEntries],
          manualBoxOverrides: clearApresentacaoBoxOverrides(prev.manualBoxOverrides),
        };
      });
      showStatus(`${entries.length} militar(es) incluído(s) no roteiro de apresentação.`);
      void logActivity({
        module: 'roteiros',
        action: 'import_apresentacao_forms',
        summary: `Selecionou ${entries.length} militar(es) do formulário para o roteiro de apresentação`,
        detail: entries
          .slice(0, 4)
          .map((e) => e.warName || e.fullName)
          .join(', '),
      });
    },
    [showStatus]
  );

  const handleClearFormSubmissionsFromScript = useCallback(
    (responseIds: Set<string>, fullNameKeys: Set<string>) => {
      setState((prev) => ({
        ...prev,
        apresentacaoList: prev.apresentacaoList.filter((item) => {
          if (item.formResponseId && responseIds.has(item.formResponseId)) return false;
          const k = normalizeMilitaryFullNameKey(item.fullName);
          if (k && fullNameKeys.has(k)) return false;
          return true;
        }),
        manualBoxOverrides: clearApresentacaoBoxOverrides(prev.manualBoxOverrides),
      }));
      showStatus('Militares do formulário removidos do roteiro.');
    },
    [showStatus]
  );

  const moveListItem = <T extends { id: string }>(
    list: T[],
    index: number,
    direction: -1 | 1
  ): T[] => {
    const target = index + direction;
    if (target < 0 || target >= list.length) return list;
    const copy = [...list];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    return copy;
  };

  const getCommanderReaderDefaults = useCallback((): {
    readerGender: MilitaryGender;
    readerRank: string;
    readerWarName: string;
    readerRole: string;
  } => {
    const readerGender: MilitaryGender =
      state.opening.tratamento === 'A SENHORA' ? 'F' : 'M';
    const rank = state.opening.authorityRank.trim() || 'TENENTE-CORONEL';
    const shortSpeaker = state.opening.authorityShortSpeaker
      .trim()
      .replace(/^(O|A)\s+/i, '');
    let warName = shortSpeaker;
    if (rank && warName.toUpperCase().startsWith(rank.toUpperCase())) {
      warName = warName.slice(rank.length).trim();
    }
    if (!warName) {
      warName = state.opening.authorityFullName.trim() || 'FERREIRA GOMES';
    }
    return {
      readerGender,
      readerRank: rank,
      readerWarName: warName,
      readerRole: 'COMANDANTE DO BATALHÃO',
    };
  }, [state.opening]);

  // Despedida helpers
  const addDespedidaMilitary = () => {
    const readerDefaults = getCommanderReaderDefaults();
    const nextItem: DespedidaMilitary = {
      id: createRoteiroId('desp'),
      gender: 'M',
      rank: '',
      branch: '',
      fullName: '',
      ...readerDefaults,
      giftPresenterOverride: '',
      destinationOm: '',
      reason: '',
    };
    setState((prev) => ({
      ...prev,
      despedidaList: [...prev.despedidaList, nextItem],
    }));
  };

  const updateDespedidaMilitary = (id: string, patch: Partial<DespedidaMilitary>) => {
    setState((prev) => ({
      ...prev,
      despedidaList: prev.despedidaList.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const removeDespedidaMilitary = (id: string) => {
    setState((prev) => ({
      ...prev,
      despedidaList: prev.despedidaList.filter((m) => m.id !== id),
    }));
  };

  // Promoção helpers
  const addPromocaoMilitary = () => {
    const nextItem: PromocaoMilitary = {
      id: createRoteiroId('prom'),
      previousRank: '',
      newRank: '',
      branch: 'DE INFANTARIA',
      warName: '',
      fullName: '',
      criterionOrDate: 'POR MERECIMENTO',
    };
    setState((prev) => ({
      ...prev,
      promocaoList: [...prev.promocaoList, nextItem],
    }));
  };

  const updatePromocaoMilitary = (id: string, patch: Partial<PromocaoMilitary>) => {
    setState((prev) => ({
      ...prev,
      promocaoList: prev.promocaoList.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const removePromocaoMilitary = (id: string) => {
    setState((prev) => ({
      ...prev,
      promocaoList: prev.promocaoList.filter((m) => m.id !== id),
    }));
  };

  const addPromocaoBulletin = () => {
    const nextBlock: PromocaoBulletinBlock = {
      id: createRoteiroId('bol'),
      referenceLabel: `Boletim ${state.promocaoBulletins.length + 1}`,
      transcriptionText: '',
    };
    setState((prev) => ({
      ...prev,
      promocaoBulletins: [...prev.promocaoBulletins, nextBlock],
    }));
  };

  const updatePromocaoBulletin = (id: string, patch: Partial<PromocaoBulletinBlock>) => {
    setState((prev) => ({
      ...prev,
      promocaoBulletins: prev.promocaoBulletins.map((b) => (b.id === id ? { ...b, ...patch } : b)),
    }));
  };

  const removePromocaoBulletin = (id: string) => {
    setState((prev) => ({
      ...prev,
      promocaoBulletins: prev.promocaoBulletins.filter((b) => b.id !== id),
    }));
  };

  const handleGenerateBulletinFromPromocaoList = () => {
    const generated = buildAutoPromocaoBulletinText(state.promocaoList);
    if (!generated) {
      showStatus('Cadastre ao menos um militar promovido antes de gerar o texto.');
      return;
    }
    setState((prev) => ({
      ...prev,
      promocaoBulletins: [
        {
          id: createRoteiroId('bol'),
          referenceLabel: 'Transcrição automática pela lista',
          transcriptionText: generated,
        },
      ],
    }));
    showStatus('Texto de transcrição gerado a partir da lista de promovidos.');
  };

  const handleApplyRegimentoPromocaoPreset = () => {
    setState((prev) => {
      const cleanedOverrides: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev.manualBoxOverrides)) {
        if (!k.startsWith('promocao_') && k !== 'opening' && k !== 'purpose') {
          cleanedOverrides[k] = v;
        }
      }
      return {
        ...prev,
        enabledCeremonies: ['promocao'],
        promocaoHeaderTitle: 'PROMOÇÃO DE MILITAR',
        promocaoSeparateBoxes: false,
        promocaoIncludeInsignia: true,
        promocaoIncludeReturn: true,
        fontFamily: 'Times New Roman',
        fontSizePt: '12pt',
        lineHeight: '1.5',
        uppercaseMode: true,
        manualBoxOverrides: cleanedOverrides,
      };
    });
    showStatus('Padrão Regimento Sampaio (Times New Roman 12pt) aplicado.');
  };

  const handleImportPromocaoFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f && f.size > 0);
    if (fileArr.length === 0 || promocaoImporting) return;

    setPromocaoImporting(true);
    setPromocaoImportError(null);

    const extractedBulletins: PromocaoBulletinBlock[] = [];
    const extractedMilitary: PromocaoMilitary[] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < fileArr.length; i++) {
        const file = fileArr[i];
        const filePrefix = fileArr.length > 1 ? `(${i + 1}/${fileArr.length}) ` : '';
        try {
          const result = await extractRoteiroPromocaoFromFile(file, (percent, label) => {
            const overall = Math.round(((i + percent / 100) / fileArr.length) * 100);
            setPromocaoImportProgress({
              percent: overall,
              label: `${filePrefix}${file.name}: ${label}`,
            });
          });
          extractedBulletins.push(...result.bulletins);
          extractedMilitary.push(...result.promotedMilitary);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Erro inesperado na leitura.';
          errors.push(`${file.name}: ${msg}`);
        }
      }

      if (extractedBulletins.length === 0 && extractedMilitary.length === 0) {
        setPromocaoImportError(
          errors.length > 0
            ? errors.join(' | ')
            : 'Nenhum militar promovido ou boletim de promoção foi encontrado nos arquivos enviados.'
        );
        return;
      }

      setState((prev) => {
        const nextBulletins =
          promocaoImportMode === 'append'
            ? [...prev.promocaoBulletins, ...extractedBulletins]
            : extractedBulletins.length > 0
              ? extractedBulletins
              : prev.promocaoBulletins;

        let nextMilitary = prev.promocaoList;
        if (extractedMilitary.length > 0) {
          if (promocaoImportMode === 'append') {
            const seen = new Set(
              prev.promocaoList.map((m) =>
                (m.fullName || m.warName || '').trim().toUpperCase()
              )
            );
            const merged = [...prev.promocaoList];
            for (const m of extractedMilitary) {
              const key = (m.fullName || m.warName || '').trim().toUpperCase();
              if (key && !seen.has(key)) {
                seen.add(key);
                merged.push(m);
              }
            }
            nextMilitary = merged;
          } else {
            nextMilitary = extractedMilitary;
          }
        }

        // Clear stale manual overrides on auto-generated promotion boxes so imported data shows immediately
        const cleanedOverrides: Record<string, string> = {};
        for (const [k, v] of Object.entries(prev.manualBoxOverrides)) {
          if (!k.startsWith('promocao_')) {
            cleanedOverrides[k] = v;
          }
        }

        return {
          ...prev,
          promocaoBulletins: nextBulletins,
          promocaoList: nextMilitary,
          manualBoxOverrides: cleanedOverrides,
        };
      });

      if (errors.length > 0) {
        setPromocaoImportError(`Alguns arquivos falharam: ${errors.join(' | ')}`);
      }

      showStatus(
        `Importação concluída: ${extractedMilitary.length} promovido(s) e ${extractedBulletins.length} boletim(ns).`
      );
      void logActivity({
        module: 'roteiros',
        action: 'import_promocao_boletim',
        summary: `Importou ${fileArr.length} arquivo(s) de promoção no roteiro`,
        detail: `${extractedMilitary.length} militar(es) e ${extractedBulletins.length} boletim(ns)`,
      });
    } finally {
      setPromocaoImporting(false);
      setPromocaoImportProgress(null);
      if (promocaoFileInputRef.current) {
        promocaoFileInputRef.current.value = '';
      }
    }
  };

  // Custom extra boxes
  const addCustomBox = () => {
    setState((prev) => ({
      ...prev,
      customBoxes: [
        ...prev.customBoxes,
        {
          id: createRoteiroId('extra'),
          label: `Quadrado extra ${prev.customBoxes.length + 1}`,
          text: 'CANTO DO HINO NACIONAL BRASILEIRO.',
        },
      ],
    }));
  };

  // Saved templates
  const handleSaveTemplate = () => {
    const cleanName = saveTemplateName.trim() || effectiveTitle;
    const { savedTemplates, ...restState } = state;
    const newTpl: SavedRoteiroTemplate = {
      id: createRoteiroId('tpl'),
      name: cleanName,
      updatedAt: new Date().toLocaleDateString('pt-BR'),
      ceremonies: [...state.enabledCeremonies],
      state: JSON.parse(JSON.stringify(restState)) as Omit<
        RoteiroDocumentState,
        'savedTemplates'
      >,
    };
    setState((prev) => ({
      ...prev,
      savedTemplates: [newTpl, ...prev.savedTemplates].slice(0, 20),
    }));
    setSaveTemplateName('');
    showStatus(`Roteiro "${cleanName}" salvo com sucesso.`);
    void logActivity({
      module: 'roteiros',
      action: 'save_roteiro',
      summary: `Salvou modelo de roteiro: ${cleanName}`,
      detail: state.enabledCeremonies.map((c) => CEREMONY_META[c].shortLabel).join(' + '),
    });
  };

  const handleLoadTemplate = (tpl: SavedRoteiroTemplate) => {
    const defaults = createDefaultRoteiroState();
    setState((prev) => ({
      ...defaults,
      ...tpl.state,
      promocaoHeaderTitle:
        typeof tpl.state.promocaoHeaderTitle === 'string' && tpl.state.promocaoHeaderTitle.trim()
          ? tpl.state.promocaoHeaderTitle
          : defaults.promocaoHeaderTitle,
      promocaoList: Array.isArray(tpl.state.promocaoList)
        ? tpl.state.promocaoList.map((item) => ({
            ...item,
            warName: item.warName ?? '',
          }))
        : [],
      promocaoBulletins: Array.isArray(tpl.state.promocaoBulletins)
        ? tpl.state.promocaoBulletins
        : [],
      promocaoIncludeReturn:
        typeof tpl.state.promocaoIncludeReturn === 'boolean'
          ? tpl.state.promocaoIncludeReturn
          : true,
      apresentacaoList: Array.isArray(tpl.state.apresentacaoList)
        ? tpl.state.apresentacaoList.map((item) => {
            const gender: MilitaryGender = item.gender === 'F' ? 'F' : 'M';
            const spouseName = item.spouseName ?? '';
            const children: ApresentacaoChild[] = Array.isArray(item.children)
              ? item.children.map((c) => ({
                  id: c.id || createRoteiroId('filho'),
                  name: c.name ?? '',
                  gender: c.gender === 'F' ? 'F' : 'M',
                }))
              : [];
            return {
              ...item,
              gender,
              birthDate: item.birthDate ?? '',
              birthCityState: item.birthCityState ?? '',
              hasSpouse:
                typeof item.hasSpouse === 'boolean'
                  ? item.hasSpouse
                  : Boolean(spouseName.trim()),
              spouseGender:
                item.spouseGender === 'M' || item.spouseGender === 'F'
                  ? item.spouseGender
                  : gender === 'F'
                    ? 'M'
                    : 'F',
              spouseName,
              hasChildren:
                typeof item.hasChildren === 'boolean'
                  ? item.hasChildren
                  : children.length > 0,
              children,
              coursesAndInternships: item.coursesAndInternships ?? '',
            };
          })
        : [],
      despedidaList: Array.isArray(tpl.state.despedidaList)
        ? tpl.state.despedidaList.map((item) => ({
            ...item,
            gender: item.gender === 'F' ? 'F' : 'M',
            readerGender: item.readerGender === 'F' ? 'F' : 'M',
            readerRank: item.readerRank ?? 'TENENTE-CORONEL',
            readerWarName: item.readerWarName ?? 'FERREIRA GOMES',
            readerRole: item.readerRole ?? 'COMANDANTE DO BATALHÃO',
            giftPresenterOverride: item.giftPresenterOverride ?? '',
          }))
        : [],
      savedTemplates: prev.savedTemplates,
    }));
    showStatus(`Roteiro "${tpl.name}" carregado.`);
  };

  const handleDeleteTemplate = (tplId: string) => {
    setState((prev) => ({
      ...prev,
      savedTemplates: prev.savedTemplates.filter((t) => t.id !== tplId),
    }));
  };

  const handleExportWord = () => {
    if (viewMode === 'comandante') {
      exportCommanderCardToWordDoc(commanderDoc, commanderPages, commanderFontPreset);
      showStatus('Cartão do Comandante em Word (.doc) gerado com sucesso.');
      void logActivity({
        module: 'roteiros',
        action: 'export_word_comandante',
        summary: `Exportou cartão do Comandante em Word: ${commanderDoc.title}`,
        detail: `${commanderPages.length} folha(s) A4`,
      });
      return;
    }
    exportRoteiroToWordDoc(state, pages);
    showStatus('Arquivo Word (.doc) gerado com sucesso.');
    void logActivity({
      module: 'roteiros',
      action: 'export_word',
      summary: `Exportou roteiro em Word: ${effectiveTitle}`,
      detail: `${pages.length} folha(s) A4`,
    });
  };

  const handlePrint = () => {
    void logActivity({
      module: 'roteiros',
      action: viewMode === 'comandante' ? 'print_roteiro_comandante' : 'print_roteiro',
      summary:
        viewMode === 'comandante'
          ? `Imprimiu/PDF cartão do Comandante: ${commanderDoc.title}`
          : `Imprimiu/PDF roteiro: ${effectiveTitle}`,
      detail: `${viewMode === 'comandante' ? commanderPages.length : pages.length} folha(s) A4`,
    });
    window.print();
  };

  const handleOpenArchivedRoteiro = (
    archived: ModuleArchiveDoc<Omit<RoteiroDocumentState, 'savedTemplates'>>
  ) => {
    const defaults = createDefaultRoteiroState();
    const payload = archived.payload || ({} as Partial<RoteiroDocumentState>);
    setState((prev) => ({
      ...defaults,
      ...payload,
      opening: {
        ...defaults.opening,
        ...(payload.opening || {}),
      },
      apresentacaoList: Array.isArray(payload.apresentacaoList)
        ? payload.apresentacaoList.map((item) => {
            const gender: MilitaryGender = item.gender === 'F' ? 'F' : 'M';
            const spouseName = item.spouseName ?? '';
            const children: ApresentacaoChild[] = Array.isArray(item.children)
              ? item.children.map((c) => ({
                  id: c.id || createRoteiroId('filho'),
                  name: c.name ?? '',
                  gender: c.gender === 'F' ? 'F' : 'M',
                }))
              : [];
            return {
              ...item,
              gender,
              birthDate: item.birthDate ?? '',
              birthCityState: item.birthCityState ?? '',
              hasSpouse:
                typeof item.hasSpouse === 'boolean'
                  ? item.hasSpouse
                  : Boolean(spouseName.trim()),
              spouseGender:
                item.spouseGender === 'M' || item.spouseGender === 'F'
                  ? item.spouseGender
                  : gender === 'F'
                    ? 'M'
                    : 'F',
              spouseName,
              hasChildren:
                typeof item.hasChildren === 'boolean'
                  ? item.hasChildren
                  : children.length > 0,
              children,
              coursesAndInternships: item.coursesAndInternships ?? '',
            };
          })
        : [],
      despedidaList: Array.isArray(payload.despedidaList)
        ? payload.despedidaList.map((item) => ({
            ...item,
            gender: item.gender === 'F' ? 'F' : 'M',
            readerGender: item.readerGender === 'F' ? 'F' : 'M',
            readerRank: item.readerRank ?? 'TENENTE-CORONEL',
            readerWarName: item.readerWarName ?? 'FERREIRA GOMES',
            readerRole: item.readerRole ?? 'COMANDANTE DO BATALHÃO',
            giftPresenterOverride: item.giftPresenterOverride ?? '',
          }))
        : [],
      promocaoList: Array.isArray(payload.promocaoList)
        ? payload.promocaoList.map((item) => ({
            ...item,
            warName: item.warName ?? '',
          }))
        : [],
      promocaoBulletins: Array.isArray(payload.promocaoBulletins)
        ? payload.promocaoBulletins
        : [],
      customBoxes: Array.isArray(payload.customBoxes) ? payload.customBoxes : [],
      boxOrder: Array.isArray(payload.boxOrder) ? payload.boxOrder : [],
      manualBoxOverrides:
        payload.manualBoxOverrides && typeof payload.manualBoxOverrides === 'object'
          ? payload.manualBoxOverrides
          : {},
      savedTemplates: prev.savedTemplates,
    }));
    setActiveArchiveMeta({
      id: archived.id,
      title: archived.title,
      folderId: archived.folderId,
    });
    showStatus(`Roteiro "${archived.title}" aberto para continuar editando.`);
  };

  const handleResetDocument = () => {
    const previousState = state;
    const previousArchive = activeArchiveMeta;
    const fresh = createDefaultRoteiroState();
    setState((prev) => {
      const baseFresh: RoteiroDocumentState = {
        ...fresh,
        enabledCeremonies: [...prev.enabledCeremonies],
        savedTemplates: prev.savedTemplates,
      };
      const std = standardsMap[getRoteiroStandardKey(prev.enabledCeremonies)];
      return std ? applyStandardToRoteiroState(baseFresh, std) : baseFresh;
    });
    setActiveArchiveMeta(null);
    setConfirmReset(false);
    showUndo({
      message: 'Novo roteiro iniciado com o padrão atual.',
      onUndo: () => {
        setState(previousState);
        setActiveArchiveMeta(previousArchive);
      },
    });
  };

  const manualOverrideCount = Object.keys(state.manualBoxOverrides).length;

  // ── Left Sidebar Content Blocks (reused in Desktop Sidebar & Tablet Drawers) ─
  const renderAberturaForm = () => (
    <div className="space-y-4">
      {/* Solenidades (separadas ou combinadas) */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
            Solenidades no Roteiro
          </span>
          <span className="text-[11px] text-[#98A89F]">
            {state.enabledCeremonies.length}{' '}
            {state.enabledCeremonies.length === 1 ? 'selecionada' : 'combinadas'}
          </span>
        </div>
        <p className="text-[11.5px] text-[#9EB0A6] leading-snug">
          Marque uma solenidade isolada ou combine várias no mesmo roteiro.
        </p>

        <div className="space-y-1.5">
          {ALL_CEREMONY_KINDS.map((kind) => {
            const meta = CEREMONY_META[kind];
            const orderIdx = state.enabledCeremonies.indexOf(kind);
            const active = orderIdx !== -1;

            return (
              <div
                key={kind}
                className={`rounded-lg border px-2.5 py-2 transition-colors ${
                  active
                    ? 'bg-[#224432]/55 border-[#7CB698]/45 text-white'
                    : 'bg-black/25 border-white/[0.09] text-[#C8D4CD] hover:border-white/[0.2]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleCeremony(kind)}
                    className="flex items-center gap-2.5 flex-1 text-left cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                        active
                          ? 'bg-[#3A7456] border-[#8AC0A3] text-white'
                          : 'border-white/30 bg-black/30'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium leading-tight flex items-center gap-1.5">
                        <span className="truncate">{meta.fullLabel}</span>
                        {active && state.enabledCeremonies.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-black/35 text-[10px] font-mono text-[#F3D797]">
                            {orderIdx + 1}º
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {active && state.enabledCeremonies.length > 1 && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={orderIdx === 0}
                        onClick={() => moveCeremonyOrder(kind, -1)}
                        title="Subir na ordem"
                        className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={orderIdx === state.enabledCeremonies.length - 1}
                        onClick={() => moveCeremonyOrder(kind, 1)}
                        title="Descer na ordem"
                        className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Título da folha */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <label className="siscom-label" htmlFor="roteiro-title-input">
            Título no topo da folha
          </label>
          {state.titleOverride.trim() && (
            <button
              type="button"
              onClick={() => setState((prev) => ({ ...prev, titleOverride: '' }))}
              className="text-[11px] text-[#D8B870] hover:underline cursor-pointer"
            >
              Usar automático
            </button>
          )}
        </div>
        <input
          id="roteiro-title-input"
          type="text"
          value={state.titleOverride}
          onChange={(e) => setState((prev) => ({ ...prev, titleOverride: e.target.value }))}
          placeholder={defaultTitle}
          className="siscom-input w-full"
        />
      </div>

      {/* Local da Solenidade */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
          Abertura — Local (&ldquo;..., ATENÇÃO!&rdquo;)
        </span>

        <div className="grid grid-cols-2 gap-1.5">
          {LOCAL_PRESETS.map((preset) => {
            const active = state.opening.localPreset === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => updateOpening('localPreset', preset.value)}
                className={`px-2.5 py-2 rounded-lg text-[12px] font-medium border text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#2D5A43]/80 border-[#8AC0A3]/60 text-white'
                    : 'bg-black/25 border-white/[0.1] text-[#C8D4CD] hover:bg-white/[0.06]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {state.opening.localPreset === 'CUSTOM' && (
          <div>
            <label className="siscom-label mb-1" htmlFor="roteiro-local-custom">
              Nome do local
            </label>
            <input
              id="roteiro-local-custom"
              type="text"
              value={state.opening.localCustom}
              onChange={(e) => updateOpening('localCustom', e.target.value)}
              placeholder="Ex.: QUADRA POLIESPORTIVA"
              className="siscom-input w-full"
            />
          </div>
        )}
      </div>

      {/* Autoridade Presente */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
          Autoridade Presente no Recinto
        </span>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="siscom-label mb-1" htmlFor="roteiro-tratamento">
              Tratamento
            </label>
            <select
              id="roteiro-tratamento"
              value={state.opening.tratamento}
              onChange={(e) =>
                updateOpening('tratamento', e.target.value as 'O SENHOR' | 'A SENHORA')
              }
              className="siscom-input w-full"
            >
              <option value="O SENHOR">O SENHOR</option>
              <option value="A SENHORA">A SENHORA</option>
            </select>
          </div>
          <div>
            <label className="siscom-label mb-1" htmlFor="roteiro-auth-rank">
              Posto / Graduação
            </label>
            <input
              id="roteiro-auth-rank"
              list="roteiro-rank-datalist"
              type="text"
              value={state.opening.authorityRank}
              onChange={(e) => updateOpening('authorityRank', e.target.value)}
              placeholder="TENENTE-CORONEL"
              className="siscom-input w-full"
            />
          </div>
        </div>

        <div>
          <label className="siscom-label mb-1" htmlFor="roteiro-auth-branch">
            Arma / Quadro / Serviço (opcional)
          </label>
          <input
            id="roteiro-auth-branch"
            type="text"
            value={state.opening.authorityBranch}
            onChange={(e) => updateOpening('authorityBranch', e.target.value)}
            placeholder="DE INFANTARIA"
            className="siscom-input w-full"
          />
        </div>

        <div>
          <label className="siscom-label mb-1" htmlFor="roteiro-auth-name">
            Nome completo da autoridade
          </label>
          <input
            id="roteiro-auth-name"
            type="text"
            value={state.opening.authorityFullName}
            onChange={(e) => updateOpening('authorityFullName', e.target.value)}
            placeholder="ALEX FERREIRA GOMES JÚNIOR"
            className="siscom-input w-full"
          />
        </div>

        <div>
          <label className="siscom-label mb-1" htmlFor="roteiro-auth-role">
            Função / Cargo
          </label>
          <textarea
            id="roteiro-auth-role"
            rows={2}
            value={state.opening.authorityRole}
            onChange={(e) => updateOpening('authorityRole', e.target.value)}
            placeholder="COMANDANTE DO 1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA)"
            className="siscom-input w-full resize-y"
          />
        </div>

        <div>
          <label className="siscom-label mb-1" htmlFor="roteiro-om-name">
            Nome da OM (usado nos cumprimentos)
          </label>
          <input
            id="roteiro-om-name"
            type="text"
            value={state.opening.omName}
            onChange={(e) => updateOpening('omName', e.target.value)}
            placeholder="1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA) – REGIMENTO SAMPAIO"
            className="siscom-input w-full"
          />
        </div>
      </div>
    </div>
  );

  const renderCeremonyKindEditor = (kind: CeremonyKind) => {
    if (kind === 'aniversariantes') {
      return (
        <div
          key="aniversariantes"
          className="siscom-liquid-subcard rounded-xl p-3 space-y-3"
        >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
                    Aniversariantes do Mês
                  </span>
                  <span className="text-[11px] text-[#98A89F]">
                    {state.aniversariantesList.length} nome(s)
                  </span>
                </div>

                <div>
                  <label className="siscom-label mb-1" htmlFor="roteiro-aniv-month">
                    Mês de referência
                  </label>
                  <select
                    id="roteiro-aniv-month"
                    value={state.aniversariantesMonth}
                    onChange={(e) =>
                      setState((prev) => ({ ...prev, aniversariantesMonth: e.target.value }))
                    }
                    className="siscom-input w-full"
                  >
                    {MONTHS_PT.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Upload de arquivo de aniversariantes (extrai somente Posto/Grad. + Nome de Guerra) */}
                <div className="rounded-lg bg-[#0F1B15]/80 border border-[#C8A461]/30 p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#B7C7BE]">
                    <span className="font-semibold uppercase tracking-[0.05em] text-[#E5C17B] inline-flex items-center gap-1.5">
                      <FileUp className="w-3.5 h-3.5" />
                      Subir arquivo
                    </span>
                    <div className="inline-flex rounded-md overflow-hidden border border-white/15 bg-black/30">
                      <button
                        type="button"
                        onClick={() => setAnivImportMode('replace')}
                        className={`px-2 py-0.5 text-[10.5px] cursor-pointer transition-colors ${
                          anivImportMode === 'replace'
                            ? 'bg-[#2C5540] text-white font-semibold'
                            : 'text-[#9EB0A6] hover:text-white'
                        }`}
                      >
                        Substituir
                      </button>
                      <button
                        type="button"
                        onClick={() => setAnivImportMode('append')}
                        className={`px-2 py-0.5 text-[10.5px] cursor-pointer transition-colors ${
                          anivImportMode === 'append'
                            ? 'bg-[#2C5540] text-white font-semibold'
                            : 'text-[#9EB0A6] hover:text-white'
                        }`}
                      >
                        Acrescentar
                      </button>
                    </div>
                  </div>

                  <input
                    ref={anivFileInputRef}
                    type="file"
                    multiple
                    accept={ROTEIRO_ANIVERSARIANTES_IMPORT_ACCEPT}
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleImportAniversariantesFiles(e.target.files);
                      }
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={anivImporting}
                    onClick={() => anivFileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setAnivDragOver(true);
                    }}
                    onDragLeave={() => setAnivDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setAnivDragOver(false);
                      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        void handleImportAniversariantesFiles(e.dataTransfer.files);
                      }
                    }}
                    className={`w-full rounded-lg border border-dashed px-3 py-2.5 text-center transition-all cursor-pointer disabled:opacity-60 ${
                      anivDragOver
                        ? 'border-[#E5C17B] bg-[#24382D]/70'
                        : 'border-[#C8A461]/45 bg-black/25 hover:bg-[#192820]/70 hover:border-[#E5C17B]/75'
                    }`}
                  >
                    {anivImporting ? (
                      <div className="space-y-1.5">
                        <div className="inline-flex items-center gap-2 text-xs text-[#F4E6C4]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E5C17B]" />
                          <span>Extraindo posto/graduação e nome de guerra...</span>
                        </div>
                        {anivImportProgress && (
                          <div className="space-y-1">
                            <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-[#C9A961] transition-all duration-300"
                                style={{ width: `${Math.max(8, anivImportProgress.percent)}%` }}
                              />
                            </div>
                            <p className="text-[10.5px] text-[#A9B9B0] truncate">
                              {anivImportProgress.label}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-xs font-medium text-[#F4E6C4]">
                          Clique ou arraste o arquivo de aniversariantes
                        </span>
                        <span className="text-[10.5px] text-[#98A89F]">
                          PDF, Excel, Word, CSV ou imagem · Extrai só Posto/Grad. + Nome de Guerra
                        </span>
                      </div>
                    )}
                  </button>

                  {anivImportError && (
                    <div className="flex items-start gap-1.5 rounded-md bg-red-950/60 border border-red-400/35 px-2 py-1.5 text-[11px] text-red-200">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-300" />
                      <span className="flex-1 break-words">{anivImportError}</span>
                      <button
                        type="button"
                        onClick={() => setAnivImportError(null)}
                        className="p-0.5 text-red-300 hover:text-white cursor-pointer"
                        aria-label="Fechar aviso"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Quick single add */}
                <div className="grid grid-cols-[92px_1fr] gap-1.5">
                  <input
                    list="roteiro-rank-datalist"
                    type="text"
                    value={newAnivRank}
                    onChange={(e) => setNewAnivRank(e.target.value)}
                    placeholder="Posto/Grad"
                    className="siscom-input"
                  />
                  <input
                    type="text"
                    value={newAnivName}
                    onChange={(e) => setNewAnivName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addAniversariante();
                      }
                    }}
                    placeholder="Nome de guerra / completo"
                    className="siscom-input"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={addAniversariante}
                    className="siscom-btn-primary flex-1 text-xs py-1.5 inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Adicionar
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowBulkPaste((v) => !v)}
                    className="siscom-btn-secondary text-xs px-2.5 py-1.5 inline-flex items-center gap-1.5"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5" />
                    Colar lista
                  </button>
                </div>

                {showBulkPaste && (
                  <div className="rounded-lg bg-black/35 border border-white/12 p-2.5 space-y-2">
                    <label className="text-[11px] text-[#B9C7BF] block">
                      Cole um militar por linha (ex.: 1º SGT SILVA, CB SÉRIO):
                    </label>
                    <textarea
                      rows={5}
                      value={bulkPasteText}
                      onChange={(e) => setBulkPasteText(e.target.value)}
                      placeholder={'TEN CEL ALEX FERREIRA GOMES\nCAP MARCOS\n1º SGT ROBSON\nCB SÉRIO'}
                      className="siscom-input w-full text-xs font-mono"
                    />
                    <div className="flex items-center gap-1.5">
                      <SiscomHoldConfirmButton
                        onConfirm={() => applyBulkAniversariantes('replace')}
                        fillTone="gold"
                        holdDurationMs={800}
                        label="Segure: Substituir"
                        holdingLabel="Substituindo..."
                        className="siscom-btn-gold flex-1 text-[11px] !min-h-[34px] py-1.5"
                      />
                      <button
                        type="button"
                        onClick={() => applyBulkAniversariantes('append')}
                        className="siscom-btn-secondary flex-1 text-[11px] py-1.5"
                      >
                        Acrescentar
                      </button>
                    </div>
                  </div>
                )}

                {state.aniversariantesList.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={handleSortAniversariantesByHierarchy}
                        className="text-[11px] text-[#CFE0D6] hover:text-white inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 transition-colors cursor-pointer"
                        title="Ordenar por antiguidade (Posto / Graduação)"
                      >
                        <ArrowUpDown className="w-3 h-3 text-[#E5C17B]" />
                        Ordenar por Posto/Grad.
                      </button>
                      <SiscomHoldConfirmButton
                        onConfirm={() => {
                          const previousList = [...state.aniversariantesList];
                          setState((prev) => ({ ...prev, aniversariantesList: [] }));
                          showUndo({
                            message: 'Lista de aniversariantes limpa.',
                            onUndo: () =>
                              setState((prev) => ({ ...prev, aniversariantesList: previousList })),
                          });
                        }}
                        fillTone="danger"
                        holdDurationMs={800}
                        label="Segure: Limpar"
                        holdingLabel="Limpando..."
                        className="siscom-btn siscom-btn-danger !min-h-[28px] !px-2 text-[11px]"
                      />
                    </div>
                    <div className="max-h-[260px] overflow-y-auto space-y-1.5 pr-1">
                    {state.aniversariantesList.map((row, idx) => (
                      <div
                        key={row.id}
                        className="grid grid-cols-[78px_1fr_auto] items-center gap-1.5 bg-black/25 border border-white/[0.08] rounded-lg p-1.5"
                      >
                        <input
                          type="text"
                          value={row.rank}
                          onChange={(e) =>
                            setState((prev) => ({
                              ...prev,
                              aniversariantesList: prev.aniversariantesList.map((item) =>
                                item.id === row.id ? { ...item, rank: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="Grad."
                          className="siscom-input text-xs !py-1 !px-1.5"
                        />
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) =>
                            setState((prev) => ({
                              ...prev,
                              aniversariantesList: prev.aniversariantesList.map((item) =>
                                item.id === row.id ? { ...item, name: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="Nome"
                          className="siscom-input text-xs !py-1 !px-2"
                        />
                        <div className="flex items-center">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                aniversariantesList: moveListItem(
                                  prev.aniversariantesList,
                                  idx,
                                  -1
                                ),
                              }))
                            }
                            className="p-1 text-[#9AA8A0] hover:text-white disabled:opacity-25 cursor-pointer"
                            title="Subir"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                aniversariantesList: prev.aniversariantesList.filter(
                                  (item) => item.id !== row.id
                                ),
                              }))
                            }
                            className="p-1 text-red-300/75 hover:text-red-200 cursor-pointer"
                            title="Remover"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          if (kind === 'apresentacao') {
            return (
              <div key="apresentacao" className="siscom-liquid-subcard rounded-xl p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
                    Apresentação de Militares
                  </span>
                  <span className="text-[11px] text-[#98A89F]">
                    {state.apresentacaoList.length} militar(es)
                  </span>
                </div>

                {/* Live Google Forms submissions selector */}
                <ApresentacaoFormsPicker
                  apresentacaoList={state.apresentacaoList}
                  onToggleSubmission={handleToggleFormApresentacaoSubmission}
                  onAddMultipleSubmissions={handleAddMultipleFormSubmissions}
                  onClearFormSubmissions={handleClearFormSubmissionsFromScript}
                  onNotify={showStatus}
                />

                <label className="flex items-center gap-2 text-[12px] text-[#C8D4CD] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.apresentacaoSeparateBoxes}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        apresentacaoSeparateBoxes: e.target.checked,
                      }))
                    }
                    className="accent-[#3A7456]"
                  />
                  Um quadrado individual para cada militar
                </label>

                <div className="space-y-2.5">
                  {state.apresentacaoList.map((m, idx) => (
                    <div
                      key={m.id}
                      className="rounded-lg bg-black/30 border border-white/[0.1] p-2.5 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#A7C7B5]">
                          Militar {idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                apresentacaoList: moveListItem(prev.apresentacaoList, idx, -1),
                              }))
                            }
                            className="p-1 text-[#9AA8A0] hover:text-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === state.apresentacaoList.length - 1}
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                apresentacaoList: moveListItem(prev.apresentacaoList, idx, 1),
                              }))
                            }
                            className="p-1 text-[#9AA8A0] hover:text-white disabled:opacity-25 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeApresentacaoMilitary(m.id)}
                            className="p-1 text-red-300/80 hover:text-red-200 cursor-pointer"
                            title="Remover militar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-[54px_1fr_1fr] gap-1.5">
                        <select
                          aria-label="Artigo do militar"
                          value={m.gender === 'F' ? 'F' : 'M'}
                          onChange={(e) =>
                            updateApresentacaoMilitary(m.id, {
                              gender: e.target.value as MilitaryGender,
                            })
                          }
                          className="siscom-input text-xs !px-1.5"
                        >
                          <option value="M">O</option>
                          <option value="F">A</option>
                        </select>
                        <input
                          list="roteiro-rank-datalist"
                          type="text"
                          value={m.rank}
                          onChange={(e) =>
                            updateApresentacaoMilitary(m.id, { rank: e.target.value })
                          }
                          placeholder="Posto/Grad"
                          className="siscom-input text-xs"
                        />
                        <input
                          type="text"
                          value={m.branch}
                          onChange={(e) =>
                            updateApresentacaoMilitary(m.id, { branch: e.target.value })
                          }
                          placeholder="Arma/Quadro"
                          className="siscom-input text-xs"
                        />
                      </div>

                      <input
                        type="text"
                        value={m.fullName}
                        onChange={(e) =>
                          updateApresentacaoMilitary(m.id, { fullName: e.target.value })
                        }
                        placeholder="Nome completo do militar"
                        className="siscom-input w-full text-xs"
                      />

                      <input
                        type="text"
                        value={m.warName || ''}
                        onChange={(e) =>
                          updateApresentacaoMilitary(m.id, { warName: e.target.value })
                        }
                        placeholder="Nome de guerra (opcional — cartão do Comandante)"
                        className="siscom-input w-full text-xs"
                      />

                      <input
                        type="text"
                        value={m.originOm}
                        onChange={(e) =>
                          updateApresentacaoMilitary(m.id, { originOm: e.target.value })
                        }
                        placeholder="Oriundo de (ex.: Escola de Aperfeiçoamento de Oficiais)"
                        className="siscom-input w-full text-xs"
                      />

                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={m.birthDate || ''}
                          onChange={(e) =>
                            updateApresentacaoMilitary(m.id, { birthDate: e.target.value })
                          }
                          placeholder="Data nasc. (ex.: 18/06/1993)"
                          className="siscom-input w-full text-xs"
                        />
                        <input
                          type="text"
                          value={m.birthCityState || ''}
                          onChange={(e) =>
                            updateApresentacaoMilitary(m.id, { birthCityState: e.target.value })
                          }
                          placeholder="Cidade/UF (ex.: Rio de Janeiro - RJ)"
                          className="siscom-input w-full text-xs"
                        />
                      </div>

                      {/* Cônjuge (Esposa / Marido) */}
                      <div className="pt-1.5 border-t border-white/[0.08] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#B9C7BF]">
                            Cônjuge (Esposa / Marido)
                          </span>
                          <div className="inline-flex rounded-md border border-white/15 bg-black/35 overflow-hidden text-[10.5px]">
                            <button
                              type="button"
                              onClick={() =>
                                updateApresentacaoMilitary(m.id, { hasSpouse: false })
                              }
                              className={`px-2 py-0.5 transition-colors cursor-pointer ${
                                !m.hasSpouse
                                  ? 'bg-[#2A5740] text-white font-semibold'
                                  : 'text-[#9AA8A0] hover:text-white'
                              }`}
                            >
                              Não
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateApresentacaoMilitary(m.id, {
                                  hasSpouse: true,
                                  spouseGender:
                                    m.spouseGender || (m.gender === 'F' ? 'M' : 'F'),
                                })
                              }
                              className={`px-2 py-0.5 transition-colors cursor-pointer ${
                                m.hasSpouse
                                  ? 'bg-[#2A5740] text-white font-semibold'
                                  : 'text-[#9AA8A0] hover:text-white'
                              }`}
                            >
                              Sim
                            </button>
                          </div>
                        </div>

                        {m.hasSpouse && (
                          <div className="grid grid-cols-[96px_1fr] gap-1.5">
                            <select
                              aria-label="Tipo de cônjuge"
                              value={m.spouseGender === 'M' ? 'M' : 'F'}
                              onChange={(e) =>
                                updateApresentacaoMilitary(m.id, {
                                  spouseGender: e.target.value as MilitaryGender,
                                })
                              }
                              className="siscom-input text-xs !px-1.5"
                            >
                              <option value="F">Esposa (Srª)</option>
                              <option value="M">Marido (Sr)</option>
                            </select>
                            <input
                              type="text"
                              value={m.spouseName || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                const patch: Partial<ApresentacaoMilitary> = { spouseName: val };
                                if (!(m.spouseName || '').trim() && val.trim().includes(' ')) {
                                  patch.spouseGender = inferPersonGenderFromName(val);
                                }
                                updateApresentacaoMilitary(m.id, patch);
                              }}
                              placeholder={
                                m.spouseGender === 'M'
                                  ? 'Nome completo do marido'
                                  : 'Nome completo da esposa'
                              }
                              className="siscom-input w-full text-xs"
                            />
                          </div>
                        )}
                      </div>

                      {/* Filhos */}
                      <div className="pt-1.5 border-t border-white/[0.08] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#B9C7BF]">
                            Tem filhos?
                          </span>
                          <div className="inline-flex rounded-md border border-white/15 bg-black/35 overflow-hidden text-[10.5px]">
                            <button
                              type="button"
                              onClick={() =>
                                updateApresentacaoMilitary(m.id, { hasChildren: false })
                              }
                              className={`px-2 py-0.5 transition-colors cursor-pointer ${
                                !m.hasChildren
                                  ? 'bg-[#2A5740] text-white font-semibold'
                                  : 'text-[#9AA8A0] hover:text-white'
                              }`}
                            >
                              Não
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateApresentacaoMilitary(m.id, {
                                  hasChildren: true,
                                  children:
                                    m.children && m.children.length > 0
                                      ? m.children
                                      : [
                                          {
                                            id: createRoteiroId('filho'),
                                            name: '',
                                            gender: 'M',
                                          },
                                        ],
                                })
                              }
                              className={`px-2 py-0.5 transition-colors cursor-pointer ${
                                m.hasChildren
                                  ? 'bg-[#2A5740] text-white font-semibold'
                                  : 'text-[#9AA8A0] hover:text-white'
                              }`}
                            >
                              Sim
                            </button>
                          </div>
                        </div>

                        {m.hasChildren && (
                          <div className="space-y-1.5">
                            {(m.children || []).map((child, childIdx) => (
                              <div
                                key={child.id}
                                className="grid grid-cols-[62px_1fr_auto] items-center gap-1.5"
                              >
                                <select
                                  aria-label={`Artigo do filho ${childIdx + 1}`}
                                  value={child.gender === 'F' ? 'F' : 'M'}
                                  onChange={(e) =>
                                    updateApresentacaoChild(m.id, child.id, {
                                      gender: e.target.value as MilitaryGender,
                                    })
                                  }
                                  className="siscom-input text-xs !px-1.5"
                                >
                                  <option value="M">DO</option>
                                  <option value="F">DA</option>
                                </select>
                                <input
                                  type="text"
                                  value={child.name}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const patch: Partial<ApresentacaoChild> = { name: val };
                                    if (!child.name.includes(' ') && val.includes(' ')) {
                                      patch.gender = inferPersonGenderFromName(val);
                                    }
                                    updateApresentacaoChild(m.id, child.id, patch);
                                  }}
                                  placeholder={`Nome completo do(a) filho(a) ${childIdx + 1}`}
                                  className="siscom-input w-full text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => removeApresentacaoChild(m.id, child.id)}
                                  className="p-1 text-red-300/75 hover:text-red-200 cursor-pointer"
                                  title="Remover filho(a)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => addApresentacaoChild(m.id)}
                              className="w-full py-1 px-2 rounded-md border border-dashed border-white/20 hover:border-[#7CB698]/60 bg-white/[0.03] hover:bg-[#1D3E2D]/40 text-[11px] text-[#CFE0D6] inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              Adicionar filho(a)
                            </button>
                          </div>
                        )}
                      </div>

                      <input
                        type="text"
                        value={m.reasonOrRole}
                        onChange={(e) =>
                          updateApresentacaoMilitary(m.id, { reasonOrRole: e.target.value })
                        }
                        placeholder="Observação / Função na OM (opcional)"
                        className="siscom-input w-full text-xs"
                      />

                      <div className="pt-1.5 border-t border-white/[0.08] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#D8B870]">
                            Cursos e Estágios
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              handleOrganizeCoursesByYear(m.id, m.coursesAndInternships || '')
                            }
                            title="Organizar texto colado por ano em ordem cronológica"
                            className="px-2 py-0.5 rounded bg-[#2A5740]/75 hover:bg-[#356C50] border border-[#7CB698]/40 text-[10.5px] font-medium text-[#E5F4EC] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowUpDown className="w-3 h-3" />
                            Organizar por ano
                          </button>
                        </div>
                        <textarea
                          rows={4}
                          value={m.coursesAndInternships || ''}
                          onChange={(e) =>
                            updateApresentacaoMilitary(m.id, {
                              coursesAndInternships: e.target.value,
                            })
                          }
                          onPaste={(e) => {
                            const pasted = e.clipboardData.getData('text/plain');
                            const el = e.currentTarget;
                            const isReplacingAll =
                              !(m.coursesAndInternships || '').trim() ||
                              (el.selectionStart === 0 &&
                                el.selectionEnd === el.value.length);
                            if (pasted && isReplacingAll) {
                              const organized = organizeCoursesAndInternshipsByYearDetailed(pasted);
                              if (organized.yearsCount > 0 && organized.formatted) {
                                e.preventDefault();
                                updateApresentacaoMilitary(m.id, {
                                  coursesAndInternships: organized.formatted,
                                });
                                showStatus(
                                  `Cursos organizados automaticamente em ${organized.yearsCount} ano(s).`
                                );
                              }
                            }
                          }}
                          placeholder={'Cole aqui os cursos e estágios (ex.: 2021 - Curso...)\nAo colar ou clicar em "Organizar por ano", o texto é ordenado por ano.'}
                          className="siscom-input w-full text-xs leading-relaxed resize-y"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={addApresentacaoMilitary}
                  className="siscom-btn-primary w-full text-xs py-2 inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar outro militar
                </button>
              </div>
            );
          }

          if (kind === 'despedida') {
            return (
              <div key="despedida" className="siscom-liquid-subcard rounded-xl p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
                    Despedida de Militares
                  </span>
                  <span className="text-[11px] text-[#98A89F]">
                    {state.despedidaList.length} militar(es)
                  </span>
                </div>

                <p className="text-[11px] text-[#9EB0A6] leading-snug">
                  Cada militar gera os 5 quadrados em sequência (destaque, leitura da Ref.
                  Elogiosa, palavra, entrega e retorno). Até 3 militares são citados nominalmente
                  na finalidade da cerimônia.
                </p>

                <div className="space-y-2.5">
                  {state.despedidaList.map((m, idx) => (
                    <div
                      key={m.id}
                      className="rounded-lg bg-black/30 border border-white/[0.1] p-2.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-[#A7C7B5]">
                          Militar {idx + 1} que se despede
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                despedidaList: moveListItem(prev.despedidaList, idx, -1),
                              }))
                            }
                            className="p-1 text-[#9AA8A0] hover:text-white disabled:opacity-25 cursor-pointer"
                            title="Subir na ordem"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === state.despedidaList.length - 1}
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                despedidaList: moveListItem(prev.despedidaList, idx, 1),
                              }))
                            }
                            className="p-1 text-[#9AA8A0] hover:text-white disabled:opacity-25 cursor-pointer"
                            title="Descer na ordem"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeDespedidaMilitary(m.id)}
                            className="p-1 text-red-300/80 hover:text-red-200 cursor-pointer"
                            title="Remover militar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Militar que se despede */}
                      <div className="grid grid-cols-[54px_1fr_1fr] gap-1.5">
                        <select
                          aria-label="Artigo do militar que se despede"
                          value={m.gender === 'F' ? 'F' : 'M'}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, {
                              gender: e.target.value as MilitaryGender,
                            })
                          }
                          className="siscom-input text-xs !px-1.5"
                        >
                          <option value="M">O</option>
                          <option value="F">A</option>
                        </select>
                        <input
                          list="roteiro-rank-datalist"
                          type="text"
                          value={m.rank}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, { rank: e.target.value })
                          }
                          placeholder="Posto/Grad (ex.: 3º SARGENTO)"
                          className="siscom-input text-xs"
                        />
                        <input
                          type="text"
                          value={m.branch || ''}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, { branch: e.target.value })
                          }
                          placeholder="Arma/Quadro"
                          className="siscom-input text-xs"
                        />
                      </div>

                      <input
                        type="text"
                        value={m.fullName}
                        onChange={(e) =>
                          updateDespedidaMilitary(m.id, { fullName: e.target.value })
                        }
                        placeholder="Nome completo / de guerra (ex.: PAULO SILVA)"
                        className="siscom-input w-full text-xs"
                      />

                      <div className="grid grid-cols-1 gap-1.5">
                        <input
                          type="text"
                          value={m.destinationOm || ''}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, { destinationOm: e.target.value })
                          }
                          placeholder="OM de destino (opcional — cartão do Comandante)"
                          className="siscom-input w-full text-xs"
                        />
                        <input
                          type="text"
                          value={m.reason || ''}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, { reason: e.target.value })
                          }
                          placeholder="Motivo da despedida (ex.: Transferência, Reserva)"
                          className="siscom-input w-full text-xs"
                        />
                      </div>

                      {/* Quem fará a leitura da Referência Elogiosa */}
                      <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#D8B870]">
                            Quem lerá a Ref. Elogiosa
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateDespedidaMilitary(m.id, getCommanderReaderDefaults())
                            }
                            className="text-[10.5px] text-[#9BC9AE] hover:underline cursor-pointer"
                          >
                            Usar Cmt Btl
                          </button>
                        </div>

                        <div className="grid grid-cols-[54px_1fr] gap-1.5">
                          <select
                            aria-label="Artigo de quem lerá a referência elogiosa"
                            value={m.readerGender === 'F' ? 'F' : 'M'}
                            onChange={(e) =>
                              updateDespedidaMilitary(m.id, {
                                readerGender: e.target.value as MilitaryGender,
                              })
                            }
                            className="siscom-input text-xs !px-1.5"
                          >
                            <option value="M">O</option>
                            <option value="F">A</option>
                          </select>
                          <input
                            list="roteiro-rank-datalist"
                            type="text"
                            value={m.readerRank ?? ''}
                            onChange={(e) =>
                              updateDespedidaMilitary(m.id, { readerRank: e.target.value })
                            }
                            placeholder="Posto/Grad (ex.: TENENTE-CORONEL)"
                            className="siscom-input text-xs"
                          />
                        </div>

                        <input
                          type="text"
                          value={m.readerWarName ?? ''}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, { readerWarName: e.target.value })
                          }
                          placeholder="Nome de guerra (ex.: FERREIRA GOMES)"
                          className="siscom-input w-full text-xs"
                        />

                        <input
                          type="text"
                          value={m.readerRole ?? ''}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, { readerRole: e.target.value })
                          }
                          placeholder="Função (ex.: COMANDANTE DO BATALHÃO)"
                          className="siscom-input w-full text-xs"
                        />
                      </div>

                      {/* Entrega da Ref. Elogiosa e lembrança */}
                      <div className="pt-2 border-t border-white/[0.08] space-y-1">
                        <label className="text-[10.5px] font-medium text-[#9EB0A6] block">
                          Quem entregará a Ref. Elogiosa e lembrança (opcional)
                        </label>
                        <input
                          type="text"
                          value={m.giftPresenterOverride ?? ''}
                          onChange={(e) =>
                            updateDespedidaMilitary(m.id, {
                              giftPresenterOverride: e.target.value,
                            })
                          }
                          placeholder={`Padrão: ${state.opening.authorityShortSpeaker.trim() || 'O TENENTE-CORONEL FERREIRA GOMES'}`}
                          className="siscom-input w-full text-xs"
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={addDespedidaMilitary}
                  className="siscom-btn-primary w-full text-xs py-2 inline-flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar outro militar
                </button>
              </div>
            );
          }

          // Promoção
          return (
            <div key="promocao" className="siscom-liquid-subcard rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
                  Promoção de Militares
                </span>
                <span className="text-[11px] text-[#98A89F]">
                  {state.promocaoList.length} militar(es)
                </span>
              </div>

              {/* Padrão Regimento Sampaio preset + título do 1º quadro */}
              <div className="rounded-lg bg-black/25 border border-white/[0.08] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-[#9EB0A6]">Título do 1º quadro</label>
                  <button
                    type="button"
                    onClick={handleApplyRegimentoPromocaoPreset}
                    className="text-[10.5px] font-medium px-2 py-0.5 rounded bg-[#1E3B2C]/80 hover:bg-[#274D3A] border border-[#7CB698]/35 text-[#DDF2E6] cursor-pointer transition-colors"
                  >
                    Padrão Regimento (Times 12pt)
                  </button>
                </div>
                <input
                  type="text"
                  value={state.promocaoHeaderTitle}
                  onChange={(e) =>
                    setState((prev) => ({ ...prev, promocaoHeaderTitle: e.target.value }))
                  }
                  placeholder="PROMOÇÃO DE MILITAR"
                  className="siscom-input w-full text-xs"
                />
              </div>

              {/* Transcrição do Boletim — Upload de Arquivos (PDF, Word, Imagens, Planilhas, TXT) */}
              <div className="rounded-lg bg-[#0F1B15]/80 border border-[#C8A461]/30 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#E5C17B] inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5" />
                    Transcrição do Boletim
                  </span>
                  <span className="text-[10.5px] text-[#98A89F]">
                    {state.promocaoBulletins.length} bloco(s)
                  </span>
                </div>

                {/* Replace / Append mode toggle */}
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#B7C7BE]">
                  <span>Ao subir arquivos:</span>
                  <div className="inline-flex rounded-md overflow-hidden border border-white/15 bg-black/30">
                    <button
                      type="button"
                      onClick={() => setPromocaoImportMode('replace')}
                      className={`px-2 py-0.5 text-[10.5px] cursor-pointer transition-colors ${
                        promocaoImportMode === 'replace'
                          ? 'bg-[#2C5540] text-white font-semibold'
                          : 'text-[#9EB0A6] hover:text-white'
                      }`}
                    >
                      Substituir
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromocaoImportMode('append')}
                      className={`px-2 py-0.5 text-[10.5px] cursor-pointer transition-colors ${
                        promocaoImportMode === 'append'
                          ? 'bg-[#2C5540] text-white font-semibold'
                          : 'text-[#9EB0A6] hover:text-white'
                      }`}
                    >
                      Acrescentar
                    </button>
                  </div>
                </div>

                {/* Dropzone / Multi-file Upload */}
                <input
                  ref={promocaoFileInputRef}
                  type="file"
                  multiple
                  accept={ROTEIRO_PROMOCAO_IMPORT_ACCEPT}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handleImportPromocaoFiles(e.target.files);
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={promocaoImporting}
                  onClick={() => promocaoFileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPromocaoDragOver(true);
                  }}
                  onDragLeave={() => setPromocaoDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPromocaoDragOver(false);
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      void handleImportPromocaoFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`w-full rounded-lg border border-dashed px-3 py-3 text-center transition-all cursor-pointer disabled:opacity-60 ${
                    promocaoDragOver
                      ? 'border-[#E5C17B] bg-[#24382D]/70'
                      : 'border-[#C8A461]/45 bg-black/25 hover:bg-[#192820]/70 hover:border-[#E5C17B]/75'
                  }`}
                >
                  {promocaoImporting ? (
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-2 text-xs text-[#F4E6C4]">
                        <Loader2 className="w-4 h-4 animate-spin text-[#E5C17B]" />
                        <span>Extraindo boletim e promovidos...</span>
                      </div>
                      {promocaoImportProgress && (
                        <div className="space-y-1">
                          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-[#C9A961] transition-all duration-300"
                              style={{ width: `${Math.max(8, promocaoImportProgress.percent)}%` }}
                            />
                          </div>
                          <p className="text-[10.5px] text-[#A9B9B0] truncate">
                            {promocaoImportProgress.label}
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1">
                      <FileUp className="w-4 h-4 text-[#E5C17B]" />
                      <span className="text-[11.5px] font-semibold text-[#F4E6C4]">
                        Subir Boletim / Portaria de Promoção
                      </span>
                      <span className="text-[10px] text-[#98A89F]">
                        PDF, Word, Imagem, Planilha ou TXT • Extrai nomes e transcrição
                      </span>
                    </div>
                  )}
                </button>

                {promocaoImportError && (
                  <div className="rounded-lg bg-red-950/55 border border-red-400/35 px-2.5 py-2 text-[11px] text-red-200 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-300" />
                    <span>{promocaoImportError}</span>
                  </div>
                )}

                {/* Editable Bulletin Blocks */}
                {state.promocaoBulletins.length > 0 && (
                  <div className="space-y-2">
                    {state.promocaoBulletins.map((b, bIdx) => (
                      <div
                        key={b.id}
                        className="rounded-lg bg-black/35 border border-white/[0.1] p-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <input
                            type="text"
                            value={b.referenceLabel}
                            onChange={(e) =>
                              updatePromocaoBulletin(b.id, { referenceLabel: e.target.value })
                            }
                            placeholder={`Referência do Boletim ${bIdx + 1}`}
                            className="siscom-input flex-1 text-[11px] !py-1"
                          />
                          <button
                            type="button"
                            onClick={() => removePromocaoBulletin(b.id)}
                            title="Remover boletim"
                            className="p-1 text-red-300/80 hover:text-red-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <textarea
                          value={b.transcriptionText}
                          onChange={(e) =>
                            updatePromocaoBulletin(b.id, { transcriptionText: e.target.value })
                          }
                          rows={4}
                          placeholder="Texto da transcrição do Boletim / Portaria..."
                          className="siscom-input w-full text-[11px] leading-relaxed resize-y"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={addPromocaoBulletin}
                    className="siscom-btn-secondary text-[11px] py-1.5 inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    Adicionar boletim
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateBulletinFromPromocaoList}
                    className="siscom-btn-secondary text-[11px] py-1.5 inline-flex items-center justify-center gap-1"
                  >
                    <Sparkles className="w-3 h-3 text-[#D8B870]" />
                    Gerar pela lista
                  </button>
                </div>
              </div>

              {/* Opções dos quadros */}
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-[12px] text-[#C8D4CD] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.promocaoSeparateBoxes}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        promocaoSeparateBoxes: e.target.checked,
                      }))
                    }
                    className="accent-[#3A7456]"
                  />
                  Um quadrado individual para cada militar
                </label>
                <label className="flex items-center gap-2 text-[12px] text-[#C8D4CD] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.promocaoIncludeInsignia}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        promocaoIncludeInsignia: e.target.checked,
                      }))
                    }
                    className="accent-[#3A7456]"
                  />
                  Incluir quadrado de Imposição de Insígnias
                </label>
                <label className="flex items-center gap-2 text-[12px] text-[#C8D4CD] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={state.promocaoIncludeReturn}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        promocaoIncludeReturn: e.target.checked,
                      }))
                    }
                    className="accent-[#3A7456]"
                  />
                  Incluir retorno ao lugar no auditório/recinto
                </label>
              </div>

              {/* Lista de Militares Promovidos */}
              <div className="space-y-2.5">
                {state.promocaoList.map((m, idx) => (
                  <div
                    key={m.id}
                    className="rounded-lg bg-black/30 border border-white/[0.1] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#A7C7B5]">
                        Militar {idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              promocaoList: moveListItem(prev.promocaoList, idx, -1),
                            }))
                          }
                          className="p-1 text-[#9AA8A0] hover:text-white disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === state.promocaoList.length - 1}
                          onClick={() =>
                            setState((prev) => ({
                              ...prev,
                              promocaoList: moveListItem(prev.promocaoList, idx, 1),
                            }))
                          }
                          className="p-1 text-[#9AA8A0] hover:text-white disabled:opacity-25 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removePromocaoMilitary(m.id)}
                          className="p-1 text-red-300/80 hover:text-red-200 cursor-pointer"
                          title="Remover militar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        list="roteiro-rank-datalist"
                        type="text"
                        value={m.previousRank}
                        onChange={(e) =>
                          updatePromocaoMilitary(m.id, { previousRank: e.target.value })
                        }
                        placeholder="Posto/Grad anterior"
                        className="siscom-input text-xs"
                      />
                      <input
                        list="roteiro-rank-datalist"
                        type="text"
                        value={m.newRank}
                        onChange={(e) =>
                          updatePromocaoMilitary(m.id, { newRank: e.target.value })
                        }
                        placeholder="Novo Posto/Grad"
                        className="siscom-input text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={m.warName || ''}
                        onChange={(e) =>
                          updatePromocaoMilitary(m.id, { warName: e.target.value })
                        }
                        placeholder="Nome de guerra (destaque)"
                        className="siscom-input text-xs"
                      />
                      <input
                        type="text"
                        value={m.branch}
                        onChange={(e) =>
                          updatePromocaoMilitary(m.id, { branch: e.target.value })
                        }
                        placeholder="Arma/Quadro"
                        className="siscom-input text-xs"
                      />
                    </div>

                    <input
                      type="text"
                      value={m.fullName}
                      onChange={(e) =>
                        updatePromocaoMilitary(m.id, { fullName: e.target.value })
                      }
                      placeholder="Nome completo (boletim)"
                      className="siscom-input w-full text-xs"
                    />

                    <input
                      type="text"
                      value={m.criterionOrDate}
                      onChange={(e) =>
                        updatePromocaoMilitary(m.id, { criterionOrDate: e.target.value })
                      }
                      placeholder="Critério / Data (ex.: POR MERECIMENTO A CONTAR DE...)"
                      className="siscom-input w-full text-xs"
                    />
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={addPromocaoMilitary}
                className="siscom-btn-primary w-full text-xs py-2 inline-flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar outro militar
              </button>
            </div>
          );
  };

  const renderSolenidadesForm = () => {
    if (state.enabledCeremonies.length === 0) {
      return (
        <div className="siscom-liquid-subcard rounded-xl p-4 text-center space-y-2.5">
          <Users className="w-6 h-6 mx-auto text-[#D8B870]/80" />
          <p className="text-[12.5px] text-[#C8D4CD]">
            Nenhuma solenidade selecionada.
          </p>
          <button
            type="button"
            onClick={() => {
              setLeftTab('abertura');
              if (isTabletPortrait) setTabletDrawer('abertura');
            }}
            className="siscom-btn-primary text-xs px-3 py-2"
          >
            Escolher solenidades
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {state.enabledCeremonies.map((kind) => renderCeremonyKindEditor(kind))}
      </div>
    );
  };

  const renderCommanderDadosForm = () => (
    <div className="space-y-4">
      {/* Seletor combinável dos 3 roteiros do Comandante (sem Aniversariantes) */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
            Roteiros no Cartão
          </span>
          <span className="text-[11px] text-[#98A89F]">
            {commanderCeremonies.length}{' '}
            {commanderCeremonies.length === 1 ? 'selecionado' : 'combinados'}
          </span>
        </div>
        <p className="text-[11.5px] text-[#9EB0A6] leading-snug">
          Marque um roteiro isolado ou combine vários no mesmo cartão A4. Aniversariantes permanece
          somente na parte Cerimonial.
        </p>

        <div className="space-y-1.5">
          {COMMANDER_CEREMONY_KINDS.map((kind) => {
            const meta = COMMANDER_CEREMONY_META[kind];
            const orderIdx = commanderCeremonies.indexOf(kind);
            const active = orderIdx !== -1;

            return (
              <div
                key={kind}
                className={`rounded-lg border px-2.5 py-2 transition-colors ${
                  active
                    ? 'bg-[#224432]/55 border-[#7CB698]/45 text-white'
                    : 'bg-black/25 border-white/[0.09] text-[#C8D4CD] hover:border-white/[0.2]'
                }`}
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleCommanderCeremony(kind)}
                    className="flex items-center gap-2.5 flex-1 text-left cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                        active
                          ? 'bg-[#3A7456] border-[#8AC0A3] text-white'
                          : 'border-white/30 bg-black/30'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium leading-tight flex items-center gap-1.5">
                        <span className="truncate">{meta.shortLabel}</span>
                        {active && commanderCeremonies.length > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-black/35 text-[10px] font-mono text-[#F3D797]">
                            {orderIdx + 1}º
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  {active && commanderCeremonies.length > 1 && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={orderIdx === 0}
                        onClick={() => moveCommanderCeremonyOrder(kind, -1)}
                        title="Subir na ordem"
                        className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={orderIdx === commanderCeremonies.length - 1}
                        onClick={() => moveCommanderCeremonyOrder(kind, 1)}
                        title="Descer na ordem"
                        className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Local da Solenidade (compartilhado com Abertura) */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
          Local da Solenidade
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {LOCAL_PRESETS.map((preset) => {
            const active = state.opening.localPreset === preset.value;
            return (
              <button
                key={preset.value}
                type="button"
                onClick={() => updateOpening('localPreset', preset.value)}
                className={`px-2.5 py-1.5 rounded-lg text-[12px] font-medium border text-left cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#2D5A43]/80 border-[#8AC0A3]/60 text-white'
                    : 'bg-black/25 border-white/[0.1] text-[#C8D4CD] hover:bg-white/[0.06]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        {state.opening.localPreset === 'CUSTOM' && (
          <input
            type="text"
            value={state.opening.localCustom}
            onChange={(e) => updateOpening('localCustom', e.target.value)}
            placeholder="Nome do local (ex.: QUADRA POLIESPORTIVA)"
            className="siscom-input w-full text-xs"
          />
        )}
      </div>

      {/* Editores compartilhados dos militares dos roteiros selecionados */}
      {commanderCeremonies.map((kind) => renderCeremonyKindEditor(kind))}
    </div>
  );

  const renderFechoForm = () => (
    <div className="space-y-4">
      {/* Uso da palavra */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
            Uso da Palavra
          </span>
          <input
            type="checkbox"
            checked={state.includeSpeech}
            onChange={(e) => setState((prev) => ({ ...prev, includeSpeech: e.target.checked }))}
            className="accent-[#3A7456]"
          />
        </label>

        {state.includeSpeech && (
          <div className="space-y-2">
            <div>
              <label className="siscom-label mb-1" htmlFor="roteiro-speaker-short">
                Quem fará uso da palavra
              </label>
              <input
                id="roteiro-speaker-short"
                type="text"
                value={state.opening.authorityShortSpeaker}
                onChange={(e) => updateOpening('authorityShortSpeaker', e.target.value)}
                placeholder="O TENENTE-CORONEL FERREIRA GOMES"
                className="siscom-input w-full text-xs"
              />
            </div>
            <div>
              <label className="siscom-label mb-1" htmlFor="roteiro-speech-custom">
                Texto personalizado (opcional)
              </label>
              <textarea
                id="roteiro-speech-custom"
                rows={2}
                value={state.speechTextOverride}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, speechTextOverride: e.target.value }))
                }
                placeholder="Deixe vazio para usar o texto automático"
                className="siscom-input w-full text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* Encerramento */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
            Encerramento
          </span>
          <input
            type="checkbox"
            checked={state.includeClosing}
            onChange={(e) => setState((prev) => ({ ...prev, includeClosing: e.target.checked }))}
            className="accent-[#3A7456]"
          />
        </label>

        {state.includeClosing && (
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-[12px] text-[#C8D4CD] cursor-pointer">
              <input
                type="checkbox"
                checked={state.includeDoorGreetings}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, includeDoorGreetings: e.target.checked }))
                }
                className="accent-[#3A7456]"
              />
              Incluir cumprimentos à porta do recinto
            </label>
            <div>
              <label className="siscom-label mb-1" htmlFor="roteiro-closing-custom">
                Texto personalizado do encerramento (opcional)
              </label>
              <textarea
                id="roteiro-closing-custom"
                rows={3}
                value={state.closingTextOverride}
                onChange={(e) =>
                  setState((prev) => ({ ...prev, closingTextOverride: e.target.value }))
                }
                placeholder="Deixe vazio para usar o encerramento padrão"
                className="siscom-input w-full text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* Quadrados extras */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
            Quadrados Extras
          </span>
          <button
            type="button"
            onClick={addCustomBox}
            className="text-[11.5px] text-[#9DD4B4] hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar
          </button>
        </div>

        {state.customBoxes.length === 0 ? (
          <p className="text-[11.5px] text-[#90A097]">
            Adicione blocos extras como Hino Nacional, Oração do Infante ou entrega de diplomas.
          </p>
        ) : (
          <div className="space-y-2">
            {state.customBoxes.map((box) => (
              <div
                key={box.id}
                className="rounded-lg bg-black/30 border border-white/[0.1] p-2 space-y-1.5"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={box.label}
                    onChange={(e) =>
                      setState((prev) => ({
                        ...prev,
                        customBoxes: prev.customBoxes.map((b) =>
                          b.id === box.id ? { ...b, label: e.target.value } : b
                        ),
                      }))
                    }
                    placeholder="Etiqueta do quadrado"
                    className="siscom-input flex-1 text-xs !py-1"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        customBoxes: prev.customBoxes.filter((b) => b.id !== box.id),
                      }))
                    }
                    className="p-1 text-red-300/80 hover:text-red-200 cursor-pointer"
                    title="Remover quadrado"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={box.text}
                  onChange={(e) =>
                    setState((prev) => ({
                      ...prev,
                      customBoxes: prev.customBoxes.map((b) =>
                        b.id === box.id ? { ...b, text: e.target.value } : b
                      ),
                    }))
                  }
                  placeholder="Texto do quadrado"
                  className="siscom-input w-full text-xs"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modelos Salvos */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
          Roteiros Salvos
        </span>

        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={saveTemplateName}
            onChange={(e) => setSaveTemplateName(e.target.value)}
            placeholder="Nome para salvar (opcional)"
            className="siscom-input flex-1 text-xs"
          />
          <button
            type="button"
            onClick={handleSaveTemplate}
            className="siscom-btn-primary text-xs px-3 py-2 inline-flex items-center gap-1 shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            Salvar
          </button>
        </div>

        {state.savedTemplates.length > 0 && (
          <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1">
            {state.savedTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-black/28 border border-white/[0.08] px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-[#E8EEEA] truncate">
                    {tpl.name}
                  </div>
                  <div className="text-[10.5px] text-[#93A49B]">
                    {tpl.updatedAt} •{' '}
                    {tpl.ceremonies.map((c) => CEREMONY_META[c].shortLabel).join(' + ')}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleLoadTemplate(tpl)}
                    className="p-1.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[#DCE6E0] cursor-pointer"
                    title="Abrir roteiro salvo"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(tpl.id)}
                    className="p-1.5 rounded bg-red-950/40 hover:bg-red-900/60 text-red-300 cursor-pointer"
                    title="Excluir salvo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderSalvosForm = () => (
    <ModuleArchivePanel<Omit<RoteiroDocumentState, 'savedTemplates'>>
      moduleKind="roteiros"
      uid={userUid}
      itemLabelSingular="Roteiro"
      itemLabelPlural="Roteiros"
      activeDocId={activeArchiveMeta?.id || null}
      activeDocTitle={activeArchiveMeta?.title || null}
      activeDocFolderId={activeArchiveMeta?.folderId || ''}
      getSuggestedTitle={() => effectiveTitle}
      getSummary={() =>
        state.enabledCeremonies.map((c) => CEREMONY_META[c].shortLabel).join(' + ') || 'Roteiro'
      }
      getCurrentPayload={() => {
        const { savedTemplates: _ignored, ...rest } = state;
        return JSON.parse(JSON.stringify(rest)) as Omit<RoteiroDocumentState, 'savedTemplates'>;
      }}
      onOpenDoc={handleOpenArchivedRoteiro}
      onActiveDocChange={setActiveArchiveMeta}
      onNotify={showStatus}
    />
  );

  // ── Left Sidebar Shell ─────────────────────────────────────────────────────
  const activeSheetCount = viewMode === 'comandante' ? commanderPages.length : pages.length;

  const leftSidebarContent = (
    <div className="p-3.5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-[#D8B870] shrink-0" />
          <h2 className="text-[13.5px] font-semibold text-[#F0F5F2] truncate">
            Construtor de Roteiro
          </h2>
        </div>
        <span className="text-[11px] font-mono text-[#A4B5AC] shrink-0 tabular-nums">
          {activeSheetCount} {activeSheetCount === 1 ? 'folha' : 'folhas'}
        </span>
      </div>

      {/* Alternância entre a parte Cerimonial atual e a parte Comandante */}
      <SiscomSegmentedTabs<RoteiroViewMode>
        layoutId="roteiros-view-mode"
        size="sm"
        value={viewMode}
        onChange={handleSwitchViewMode}
        options={[
          { value: 'cerimonial', label: 'Cerimonial' },
          { value: 'comandante', label: 'Comandante' },
        ]}
      />

      {viewMode === 'cerimonial' ? (
        <>
          <SiscomSegmentedTabs<LeftTab>
            layoutId="roteiros-left-tabs"
            size="sm"
            value={leftTab}
            onChange={setLeftTab}
            options={[
              { value: 'abertura', label: 'Abertura' },
              {
                value: 'solenidades',
                label: `Solen. (${state.enabledCeremonies.length})`,
              },
              { value: 'fecho', label: 'Fecho' },
              { value: 'salvos', label: 'Salvos' },
            ]}
          />

          {leftTab === 'abertura' && renderAberturaForm()}
          {leftTab === 'solenidades' && renderSolenidadesForm()}
          {leftTab === 'fecho' && renderFechoForm()}
          {leftTab === 'salvos' && renderSalvosForm()}
        </>
      ) : (
        <>
          <SiscomSegmentedTabs<CommanderLeftTab>
            layoutId="roteiros-commander-left-tabs"
            size="sm"
            value={commanderLeftTab}
            onChange={setCommanderLeftTab}
            options={[
              { value: 'dados', label: 'Dados do Cartão' },
              { value: 'salvos', label: 'Salvos' },
            ]}
          />

          {commanderLeftTab === 'dados' && renderCommanderDadosForm()}
          {commanderLeftTab === 'salvos' && renderSalvosForm()}
        </>
      )}

      <datalist id="roteiro-rank-datalist">
        {RANK_SUGGESTIONS.map((rank) => (
          <option key={rank} value={rank} />
        ))}
      </datalist>
    </div>
  );

  // ── Right Sidebar (Word-style Formatting & Export) ─────────────────────────
  const renderStylePanelBody = () => (
    <div className="space-y-3.5">
      {/* Undo / Redo */}
      <div className="siscom-liquid-subcard p-3.5 space-y-2.5">
        <SiscomSectionHeader
          title="Edição na Folha"
          description="Clique em qualquer quadrado na folha A4 para editar ou formatar o texto."
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('undo')}
            className="siscom-btn-secondary siscom-btn-sm"
          >
            <Undo2 className="w-3.5 h-3.5 shrink-0" />
            <span>Desfazer</span>
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('redo')}
            className="siscom-btn-secondary siscom-btn-sm"
          >
            <Redo2 className="w-3.5 h-3.5 shrink-0" />
            <span>Refazer</span>
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('bold')}
            title="Negrito"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('italic')}
            title="Itálico"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('underline')}
            title="Sublinhado"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <Underline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('strikeThrough')}
            title="Tachado"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <Strikethrough className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('removeFormat')}
            title="Limpar formatação"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <Eraser className="w-4 h-4" />
          </button>
        </div>

        {/* Alignment */}
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('justifyLeft')}
            title="Alinhar à esquerda"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('justifyCenter')}
            title="Centralizar"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('justifyRight')}
            title="Alinhar à direita"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <AlignRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('justifyFull')}
            title="Justificar"
            className="h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] flex items-center justify-center text-[#E8EEEA] cursor-pointer transition-colors"
          >
            <AlignJustify className="w-4 h-4" />
          </button>
        </div>

        {/* Text color & Highlight */}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-black/25 border border-white/[0.1] text-xs text-[#D5E0DA] cursor-pointer">
            <span className="inline-flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-[#D8B870]" />
              Cor
            </span>
            <input
              type="color"
              value={textColor}
              onChange={(e) => {
                setTextColor(e.target.value);
                execWordCommand('foreColor', e.target.value);
              }}
              className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-black/25 border border-white/[0.1] text-xs text-[#D5E0DA] cursor-pointer">
            <span className="inline-flex items-center gap-1.5">
              <Highlighter className="w-3.5 h-3.5 text-[#D8B870]" />
              Realce
            </span>
            <input
              type="color"
              value={highlightColor}
              onChange={(e) => {
                setHighlightColor(e.target.value);
                execWordCommand('hiliteColor', e.target.value);
              }}
              className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* Typography & Boxes */}
      <div className="siscom-liquid-subcard p-3.5 space-y-2.5">
        <SiscomSectionHeader title="Tipografia e Quadrados" />

        <div>
          <label className="siscom-label mb-1" htmlFor="roteiro-font-select">
            Fonte
          </label>
          <select
            id="roteiro-font-select"
            value={state.fontFamily}
            onChange={(e) => setState((prev) => ({ ...prev, fontFamily: e.target.value }))}
            className="siscom-select w-full text-xs"
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="siscom-label mb-1" htmlFor="roteiro-size-select">
              Tamanho
            </label>
            <select
              id="roteiro-size-select"
              value={state.fontSizePt}
              onChange={(e) => setState((prev) => ({ ...prev, fontSizePt: e.target.value }))}
              className="siscom-select w-full text-xs"
            >
              {SIZE_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="siscom-label mb-1" htmlFor="roteiro-lh-select">
              Entrelinha
            </label>
            <select
              id="roteiro-lh-select"
              value={state.lineHeight}
              onChange={(e) => setState((prev) => ({ ...prev, lineHeight: e.target.value }))}
              className="siscom-select w-full text-xs"
            >
              {LINE_HEIGHT_OPTIONS.map((lh) => (
                <option key={lh} value={lh}>
                  {lh}x
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="siscom-label mb-1" htmlFor="roteiro-border-select">
              Borda dos quadrados
            </label>
            <select
              id="roteiro-border-select"
              value={String(state.borderWidthPx)}
              onChange={(e) =>
                setState((prev) => ({ ...prev, borderWidthPx: Number(e.target.value) || 1 }))
              }
              className="siscom-select w-full text-xs"
            >
              <option value="1">Fina (1px)</option>
              <option value="1.5">Média (1,5px)</option>
              <option value="2">Forte (2px)</option>
            </select>
          </div>
          <div>
            <label className="siscom-label mb-1" htmlFor="roteiro-zoom-select">
              Zoom da folha
            </label>
            <select
              id="roteiro-zoom-select"
              value={String(zoomPercent)}
              onChange={(e) => setZoomPercent(Number(e.target.value) || 100)}
              className="siscom-select w-full text-xs"
            >
              {ZOOM_OPTIONS.map((z) => (
                <option key={z} value={z}>
                  {z}%
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-[#C8D4CD] pt-0.5">
          <span>Texto em CAIXA ALTA (padrão solenidade)</span>
          <SiscomElasticSwitch
            checked={state.uppercaseMode}
            onChange={(checked) =>
              setState((prev) => ({ ...prev, uppercaseMode: checked }))
            }
            size="sm"
            ariaLabel="Texto em CAIXA ALTA (padrão solenidade)"
          />
        </div>
      </div>

      {/* Padrão do Roteiro (atualiza o padrão oficial deste tipo de solenidade) */}
      <div className="siscom-liquid-subcard p-3.5 space-y-2.5">
        <SiscomSectionHeader
          title="Padrão deste Roteiro"
          meta={activeCustomStandard ? 'Personalizado' : undefined}
        />
        <p className="text-[11.5px] text-[#9EB0A6] leading-relaxed">
          Atualiza o padrão de <strong className="text-[#E6EFEA]">{currentStandardLabel}</strong>{' '}
          (ordem dos quadrados, abertura, fecho, extras e estilo), sem salvar nomes de militares.
        </p>

        <SiscomHoldConfirmButton
          onConfirm={() => void handleUpdateStandardInPlace()}
          loading={savingStandard}
          fillTone="gold"
          holdDurationMs={950}
          icon={<Sparkles className="w-3.5 h-3.5 shrink-0" />}
          label="Segure: Definir como padrão"
          holdingLabel="Atualizando padrão..."
          confirmedLabel="Padrão salvo"
          className="siscom-btn siscom-btn-gold siscom-btn-sm w-full"
          title="Segure para atualizar o padrão oficial deste tipo de roteiro"
        />

        {activeCustomStandard && (
          <div className="grid grid-cols-2 gap-2">
            <SiscomHoldConfirmButton
              onConfirm={handleApplySavedStandard}
              fillTone="gold"
              holdDurationMs={800}
              icon={<Check className="w-3.5 h-3.5 text-[#9BC9AE] shrink-0" />}
              label="Segure: Aplicar"
              holdingLabel="Aplicando..."
              className="siscom-btn siscom-btn-secondary siscom-btn-sm"
              title="Segure para aplicar o padrão salvo neste roteiro"
            />
            <SiscomHoldConfirmButton
              onConfirm={() => void handleResetStandardToOriginal()}
              icon={<RotateCcw className="w-3.5 h-3.5 shrink-0" />}
              label="Segure: Original"
              holdingLabel="Restaurando..."
              className="siscom-btn siscom-btn-danger siscom-btn-sm"
              title="Segure para voltar ao padrão original do sistema"
            />
          </div>
        )}
      </div>

      {/* Export & Document Actions */}
      <div className="siscom-liquid-subcard p-3.5 space-y-2">
        <SiscomSectionHeader title="Exportação e Impressão" />

        <SiscomProgressButton
          type="button"
          actionKind="print"
          onClick={handlePrint}
          icon={<Printer className="w-4 h-4 shrink-0" />}
          label="Imprimir / Salvar PDF"
          doneLabel="Imprimindo"
          className="siscom-btn-primary w-full text-xs"
        />

        <SiscomProgressButton
          type="button"
          actionKind="export"
          onClick={handleExportWord}
          icon={<FileDown className="w-4 h-4 text-[#D8B870] shrink-0" />}
          label="Baixar Word (.doc)"
          doneLabel="Word pronto"
          className="siscom-btn-secondary w-full text-xs"
        />

        {manualOverrideCount > 0 && (
          <SiscomHoldConfirmButton
            onConfirm={handleRestoreAllManualOverrides}
            icon={<RotateCcw className="w-3.5 h-3.5 shrink-0" />}
            label={`Segure p/ restaurar ${manualOverrideCount} ${
              manualOverrideCount === 1 ? 'edição manual' : 'edições manuais'
            }`}
            holdingLabel="Solte para cancelar"
            className="siscom-btn-danger siscom-btn-sm w-full"
          />
        )}

        <div className="pt-1 border-t border-white/[0.07]">
          <SiscomHoldConfirmButton
            onConfirm={handleResetDocument}
            icon={<FilePlus2 className="w-3.5 h-3.5 shrink-0" />}
            label="Segure p/ novo roteiro"
            holdingLabel="Limpando roteiro..."
            className="siscom-btn-danger siscom-btn-sm w-full"
          />
        </div>
      </div>

      {statusMessage && (
        <SiscomAlert tone="success">{statusMessage}</SiscomAlert>
      )}
    </div>
  );

  const renderCommanderRightPanelBody = () => (
    <div className="space-y-3.5">
      <div className="siscom-liquid-subcard p-3.5 space-y-2.5">
        <SiscomSectionHeader
          title="Cartão de Leitura (A4)"
          description="Letra grande, alto contraste e fundo branco na impressão. Todos os dados cadastrados aparecem sem narração cerimonial."
        />

        <div>
          <label className="siscom-label mb-1" htmlFor="commander-fontsize-select">
            Tamanho da letra
          </label>
          <select
            id="commander-fontsize-select"
            value={commanderFontPreset}
            onChange={(e) => setCommanderFontPreset(e.target.value as CommanderFontSizePreset)}
            className="siscom-select w-full text-xs"
          >
            {(Object.keys(COMMANDER_FONT_SIZE_CONFIG) as CommanderFontSizePreset[]).map((key) => (
              <option key={key} value={key}>
                {COMMANDER_FONT_SIZE_CONFIG[key].label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="siscom-label mb-1" htmlFor="commander-zoom-select">
            Zoom da visualização
          </label>
          <select
            id="commander-zoom-select"
            value={String(zoomPercent)}
            onChange={(e) => setZoomPercent(Number(e.target.value) || 100)}
            className="siscom-select w-full text-xs"
          >
            {ZOOM_OPTIONS.map((z) => (
              <option key={z} value={z}>
                {z}%
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="siscom-liquid-subcard p-3.5 space-y-2">
        <SiscomSectionHeader title="Exportação e Impressão" />

        <SiscomProgressButton
          type="button"
          actionKind="print"
          onClick={handlePrint}
          icon={<Printer className="w-4 h-4 shrink-0" />}
          label="Imprimir / Salvar PDF"
          doneLabel="Imprimindo"
          className="siscom-btn-primary w-full text-xs"
        />

        <SiscomProgressButton
          type="button"
          actionKind="export"
          onClick={handleExportWord}
          icon={<FileDown className="w-4 h-4 text-[#D8B870] shrink-0" />}
          label="Baixar Word (.doc)"
          doneLabel="Word pronto"
          className="siscom-btn-secondary w-full text-xs"
        />
      </div>

      {statusMessage && <SiscomAlert tone="success">{statusMessage}</SiscomAlert>}
    </div>
  );

  const rightSidebarContent = (
    <div className="p-3.5">
      {viewMode === 'comandante' ? renderCommanderRightPanelBody() : renderStylePanelBody()}
    </div>
  );

  // ── Tablet Portrait Ergonomic Bars & Floating Drawers ──────────────────────
  const tabletTopBar = (
    <TabletRibbonRow>
      <TabletRibbonSegment
        ariaLabel="Parte do roteiro"
        value={viewMode}
        onChange={(next) => handleSwitchViewMode(next as 'cerimonial' | 'comandante')}
        options={[
          { value: 'cerimonial', label: 'Cerimonial' },
          { value: 'comandante', label: 'Comandante' },
        ]}
      />

      <TabletRibbonDivider />

      {viewMode === 'cerimonial' ? (
        <TabletRibbonGroup>
          <TabletRibbonButton
            icon={<BookOpen className="w-4 h-4" />}
            chevron
            open={tabletDrawer === 'abertura'}
            badge={state.enabledCeremonies.length}
            onClick={() => setTabletDrawer((d) => (d === 'abertura' ? null : 'abertura'))}
          >
            Abertura
          </TabletRibbonButton>
          <TabletRibbonButton
            icon={<Users className="w-4 h-4" />}
            chevron
            open={tabletDrawer === 'solenidades'}
            onClick={() => setTabletDrawer((d) => (d === 'solenidades' ? null : 'solenidades'))}
          >
            Solenidades
          </TabletRibbonButton>
          <TabletRibbonButton
            icon={<Save className="w-4 h-4" />}
            chevron
            open={tabletDrawer === 'fecho'}
            onClick={() => setTabletDrawer((d) => (d === 'fecho' ? null : 'fecho'))}
          >
            Fecho
          </TabletRibbonButton>
          <TabletRibbonButton
            icon={<FolderOpen className="w-4 h-4" />}
            chevron
            open={tabletDrawer === 'salvos'}
            onClick={() => setTabletDrawer((d) => (d === 'salvos' ? null : 'salvos'))}
          >
            Salvos
          </TabletRibbonButton>
        </TabletRibbonGroup>
      ) : (
        <TabletRibbonGroup>
          <TabletRibbonButton
            icon={<Users className="w-4 h-4" />}
            chevron
            open={tabletDrawer === 'comandante_dados'}
            onClick={() =>
              setTabletDrawer((d) => (d === 'comandante_dados' ? null : 'comandante_dados'))
            }
          >
            Dados
          </TabletRibbonButton>
          <TabletRibbonButton
            icon={<FolderOpen className="w-4 h-4" />}
            chevron
            open={tabletDrawer === 'salvos'}
            onClick={() => setTabletDrawer((d) => (d === 'salvos' ? null : 'salvos'))}
          >
            Salvos
          </TabletRibbonButton>
        </TabletRibbonGroup>
      )}

      <TabletRibbonDivider />

      <TabletRibbonGroup className="ml-auto">
        <select
          aria-label="Zoom da folha"
          value={String(zoomPercent)}
          onChange={(e) => setZoomPercent(Number(e.target.value) || 100)}
          className="siscom-input !w-auto !px-2.5 text-xs"
        >
          {ZOOM_OPTIONS.map((z) => (
            <option key={z} value={z}>
              {z}%
            </option>
          ))}
        </select>
        <TabletRibbonButton
          variant="gold"
          icon={<FileDown className="w-4 h-4" />}
          onClick={handleExportWord}
        >
          Word
        </TabletRibbonButton>
        <TabletRibbonButton
          variant="primary"
          icon={<Printer className="w-4 h-4" />}
          onClick={handlePrint}
        >
          PDF
        </TabletRibbonButton>
      </TabletRibbonGroup>
    </TabletRibbonRow>
  );

  const tabletBottomBar =
    viewMode === 'comandante' ? (
      <TabletRibbonRow>
        <TabletRibbonGroup>
          {COMMANDER_CEREMONY_KINDS.map((kind) => {
            const active = commanderCeremonies.includes(kind);
            return (
              <TabletRibbonButton
                key={kind}
                variant={active ? 'active' : 'default'}
                onClick={() => toggleCommanderCeremony(kind)}
              >
                {COMMANDER_CEREMONY_META[kind].shortLabel}
              </TabletRibbonButton>
            );
          })}
        </TabletRibbonGroup>
        <TabletRibbonDivider />
        <TabletRibbonGroup className="ml-auto">
          <select
            aria-label="Tamanho da letra do cartão"
            value={commanderFontPreset}
            onChange={(e) => setCommanderFontPreset(e.target.value as CommanderFontSizePreset)}
            className="siscom-input !w-auto !px-2.5 text-xs"
          >
            {(Object.keys(COMMANDER_FONT_SIZE_CONFIG) as CommanderFontSizePreset[]).map((key) => (
              <option key={key} value={key}>
                {COMMANDER_FONT_SIZE_CONFIG[key].label}
              </option>
            ))}
          </select>
        </TabletRibbonGroup>
      </TabletRibbonRow>
    ) : (
      <TabletRibbonRow>
        <TabletRibbonGroup>
          <TabletRibbonIconButton
            title="Desfazer"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('undo')}
          >
            <Undo2 className="w-4 h-4" />
          </TabletRibbonIconButton>
          <TabletRibbonIconButton
            title="Refazer"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('redo')}
          >
            <Redo2 className="w-4 h-4" />
          </TabletRibbonIconButton>
        </TabletRibbonGroup>

        <TabletRibbonDivider />

        <TabletRibbonGroup>
          <TabletRibbonIconButton
            title="Negrito"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('bold')}
          >
            <Bold className="w-4 h-4" />
          </TabletRibbonIconButton>
          <TabletRibbonIconButton
            title="Itálico"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('italic')}
          >
            <Italic className="w-4 h-4" />
          </TabletRibbonIconButton>
          <TabletRibbonIconButton
            title="Sublinhado"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('underline')}
          >
            <Underline className="w-4 h-4" />
          </TabletRibbonIconButton>
          <TabletRibbonIconButton
            title="Esquerda"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('justifyLeft')}
          >
            <AlignLeft className="w-4 h-4" />
          </TabletRibbonIconButton>
          <TabletRibbonIconButton
            title="Centralizar"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('justifyCenter')}
          >
            <AlignCenter className="w-4 h-4" />
          </TabletRibbonIconButton>
          <TabletRibbonIconButton
            title="Justificar"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execWordCommand('justifyFull')}
          >
            <AlignJustify className="w-4 h-4" />
          </TabletRibbonIconButton>
        </TabletRibbonGroup>

        <TabletRibbonDivider />

        <TabletRibbonGroup className="ml-auto">
          <TabletRibbonButton
            icon={<Type className="w-4 h-4" />}
            variant={state.uppercaseMode ? 'active' : 'default'}
            onClick={() => setState((prev) => ({ ...prev, uppercaseMode: !prev.uppercaseMode }))}
          >
            AA
          </TabletRibbonButton>
          <TabletRibbonButton
            icon={<ChevronDown className="w-4 h-4" />}
            open={tabletDrawer === 'estilo'}
            onClick={() => setTabletDrawer((d) => (d === 'estilo' ? null : 'estilo'))}
          >
            Estilo
          </TabletRibbonButton>
        </TabletRibbonGroup>
      </TabletRibbonRow>
    );

  const activeTabletDrawer: TabletWorkspaceDrawer | null = useMemo(() => {
    if (!tabletDrawer) return null;
    if (tabletDrawer === 'comandante_dados') {
      return {
        anchor: 'top',
        title: `Comandante — ${commanderCeremonies
          .map((k) => COMMANDER_CEREMONY_META[k].shortLabel)
          .join(' + ')}`,
        onClose: () => setTabletDrawer(null),
        content: renderCommanderDadosForm(),
      };
    }
    if (tabletDrawer === 'abertura') {
      return {
        anchor: 'top',
        title: 'Abertura e Tipo de Solenidade',
        onClose: () => setTabletDrawer(null),
        content: renderAberturaForm(),
      };
    }
    if (tabletDrawer === 'solenidades') {
      return {
        anchor: 'top',
        title: 'Militares e Solenidades',
        onClose: () => setTabletDrawer(null),
        content: renderSolenidadesForm(),
      };
    }
    if (tabletDrawer === 'fecho') {
      return {
        anchor: 'top',
        title: 'Encerramento e Quadrados Extras',
        onClose: () => setTabletDrawer(null),
        content: renderFechoForm(),
      };
    }
    if (tabletDrawer === 'salvos') {
      return {
        anchor: 'top',
        title: 'Pastas e Roteiros Salvos',
        onClose: () => setTabletDrawer(null),
        content: renderSalvosForm(),
      };
    }
    return {
      anchor: 'bottom',
      title: 'Padrão, Tipografia e Exportação',
      onClose: () => setTabletDrawer(null),
      content: renderStylePanelBody(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    tabletDrawer,
    viewMode,
    commanderCeremonies,
    commanderFontPreset,
    state,
    zoomPercent,
    showBulkPaste,
    bulkPasteText,
    newAnivRank,
    newAnivName,
    saveTemplateName,
    confirmReset,
    statusMessage,
    promocaoImporting,
    promocaoImportProgress,
    promocaoImportError,
    promocaoImportMode,
    promocaoDragOver,
    standardsMap,
    savingStandard,
    activeArchiveMeta,
    userUid,
  ]);

  // ── Center Stage (Paginated A4 Sheets) ─────────────────────────────────────
  const SheetsStage: React.FC = () => {
    const tabletBounds = useTabletCanvasBounds();

    const effectiveScale = useMemo(() => {
      const userFactor = zoomPercent / 100;
      if (isTabletPortrait && tabletBounds && tabletBounds.width > 0 && tabletBounds.height > 0) {
        const fitWidth = (tabletBounds.width - 12) / A4_WIDTH_PX;
        const fitHeight = (tabletBounds.height - 24) / A4_HEIGHT_PX;
        const baseFit = Math.max(0.32, Math.min(fitWidth, fitHeight));
        return baseFit * userFactor;
      }
      const fitToWidth =
        stageAvailableWidth > 0
          ? Math.min(1, Math.max(0.28, stageAvailableWidth / A4_WIDTH_PX))
          : 1;
      return fitToWidth * userFactor;
    }, [isTabletPortrait, tabletBounds, zoomPercent, stageAvailableWidth]);

    return (
      <div className="print-wrapper w-full flex flex-col items-center gap-6 py-2 sm:py-4 px-0.5 sm:px-3">
        {statusMessage && isTabletPortrait && (
          <div className="no-print rounded-lg bg-[#1F4030]/95 border border-[#7CB698]/50 px-3.5 py-2 text-xs text-[#E6F5EC] flex items-center gap-2 shadow-lg">
            <Sparkles className="w-3.5 h-3.5 text-[#D8B870]" />
            <span>{statusMessage}</span>
            <button
              type="button"
              onClick={() => setStatusMessage(null)}
              className="ml-1 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <ZoomablePreviewFrame
          zoomScale={1.45}
          disableDoubleTapOnEditable
          className="flex flex-col items-center gap-6"
        >
        {pages.map((page) => {
          const scaledWidth = Math.round(A4_WIDTH_PX * effectiveScale);
          const scaledHeight = Math.round(A4_HEIGHT_PX * effectiveScale);

          return (
            <div
              key={page.pageIndex}
              className="print-page-item flex flex-col items-center max-w-full"
            >
              {/* Sheet indicator (non-printing) */}
              <div
                className="no-print flex items-center justify-between gap-2 mb-1.5 px-0.5 text-[10.5px] sm:text-[11px] text-[#9FB0A7] font-mono"
                style={{ width: `${scaledWidth}px`, maxWidth: '100%' }}
              >
                <span className="shrink-0">
                  Folha {page.pageIndex + 1} de {pages.length}
                </span>
                <span className="truncate text-right">
                  A4 Retrato
                  <span className="hidden sm:inline">
                    {' '}
                    • Clique em qualquer quadrado para editar
                  </span>
                </span>
              </div>

              <div
                className="print-zoom-reset relative overflow-hidden"
                style={{
                  width: `${scaledWidth}px`,
                  height: `${scaledHeight}px`,
                }}
              >
                <div
                  className="print-a4-sheet bg-white text-black shadow-[0_22px_55px_-16px_rgba(0,0,0,0.75)] origin-top-left box-border"
                  style={{
                    width: `${A4_WIDTH_PX}px`,
                    height: `${A4_HEIGHT_PX}px`,
                    transform: `scale(${effectiveScale})`,
                    padding: '80px 76px',
                  }}
                >
                  {/* Page 1 centered bold title (hidden when standalone Promoção embeds it inside Box 1) */}
                  {page.pageIndex === 0 && showExternalTopTitle && (
                    <div
                      ref={titleElRef}
                      contentEditable
                      suppressContentEditableWarning
                      spellCheck
                      lang="pt-BR"
                      onFocus={() => {
                        titleFocusedRef.current = true;
                      }}
                      onBlur={(e) => {
                        titleFocusedRef.current = false;
                        const typed = (e.currentTarget.textContent || '').trim();
                        setState((prev) => ({
                          ...prev,
                          titleOverride: typed === buildDefaultRoteiroTitle(prev) ? '' : typed,
                        }));
                      }}
                      className="outline-none text-center font-bold text-black mb-7 focus:ring-2 focus:ring-[#3B7A57]/40 rounded px-2 py-0.5"
                      style={{
                        fontFamily: `${sanitizeCssFontFamily(state.fontFamily)}, Arial, sans-serif`,
                        fontSize: '14pt',
                        lineHeight: '1.35',
                        textTransform: state.uppercaseMode ? 'uppercase' : 'none',
                        letterSpacing: '0.02em',
                      }}
                    >
                      {effectiveTitle}
                    </div>
                  )}

                  {/* Boxes on this A4 sheet */}
                  <div>
                    {page.slices.map((slice) => {
                      const logicalIdx = logicalBoxes.findIndex((b) => b.id === slice.boxId);
                      return (
                        <EditableRoteiroBox
                          key={slice.sliceKey}
                          slice={slice}
                          borderWidthPx={state.borderWidthPx}
                          fontFamily={state.fontFamily}
                          fontSizePt={state.fontSizePt}
                          lineHeight={state.lineHeight}
                          uppercaseMode={state.uppercaseMode}
                          isSelected={selectedSliceKey === slice.sliceKey}
                          canMoveUp={logicalIdx > 0}
                          canMoveDown={logicalIdx !== -1 && logicalIdx < logicalBoxes.length - 1}
                          registerEl={registerSliceEl}
                          onSelect={handleSelectBox}
                          onCommitSliceEdit={handleCommitSliceEdit}
                          onRestoreAuto={handleRestoreBoxAuto}
                          onMoveBox={handleMoveBox}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        </ZoomablePreviewFrame>
      </div>
    );
  };

  return (
    <WorkspaceSplitLayout
      sidebar={leftSidebarContent}
      rightSidebar={rightSidebarContent}
      tabletTopBar={tabletTopBar}
      tabletBottomBar={tabletBottomBar}
      tabletDrawer={activeTabletDrawer}
      contentRef={stagePaneRef}
      sidebarWidthClass="lg:w-[330px] xl:w-[360px]"
      rightSidebarWidthClass="lg:w-[264px] xl:w-[288px]"
    >
      <SiscomPreviewSheetTransition
        transitionKey={
          viewMode === 'comandante'
            ? `cmd:${commanderCeremonies.join('+')}`
            : `cer:${state.enabledCeremonies.join('+')}`
        }
        className="w-full print-wrapper"
      >
        {viewMode === 'comandante' ? (
          <CommanderCardsStage
            doc={commanderDoc}
            pages={commanderPages}
            selectedKinds={commanderCeremonies}
            onToggleKind={toggleCommanderCeremony}
            fontPreset={commanderFontPreset}
            zoomPercent={zoomPercent}
            isTabletPortrait={isTabletPortrait}
            stageAvailableWidth={stageAvailableWidth}
            statusMessage={statusMessage}
            onDismissStatus={() => setStatusMessage(null)}
          />
        ) : (
          <SheetsStage />
        )}
      </SiscomPreviewSheetTransition>
    </WorkspaceSplitLayout>
  );
};
