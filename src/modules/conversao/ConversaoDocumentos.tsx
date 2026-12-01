import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  AlertTriangle,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Bold,
  CheckCircle2,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileCheck2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileType,
  Highlighter,
  ImagePlus,
  Italic,
  Layers,
  List,
  ListOrdered,
  Move,
  Palette,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Strikethrough,
  Table2,
  Trash2,
  Type as TypeIcon,
  Underline,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { auth } from '../../core/auth/firebase';
import { logActivity } from '../../core/audit/activityLogger';
import {
  TabletWorkspaceDrawer,
  WorkspaceSplitLayout,
} from '../../shared/WorkspaceSplitLayout';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonRow,
} from '../../shared/TabletRibbonPrimitives';
import { SiscomAlert, SiscomSegmentedTabs, SiscomSpinner } from '../../shared/ui';
import {
  FileDropOverlay,
  extractDroppedFiles,
  isFileDragEvent,
  markDropEventHandled,
  useWindowFileDrop,
} from '../../shared/useWindowFileDrop';
import {
  ACCEPTED_UPLOAD_EXTENSIONS,
  ConvertedPage,
  FloatingElement,
  PAGE_SIZE_PRESETS,
  PageLayoutSettings,
  ParsedDocumentBundle,
  TARGET_FORMAT_CATALOG,
  TargetConvertFormat,
  createConversaoId,
  formatFileSizePt,
  getEffectivePageDimensionsMm,
  getEffectivePageDimensionsPx,
  mmToPx,
  pxToMm,
  suggestDefaultTargetFormat,
} from './conversaoTypes';
import { autoPaginatePages, parseUploadedDocument } from './conversaoParsers';
import { executeDocumentConversionExport } from './conversaoExporters';
import { sanitizeConverterHtml } from './conversaoSanitizer';

type SidebarTab = 'arquivo' | 'pagina' | 'elementos';

interface SelectedInlineImage {
  pageId: string;
  imgEl: HTMLImageElement;
  widthPct: number;
  align: 'left' | 'center' | 'right';
}

const FONT_FAMILIES = [
  'Arial',
  'Times New Roman',
  'Calibri',
  'Liberation Sans',
  'Liberation Serif',
  'Georgia',
  'Verdana',
  'Courier New',
];

const FONT_SIZES_PT = ['9pt', '10pt', '10.5pt', '11pt', '12pt', '13pt', '14pt', '16pt'];
const LINE_HEIGHTS = ['1.0', '1.15', '1.25', '1.35', '1.5', '1.75', '2.0'];

const TARGET_CATEGORIES: readonly ('Documentos' | 'Planilhas' | 'Imagens' | 'Texto & Web')[] = [
  'Documentos',
  'Planilhas',
  'Imagens',
  'Texto & Web',
];

// ── Cursor-safe Editable Page Content (syncs DOM -> state without caret jumps) ─

interface EditablePageContentProps {
  pageId: string;
  initialHtml: string;
  syncVersion: number;
  layout: PageLayoutSettings;
  onHtmlChange: (pageId: string, html: string) => void;
  onFocusPage: (pageId: string) => void;
  onSelectInlineImage: (pageId: string, imgEl: HTMLImageElement | null) => void;
  registerEditorNode: (pageId: string, node: HTMLDivElement | null) => void;
}

const EditablePageContent: React.FC<EditablePageContentProps> = React.memo(
  ({
    pageId,
    initialHtml,
    syncVersion,
    layout,
    onHtmlChange,
    onFocusPage,
    onSelectInlineImage,
    registerEditorNode,
  }) => {
    const divRef = useRef<HTMLDivElement | null>(null);
    const lastAppliedVersionRef = useRef<number>(-1);

    useEffect(() => {
      registerEditorNode(pageId, divRef.current);
      return () => registerEditorNode(pageId, null);
    }, [pageId, registerEditorNode]);

    useEffect(() => {
      const node = divRef.current;
      if (!node) return;
      if (lastAppliedVersionRef.current !== syncVersion) {
        node.innerHTML = sanitizeConverterHtml(initialHtml);
        lastAppliedVersionRef.current = syncVersion;
      }
    }, [initialHtml, syncVersion]);

    const emitChange = () => {
      const node = divRef.current;
      if (!node) return;
      onHtmlChange(pageId, node.innerHTML);
    };

    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      onFocusPage(pageId);
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'IMG') {
        onSelectInlineImage(pageId, target as HTMLImageElement);
      } else {
        onSelectInlineImage(pageId, null);
      }
    };

    const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
      const htmlData = e.clipboardData?.getData('text/html');
      if (htmlData) {
        e.preventDefault();
        const safe = sanitizeConverterHtml(htmlData);
        document.execCommand('insertHTML', false, safe);
        emitChange();
      }
    };

    return (
      <div
        ref={divRef}
        contentEditable
        suppressContentEditableWarning
        spellCheck
        onFocus={() => onFocusPage(pageId)}
        onClick={handleClick}
        onInput={emitChange}
        onBlur={emitChange}
        onPaste={handlePaste}
        className="conv-editor relative z-10 w-full min-h-[120px] outline-none text-[#111111]"
        style={{
          fontFamily: `${layout.defaultFontFamily}, Arial, sans-serif`,
          fontSize: layout.defaultFontSizePt,
          lineHeight: layout.defaultLineHeight,
        }}
      />
    );
  }
);

EditablePageContent.displayName = 'EditablePageContent';

// ── Interactive Draggable & Resizable Floating Layer ──────────────────────────

interface FloatingElementBoxProps {
  element: FloatingElement;
  selected: boolean;
  zoom: number;
  pageWidthPx: number;
  pageHeightPx: number;
  onSelect: () => void;
  onUpdate: (patch: Partial<FloatingElement>) => void;
  onDelete: () => void;
}

