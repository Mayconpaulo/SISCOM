import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
} from 'lucide-react';
import type { CartaoLivreBodyAlign } from './cartaoLivreTypes';
import {
  type BodyParagraph,
  applyAlignToAllParagraphs,
  hasMixedBodyAlignments,
  isValidBodyAlign,
  parseBodyParagraphs,
  serializeBodyParagraphs,
  stripBodyAlignmentMarkers,
} from './bodyAlignment';

export interface AlignedBodyEditorProps {
  value: string;
  defaultAlign: CartaoLivreBodyAlign;
  bold: boolean;
  italic: boolean;
  maxLength?: number;
  placeholder?: string;
  onChange: (nextBodyText: string, nextDefaultAlign?: CartaoLivreBodyAlign) => void;
  onToggleBold: () => void;
  onToggleItalic: () => void;
}

interface SelectionSnapshot {
  hasRangeSelection: boolean;
  isInsideEditor: boolean;
  indices: number[];
  activeAlign: CartaoLivreBodyAlign | 'mixed' | null;
}

const ALIGN_OPTIONS: {
  id: CartaoLivreBodyAlign;
  icon: typeof AlignJustify;
  label: string;
}[] = [
  { id: 'justify', icon: AlignJustify, label: 'Justificado' },
  { id: 'center', icon: AlignCenter, label: 'Centralizado' },
  { id: 'left', icon: AlignLeft, label: 'Esquerda' },
  { id: 'right', icon: AlignRight, label: 'Direita' },
];

function extractAlignFromElement(
  el: HTMLElement,
  fallback: CartaoLivreBodyAlign
): CartaoLivreBodyAlign {
  const ds = el.dataset.align;
  if (ds && isValidBodyAlign(ds)) return ds;
  const css = el.style.textAlign;
  if (css && isValidBodyAlign(css)) return css;
  return fallback;
}

function createParagraphElement(
  text: string,
  align: CartaoLivreBodyAlign
): HTMLDivElement {
  const div = document.createElement('div');
  div.dataset.align = align;
  div.style.textAlign = align;
  div.className = 'min-h-[1.45em] break-words';
  if (text.length > 0) {
    div.textContent = text;
  } else {
    div.appendChild(document.createElement('br'));
  }
  return div;
}

function readParagraphsFromEditor(
  root: HTMLDivElement,
  defaultAlign: CartaoLivreBodyAlign
): BodyParagraph[] {
  const result: BodyParagraph[] = [];

  const pushLines = (rawText: string, align: CartaoLivreBodyAlign) => {
    const cleaned = rawText.replace(/\u00A0/g, ' ').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const split = cleaned.split('\n');
    for (const part of split) {
      result.push({ text: part, align });
    }
  };

  const childNodes = Array.from(root.childNodes);
  if (childNodes.length === 0) {
    return [{ text: '', align: defaultAlign }];
  }

  for (const node of childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      if (text.length > 0) {
        pushLines(text, defaultAlign);
      }
      continue;
    }

    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.tagName === 'BR') {
        result.push({ text: '', align: defaultAlign });
        continue;
      }
      const align = extractAlignFromElement(el, defaultAlign);
      // innerText preserves explicit <br> breaks inside a block while ignoring the trailing sentinel <br>
      const raw = (el.innerText ?? el.textContent ?? '').replace(/\u00A0/g, ' ');
      const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      if (normalized === '\n' || normalized === '') {
        result.push({ text: '', align });
      } else {
        const trimmedTrailing = normalized.endsWith('\n')
          ? normalized.slice(0, -1)
          : normalized;
        pushLines(trimmedTrailing, align);
      }
    }
  }

  return result.length > 0 ? result : [{ text: '', align: defaultAlign }];
}

function getTopLevelBlockChild(root: HTMLDivElement, node: Node | null): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur.parentNode === root && cur.nodeType === Node.ELEMENT_NODE) {
      return cur as HTMLElement;
    }
    cur = cur.parentNode;
  }
  return null;
}

