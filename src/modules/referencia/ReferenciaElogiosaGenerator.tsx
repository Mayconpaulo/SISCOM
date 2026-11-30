import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Calendar,
  Check,
  CheckCheck,
  ChevronDown,
  Eraser,
  FileDown,
  FilePlus2,
  FileText,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Palette,
  PenTool,
  Printer,
  Redo2,
  RotateCcw,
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
import { logActivity } from '../../core/audit/activityLogger';
import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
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
  ParsedReferenciaFileOutput,
  REFERENCIA_STORAGE_KEY,
  REGIMENTO_CREST_URL,
  ReferenciaDocumentState,
  ReferenciaSpellIssue,
  SHIELD_WATERMARK_URL,
  SpellcheckCategory,
  buildFormattedElogioHeading,
  buildFormattedHonoreeLine,
  createDefaultReferenciaState,
  escapeHtmlText,
  extractParagraphTextsFromHtml,
  extractRawTextFromAnyFile,
  formatReferenciaDateLine,
  getTodayIsoLocal,
  normalizeReferenciaPageHtml,
  paginateReferenciaHtmlInDom,
  parseReferenciaTextLocally,
  replaceTextInPageHtml,
  runLocalReferenciaSpellcheck,
} from './referenciaTypes';
import { exportReferenciaToWordDoc } from './referenciaExport';

type LeftPanelTab = 'documento' | 'fecho' | 'corretor';
type TabletDrawerKind = 'documento' | 'fecho' | 'corretor' | 'estilo' | 'localizar' | null;

const FONT_OPTIONS = [
  'Courier New',
  'Times New Roman',
  'Arial',
  'Calibri',
  'Georgia',
] as const;

const SIZE_OPTIONS = ['10pt', '11pt', '12pt', '13pt', '14pt', '16pt'] as const;
const LINE_HEIGHT_OPTIONS = ['1.15', '1.25', '1.35', '1.42', '1.5', '1.65'] as const;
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

