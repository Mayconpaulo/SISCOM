import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowUpDown,
  Bold,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  Eraser,
  FileDown,
  FilePlus2,
  FileText,
  FolderOpen,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Merge,
  MoveHorizontal,
  Palette,
  PenTool,
  Printer,
  Redo2,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  SpellCheck2,
  Strikethrough,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { auth } from '../../core/auth/firebase';
import { useAuth } from '../../core/auth/AuthContext';
import { logActivity } from '../../core/audit/activityLogger';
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
} from '../../shared/TabletRibbonPrimitives';
import { useTabletPortrait } from '../../shared/useTabletPortrait';
import { SiscomSegmentedTabs, SiscomSpinner } from '../../shared/ui';
import {
  FileDropOverlay,
  extractDroppedFiles,
  markDropEventHandled,
  useWindowFileDrop,
} from '../../shared/useWindowFileDrop';
import {
  sanitizeAlteracaoHtml,
  sanitizeCssFontFamily,
  sanitizeCssFontSizePt,
  sanitizeCssLineHeight,
} from '../../shared/htmlSanitizer';
import {
  PageCaretAddress,
  ParsedReferenciaFileOutput,
  REFERENCIA_STORAGE_KEY,
  REGIMENTO_CREST_URL,
  ReferenciaClosingRole,
  ReferenciaDocumentState,
  ReferenciaSheetMetrics,
  ReferenciaSpellIssue,
  ReferenciaTextAlign,
  SHIELD_WATERMARK_URL,
  SpellcheckCategory,
  buildClosingBlocksHtml,
  buildFormattedElogioHeading,
  buildFormattedHonoreeLine,
  createDefaultReferenciaState,
  ensureClosingBlocksInPagesHtml,
  escapeHtmlText,
  extractClosingSyncFromPagesHtml,
  extractParagraphTextsFromHtml,
  extractRawTextFromAnyFile,
  getElementPlainTextLength,
  getTextOffsetInElement,
  getTodayIsoLocal,
  isEmptyParagraphBlock,
  joinSplitParagraphElements,
  normalizeReferenciaPageHtml,
  parseReferenciaTextLocally,
  reflowReferenciaPagesWithCaret,
  replaceTextInPageHtml,
  resolveReferenciaDateLine,
  runLocalReferenciaSpellcheck,
  setCaretAtTextOffsetInElement,
  syncClosingRolesInPagesHtml,
} from './referenciaTypes';
import { exportReferenciaToWordDoc } from './referenciaExport';

type LeftPanelTab = 'documento' | 'fecho' | 'corretor' | 'salvos';
type TabletDrawerKind = 'documento' | 'fecho' | 'corretor' | 'salvos' | 'estilo' | 'localizar' | null;

const FONT_OPTIONS = [
  'Courier New',
  'Times New Roman',
  'Arial',
  'Calibri',
  'Georgia',
] as const;

const SIZE_OPTIONS = ['9pt', '10pt', '11pt', '12pt', '13pt', '14pt', '15pt', '16pt'] as const;
const ZOOM_OPTIONS = [70, 85, 100, 115, 130, 150] as const;

const A4_WIDTH_PX = 794; // 210mm @ 96dpi
const A4_HEIGHT_PX = 1123; // 297mm @ 96dpi

const CATEGORY_LABELS: Record<SpellcheckCategory, { label: string; colorClass: string }> = {
  ortografia: {
    label: 'Ortografia',
    colorClass: 'bg-red-500/18 text-red-200 border-red-400/35',
  },
  pontuacao: {
    label: 'Pontuação',
    colorClass: 'bg-amber-500/18 text-amber-200 border-amber-400/35',
  },
  concordancia: {
    label: 'Concordância',
    colorClass: 'bg-sky-500/18 text-sky-200 border-sky-400/35',
  },
  espacamento: {
    label: 'Espaçamento',
    colorClass: 'bg-emerald-500/18 text-emerald-200 border-emerald-400/35',
  },
};

function parseSafeAlign(value: unknown, fallback: ReferenciaTextAlign): ReferenciaTextAlign {
  return value === 'left' || value === 'center' || value === 'right' ? value : fallback;
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function loadInitialReferenciaState(): ReferenciaDocumentState {
  const defaults = createDefaultReferenciaState();
  try {
    const raw = getSecureVaultItem(REFERENCIA_STORAGE_KEY);
    if (!raw) return ensureClosingBlocksInPagesHtml(defaults);
    const parsed = JSON.parse(raw) as Partial<ReferenciaDocumentState>;
    const pages =
      Array.isArray(parsed.pagesHtml) && parsed.pagesHtml.length > 0
        ? parsed.pagesHtml.map((p) => sanitizeAlteracaoHtml(String(p || '<p><br></p>')))
        : defaults.pagesHtml;
    return ensureClosingBlocksInPagesHtml({
      ...defaults,
      ...parsed,
      pagesHtml: pages,
      bodyHeaderAlign: parseSafeAlign(parsed.bodyHeaderAlign, defaults.bodyHeaderAlign),
      elogioHeadingAlign: parseSafeAlign(parsed.elogioHeadingAlign, defaults.elogioHeadingAlign),
      closingMottoAlign: parseSafeAlign(parsed.closingMottoAlign, defaults.closingMottoAlign),
      signerAlign: parseSafeAlign(parsed.signerAlign, defaults.signerAlign),
      footerAlign: parseSafeAlign(parsed.footerAlign, defaults.footerAlign),
      dateAlign: parseSafeAlign(parsed.dateAlign, defaults.dateAlign),
      dateCustomText: typeof parsed.dateCustomText === 'string' ? parsed.dateCustomText : '',
      dateOffsetXmm: clampNum(parsed.dateOffsetXmm, -45, 45, defaults.dateOffsetXmm),
      closingTopGapPt: clampNum(parsed.closingTopGapPt, 0, 160, defaults.closingTopGapPt),
      mottoBottomGapPt: clampNum(parsed.mottoBottomGapPt, 0, 72, defaults.mottoBottomGapPt),
      dateBottomGapPt: clampNum(parsed.dateBottomGapPt, 0, 96, defaults.dateBottomGapPt),
      signerBottomGapPt: clampNum(parsed.signerBottomGapPt, 0, 96, defaults.signerBottomGapPt),
      bodyPaddingTopMm: clampNum(parsed.bodyPaddingTopMm, 4, 45, defaults.bodyPaddingTopMm),
      bodyPaddingBottomMm: clampNum(parsed.bodyPaddingBottomMm, 4, 45, defaults.bodyPaddingBottomMm),
      bodyPaddingXmm: clampNum(parsed.bodyPaddingXmm, 5, 25, defaults.bodyPaddingXmm),
      headingBottomGapPt: clampNum(parsed.headingBottomGapPt, 0, 48, defaults.headingBottomGapPt),
      allowParagraphSplit:
        typeof parsed.allowParagraphSplit === 'boolean'
          ? parsed.allowParagraphSplit
          : defaults.allowParagraphSplit,
      paragraphIndentCm: clampNum(parsed.paragraphIndentCm, 0, 3.5, defaults.paragraphIndentCm),
      paragraphSpacingPt: clampNum(parsed.paragraphSpacingPt, 0, 48, defaults.paragraphSpacingPt),
      watermarkOpacity: clampNum(parsed.watermarkOpacity, 0.05, 0.35, defaults.watermarkOpacity),
    });
  } catch {
    return ensureClosingBlocksInPagesHtml(defaults);
  }
}

interface InlineEditableTextProps {
  value: string;
  onCommit: (nextValue: string) => void;
  placeholder?: string;
  className?: string;
  style?: React.CSSProperties;
  as?: 'div' | 'p' | 'span';
  ariaLabel?: string;
}

const InlineEditableText: React.FC<InlineEditableTextProps> = ({
  value,
  onCommit,
  placeholder,
  className = '',
  style,
  as = 'div',
  ariaLabel,
}) => {
  const elRef = useRef<HTMLElement | null>(null);
  const focusedRef = useRef(false);

  useEffect(() => {
    const el = elRef.current;
    if (!el || focusedRef.current) return;
    if (el.textContent !== value) {
      el.textContent = value;
    }
  }, [value]);

  const handleBlur = () => {
    focusedRef.current = false;
    const el = elRef.current;
    if (!el) return;
    const next = (el.textContent || '').replace(/\r?\n/g, ' ').trim();
    if (next !== value) {
      onCommit(next);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      elRef.current?.blur();
    }
  };

  const commonProps = {
    ref: (node: HTMLElement | null) => {
      elRef.current = node;
    },
    contentEditable: true,
    suppressContentEditableWarning: true,
    spellCheck: true,
    lang: 'pt-BR',
    'aria-label': ariaLabel || placeholder,
    title: 'Clique para editar diretamente na folha',
    onFocus: () => {
      focusedRef.current = true;
    },
    onBlur: handleBlur,
    onKeyDown: handleKeyDown,
    style,
    className: `ref-inline-editable cursor-text outline-none ${className}`,
  };

  if (as === 'span') {
    return <span {...commonProps}>{value}</span>;
  }
  if (as === 'p') {
    return <p {...commonProps}>{value}</p>;
  }
  return <div {...commonProps}>{value}</div>;
};

interface AlignButtonsProps {
  value: ReferenciaTextAlign;
  onChange: (next: ReferenciaTextAlign) => void;
  ariaLabel: string;
}

const AlignButtons: React.FC<AlignButtonsProps> = ({ value, onChange, ariaLabel }) => (
  <div role="group" aria-label={ariaLabel} className="grid grid-cols-3 gap-1">
    {(
      [
        { id: 'left' as const, label: 'Esquerda', icon: AlignLeft },
        { id: 'center' as const, label: 'Centro', icon: AlignCenter },
        { id: 'right' as const, label: 'Direita', icon: AlignRight },
      ] as const
    ).map((opt) => {
      const Icon = opt.icon;
      const active = value === opt.id;
      return (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          title={opt.label}
          className={`h-8 rounded-lg border inline-flex items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
            active
              ? 'border-[#C9A961]/60 bg-[#C9A961]/22 text-[#F4E6C4] font-medium'
              : 'border-white/[0.1] bg-white/[0.04] text-[#B7C2BC] hover:bg-white/[0.1] hover:text-white'
          }`}
        >
          <Icon className="w-3.5 h-3.5" />
          <span>{opt.label}</span>
        </button>
      );
    })}
  </div>
);

function findDirectChildBlock(editorEl: HTMLElement, node: Node | null): HTMLElement | null {
  let curr: Node | null = node;
  if (!curr || !editorEl.contains(curr)) return null;
  if (curr === editorEl) {
    return (editorEl.firstElementChild as HTMLElement) || null;
  }
  while (curr && curr.parentNode !== editorEl) {
    curr = curr.parentNode;
  }
  return curr && curr.nodeType === Node.ELEMENT_NODE ? (curr as HTMLElement) : null;
}

function isCaretAtStartOfEditor(editorEl: HTMLDivElement): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || sel.rangeCount === 0 || !sel.anchorNode) return false;
  if (!editorEl.contains(sel.anchorNode)) return false;

  const firstChild = editorEl.firstElementChild as HTMLElement | null;
  if (!firstChild) return true;
  if (sel.anchorNode === editorEl) {
    return sel.anchorOffset === 0;
  }
  const block = findDirectChildBlock(editorEl, sel.anchorNode);
  if (block !== firstChild) return false;
  return getTextOffsetInElement(firstChild, sel.anchorNode, sel.anchorOffset) === 0;
}

function isCaretAtEndOfEditor(editorEl: HTMLDivElement): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || sel.rangeCount === 0 || !sel.anchorNode) return false;
  if (!editorEl.contains(sel.anchorNode)) return false;

  const lastChild = editorEl.lastElementChild as HTMLElement | null;
  if (!lastChild) return true;
  if (sel.anchorNode === editorEl) {
    return sel.anchorOffset >= editorEl.childNodes.length;
  }
  const block = findDirectChildBlock(editorEl, sel.anchorNode);
  if (block !== lastChild) return false;
  return (
    getTextOffsetInElement(lastChild, sel.anchorNode, sel.anchorOffset) >=
    getElementPlainTextLength(lastChild)
  );
}

function isCaretOnFirstVisualLine(editorEl: HTMLDivElement): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || sel.rangeCount === 0 || !sel.anchorNode) return false;
  if (!editorEl.contains(sel.anchorNode)) return false;
  const firstChild = editorEl.firstElementChild as HTMLElement | null;
  if (!firstChild) return true;
  const block = findDirectChildBlock(editorEl, sel.anchorNode);
  if (block !== firstChild) return false;
  if (isEmptyParagraphBlock(firstChild)) return true;
  const range = sel.getRangeAt(0);
  const caretRect = range.getBoundingClientRect();
  const blockRect = firstChild.getBoundingClientRect();
  if (!caretRect.height || !blockRect.height) {
    return getTextOffsetInElement(firstChild, sel.anchorNode, sel.anchorOffset) === 0;
  }
  return caretRect.top - blockRect.top <= Math.max(8, caretRect.height * 0.55);
}

function isCaretOnLastVisualLine(editorEl: HTMLDivElement): boolean {
  const sel = window.getSelection();
  if (!sel || !sel.isCollapsed || sel.rangeCount === 0 || !sel.anchorNode) return false;
  if (!editorEl.contains(sel.anchorNode)) return false;
  const lastChild = editorEl.lastElementChild as HTMLElement | null;
  if (!lastChild) return true;
  const block = findDirectChildBlock(editorEl, sel.anchorNode);
  if (block !== lastChild) return false;
  if (isEmptyParagraphBlock(lastChild)) return true;
  const range = sel.getRangeAt(0);
  const caretRect = range.getBoundingClientRect();
  const blockRect = lastChild.getBoundingClientRect();
  if (!caretRect.height || !blockRect.height) {
    return (
      getTextOffsetInElement(lastChild, sel.anchorNode, sel.anchorOffset) >=
      getElementPlainTextLength(lastChild)
    );
  }
  return blockRect.bottom - caretRect.bottom <= Math.max(8, caretRect.height * 0.55);
}

interface EditableSheetBodyProps {
  pageIndex: number;
  pageCount: number;
  html: string;
  syncVersion: number;
  fontFamily: string;
  fontSizePt: string;
  lineHeight: string;
  paragraphIndentCm: number;
  paragraphSpacingPt: number;
  onFocusPage: (index: number) => void;
  onChangeHtml: (index: number, nextHtml: string) => void;
  onLiveInput: (index: number) => void;
  onCrossPageBackspace: (index: number) => void;
  onCrossPageDelete: (index: number) => void;
  onNavigatePage: (targetIndex: number, edge: 'start' | 'end') => void;
  registerRef: (index: number, el: HTMLDivElement | null) => void;
}