const FloatingElementBox: React.FC<FloatingElementBoxProps> = ({
  element,
  selected,
  zoom,
  pageWidthPx,
  pageHeightPx,
  onSelect,
  onUpdate,
  onDelete,
}) => {
  const dragStateRef = useRef<{
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se';
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    aspect: number;
  } | null>(null);

  const textDivRef = useRef<HTMLDivElement | null>(null);
  const textInitializedRef = useRef(false);

  useEffect(() => {
    if (element.kind !== 'textbox' || !textDivRef.current) return;
    if (!textInitializedRef.current) {
      textDivRef.current.innerHTML = sanitizeConverterHtml(
        element.textHtml || '<p>Clique para digitar...</p>'
      );
      textInitializedRef.current = true;
    }
  }, [element.kind, element.textHtml]);

  const startPointerInteraction = (
    e: React.PointerEvent,
    mode: 'move' | 'nw' | 'ne' | 'sw' | 'se'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    onSelect();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragStateRef.current = {
      mode,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: element.xPx,
      origY: element.yPx,
      origW: element.widthPx,
      origH: element.heightPx,
      aspect: element.widthPx / Math.max(1, element.heightPx),
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const st = dragStateRef.current;
    if (!st) return;
    const dx = (e.clientX - st.startClientX) / Math.max(0.25, zoom);
    const dy = (e.clientY - st.startClientY) / Math.max(0.25, zoom);

    if (st.mode === 'move') {
      const nextX = Math.max(-st.origW + 24, Math.min(pageWidthPx - 24, Math.round(st.origX + dx)));
      const nextY = Math.max(-st.origH + 24, Math.min(pageHeightPx - 24, Math.round(st.origY + dy)));
      onUpdate({ xPx: nextX, yPx: nextY });
      return;
    }

    const keepRatio = element.kind === 'image' && !e.shiftKey;
    let nextX = st.origX;
    let nextY = st.origY;
    let nextW = st.origW;
    let nextH = st.origH;

    if (st.mode === 'se') {
      nextW = Math.max(32, Math.round(st.origW + dx));
      nextH = keepRatio
        ? Math.max(24, Math.round(nextW / st.aspect))
        : Math.max(24, Math.round(st.origH + dy));
    } else if (st.mode === 'sw') {
      nextW = Math.max(32, Math.round(st.origW - dx));
      nextH = keepRatio
        ? Math.max(24, Math.round(nextW / st.aspect))
        : Math.max(24, Math.round(st.origH + dy));
      nextX = Math.round(st.origX + (st.origW - nextW));
    } else if (st.mode === 'ne') {
      nextW = Math.max(32, Math.round(st.origW + dx));
      nextH = keepRatio
        ? Math.max(24, Math.round(nextW / st.aspect))
        : Math.max(24, Math.round(st.origH - dy));
      nextY = Math.round(st.origY + (st.origH - nextH));
    } else if (st.mode === 'nw') {
      nextW = Math.max(32, Math.round(st.origW - dx));
      nextH = keepRatio
        ? Math.max(24, Math.round(nextW / st.aspect))
        : Math.max(24, Math.round(st.origH - dy));
      nextX = Math.round(st.origX + (st.origW - nextW));
      nextY = Math.round(st.origY + (st.origH - nextH));
    }

    onUpdate({ xPx: nextX, yPx: nextY, widthPx: nextW, heightPx: nextH });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: `${element.xPx}px`,
        top: `${element.yPx}px`,
        width: `${element.widthPx}px`,
        height: `${element.heightPx}px`,
        transform: element.rotationDeg ? `rotate(${element.rotationDeg}deg)` : undefined,
        opacity: element.opacity,
        zIndex: element.layer === 'behind' ? 4 : 25,
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      className="group select-none"
    >
      {element.kind === 'image' && element.src ? (
        <div
          onPointerDown={(e) => startPointerInteraction(e, 'move')}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="w-full h-full cursor-move"
        >
          <img
            src={element.src}
            alt={element.alt || 'Imagem'}
            draggable={false}
            style={{
              width: '100%',
              height: '100%',
              objectFit: element.objectFit || 'contain',
              borderRadius: `${element.borderRadiusPx || 0}px`,
              pointerEvents: 'none',
              display: 'block',
            }}
          />
        </div>
      ) : (
        <div
          style={{
            width: '100%',
            height: '100%',
            backgroundColor: element.bgColor || 'rgba(255,255,255,0.92)',
            border:
              element.borderColor && element.borderColor !== 'transparent'
                ? `1px solid ${element.borderColor}`
                : 'none',
            borderRadius: `${element.borderRadiusPx || 0}px`,
            padding: '6px 8px',
            boxSizing: 'border-box',
          }}
          className="relative overflow-hidden text-[#111111]"
        >
          {/* Top drag handle for textbox */}
          <div
            data-conv-exclude-export="true"
            onPointerDown={(e) => startPointerInteraction(e, 'move')}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            title="Arrastar caixa de texto"
            className={`no-print absolute top-0 left-0 right-0 h-4 bg-[#2F6349]/85 text-white text-[9px] font-medium flex items-center justify-center gap-1 cursor-move transition-opacity ${
              selected ? 'opacity-100' : 'opacity-0 group-hover:opacity-90'
            }`}
          >
            <Move className="w-2.5 h-2.5" />
            <span>Mover</span>
          </div>
          <div
            ref={textDivRef}
            contentEditable
            suppressContentEditableWarning
            onClick={(e) => {
              e.stopPropagation();
              onSelect();
            }}
            onInput={() => {
              if (textDivRef.current) {
                onUpdate({ textHtml: textDivRef.current.innerHTML });
              }
            }}
            className="w-full h-full outline-none text-[11pt] leading-snug select-text pt-1"
          />
        </div>
      )}

      {/* Selection Chrome & Corner Resize Handles (Excluded cleanly from PDF/PNG exports) */}
      <div
        data-conv-exclude-export="true"
        className={`no-print pointer-events-none absolute -inset-[2px] rounded-sm transition-colors ${
          selected
            ? 'border-2 border-[#C9A660] shadow-[0_0_0_2px_rgba(47,99,73,0.45)]'
            : 'border border-dashed border-transparent group-hover:border-[#2F6349]/65'
        }`}
      />

      {selected && (
        <>
          {(
            [
              { key: 'nw', pos: '-top-1.5 -left-1.5 cursor-nwse-resize' },
              { key: 'ne', pos: '-top-1.5 -right-1.5 cursor-nesw-resize' },
              { key: 'sw', pos: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
              { key: 'se', pos: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
            ] as const
          ).map((h) => (
            <button
              key={h.key}
              type="button"
              data-conv-exclude-export="true"
              aria-label={`Redimensionar ${h.key}`}
              onPointerDown={(e) => startPointerInteraction(e, h.key)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className={`no-print absolute ${h.pos} w-3.5 h-3.5 rounded-full bg-[#E5C17B] border-2 border-[#0B1410] shadow-md z-30`}
            />
          ))}

          <button
            type="button"
            data-conv-exclude-export="true"
            title="Remover elemento"
            aria-label="Remover elemento"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="no-print absolute -top-7 right-0 h-6 px-2 rounded-md bg-red-900/95 border border-red-400/50 text-[10px] font-medium text-red-100 inline-flex items-center gap-1 shadow-lg hover:bg-red-800 cursor-pointer z-30"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remover</span>
          </button>
        </>
      )}
    </div>
  );
};

// ── Main Module Component ─────────────────────────────────────────────────────

export const ConversaoDocumentos: React.FC = () => {
  const [bundle, setBundle] = useState<ParsedDocumentBundle | null>(null);
  const [originalLayout, setOriginalLayout] = useState<PageLayoutSettings | null>(null);
  const [layout, setLayout] = useState<PageLayoutSettings | null>(null);
  const [pages, setPages] = useState<ConvertedPage[]>([]);
  const [pageSyncVersions, setPageSyncVersions] = useState<Record<string, number>>({});
  const [activePageId, setActivePageId] = useState<string>('');
  const [selectedFloating, setSelectedFloating] = useState<{
    pageId: string;
    elementId: string;
  } | null>(null);
  const [selectedInlineImage, setSelectedInlineImage] = useState<SelectedInlineImage | null>(null);

  const [targetFormat, setTargetFormat] = useState<TargetConvertFormat>('pdf');
  const [outputBaseName, setOutputBaseName] = useState<string>('documento');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('arquivo');
  const [tabletDrawer, setTabletDrawer] = useState<SidebarTab | null>(null);
  const [zoom, setZoom] = useState<number>(0.88);

  const [isParsing, setIsParsing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const [isZoneHover, setIsZoneHover] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const insertImgInputRef = useRef<HTMLInputElement | null>(null);
  const pageSheetRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const pageEditorRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const registerSheetNode = useCallback((pageId: string, node: HTMLDivElement | null) => {
    if (node) {
      pageSheetRefs.current.set(pageId, node);
    } else {
      pageSheetRefs.current.delete(pageId);
    }
  }, []);

  const registerEditorNode = useCallback((pageId: string, node: HTMLDivElement | null) => {
    if (node) {
      pageEditorRefs.current.set(pageId, node);
    } else {
      pageEditorRefs.current.delete(pageId);
    }
  }, []);

  const handleLoadFile = useCallback(async (file: File) => {
    if (!file) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsParsing(true);
    setSelectedFloating(null);
    setSelectedInlineImage(null);
    try {
      const parsed = await parseUploadedDocument(file);
      setBundle(parsed);
      setOriginalLayout({ ...parsed.layout });
      setLayout({ ...parsed.layout });
      setPages(parsed.pages);
      const versions: Record<string, number> = {};
      for (const p of parsed.pages) {
        versions[p.id] = 1;
      }
      setPageSyncVersions(versions);
      setActivePageId(parsed.pages[0]?.id || '');
      setOutputBaseName(parsed.baseFileName);
      setTargetFormat(suggestDefaultTargetFormat(parsed.sourceFormat));
      setSidebarTab('arquivo');
      setNoticeMsg(
        `Leitura concluída: "${parsed.sourceFileName}" (${parsed.pages.length} página${
          parsed.pages.length === 1 ? '' : 's'
        }). Escolha o formato ou edite diretamente na folha.`
      );
      void logActivity(
        {
          module: 'conversao',
          action: 'upload_document',
          summary: `Carregou "${parsed.sourceFileName}" para conversão`,
          detail: `${parsed.report.detectedFormatLabel} · ${parsed.pages.length} pág.`,
        },
        { dedupeKey: `conv_upload_${parsed.sourceFileName}`, cooldownMs: 3000 }
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o arquivo enviado. Verifique se ele não está corrompido ou protegido por senha.'
      );
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }, []);

  const { isDraggingFiles } = useWindowFileDrop({
    enabled: !isParsing,
    priority: 25,
    onDropFiles: (files) => {
      if (files[0]) {
        void handleLoadFile(files[0]);
      }
    },
  });

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) || pages[0] || null,
    [pages, activePageId]
  );

  const selectedFloatingObj = useMemo(() => {
    if (!selectedFloating) return null;
    const p = pages.find((item) => item.id === selectedFloating.pageId);
    if (!p) return null;
    const el = p.floatingElements.find((f) => f.id === selectedFloating.elementId);
    if (!el) return null;
    return { page: p, element: el };
  }, [pages, selectedFloating]);

  const pageDimsPx = useMemo(
    () => (layout ? getEffectivePageDimensionsPx(layout) : { widthPx: 794, heightPx: 1123 }),
    [layout]
  );

  const pageDimsMm = useMemo(
    () => (layout ? getEffectivePageDimensionsMm(layout) : { widthMm: 210, heightMm: 297 }),
    [layout]
  );

  const selectedTargetMeta = useMemo(
    () => TARGET_FORMAT_CATALOG.find((t) => t.id === targetFormat) || TARGET_FORMAT_CATALOG[0],
    [targetFormat]
  );

  const handlePageHtmlChange = useCallback((pageId: string, html: string) => {
    setPages((prev) => prev.map((p) => (p.id === pageId ? { ...p, html } : p)));
  }, []);

  const forceReplacePageHtml = useCallback((pageId: string, newHtml: string) => {
    const clean = sanitizeConverterHtml(newHtml);
    setPages((prev) => prev.map((p) => (p.id === pageId ? { ...p, html: clean } : p)));
    setPageSyncVersions((prev) => ({ ...prev, [pageId]: (prev[pageId] || 1) + 1 }));
  }, []);

  const handleSelectInlineImage = useCallback(
    (pageId: string, imgEl: HTMLImageElement | null) => {
      // Remove visual outline from previously highlighted inline image
      if (selectedInlineImage?.imgEl && selectedInlineImage.imgEl !== imgEl) {
        selectedInlineImage.imgEl.style.outline = '';
        selectedInlineImage.imgEl.style.outlineOffset = '';
      }
      if (!imgEl) {
        setSelectedInlineImage(null);
        return;
      }
      setSelectedFloating(null);
      imgEl.style.outline = '2px solid #C9A660';
      imgEl.style.outlineOffset = '2px';

      const editorNode = pageEditorRefs.current.get(pageId);
      const containerW = editorNode?.clientWidth || 640;
      const rect = imgEl.getBoundingClientRect();
      const measuredW = rect.width / Math.max(0.25, zoom);
      const widthPct = Math.max(10, Math.min(100, Math.round((measuredW / containerW) * 100)));

      const ml = imgEl.style.marginLeft;
      const mr = imgEl.style.marginRight;
      const align: 'left' | 'center' | 'right' =
        ml === 'auto' && mr === 'auto'
          ? 'center'
          : ml === 'auto'
            ? 'right'
            : 'left';

      setSelectedInlineImage({ pageId, imgEl, widthPct, align });
    },
    [selectedInlineImage, zoom]
  );

  const clearInlineImageSelection = useCallback(() => {
    if (selectedInlineImage?.imgEl) {
      selectedInlineImage.imgEl.style.outline = '';
      selectedInlineImage.imgEl.style.outlineOffset = '';
    }
    setSelectedInlineImage(null);
  }, [selectedInlineImage]);

  const updateInlineImageStyle = (patch: { widthPct?: number; align?: 'left' | 'center' | 'right' }) => {
    if (!selectedInlineImage) return;
    const { pageId, imgEl } = selectedInlineImage;
    const nextWidthPct = patch.widthPct ?? selectedInlineImage.widthPct;
    const nextAlign = patch.align ?? selectedInlineImage.align;

    imgEl.style.width = `${nextWidthPct}%`;
    imgEl.style.height = 'auto';
    imgEl.style.maxWidth = '100%';
    imgEl.style.display = 'block';
    if (nextAlign === 'center') {
      imgEl.style.marginLeft = 'auto';
      imgEl.style.marginRight = 'auto';
    } else if (nextAlign === 'right') {
      imgEl.style.marginLeft = 'auto';
      imgEl.style.marginRight = '0';
    } else {
      imgEl.style.marginLeft = '0';
      imgEl.style.marginRight = 'auto';
    }

    const editorNode = pageEditorRefs.current.get(pageId);
    if (editorNode) {
      handlePageHtmlChange(pageId, editorNode.innerHTML);
    }
    setSelectedInlineImage({ pageId, imgEl, widthPct: nextWidthPct, align: nextAlign });
  };

  const liftInlineImageToFloating = () => {
    if (!selectedInlineImage) return;
    const { pageId, imgEl } = selectedInlineImage;
    const sheetNode = pageSheetRefs.current.get(pageId);
    const editorNode = pageEditorRefs.current.get(pageId);
    if (!sheetNode || !editorNode) return;

    const sheetRect = sheetNode.getBoundingClientRect();
    const imgRect = imgEl.getBoundingClientRect();
    const scale = Math.max(0.25, zoom);

    const xPx = Math.max(8, Math.round((imgRect.left - sheetRect.left) / scale));
    const yPx = Math.max(8, Math.round((imgRect.top - sheetRect.top) / scale));
    const widthPx = Math.max(48, Math.round(imgRect.width / scale));
    const heightPx = Math.max(36, Math.round(imgRect.height / scale));
    const src = imgEl.getAttribute('src') || '';
    const alt = imgEl.getAttribute('alt') || 'Imagem';

    imgEl.style.outline = '';
    imgEl.style.outlineOffset = '';
    imgEl.remove();
    const updatedHtml = editorNode.innerHTML;

    const newFloating: FloatingElement = {
      id: createConversaoId('img'),
      kind: 'image',
      xPx,
      yPx,
      widthPx,
      heightPx,
      rotationDeg: 0,
      opacity: 1,
      layer: 'front',
      src,
      alt,
      objectFit: 'contain',
      borderRadiusPx: 0,
    };

    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId
          ? {
              ...p,
              html: updatedHtml,
              floatingElements: [...p.floatingElements, newFloating],
            }
          : p
      )
    );
    setSelectedInlineImage(null);
    setSelectedFloating({ pageId, elementId: newFloating.id });
    setSidebarTab('elementos');
    setNoticeMsg(
      'Imagem convertida em camada livre! Arraste-a diretamente na folha ou use os cantos para redimensionar.'
    );
  };

  const removeSelectedInlineImage = () => {
    if (!selectedInlineImage) return;
    const { pageId, imgEl } = selectedInlineImage;
    const editorNode = pageEditorRefs.current.get(pageId);
    imgEl.remove();
    if (editorNode) {
      handlePageHtmlChange(pageId, editorNode.innerHTML);
    }
    setSelectedInlineImage(null);
  };

  // ── Formatting Ribbon Commands ──────────────────────────────────────────────

  const runExecCommand = (command: string, value?: string) => {
    if (activePageId) {
      const ed = pageEditorRefs.current.get(activePageId);
      if (ed && !ed.contains(document.activeElement)) {
        ed.focus();
      }
    }
    document.execCommand(command, false, value);
    if (activePageId) {
      const ed = pageEditorRefs.current.get(activePageId);
      if (ed) handlePageHtmlChange(activePageId, ed.innerHTML);
    }
  };

  const handleInsertTable = () => {
    const tableHtml =
      '<table style="width:100%;border-collapse:collapse;margin:6px 0;"><tbody>' +
      '<tr><th style="border:1px solid #333;padding:4px 6px;background-color:#f3f4f6;">Coluna 1</th><th style="border:1px solid #333;padding:4px 6px;background-color:#f3f4f6;">Coluna 2</th><th style="border:1px solid #333;padding:4px 6px;background-color:#f3f4f6;">Coluna 3</th></tr>' +
      '<tr><td style="border:1px solid #333;padding:4px 6px;">&nbsp;</td><td style="border:1px solid #333;padding:4px 6px;">&nbsp;</td><td style="border:1px solid #333;padding:4px 6px;">&nbsp;</td></tr>' +
      '<tr><td style="border:1px solid #333;padding:4px 6px;">&nbsp;</td><td style="border:1px solid #333;padding:4px 6px;">&nbsp;</td><td style="border:1px solid #333;padding:4px 6px;">&nbsp;</td></tr>' +
      '</tbody></table><p><br></p>';
    runExecCommand('insertHTML', tableHtml);
  };

  // ── Floating Element CRUD ───────────────────────────────────────────────────

  const updateFloatingElement = useCallback(
    (pageId: string, elementId: string, patch: Partial<FloatingElement>) => {
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId
            ? {
                ...p,
                floatingElements: p.floatingElements.map((el) =>
                  el.id === elementId ? { ...el, ...patch } : el
                ),
              }
            : p
        )
      );
    },
    []
  );

  const deleteFloatingElement = useCallback((pageId: string, elementId: string) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId
          ? {
              ...p,
              floatingElements: p.floatingElements.filter((el) => el.id !== elementId),
            }
          : p
      )
    );
    setSelectedFloating((prev) =>
      prev && prev.pageId === pageId && prev.elementId === elementId ? null : prev
    );
  }, []);

  const duplicateFloatingElement = (pageId: string, el: FloatingElement) => {
    const copy: FloatingElement = {
      ...el,
      id: createConversaoId(el.kind),
      xPx: Math.min(pageDimsPx.widthPx - 40, el.xPx + 22),
      yPx: Math.min(pageDimsPx.heightPx - 40, el.yPx + 22),
    };
    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId ? { ...p, floatingElements: [...p.floatingElements, copy] } : p
      )
    );
    setSelectedFloating({ pageId, elementId: copy.id });
  };

  const handleInsertFloatingImageFile = (file: File) => {
    if (!activePage) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Selecione um arquivo de imagem (PNG, JPG, WebP ou GIF).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const img = new Image();
      img.onload = () => {
        const maxW = Math.round(pageDimsPx.widthPx * 0.45);
        const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
        const widthPx = Math.min(maxW, Math.max(120, img.naturalWidth));
        const heightPx = Math.max(60, Math.round(widthPx * ratio));
        const newEl: FloatingElement = {
          id: createConversaoId('img'),
          kind: 'image',
          xPx: Math.round((pageDimsPx.widthPx - widthPx) / 2),
          yPx: 110,
          widthPx,
          heightPx,
          rotationDeg: 0,
          opacity: 1,
          layer: 'front',
          src: dataUrl,
          alt: file.name,
          objectFit: 'contain',
          borderRadiusPx: 0,
        };
        setPages((prev) =>
          prev.map((p) =>
            p.id === activePage.id
              ? { ...p, floatingElements: [...p.floatingElements, newEl] }
              : p
          )
        );
        setSelectedFloating({ pageId: activePage.id, elementId: newEl.id });
        setSidebarTab('elementos');
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleAddFloatingTextbox = () => {
    if (!activePage) return;
    const newEl: FloatingElement = {
      id: createConversaoId('txt'),
      kind: 'textbox',
      xPx: mmToPx(layout?.marginLeftMm || 20),
      yPx: 140,
      widthPx: 280,
      heightPx: 90,
      rotationDeg: 0,
      opacity: 1,
      layer: 'front',
      textHtml: '<p>Digite seu texto aqui...</p>',
      bgColor: 'rgba(255,255,255,0.92)',
      borderColor: '#94a3b8',
      borderRadiusPx: 4,
    };
    setPages((prev) =>
      prev.map((p) =>
        p.id === activePage.id
          ? { ...p, floatingElements: [...p.floatingElements, newEl] }
          : p
      )
    );
    setSelectedFloating({ pageId: activePage.id, elementId: newEl.id });
    setSidebarTab('elementos');
  };

  // ── Page Management ─────────────────────────────────────────────────────────

  const handleAddBlankPage = () => {
    const newPage: ConvertedPage = {
      id: createConversaoId('page'),
      pageNumber: pages.length + 1,
      html: '<p><br></p>',
      floatingElements: [],
    };
    setPages((prev) => [...prev, newPage]);
    setPageSyncVersions((prev) => ({ ...prev, [newPage.id]: 1 }));
    setActivePageId(newPage.id);
  };

  const handleDuplicatePage = (pageId: string) => {
    const idx = pages.findIndex((p) => p.id === pageId);
    if (idx < 0) return;
    const src = pages[idx];
    const cloned: ConvertedPage = {
      ...src,
      id: createConversaoId('page'),
      floatingElements: src.floatingElements.map((fl) => ({
        ...fl,
        id: createConversaoId(fl.kind),
      })),
    };
    const next = [...pages.slice(0, idx + 1), cloned, ...pages.slice(idx + 1)].map((p, i) => ({
      ...p,
      pageNumber: i + 1,
    }));
    setPages(next);
    setPageSyncVersions((prev) => ({ ...prev, [cloned.id]: 1 }));
    setActivePageId(cloned.id);
  };

  const handleMovePage = (pageId: string, dir: -1 | 1) => {
    const idx = pages.findIndex((p) => p.id === pageId);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= pages.length) return;
    const next = [...pages];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    setPages(next.map((p, i) => ({ ...p, pageNumber: i + 1 })));
  };

  const handleDeletePage = (pageId: string) => {
    if (pages.length <= 1) return;
    const next = pages
      .filter((p) => p.id !== pageId)
      .map((p, i) => ({ ...p, pageNumber: i + 1 }));
    setPages(next);
    if (activePageId === pageId) {
      setActivePageId(next[0]?.id || '');
    }
    if (selectedFloating?.pageId === pageId) {
      setSelectedFloating(null);
    }
  };

  const handleAutoRepaginate = () => {
    if (!layout || pages.length === 0) return;
    const flushed: ConvertedPage[] = pages.map((p) => {
      const ed = pageEditorRefs.current.get(p.id);
      return ed ? { ...p, html: sanitizeConverterHtml(ed.innerHTML) } : p;
    });
    const repaginated = autoPaginatePages(flushed, layout);
    setPages(repaginated);
    setPageSyncVersions((prev) => {
      const next = { ...prev };
      for (const p of repaginated) {
        next[p.id] = (next[p.id] || 1) + 1;
      }
      return next;
    });
    setActivePageId(repaginated[0]?.id || '');
    setNoticeMsg(
      `Documento repaginado automaticamente (${repaginated.length} página${
        repaginated.length === 1 ? '' : 's'
      }).`
    );
  };

  // ── AI / OCR Reconstruction for Scanned PDFs & Photos ───────────────────────

  const handleReconstructActivePageWithAi = async () => {
    if (!activePage || !bundle) return;
    let sourceDataUrl = activePage.backgroundImageUrl;
    if (!sourceDataUrl) {
      const firstImg = activePage.floatingElements.find((f) => f.kind === 'image' && f.src);
      sourceDataUrl = firstImg?.src;
    }
    if (!sourceDataUrl) {
      setErrorMsg('Esta página não possui imagem de origem para OCR por IA.');
      return;
    }

    const match = sourceDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
    if (!match) {
      setErrorMsg('Formato de imagem incompatível com o leitor inteligente.');
      return;
    }

    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const dataBase64 = match[2];

    setIsOcrRunning(true);
    setErrorMsg(null);
    setNoticeMsg(null);

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        throw new Error('Sessão expirada. Faça login novamente.');
      }

      const rawTextHint = pageEditorRefs.current.get(activePage.id)?.innerText || '';
      const res = await fetch('/api/conversao/reconstruct-page', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fileName: bundle.sourceFileName,
          pageNumber: activePage.pageNumber,
          mimeType,
          dataBase64,
          rawTextHint: rawTextHint.slice(0, 12000),
        }),
      });

      const data = (await res.json()) as { html?: string; notes?: string[]; error?: string };
      if (!res.ok || !data.html) {
        throw new Error(data.error || 'Não foi possível reconstruir a página com IA.');
      }

      forceReplacePageHtml(activePage.id, data.html);
      setPages((prev) =>
        prev.map((p) =>
          p.id === activePage.id
            ? {
                ...p,
                showBackground: false,
                floatingElements: p.floatingElements.filter(
                  (fl) => !(fl.kind === 'image' && fl.src === sourceDataUrl)
                ),
              }
            : p
        )
      );
      const extraNote = data.notes && data.notes.length > 0 ? ` (${data.notes[0]})` : '';
      setNoticeMsg(
        `Página ${activePage.pageNumber} reconstruída em texto 100% editável!${extraNote}`
      );
      void logActivity({
        module: 'conversao',
        action: 'ocr_reconstruct',
        summary: `Extraiu texto editável (OCR/IA) da pág. ${activePage.pageNumber}`,
        detail: bundle.sourceFileName,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao executar a leitura inteligente da página.'
      );
    } finally {
      setIsOcrRunning(false);
    }
  };

  // ── Export Handler (Flushes Live DOM Before Converting) ─────────────────────

  const handleConvertAndDownload = async () => {
    if (!layout || pages.length === 0) return;
    setErrorMsg(null);
    setNoticeMsg(null);
    clearInlineImageSelection();
    setSelectedFloating(null);

    // Flush latest contentEditable DOM HTML into an up-to-date snapshot
    const syncedPages: ConvertedPage[] = pages.map((p) => {
      const ed = pageEditorRefs.current.get(p.id);
      return ed ? { ...p, html: sanitizeConverterHtml(ed.innerHTML) } : p;
    });
    setPages(syncedPages);

    const orderedNodes = syncedPages
      .map((p) => pageSheetRefs.current.get(p.id))
      .filter((n): n is HTMLDivElement => Boolean(n));

    setIsExporting(true);
    try {
      // Wait a micro-frame so selection outlines finish clearing from the DOM
      await new Promise((r) => window.requestAnimationFrame(() => r(undefined)));
      await executeDocumentConversionExport({
        targetFormat,
        pages: syncedPages,
        pageNodes: orderedNodes,
        layout,
        baseFileName: outputBaseName || bundle?.baseFileName || 'documento',
      });
      setNoticeMsg(
        `Conversão concluída! Arquivo baixado em ${selectedTargetMeta.shortLabel} (${selectedTargetMeta.label}).`
      );
      void logActivity({
        module: 'conversao',
        action: 'convert_document',
        summary: `Converteu "${bundle?.sourceFileName || outputBaseName}" para ${selectedTargetMeta.shortLabel}`,
        detail: `${syncedPages.length} pág. · destino: .${selectedTargetMeta.ext}`,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao gerar o arquivo convertido. Tente novamente.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  // ── Reset / Upload Another ──────────────────────────────────────────────────

  const handleResetDocument = () => {
    clearInlineImageSelection();
    setSelectedFloating(null);
    setBundle(null);
    setLayout(null);
    setOriginalLayout(null);
    setPages([]);
    setActivePageId('');
    setNoticeMsg(null);
    setErrorMsg(null);
  };

  // ── Upload Landing Screen (when no document loaded yet) ─────────────────────

  if (!bundle || !layout) {
    return (
      <div className="flex-1 w-full flex flex-col items-center justify-center px-4 py-8 sm:py-12">
        <FileDropOverlay
          visible={isDraggingFiles}
          title="Solte qualquer documento aqui"
          subtitle="LibreOffice, Word, PDF, Excel, PowerPoint, imagens ou texto"
        />
        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_UPLOAD_EXTENSIONS}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleLoadFile(f);
          }}
          className="hidden"
        />

        <div className="w-full max-w-2xl space-y-5">
          <div className="text-center space-y-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4E6C4] tracking-tight">
              Conversão de Documentos
            </h1>
            <p className="text-sm text-[#A5B4AC] max-w-xl mx-auto leading-relaxed">
              Envie qualquer arquivo, confira a leitura fiel à página original, edite textos e
              posições de imagens se precisar e baixe no formato desejado.
            </p>
          </div>

          <AnimatePresence>
            {errorMsg && (
              <SiscomAlert tone="error" onDismiss={() => setErrorMsg(null)}>
                {errorMsg}
              </SiscomAlert>
            )}
          </AnimatePresence>

          <div
            role="button"
            tabIndex={0}
            onClick={() => !isParsing && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isParsing) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              if (!isFileDragEvent(e)) return;
              e.preventDefault();
              e.stopPropagation();
              setIsZoneHover(true);
            }}
            onDragLeave={() => setIsZoneHover(false)}
            onDrop={(e) => {
              if (!isFileDragEvent(e)) return;
              e.preventDefault();
              e.stopPropagation();
              markDropEventHandled(e.nativeEvent);
              setIsZoneHover(false);
              const files = extractDroppedFiles(e.dataTransfer);
              if (files[0]) void handleLoadFile(files[0]);
            }}
            className={`metal-surface rounded-2xl p-8 sm:p-12 border-2 border-dashed transition-all cursor-pointer flex flex-col items-center justify-center text-center gap-4 ${
              isZoneHover
                ? 'border-[#E5C17B] bg-[#16271E]/80 scale-[1.01]'
                : 'border-[#C9A961]/35 hover:border-[#E5C17B]/70'
            }`}
          >
            <div className="w-16 h-16 rounded-2xl siscom-icon-vessel flex items-center justify-center text-[#E5C17B]">
              {isParsing ? (
                <SiscomSpinner className="w-8 h-8" tone="gold" />
              ) : (
                <Upload className="w-8 h-8" />
              )}
            </div>

            {isParsing ? (
              <div className="space-y-1.5">
                <p className="font-display text-base sm:text-lg font-semibold text-[#F4E6C4]">
                  Lendo o documento e preservando o layout...
                </p>
                <p className="text-xs text-[#98A89F]">
                  Extraindo margens, parágrafos, tabelas e imagens originais
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <p className="font-display text-base sm:text-lg font-semibold text-[#F4E6C4]">
                    Arraste o arquivo para cá ou clique para escolher
                  </p>
                  <p className="text-xs text-[#98A89F]">
                    Suporte nativo sem desconfigurar: LibreOffice, Word, PDF, Planilhas e Imagens
                  </p>
                </div>

                <span className="siscom-btn siscom-btn-gold text-xs px-5 mt-1">
                  <Upload className="w-4 h-4" />
                  <span>Selecionar Arquivo</span>
                </span>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            {[
              {
                icon: <FileText className="w-4 h-4 text-[#E5C17B]" />,
                title: 'LibreOffice & Word',
                exts: 'ODT · DOCX · DOC · RTF',
              },
              {
                icon: <FileCheck2 className="w-4 h-4 text-[#83B499]" />,
                title: 'PDF & Slides',
                exts: 'PDF · PPTX · ODP',
              },
              {
                icon: <FileSpreadsheet className="w-4 h-4 text-[#83B499]" />,
                title: 'Planilhas',
                exts: 'XLSX · ODS · CSV',
              },
              {
                icon: <FileImage className="w-4 h-4 text-[#E5C17B]" />,
                title: 'Imagens & Texto',
                exts: 'PNG · JPG · WEBP · HTML · TXT',
              },
            ].map((item) => (
              <div
                key={item.title}
                className="siscom-liquid-subcard rounded-xl px-3 py-3 flex flex-col items-center gap-1"
              >
                {item.icon}
                <span className="text-xs font-semibold text-[#E4EAE6]">{item.title}</span>
                <span className="text-[10px] font-mono text-[#8A9A91]">{item.exts}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Sidebar Tab Panels ──────────────────────────────────────────────────────

  const arquivoTabContent = (
    <div className="space-y-4">
      {/* 1. Read Diagnostic Report */}
      <div
        className={`rounded-xl p-3.5 border space-y-2.5 ${
          bundle.report.status === 'success'
            ? 'bg-emerald-950/35 border-emerald-500/30'
            : 'bg-amber-950/35 border-amber-500/35'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {bundle.report.status === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#F4E6C4]">
              {bundle.report.status === 'success'
                ? 'Leitura concluída com sucesso'
                : 'Leitura concluída com observações'}
            </p>
            <p className="text-[11px] text-[#C6D4CC] truncate mt-0.5" title={bundle.sourceFileName}>
              {bundle.sourceFileName}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1 border-t border-white/10">
          <div className="text-[#98A89F]">
            Origem: <span className="text-[#E4EAE6] font-medium">{bundle.report.detectedFormatLabel}</span>
          </div>
          <div className="text-[#98A89F]">
            Tamanho: <span className="text-[#E4EAE6] font-mono">{formatFileSizePt(bundle.report.fileSizeBytes)}</span>
          </div>
          <div className="text-[#98A89F]">
            Páginas: <span className="text-[#E4EAE6] font-mono">{pages.length}</span>
          </div>
          <div className="text-[#98A89F]">
            Palavras: <span className="text-[#E4EAE6] font-mono">{bundle.report.wordCount}</span>
          </div>
          <div className="text-[#98A89F]">
            Tabelas: <span className="text-[#E4EAE6] font-mono">{bundle.report.tableCount}</span>
          </div>
          <div className="text-[#98A89F]">
            Imagens: <span className="text-[#E4EAE6] font-mono">{bundle.report.imageCount}</span>
          </div>
        </div>

        <p className="text-[11px] text-[#9EB0A6] leading-snug">
          {bundle.report.detectedLayoutSummary}
        </p>

        {bundle.report.notes.length > 0 && (
          <ul className="space-y-1 text-[11px] text-[#C6D4CC] list-disc pl-4">
            {bundle.report.notes.map((n, idx) => (
              <li key={idx} className="leading-snug">
                {n}
              </li>
            ))}
          </ul>
        )}

        {(bundle.report.needsOcrRecommended || Boolean(activePage?.backgroundImageUrl)) && (
          <button
            type="button"
            disabled={isOcrRunning}
            onClick={() => void handleReconstructActivePageWithAi()}
            className="w-full siscom-btn siscom-btn-gold !min-h-[38px] text-xs mt-1"
          >
            {isOcrRunning ? (
              <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>
              {isOcrRunning
                ? 'Reconstruindo página...'
                : `Extrair texto editável da Pág. ${activePage?.pageNumber ?? 1} (OCR)`}
            </span>
          </button>
        )}
      </div>

      {/* 2. Target Format Picker */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="siscom-field-label !text-[11px] uppercase tracking-wider">
            Converter para
          </span>
          <span className="text-[11px] font-mono text-[#E5C17B]">
            .{selectedTargetMeta.ext.toUpperCase()}
          </span>
        </div>

        <div className="space-y-2.5">
          {TARGET_CATEGORIES.map((category) => {
            const opts = TARGET_FORMAT_CATALOG.filter((o) => o.category === category);
            return (
              <div key={category} className="space-y-1.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#8A9A91]">
                  {category}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {opts.map((opt) => {
                    const active = opt.id === targetFormat;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setTargetFormat(opt.id)}
                        className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                          active
                            ? 'bg-[#2F6349]/85 border-[#E5C17B]/70 text-[#F4E6C4] shadow-md'
                            : 'bg-white/[0.03] border-white/[0.09] text-[#C6D4CC] hover:border-white/25 hover:bg-white/[0.07]'
                        }`}
                      >
                        .{opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-[#98A89F] leading-snug bg-white/[0.03] rounded-lg px-2.5 py-2 border border-white/[0.07]">
          <strong className="text-[#E5C17B]">{selectedTargetMeta.label}:</strong>{' '}
          {selectedTargetMeta.description}
        </p>
      </div>

      {/* 3. Output Name & Action Buttons */}
      <div className="space-y-2.5 pt-2 border-t border-white/10">
        <div className="space-y-1">
          <label htmlFor="conv-output-name" className="siscom-field-label !text-[11px]">
            Nome do arquivo convertido
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="conv-output-name"
              type="text"
              value={outputBaseName}
              onChange={(e) => setOutputBaseName(e.target.value)}
              className="siscom-input !min-h-[38px] text-xs"
            />
            <span className="text-xs font-mono text-[#E5C17B] shrink-0">
              .{selectedTargetMeta.ext}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={isExporting}
          onClick={() => void handleConvertAndDownload()}
          className="w-full siscom-btn siscom-btn-primary text-xs font-semibold"
        >
          {isExporting ? (
            <SiscomSpinner className="w-4 h-4" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>
            {isExporting
              ? 'Convertendo documento...'
              : `Converter e Baixar (.${selectedTargetMeta.shortLabel})`}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              clearInlineImageSelection();
              setSelectedFloating(null);
              window.setTimeout(() => window.print(), 60);
            }}
            className="siscom-btn siscom-btn-secondary !min-h-[38px] text-xs"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            onClick={handleResetDocument}
            className="siscom-btn siscom-btn-secondary !min-h-[38px] text-xs"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Outro arquivo</span>
          </button>
        </div>
      </div>
    </div>
  );

  const paginaTabContent = (
    <div className="space-y-4">
      {/* Page Size & Orientation */}
      <div className="space-y-2.5">
        <span className="siscom-field-label !text-[11px] uppercase tracking-wider">
          Folha e Orientação
        </span>

        <div className="grid grid-cols-2 gap-1.5">
          {PAGE_SIZE_PRESETS.map((preset) => {
            const isMatch =
              Math.round(Math.min(layout.widthMm, layout.heightMm)) === preset.widthMm &&
              Math.round(Math.max(layout.widthMm, layout.heightMm)) === preset.heightMm;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  setLayout((prev) =>
                    prev ? { ...prev, widthMm: preset.widthMm, heightMm: preset.heightMm } : prev
                  )
                }
                className={`min-h-[34px] px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  isMatch
                    ? 'bg-[#2F6349]/75 border-[#E5C17B]/65 text-[#F4E6C4]'
                    : 'bg-white/[0.03] border-white/[0.09] text-[#C6D4CC] hover:bg-white/[0.07]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { val: 'portrait', label: 'Retrato (Vertical)' },
              { val: 'landscape', label: 'Paisagem (Deitado)' },
            ] as const
          ).map((o) => (
            <button
              key={o.val}
              type="button"
              onClick={() =>
                setLayout((prev) => (prev ? { ...prev, orientation: o.val } : prev))
              }
              className={`min-h-[36px] px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                layout.orientation === o.val
                  ? 'bg-[#C9A660]/20 border-[#E5C17B]/65 text-[#F4E6C4]'
                  : 'bg-white/[0.03] border-white/[0.09] text-[#C6D4CC] hover:bg-white/[0.07]'
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>

      {/* Margins in mm */}
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="siscom-field-label !text-[11px] uppercase tracking-wider">
            Margens (mm)
          </span>
          {originalLayout && (
            <button
              type="button"
              onClick={() => setLayout({ ...originalLayout })}
              className="text-[10px] text-[#E5C17B] hover:underline cursor-pointer"
            >
              Restaurar originais
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { key: 'marginTopMm', label: 'Superior' },
              { key: 'marginBottomMm', label: 'Inferior' },
              { key: 'marginLeftMm', label: 'Esquerda' },
              { key: 'marginRightMm', label: 'Direita' },
            ] as const
          ).map((m) => (
            <div key={m.key} className="space-y-1">
              <label className="text-[10px] text-[#98A89F]">{m.label} (mm)</label>
              <input
                type="number"
                min={0}
                max={70}
                step={1}
                value={layout[m.key]}
                onChange={(e) => {
                  const v = Math.max(0, Math.min(70, Number(e.target.value) || 0));
                  setLayout((prev) => (prev ? { ...prev, [m.key]: v } : prev));
                }}
                className="siscom-input !min-h-[34px] text-xs font-mono"
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: 'Estreita 10', v: 10 },
            { label: 'Normal 20', v: 20 },
            { label: 'Larga 25', v: 25 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() =>
                setLayout((prev) =>
                  prev
                    ? {
                        ...prev,
                        marginTopMm: preset.v,
                        marginRightMm: preset.v,
                        marginBottomMm: preset.v,
                        marginLeftMm: preset.v,
                      }
                    : prev
                )
              }
              className="min-h-[30px] rounded-md bg-white/[0.04] border border-white/[0.09] text-[10px] text-[#C6D4CC] hover:bg-white/[0.08] cursor-pointer"
            >
              {preset.label}mm
            </button>
          ))}
        </div>
      </div>

      {/* Default Typography */}
      <div className="space-y-2 pt-2 border-t border-white/10">
        <span className="siscom-field-label !text-[11px] uppercase tracking-wider">
          Tipografia Padrão da Folha
        </span>

        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2 space-y-1">
            <label className="text-[10px] text-[#98A89F]">Fonte base</label>
            <select
              value={layout.defaultFontFamily}
              onChange={(e) =>
                setLayout((prev) => (prev ? { ...prev, defaultFontFamily: e.target.value } : prev))
              }
              className="siscom-input !min-h-[36px] text-xs"
            >
              {FONT_FAMILIES.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] text-[#98A89F]">Tamanho</label>
            <select
              value={layout.defaultFontSizePt}
              onChange={(e) =>
                setLayout((prev) => (prev ? { ...prev, defaultFontSizePt: e.target.value } : prev))
              }
              className="siscom-input !min-h-[36px] text-xs"
            >
              {FONT_SIZES_PT.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] text-[#98A89F]">Entrelinha</label>
            <select
              value={layout.defaultLineHeight}
              onChange={(e) =>
                setLayout((prev) => (prev ? { ...prev, defaultLineHeight: e.target.value } : prev))
              }
              className="siscom-input !min-h-[36px] text-xs"
            >
              {LINE_HEIGHTS.map((lh) => (
                <option key={lh} value={lh}>
                  {lh}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Original Visual Background Overlay (for PDFs / Scans) */}
      {activePage?.backgroundImageUrl && (
        <div className="space-y-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between">
            <span className="siscom-field-label !text-[11px] uppercase tracking-wider">
              Fundo Original (Pág. {activePage.pageNumber})
            </span>
            <button
              type="button"
              onClick={() =>
                setPages((prev) =>
                  prev.map((p) =>
                    p.id === activePage.id ? { ...p, showBackground: !p.showBackground } : p
                  )
                )
              }
              className="inline-flex items-center gap-1 text-[11px] text-[#E5C17B] cursor-pointer"
            >
              {activePage.showBackground ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Visível</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Oculto</span>
                </>
              )}
            </button>
          </div>
          {activePage.showBackground && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-[#98A89F]">
                <span>Opacidade do fundo</span>
                <span className="font-mono">
                  {Math.round((activePage.backgroundOpacity ?? 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round((activePage.backgroundOpacity ?? 1) * 100)}
                onChange={(e) => {
                  const op = Number(e.target.value) / 100;
                  setPages((prev) =>
                    prev.map((p) =>
                      p.id === activePage.id ? { ...p, backgroundOpacity: op } : p
                    )
                  );
                }}
                className="w-full accent-[#C9A660]"
              />
            </div>
          )}
        </div>
      )}

      {/* Page Manager */}
      <div className="space-y-2 pt-2 border-t border-white/10">
        <div className="flex items-center justify-between">
          <span className="siscom-field-label !text-[11px] uppercase tracking-wider">
            Páginas ({pages.length})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleAutoRepaginate}
              title="Reorganizar quebras de página conforme margens atuais"
              className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Repaginar</span>
            </button>
            <button
              type="button"
              onClick={handleAddBlankPage}
              className="inline-flex items-center gap-1 text-[11px] text-[#E5C17B] hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Nova</span>
            </button>
          </div>
        </div>

        <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
          {pages.map((p, idx) => {
            const isAct = p.id === activePage?.id;
            return (
              <div
                key={p.id}
                onClick={() => {
                  setActivePageId(p.id);
                  pageSheetRefs.current.get(p.id)?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                  });
                }}
                className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                  isAct
                    ? 'bg-[#2F6349]/45 border-[#E5C17B]/55 text-[#F4E6C4]'
                    : 'bg-white/[0.025] border-white/[0.08] text-[#C6D4CC] hover:bg-white/[0.06]'
                }`}
              >
                <span className="font-medium truncate">
                  Página {p.pageNumber}
                  {p.floatingElements.length > 0 && (
                    <span className="text-[10px] font-mono text-[#98A89F] ml-1.5">
                      ({p.floatingElements.length} cam.)
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    disabled={idx === 0}
                    title="Mover para cima"
                    onClick={() => handleMovePage(p.id, -1)}
                    className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === pages.length - 1}
                    title="Mover para baixo"
                    onClick={() => handleMovePage(p.id, 1)}
                    className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Duplicar página"
                    onClick={() => handleDuplicatePage(p.id)}
                    className="p-1 rounded hover:bg-white/10 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  {pages.length > 1 && (
                    <button
                      type="button"
                      title="Excluir página"
                      onClick={() => handleDeletePage(p.id)}
                      className="p-1 rounded text-red-300 hover:bg-red-950/60 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  const elementosTabContent = (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => insertImgInputRef.current?.click()}
          className="siscom-btn siscom-btn-gold !min-h-[38px] text-xs px-2.5"
        >
          <ImagePlus className="w-4 h-4" />
          <span>Inserir Imagem</span>
        </button>
        <button
          type="button"
          onClick={handleAddFloatingTextbox}
          className="siscom-btn siscom-btn-secondary !min-h-[38px] text-xs px-2.5"
        >
          <TypeIcon className="w-4 h-4" />
          <span>Caixa de Texto</span>
        </button>
      </div>

      <p className="text-[11px] text-[#98A89F] leading-snug bg-white/[0.03] rounded-lg px-2.5 py-2 border border-white/[0.07]">
        Dica: clique em qualquer imagem que já está no texto para redimensioná-la ou clicar em{' '}
        <strong className="text-[#E5C17B]">“Soltar na página”</strong> e arrastá-la livremente.
      </p>

      {/* Active Page Floating Layers List */}
      <div className="space-y-1.5">
        <span className="siscom-field-label !text-[11px] uppercase tracking-wider">
          Camadas na Pág. {activePage?.pageNumber ?? 1} (
          {activePage?.floatingElements.length ?? 0})
        </span>
        {!activePage || activePage.floatingElements.length === 0 ? (
          <div className="text-xs text-[#8A9A91] py-4 text-center border border-dashed border-white/10 rounded-lg">
            Nenhuma camada livre nesta página.
          </div>
        ) : (
          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
            {activePage.floatingElements.map((fl, idx) => {
              const isSel =
                selectedFloating?.pageId === activePage.id &&
                selectedFloating?.elementId === fl.id;
              return (
                <div
                  key={fl.id}
                  onClick={() => setSelectedFloating({ pageId: activePage.id, elementId: fl.id })}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                    isSel
                      ? 'bg-[#2F6349]/50 border-[#E5C17B]/65 text-[#F4E6C4]'
                      : 'bg-white/[0.03] border-white/[0.08] text-[#C6D4CC] hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="truncate">
                    {fl.kind === 'image' ? `Imagem #${idx + 1}` : `Caixa de Texto #${idx + 1}`}
                  </span>
                  <span className="text-[10px] font-mono text-[#98A89F] shrink-0">
                    {pxToMm(fl.widthPx)}×{pxToMm(fl.heightPx)}mm
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inspector for Selected Floating Element */}
      {selectedFloatingObj && (
        <div className="space-y-3 pt-3 border-t border-white/10">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#E5C17B]">
              Ajuste Fino da Camada
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Duplicar"
                onClick={() =>
                  duplicateFloatingElement(
                    selectedFloatingObj.page.id,
                    selectedFloatingObj.element
                  )
                }
                className="p-1.5 rounded-md bg-white/[0.05] hover:bg-white/10 text-[#C6D4CC] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Excluir"
                onClick={() =>
                  deleteFloatingElement(
                    selectedFloatingObj.page.id,
                    selectedFloatingObj.element.id
                  )
                }
                className="p-1.5 rounded-md bg-red-950/50 hover:bg-red-900/70 text-red-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { label: 'Posição X (mm)', key: 'xPx' },
                { label: 'Posição Y (mm)', key: 'yPx' },
                { label: 'Largura (mm)', key: 'widthPx' },
                { label: 'Altura (mm)', key: 'heightPx' },
              ] as const
            ).map((field) => (
              <div key={field.key} className="space-y-1">
                <label className="text-[10px] text-[#98A89F]">{field.label}</label>
                <input
                  type="number"
                  step={1}
                  value={pxToMm(selectedFloatingObj.element[field.key])}
                  onChange={(e) => {
                    const mm = Number(e.target.value) || 0;
                    const px = mmToPx(
                      field.key === 'widthPx' || field.key === 'heightPx'
                        ? Math.max(8, mm)
                        : mm
                    );
                    updateFloatingElement(
                      selectedFloatingObj.page.id,
                      selectedFloatingObj.element.id,
                      { [field.key]: px }
                    );
                  }}
                  className="siscom-input !min-h-[34px] text-xs font-mono"
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10px] text-[#98A89F] flex items-center gap-1">
                <RotateCw className="w-3 h-3" />
                <span>Rotação ({selectedFloatingObj.element.rotationDeg}°)</span>
              </label>
              <input
                type="range"
                min={-180}
                max={180}
                value={selectedFloatingObj.element.rotationDeg}
                onChange={(e) =>
                  updateFloatingElement(
                    selectedFloatingObj.page.id,
                    selectedFloatingObj.element.id,
                    { rotationDeg: Number(e.target.value) }
                  )
                }
                className="w-full accent-[#C9A660]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[10px] text-[#98A89F]">
                Opacidade ({Math.round(selectedFloatingObj.element.opacity * 100)}%)
              </label>
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round(selectedFloatingObj.element.opacity * 100)}
                onChange={(e) =>
                  updateFloatingElement(
                    selectedFloatingObj.page.id,
                    selectedFloatingObj.element.id,
                    { opacity: Number(e.target.value) / 100 }
                  )
                }
                className="w-full accent-[#C9A660]"
              />
            </div>
          </div>

          {/* Layer Front / Behind */}
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { val: 'front', label: 'Na frente do texto' },
                { val: 'behind', label: 'Atrás do texto' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() =>
                  updateFloatingElement(
                    selectedFloatingObj.page.id,
                    selectedFloatingObj.element.id,
                    { layer: opt.val }
                  )
                }
                className={`min-h-[34px] px-2 rounded-lg text-[11px] font-medium border cursor-pointer ${
                  selectedFloatingObj.element.layer === opt.val
                    ? 'bg-[#2F6349]/75 border-[#E5C17B]/65 text-[#F4E6C4]'
                    : 'bg-white/[0.03] border-white/[0.09] text-[#C6D4CC]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Quick Horizontal Align */}
          <div className="space-y-1">
            <span className="text-[10px] text-[#98A89F]">Alinhar na folha</span>
            <div className="grid grid-cols-4 gap-1">
              {[
                {
                  label: 'Esq',
                  onClick: () =>
                    updateFloatingElement(
                      selectedFloatingObj.page.id,
                      selectedFloatingObj.element.id,
                      { xPx: mmToPx(layout.marginLeftMm) }
                    ),
                },
                {
                  label: 'Centro',
                  onClick: () =>
                    updateFloatingElement(
                      selectedFloatingObj.page.id,
                      selectedFloatingObj.element.id,
                      {
                        xPx: Math.round(
                          (pageDimsPx.widthPx - selectedFloatingObj.element.widthPx) / 2
                        ),
                      }
                    ),
                },
                {
                  label: 'Dir',
                  onClick: () =>
                    updateFloatingElement(
                      selectedFloatingObj.page.id,
                      selectedFloatingObj.element.id,
                      {
                        xPx: Math.max(
                          0,
                          pageDimsPx.widthPx -
                            mmToPx(layout.marginRightMm) -
                            selectedFloatingObj.element.widthPx
                        ),
                      }
                    ),
                },
                {
                  label: 'Larg. útil',
                  onClick: () => {
                    const usableW = Math.max(
                      80,
                      pageDimsPx.widthPx - mmToPx(layout.marginLeftMm + layout.marginRightMm)
                    );
                    const aspect =
                      selectedFloatingObj.element.widthPx /
                      Math.max(1, selectedFloatingObj.element.heightPx);
                    updateFloatingElement(
                      selectedFloatingObj.page.id,
                      selectedFloatingObj.element.id,
                      {
                        xPx: mmToPx(layout.marginLeftMm),
                        widthPx: usableW,
                        heightPx:
                          selectedFloatingObj.element.kind === 'image'
                            ? Math.round(usableW / aspect)
                            : selectedFloatingObj.element.heightPx,
                      }
                    );
                  },
                },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={btn.onClick}
                  className="min-h-[30px] rounded-md bg-white/[0.04] border border-white/[0.09] text-[10px] text-[#E4EAE6] hover:bg-white/[0.09] cursor-pointer"
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  const sidebarContent = (
    <div className="space-y-4">
      <SiscomSegmentedTabs
        layoutId="conversao-sidebar-tabs"
        ariaLabel="Painel de conversão"
        options={[
          { value: 'arquivo', label: 'Arquivo' },
          { value: 'pagina', label: 'Página' },
          { value: 'elementos', label: 'Imagens' },
        ]}
        value={sidebarTab}
        onChange={(v) => setSidebarTab(v as SidebarTab)}
      />

      <div className="metal-surface rounded-xl p-4">
        {sidebarTab === 'arquivo'
          ? arquivoTabContent
          : sidebarTab === 'pagina'
            ? paginaTabContent
            : elementosTabContent}
      </div>
    </div>
  );

  const activeTabletDrawer: TabletWorkspaceDrawer | null = tabletDrawer
    ? {
        title:
          tabletDrawer === 'arquivo'
            ? 'Arquivo e Formato de Conversão'
            : tabletDrawer === 'pagina'
              ? 'Página, Margens e Tipografia'
              : 'Imagens e Camadas Livres',
        position: 'top',
        onClose: () => setTabletDrawer(null),
        content:
          tabletDrawer === 'arquivo'
            ? arquivoTabContent
            : tabletDrawer === 'pagina'
              ? paginaTabContent
              : elementosTabContent,
      }
    : null;

  return (
    <>
      <FileDropOverlay
        visible={isDraggingFiles}
        title="Solte para trocar o documento"
        subtitle="O novo arquivo substituirá o documento atual no conversor"
      />

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_UPLOAD_EXTENSIONS}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadFile(f);
        }}
        className="hidden"
      />

      <input
        ref={insertImgInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleInsertFloatingImageFile(f);
          e.target.value = '';
        }}
        className="hidden"
      />

      <WorkspaceSplitLayout
        sidebarWidthClass="lg:w-[335px] xl:w-[370px]"
        tabletSingleBarPosition="top"
        tabletDrawer={activeTabletDrawer}
        tabletTopBar={
          <TabletRibbonRow>
            <TabletRibbonGroup>
              <TabletRibbonButton
                icon={<FileType className="w-4 h-4 text-[#E5C17B]" />}
                variant={tabletDrawer === 'arquivo' ? 'active' : 'default'}
                chevron
                open={tabletDrawer === 'arquivo'}
                onClick={() =>
                  setTabletDrawer((prev) => (prev === 'arquivo' ? null : 'arquivo'))
                }
              >
                Arquivo
              </TabletRibbonButton>
              <TabletRibbonButton
                icon={<SlidersHorizontal className="w-4 h-4 text-[#83B499]" />}
                variant={tabletDrawer === 'pagina' ? 'active' : 'default'}
                chevron
                open={tabletDrawer === 'pagina'}
                onClick={() =>
                  setTabletDrawer((prev) => (prev === 'pagina' ? null : 'pagina'))
                }
              >
                Página
              </TabletRibbonButton>
              <TabletRibbonButton
                icon={<Layers className="w-4 h-4 text-[#E5C17B]" />}
                variant={tabletDrawer === 'elementos' ? 'active' : 'default'}
                chevron
                open={tabletDrawer === 'elementos'}
                onClick={() =>
                  setTabletDrawer((prev) => (prev === 'elementos' ? null : 'elementos'))
                }
              >
                Imagens
              </TabletRibbonButton>
            </TabletRibbonGroup>
            <TabletRibbonDivider />
            <TabletRibbonGroup>
              <TabletRibbonButton
                icon={<Download className="w-4 h-4" />}
                variant="gold"
                onClick={() => void handleConvertAndDownload()}
              >
                Baixar .{selectedTargetMeta.shortLabel}
              </TabletRibbonButton>
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        sidebar={sidebarContent}
      >
        <div className="space-y-4">
          <AnimatePresence>
            {(errorMsg || noticeMsg) && (
              <div className="no-print">
                <SiscomAlert
                  tone={errorMsg ? 'error' : 'success'}
                  onDismiss={() => {
                    setErrorMsg(null);
                    setNoticeMsg(null);
                  }}
                >
                  {errorMsg || noticeMsg}
                </SiscomAlert>
              </div>
            )}
          </AnimatePresence>

          {/* Word-Style Formatting Toolbar */}
          <div className="no-print sticky top-0 z-30 siscom-liquid-bar rounded-xl border border-white/[0.12] px-2.5 py-2 flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-0.5 pr-1.5 border-r border-white/10">
              <button
                type="button"
                title="Desfazer"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExecCommand('undo')}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Refazer"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExecCommand('redo')}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Redo2 className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1 pr-1.5 border-r border-white/10">
              <select
                aria-label="Fonte do texto selecionado"
                defaultValue={layout.defaultFontFamily}
                onChange={(e) => runExecCommand('fontName', e.target.value)}
                className="bg-black/40 border border-white/15 rounded-lg px-2 py-1 text-xs text-[#E4EAE6] outline-none"
              >
                {FONT_FAMILIES.map((f) => (
                  <option key={f} value={f} className="bg-[#0e1512]">
                    {f}
                  </option>
                ))}
              </select>

              <select
                aria-label="Tamanho do texto selecionado"
                defaultValue="3"
                onChange={(e) => runExecCommand('fontSize', e.target.value)}
                className="bg-black/40 border border-white/15 rounded-lg px-1.5 py-1 text-xs text-[#E4EAE6] outline-none"
              >
                <option value="1" className="bg-[#0e1512]">8pt</option>
                <option value="2" className="bg-[#0e1512]">10pt</option>
                <option value="3" className="bg-[#0e1512]">12pt</option>
                <option value="4" className="bg-[#0e1512]">14pt</option>
                <option value="5" className="bg-[#0e1512]">18pt</option>
                <option value="6" className="bg-[#0e1512]">24pt</option>
              </select>
            </div>

            <div className="flex items-center gap-0.5 pr-1.5 border-r border-white/10">
              {[
                { cmd: 'bold', icon: <Bold className="w-4 h-4" />, title: 'Negrito' },
                { cmd: 'italic', icon: <Italic className="w-4 h-4" />, title: 'Itálico' },
                { cmd: 'underline', icon: <Underline className="w-4 h-4" />, title: 'Sublinhado' },
                {
                  cmd: 'strikeThrough',
                  icon: <Strikethrough className="w-4 h-4" />,
                  title: 'Tachado',
                },
              ].map((btn) => (
                <button
                  key={btn.cmd}
                  type="button"
                  title={btn.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExecCommand(btn.cmd)}
                  className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  {btn.icon}
                </button>
              ))}

              <label
                title="Cor do texto"
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer inline-flex items-center relative"
              >
                <Palette className="w-4 h-4" />
                <input
                  type="color"
                  defaultValue="#000000"
                  onChange={(e) => runExecCommand('foreColor', e.target.value)}
                  className="sr-only"
                />
              </label>

              <label
                title="Cor de destaque"
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer inline-flex items-center relative"
              >
                <Highlighter className="w-4 h-4" />
                <input
                  type="color"
                  defaultValue="#fef08a"
                  onChange={(e) => runExecCommand('hiliteColor', e.target.value)}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="flex items-center gap-0.5 pr-1.5 border-r border-white/10">
              {[
                { cmd: 'justifyLeft', icon: <AlignLeft className="w-4 h-4" />, title: 'Esquerda' },
                { cmd: 'justifyCenter', icon: <AlignCenter className="w-4 h-4" />, title: 'Centralizar' },
                { cmd: 'justifyRight', icon: <AlignRight className="w-4 h-4" />, title: 'Direita' },
                { cmd: 'justifyFull', icon: <AlignJustify className="w-4 h-4" />, title: 'Justificar' },
              ].map((btn) => (
                <button
                  key={btn.cmd}
                  type="button"
                  title={btn.title}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runExecCommand(btn.cmd)}
                  className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  {btn.icon}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-0.5 pr-1.5 border-r border-white/10">
              <button
                type="button"
                title="Lista com marcadores"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExecCommand('insertUnorderedList')}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Lista numerada"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExecCommand('insertOrderedList')}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <ListOrdered className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Inserir tabela 3×3"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleInsertTable}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Table2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Inserir imagem livre"
                onClick={() => insertImgInputRef.current?.click()}
                className="p-1.5 rounded-lg text-[#E5C17B] hover:bg-white/10 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Limpar formatação da seleção"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => runExecCommand('removeFormat')}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Eraser className="w-4 h-4" />
              </button>
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-1 ml-auto">
              <button
                type="button"
                title="Diminuir zoom"
                onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 100) / 100))}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Redefinir zoom"
                onClick={() => setZoom(0.9)}
                className="text-[11px] font-mono text-[#E5C17B] px-1.5 py-0.5 rounded hover:bg-white/10 cursor-pointer"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                title="Aumentar zoom"
                onClick={() => setZoom((z) => Math.min(1.35, Math.round((z + 0.1) * 100) / 100))}
                className="p-1.5 rounded-lg text-[#C6D4CC] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Inline Image Contextual Quick Bar */}
          {selectedInlineImage && (
            <div className="no-print metal-elevated rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 border border-[#E5C17B]/45">
              <span className="text-xs font-semibold text-[#E5C17B]">Imagem selecionada:</span>
              <div className="flex items-center gap-1">
                {[25, 50, 75, 100].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => updateInlineImageStyle({ widthPct: pct })}
                    className={`px-2 py-1 rounded text-[11px] font-mono border cursor-pointer ${
                      selectedInlineImage.widthPct === pct
                        ? 'bg-[#2F6349] border-[#E5C17B] text-white'
                        : 'bg-white/[0.05] border-white/15 text-[#C6D4CC]'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 border-l border-white/15 pl-2">
                {(
                  [
                    { val: 'left', label: 'Esq' },
                    { val: 'center', label: 'Centro' },
                    { val: 'right', label: 'Dir' },
                  ] as const
                ).map((a) => (
                  <button
                    key={a.val}
                    type="button"
                    onClick={() => updateInlineImageStyle({ align: a.val })}
                    className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                      selectedInlineImage.align === a.val
                        ? 'bg-[#C9A660]/25 border-[#E5C17B] text-[#F4E6C4]'
                        : 'bg-white/[0.05] border-white/15 text-[#C6D4CC]'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={liftInlineImageToFloating}
                className="siscom-btn siscom-btn-gold !min-h-[30px] !py-1 !px-2.5 text-[11px]"
              >
                <Move className="w-3.5 h-3.5" />
                <span>Soltar na página (mover livremente)</span>
              </button>
              <button
                type="button"
                onClick={removeSelectedInlineImage}
                className="p-1.5 rounded-lg text-red-300 hover:bg-red-950/60 cursor-pointer ml-auto"
                title="Remover imagem"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={clearInlineImageSelection}
                className="p-1.5 rounded-lg text-[#98A89F] hover:text-white cursor-pointer"
                title="Fechar barra"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Live Editable Pages Stack */}
          <div
            onClick={() => {
              setSelectedFloating(null);
              clearInlineImageSelection();
            }}
            className="flex flex-col items-center gap-6 pb-10 print-wrapper"
          >
            {pages.map((page) => {
              const isCurrent = page.id === activePage?.id;
              return (
                <div key={page.id} className="flex flex-col items-center gap-1.5 print-page-item">
                  <div className="no-print flex items-center justify-between w-full max-w-full px-1 text-[11px] text-[#98A89F]">
                    <span className={isCurrent ? 'text-[#E5C17B] font-semibold' : ''}>
                      Página {page.pageNumber} de {pages.length} · {pageDimsMm.widthMm}×
                      {pageDimsMm.heightMm} mm
                    </span>
                    <span className="font-mono text-[10px]">
                      Margens: {layout.marginTopMm}/{layout.marginRightMm}/{layout.marginBottomMm}/
                      {layout.marginLeftMm} mm
                    </span>
                  </div>

                  {/* Scaled Wrapper */}
                  <div
                    className="print-zoom-reset"
                    style={{
                      width: `${Math.round(pageDimsPx.widthPx * zoom)}px`,
                      height: `${Math.round(pageDimsPx.heightPx * zoom)}px`,
                    }}
                  >
                    {/* Exact Real-Dimension Page Sheet */}
                    <div
                      ref={(node) => registerSheetNode(page.id, node)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActivePageId(page.id);
                      }}
                      className={`conv-page-sheet relative bg-white text-black overflow-hidden transition-shadow ${
                        layout.orientation === 'landscape'
                          ? 'print-a4-landscape'
                          : 'print-a4-sheet'
                      } ${
                        isCurrent
                          ? 'shadow-[0_18px_50px_-14px_rgba(0,0,0,0.85),0_0_0_2px_rgba(201,166,96,0.55)]'
                          : 'shadow-[0_14px_38px_-14px_rgba(0,0,0,0.75)]'
                      }`}
                      style={{
                        width: `${pageDimsPx.widthPx}px`,
                        height: `${pageDimsPx.heightPx}px`,
                        backgroundColor: layout.pageBackgroundColor || '#ffffff',
                        transform: `scale(${zoom})`,
                        transformOrigin: 'top left',
                        boxSizing: 'border-box',
                        paddingTop: `${mmToPx(layout.marginTopMm + (layout.pageBorderPaddingMm || 0))}px`,
                        paddingRight: `${mmToPx(layout.marginRightMm + (layout.pageBorderPaddingMm || 0))}px`,
                        paddingBottom: `${mmToPx(layout.marginBottomMm + (layout.pageBorderPaddingMm || 0))}px`,
                        paddingLeft: `${mmToPx(layout.marginLeftMm + (layout.pageBorderPaddingMm || 0))}px`,
                      }}
                    >
                      {/* Optional Master-Page Background Image from LibreOffice ODT */}
                      {layout.pageBackgroundImageUrl && (
                        <img
                          src={layout.pageBackgroundImageUrl}
                          alt="Fundo da página"
                          draggable={false}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            objectFit: 'fill',
                            pointerEvents: 'none',
                            zIndex: 0,
                          }}
                        />
                      )}

                      {/* Optional Page Border Box from LibreOffice ODT */}
                      {(layout.pageBorderTop ||
                        layout.pageBorderRight ||
                        layout.pageBorderBottom ||
                        layout.pageBorderLeft) && (
                        <div
                          style={{
                            position: 'absolute',
                            top: `${mmToPx(layout.marginTopMm)}px`,
                            right: `${mmToPx(layout.marginRightMm)}px`,
                            bottom: `${mmToPx(layout.marginBottomMm)}px`,
                            left: `${mmToPx(layout.marginLeftMm)}px`,
                            borderTop: layout.pageBorderTop || 'none',
                            borderRight: layout.pageBorderRight || 'none',
                            borderBottom: layout.pageBorderBottom || 'none',
                            borderLeft: layout.pageBorderLeft || 'none',
                            pointerEvents: 'none',
                            boxSizing: 'border-box',
                            zIndex: 2,
                          }}
                        />
                      )}

                      {/* Optional Original Page Background Snapshot (PDF / Scan) */}
                      {page.showBackground && page.backgroundImageUrl && (
                        <img
                          src={page.backgroundImageUrl}
                          alt={`Fundo original página ${page.pageNumber}`}
                          draggable={false}
                          style={{
                            position: 'absolute',
                            inset: 0,
                            width: '100%',
                            height: '100%',
                            objectFit: 'fill',
                            opacity: page.backgroundOpacity ?? 1,
                            pointerEvents: 'none',
                            zIndex: 1,
                          }}
                        />
                      )}

                      {/* Optional Header from ODT/DOCX aligned to exact page margins */}
                      {page.headerHtml && (
                        <div
                          className="conv-editor absolute text-[9pt] text-[#222] pointer-events-none z-[6] overflow-hidden"
                          style={{
                            top: `${Math.max(8, Math.round(mmToPx(layout.marginTopMm) * 0.35))}px`,
                            left: `${mmToPx(layout.marginLeftMm)}px`,
                            right: `${mmToPx(layout.marginRightMm)}px`,
                            maxHeight: `${Math.max(24, mmToPx(layout.marginTopMm) - 8)}px`,
                          }}
                          dangerouslySetInnerHTML={{
                            __html: sanitizeConverterHtml(page.headerHtml),
                          }}
                        />
                      )}

                      {/* Editable Main Document Flow */}
                      <EditablePageContent
                        pageId={page.id}
                        initialHtml={page.html}
                        syncVersion={pageSyncVersions[page.id] || 1}
                        layout={layout}
                        onHtmlChange={handlePageHtmlChange}
                        onFocusPage={(id) => {
                          setActivePageId(id);
                          setSelectedFloating(null);
                        }}
                        onSelectInlineImage={handleSelectInlineImage}
                        registerEditorNode={registerEditorNode}
                      />

                      {/* Floating Draggable / Resizable Images & Textboxes */}
                      {page.floatingElements.map((fl) => (
                        <FloatingElementBox
                          key={fl.id}
                          element={fl}
                          selected={
                            selectedFloating?.pageId === page.id &&
                            selectedFloating?.elementId === fl.id
                          }
                          zoom={zoom}
                          pageWidthPx={pageDimsPx.widthPx}
                          pageHeightPx={pageDimsPx.heightPx}
                          onSelect={() => {
                            clearInlineImageSelection();
                            setActivePageId(page.id);
                            setSelectedFloating({ pageId: page.id, elementId: fl.id });
                          }}
                          onUpdate={(patch) => updateFloatingElement(page.id, fl.id, patch)}
                          onDelete={() => deleteFloatingElement(page.id, fl.id)}
                        />
                      ))}

                      {page.footerHtml && (
                        <div
                          className="conv-editor absolute text-[9pt] text-[#222] pointer-events-none z-[6] overflow-hidden"
                          style={{
                            bottom: `${Math.max(8, Math.round(mmToPx(layout.marginBottomMm) * 0.3))}px`,
                            left: `${mmToPx(layout.marginLeftMm)}px`,
                            right: `${mmToPx(layout.marginRightMm)}px`,
                            maxHeight: `${Math.max(24, mmToPx(layout.marginBottomMm) - 8)}px`,
                          }}
                          dangerouslySetInnerHTML={{
                            __html: sanitizeConverterHtml(page.footerHtml),
                          }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </WorkspaceSplitLayout>
    </>
  );
};