function loadInitialReferenciaState(): ReferenciaDocumentState {
  const defaults = createDefaultReferenciaState();
  try {
    const raw = getSecureVaultItem(REFERENCIA_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<ReferenciaDocumentState>;
    const pages =
      Array.isArray(parsed.pagesHtml) && parsed.pagesHtml.length > 0
        ? parsed.pagesHtml.map((p) => sanitizeAlteracaoHtml(String(p || '<p><br></p>')))
        : defaults.pagesHtml;
    return {
      ...defaults,
      ...parsed,
      pagesHtml: pages,
      paragraphIndentCm:
        typeof parsed.paragraphIndentCm === 'number' && Number.isFinite(parsed.paragraphIndentCm)
          ? Math.max(0, Math.min(3, parsed.paragraphIndentCm))
          : defaults.paragraphIndentCm,
      paragraphSpacingPt:
        typeof parsed.paragraphSpacingPt === 'number' && Number.isFinite(parsed.paragraphSpacingPt)
          ? Math.max(0, Math.min(24, parsed.paragraphSpacingPt))
          : defaults.paragraphSpacingPt,
      watermarkOpacity:
        typeof parsed.watermarkOpacity === 'number' && Number.isFinite(parsed.watermarkOpacity)
          ? Math.max(0.05, Math.min(0.35, parsed.watermarkOpacity))
          : defaults.watermarkOpacity,
    };
  } catch {
    return defaults;
  }
}

interface EditableSheetBodyProps {
  pageIndex: number;
  html: string;
  syncVersion: number;
  fontFamily: string;
  fontSizePt: string;
  lineHeight: string;
  paragraphIndentCm: number;
  paragraphSpacingPt: number;
  onFocusPage: (index: number) => void;
  onChangeHtml: (index: number, nextHtml: string) => void;
  registerRef: (index: number, el: HTMLDivElement | null) => void;
}

const EditableSheetBody: React.FC<EditableSheetBodyProps> = ({
  pageIndex,
  html,
  syncVersion,
  fontFamily,
  fontSizePt,
  lineHeight,
  paragraphIndentCm,
  paragraphSpacingPt,
  onFocusPage,
  onChangeHtml,
  registerRef,
}) => {
  const divRef = useRef<HTMLDivElement | null>(null);
  const lastCommittedRef = useRef<string>('');

  const setMergedRef = useCallback(
    (node: HTMLDivElement | null) => {
      divRef.current = node;
      registerRef(pageIndex, node);
    },
    [pageIndex, registerRef]
  );

  useEffect(() => {
    const el = divRef.current;
    if (!el) return;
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      try {
        document.execCommand('defaultParagraphSeparator', false, 'p');
      } catch {
        // Ignore
      }
      // After Enter, convert any newly created bare <div> into <p> so indent & spacing apply immediately
      window.requestAnimationFrame(() => {
        const el = divRef.current;
        if (!el) return;
        let replacedDiv = false;
        const directDivs = Array.from(el.children).filter((c) => c.tagName === 'DIV');
        if (directDivs.length > 0) {
          const sel = window.getSelection();
          let caretInDiv: HTMLElement | null = null;
          for (const d of directDivs) {
            if (sel && sel.anchorNode && d.contains(sel.anchorNode)) {
              caretInDiv = d as HTMLElement;
            }
            const p = document.createElement('p');
            p.innerHTML = d.innerHTML || '<br>';
            d.replaceWith(p);
            if (caretInDiv === d) {
              caretInDiv = p;
            }
            replacedDiv = true;
          }
          if (replacedDiv && caretInDiv && sel) {
            const range = document.createRange();
            range.selectNodeContents(caretInDiv);
            range.collapse(true);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }
        emitHtml();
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
      onInput={emitHtml}
      onBlur={emitHtml}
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
      className="referencia-editor relative z-10 outline-none flex-1 min-h-[120px] break-words"
    />
  );
};

interface CanvasAreaProps {
  doc: ReferenciaDocumentState;
  syncVersion: number;
  zoomPct: number;
  activePageIndex: number;
  closingOnSeparatePage: boolean;
  onFocusPage: (index: number) => void;
  onChangePageHtml: (index: number, nextHtml: string) => void;
  registerEditorRef: (index: number, el: HTMLDivElement | null) => void;
  onRemovePage: (index: number) => void;
}

const ReferenciaCanvasArea: React.FC<CanvasAreaProps> = ({
  doc,
  syncVersion,
  zoomPct,
  activePageIndex,
  closingOnSeparatePage,
  onFocusPage,
  onChangePageHtml,
  registerEditorRef,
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

  const dateLine = useMemo(
    () => formatReferenciaDateLine(doc.dateCity, doc.dateIso, doc.dateMonthUppercase),
    [doc.dateCity, doc.dateIso, doc.dateMonthUppercase]
  );

  const safeFont = sanitizeCssFontFamily(doc.fontFamily, 'Courier New');
  const safeSize = sanitizeCssFontSizePt(doc.fontSizePt, '12pt');
  const safeLH = sanitizeCssLineHeight(doc.lineHeight, '1.42');

  const renderClosingBlock = () => (
    <div
      style={{
        fontFamily: `'${safeFont}', 'Courier New', monospace`,
        fontSize: safeSize,
        lineHeight: safeLH,
        color: '#000000',
      }}
      className="relative z-10 mt-6 pt-2 select-text"
    >
      {doc.closingMotto.trim() && (
        <p className="text-center font-bold mb-6" style={{ textIndent: 0 }}>
          {doc.closingMotto}
        </p>
      )}
      <p className="text-right mb-14" style={{ textIndent: 0 }}>
        {dateLine}
      </p>
      <div className="text-center mb-10">
        <p className="font-bold leading-snug" style={{ textIndent: 0 }}>
          {doc.signerName}
        </p>
        <p className="leading-snug" style={{ textIndent: 0 }}>
          {doc.signerRole}
        </p>
      </div>
      {(doc.footerLine1.trim() || doc.footerLine2.trim() || doc.footerLine3.trim()) && (
        <div
          className="text-center leading-snug pt-3"
          style={{ fontSize: '10.5pt', textIndent: 0 }}
        >
          {doc.footerLine1.trim() && <div className="font-bold">{doc.footerLine1}</div>}
          {doc.footerLine2.trim() && <div>{doc.footerLine2}</div>}
          {doc.footerLine3.trim() && <div className="italic">{doc.footerLine3}</div>}
        </div>
      )}
    </div>
  );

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
              <span>Folha {String(sheetNumber).padStart(2, '0')} · Capa</span>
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
                      <div className="font-bold" style={{ fontSize: '13.5pt', lineHeight: 1.3 }}>
                        {doc.coverOmTop}
                      </div>
                      <div
                        className="font-bold tracking-wide mt-2"
                        style={{ fontSize: '20pt', lineHeight: 1.2 }}
                      >
                        {doc.coverRegiment}
                      </div>
                    </div>

                    <img
                      src={SHIELD_WATERMARK_URL}
                      alt="Distintivo do 1º BI Mec (Es)"
                      className="w-[54mm] h-auto object-contain select-none"
                      draggable={false}
                    />

                    <div className="w-full">
                      <div
                        className="font-bold tracking-wide"
                        style={{ fontSize: '25pt', lineHeight: 1.2 }}
                      >
                        {doc.coverTitleLine1}
                      </div>
                      <div
                        className="font-bold tracking-wide"
                        style={{ fontSize: '25pt', lineHeight: 1.2 }}
                      >
                        {doc.coverTitleLine2}
                      </div>
                    </div>

                    <div className="w-full">
                      <div className="font-bold" style={{ fontSize: '15pt', lineHeight: 1.3 }}>
                        {doc.coverMottoLine1}
                      </div>
                      <div className="font-bold" style={{ fontSize: '15pt', lineHeight: 1.3 }}>
                        {doc.coverMottoLine2}
                      </div>
                    </div>

                    <img
                      src={REGIMENTO_CREST_URL}
                      alt="Brasão do Regimento Sampaio"
                      className="w-[62mm] h-auto object-contain select-none"
                      draggable={false}
                    />

                    <div
                      className="w-full font-bold uppercase tracking-wide"
                      style={{ fontSize: '13.5pt', lineHeight: 1.3 }}
                    >
                      {doc.honoreeName}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* BODY SHEETS */}
      {doc.pagesHtml.map((pageHtml, pageIdx) => {
        sheetNumber += 1;
        const isFirstBody = pageIdx === 0;
        const isLastBody = pageIdx === doc.pagesHtml.length - 1;
        const isActive = activePageIndex === pageIdx;
        return (
          <div key={`body-sheet-${pageIdx}`} className="print-page-item flex flex-col items-center">
            <div className="no-print w-full flex items-center justify-between mb-1.5 px-1 text-[11px] font-mono text-[#9BA9A1]">
              <span className={isActive ? 'text-[#E7C580]' : ''}>
                Folha {String(sheetNumber).padStart(2, '0')} · Texto
                {isActive ? ' (ativa)' : ''}
              </span>
              {doc.pagesHtml.length > 1 && (
                <button
                  type="button"
                  onClick={() => onRemovePage(pageIdx)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-red-300 hover:bg-red-500/15 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remover folha</span>
                </button>
              )}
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
                    className="relative w-full h-full flex flex-col overflow-hidden"
                    style={{
                      border: '1.25px solid #000000',
                      padding: '8mm 9.5mm 9mm 9.5mm',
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
                      <div className="relative z-10 shrink-0">
                        {doc.bodyHeaderTitle.trim() && (
                          <div className="text-center mb-5">
                            <span
                              className="font-bold underline decoration-black underline-offset-4 tracking-wide"
                              style={{
                                fontFamily: `'${safeFont}', 'Courier New', monospace`,
                                fontSize: '13.5pt',
                                color: '#000000',
                              }}
                            >
                              {doc.bodyHeaderTitle}
                            </span>
                          </div>
                        )}
                        {doc.elogioHeading.trim() && (
                          <div
                            className="font-bold mb-3.5 text-left"
                            style={{
                              fontFamily: `'${safeFont}', 'Courier New', monospace`,
                              fontSize: safeSize,
                              lineHeight: safeLH,
                              color: '#000000',
                            }}
                          >
                            {doc.elogioHeading}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Live Editable Body */}
                    <EditableSheetBody
                      pageIndex={pageIdx}
                      html={pageHtml}
                      syncVersion={syncVersion}
                      fontFamily={doc.fontFamily}
                      fontSizePt={doc.fontSizePt}
                      lineHeight={doc.lineHeight}
                      paragraphIndentCm={doc.paragraphIndentCm}
                      paragraphSpacingPt={doc.paragraphSpacingPt}
                      onFocusPage={onFocusPage}
                      onChangeHtml={onChangePageHtml}
                      registerRef={registerEditorRef}
                    />

                    {/* Closing block at bottom of last body page when not placed on separate sheet */}
                    {isLastBody && !closingOnSeparatePage && renderClosingBlock()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* DEDICATED CLOSING SHEET (optional when text fills the last body page) */}
      {closingOnSeparatePage && (() => {
        sheetNumber += 1;
        return (
          <div key="closing-sheet" className="print-page-item flex flex-col items-center">
            <div className="no-print w-full flex items-center justify-between mb-1.5 px-1 text-[11px] font-mono text-[#9BA9A1]">
              <span>Folha {String(sheetNumber).padStart(2, '0')} · Fecho e Assinatura</span>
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
                <div
                  className="w-full h-full flex flex-col"
                  style={{
                    border: '2.5px solid #000000',
                    padding: '2.5px',
                    boxSizing: 'border-box',
                  }}
                >
                  <div
                    className="relative w-full h-full flex flex-col justify-between overflow-hidden"
                    style={{
                      border: '1.25px solid #000000',
                      padding: '14mm 11mm 12mm 11mm',
                      boxSizing: 'border-box',
                    }}
                  >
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
                    <div className="relative z-10">{renderClosingBlock()}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export function ReferenciaElogiosaGenerator() {
  const isTabletPortrait = useTabletPortrait();
  const [doc, setDoc] = useState<ReferenciaDocumentState>(() => loadInitialReferenciaState());
  const [leftTab, setLeftTab] = useState<LeftPanelTab>('fecho');
  const [tabletDrawer, setTabletDrawer] = useState<TabletDrawerKind>(null);
  const [activePageIndex, setActivePageIndex] = useState<number>(0);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [closingOnSeparatePage, setClosingOnSeparatePage] = useState<boolean>(false);
  const [showCoverExtras, setShowCoverExtras] = useState<boolean>(false);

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

  const registerEditorRef = useCallback((index: number, el: HTMLDivElement | null) => {
    editorRefs.current[index] = el;
  }, []);

  const updateField = useCallback(
    <K extends keyof ReferenciaDocumentState>(key: K, value: ReferenciaDocumentState[K]) => {
      setDoc((prev) => ({ ...prev, [key]: value }));
    },
    []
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
      return { ...prev, pagesHtml: nextPages };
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
    }
  };

  // Normalize paragraphs & punctuation spacing across all pages
  const handleNormalizeAndReflow = () => {
    const normalizedPages = doc.pagesHtml.map((html) => normalizeReferenciaPageHtml(html, true));
    const repaginated = paginateReferenciaHtmlInDom(normalizedPages, {
      fontFamily: doc.fontFamily,
      fontSizePt: doc.fontSizePt,
      lineHeight: doc.lineHeight,
      paragraphIndentCm: doc.paragraphIndentCm,
      paragraphSpacingPt: doc.paragraphSpacingPt,
      hasBodyHeader: Boolean(doc.bodyHeaderTitle.trim()),
      hasElogioHeading: Boolean(doc.elogioHeading.trim()),
    });
    setDoc((prev) => ({
      ...prev,
      pagesHtml: repaginated,
    }));
    setSyncVersion((v) => v + 1);
    setNotice(
      `Parágrafos padronizados (${repaginated.length} ${repaginated.length === 1 ? 'folha' : 'folhas'}).`
    );
  };

  const handleAddPage = () => {
    setDoc((prev) => ({
      ...prev,
      pagesHtml: [...prev.pagesHtml, '<p><br></p>'],
    }));
    setActivePageIndex(doc.pagesHtml.length);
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
    const fresh = createDefaultReferenciaState();
    setDoc(fresh);
    setAiIssues([]);
    setSpellcheckMessage(null);
    setLastImportSummary(null);
    setClosingOnSeparatePage(false);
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

      const repaginated = paginateReferenciaHtmlInDom([normalizedHtml], {
        fontFamily: doc.fontFamily,
        fontSizePt: doc.fontSizePt,
        lineHeight: doc.lineHeight,
        paragraphIndentCm: doc.paragraphIndentCm,
        paragraphSpacingPt: doc.paragraphSpacingPt,
        hasBodyHeader: Boolean(doc.bodyHeaderTitle.trim()),
        hasElogioHeading: Boolean((formattedHeading || doc.elogioHeading).trim()),
      });

      setDoc((prev) => ({
        ...prev,
        honoreeRank: postoGrad || prev.honoreeRank,
        honoreeQm: qm || prev.honoreeQm,
        honoreeFullName: nomeCompleto || prev.honoreeFullName,
        honoreeName: formattedHonoree || prev.honoreeName,
        elogioHeading: formattedHeading || prev.elogioHeading,
        pagesHtml: repaginated,
        closingMotto: closingMotto || prev.closingMotto,
        signerName: signerName || prev.signerName,
        signerRole: signerRole || prev.signerRole,
        dateCity: dateCity || prev.dateCity,
        dateIso: /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? dateIso : prev.dateIso,
      }));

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
        return { ...prev, pagesHtml: nextPages };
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

      return {
        ...prev,
        elogioHeading: nextElogioHeading,
        closingMotto: nextClosingMotto,
        signerName: nextSignerName,
        signerRole: nextSignerRole,
        pagesHtml: nextPages,
      };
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
      await exportReferenciaToWordDoc(doc);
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

  const formattedDatePreview = useMemo(
    () => formatReferenciaDateLine(doc.dateCity, doc.dateIso, doc.dateMonthUppercase),
    [doc.dateCity, doc.dateIso, doc.dateMonthUppercase]
  );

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
      </div>

      <div className="space-y-1.5">
        <label className="siscom-field-label">Cabeçalho da folha</label>
        <input
          type="text"
          value={doc.bodyHeaderTitle}
          onChange={(e) => updateField('bodyHeaderTitle', e.target.value)}
          className="siscom-input text-xs"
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
            onChange={(e) => updateField('closingMotto', e.target.value)}
            placeholder="Leões de Guerra! Aço – SAMPAIO!"
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Rodapé — linha 1</label>
          <input
            type="text"
            value={doc.footerLine1}
            onChange={(e) => updateField('footerLine1', e.target.value)}
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Rodapé — linha 2</label>
          <input
            type="text"
            value={doc.footerLine2}
            onChange={(e) => updateField('footerLine2', e.target.value)}
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Rodapé — lema (linha 3)</label>
          <input
            type="text"
            value={doc.footerLine3}
            onChange={(e) => updateField('footerLine3', e.target.value)}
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
            onChange={(e) => updateField('signerName', e.target.value)}
            placeholder="Ex.: ALEX FERREIRA GOMES JÚNIOR – TC"
            className="siscom-input text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="siscom-field-label">Função de quem assina</label>
          <input
            type="text"
            value={doc.signerRole}
            onChange={(e) => updateField('signerRole', e.target.value)}
            placeholder="Ex.: Comandante do 1º BI Mec (Es)"
            className="siscom-input text-xs"
          />
        </div>
      </div>

      {/* 4. A DATA */}
      <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E7C580]">
            <Calendar className="w-3.5 h-3.5" />
            <span>A data</span>
          </div>
          <button
            type="button"
            onClick={() => updateField('dateIso', getTodayIsoLocal())}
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
            onChange={(e) => updateField('dateCity', e.target.value)}
            placeholder="Rio de Janeiro"
            className="siscom-input text-xs"
          />
        </div>

        <div className="space-y-1">
          <label className="siscom-field-label">Data do documento</label>
          <input
            type="date"
            value={doc.dateIso}
            onChange={(e) => updateField('dateIso', e.target.value)}
            className="siscom-input text-xs"
          />
        </div>

        <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
          <span className="text-xs text-[#C6D2CB]">Mês em MAIÚSCULAS</span>
          <input
            type="checkbox"
            checked={doc.dateMonthUppercase}
            onChange={(e) => updateField('dateMonthUppercase', e.target.checked)}
            className="w-4 h-4 accent-[#3A7859] cursor-pointer"
          />
        </label>

        <div className="px-2.5 py-2 rounded-lg bg-black/35 border border-white/[0.08] text-xs font-mono text-[#E7C580] text-right">
          {formattedDatePreview}
        </div>
      </div>

      <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-white/[0.03] border border-white/[0.09] cursor-pointer">
        <span className="text-xs font-medium text-[#E5ECE8]">Fecho em folha separada</span>
        <input
          type="checkbox"
          checked={closingOnSeparatePage}
          onChange={(e) => setClosingOnSeparatePage(e.target.checked)}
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
            <label className="siscom-field-label">Entrelinhas</label>
            <select
              value={doc.lineHeight}
              onChange={(e) => updateField('lineHeight', e.target.value)}
              className="siscom-select text-xs"
            >
              {LINE_HEIGHT_OPTIONS.map((lh) => (
                <option key={lh} value={lh}>
                  {lh}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Parágrafo: Recuo e Espaço */}
      <div className="p-3 rounded-xl siscom-liquid-subcard space-y-2.5">
        <div className="text-xs font-semibold text-[#D6C39A]">Parágrafo</div>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
            <span>Recuo da 1ª linha</span>
            <span className="font-mono text-[#E7C580]">{doc.paragraphIndentCm.toFixed(2)} cm</span>
          </div>
          <input
            type="range"
            min={0}
            max={2.5}
            step={0.25}
            value={doc.paragraphIndentCm}
            onChange={(e) => updateField('paragraphIndentCm', Number(e.target.value))}
            className="w-full accent-[#C9A660] cursor-pointer"
          />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-[#B7C2BC]">
            <span>Espaço entre parágrafos</span>
            <span className="font-mono text-[#E7C580]">{doc.paragraphSpacingPt} pt</span>
          </div>
          <input
            type="range"
            min={0}
            max={18}
            step={2}
            value={doc.paragraphSpacingPt}
            onChange={(e) => updateField('paragraphSpacingPt', Number(e.target.value))}
            className="w-full accent-[#C9A660] cursor-pointer"
          />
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
        ]}
      />

      {leftTab === 'fecho' && renderFechoSection()}
      {leftTab === 'documento' && renderDocumentoSection()}
      {leftTab === 'corretor' && renderCorretorSection()}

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
    closingOnSeparatePage,
    showCoverExtras,
    findQuery,
    replaceQuery,
    textColor,
    highlightColor,
    zoomPct,
    importingFile,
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
          closingOnSeparatePage={closingOnSeparatePage}
          onFocusPage={setActivePageIndex}
          onChangePageHtml={handleChangePageHtml}
          registerEditorRef={registerEditorRef}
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