export const AlignedBodyEditor: React.FC<AlignedBodyEditorProps> = ({
  value,
  defaultAlign,
  bold,
  italic,
  maxLength = 4500,
  placeholder = 'Escreva livremente o texto do seu cartão...',
  onChange,
  onToggleBold,
  onToggleItalic,
}) => {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastSyncedRef = useRef<{ value: string; defaultAlign: CartaoLivreBodyAlign } | null>(null);
  const savedRangeIndicesRef = useRef<number[]>([]);
  const savedRangeTimestampRef = useRef<number>(0);

  const [selectionInfo, setSelectionInfo] = useState<SelectionSnapshot>({
    hasRangeSelection: false,
    isInsideEditor: false,
    indices: [],
    activeAlign: null,
  });

  const isEmpty = useMemo(() => stripBodyAlignmentMarkers(value).trim().length === 0, [value]);
  const isMixed = useMemo(
    () => hasMixedBodyAlignments(value, defaultAlign),
    [value, defaultAlign]
  );

  const rebuildDomFromValue = useCallback(
    (raw: string, align: CartaoLivreBodyAlign) => {
      const root = editorRef.current;
      if (!root) return;
      const paragraphs = parseBodyParagraphs(raw, align);
      root.innerHTML = '';
      for (const para of paragraphs) {
        root.appendChild(createParagraphElement(para.text, para.align));
      }
      lastSyncedRef.current = { value: raw, defaultAlign: align };
    },
    []
  );

  // Sync DOM only when external props change (template switch, reset, global align change)
  useEffect(() => {
    if (
      lastSyncedRef.current &&
      lastSyncedRef.current.value === value &&
      lastSyncedRef.current.defaultAlign === defaultAlign
    ) {
      return;
    }
    rebuildDomFromValue(value, defaultAlign);
  }, [value, defaultAlign, rebuildDomFromValue]);

  const computeSelectionSnapshot = useCallback((): SelectionSnapshot => {
    const root = editorRef.current;
    if (!root || typeof window === 'undefined') {
      return { hasRangeSelection: false, isInsideEditor: false, indices: [], activeAlign: null };
    }
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      return { hasRangeSelection: false, isInsideEditor: false, indices: [], activeAlign: null };
    }

    const range = sel.getRangeAt(0);
    const anchorInside = root.contains(sel.anchorNode);
    const focusInside = root.contains(sel.focusNode);
    if (!anchorInside && !focusInside) {
      return { hasRangeSelection: false, isInsideEditor: false, indices: [], activeAlign: null };
    }

    const blocks = Array.from(root.children).filter(
      (child): child is HTMLElement => child instanceof HTMLElement
    );
    if (blocks.length === 0) {
      return { hasRangeSelection: false, isInsideEditor: true, indices: [], activeAlign: null };
    }

    const indices: number[] = [];
    if (range.collapsed) {
      const targetBlock = getTopLevelBlockChild(root, range.startContainer);
      if (targetBlock) {
        const idx = blocks.indexOf(targetBlock);
        if (idx >= 0) indices.push(idx);
      } else if (range.startContainer === root) {
        const idx = Math.min(blocks.length - 1, Math.max(0, range.startOffset));
        indices.push(idx);
      }
    } else {
      blocks.forEach((block, idx) => {
        try {
          if (range.intersectsNode(block)) {
            indices.push(idx);
          }
        } catch {
          // Ignore detached range node checks
        }
      });
      if (indices.length === 0) {
        const startBlock = getTopLevelBlockChild(root, range.startContainer);
        const endBlock = getTopLevelBlockChild(root, range.endContainer);
        const sIdx = startBlock ? blocks.indexOf(startBlock) : 0;
        const eIdx = endBlock ? blocks.indexOf(endBlock) : sIdx;
        if (sIdx >= 0 && eIdx >= 0) {
          for (let i = Math.min(sIdx, eIdx); i <= Math.max(sIdx, eIdx); i++) {
            indices.push(i);
          }
        }
      }
    }

    const aligns = new Set<CartaoLivreBodyAlign>(
      indices.map((i) => extractAlignFromElement(blocks[i], defaultAlign))
    );
    const activeAlign: CartaoLivreBodyAlign | 'mixed' | null =
      aligns.size === 0 ? null : aligns.size === 1 ? Array.from(aligns)[0] : 'mixed';

    const hasRangeSelection = !range.collapsed && sel.toString().length > 0 && indices.length > 0;
    if (hasRangeSelection) {
      savedRangeIndicesRef.current = indices;
      savedRangeTimestampRef.current = Date.now();
    } else if (indices.length > 0) {
      savedRangeIndicesRef.current = [];
      savedRangeTimestampRef.current = 0;
    }

    return {
      hasRangeSelection,
      isInsideEditor: true,
      indices,
      activeAlign,
    };
  }, [defaultAlign]);

  const refreshSelection = useCallback(() => {
    setSelectionInfo(computeSelectionSnapshot());
  }, [computeSelectionSnapshot]);

  useEffect(() => {
    const onSelectionChange = () => {
      refreshSelection();
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [refreshSelection]);

  const normalizeRootBlocksIfNeeded = useCallback((root: HTMLDivElement) => {
    // Wrap any stray top-level text nodes into proper <div> paragraphs so alignment works cleanly
    const strayTextNodes = Array.from(root.childNodes).filter(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').length > 0
    );
    if (strayTextNodes.length > 0 && root.children.length === 0) {
      const fullText = root.textContent ?? '';
      const div = createParagraphElement(fullText, defaultAlign);
      root.innerHTML = '';
      root.appendChild(div);
      const sel = window.getSelection();
      if (sel && div.firstChild) {
        const range = document.createRange();
        range.setStart(div.firstChild, fullText.length);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  }, [defaultAlign]);

  const emitCurrentDom = useCallback(
    (nextDefaultAlign: CartaoLivreBodyAlign = defaultAlign) => {
      const root = editorRef.current;
      if (!root) return;
      const paragraphs = readParagraphsFromEditor(root, nextDefaultAlign);
      let serialized = serializeBodyParagraphs(paragraphs, nextDefaultAlign);
      if (serialized.length > maxLength) {
        serialized = serialized.slice(0, maxLength);
      }
      lastSyncedRef.current = { value: serialized, defaultAlign: nextDefaultAlign };
      onChange(serialized, nextDefaultAlign);
    },
    [defaultAlign, maxLength, onChange]
  );

  const handleInput = useCallback(() => {
    const root = editorRef.current;
    if (!root) return;
    normalizeRootBlocksIfNeeded(root);
    emitCurrentDom(defaultAlign);
    refreshSelection();
  }, [defaultAlign, emitCurrentDom, normalizeRootBlocksIfNeeded, refreshSelection]);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLDivElement>) => {
      e.preventDefault();
      const root = editorRef.current;
      if (!root) return;
      const plain = e.clipboardData.getData('text/plain').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      if (!plain) return;

      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      range.deleteContents();

      const lines = plain.split('\n');
      if (lines.length === 1) {
        const textNode = document.createTextNode(lines[0]);
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        const activeBlock = getTopLevelBlockChild(root, range.startContainer);
        const blockAlign = activeBlock
          ? extractAlignFromElement(activeBlock, defaultAlign)
          : defaultAlign;

        // Capture any trailing text after caret in the active block
        let trailingText = '';
        if (activeBlock) {
          const tailRange = document.createRange();
          tailRange.setStart(range.startContainer, range.startOffset);
          tailRange.setEnd(activeBlock, activeBlock.childNodes.length);
          trailingText = tailRange.toString();
          tailRange.deleteContents();
          const firstChunk = document.createTextNode(lines[0]);
          range.insertNode(firstChunk);
        }

        let insertAfter: HTMLElement | null = activeBlock;
        let lastInserted: HTMLElement | null = activeBlock;

        for (let i = 1; i < lines.length; i++) {
          const lineText = i === lines.length - 1 ? `${lines[i]}${trailingText}` : lines[i];
          const newDiv = createParagraphElement(lineText, blockAlign);
          if (insertAfter && insertAfter.parentNode === root) {
            insertAfter.after(newDiv);
          } else {
            root.appendChild(newDiv);
          }
          insertAfter = newDiv;
          lastInserted = newDiv;
        }

        if (lastInserted) {
          const endRange = document.createRange();
          const targetNode = lastInserted.firstChild;
          if (targetNode && targetNode.nodeType === Node.TEXT_NODE) {
            const caretPos = Math.max(0, (targetNode.textContent ?? '').length - trailingText.length);
            endRange.setStart(targetNode, caretPos);
          } else {
            endRange.setStart(lastInserted, 0);
          }
          endRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(endRange);
        }
      }

      normalizeRootBlocksIfNeeded(root);
      emitCurrentDom(defaultAlign);
      refreshSelection();
    },
    [defaultAlign, emitCurrentDom, normalizeRootBlocksIfNeeded, refreshSelection]
  );

  const applyAlignment = useCallback(
    (targetAlign: CartaoLivreBodyAlign) => {
      const root = editorRef.current;
      if (!root) {
        onChange(applyAlignToAllParagraphs(value, targetAlign), targetAlign);
        return;
      }

      const live = computeSelectionSnapshot();
      const blocks = Array.from(root.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement
      );

      // 1) User explicitly highlighted text (or touched a button right after highlighting on mobile)
      const hasFreshSavedSelection =
        savedRangeIndicesRef.current.length > 0 &&
        Date.now() - savedRangeTimestampRef.current < 800;

      const targetIndices = live.hasRangeSelection
        ? live.indices
        : hasFreshSavedSelection
          ? savedRangeIndicesRef.current
          : live.isInsideEditor && isMixed && live.indices.length > 0
            ? live.indices
            : null;

      if (targetIndices && targetIndices.length > 0 && blocks.length > 0) {
        const touchedAny = targetIndices.some((idx) => idx >= 0 && idx < blocks.length);
        if (touchedAny) {
          for (const idx of targetIndices) {
            const block = blocks[idx];
            if (!block) continue;
            block.dataset.align = targetAlign;
            block.style.textAlign = targetAlign;
          }
          emitCurrentDom(defaultAlign);
          refreshSelection();
          return;
        }
      }

      // 2) No specific portion selected -> align the entire text cleanly
      const unified = applyAlignToAllParagraphs(value, targetAlign);
      for (const block of blocks) {
        block.dataset.align = targetAlign;
        block.style.textAlign = targetAlign;
      }
      lastSyncedRef.current = { value: unified, defaultAlign: targetAlign };
      savedRangeIndicesRef.current = [];
      onChange(unified, targetAlign);
      refreshSelection();
    },
    [computeSelectionSnapshot, defaultAlign, emitCurrentDom, isMixed, onChange, refreshSelection, value]
  );

  const handleApplyToAll = useCallback(() => {
    const target =
      selectionInfo.activeAlign && selectionInfo.activeAlign !== 'mixed'
        ? selectionInfo.activeAlign
        : defaultAlign;
    const unified = applyAlignToAllParagraphs(value, target);
    const root = editorRef.current;
    if (root) {
      const blocks = Array.from(root.children).filter(
        (child): child is HTMLElement => child instanceof HTMLElement
      );
      for (const block of blocks) {
        block.dataset.align = target;
        block.style.textAlign = target;
      }
    }
    lastSyncedRef.current = { value: unified, defaultAlign: target };
    savedRangeIndicesRef.current = [];
    onChange(unified, target);
    refreshSelection();
  }, [defaultAlign, onChange, refreshSelection, selectionInfo.activeAlign, value]);

  const highlightedAlign: CartaoLivreBodyAlign | 'mixed' =
    selectionInfo.isInsideEditor && selectionInfo.activeAlign
      ? selectionInfo.activeAlign
      : isMixed
        ? 'mixed'
        : defaultAlign;

  return (
    <div className="space-y-2">
      <div className="relative">
        {isEmpty && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-3 top-2 text-xs text-[#7C8D84] select-none"
          >
            {placeholder}
          </div>
        )}
        <div
          ref={editorRef}
          role="textbox"
          aria-multiline="true"
          aria-label="Texto principal do cartão"
          contentEditable
          suppressContentEditableWarning
          spellCheck
          onInput={handleInput}
          onPaste={handlePaste}
          onKeyUp={refreshSelection}
          onMouseUp={refreshSelection}
          onTouchEnd={refreshSelection}
          onFocus={refreshSelection}
          className="siscom-input !min-h-[126px] max-h-[240px] overflow-y-auto py-2 px-3 text-xs leading-relaxed whitespace-pre-wrap outline-none"
        />
      </div>

      {/* Selection scope indicator + quick reset when mixed */}
      <div className="flex items-center justify-between gap-2 min-h-[18px]">
        {selectionInfo.hasRangeSelection ? (
          <span className="text-[10.5px] font-medium text-[#E5C17B] leading-tight">
            Trecho selecionado ({selectionInfo.indices.length}{' '}
            {selectionInfo.indices.length === 1 ? 'parágrafo' : 'parágrafos'}) — escolha o alinhamento
          </span>
        ) : selectionInfo.isInsideEditor && isMixed && selectionInfo.indices.length > 0 ? (
          <span className="text-[10.5px] text-[#B9E2CB] leading-tight">
            Editando alinhamento do parágrafo atual
          </span>
        ) : (
          <span className="text-[10.5px] text-[#8FA197] leading-tight">
            Selecione um trecho acima para alinhar só ele
          </span>
        )}

        {isMixed && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleApplyToAll}
            className="text-[10.5px] text-[#E5C17B] hover:text-[#FFF2D1] underline underline-offset-2 shrink-0 cursor-pointer"
          >
            Igualar tudo
          </button>
        )}
      </div>

      {/* Style & Selection-Aware Alignment Toolbar */}
      <div className="flex items-center justify-between gap-1.5">
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            title="Negrito"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleBold}
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
              bold
                ? 'bg-[#2D5A43] border-[#83B499]/50 text-white'
                : 'bg-white/[0.04] border-white/[0.1] text-[#98A89F] hover:text-white'
            }`}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Itálico"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleItalic}
            className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
              italic
                ? 'bg-[#2D5A43] border-[#83B499]/50 text-white'
                : 'bg-white/[0.04] border-white/[0.1] text-[#98A89F] hover:text-white'
            }`}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="inline-flex items-center gap-1">
          {ALIGN_OPTIONS.map((a) => {
            const Icon = a.icon;
            const isActive = highlightedAlign === a.id;
            return (
              <button
                key={a.id}
                type="button"
                title={
                  selectionInfo.hasRangeSelection
                    ? `${a.label} (apenas trecho selecionado)`
                    : a.label
                }
                aria-label={a.label}
                aria-pressed={isActive}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyAlignment(a.id)}
                className={`h-8 w-8 rounded-lg border inline-flex items-center justify-center transition-colors cursor-pointer ${
                  isActive
                    ? selectionInfo.hasRangeSelection
                      ? 'bg-[#C9A961]/30 border-[#E5C17B]/70 text-[#FFF2D1]'
                      : 'bg-[#2D5A43] border-[#83B499]/50 text-white'
                    : selectionInfo.hasRangeSelection
                      ? 'bg-white/[0.06] border-[#C9A961]/35 text-[#E5C17B] hover:bg-[#C9A961]/20 hover:text-white'
                      : 'bg-white/[0.04] border-white/[0.1] text-[#98A89F] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