const EditableSheetBody: React.FC<EditableSheetBodyProps> = ({
  pageIndex,
  pageCount,
  html,
  syncVersion,
  fontFamily,
  fontSizePt,
  lineHeight,
  paragraphIndentCm,
  paragraphSpacingPt,
  onFocusPage,
  onChangeHtml,
  onLiveInput,
  onCrossPageBackspace,
  onCrossPageDelete,
  onNavigatePage,
  registerRef,
}) => {
  const divRef = useRef<HTMLDivElement | null>(null);
  const lastCommittedRef = useRef<string>('');
  const lastSyncVersionRef = useRef<number>(-1);
  const isComposingRef = useRef<boolean>(false);

  const setMergedRef = useCallback(
    (node: HTMLDivElement | null) => {
      divRef.current = node;
      registerRef(pageIndex, node);
    },
    [pageIndex, registerRef]
  );

  // Sync innerHTML synchronously before paint ONLY on mount or external syncVersion bumps
  useLayoutEffect(() => {
    const el = divRef.current;
    if (!el) return;
    if (lastSyncVersionRef.current === syncVersion) return;
    lastSyncVersionRef.current = syncVersion;
    const safe = sanitizeAlteracaoHtml(html || '<p><br></p>');
    if (el.innerHTML !== safe) {
      el.innerHTML = safe;
    }
    lastCommittedRef.current = safe;
  }, [html, syncVersion]);

  const emitHtml = useCallback(() => {
    const el = divRef.current;
    if (!el) return;
    const next = el.innerHTML || '<p><br></p>';
    if (next !== lastCommittedRef.current) {
      lastCommittedRef.current = next;
      onChangeHtml(pageIndex, next);
    }
  }, [onChangeHtml, pageIndex]);

  const handleFocus = () => {
    onFocusPage(pageIndex);
    try {
      document.execCommand('defaultParagraphSeparator', false, 'p');
    } catch {
      // Ignore unsupported browser command
    }
  };

  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
    emitHtml();
    const nativeEvt = e.nativeEvent as InputEvent | undefined;
    if (!isComposingRef.current && !nativeEvt?.isComposing) {
      onLiveInput(pageIndex);
    }
  };

  const handleCompositionStart = () => {
    isComposingRef.current = true;
  };

  const handleCompositionEnd = () => {
    isComposingRef.current = false;
    emitHtml();
    onLiveInput(pageIndex);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = divRef.current;
    if (!el || isComposingRef.current) return;

    // Cross-page Backspace ("botão de voltar") at the very top/start of sheet 2+
    if (e.key === 'Backspace' && pageIndex > 0 && isCaretAtStartOfEditor(el)) {
      e.preventDefault();
      onCrossPageBackspace(pageIndex);
      return;
    }

    // Cross-page Forward Delete at the very end of a non-last sheet
    if (e.key === 'Delete' && pageIndex < pageCount - 1 && isCaretAtEndOfEditor(el)) {
      e.preventDefault();
      onCrossPageDelete(pageIndex);
      return;
    }

    // Smooth cross-page arrow key navigation
    if (e.key === 'ArrowLeft' && !e.shiftKey && !e.ctrlKey && !e.metaKey && pageIndex > 0 && isCaretAtStartOfEditor(el)) {
      e.preventDefault();
      onNavigatePage(pageIndex - 1, 'end');
      return;
    }
    if (
      e.key === 'ArrowRight' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      pageIndex < pageCount - 1 &&
      isCaretAtEndOfEditor(el)
    ) {
      e.preventDefault();
      onNavigatePage(pageIndex + 1, 'start');
      return;
    }
    if (e.key === 'ArrowUp' && !e.shiftKey && !e.ctrlKey && !e.metaKey && pageIndex > 0 && isCaretOnFirstVisualLine(el)) {
      e.preventDefault();
      onNavigatePage(pageIndex - 1, 'end');
      return;
    }
    if (
      e.key === 'ArrowDown' &&
      !e.shiftKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      pageIndex < pageCount - 1 &&
      isCaretOnLastVisualLine(el)
    ) {
      e.preventDefault();
      onNavigatePage(pageIndex + 1, 'start');
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      try {
        document.execCommand('defaultParagraphSeparator', false, 'p');
      } catch {
        // Ignore
      }
      // Normalize any newly created <div> into <p>, clean inherited continuation/break attrs, then live reflow
      window.requestAnimationFrame(() => {
        const node = divRef.current;
        if (!node) return;
        const sel = window.getSelection();
        let caretBlock = sel?.anchorNode ? findDirectChildBlock(node, sel.anchorNode) : null;

        const directDivs = Array.from(node.children).filter((c) => c.tagName === 'DIV');
        if (directDivs.length > 0) {
          for (const d of directDivs) {
            const isCaretDiv = caretBlock === d;
            const p = document.createElement('p');
            p.innerHTML = d.innerHTML || '<br>';
            d.replaceWith(p);
            if (isCaretDiv) {
              caretBlock = p;
            }
          }
          if (caretBlock && sel) {
            const range = document.createRange();
            range.selectNodeContents(caretBlock);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }

        // Deduplicate data-ref-role if the browser cloned it onto a newly created Enter spacer
        const seenRoles = new Map<string, HTMLElement>();
        for (const child of Array.from(node.children) as HTMLElement[]) {
          const role = child.getAttribute('data-ref-role');
          if (!role) continue;
          const prevWithRole = seenRoles.get(role);
          if (!prevWithRole) {
            seenRoles.set(role, child);
          } else {
            const prevEmpty = isEmptyParagraphBlock(prevWithRole);
            const currEmpty = isEmptyParagraphBlock(child);
            if (prevEmpty && !currEmpty) {
              prevWithRole.removeAttribute('data-ref-role');
              prevWithRole.removeAttribute('data-ref-cont');
              prevWithRole.removeAttribute('data-ref-break-before');
              prevWithRole.removeAttribute('style');
              seenRoles.set(role, child);
            } else {
              child.removeAttribute('data-ref-role');
              child.removeAttribute('data-ref-break-before');
              child.removeAttribute('data-ref-split-end');
              if (currEmpty) {
                child.removeAttribute('data-ref-cont');
                child.removeAttribute('style');
              }
            }
          }
        }

        // A new normal paragraph created by Enter starts indented, while closing-role lines keep their style
        if (caretBlock && caretBlock !== node.firstElementChild) {
          if (!caretBlock.getAttribute('data-ref-role')) {
            caretBlock.removeAttribute('data-ref-cont');
          }
          caretBlock.removeAttribute('data-ref-break-before');
          caretBlock.removeAttribute('data-ref-split-end');
          const prevSib = caretBlock.previousElementSibling;
          if (prevSib) {
            prevSib.removeAttribute('data-ref-split-end');
          }
        }

        emitHtml();
        onLiveInput(pageIndex);
      });
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const plain = e.clipboardData?.getData('text/plain');
    if (!plain) return;
    e.preventDefault();
    const lines = plain
      .split(/\r?\n+/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const htmlFragment = lines.map((line) => `<p>${escapeHtmlText(line)}</p>`).join('');
    try {
      document.execCommand('insertHTML', false, htmlFragment);
    } catch {
      const el = divRef.current;
      if (el) {
        el.innerHTML += htmlFragment;
      }
    }
    window.requestAnimationFrame(() => {
      emitHtml();
      onLiveInput(pageIndex);
    });
  };

  return (
    <div
      ref={setMergedRef}
      contentEditable
      suppressContentEditableWarning
      spellCheck
      lang="pt-BR"
      onFocus={handleFocus}
      onInput={handleInput}
      onBlur={emitHtml}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      style={
        {
          fontFamily: `'${sanitizeCssFontFamily(fontFamily, 'Courier New')}', 'Courier New', monospace`,
          fontSize: sanitizeCssFontSizePt(fontSizePt, '12pt'),
          lineHeight: sanitizeCssLineHeight(lineHeight, '1.42'),
          textAlign: 'justify',
          color: '#000000',
          '--ref-indent': `${paragraphIndentCm}cm`,
          '--ref-para-gap': `${paragraphSpacingPt}pt`,
        } as React.CSSProperties
      }
      className="referencia-editor relative z-10 outline-none shrink-0 min-h-[48px] break-words"
    />
  );
};

interface CanvasAreaProps {
  doc: ReferenciaDocumentState;
  syncVersion: number;
  zoomPct: number;
  activePageIndex: number;
  onFocusPage: (index: number) => void;
  onChangePageHtml: (index: number, nextHtml: string) => void;
  onLiveInput: (index: number) => void;
  onCrossPageBackspace: (index: number) => void;
  onCrossPageDelete: (index: number) => void;
  onNavigatePage: (targetIndex: number, edge: 'start' | 'end') => void;
  onUpdateField: <K extends keyof ReferenciaDocumentState>(
    key: K,
    value: ReferenciaDocumentState[K]
  ) => void;
  registerEditorRef: (index: number, el: HTMLDivElement | null) => void;
  firstBodyInnerRef: React.MutableRefObject<HTMLDivElement | null>;
  firstBodyHeaderRef: React.MutableRefObject<HTMLDivElement | null>;
  onSplitAtCursor: (pageIndex: number) => void;
  onMergeWithPrevious: (pageIndex: number) => void;
  onRemovePage: (index: number) => void;
}

const ReferenciaCanvasArea: React.FC<CanvasAreaProps> = ({
  doc,
  syncVersion,
  zoomPct,
  activePageIndex,
  onFocusPage,
  onChangePageHtml,
  onLiveInput,
  onCrossPageBackspace,
  onCrossPageDelete,
  onNavigatePage,
  onUpdateField,
  registerEditorRef,
  firstBodyInnerRef,
  firstBodyHeaderRef,
  onSplitAtCursor,
  onMergeWithPrevious,
  onRemovePage,
}) => {
  const tabletBounds = useTabletCanvasBounds();
  const isTabletPortrait = useTabletPortrait();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(840);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setViewportWidth(el.clientWidth);
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const scale = useMemo(() => {
    const userFactor = zoomPct / 100;
    if (isTabletPortrait && tabletBounds && tabletBounds.width > 0 && tabletBounds.height > 0) {
      const fitW = tabletBounds.width / A4_WIDTH_PX;
      const fitH = Math.max(240, tabletBounds.height - 28) / A4_HEIGHT_PX;
      const baseFit = Math.min(fitW, fitH);
      return Math.max(0.32, Math.min(1.85, baseFit * userFactor));
    }
    const availableW = Math.max(280, viewportWidth - 24);
    const fitToContainer = Math.min(1, availableW / A4_WIDTH_PX);
    return Math.max(0.32, Math.min(1.6, fitToContainer * userFactor));
  }, [isTabletPortrait, tabletBounds, viewportWidth, zoomPct]);

  const safeFont = sanitizeCssFontFamily(doc.fontFamily, 'Courier New');
  const safeSize = sanitizeCssFontSizePt(doc.fontSizePt, '12pt');
  const safeLH = sanitizeCssLineHeight(doc.lineHeight, '1.42');

  const scaledW = Math.round(A4_WIDTH_PX * scale);
  const scaledH = Math.round(A4_HEIGHT_PX * scale);
  let sheetNumber = 0;

  return (
    <div ref={viewportRef} className="w-full flex flex-col items-center gap-5 print-wrapper">
      {/* COVER SHEET (Folha 1) */}
      {doc.includeCover && (() => {
        sheetNumber += 1;
        return (
          <div key="cover-sheet" className="print-page-item flex flex-col items-center">
            <div className="no-print w-full flex items-center justify-between mb-1.5 px-1 text-[11px] font-mono text-[#9BA9A1]">
              <span>Folha {String(sheetNumber).padStart(2, '0')} · Capa (clique nos textos para editar)</span>
            </div>
            <div
              className="print-zoom-reset"
              style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
            >
              <div
                className="print-a4-sheet bg-white text-black shadow-[0_24px_56px_-18px_rgba(0,0,0,0.85)] origin-top-left"
                style={{
                  width: '210mm',
                  height: '297mm',
                  padding: '10mm',
                  boxSizing: 'border-box',
                  transform: `scale(${scale})`,
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {/* Exact Double Black Frame */}
                <div
                  className="w-full h-full flex flex-col"
                  style={{
                    border: '2.5px solid #000000',
                    padding: '2.5px',
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    className="w-full h-full flex flex-col items-center justify-between text-center"
                    style={{
                      border: '1.25px solid #000000',
                      padding: '12mm 10mm 10mm 10mm',
                      boxSizing: 'border-box',
                      fontFamily: "'Courier New', monospace",
                      color: '#000000',
                    }}
                  >
                    <div className="w-full">
                      <InlineEditableText
                        value={doc.coverOmTop}
                        onCommit={(val) => onUpdateField('coverOmTop', val)}
                        ariaLabel="Organização Militar"
                        className="font-bold"
                        style={{ fontSize: '13.5pt', lineHeight: 1.3 }}
                      />
                      <InlineEditableText
                        value={doc.coverRegiment}
                        onCommit={(val) => onUpdateField('coverRegiment', val)}
                        ariaLabel="Regimento"
                        className="font-bold tracking-wide mt-2"
                        style={{ fontSize: '20pt', lineHeight: 1.2 }}
                      />
                    </div>

                    <img
                      src={SHIELD_WATERMARK_URL}
                      alt="Distintivo do 1º BI Mec (Es)"
                      className="w-[54mm] h-auto object-contain select-none"
                      draggable={false}
                    />

                    <div className="w-full">
                      <InlineEditableText
                        value={doc.coverTitleLine1}
                        onCommit={(val) => onUpdateField('coverTitleLine1', val)}
                        ariaLabel="Título linha 1"
                        className="font-bold tracking-wide"
                        style={{ fontSize: '25pt', lineHeight: 1.2 }}
                      />
                      <InlineEditableText
                        value={doc.coverTitleLine2}
                        onCommit={(val) => onUpdateField('coverTitleLine2', val)}
                        ariaLabel="Título linha 2"
                        className="font-bold tracking-wide"
                        style={{ fontSize: '25pt', lineHeight: 1.2 }}
                      />
                    </div>

                    <div className="w-full">
                      <InlineEditableText
                        value={doc.coverMottoLine1}
                        onCommit={(val) => onUpdateField('coverMottoLine1', val)}
                        ariaLabel="Lema linha 1"
                        className="font-bold"
                        style={{ fontSize: '15pt', lineHeight: 1.3 }}
                      />
                      <InlineEditableText
                        value={doc.coverMottoLine2}
                        onCommit={(val) => onUpdateField('coverMottoLine2', val)}
                        ariaLabel="Lema linha 2"
                        className="font-bold"
                        style={{ fontSize: '15pt', lineHeight: 1.3 }}
                      />
                    </div>

                    <img
                      src={REGIMENTO_CREST_URL}
                      alt="Brasão do Regimento Sampaio"
                      className="w-[62mm] h-auto object-contain select-none"
                      draggable={false}
                    />

                    <InlineEditableText
                      value={doc.honoreeName}
                      onCommit={(val) => onUpdateField('honoreeName', val)}
                      ariaLabel="Nome do militar homenageado"
                      className="w-full font-bold uppercase tracking-wide"
                      style={{ fontSize: '13.5pt', lineHeight: 1.3 }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* BODY SHEETS (continuous flow including closing & signature lines) */}
      {doc.pagesHtml.map((pageHtml, pageIdx) => {
        sheetNumber += 1;
        const isFirstBody = pageIdx === 0;
        const isActive = activePageIndex === pageIdx;
        return (
          <div key={`body-sheet-${pageIdx}`} className="print-page-item flex flex-col items-center">
            <div className="no-print w-full flex flex-wrap items-center justify-between gap-2 mb-1.5 px-1 text-[11px] font-mono text-[#9BA9A1]">
              <span className={isActive ? 'text-[#E7C580]' : ''}>
                Folha {String(sheetNumber).padStart(2, '0')} · Texto
                {isActive ? ' (ativa)' : ''}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSplitAtCursor(pageIdx)}
                  title="Corta o texto exatamente onde está o cursor e envia o restante para a próxima folha (inclusive no meio de um parágrafo)"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[#E7C580] bg-[#C9A961]/12 hover:bg-[#C9A961]/22 border border-[#C9A961]/28 transition-colors cursor-pointer"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Cortar p/ próx. folha</span>
                </button>
                {pageIdx > 0 && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onMergeWithPrevious(pageIdx)}
                    title="Unir o conteúdo desta folha ao final da folha anterior"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[#C6D4CC] bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.1] transition-colors cursor-pointer"
                  >
                    <Merge className="w-3 h-3" />
                    <span>Unir anterior</span>
                  </button>
                )}
                {doc.pagesHtml.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onRemovePage(pageIdx)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Remover</span>
                  </button>
                )}
              </div>
            </div>

            <div
              className="print-zoom-reset"
              style={{ width: `${scaledW}px`, height: `${scaledH}px` }}
            >
              <div
                className={`print-a4-sheet bg-white text-black origin-top-left transition-shadow ${
                  isActive
                    ? 'shadow-[0_24px_60px_-14px_rgba(201,169,97,0.34)]'
                    : 'shadow-[0_24px_56px_-18px_rgba(0,0,0,0.85)]'
                }`}
                style={{
                  width: '210mm',
                  height: '297mm',
                  padding: '10mm',
                  boxSizing: 'border-box',
                  transform: `scale(${scale})`,
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {/* Exact Double Black Frame */}
                <div
                  className="w-full h-full flex flex-col"
                  style={{
                    border: '2.5px solid #000000',
                    padding: '2.5px',
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    ref={isFirstBody ? firstBodyInnerRef : undefined}
                    onClick={(e) => {
                      if (e.target === e.currentTarget) {
                        onNavigatePage(pageIdx, 'end');
                      }
                    }}
                    className="relative w-full h-full flex flex-col overflow-hidden cursor-text"
                    style={{
                      border: '1.25px solid #000000',
                      padding: `${doc.bodyPaddingTopMm}mm ${doc.bodyPaddingXmm}mm ${doc.bodyPaddingBottomMm}mm ${doc.bodyPaddingXmm}mm`,
                      boxSizing: 'border-box',
                    }}
                  >
                    {/* Centered Pastel 1º BI Mec (Es) Watermark strictly inside double border */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none absolute inset-[5mm] flex items-center justify-center z-0"
                    >
                      <img
                        src={SHIELD_WATERMARK_URL}
                        alt=""
                        draggable={false}
                        className="w-[88%] max-h-[94%] object-contain"
                        style={{
                          opacity: doc.watermarkOpacity,
                          WebkitPrintColorAdjust: 'exact',
                          printColorAdjust: 'exact',
                        }}
                      />
                    </div>

                    {/* First Body Page Header */}
                    {isFirstBody && (
                      <div ref={firstBodyHeaderRef} className="relative z-10 shrink-0">
                        {doc.bodyHeaderTitle.trim() && (
                          <div className="mb-4" style={{ textAlign: doc.bodyHeaderAlign }}>
                            <InlineEditableText
                              as="span"
                              value={doc.bodyHeaderTitle}
                              onCommit={(val) => onUpdateField('bodyHeaderTitle', val)}
                              ariaLabel="Cabeçalho da folha"
                              className="font-bold underline decoration-black underline-offset-4 tracking-wide"
                              style={{
                                fontFamily: `'${safeFont}', 'Courier New', monospace`,
                                fontSize: '13.5pt',
                                color: '#000000',
                              }}
                            />
                          </div>
                        )}
                        {doc.elogioHeading.trim() && (
                          <InlineEditableText
                            value={doc.elogioHeading}
                            onCommit={(val) => onUpdateField('elogioHeading', val)}
                            ariaLabel="Título do elogio"
                            className="font-bold"
                            style={{
                              fontFamily: `'${safeFont}', 'Courier New', monospace`,
                              fontSize: safeSize,
                              lineHeight: safeLH,
                              color: '#000000',
                              textAlign: doc.elogioHeadingAlign,
                              marginBottom: `${doc.headingBottomGapPt}pt`,
                            }}
                          />
                        )}
                      </div>
                    )}

                    {/* Live Editable Body */}
                    <EditableSheetBody
                      pageIndex={pageIdx}
                      pageCount={doc.pagesHtml.length}
                      html={pageHtml}
                      syncVersion={syncVersion}
                      fontFamily={doc.fontFamily}
                      fontSizePt={doc.fontSizePt}
                      lineHeight={doc.lineHeight}
                      paragraphIndentCm={doc.paragraphIndentCm}
                      paragraphSpacingPt={doc.paragraphSpacingPt}
                      onFocusPage={onFocusPage}
                      onChangeHtml={onChangePageHtml}
                      onLiveInput={onLiveInput}
                      onCrossPageBackspace={onCrossPageBackspace}
                      onCrossPageDelete={onCrossPageDelete}
                      onNavigatePage={onNavigatePage}
                      registerRef={registerEditorRef}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export function ReferenciaElogiosaGenerator() {
  const { firebaseUser } = useAuth();
  const userUid = firebaseUser?.uid || auth.currentUser?.uid || null;
  const isTabletPortrait = useTabletPortrait();
  const [doc, setDoc] = useState<ReferenciaDocumentState>(() => loadInitialReferenciaState());
  const [leftTab, setLeftTab] = useState<LeftPanelTab>('fecho');
  const [tabletDrawer, setTabletDrawer] = useState<TabletDrawerKind>(null);
  const [activeArchiveMeta, setActiveArchiveMeta] = useState<{
    id: string;
    title: string;
    folderId: string;
  } | null>(null);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [showCoverExtras, setShowCoverExtras] = useState<boolean>(false);
  const [showClosingLayoutExtras, setShowClosingLayoutExtras] = useState<boolean>(false);
  const [showSheetMargins, setShowSheetMargins] = useState<boolean>(false);

  // Word Formatting Controls
  const [textColor, setTextColor] = useState<string>('#000000');
  const [highlightColor, setHighlightColor] = useState<string>('#fff59d');
  const [showFindReplace, setShowFindReplace] = useState<boolean>(false);
  const [findQuery, setFindQuery] = useState<string>('');
  const [replaceQuery, setReplaceQuery] = useState<string>('');

  // Spellcheck & Review State
  const [aiIssues, setAiIssues] = useState<ReferenciaSpellIssue[]>([]);
  const [reviewingSpellcheck, setReviewingSpellcheck] = useState<boolean>(false);
  const [spellcheckMessage, setSpellcheckMessage] = useState<string | null>(null);
  const [exportingWord, setExportingWord] = useState<boolean>(false);
  const [importingFile, setImportingFile] = useState<boolean>(false);
  const [dragOverUpload, setDragOverUpload] = useState<boolean>(false);
  const [lastImportSummary, setLastImportSummary] = useState<{
    fileName: string;
    postoGrad: string;
    qm: string;
    nomeCompleto: string;
    honoreeLine: string;
    paragraphCount: number;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const editorRefs = useRef<(HTMLDivElement | null)[]>([]);
  const firstBodyInnerRef = useRef<HTMLDivElement | null>(null);
  const firstBodyHeaderRef = useRef<HTMLDivElement | null>(null);
  const pendingCaretRef = useRef<PageCaretAddress | null>(null);
  const liveReflowRafRef = useRef<number | null>(null);
  const docRef = useRef<ReferenciaDocumentState>(doc);
  docRef.current = doc;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-save to privacy vault
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setSecureVaultItem(REFERENCIA_STORAGE_KEY, JSON.stringify(doc));
      } catch {
        // Ignore quota errors
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [doc]);

  // Ephemeral notice auto-dismiss
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Cancel any pending live reflow RAF on unmount
  useEffect(() => {
    return () => {
      if (liveReflowRafRef.current !== null) {
        window.cancelAnimationFrame(liveReflowRafRef.current);
      }
    };
  }, []);

  const registerEditorRef = useCallback((index: number, el: HTMLDivElement | null) => {
    editorRefs.current[index] = el;
  }, []);

  // Measure exact unscaled A4 inner-box CSS pixels directly from the live DOM
  const measureSheetMetrics = useCallback((): ReferenciaSheetMetrics => {
    const innerEl = firstBodyInnerRef.current;
    if (!innerEl || innerEl.clientHeight < 200 || innerEl.clientWidth < 200) {
      return {};
    }
    const cs = window.getComputedStyle(innerEl);
    const padTop = parseFloat(cs.paddingTop) || 0;
    const padBottom = parseFloat(cs.paddingBottom) || 0;
    const padLeft = parseFloat(cs.paddingLeft) || 0;
    const padRight = parseFloat(cs.paddingRight) || 0;
    const usableWidthPx = Math.max(300, innerEl.clientWidth - padLeft - padRight);
    const usableHeightPx = Math.max(400, innerEl.clientHeight - padTop - padBottom);
    const headerHeightPx = firstBodyHeaderRef.current ? firstBodyHeaderRef.current.offsetHeight : 0;

    return {
      usableWidthPx,
      firstPageMaxPx: Math.max(260, usableHeightPx - headerHeightPx - 2),
      nextPageMaxPx: Math.max(260, usableHeightPx - 2),
      closingBlockHeightPx: 0,
    };
  }, []);

  // Read the current live DOM HTML of every mounted body sheet
  const collectLivePagesHtml = useCallback((): string[] => {
    const currentPages = docRef.current.pagesHtml;
    return currentPages.map((fallbackHtml, idx) => {
      const el = editorRefs.current[idx];
      return el ? el.innerHTML || '<p><br></p>' : fallbackHtml;
    });
  }, []);

  // Capture exact caret address (pageIndex, blockIndexInPage, charOffset) from live Selection
  const captureCurrentPageCaret = useCallback((): PageCaretAddress | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.focusNode) return null;
    const count = docRef.current.pagesHtml.length;
    for (let p = 0; p < count; p++) {
      const ed = editorRefs.current[p];
      if (!ed || !ed.contains(sel.focusNode)) continue;
      const children = Array.from(ed.children) as HTMLElement[];
      if (children.length === 0) {
        return { pageIndex: p, blockIndexInPage: 0, charOffset: 0 };
      }
      if (sel.focusNode === ed) {
        const idx = Math.max(0, Math.min(children.length - 1, sel.focusOffset));
        return { pageIndex: p, blockIndexInPage: idx, charOffset: 0 };
      }
      const block = findDirectChildBlock(ed, sel.focusNode);
      const blockIndex = block ? children.indexOf(block) : 0;
      const targetBlock = block || children[0];
      const charOffset = getTextOffsetInElement(targetBlock, sel.focusNode, sel.focusOffset);
      return {
        pageIndex: p,
        blockIndexInPage: Math.max(0, blockIndex),
        charOffset: Math.max(0, charOffset),
      };
    }
    return null;
  }, []);

  // Restore pending caret synchronously right after EditableSheetBody syncs innerHTML (before paint!)
  useLayoutEffect(() => {
    const pending = pendingCaretRef.current;
    if (!pending) return;
    pendingCaretRef.current = null;

    const clampedPage = Math.max(0, Math.min(doc.pagesHtml.length - 1, pending.pageIndex));
    const targetEditor = editorRefs.current[clampedPage];
    if (!targetEditor) return;

    if (document.activeElement !== targetEditor) {
      targetEditor.focus({ preventScroll: true });
    }
    const children = Array.from(targetEditor.children) as HTMLElement[];
    const targetBlock =
      children[Math.max(0, Math.min(children.length - 1, pending.blockIndexInPage))] || targetEditor;
    setCaretAtTextOffsetInElement(targetBlock, pending.charOffset);
    setActivePageIndex(clampedPage);

    const rect = targetBlock.getBoundingClientRect();
    if (rect.top < 72 || rect.bottom > window.innerHeight - 72) {
      targetBlock.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, [syncVersion, doc.pagesHtml]);

  const runLiveReflow = useCallback(
    (options?: {
      force?: boolean;
      overridePages?: string[];
      overrideCaret?: PageCaretAddress | null;
      preserveFocus?: boolean;
    }) => {
      const currentDoc = docRef.current;
      const metrics = measureSheetMetrics();
      const livePages = options?.overridePages || collectLivePagesHtml();
      const preserveFocus = options?.preserveFocus !== false;

      // Fast path: 1 page that fits completely without overflowing
      if (!options?.force && livePages.length === 1 && !options?.overridePages) {
        const ed0 = editorRefs.current[0];
        if (ed0 && metrics.firstPageMaxPx && ed0.scrollHeight <= metrics.firstPageMaxPx) {
          return;
        }
      }

      const caret =
        options?.overrideCaret !== undefined
          ? options.overrideCaret
          : preserveFocus
            ? captureCurrentPageCaret()
            : null;

      const result = reflowReferenciaPagesWithCaret(livePages, {
        fontFamily: currentDoc.fontFamily,
        fontSizePt: currentDoc.fontSizePt,
        lineHeight: currentDoc.lineHeight,
        paragraphIndentCm: currentDoc.paragraphIndentCm,
        paragraphSpacingPt: currentDoc.paragraphSpacingPt,
        hasBodyHeader: Boolean(currentDoc.bodyHeaderTitle.trim()),
        hasElogioHeading: Boolean(currentDoc.elogioHeading.trim()),
        allowParagraphSplit: currentDoc.allowParagraphSplit,
        bodyPaddingTopMm: currentDoc.bodyPaddingTopMm,
        bodyPaddingBottomMm: currentDoc.bodyPaddingBottomMm,
        bodyPaddingXmm: currentDoc.bodyPaddingXmm,
        headingBottomGapPt: currentDoc.headingBottomGapPt,
        preserveEmptySpacers: true,
        clearManualBreaks: false,
        caret,
        metrics,
      });

      const changed =
        Boolean(options?.force) ||
        result.pagesHtml.length !== livePages.length ||
        result.pagesHtml.some((html, idx) => html !== livePages[idx]);

      if (!changed) {
        return;
      }

      if (result.mappedCaret) {
        pendingCaretRef.current = result.mappedCaret;
        setActivePageIndex(result.mappedCaret.pageIndex);
      }

      setDoc((prev) => ({
        ...prev,
        pagesHtml: result.pagesHtml,
        closingInBody: true,
      }));
      setSyncVersion((v) => v + 1);
    },
    [captureCurrentPageCaret, collectLivePagesHtml, measureSheetMetrics]
  );

  const scheduleLiveReflow = useCallback(
    (_pageIndex?: number) => {
      if (liveReflowRafRef.current !== null) {
        window.cancelAnimationFrame(liveReflowRafRef.current);
      }
      liveReflowRafRef.current = window.requestAnimationFrame(() => {
        liveReflowRafRef.current = null;
        runLiveReflow();
      });
    },
    [runLiveReflow]
  );

  // Seamless cross-page navigation (arrows or clicking blank area on a sheet)
  const handleNavigatePage = useCallback((targetIndex: number, edge: 'start' | 'end') => {
    const count = docRef.current.pagesHtml.length;
    const clamped = Math.max(0, Math.min(count - 1, targetIndex));
    const targetEditor = editorRefs.current[clamped];
    if (!targetEditor) return;

    targetEditor.focus({ preventScroll: true });
    setActivePageIndex(clamped);

    const children = Array.from(targetEditor.children) as HTMLElement[];
    if (children.length === 0) {
      setCaretAtTextOffsetInElement(targetEditor, 0);
      return;
    }
    if (edge === 'start') {
      const first = children[0];
      setCaretAtTextOffsetInElement(first, 0);
      first.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    } else {
      const last = children[children.length - 1];
      setCaretAtTextOffsetInElement(last, getElementPlainTextLength(last));
      last.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
  }, []);

  // Cross-page Backspace ("botão de voltar") at the very top of Sheet 2+ -> pulls text back up to previous sheet!
  const handleCrossPageBackspace = useCallback(
    (pageIdx: number) => {
      if (pageIdx <= 0) return;
      const livePages = collectLivePagesHtml();
      const prevHtml = normalizeReferenciaPageHtml(livePages[pageIdx - 1] || '<p><br></p>', false, true);
      const currHtml = normalizeReferenciaPageHtml(livePages[pageIdx] || '<p><br></p>', false, true);

      const prevDoc = new DOMParser().parseFromString(prevHtml, 'text/html');
      const currDoc = new DOMParser().parseFromString(currHtml, 'text/html');

      const prevChildren = Array.from(prevDoc.body.children) as HTMLElement[];
      const currChildren = Array.from(currDoc.body.children) as HTMLElement[];

      const lastPrev = prevChildren[prevChildren.length - 1];
      const firstCurr = currChildren[0];

      let targetCaret: PageCaretAddress = {
        pageIndex: pageIdx - 1,
        blockIndexInPage: Math.max(0, prevChildren.length - 1),
        charOffset: lastPrev ? getElementPlainTextLength(lastPrev) : 0,
      };
      let removePrevPage = false;

      if (firstCurr && firstCurr.getAttribute('data-ref-break-before') === 'true') {
        // Remove manual page break so content flows naturally back to previous page
        firstCurr.removeAttribute('data-ref-break-before');
        targetCaret = {
          pageIndex: pageIdx,
          blockIndexInPage: 0,
          charOffset: 0,
        };
      } else if (lastPrev && isEmptyParagraphBlock(lastPrev)) {
        // Delete empty Enter spacer line at the bottom of previous page so next page pulls up!
        lastPrev.remove();
        if (prevDoc.body.children.length === 0) {
          removePrevPage = true;
          targetCaret = {
            pageIndex: pageIdx - 1,
            blockIndexInPage: 0,
            charOffset: 0,
          };
        } else {
          targetCaret = {
            pageIndex: pageIdx,
            blockIndexInPage: 0,
            charOffset: 0,
          };
        }
      } else if (
        lastPrev &&
        firstCurr &&
        lastPrev.tagName === 'P' &&
        firstCurr.tagName === 'P' &&
        lastPrev.getAttribute('data-ref-split-end') === 'true' &&
        firstCurr.getAttribute('data-ref-cont') === 'true'
      ) {
        // Two halves of the same split paragraph: delete boundary space (or empty continuation) and rejoin!
        const joinPos = getElementPlainTextLength(lastPrev);
        if (isEmptyParagraphBlock(firstCurr)) {
          firstCurr.remove();
          lastPrev.removeAttribute('data-ref-split-end');
        } else {
          joinSplitParagraphElements(lastPrev, firstCurr, false);
          firstCurr.remove();
        }
        targetCaret = {
          pageIndex: pageIdx - 1,
          blockIndexInPage: Math.max(0, prevChildren.length - 1),
          charOffset: joinPos,
        };
      } else if (
        firstCurr &&
        firstCurr.hasAttribute('data-ref-role') &&
        parseFloat(firstCurr.style.marginTop || '0') > 0
      ) {
        // Pull closing line up by zeroing its top margin before merging with the previous paragraph
        firstCurr.style.marginTop = '0pt';
        targetCaret = {
          pageIndex: pageIdx,
          blockIndexInPage: 0,
          charOffset: 0,
        };
      } else if (lastPrev && firstCurr) {
        // Two separate paragraphs across the page boundary -> merge firstCurr into lastPrev (or delete empty firstCurr)
        const joinPos = getElementPlainTextLength(lastPrev);
        if (isEmptyParagraphBlock(firstCurr)) {
          firstCurr.remove();
        } else if (lastPrev.tagName === 'P' && firstCurr.tagName === 'P') {
          joinSplitParagraphElements(lastPrev, firstCurr, false);
          firstCurr.remove();
        }
        targetCaret = {
          pageIndex: pageIdx - 1,
          blockIndexInPage: Math.max(0, prevChildren.length - 1),
          charOffset: joinPos,
        };
      } else if (!lastPrev) {
        removePrevPage = true;
        targetCaret = {
          pageIndex: pageIdx - 1,
          blockIndexInPage: 0,
          charOffset: 0,
        };
      }

      const nextPages = [...livePages];
      const nextCurrHtml = currDoc.body.innerHTML.trim();
      if (removePrevPage) {
        nextPages[pageIdx] = nextCurrHtml || '<p><br></p>';
        nextPages.splice(pageIdx - 1, 1);
      } else {
        nextPages[pageIdx - 1] = prevDoc.body.innerHTML.trim() || '<p><br></p>';
        if (nextCurrHtml) {
          nextPages[pageIdx] = nextCurrHtml;
        } else {
          nextPages.splice(pageIdx, 1);
        }
      }

      runLiveReflow({
        force: true,
        overridePages: nextPages.length > 0 ? nextPages : ['<p><br></p>'],
        overrideCaret: targetCaret,
      });
    },
    [collectLivePagesHtml, runLiveReflow]
  );

  // Cross-page Forward Delete at the very end of a non-last sheet -> pulls next sheet's start up!
  const handleCrossPageDelete = useCallback(
    (pageIdx: number) => {
      const livePages = collectLivePagesHtml();
      if (pageIdx >= livePages.length - 1) return;

      const currHtml = normalizeReferenciaPageHtml(livePages[pageIdx] || '<p><br></p>', false, true);
      const nextHtml = normalizeReferenciaPageHtml(livePages[pageIdx + 1] || '<p><br></p>', false, true);

      const currDoc = new DOMParser().parseFromString(currHtml, 'text/html');
      const nextDoc = new DOMParser().parseFromString(nextHtml, 'text/html');

      const currChildren = Array.from(currDoc.body.children) as HTMLElement[];
      const nextChildren = Array.from(nextDoc.body.children) as HTMLElement[];

      const lastCurr = currChildren[currChildren.length - 1];
      const firstNext = nextChildren[0];
      if (!lastCurr || !firstNext) return;

      const joinPos = getElementPlainTextLength(lastCurr);

      if (firstNext.getAttribute('data-ref-break-before') === 'true') {
        firstNext.removeAttribute('data-ref-break-before');
      } else if (isEmptyParagraphBlock(firstNext)) {
        firstNext.remove();
      } else if (lastCurr.tagName === 'P' && firstNext.tagName === 'P') {
        joinSplitParagraphElements(lastCurr, firstNext, false);
        firstNext.remove();
      }

      const nextPages = [...livePages];
      nextPages[pageIdx] = currDoc.body.innerHTML.trim() || '<p><br></p>';
      const remainingNext = nextDoc.body.innerHTML.trim();
      if (remainingNext) {
        nextPages[pageIdx + 1] = remainingNext;
      } else {
        nextPages.splice(pageIdx + 1, 1);
      }

      runLiveReflow({
        force: true,
        overridePages: nextPages,
        overrideCaret: {
          pageIndex: pageIdx,
          blockIndexInPage: Math.max(0, currChildren.length - 1),
          charOffset: joinPos,
        },
      });
    },
    [collectLivePagesHtml, runLiveReflow]
  );

  // Automatically re-measure & reflow when typography, margins, or header change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      runLiveReflow({ preserveFocus: true });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [
    doc.fontFamily,
    doc.fontSizePt,
    doc.lineHeight,
    doc.paragraphIndentCm,
    doc.paragraphSpacingPt,
    doc.bodyPaddingTopMm,
    doc.bodyPaddingBottomMm,
    doc.bodyPaddingXmm,
    doc.headingBottomGapPt,
    doc.allowParagraphSplit,
    doc.bodyHeaderTitle,
    doc.elogioHeading,
    runLiveReflow,
  ]);

  const updateField = useCallback(
    <K extends keyof ReferenciaDocumentState>(key: K, value: ReferenciaDocumentState[K]) => {
      setDoc((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  // Two-way sync: updates Fecho sidebar fields AND updates the corresponding live paragraphs inside pagesHtml
  const updateClosingFields = useCallback(
    (
      patch: Partial<ReferenciaDocumentState>,
      roles: ReadonlyArray<ReferenciaClosingRole>,
      options?: { updateText?: boolean; updateStyle?: boolean }
    ) => {
      const nextDoc: ReferenciaDocumentState = { ...docRef.current, ...patch, closingInBody: true };
      const syncedPages = syncClosingRolesInPagesHtml(
        collectLivePagesHtml(),
        nextDoc,
        roles,
        options
      );
      docRef.current = { ...nextDoc, pagesHtml: syncedPages };
      setDoc((prev) => ({ ...prev, ...patch, closingInBody: true, pagesHtml: syncedPages }));
      runLiveReflow({
        force: true,
        overridePages: syncedPages,
        preserveFocus: false,
      });
    },
    [collectLivePagesHtml, runLiveReflow]
  );

  // Derived checkbox state: true when the first closing-role line has a manual page break before it
  const closingStartsOnNewSheet = useMemo(() => {
    for (const html of doc.pagesHtml) {
      const m = html.match(/<p[^>]*data-ref-role\s*=\s*["']closing-[^"']+["'][^>]*>/i);
      if (m) {
        return /data-ref-break-before\s*=\s*["']true["']/i.test(m[0]);
      }
    }
    return false;
  }, [doc.pagesHtml]);

  const handleToggleClosingSeparatePage = useCallback(
    (separate: boolean) => {
      if (typeof DOMParser === 'undefined') return;
      const livePages = collectLivePagesHtml();
      const docs = livePages.map((html) =>
        new DOMParser().parseFromString(html || '<p><br></p>', 'text/html')
      );
      let appliedFirst = false;
      for (const parsed of docs) {
        const roleEls = Array.from(
          parsed.body.querySelectorAll('[data-ref-role^="closing-"]')
        ) as HTMLElement[];
        for (const el of roleEls) {
          if (separate && !appliedFirst) {
            el.setAttribute('data-ref-break-before', 'true');
            appliedFirst = true;
          } else {
            el.removeAttribute('data-ref-break-before');
          }
        }
      }
      const nextPages = docs.map((d) => d.body.innerHTML.trim() || '<p><br></p>');
      runLiveReflow({
        force: true,
        overridePages: nextPages,
        preserveFocus: false,
      });
    },
    [collectLivePagesHtml, runLiveReflow]
  );

  const updateHonoreeParts = useCallback(
    (patch: { honoreeRank?: string; honoreeQm?: string; honoreeFullName?: string }) => {
      setDoc((prev) => {
        const nextRank = patch.honoreeRank !== undefined ? patch.honoreeRank : prev.honoreeRank;
        const nextQm = patch.honoreeQm !== undefined ? patch.honoreeQm : prev.honoreeQm;
        const nextFullName =
          patch.honoreeFullName !== undefined ? patch.honoreeFullName : prev.honoreeFullName;
        const formattedLine = buildFormattedHonoreeLine(nextRank, nextQm, nextFullName);
        const formattedHeading = formattedLine
          ? buildFormattedElogioHeading(nextRank, nextQm, nextFullName)
          : prev.elogioHeading;
        return {
          ...prev,
          honoreeRank: nextRank,
          honoreeQm: nextQm,
          honoreeFullName: nextFullName,
          honoreeName: formattedLine || prev.honoreeName,
          elogioHeading: formattedHeading,
        };
      });
    },
    []
  );

  const handleChangePageHtml = useCallback((pageIdx: number, nextHtml: string) => {
    setDoc((prev) => {
      const nextPages = [...prev.pagesHtml];
      nextPages[pageIdx] = nextHtml;
      const closingPatch = extractClosingSyncFromPagesHtml(nextPages, prev);
      return closingPatch
        ? { ...prev, ...closingPatch, pagesHtml: nextPages }
        : { ...prev, pagesHtml: nextPages };
    });
  }, []);

  // Instant local PT-BR orthography & punctuation check
  const localIssues = useMemo(() => runLocalReferenciaSpellcheck(doc), [doc]);

  // Merge local + server review issues without duplicates
  const allSpellIssues = useMemo(() => {
    const merged: ReferenciaSpellIssue[] = [...localIssues];
    const seen = new Set(
      localIssues.map(
        (it) => `${it.scope}:${it.pageIndex}:${it.paragraphIndex}:${it.original}:${it.suggestion}`
      )
    );
    for (const item of aiIssues) {
      const key = `${item.scope}:${item.pageIndex}:${item.paragraphIndex}:${item.original}:${item.suggestion}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(item);
      }
    }
    return merged;
  }, [localIssues, aiIssues]);

  // Word Formatting Command Helper
  const execFormat = (command: string, value?: string) => {
    const targetEl = editorRefs.current[activePageIndex] || editorRefs.current[0];
    if (targetEl && document.activeElement !== targetEl) {
      targetEl.focus();
    }
    try {
      document.execCommand(command, false, value);
    } catch {
      // Ignore unsupported command
    }
    if (targetEl) {
      handleChangePageHtml(activePageIndex, targetEl.innerHTML || '<p><br></p>');
      scheduleLiveReflow(activePageIndex);
    }
  };

  const findActiveParagraphInEditor = (editorEl: HTMLDivElement): HTMLElement | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.anchorNode;
    if (!node || !editorEl.contains(node)) return null;
    while (node && node.parentNode !== editorEl) {
      node = node.parentNode;
    }
    if (node && node.nodeType === Node.ELEMENT_NODE) {
      return node as HTMLElement;
    }
    return null;
  };

  // Per-paragraph fine spacing adjustment (marginTop or marginBottom)
  const adjustActiveParagraphSpacing = (side: 'top' | 'bottom', deltaPt: number) => {
    const targetEl = editorRefs.current[activePageIndex] || editorRefs.current[0];
    if (!targetEl) return;
    const block = findActiveParagraphInEditor(targetEl);
    if (!block) {
      setNotice('Clique dentro do parágrafo que deseja ajustar.');
      return;
    }
    const prop = side === 'top' ? 'marginTop' : 'marginBottom';
    const currentStr = block.style[prop];
    const currentVal = currentStr ? parseFloat(currentStr) : side === 'bottom' ? doc.paragraphSpacingPt : 0;
    const nextVal = Math.max(0, Math.min(84, Math.round((Number.isFinite(currentVal) ? currentVal : 0) + deltaPt)));
    block.style[prop] = `${nextVal}pt`;
    handleChangePageHtml(activePageIndex, targetEl.innerHTML || '<p><br></p>');
    scheduleLiveReflow(activePageIndex);
  };

  // Per-paragraph fine horizontal offset (left/right nudge in mm, or reset to 0)
  const adjustActiveParagraphOffsetX = (deltaMm: number, reset = false) => {
    const targetEl = editorRefs.current[activePageIndex] || editorRefs.current[0];
    if (!targetEl) return;
    const block = findActiveParagraphInEditor(targetEl);
    if (!block) {
      setNotice('Clique na linha ou parágrafo que deseja mover lateralmente.');
      return;
    }
    const parseMm = (raw: string): number => {
      if (!raw) return 0;
      const num = parseFloat(raw);
      if (!Number.isFinite(num)) return 0;
      if (raw.endsWith('mm')) return num;
      if (raw.endsWith('cm')) return num * 10;
      if (raw.endsWith('px')) return num / 3.7795;
      return num;
    };
    const currentMm = parseMm(block.style.paddingLeft) - parseMm(block.style.paddingRight);
    const nextMm = reset ? 0 : Math.max(-55, Math.min(55, Math.round(currentMm + deltaMm)));
    block.style.paddingLeft = nextMm > 0 ? `${nextMm}mm` : '';
    block.style.paddingRight = nextMm < 0 ? `${Math.abs(nextMm)}mm` : '';

    if (block.getAttribute('data-ref-role') === 'closing-date') {
      updateField('dateOffsetXmm', Math.max(-45, Math.min(45, nextMm)));
    }
    handleChangePageHtml(activePageIndex, targetEl.innerHTML || '<p><br></p>');
    scheduleLiveReflow(activePageIndex);
  };

  // Toggle continuation style (no first-line indent) on the currently focused paragraph
  const toggleActiveParagraphContinuation = () => {
    const targetEl = editorRefs.current[activePageIndex] || editorRefs.current[0];
    if (!targetEl) return;
    const block = findActiveParagraphInEditor(targetEl);
    if (!block) {
      setNotice('Clique dentro do parágrafo que deseja alternar o recuo.');
      return;
    }
    if (block.getAttribute('data-ref-cont') === 'true') {
      block.removeAttribute('data-ref-cont');
    } else {
      block.setAttribute('data-ref-cont', 'true');
    }
    handleChangePageHtml(activePageIndex, targetEl.innerHTML || '<p><br></p>');
    scheduleLiveReflow(activePageIndex);
  };

  // Split text (even right in the middle of a paragraph!) at the current caret and push the rest to the next sheet
  const handleSplitAtCursor = (pageIdx: number) => {
    const editorEl = editorRefs.current[pageIdx];
    if (!editorEl) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.anchorNode || !editorEl.contains(sel.anchorNode)) {
      setNotice('Clique no ponto exato do texto onde deseja cortar para a próxima folha.');
      return;
    }

    const range = sel.getRangeAt(0);
    const block = findActiveParagraphInEditor(editorEl);
    if (!block) {
      setNotice('Posicione o cursor dentro de um parágrafo para cortar para a próxima folha.');
      return;
    }

    const siblings = Array.from(editorEl.children) as HTMLElement[];
    const blockIndex = siblings.indexOf(block);
    if (blockIndex === -1) return;

    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(block);
    beforeRange.setEnd(range.startContainer, range.startOffset);

    const afterRange = document.createRange();
    afterRange.selectNodeContents(block);
    afterRange.setStart(range.endContainer, range.endOffset);

    const beforeFrag = beforeRange.cloneContents();
    const afterFrag = afterRange.cloneContents();

    const tmpBefore = document.createElement('p');
    tmpBefore.appendChild(beforeFrag);
    const tmpAfter = document.createElement('p');
    tmpAfter.appendChild(afterFrag);

    const beforeText = (tmpBefore.textContent || '').replace(/\u00a0/g, ' ').trim();
    const afterText = (tmpAfter.textContent || '').replace(/\u00a0/g, ' ').trim();

    const stayEls: HTMLElement[] = siblings.slice(0, blockIndex).map((el) => el.cloneNode(true) as HTMLElement);
    const moveEls: HTMLElement[] = [];

    if (beforeText && afterText && block.tagName.toUpperCase() === 'P') {
      // Mid-paragraph split!
      const styleAttr = block.getAttribute('style');
      if (styleAttr) {
        tmpBefore.setAttribute('style', styleAttr);
        tmpAfter.setAttribute('style', styleAttr);
      }
      if (block.getAttribute('data-ref-cont') === 'true') {
        tmpBefore.setAttribute('data-ref-cont', 'true');
      }
      tmpBefore.setAttribute('data-ref-split-end', 'true');
      tmpAfter.setAttribute('data-ref-cont', 'true');
      tmpAfter.style.marginTop = '';
      tmpBefore.innerHTML = tmpBefore.innerHTML.replace(/\s+$/, '');
      tmpAfter.innerHTML = tmpAfter.innerHTML.replace(/^\s+/, '');

      stayEls.push(tmpBefore);
      moveEls.push(tmpAfter);
    } else if (!beforeText) {
      // Cursor at start of block -> move this block and everything after it
      moveEls.push(block.cloneNode(true) as HTMLElement);
    } else {
      // Cursor at end of block -> keep this block and move everything after it
      stayEls.push(block.cloneNode(true) as HTMLElement);
    }

    for (let i = blockIndex + 1; i < siblings.length; i++) {
      moveEls.push(siblings[i].cloneNode(true) as HTMLElement);
    }

    if (moveEls.length === 0) {
      setNotice('Não há texto depois do cursor para enviar à próxima folha.');
      return;
    }

    // Mark the first moved block with a manual page break so it stays on the next sheet until Backspace removes it
    moveEls[0].setAttribute('data-ref-break-before', 'true');

    const nextCurrentHtml =
      stayEls.length > 0 ? stayEls.map((el) => el.outerHTML).join('') : '<p><br></p>';
    const movedHtml = moveEls.map((el) => el.outerHTML).join('');

    const nextPages = collectLivePagesHtml();
    nextPages[pageIdx] = nextCurrentHtml;
    if (pageIdx + 1 < nextPages.length) {
      const existingNext = nextPages[pageIdx + 1] || '';
      const strippedNext = existingNext.replace(/<p[^>]*>\s*<br\s*\/?>\s*<\/p>/gi, '').trim();
      nextPages[pageIdx + 1] = strippedNext ? `${movedHtml}${existingNext}` : movedHtml;
    } else {
      nextPages.push(movedHtml);
    }

    runLiveReflow({
      force: true,
      overridePages: nextPages,
      overrideCaret: { pageIndex: pageIdx + 1, blockIndexInPage: 0, charOffset: 0 },
    });
    setNotice('Trecho enviado para a próxima folha (use Backspace no início para voltar).');
  };

  // Merge sheet `pageIdx` back into the end of `pageIdx - 1` (rejoining split paragraphs seamlessly)
  const handleMergeWithPrevious = (pageIdx: number) => {
    if (pageIdx <= 0) return;
    const nextPages = collectLivePagesHtml();
    const prevDoc = new DOMParser().parseFromString(nextPages[pageIdx - 1] || '', 'text/html');
    const currDoc = new DOMParser().parseFromString(nextPages[pageIdx] || '', 'text/html');

    const prevChildren = Array.from(prevDoc.body.children) as HTMLElement[];
    const currChildren = Array.from(currDoc.body.children) as HTMLElement[];

    const lastPrev = prevChildren[prevChildren.length - 1];
    const firstCurr = currChildren[0];
    if (firstCurr) {
      firstCurr.removeAttribute('data-ref-break-before');
    }

    if (
      lastPrev &&
      firstCurr &&
      lastPrev.tagName === 'P' &&
      firstCurr.tagName === 'P' &&
      lastPrev.getAttribute('data-ref-split-end') === 'true' &&
      firstCurr.getAttribute('data-ref-cont') === 'true'
    ) {
      joinSplitParagraphElements(lastPrev, firstCurr, true);
      currChildren.shift();
    }

    for (const ch of currChildren) {
      prevDoc.body.appendChild(ch);
    }

    nextPages[pageIdx - 1] = prevDoc.body.innerHTML || '<p><br></p>';
    nextPages.splice(pageIdx, 1);

    runLiveReflow({
      force: true,
      overridePages: nextPages,
      overrideCaret: {
        pageIndex: Math.max(0, pageIdx - 1),
        blockIndexInPage: Math.max(0, prevChildren.length - 1),
        charOffset: lastPrev ? getElementPlainTextLength(lastPrev) : 0,
      },
    });
    setNotice('Folha unida com a anterior.');
  };

  // Normalize paragraphs & punctuation spacing across all pages
  const handleNormalizeAndReflow = () => {
    const livePages = collectLivePagesHtml();
    const normalizedPages = livePages.map((html) => normalizeReferenciaPageHtml(html, true, false));
    const result = reflowReferenciaPagesWithCaret(normalizedPages, {
      fontFamily: doc.fontFamily,
      fontSizePt: doc.fontSizePt,
      lineHeight: doc.lineHeight,
      paragraphIndentCm: doc.paragraphIndentCm,
      paragraphSpacingPt: doc.paragraphSpacingPt,
      hasBodyHeader: Boolean(doc.bodyHeaderTitle.trim()),
      hasElogioHeading: Boolean(doc.elogioHeading.trim()),
      allowParagraphSplit: doc.allowParagraphSplit,
      bodyPaddingTopMm: doc.bodyPaddingTopMm,
      bodyPaddingBottomMm: doc.bodyPaddingBottomMm,
      bodyPaddingXmm: doc.bodyPaddingXmm,
      headingBottomGapPt: doc.headingBottomGapPt,
      preserveEmptySpacers: false,
      clearManualBreaks: true,
      metrics: measureSheetMetrics(),
    });
    setDoc((prev) => ({
      ...prev,
      pagesHtml: result.pagesHtml,
      closingInBody: true,
    }));
    setSyncVersion((v) => v + 1);
    setNotice(
      `Parágrafos padronizados (${result.pagesHtml.length} ${result.pagesHtml.length === 1 ? 'folha' : 'folhas'}).`
    );
  };

  const handleAddPage = () => {
    const nextIdx = doc.pagesHtml.length;
    pendingCaretRef.current = { pageIndex: nextIdx, blockIndexInPage: 0, charOffset: 0 };
    setDoc((prev) => ({
      ...prev,
      pagesHtml: [...prev.pagesHtml, '<p data-ref-break-before="true"><br></p>'],
    }));
    setActivePageIndex(nextIdx);
    setSyncVersion((v) => v + 1);
  };

  const handleRemovePage = (index: number) => {
    if (doc.pagesHtml.length <= 1) return;
    setDoc((prev) => ({
      ...prev,
      pagesHtml: prev.pagesHtml.filter((_, idx) => idx !== index),
    }));
    setActivePageIndex((prev) => Math.max(0, Math.min(prev, doc.pagesHtml.length - 2)));
    setSyncVersion((v) => v + 1);
  };

  const handleResetTemplate = () => {
    const fresh = ensureClosingBlocksInPagesHtml(createDefaultReferenciaState());
    setDoc(fresh);
    setAiIssues([]);
    setSpellcheckMessage(null);
    setLastImportSummary(null);
    setActivePageIndex(0);
    setSyncVersion((v) => v + 1);
    setNotice('Modelo padrão restaurado.');
  };

  const processUploadedFile = async (file: File) => {
    setImportingFile(true);
    try {
      const rawText = await extractRawTextFromAnyFile(file);
      if (!rawText || !rawText.trim()) {
        throw new Error('Não foi possível extrair texto deste arquivo.');
      }

      const localParsed = parseReferenciaTextLocally(rawText, file.name);
      let serverParsed: Partial<ParsedReferenciaFileOutput> | null = null;

      try {
        const idToken = await auth.currentUser?.getIdToken?.();
        const response = await fetch('/api/referencia/parse-file', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
          },
          body: JSON.stringify({
            rawText: rawText.slice(0, 60000),
            fileName: file.name,
          }),
        });
        if (response.ok) {
          const data = (await response.json()) as Partial<ParsedReferenciaFileOutput> & {
            providerUsed?: string;
          };
          if (data.providerUsed === 'gemini') {
            serverParsed = data;
          }
        }
      } catch {
        // Fallback seamlessly to local parser
      }

      const postoGrad = (serverParsed?.postoGrad || localParsed.postoGrad || '').trim();
      const qm = (serverParsed?.qm || localParsed.qm || '').trim();
      const nomeCompleto = (serverParsed?.nomeCompleto || localParsed.nomeCompleto || '').trim();
      const elogioCategory = (
        serverParsed?.elogioCategory ||
        localParsed.elogioCategory ||
        ''
      ).trim();

      let paragraphs =
        Array.isArray(serverParsed?.paragraphs) && serverParsed.paragraphs.length > 0
          ? serverParsed.paragraphs.map((p) => String(p || '').trim()).filter(Boolean)
          : localParsed.paragraphs;

      if (paragraphs.length === 0) {
        paragraphs = rawText
          .replace(/\r\n/g, '\n')
          .split(/\n+/)
          .map((l) => l.replace(/\s+/g, ' ').trim())
          .filter(Boolean);
      }

      const closingMotto = (serverParsed?.closingMotto || localParsed.closingMotto || '').trim();
      const signerName = (serverParsed?.signerName || localParsed.signerName || '').trim();
      const signerRole = (serverParsed?.signerRole || localParsed.signerRole || '').trim();
      const dateCity = (serverParsed?.dateCity || localParsed.dateCity || '').trim();
      const dateIso = (serverParsed?.dateIso || localParsed.dateIso || '').trim();

      const formattedHonoree = buildFormattedHonoreeLine(postoGrad, qm, nomeCompleto);
      const formattedHeading = formattedHonoree
        ? buildFormattedElogioHeading(postoGrad, qm, nomeCompleto, elogioCategory)
        : '';

      const rawParagraphsHtml =
        paragraphs.length > 0
          ? paragraphs.map((p) => `<p>${escapeHtmlText(p)}</p>`).join('')
          : '<p><br></p>';
      const normalizedHtml = normalizeReferenciaPageHtml(rawParagraphsHtml, true);

      const nextDocDraft: ReferenciaDocumentState = {
        ...doc,
        honoreeRank: postoGrad || doc.honoreeRank,
        honoreeQm: qm || doc.honoreeQm,
        honoreeFullName: nomeCompleto || doc.honoreeFullName,
        honoreeName: formattedHonoree || doc.honoreeName,
        elogioHeading: formattedHeading || doc.elogioHeading,
        closingMotto: closingMotto || doc.closingMotto,
        signerName: signerName || doc.signerName,
        signerRole: signerRole || doc.signerRole,
        dateCity: dateCity || doc.dateCity,
        dateIso: /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : doc.dateIso,
        dateCustomText: dateCity || dateIso ? '' : doc.dateCustomText,
        closingInBody: true,
      };

      const closingHtml = buildClosingBlocksHtml(nextDocDraft);
      const combinedHtml = `${normalizedHtml}${closingHtml}`;

      const repaginatedResult = reflowReferenciaPagesWithCaret([combinedHtml], {
        fontFamily: nextDocDraft.fontFamily,
        fontSizePt: nextDocDraft.fontSizePt,
        lineHeight: nextDocDraft.lineHeight,
        paragraphIndentCm: nextDocDraft.paragraphIndentCm,
        paragraphSpacingPt: nextDocDraft.paragraphSpacingPt,
        hasBodyHeader: Boolean(nextDocDraft.bodyHeaderTitle.trim()),
        hasElogioHeading: Boolean(nextDocDraft.elogioHeading.trim()),
        allowParagraphSplit: nextDocDraft.allowParagraphSplit,
        bodyPaddingTopMm: nextDocDraft.bodyPaddingTopMm,
        bodyPaddingBottomMm: nextDocDraft.bodyPaddingBottomMm,
        bodyPaddingXmm: nextDocDraft.bodyPaddingXmm,
        headingBottomGapPt: nextDocDraft.headingBottomGapPt,
        preserveEmptySpacers: false,
        clearManualBreaks: true,
        metrics: measureSheetMetrics(),
      });
      const repaginated = repaginatedResult.pagesHtml;

      setDoc({
        ...nextDocDraft,
        pagesHtml: repaginated,
      });

      setLastImportSummary({
        fileName: file.name,
        postoGrad,
        qm,
        nomeCompleto,
        honoreeLine: formattedHonoree,
        paragraphCount: paragraphs.length,
      });
      setAiIssues([]);
      setSpellcheckMessage(null);
      setActivePageIndex(0);
      setSyncVersion((v) => v + 1);
      setNotice(
        `Texto extraído (${paragraphs.length} ${paragraphs.length === 1 ? 'parágrafo' : 'parágrafos'}, ${repaginated.length} ${repaginated.length === 1 ? 'folha' : 'folhas'}).`
      );
      void logActivity({
        module: 'referencia',
        action: 'import_file',
        summary: `Importou arquivo na Referência Elogiosa`,
        detail: formattedHonoree ? `${file.name} · ${formattedHonoree}` : file.name,
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Falha ao importar arquivo.');
    } finally {
      setImportingFile(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processUploadedFile(file);
  };

  const handleDropUpload = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    markDropEventHandled(e.nativeEvent);
    setDragOverUpload(false);
    const file = extractDroppedFiles(e.dataTransfer)[0];
    if (!file || importingFile) return;
    await processUploadedFile(file);
  };

  const { isDraggingFiles } = useWindowFileDrop({
    enabled: !importingFile,
    onDropFiles: (files) => {
      const file = files[0];
      if (file) void processUploadedFile(file);
    },
  });

  const handleApplySpellIssue = (issue: ReferenciaSpellIssue) => {
    if (issue.scope === 'heading' && issue.fieldKey === 'elogioHeading') {
      setDoc((prev) => ({
        ...prev,
        elogioHeading: prev.elogioHeading.replace(issue.original, issue.suggestion),
      }));
    } else if (issue.scope === 'closing' && issue.fieldKey) {
      const key = issue.fieldKey;
      setDoc((prev) => ({
        ...prev,
        [key]: String(prev[key] || '').replace(issue.original, issue.suggestion),
      }));
    } else if (issue.scope === 'body') {
      setDoc((prev) => {
        const nextPages = [...prev.pagesHtml];
        const target = nextPages[issue.pageIndex];
        if (!target) return prev;
        const result = replaceTextInPageHtml(
          target,
          issue.paragraphIndex,
          issue.original,
          issue.suggestion
        );
        if (!result.replaced) return prev;
        nextPages[issue.pageIndex] = result.html;
        const closingPatch = extractClosingSyncFromPagesHtml(nextPages, prev);
        return closingPatch
          ? { ...prev, ...closingPatch, pagesHtml: nextPages }
          : { ...prev, pagesHtml: nextPages };
      });
      setSyncVersion((v) => v + 1);
    }

    setAiIssues((prev) => prev.filter((item) => item.id !== issue.id));
  };

  const handleApplyAllSpellIssues = () => {
    if (allSpellIssues.length === 0) return;

    setDoc((prev) => {
      let nextElogioHeading = prev.elogioHeading;
      let nextClosingMotto = prev.closingMotto;
      let nextSignerName = prev.signerName;
      let nextSignerRole = prev.signerRole;
      const nextPages = [...prev.pagesHtml];

      for (const issue of allSpellIssues) {
        if (issue.scope === 'heading' && issue.fieldKey === 'elogioHeading') {
          nextElogioHeading = nextElogioHeading.replace(issue.original, issue.suggestion);
        } else if (issue.scope === 'closing') {
          if (issue.fieldKey === 'closingMotto') {
            nextClosingMotto = nextClosingMotto.replace(issue.original, issue.suggestion);
          } else if (issue.fieldKey === 'signerName') {
            nextSignerName = nextSignerName.replace(issue.original, issue.suggestion);
          } else if (issue.fieldKey === 'signerRole') {
            nextSignerRole = nextSignerRole.replace(issue.original, issue.suggestion);
          }
        } else if (issue.scope === 'body' && nextPages[issue.pageIndex]) {
          const res = replaceTextInPageHtml(
            nextPages[issue.pageIndex],
            issue.paragraphIndex,
            issue.original,
            issue.suggestion
          );
          if (res.replaced) {
            nextPages[issue.pageIndex] = res.html;
          }
        }
      }

      const nextDoc: ReferenciaDocumentState = {
        ...prev,
        elogioHeading: nextElogioHeading,
        closingMotto: nextClosingMotto,
        signerName: nextSignerName,
        signerRole: nextSignerRole,
        pagesHtml: nextPages,
      };
      const closingPatch = extractClosingSyncFromPagesHtml(nextPages, nextDoc);
      return closingPatch ? { ...nextDoc, ...closingPatch } : nextDoc;
    });

    const fixedCount = allSpellIssues.length;
    setAiIssues([]);
    setSyncVersion((v) => v + 1);
    setNotice(`${fixedCount} ${fixedCount === 1 ? 'ajuste aplicado' : 'ajustes aplicados'}.`);
  };

  const handleRunDeepSpellcheck = async () => {
    setReviewingSpellcheck(true);
    setSpellcheckMessage(null);

    try {
      const indexedEntries: Array<{
        index: number;
        text: string;
        scope: 'heading' | 'body' | 'closing';
        pageIndex: number;
        paragraphIndex: number;
        fieldKey?: 'elogioHeading' | 'closingMotto' | 'signerName' | 'signerRole';
      }> = [];

      let nextIdx = 0;
      if (doc.elogioHeading.trim()) {
        indexedEntries.push({
          index: nextIdx++,
          text: doc.elogioHeading.trim(),
          scope: 'heading',
          pageIndex: 0,
          paragraphIndex: 0,
          fieldKey: 'elogioHeading',
        });
      }

      doc.pagesHtml.forEach((pageHtml, pageIndex) => {
        const paras = extractParagraphTextsFromHtml(pageHtml);
        paras.forEach((pText, paragraphIndex) => {
          indexedEntries.push({
            index: nextIdx++,
            text: pText,
            scope: 'body',
            pageIndex,
            paragraphIndex,
          });
        });
      });

      if (!doc.closingInBody) {
        const closingPairs: Array<{ key: 'closingMotto' | 'signerName' | 'signerRole'; val: string }> = [
          { key: 'closingMotto', val: doc.closingMotto },
          { key: 'signerName', val: doc.signerName },
          { key: 'signerRole', val: doc.signerRole },
        ];
        for (const pair of closingPairs) {
          if (pair.val.trim()) {
            indexedEntries.push({
              index: nextIdx++,
              text: pair.val.trim(),
              scope: 'closing',
              pageIndex: -1,
              paragraphIndex: 0,
              fieldKey: pair.key,
            });
          }
        }
      }

      if (indexedEntries.length === 0) {
        setSpellcheckMessage('Nenhum texto para revisar.');
        return;
      }

      const idToken = await auth.currentUser?.getIdToken?.();
      const response = await fetch('/api/referencia/spellcheck', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          paragraphs: indexedEntries.map((e) => ({ index: e.index, text: e.text })),
        }),
      });

      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Revisão avançada indisponível no momento.');
      }

      const data = (await response.json()) as {
        providerUsed?: string;
        issues?: Array<{
          id: string;
          paragraphIndex: number;
          original: string;
          suggestion: string;
          category: SpellcheckCategory;
          explanation: string;
        }>;
      };

      const entryMap = new Map(indexedEntries.map((e) => [e.index, e]));
      const mapped: ReferenciaSpellIssue[] = [];

      for (const raw of data.issues || []) {
        const meta = entryMap.get(raw.paragraphIndex);
        if (!meta) continue;
        mapped.push({
          id: raw.id,
          source: 'revisor',
          scope: meta.scope,
          pageIndex: meta.pageIndex,
          paragraphIndex: meta.paragraphIndex,
          globalParagraphIndex: meta.index,
          fieldKey: meta.fieldKey,
          original: raw.original,
          suggestion: raw.suggestion,
          category: raw.category,
          explanation: raw.explanation,
        });
      }

      setAiIssues(mapped);
      const total = mapped.length + localIssues.length;
      setSpellcheckMessage(
        total === 0
          ? 'Texto revisado: nenhum erro de ortografia ou pontuação encontrado.'
          : `Revisão concluída: ${mapped.length} apontamento${mapped.length === 1 ? '' : 's'} adicional${mapped.length === 1 ? '' : 'is'}.`
      );
    } catch (err) {
      setSpellcheckMessage(
        err instanceof Error
          ? err.message
          : 'Revisão online indisponível. O corretor local segue ativo.'
      );
    } finally {
      setReviewingSpellcheck(false);
    }
  };

  const handleReplaceAllInBody = () => {
    const query = findQuery;
    if (!query) return;
    let totalReplaced = 0;

    setDoc((prev) => {
      const nextPages = prev.pagesHtml.map((html) => {
        if (typeof DOMParser === 'undefined') return html;
        const parsed = new DOMParser().parseFromString(html, 'text/html');
        const walker = parsed.createTreeWalker(parsed.body, NodeFilter.SHOW_TEXT);
        let node: Node | null;
        while ((node = walker.nextNode())) {
          const tn = node as Text;
          if (tn.data.includes(query)) {
            const parts = tn.data.split(query);
            totalReplaced += parts.length - 1;
            tn.data = parts.join(replaceQuery);
          }
        }
        return parsed.body.innerHTML;
      });
      return { ...prev, pagesHtml: nextPages };
    });

    setSyncVersion((v) => v + 1);
    setNotice(
      totalReplaced > 0
        ? `${totalReplaced} substituição${totalReplaced > 1 ? 'ões' : ''} realizada${totalReplaced > 1 ? 's' : ''}.`
        : 'Nenhuma ocorrência encontrada.'
    );
  };

  const handlePrint = () => {
    void logActivity({
      module: 'referencia',
      action: 'print_pdf',
      summary: `Imprimiu / gerou PDF de Referência Elogiosa`,
      detail: doc.honoreeName || doc.elogioHeading,
    });
    window.print();
  };

  const handleExportWord = async () => {
    setExportingWord(true);
    try {
      await exportReferenciaToWordDoc(doc, false);
      setNotice('Word (.doc) exportado.');
      void logActivity({
        module: 'referencia',
        action: 'export_word',
        summary: `Exportou Referência Elogiosa em Word (.doc)`,
        detail: doc.honoreeName || doc.elogioHeading,
      });
    } catch {
      setNotice('Erro ao exportar arquivo Word.');
    } finally {
      setExportingWord(false);
    }
  };

  const formattedDatePreview = useMemo(() => resolveReferenciaDateLine(doc), [doc]);

  // ── SECTION 1: DOCUMENTO / CAPA ─────────────────────────────────────────
  const renderDocumentoSection = () => (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={importingFile}
          className="siscom-btn siscom-btn-gold text-xs px-2.5"
        >
          {importingFile ? <SiscomSpinner className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
          <span>Subir arquivo</span>
        </button>
        <button
          type="button"
          onClick={handleResetTemplate}
          className="siscom-btn siscom-btn-secondary text-xs px-2.5"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Modelo padrão</span>
        </button>
      </div>

      <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] cursor-pointer">
        <span className="text-xs font-medium text-[#E5ECE8]">Incluir capa (Folha 01)</span>
        <input
          type="checkbox"
          checked={doc.includeCover}
          onChange={(e) => updateField('includeCover', e.target.checked)}
          className="w-4 h-4 accent-[#3A7859] cursor-pointer"
        />
      </label>

      <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2.5">
        <div className="text-xs font-semibold text-[#E7C580]">Dados do militar</div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="siscom-field-label">Posto / Grad.</label>
            <input
              type="text"
              value={doc.honoreeRank}
              onChange={(e) => updateHonoreeParts({ honoreeRank: e.target.value })}
              placeholder="Ex.: 1º SGT"
              className="siscom-input text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="siscom-field-label">QM</label>
            <input
              type="text"
              value={doc.honoreeQm}
              onChange={(e) => updateHonoreeParts({ honoreeQm: e.target.value })}
              placeholder="Ex.: INF, COM, MB"
              className="siscom-input text-xs"
            />
          </div>
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Nome completo</label>
          <input
            type="text"
            value={doc.honoreeFullName}
            onChange={(e) => updateHonoreeParts({ honoreeFullName: e.target.value })}
            placeholder="Ex.: ROBSON DOS SANTOS BARBOSA"
            className="siscom-input text-xs"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="siscom-field-label">Militar homenageado (capa)</label>
        <input
          type="text"
          value={doc.honoreeName}
          onChange={(e) => updateField('honoreeName', e.target.value)}
          placeholder="Ex.: 1º SGT INF NOME COMPLETO"
          className="siscom-input text-xs"
        />
      </div>

      <div className="space-y-1.5">
        <label className="siscom-field-label">Título do elogio (topo do texto)</label>
        <input
          type="text"
          value={doc.elogioHeading}
          onChange={(e) => updateField('elogioHeading', e.target.value)}
          placeholder="Ex.: ELOGIO DE SARGENTO – ..."
          className="siscom-input text-xs"
        />
        <AlignButtons
          value={doc.elogioHeadingAlign}
          onChange={(next) => updateField('elogioHeadingAlign', next)}
          ariaLabel="Alinhamento do título do elogio"
        />
      </div>

      <div className="space-y-1.5">
        <label className="siscom-field-label">Cabeçalho da folha</label>
        <input
          type="text"
          value={doc.bodyHeaderTitle}
          onChange={(e) => updateField('bodyHeaderTitle', e.target.value)}
          className="siscom-input text-xs"
        />
        <AlignButtons
          value={doc.bodyHeaderAlign}
          onChange={(next) => updateField('bodyHeaderAlign', next)}
          ariaLabel="Alinhamento do cabeçalho da folha"
        />
      </div>

      <div className="rounded-xl border border-white/[0.09] bg-white/[0.02] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowCoverExtras((v) => !v)}
          className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-medium text-[#D6C39A] hover:bg-white/[0.03] cursor-pointer"
        >
          <span>Textos da capa</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform ${showCoverExtras ? 'rotate-180' : ''}`}
          />
        </button>
        {showCoverExtras && (
          <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-white/[0.07]">
            <div className="space-y-1">
              <label className="siscom-field-label">Organização Militar</label>
              <input
                type="text"
                value={doc.coverOmTop}
                onChange={(e) => updateField('coverOmTop', e.target.value)}
                className="siscom-input text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="siscom-field-label">Regimento</label>
              <input
                type="text"
                value={doc.coverRegiment}
                onChange={(e) => updateField('coverRegiment', e.target.value)}
                className="siscom-input text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="siscom-field-label">Título (linha 1)</label>
                <input
                  type="text"
                  value={doc.coverTitleLine1}
                  onChange={(e) => updateField('coverTitleLine1', e.target.value)}
                  className="siscom-input text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="siscom-field-label">Título (linha 2)</label>
                <input
                  type="text"
                  value={doc.coverTitleLine2}
                  onChange={(e) => updateField('coverTitleLine2', e.target.value)}
                  className="siscom-input text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="siscom-field-label">Lema (linha 1)</label>
                <input
                  type="text"
                  value={doc.coverMottoLine1}
                  onChange={(e) => updateField('coverMottoLine1', e.target.value)}
                  className="siscom-input text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="siscom-field-label">Lema (linha 2)</label>
                <input
                  type="text"
                  value={doc.coverMottoLine2}
                  onChange={(e) => updateField('coverMottoLine2', e.target.value)}
                  className="siscom-input text-xs"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] cursor-pointer">
        <span className="text-xs font-medium text-[#E5ECE8]">
          Permitir cortar parágrafo entre folhas
        </span>
        <input
          type="checkbox"
          checked={doc.allowParagraphSplit}
          onChange={(e) => updateField('allowParagraphSplit', e.target.checked)}
          className="w-4 h-4 accent-[#3A7859] cursor-pointer"
        />
      </label>

      <div className="grid grid-cols-2 gap-2 pt-1">
        <button
          type="button"
          onClick={handleAddPage}
          className="siscom-btn siscom-btn-secondary text-xs px-2.5"
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          <span>+ Folha</span>
        </button>
        <button
          type="button"
          onClick={handleNormalizeAndReflow}
          className="siscom-btn siscom-btn-gold text-xs px-2.5"
        >
          <Wand2 className="w-3.5 h-3.5" />
          <span>Repaginar A4</span>
        </button>
      </div>
    </div>
  );

  // ── SECTION 2: FINAL, ASSINATURA, FUNÇÃO E DATA ─────────────────────────
  const renderFechoSection = () => (
    <div className="space-y-3.5">
      {/* 1. O FINAL */}
      <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#E7C580]">
          <Sparkles className="w-3.5 h-3.5" />
          <span>O final</span>
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Frase / grito de encerramento</label>
          <input
            type="text"
            value={doc.closingMotto}
            onChange={(e) =>
              updateClosingFields({ closingMotto: e.target.value }, ['closing-motto'], {
                updateText: true,
                updateStyle: false,
              })
            }
            placeholder="Leões de Guerra! Aço – SAMPAIO!"
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Rodapé — linha 1</label>
          <input
            type="text"
            value={doc.footerLine1}
            onChange={(e) =>
              updateClosingFields({ footerLine1: e.target.value }, ['closing-footer-1'], {
                updateText: true,
                updateStyle: false,
              })
            }
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Rodapé — linha 2</label>
          <input
            type="text"
            value={doc.footerLine2}
            onChange={(e) =>
              updateClosingFields({ footerLine2: e.target.value }, ['closing-footer-2'], {
                updateText: true,
                updateStyle: false,
              })
            }
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Rodapé — lema (linha 3)</label>
          <input
            type="text"
            value={doc.footerLine3}
            onChange={(e) =>
              updateClosingFields({ footerLine3: e.target.value }, ['closing-footer-3'], {
                updateText: true,
                updateStyle: false,
              })
            }
            className="siscom-input text-xs"
          />
        </div>
      </div>

      {/* 2. QUEM VAI ASSINAR + 3. FUNÇÃO */}
      <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#E7C580]">
          <PenTool className="w-3.5 h-3.5" />
          <span>Assinatura e função</span>
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Quem vai assinar</label>
          <input
            type="text"
            value={doc.signerName}
            onChange={(e) =>
              updateClosingFields({ signerName: e.target.value }, ['closing-signer-name'], {
                updateText: true,
                updateStyle: false,
              })
            }
            placeholder="Ex.: ALEX FERREIRA GOMES JÚNIOR – TC"
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Função de quem assina</label>
          <input
            type="text"
            value={doc.signerRole}
            onChange={(e) =>
              updateClosingFields({ signerRole: e.target.value }, ['closing-signer-role'], {
                updateText: true,
                updateStyle: false,
              })
            }
            placeholder="Ex.: Comandante do 1º BI Mec (Es)"
            className="siscom-input text-xs"
          />
        </div>
      </div>

      {/* 4. A DATA + POSICIONAMENTO */}
      <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E7C580]">
            <Calendar className="w-3.5 h-3.5" />
            <span>A data e posição</span>
          </div>
          <button
            type="button"
            onClick={() =>
              updateClosingFields(
                { dateIso: getTodayIsoLocal(), dateCustomText: '' },
                ['closing-date'],
                { updateText: true, updateStyle: false }
              )
            }
            className="px-2 py-1 rounded-lg text-[11px] font-medium bg-white/[0.06] hover:bg-white/[0.12] text-[#E8EEEA] border border-white/[0.12] cursor-pointer"
          >
            Hoje
          </button>
        </div>

        <div className="space-y-1">
          <label className="siscom-field-label">Cidade</label>
          <input
            type="text"
            value={doc.dateCity}
            onChange={(e) =>
              updateClosingFields(
                { dateCity: e.target.value, dateCustomText: '' },
                ['closing-date'],
                { updateText: true, updateStyle: false }
              )
            }
            placeholder="Rio de Janeiro"
            className="siscom-input text-xs"
          />
        </div>

        <div className="space-y-1">
          <label className="siscom-field-label">Data do documento</label>
          <input
            type="date"
            value={doc.dateIso}
            onChange={(e) =>
              updateClosingFields(
                { dateIso: e.target.value, dateCustomText: '' },
                ['closing-date'],
                { updateText: true, updateStyle: false }
              )
            }
            className="siscom-input text-xs"
          />
        </div>

        <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
          <span className="text-xs text-[#C6D2CB]">Mês em MAIÚSCULAS</span>
          <input
            type="checkbox"
            checked={doc.dateMonthUppercase}
            onChange={(e) =>
              updateClosingFields(
                { dateMonthUppercase: e.target.checked, dateCustomText: '' },
                ['closing-date'],
                { updateText: true, updateStyle: false }
              )
            }
            className="w-4 h-4 accent-[#3A7859] cursor-pointer"
          />
        </label>

        {/* Posicionamento da data */}
        <div className="space-y-1.5 pt-1 border-t border-white/[0.07]">
          <label className="siscom-field-label">Alinhamento da data</label>
          <AlignButtons
            value={doc.dateAlign}
            onChange={(next) =>
              updateClosingFields({ dateAlign: next }, ['closing-date'], {
                updateText: false,
                updateStyle: true,
              })
            }
            ariaLabel="Alinhamento da data"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
            <span className="inline-flex items-center gap-1">
              <MoveHorizontal className="w-3 h-3 text-[#E7C580]" />
              <span>Ajuste lateral da data</span>
            </span>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[#E7C580]">
                {doc.dateOffsetXmm > 0 ? `+${doc.dateOffsetXmm}` : doc.dateOffsetXmm} mm
              </span>
              {doc.dateOffsetXmm !== 0 && (
                <button
                  type="button"
                  onClick={() =>
                    updateClosingFields({ dateOffsetXmm: 0 }, ['closing-date'], {
                      updateText: false,
                      updateStyle: true,
                    })
                  }
                  className="text-[10px] text-[#B7C2BC] hover:text-white underline cursor-pointer"
                >
                  zerar
                </button>
              )}
            </div>
          </div>
          <input
            type="range"
            min={-45}
            max={45}
            step={1}
            value={doc.dateOffsetXmm}
            onChange={(e) =>
              updateClosingFields({ dateOffsetXmm: Number(e.target.value) }, ['closing-date'], {
                updateText: false,
                updateStyle: true,
              })
            }
            className="w-full accent-[#C9A660] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
            <span>Espaço abaixo da data</span>
            <span className="font-mono text-[#E7C580]">{doc.dateBottomGapPt} pt</span>
          </div>
          <input
            type="range"
            min={0}
            max={96}
            step={2}
            value={doc.dateBottomGapPt}
            onChange={(e) =>
              updateClosingFields({ dateBottomGapPt: Number(e.target.value) }, ['closing-date'], {
                updateText: false,
                updateStyle: true,
              })
            }
            className="w-full accent-[#C9A660] cursor-pointer"
          />
        </div>

        <div
          className="px-2.5 py-2 rounded-lg bg-black/35 border border-white/[0.08] text-xs font-mono text-[#E7C580]"
          style={{ textAlign: doc.dateAlign }}
        >
          {formattedDatePreview}
        </div>
        {doc.dateCustomText.trim() && (
          <button
            type="button"
            onClick={() =>
              updateClosingFields({ dateCustomText: '' }, ['closing-date'], {
                updateText: true,
                updateStyle: false,
              })
            }
            className="text-[11px] text-[#B7C2BC] hover:text-[#F4E6C4] underline cursor-pointer"
          >
            Voltar para a data automática
          </button>
        )}
      </div>

      {/* Posicionamento fino de cada parte do fecho */}
      <div className="rounded-xl border border-white/[0.09] bg-white/[0.02] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowClosingLayoutExtras((v) => !v)}
          className="w-full px-3 py-2.5 flex items-center justify-between text-xs font-medium text-[#D6C39A] hover:bg-white/[0.03] cursor-pointer"
        >
          <span>Posicionamento do fecho</span>
          <ChevronDown
            className={`w-4 h-4 transition-transform ${showClosingLayoutExtras ? 'rotate-180' : ''}`}
          />
        </button>
        {showClosingLayoutExtras && (
          <div className="px-3 pb-3 pt-2 space-y-2.5 border-t border-white/[0.07]">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
                <span>Distância acima do grito</span>
                <span className="font-mono text-[#E7C580]">{doc.closingTopGapPt} pt</span>
              </div>
              <input
                type="range"
                min={0}
                max={160}
                step={2}
                value={doc.closingTopGapPt}
                onChange={(e) =>
                  updateClosingFields(
                    { closingTopGapPt: Number(e.target.value) },
                    ['closing-motto'],
                    { updateText: false, updateStyle: true }
                  )
                }
                className="w-full accent-[#C9A660] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
                <span>Espaço abaixo do grito</span>
                <span className="font-mono text-[#E7C580]">{doc.mottoBottomGapPt} pt</span>
              </div>
              <input
                type="range"
                min={0}
                max={72}
                step={2}
                value={doc.mottoBottomGapPt}
                onChange={(e) =>
                  updateClosingFields(
                    { mottoBottomGapPt: Number(e.target.value) },
                    ['closing-motto'],
                    { updateText: false, updateStyle: true }
                  )
                }
                className="w-full accent-[#C9A660] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
                <span>Espaço abaixo da assinatura</span>
                <span className="font-mono text-[#E7C580]">{doc.signerBottomGapPt} pt</span>
              </div>
              <input
                type="range"
                min={0}
                max={96}
                step={2}
                value={doc.signerBottomGapPt}
                onChange={(e) =>
                  updateClosingFields(
                    { signerBottomGapPt: Number(e.target.value) },
                    ['closing-signer-role'],
                    { updateText: false, updateStyle: true }
                  )
                }
                className="w-full accent-[#C9A660] cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <label className="siscom-field-label">Alinhamento do grito</label>
              <AlignButtons
                value={doc.closingMottoAlign}
                onChange={(next) =>
                  updateClosingFields({ closingMottoAlign: next }, ['closing-motto'], {
                    updateText: false,
                    updateStyle: true,
                  })
                }
                ariaLabel="Alinhamento do grito"
              />
            </div>

            <div className="space-y-1">
              <label className="siscom-field-label">Alinhamento da assinatura</label>
              <AlignButtons
                value={doc.signerAlign}
                onChange={(next) =>
                  updateClosingFields(
                    { signerAlign: next },
                    ['closing-signer-name', 'closing-signer-role'],
                    { updateText: false, updateStyle: true }
                  )
                }
                ariaLabel="Alinhamento da assinatura"
              />
            </div>

            <div className="space-y-1">
              <label className="siscom-field-label">Alinhamento do rodapé</label>
              <AlignButtons
                value={doc.footerAlign}
                onChange={(next) =>
                  updateClosingFields(
                    { footerAlign: next },
                    ['closing-footer-1', 'closing-footer-2', 'closing-footer-3'],
                    { updateText: false, updateStyle: true }
                  )
                }
                ariaLabel="Alinhamento do rodapé"
              />
            </div>
          </div>
        )}
      </div>

      <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] cursor-pointer">
        <span className="text-xs font-medium text-[#E5ECE8]">Iniciar fecho na próxima folha</span>
        <input
          type="checkbox"
          checked={closingStartsOnNewSheet}
          onChange={(e) => handleToggleClosingSeparatePage(e.target.checked)}
          className="w-4 h-4 accent-[#3A7859] cursor-pointer"
        />
      </label>
    </div>
  );

  // ── SECTION 3: CORRETOR ORTOGRÁFICO E PONTUAÇÃO ─────────────────────────
  const renderCorretorSection = () => (
    <div className="space-y-3">
      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={handleRunDeepSpellcheck}
          disabled={reviewingSpellcheck}
          className="siscom-btn siscom-btn-primary w-full text-xs"
        >
          {reviewingSpellcheck ? (
            <SiscomSpinner className="w-3.5 h-3.5" />
          ) : (
            <SpellCheck2 className="w-4 h-4" />
          )}
          <span>{reviewingSpellcheck ? 'Revisando texto...' : 'Revisar ortografia e pontuação'}</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleApplyAllSpellIssues}
            disabled={allSpellIssues.length === 0}
            className="siscom-btn siscom-btn-gold text-xs px-2"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Corrigir tudo ({allSpellIssues.length})</span>
          </button>
          <button
            type="button"
            onClick={handleNormalizeAndReflow}
            className="siscom-btn siscom-btn-secondary text-xs px-2"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>Parágrafos</span>
          </button>
        </div>
      </div>

      {spellcheckMessage && (
        <div className="px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.1] text-xs text-[#D7E3DC]">
          {spellcheckMessage}
        </div>
      )}

      {allSpellIssues.length === 0 ? (
        <div className="px-3 py-5 rounded-xl bg-emerald-500/8 border border-emerald-400/20 text-center space-y-1.5">
          <Check className="w-5 h-5 text-emerald-300 mx-auto" />
          <p className="text-xs font-medium text-emerald-200">
            Nenhum erro detectado no momento.
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-0.5">
          {allSpellIssues.map((issue) => {
            const cat = CATEGORY_LABELS[issue.category];
            return (
              <div
                key={issue.id}
                className="p-2.5 rounded-xl siscom-liquid-subcard space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase tracking-wide ${cat.colorClass}`}
                  >
                    {cat.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleApplySpellIssue(issue)}
                    className="px-2.5 py-1 rounded-lg bg-[#2F6349] hover:bg-[#3A7859] text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>Corrigir</span>
                  </button>
                </div>

                <div className="text-xs leading-relaxed break-words">
                  <span className="line-through text-red-300/90 mr-1.5">{issue.original}</span>
                  <span className="text-[#8F9F96] mr-1.5">→</span>
                  <span className="font-semibold text-emerald-300">{issue.suggestion}</span>
                </div>

                <p className="text-[11px] text-[#9BA9A1] leading-snug">{issue.explanation}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );

  // ── RIGHT SIDEBAR: WORD FORMATTING & TYPOGRAPHY ─────────────────────────
  const renderWordToolsPanel = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-sm font-semibold text-[#F4E6C4]">Texto e Estilo</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('undo')}
            title="Desfazer"
            className="w-9 h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('redo')}
            title="Refazer"
            className="w-9 h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Fonte / Tamanho / Entrelinhas */}
      <div className="space-y-2.5">
        <div className="space-y-1">
          <label className="siscom-field-label">Fonte</label>
          <select
            value={doc.fontFamily}
            onChange={(e) => updateField('fontFamily', e.target.value)}
            className="siscom-select text-xs"
          >
            {FONT_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="siscom-field-label">Tamanho</label>
            <select
              value={doc.fontSizePt}
              onChange={(e) => updateField('fontSizePt', e.target.value)}
              className="siscom-select text-xs"
            >
              {SIZE_OPTIONS.map((sz) => (
                <option key={sz} value={sz}>
                  {sz}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="siscom-field-label">Entrelinhas</label>
              <span className="text-[11px] font-mono text-[#E7C580]">
                {Number(doc.lineHeight || 1.42).toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={1.0}
              max={2.2}
              step={0.05}
              value={Number(doc.lineHeight || 1.42)}
              onChange={(e) => updateField('lineHeight', Number(e.target.value).toFixed(2))}
              className="w-full mt-2 accent-[#C9A660] cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Parágrafo: Recuo, Distância & Quebra entre folhas */}
      <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2.5">
        <div className="text-xs font-semibold text-[#D6C39A]">Parágrafos e Quebra</div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
            <span>Recuo da 1ª linha</span>
            <span className="font-mono text-[#E7C580]">{doc.paragraphIndentCm.toFixed(2)} cm</span>
          </div>
          <input
            type="range"
            min={0}
            max={3.5}
            step={0.05}
            value={doc.paragraphIndentCm}
            onChange={(e) => updateField('paragraphIndentCm', Number(e.target.value))}
            className="w-full accent-[#C9A660] cursor-pointer"
          />
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
            <span>Distância entre parágrafos</span>
            <span className="font-mono text-[#E7C580]">{doc.paragraphSpacingPt} pt</span>
          </div>
          <input
            type="range"
            min={0}
            max={48}
            step={1}
            value={doc.paragraphSpacingPt}
            onChange={(e) => updateField('paragraphSpacingPt', Number(e.target.value))}
            className="w-full accent-[#C9A660] cursor-pointer"
          />
        </div>

        {/* Fine controls for the selected paragraph */}
        <div className="pt-1.5 border-t border-white/[0.07] space-y-1.5">
          <span className="block text-[10px] font-mono uppercase tracking-wider text-[#98A89F]">
            Parágrafo selecionado
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjustActiveParagraphSpacing('top', 4)}
              title="Aumentar distância acima deste parágrafo"
              className="h-8 px-2 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] text-[11px] text-[#E8EEEA] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowUpDown className="w-3 h-3 text-[#E7C580]" />
              <span>+ Acima</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjustActiveParagraphSpacing('top', -4)}
              title="Diminuir distância acima deste parágrafo"
              className="h-8 px-2 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] text-[11px] text-[#E8EEEA] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowUpDown className="w-3 h-3 text-[#98A89F]" />
              <span>- Acima</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjustActiveParagraphSpacing('bottom', 4)}
              title="Aumentar distância abaixo deste parágrafo"
              className="h-8 px-2 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] text-[11px] text-[#E8EEEA] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowUpDown className="w-3 h-3 text-[#E7C580]" />
              <span>+ Abaixo</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjustActiveParagraphSpacing('bottom', -4)}
              title="Diminuir distância abaixo deste parágrafo"
              className="h-8 px-2 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] text-[11px] text-[#E8EEEA] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <ArrowUpDown className="w-3 h-3 text-[#98A89F]" />
              <span>- Abaixo</span>
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjustActiveParagraphOffsetX(-3)}
              title="Mover esta linha ou parágrafo para a esquerda"
              className="h-8 px-1.5 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] text-[11px] text-[#E8EEEA] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <MoveHorizontal className="w-3 h-3 text-[#98A89F]" />
              <span>← Esq</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjustActiveParagraphOffsetX(0, true)}
              title="Zerar deslocamento lateral desta linha"
              className="h-8 px-1.5 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] text-[10px] text-[#C6D2CB] inline-flex items-center justify-center cursor-pointer"
            >
              Zerar X
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => adjustActiveParagraphOffsetX(3)}
              title="Mover esta linha ou parágrafo para a direita"
              className="h-8 px-1.5 rounded-lg border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] text-[11px] text-[#E8EEEA] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <span>Dir →</span>
              <MoveHorizontal className="w-3 h-3 text-[#E7C580]" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-1.5 pt-0.5">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSplitAtCursor(activePageIndex)}
              title="Corta no cursor (inclusive no meio do parágrafo) e joga o resto para a próxima folha"
              className="siscom-btn siscom-btn-gold !min-h-[34px] text-[11px] px-2.5 w-full"
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>Cortar no cursor p/ próx. folha</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={toggleActiveParagraphContinuation}
              title="Alterna o recuo da 1ª linha neste parágrafo (ideal para continuação de parágrafo cortado)"
              className="siscom-btn siscom-btn-secondary !min-h-[32px] text-[11px] px-2.5 w-full"
            >
              <IndentDecrease className="w-3.5 h-3.5" />
              <span>Alternar recuo (continuação)</span>
            </button>
          </div>
        </div>

        {/* Collapsible sheet margins */}
        <div className="pt-1.5 border-t border-white/[0.07]">
          <button
            type="button"
            onClick={() => setShowSheetMargins((v) => !v)}
            className="w-full py-1 flex items-center justify-between text-[11px] font-medium text-[#D6C39A] hover:text-[#F4E6C4] cursor-pointer"
          >
            <span>Posição do texto na folha</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showSheetMargins ? 'rotate-180' : ''}`}
            />
          </button>
          {showSheetMargins && (
            <div className="pt-2 space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
                  <span>Margem superior</span>
                  <span className="font-mono text-[#E7C580]">{doc.bodyPaddingTopMm} mm</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={45}
                  step={1}
                  value={doc.bodyPaddingTopMm}
                  onChange={(e) => updateField('bodyPaddingTopMm', Number(e.target.value))}
                  className="w-full accent-[#C9A660] cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
                  <span>Margem inferior</span>
                  <span className="font-mono text-[#E7C580]">{doc.bodyPaddingBottomMm} mm</span>
                </div>
                <input
                  type="range"
                  min={4}
                  max={45}
                  step={1}
                  value={doc.bodyPaddingBottomMm}
                  onChange={(e) => updateField('bodyPaddingBottomMm', Number(e.target.value))}
                  className="w-full accent-[#C9A660] cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
                  <span>Margens laterais</span>
                  <span className="font-mono text-[#E7C580]">{doc.bodyPaddingXmm} mm</span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={25}
                  step={0.5}
                  value={doc.bodyPaddingXmm}
                  onChange={(e) => updateField('bodyPaddingXmm', Number(e.target.value))}
                  className="w-full accent-[#C9A660] cursor-pointer"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
                  <span>Espaço após título</span>
                  <span className="font-mono text-[#E7C580]">{doc.headingBottomGapPt} pt</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={48}
                  step={1}
                  value={doc.headingBottomGapPt}
                  onChange={(e) => updateField('headingBottomGapPt', Number(e.target.value))}
                  className="w-full accent-[#C9A660] cursor-pointer"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Formatação inline */}
      <div className="space-y-2">
        <label className="siscom-field-label">Formatação</label>
        <div className="grid grid-cols-5 gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('bold')}
            title="Negrito"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('italic')}
            title="Itálico"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('underline')}
            title="Sublinhado"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <Underline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('strikeThrough')}
            title="Tachado"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <Strikethrough className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('removeFormat')}
            title="Limpar formatação"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <Eraser className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="h-9 px-2.5 rounded-xl border border-white/[0.12] bg-white/[0.04] flex items-center justify-between gap-2 text-xs text-[#DCE5DF] cursor-pointer">
            <span className="inline-flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" />
              <span>Cor</span>
            </span>
            <input
              type="color"
              value={textColor}
              onChange={(e) => {
                setTextColor(e.target.value);
                execFormat('foreColor', e.target.value);
              }}
              className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
            />
          </label>

          <label className="h-9 px-2.5 rounded-xl border border-white/[0.12] bg-white/[0.04] flex items-center justify-between gap-2 text-xs text-[#DCE5DF] cursor-pointer">
            <span className="inline-flex items-center gap-1.5">
              <Highlighter className="w-3.5 h-3.5" />
              <span>Realce</span>
            </span>
            <input
              type="color"
              value={highlightColor}
              onChange={(e) => {
                setHighlightColor(e.target.value);
                execFormat('hiliteColor', e.target.value);
              }}
              className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
            />
          </label>
        </div>
      </div>

      {/* Alinhamento e Listas */}
      <div className="space-y-2">
        <label className="siscom-field-label">Alinhamento e listas</label>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('justifyLeft')}
            title="Alinhar à esquerda"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('justifyCenter')}
            title="Centralizar"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('justifyRight')}
            title="Alinhar à direita"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <AlignRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('justifyFull')}
            title="Justificar"
            className="h-9 rounded-xl border border-[#C9A961]/40 bg-[#C9A961]/14 hover:bg-[#C9A961]/22 inline-flex items-center justify-center text-[#F4E6C4] cursor-pointer"
          >
            <AlignJustify className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('insertUnorderedList')}
            title="Lista com marcadores"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('insertOrderedList')}
            title="Lista numerada"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('outdent')}
            title="Diminuir recuo"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <IndentDecrease className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => execFormat('indent')}
            title="Aumentar recuo"
            className="h-9 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.12] inline-flex items-center justify-center text-[#E8EEEA] cursor-pointer"
          >
            <IndentIncrease className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Marca d'água */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
          <span>Intensidade da marca d&apos;água</span>
          <span className="font-mono text-[#E7C580]">
            {Math.round(doc.watermarkOpacity * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0.08}
          max={0.32}
          step={0.01}
          value={doc.watermarkOpacity}
          onChange={(e) => updateField('watermarkOpacity', Number(e.target.value))}
          className="w-full accent-[#C9A660] cursor-pointer"
        />
      </div>

      {/* Localizar e Zoom */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setShowFindReplace((v) => !v)}
          className={`siscom-btn text-xs px-2.5 ${
            showFindReplace ? 'siscom-btn-gold' : 'siscom-btn-secondary'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span>Localizar</span>
        </button>
        <select
          value={zoomPct}
          onChange={(e) => setZoomPct(Number(e.target.value))}
          aria-label="Zoom da folha"
          className="siscom-select text-xs"
        >
          {ZOOM_OPTIONS.map((z) => (
            <option key={z} value={z}>
              Zoom {z}%
            </option>
          ))}
        </select>
      </div>

      {showFindReplace && renderFindReplaceBox()}
    </div>
  );

  const renderFindReplaceBox = () => (
    <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-[#E7C580]">Localizar e substituir</span>
        <button
          type="button"
          onClick={() => setShowFindReplace(false)}
          className="text-[#98A89F] hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <input
        type="text"
        value={findQuery}
        onChange={(e) => setFindQuery(e.target.value)}
        placeholder="Localizar texto..."
        className="siscom-input text-xs"
      />
      <input
        type="text"
        value={replaceQuery}
        onChange={(e) => setReplaceQuery(e.target.value)}
        placeholder="Substituir por..."
        className="siscom-input text-xs"
      />
      <button
        type="button"
        onClick={handleReplaceAllInBody}
        disabled={!findQuery}
        className="siscom-btn siscom-btn-primary w-full text-xs"
      >
        Substituir tudo
      </button>
    </div>
  );

  // ── DESKTOP LEFT SIDEBAR ────────────────────────────────────────────────
  const desktopSidebar = (
    <div className="space-y-4">
      {/* Prominent File Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
          setDragOverUpload(true);
        }}
        onDragLeave={() => setDragOverUpload(false)}
        onDrop={handleDropUpload}
        onClick={() => !importingFile && fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !importingFile) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`w-full rounded-xl border px-3 py-3 flex flex-col items-center justify-center gap-1.5 text-center transition-all cursor-pointer select-none ${
          dragOverUpload
            ? 'border-[#E7C580] bg-[#C9A961]/20 shadow-[0_0_24px_-6px_rgba(201,169,97,0.45)]'
            : 'border-[#C9A961]/35 bg-[#C9A961]/[0.08] hover:bg-[#C9A961]/[0.14] hover:border-[#E7C580]/55'
        } ${importingFile ? 'opacity-80 pointer-events-none' : ''}`}
      >
        {importingFile ? (
          <SiscomSpinner className="w-5 h-5 text-[#E7C580]" />
        ) : (
          <Upload className="w-5 h-5 text-[#E7C580]" />
        )}
        <span className="text-xs font-semibold text-[#F4E6C4]">
          {importingFile ? 'Extraindo texto, nome e QM...' : 'Subir arquivo de texto'}
        </span>
        <span className="text-[11px] text-[#B7C2BC]">
          .txt · .docx · .doc · .odt · .rtf · .pdf
        </span>
      </div>

      {lastImportSummary && (
        <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-400/25 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-emerald-200 truncate">
              {lastImportSummary.fileName}
            </span>
            <button
              type="button"
              onClick={() => setLastImportSummary(null)}
              aria-label="Fechar resumo"
              className="text-emerald-200/70 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {lastImportSummary.honoreeLine && (
            <div className="text-[11px] text-[#E8F5EE] font-mono leading-snug">
              {lastImportSummary.honoreeLine}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
            {lastImportSummary.qm && (
              <span className="px-1.5 py-0.5 rounded bg-[#C9A961]/20 border border-[#C9A961]/35 text-[#F4E6C4] font-semibold">
                QM: {lastImportSummary.qm}
              </span>
            )}
            <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-[#C8D4CE]">
              {lastImportSummary.paragraphCount}{' '}
              {lastImportSummary.paragraphCount === 1 ? 'parágrafo' : 'parágrafos'}
            </span>
          </div>
        </div>
      )}

      <SiscomSegmentedTabs<LeftPanelTab>
        layoutId="referencia-left-tabs"
        size="sm"
        value={leftTab}
        onChange={setLeftTab}
        ariaLabel="Seções da Referência Elogiosa"
        options={[
          { value: 'fecho', label: 'Fecho' },
          { value: 'documento', label: 'Capa' },
          {
            value: 'corretor',
            label: allSpellIssues.length > 0 ? `Corretor (${allSpellIssues.length})` : 'Corretor',
          },
          { value: 'salvos', label: 'Salvos' },
        ]}
      />

      {leftTab === 'fecho' && renderFechoSection()}
      {leftTab === 'documento' && renderDocumentoSection()}
      {leftTab === 'corretor' && renderCorretorSection()}
      {leftTab === 'salvos' && (
        <ModuleArchivePanel<ReferenciaDocumentState>
          moduleKind="referencia"
          uid={userUid}
          itemLabelSingular="Referência"
          itemLabelPlural="Referências"
          activeDocId={activeArchiveMeta?.id || null}
          activeDocTitle={activeArchiveMeta?.title || null}
          activeDocFolderId={activeArchiveMeta?.folderId || ''}
          getSuggestedTitle={() => {
            const honoree = (docRef.current.honoreeName || '').trim();
            const rank = (docRef.current.honoreeRank || '').trim();
            const label = [rank, honoree].filter(Boolean).join(' ').trim();
            return label ? `Ref. Elogiosa — ${label}` : 'Referência Elogiosa';
          }}
          getSummary={() => {
            const count = docRef.current.pagesHtml.length;
            return `${count} ${count === 1 ? 'folha' : 'folhas'}`;
          }}
          getCurrentPayload={() => {
            const current = docRef.current;
            const livePages = current.pagesHtml.map((fallbackHtml, idx) => {
              const el = editorRefs.current[idx];
              return el ? sanitizeAlteracaoHtml(el.innerHTML) : fallbackHtml;
            });
            return JSON.parse(
              JSON.stringify({
                ...current,
                pagesHtml: livePages,
              })
            ) as ReferenciaDocumentState;
          }}
          onOpenDoc={(archived: ModuleArchiveDoc<ReferenciaDocumentState>) => {
            const defaults = createDefaultReferenciaState();
            const payload = archived.payload || ({} as Partial<ReferenciaDocumentState>);
            const merged: ReferenciaDocumentState = {
              ...defaults,
              ...payload,
              pagesHtml:
                Array.isArray(payload.pagesHtml) && payload.pagesHtml.length > 0
                  ? payload.pagesHtml.map((h) => sanitizeAlteracaoHtml(h))
                  : defaults.pagesHtml,
            };
            setDoc(merged);
            setActivePageIndex(0);
            setSyncVersion((v) => v + 1);
            setActiveArchiveMeta({
              id: archived.id,
              title: archived.title,
              folderId: archived.folderId,
            });
            setNotice(`Referência "${archived.title}" aberta para continuar editando.`);
          }}
          onActiveDocChange={setActiveArchiveMeta}
          onNotify={(msg) => setNotice(msg)}
        />
      )}

      {/* Export Bar */}
      <div className="pt-2 border-t border-white/[0.09] grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={handlePrint}
          className="siscom-btn siscom-btn-primary text-xs px-2.5"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Imprimir / PDF</span>
        </button>
        <button
          type="button"
          onClick={handleExportWord}
          disabled={exportingWord}
          className="siscom-btn siscom-btn-secondary text-xs px-2.5"
        >
          {exportingWord ? <SiscomSpinner className="w-3.5 h-3.5" /> : <FileDown className="w-3.5 h-3.5" />}
          <span>Word (.doc)</span>
        </button>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-xl bg-[#2F6349]/28 border border-[#8AC0A3]/35 text-xs text-[#E8F5EE] text-center">
          {notice}
        </div>
      )}
    </div>
  );

  // ── TABLET PORTRAIT BARS & DRAWER ───────────────────────────────────────
  const toggleDrawer = (kind: TabletDrawerKind) => {
    setTabletDrawer((prev) => (prev === kind ? null : kind));
  };

  const tabletTopBar = (
    <TabletRibbonRow>
      <TabletRibbonGroup>
        <TabletRibbonButton
          variant="gold"
          icon={importingFile ? <SiscomSpinner className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
          onClick={() => fileInputRef.current?.click()}
          disabled={importingFile}
        >
          {importingFile ? 'Extraindo...' : 'Subir arquivo'}
        </TabletRibbonButton>
        <TabletRibbonButton
          icon={<PenTool className="w-4 h-4" />}
          chevron
          open={tabletDrawer === 'fecho'}
          onClick={() => toggleDrawer('fecho')}
        >
          Final, Assinatura e Data
        </TabletRibbonButton>
        <TabletRibbonButton
          icon={<FileText className="w-4 h-4" />}
          chevron
          open={tabletDrawer === 'documento'}
          onClick={() => toggleDrawer('documento')}
        >
          Capa e Militar
        </TabletRibbonButton>
        <TabletRibbonButton
          icon={<SpellCheck2 className="w-4 h-4" />}
          variant={allSpellIssues.length > 0 ? 'gold' : 'default'}
          badge={allSpellIssues.length > 0 ? allSpellIssues.length : undefined}
          chevron
          open={tabletDrawer === 'corretor'}
          onClick={() => toggleDrawer('corretor')}
        >
          Corretor
        </TabletRibbonButton>
        <TabletRibbonButton
          icon={<FolderOpen className="w-4 h-4" />}
          chevron
          open={tabletDrawer === 'salvos'}
          onClick={() => toggleDrawer('salvos')}
        >
          Salvos
        </TabletRibbonButton>
      </TabletRibbonGroup>

      <TabletRibbonDivider />

      <TabletRibbonGroup>
        <TabletRibbonButton
          icon={<Wand2 className="w-4 h-4" />}
          onClick={handleNormalizeAndReflow}
        >
          Repaginar
        </TabletRibbonButton>
        <TabletRibbonButton
          variant="primary"
          icon={<Printer className="w-4 h-4" />}
          onClick={handlePrint}
        >
          PDF
        </TabletRibbonButton>
        <TabletRibbonButton
          icon={<FileDown className="w-4 h-4" />}
          onClick={handleExportWord}
          disabled={exportingWord}
        >
          Word
        </TabletRibbonButton>
      </TabletRibbonGroup>
    </TabletRibbonRow>
  );

  const tabletBottomBar = (
    <TabletRibbonRow>
      <TabletRibbonGroup>
        <TabletRibbonIconButton
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('undo')}
          aria-label="Desfazer"
        >
          <Undo2 className="w-4 h-4" />
        </TabletRibbonIconButton>
        <TabletRibbonIconButton
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('redo')}
          aria-label="Refazer"
        >
          <Redo2 className="w-4 h-4" />
        </TabletRibbonIconButton>
      </TabletRibbonGroup>

      <TabletRibbonDivider />

      <TabletRibbonGroup>
        <TabletRibbonIconButton
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('bold')}
          aria-label="Negrito"
        >
          <Bold className="w-4 h-4" />
        </TabletRibbonIconButton>
        <TabletRibbonIconButton
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('italic')}
          aria-label="Itálico"
        >
          <Italic className="w-4 h-4" />
        </TabletRibbonIconButton>
        <TabletRibbonIconButton
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('underline')}
          aria-label="Sublinhado"
        >
          <Underline className="w-4 h-4" />
        </TabletRibbonIconButton>
        <TabletRibbonIconButton
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => execFormat('justifyFull')}
          aria-label="Justificar"
        >
          <AlignJustify className="w-4 h-4" />
        </TabletRibbonIconButton>
      </TabletRibbonGroup>

      <TabletRibbonDivider />

      <TabletRibbonGroup>
        <TabletRibbonIconButton
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleSplitAtCursor(activePageIndex)}
          aria-label="Cortar no cursor para próxima folha"
          title="Cortar no cursor para próxima folha"
        >
          <Scissors className="w-4 h-4" />
        </TabletRibbonIconButton>
        <TabletRibbonButton
          icon={<Type className="w-4 h-4" />}
          chevron
          open={tabletDrawer === 'estilo'}
          onClick={() => toggleDrawer('estilo')}
        >
          Fonte e Parágrafo
        </TabletRibbonButton>
        <TabletRibbonButton
          icon={<Search className="w-4 h-4" />}
          open={tabletDrawer === 'localizar'}
          onClick={() => toggleDrawer('localizar')}
        >
          Localizar
        </TabletRibbonButton>
        <select
          value={zoomPct}
          onChange={(e) => setZoomPct(Number(e.target.value))}
          aria-label="Zoom"
          className="siscom-input !w-auto min-w-[96px]"
        >
          {ZOOM_OPTIONS.map((z) => (
            <option key={z} value={z}>
              {z}%
            </option>
          ))}
        </select>
      </TabletRibbonGroup>
    </TabletRibbonRow>
  );

  const activeTabletDrawer: TabletWorkspaceDrawer | null = useMemo(() => {
    if (!isTabletPortrait || !tabletDrawer) return null;
    if (tabletDrawer === 'fecho') {
      return {
        position: 'top',
        title: 'Final, Assinatura e Data',
        onClose: () => setTabletDrawer(null),
        content: renderFechoSection(),
      };
    }
    if (tabletDrawer === 'documento') {
      return {
        position: 'top',
        title: 'Capa e Folhas',
        onClose: () => setTabletDrawer(null),
        content: renderDocumentoSection(),
      };
    }
    if (tabletDrawer === 'corretor') {
      return {
        position: 'top',
        title: 'Corretor Ortográfico e Pontuação',
        onClose: () => setTabletDrawer(null),
        content: renderCorretorSection(),
      };
    }
    if (tabletDrawer === 'salvos') {
      return {
        position: 'top',
        title: 'Pastas e Referências Salvas',
        onClose: () => setTabletDrawer(null),
        content: (
          <ModuleArchivePanel<ReferenciaDocumentState>
            moduleKind="referencia"
            uid={userUid}
            itemLabelSingular="Referência"
            itemLabelPlural="Referências"
            activeDocId={activeArchiveMeta?.id || null}
            activeDocTitle={activeArchiveMeta?.title || null}
            activeDocFolderId={activeArchiveMeta?.folderId || ''}
            getSuggestedTitle={() => {
              const honoree = (docRef.current.honoreeName || '').trim();
              const rank = (docRef.current.honoreeRank || '').trim();
              const label = [rank, honoree].filter(Boolean).join(' ').trim();
              return label ? `Ref. Elogiosa — ${label}` : 'Referência Elogiosa';
            }}
            getSummary={() => {
              const count = docRef.current.pagesHtml.length;
              return `${count} ${count === 1 ? 'folha' : 'folhas'}`;
            }}
            getCurrentPayload={() => {
              const current = docRef.current;
              const livePages = current.pagesHtml.map((fallbackHtml, idx) => {
                const el = editorRefs.current[idx];
                return el ? sanitizeAlteracaoHtml(el.innerHTML) : fallbackHtml;
              });
              return JSON.parse(
                JSON.stringify({
                  ...current,
                  pagesHtml: livePages,
                })
              ) as ReferenciaDocumentState;
            }}
            onOpenDoc={(archived: ModuleArchiveDoc<ReferenciaDocumentState>) => {
              const defaults = createDefaultReferenciaState();
              const payload = archived.payload || ({} as Partial<ReferenciaDocumentState>);
              const merged: ReferenciaDocumentState = {
                ...defaults,
                ...payload,
                pagesHtml:
                  Array.isArray(payload.pagesHtml) && payload.pagesHtml.length > 0
                    ? payload.pagesHtml.map((h) => sanitizeAlteracaoHtml(h))
                    : defaults.pagesHtml,
              };
              setDoc(merged);
              setActivePageIndex(0);
              setSyncVersion((v) => v + 1);
              setActiveArchiveMeta({
                id: archived.id,
                title: archived.title,
                folderId: archived.folderId,
              });
              setNotice(`Referência "${archived.title}" aberta para continuar editando.`);
              setTabletDrawer(null);
            }}
            onActiveDocChange={setActiveArchiveMeta}
            onNotify={(msg) => setNotice(msg)}
          />
        ),
      };
    }
    if (tabletDrawer === 'estilo') {
      return {
        position: 'bottom',
        title: 'Texto, Parágrafo e Marca d’água',
        onClose: () => setTabletDrawer(null),
        content: renderWordToolsPanel(),
      };
    }
    return {
      position: 'bottom',
      title: 'Localizar e Substituir',
      onClose: () => setTabletDrawer(null),
      content: renderFindReplaceBox(),
    };
  }, [
    isTabletPortrait,
    tabletDrawer,
    doc,
    allSpellIssues,
    reviewingSpellcheck,
    spellcheckMessage,
    closingStartsOnNewSheet,
    showCoverExtras,
    showClosingLayoutExtras,
    showSheetMargins,
    findQuery,
    replaceQuery,
    textColor,
    highlightColor,
    zoomPct,
    importingFile,
    activeArchiveMeta,
    userUid,
  ]);

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.docx,.doc,.odt,.rtf,.pdf,.md,.html,.htm,text/plain,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        onChange={handleImportFile}
        className="hidden"
      />
      <WorkspaceSplitLayout
        sidebar={desktopSidebar}
        rightSidebar={renderWordToolsPanel()}
        tabletTopBar={tabletTopBar}
        tabletBottomBar={tabletBottomBar}
        tabletDrawer={activeTabletDrawer}
      >
        <ReferenciaCanvasArea
          doc={doc}
          syncVersion={syncVersion}
          zoomPct={zoomPct}
          activePageIndex={activePageIndex}
          onFocusPage={setActivePageIndex}
          onChangePageHtml={handleChangePageHtml}
          onLiveInput={scheduleLiveReflow}
          onCrossPageBackspace={handleCrossPageBackspace}
          onCrossPageDelete={handleCrossPageDelete}
          onNavigatePage={handleNavigatePage}
          onUpdateField={updateField}
          registerEditorRef={registerEditorRef}
          firstBodyInnerRef={firstBodyInnerRef}
          firstBodyHeaderRef={firstBodyHeaderRef}
          onSplitAtCursor={handleSplitAtCursor}
          onMergeWithPrevious={handleMergeWithPrevious}
          onRemovePage={handleRemovePage}
        />
      </WorkspaceSplitLayout>
      <FileDropOverlay
        visible={isDraggingFiles}
        title="Solte o arquivo da Referência Elogiosa"
        subtitle="Texto, nome do militar e QM serão extraídos automaticamente (.txt, .docx, .doc, .odt, .rtf, .pdf)"
      />
    </>
  );
}
