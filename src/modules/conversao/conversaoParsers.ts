import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ConvertedPage,
  FloatingElement,
  INPUT_FORMAT_LABELS,
  MM_TO_PX,
  PageLayoutSettings,
  ParsedDocumentBundle,
  SupportedInputFormat,
  createConversaoId,
  createDefaultPageLayout,
  getEffectivePageDimensionsPx,
  mmToPx,
  stripFileExtension,
} from './conversaoTypes';
import { escapeConverterHtmlText, sanitizeConverterHtml } from './conversaoSanitizer';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const MAX_UPLOAD_BYTES = 35 * 1024 * 1024; // 35 MB safety guard
const MAX_XML_ENTRY_CHARS = 15_000_000;
const MAX_IMAGES_PER_DOC = 80;
const MAX_PDF_PAGES = 60;

// ── Unit & Utility Helpers ────────────────────────────────────────────────────

function parseCssLengthToMm(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  const m = clean.match(/^(-?\d+(?:\.\d+)?)\s*(mm|cm|in|pt|px|pc)?$/);
  if (!m) return null;
  const val = Number.parseFloat(m[1]);
  if (!Number.isFinite(val)) return null;
  const unit = m[2] || 'px';
  switch (unit) {
    case 'mm':
      return val;
    case 'cm':
      return val * 10;
    case 'in':
      return val * 25.4;
    case 'pt':
      return (val * 25.4) / 72;
    case 'pc':
      return (val * 25.4) / 6;
    case 'px':
      return val / MM_TO_PX;
    default:
      return null;
  }
}

function parseCssLengthToPx(raw: string | null | undefined): number | null {
  const mm = parseCssLengthToMm(raw);
  if (mm === null) return null;
  return Math.round(mm * MM_TO_PX);
}

function twipsToMm(twips: number): number {
  return Math.round((twips / 1440) * 25.4 * 10) / 10;
}

function emuToPx(emu: number): number {
  return Math.round((emu / 914400) * 96);
}

function guessImageMime(pathOrName: string): string | null {
  const lower = pathOrName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return null;
}

async function zipEntryToSafeImageDataUrl(
  zip: JSZip,
  entryPath: string
): Promise<string | null> {
  const normalized = entryPath.replace(/^\.?\//, '');
  const entry =
    zip.file(normalized) ||
    zip.file(decodeURIComponent(normalized)) ||
    Object.values(zip.files).find(
      (f) => !f.dir && f.name.toLowerCase() === normalized.toLowerCase()
    );
  if (!entry) return null;
  const mime = guessImageMime(entry.name);
  if (!mime) return null;
  const b64 = await entry.async('base64');
  if (!b64 || b64.length > 8_000_000) return null;
  return `data:${mime};base64,${b64}`;
}

async function readZipXmlText(zip: JSZip, entryName: string): Promise<string | null> {
  const file = zip.file(entryName);
  if (!file) return null;
  const text = await file.async('string');
  if (text.length > MAX_XML_ENTRY_CHARS) {
    throw new Error(`O arquivo XML interno (${entryName}) excede o limite de segurança.`);
  }
  return text;
}

function countStatsFromPages(pages: ConvertedPage[]): {
  wordCount: number;
  tableCount: number;
  imageCount: number;
} {
  let wordCount = 0;
  let tableCount = 0;
  let imageCount = 0;

  for (const page of pages) {
    imageCount += page.floatingElements.filter((el) => el.kind === 'image').length;
    if (typeof DOMParser !== 'undefined') {
      const doc = new DOMParser().parseFromString(page.html || '', 'text/html');
      const text = (doc.body.textContent || '').trim();
      if (text) {
        wordCount += text.split(/\s+/).filter(Boolean).length;
      }
      tableCount += doc.body.querySelectorAll('table').length;
      imageCount += doc.body.querySelectorAll('img').length;
    } else {
      const stripped = (page.html || '').replace(/<[^>]+>/g, ' ').trim();
      if (stripped) wordCount += stripped.split(/\s+/).filter(Boolean).length;
    }
    for (const el of page.floatingElements) {
      if (el.kind === 'textbox' && el.textHtml) {
        const plain = el.textHtml.replace(/<[^>]+>/g, ' ').trim();
        if (plain) wordCount += plain.split(/\s+/).filter(Boolean).length;
      }
    }
  }

  return { wordCount, tableCount, imageCount };
}

function buildLayoutSummary(layout: PageLayoutSettings): string {
  const orientLabel = layout.orientation === 'landscape' ? 'Paisagem' : 'Retrato';
  const isA4 =
    Math.abs(Math.min(layout.widthMm, layout.heightMm) - 210) <= 2 &&
    Math.abs(Math.max(layout.widthMm, layout.heightMm) - 297) <= 2;
  const isLetter =
    Math.abs(Math.min(layout.widthMm, layout.heightMm) - 216) <= 2 &&
    Math.abs(Math.max(layout.widthMm, layout.heightMm) - 279) <= 2;
  const sizeLabel = isA4
    ? 'A4'
    : isLetter
      ? 'Carta'
      : `${Math.round(layout.widthMm)}×${Math.round(layout.heightMm)} mm`;
  return `${sizeLabel} ${orientLabel} • Margens ${Math.round(layout.marginTopMm)}/${Math.round(layout.marginRightMm)}/${Math.round(layout.marginBottomMm)}/${Math.round(layout.marginLeftMm)} mm`;
}

export function detectInputFormat(file: File): SupportedInputFormat {
  const name = file.name.toLowerCase();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  const mime = (file.type || '').toLowerCase();

  if (ext === 'odt' || mime.includes('opendocument.text')) return 'odt';
  if (ext === 'ods' || mime.includes('opendocument.spreadsheet')) return 'ods';
  if (ext === 'odp' || mime.includes('opendocument.presentation')) return 'odp';
  if (ext === 'docx' || mime.includes('wordprocessingml')) return 'docx';
  if (ext === 'doc' || mime === 'application/msword') return 'doc';
  if (ext === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (ext === 'xlsx' || ext === 'xls' || mime.includes('spreadsheetml') || mime.includes('ms-excel'))
    return 'xlsx';
  if (ext === 'csv' || mime === 'text/csv') return 'csv';
  if (ext === 'pptx' || mime.includes('presentationml')) return 'pptx';
  if (ext === 'rtf' || mime.includes('rtf')) return 'rtf';
  if (ext === 'html' || ext === 'htm' || mime === 'text/html') return 'html';
  if (ext === 'md' || ext === 'markdown' || mime === 'text/markdown') return 'md';
  if (ext === 'txt' || mime === 'text/plain') return 'txt';
  if (ext === 'png' || mime === 'image/png') return 'png';
  if (ext === 'jpg' || ext === 'jpeg' || mime === 'image/jpeg') return 'jpg';
  if (ext === 'webp' || mime === 'image/webp') return 'webp';
  if (ext === 'gif' || mime === 'image/gif') return 'gif';
  if (ext === 'bmp' || mime === 'image/bmp') return 'bmp';
  return 'unknown';
}

// ── 0. Exact DOM Auto-Paginator (prevents clipped overflow on multi-page docs) ─

export function autoPaginatePages(
  pages: ConvertedPage[],
  layout: PageLayoutSettings
): ConvertedPage[] {
  if (typeof document === 'undefined' || pages.length === 0) return pages;

  const { widthPx, heightPx } = getEffectivePageDimensionsPx(layout);
  const padTop = mmToPx(layout.marginTopMm);
  const padRight = mmToPx(layout.marginRightMm);
  const padBottom = mmToPx(layout.marginBottomMm);
  const padLeft = mmToPx(layout.marginLeftMm);
  const borderPadPx = layout.pageBorderPaddingMm ? mmToPx(layout.pageBorderPaddingMm) : 0;

  const innerWidthPx = Math.max(160, widthPx - padLeft - padRight - borderPadPx * 2);
  const innerHeightPx = Math.max(180, heightPx - padTop - padBottom - borderPadPx * 2);

  const probe = document.createElement('div');
  probe.className = 'conv-editor';
  probe.style.position = 'fixed';
  probe.style.left = '-99999px';
  probe.style.top = '0';
  probe.style.width = `${innerWidthPx}px`;
  probe.style.fontFamily = `${layout.defaultFontFamily}, Arial, sans-serif`;
  probe.style.fontSize = layout.defaultFontSizePt;
  probe.style.lineHeight = layout.defaultLineHeight;
  probe.style.color = '#111111';
  probe.style.boxSizing = 'border-box';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  document.body.appendChild(probe);

  const measureBlockHeight = (el: HTMLElement): number => {
    probe.innerHTML = '';
    const clone = el.cloneNode(true) as HTMLElement;
    probe.appendChild(clone);
    const rect = clone.getBoundingClientRect();
    const cs = window.getComputedStyle(clone);
    const mt = parseFloat(cs.marginTop || '0') || 0;
    const mb = parseFloat(cs.marginBottom || '0') || 0;
    return rect.height + mt + mb;
  };

  const resultPages: ConvertedPage[] = [];

  try {
    for (const srcPage of pages) {
      // Skip auto-splitting pages that carry a full-page scanned background snapshot
      if (srcPage.showBackground && srcPage.backgroundImageUrl) {
        resultPages.push(srcPage);
        continue;
      }

      const cleanHtml = sanitizeConverterHtml(srcPage.html || '<p><br></p>');
      probe.innerHTML = cleanHtml;
      if (probe.scrollHeight <= innerHeightPx + 10) {
        resultPages.push({ ...srcPage, html: cleanHtml });
        continue;
      }

      // Split overflowing blocks across pages cleanly
      const children = Array.from(probe.children) as HTMLElement[];
      if (children.length === 0) {
        resultPages.push({ ...srcPage, html: cleanHtml });
        continue;
      }

      let currentBlocks: string[] = [];
      let currentHeight = 0;
      let isFirstChunk = true;

      const flushChunk = () => {
        resultPages.push({
          id: isFirstChunk ? srcPage.id : createConversaoId('pg'),
          pageNumber: resultPages.length + 1,
          html: sanitizeConverterHtml(currentBlocks.join('') || '<p><br></p>'),
          floatingElements: isFirstChunk ? srcPage.floatingElements : [],
          headerHtml: srcPage.headerHtml,
          footerHtml: srcPage.footerHtml,
        });
        currentBlocks = [];
        currentHeight = 0;
        isFirstChunk = false;
      };

      const pushTableWithRowSplit = (tblEl: HTMLElement) => {
        const colgroup = tblEl.querySelector(':scope > colgroup')?.outerHTML || '';
        const tblStyle = tblEl.getAttribute('style') || '';
        const thead = tblEl.querySelector(':scope > thead');
        const theadHtml = thead ? thead.outerHTML : '';
        const bodyRows = Array.from(
          tblEl.querySelectorAll(':scope > tbody > tr, :scope > tr')
        ) as HTMLElement[];

        if (bodyRows.length <= 1) {
          const h = measureBlockHeight(tblEl);
          if (currentBlocks.length > 0 && currentHeight + h > innerHeightPx + 4) {
            flushChunk();
          }
          currentBlocks.push(tblEl.outerHTML);
          currentHeight += h;
          return;
        }

        const firstRowHasTh =
          !theadHtml &&
          bodyRows[0] &&
          Array.from(bodyRows[0].children).every((c) => c.tagName.toUpperCase() === 'TH');
        const repeatedHeaderRowHtml = firstRowHasTh ? bodyRows[0].outerHTML : '';

        let pendingRows: string[] = [];
        const wrapRows = (rows: string[]) =>
          `<table${tblStyle ? ` style="${tblStyle}"` : ''}>${colgroup}${theadHtml}<tbody>${rows.join('')}</tbody></table>`;

        for (let rIdx = 0; rIdx < bodyRows.length; rIdx++) {
          const rowEl = bodyRows[rIdx];
          const rowOuter = rowEl.outerHTML;
          const candidateRows = [...pendingRows, rowOuter];
          probe.innerHTML = wrapRows(candidateRows);
          const candidateHeight = probe.scrollHeight;

          if (
            currentHeight + candidateHeight > innerHeightPx + 4 &&
            (pendingRows.length > 0 || currentBlocks.length > 0)
          ) {
            if (pendingRows.length > 0) {
              currentBlocks.push(wrapRows(pendingRows));
              pendingRows = [];
            }
            flushChunk();
            if (repeatedHeaderRowHtml && rIdx > 0) {
              pendingRows.push(repeatedHeaderRowHtml);
            }
            pendingRows.push(rowOuter);
          } else {
            pendingRows.push(rowOuter);
          }
        }

        if (pendingRows.length > 0) {
          const finalTbl = wrapRows(pendingRows);
          probe.innerHTML = finalTbl;
          currentBlocks.push(finalTbl);
          currentHeight += probe.scrollHeight;
        }
      };

      for (const child of children) {
        const tag = child.tagName.toUpperCase();
        const blockH = measureBlockHeight(child);

        if (tag === 'TABLE' && blockH > innerHeightPx - currentHeight && blockH > innerHeightPx * 0.45) {
          pushTableWithRowSplit(child);
          continue;
        }

        if (currentBlocks.length > 0 && currentHeight + blockH > innerHeightPx + 4) {
          flushChunk();
        }
        currentBlocks.push(child.outerHTML);
        currentHeight += blockH;
      }

      if (currentBlocks.length > 0 || isFirstChunk) {
        flushChunk();
      }
    }
  } finally {
    document.body.removeChild(probe);
  }

  return resultPages.map((p, idx) => ({ ...p, pageNumber: idx + 1 }));
}

// ── 1. LibreOffice Writer (.odt) High-Fidelity Native Parser ─────────────────

interface OdtStyleDef {
  parentName?: string;
  family?: string;
  masterPageName?: string;
  textCss: Record<string, string>;
  fontSizePct?: number;
  paraCss: Record<string, string>;
  tableCss: Record<string, string>;
  tableAlign?: string;
  colWidth?: string;
  relColWidth?: number;
  rowHeight?: string;
  cellCss: Record<string, string>;
  graphicAlign?: 'left' | 'center' | 'right';
  graphicHPos?: string;
  graphicHRel?: string;
  graphicVPos?: string;
  graphicVRel?: string;
  graphicWrap?: string;
  graphicRunThrough?: string;
  graphicFillColor?: string;
  graphicStrokeColor?: string;
  graphicBorder?: string;
  graphicPadding?: string;
  graphicOpacity?: number;
  graphicMarginLeft?: string;
  graphicMarginRight?: string;
  graphicMarginTop?: string;
  graphicMarginBottom?: string;
  breakBeforePage?: boolean;
  breakAfterPage?: boolean;
}

function attrLocal(el: Element, localName: string): string | null {
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    if (a.localName === localName || a.name.endsWith(`:${localName}`)) {
      return a.value;
    }
  }
  return null;
}

function childElementsByLocal(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const n = parent.childNodes[i];
    if (n.nodeType === Node.ELEMENT_NODE) {
      const el = n as Element;
      if (el.localName === localName) out.push(el);
    }
  }
  return out;
}

function firstDescendantByLocal(parent: Document | Element, localName: string): Element | null {
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    if (all[i].localName === localName) return all[i];
  }
  return null;
}

function cssRecordToString(rec: Record<string, string>): string {
  return Object.entries(rec)
    .filter(([, v]) => Boolean(v && v.trim()))
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
}

function normalizeOdtBorder(raw: string | null): string | null {
  if (!raw) return null;
  const clean = raw.trim();
  if (!clean) return null;
  if (clean.toLowerCase() === 'none') return 'none';
  // LibreOffice uses hairline widths like "0.06pt solid #000000" or "0.002cm solid #000000"
  // which browsers round down to 0px unless snapped to at least 1px.
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    const widthMm = parseCssLengthToMm(parts[0]);
    if (widthMm !== null) {
      const px = widthMm * MM_TO_PX;
      const snappedWidth = px > 0 && px < 1 ? '1px' : `${Math.round(px * 10) / 10}px`;
      return [snappedWidth, ...parts.slice(1)].join(' ');
    }
  }
  return clean;
}

function parseOdtFontFaces(xmlDoc: Document | null, fontMap: Map<string, string>): void {
  if (!xmlDoc) return;
  const all = xmlDoc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName !== 'font-face') continue;
    const name = attrLocal(el, 'name');
    const fam = attrLocal(el, 'font-family');
    if (name && fam) {
      fontMap.set(name, fam.replace(/^['"]|['"]$/g, '').trim());
    }
  }
}

function parseOdtListStyles(xmlDoc: Document | null, listOrderedMap: Map<string, boolean>): void {
  if (!xmlDoc) return;
  const all = xmlDoc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName !== 'list-style') continue;
    const name = attrLocal(el, 'name');
    if (!name) continue;
    const hasNumber = firstDescendantByLocal(el, 'list-level-style-number') !== null;
    listOrderedMap.set(name, hasNumber);
  }
}

function odtStyleKey(family: string, name: string): string {
  return family ? `${family}:${name}` : name;
}

function parseOdtStylesXml(
  xmlDoc: Document | null,
  map: Map<string, OdtStyleDef>,
  fontMap: Map<string, string>
): void {
  if (!xmlDoc) return;
  const all = xmlDoc.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (el.localName !== 'style' && el.localName !== 'default-style') continue;
    const family = attrLocal(el, 'family') || '';
    const isDefault = el.localName === 'default-style';
    const rawName = isDefault ? '__default__' : attrLocal(el, 'name') || '';
    if (!rawName) continue;

    const key = odtStyleKey(family, rawName);
    const parentRaw = attrLocal(el, 'parent-style-name');
    const def: OdtStyleDef = map.get(key) || {
      family,
      parentName: isDefault
        ? undefined
        : parentRaw || (family ? '__default__' : undefined),
      textCss: {},
      paraCss: {},
      tableCss: {},
      cellCss: {},
    };
    if (parentRaw) {
      def.parentName = parentRaw;
    }
    const masterPage = attrLocal(el, 'master-page-name');
    if (masterPage) {
      def.masterPageName = masterPage;
    }

    const textProps = childElementsByLocal(el, 'text-properties')[0];
    if (textProps) {
      const rawFontName = attrLocal(textProps, 'font-name');
      const rawFontFamily = attrLocal(textProps, 'font-family');
      const resolvedFont =
        (rawFontName && fontMap.get(rawFontName)) ||
        rawFontFamily ||
        rawFontName;
      if (resolvedFont) {
        def.textCss['font-family'] = resolvedFont.replace(/^['"]|['"]$/g, '').trim();
      }

      const fontSize = attrLocal(textProps, 'font-size');
      if (fontSize) {
        const pctMatch = fontSize.trim().match(/^(\d+(?:\.\d+)?)%$/);
        if (pctMatch) {
          def.fontSizePct = parseFloat(pctMatch[1]) / 100;
        } else {
          def.textCss['font-size'] = fontSize;
        }
      }
      const fontWeight = attrLocal(textProps, 'font-weight');
      if (fontWeight) def.textCss['font-weight'] = fontWeight;
      const fontStyle = attrLocal(textProps, 'font-style');
      if (fontStyle) def.textCss['font-style'] = fontStyle;
      const color = attrLocal(textProps, 'color');
      if (color && color !== 'transparent') def.textCss['color'] = color;
      const bg = attrLocal(textProps, 'background-color');
      if (bg && bg !== 'transparent') def.textCss['background-color'] = bg;

      const underline = attrLocal(textProps, 'text-underline-style');
      const strike = attrLocal(textProps, 'text-line-through-style');
      const decs: string[] = [];
      if (underline && underline !== 'none') decs.push('underline');
      if (strike && strike !== 'none') decs.push('line-through');
      if (decs.length > 0) def.textCss['text-decoration'] = decs.join(' ');
      else if (underline === 'none' || strike === 'none') def.textCss['text-decoration'] = 'none';

      const transform = attrLocal(textProps, 'text-transform');
      if (transform && transform !== 'none') def.textCss['text-transform'] = transform;
      const letterSpacing = attrLocal(textProps, 'letter-spacing');
      if (letterSpacing && letterSpacing !== 'normal') {
        def.textCss['letter-spacing'] = letterSpacing;
      }
      const textPos = attrLocal(textProps, 'text-position');
      if (textPos) {
        const lowerPos = textPos.toLowerCase();
        if (lowerPos.startsWith('super') || /^\+?\d/.test(lowerPos)) {
          def.textCss['vertical-align'] = 'super';
          def.textCss['font-size'] = def.textCss['font-size'] || '0.72em';
        } else if (lowerPos.startsWith('sub') || /^-\d/.test(lowerPos)) {
          def.textCss['vertical-align'] = 'sub';
          def.textCss['font-size'] = def.textCss['font-size'] || '0.72em';
        }
      }
    }

    const paraProps = childElementsByLocal(el, 'paragraph-properties')[0];
    if (paraProps) {
      const align = attrLocal(paraProps, 'text-align');
      if (align) {
        const mapped =
          align === 'start'
            ? 'left'
            : align === 'end'
              ? 'right'
              : align === 'justify'
                ? 'justify'
                : align;
        def.paraCss['text-align'] = mapped;
      }
      const mShorthand = attrLocal(paraProps, 'margin');
      if (mShorthand) def.paraCss['margin'] = mShorthand;
      const mt = attrLocal(paraProps, 'margin-top');
      if (mt !== null) def.paraCss['margin-top'] = mt;
      const mb = attrLocal(paraProps, 'margin-bottom');
      if (mb !== null) def.paraCss['margin-bottom'] = mb;
      const ml = attrLocal(paraProps, 'margin-left');
      if (ml !== null) def.paraCss['margin-left'] = ml;
      const mr = attrLocal(paraProps, 'margin-right');
      if (mr !== null) def.paraCss['margin-right'] = mr;
      const indent = attrLocal(paraProps, 'text-indent');
      if (indent !== null) def.paraCss['text-indent'] = indent;

      const lh = attrLocal(paraProps, 'line-height');
      if (lh && lh !== 'normal') {
        const pct = lh.trim().match(/^(\d+(?:\.\d+)?)%$/);
        if (pct) {
          // LibreOffice 100% single spacing ≈ CSS 1.18 line-height
          const factor = Math.max(0.85, Math.min(3.5, (parseFloat(pct[1]) / 100) * 1.15));
          def.paraCss['line-height'] = String(Math.round(factor * 100) / 100);
        } else {
          def.paraCss['line-height'] = lh;
        }
      }

      const bg = attrLocal(paraProps, 'background-color');
      if (bg && bg !== 'transparent') def.paraCss['background-color'] = bg;
      for (const side of ['border', 'border-top', 'border-right', 'border-bottom', 'border-left']) {
        const b = normalizeOdtBorder(attrLocal(paraProps, side));
        if (b) def.paraCss[side] = b;
      }
      for (const side of ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']) {
        const p = attrLocal(paraProps, side);
        if (p !== null) def.paraCss[side] = p;
      }
      if (attrLocal(paraProps, 'break-before') === 'page') def.breakBeforePage = true;
      if (attrLocal(paraProps, 'break-after') === 'page') def.breakAfterPage = true;
    }

    const tblProps = childElementsByLocal(el, 'table-properties')[0];
    if (tblProps) {
      const width = attrLocal(tblProps, 'width');
      const relWidth = attrLocal(tblProps, 'rel-width');
      if (width) def.tableCss['width'] = width;
      else if (relWidth) def.tableCss['width'] = relWidth;
      const align = attrLocal(tblProps, 'align');
      if (align) def.tableAlign = align;
      const mt = attrLocal(tblProps, 'margin-top');
      if (mt !== null) def.tableCss['margin-top'] = mt;
      const mb = attrLocal(tblProps, 'margin-bottom');
      if (mb !== null) def.tableCss['margin-bottom'] = mb;
      const ml = attrLocal(tblProps, 'margin-left');
      if (ml !== null) def.tableCss['margin-left'] = ml;
      const mr = attrLocal(tblProps, 'margin-right');
      if (mr !== null) def.tableCss['margin-right'] = mr;
      const bg = attrLocal(tblProps, 'background-color');
      if (bg && bg !== 'transparent') def.tableCss['background-color'] = bg;
    }

    const colProps = childElementsByLocal(el, 'table-column-properties')[0];
    if (colProps) {
      const cw = attrLocal(colProps, 'column-width');
      if (cw) def.colWidth = cw;
      const rcw = attrLocal(colProps, 'rel-column-width');
      if (rcw) {
        const num = parseFloat(rcw.replace('*', ''));
        if (Number.isFinite(num) && num > 0) def.relColWidth = num;
      }
    }

    const rowProps = childElementsByLocal(el, 'table-row-properties')[0];
    if (rowProps) {
      const rh = attrLocal(rowProps, 'row-height') || attrLocal(rowProps, 'min-row-height');
      if (rh) def.rowHeight = rh;
      if (attrLocal(rowProps, 'break-before') === 'page') def.breakBeforePage = true;
      if (attrLocal(rowProps, 'break-after') === 'page') def.breakAfterPage = true;
    }

    const cellProps = childElementsByLocal(el, 'table-cell-properties')[0];
    if (cellProps) {
      for (const side of ['border', 'border-top', 'border-right', 'border-bottom', 'border-left']) {
        const b = normalizeOdtBorder(attrLocal(cellProps, side));
        if (b) def.cellCss[side] = b;
      }
      const bg = attrLocal(cellProps, 'background-color');
      if (bg && bg !== 'transparent') def.cellCss['background-color'] = bg;
      for (const side of ['padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left']) {
        const pad = attrLocal(cellProps, side);
        if (pad !== null) def.cellCss[side] = pad;
      }
      const va = attrLocal(cellProps, 'vertical-align');
      if (va) {
        def.cellCss['vertical-align'] = va === 'automatic' ? 'top' : va;
      }
    }

    const graphicProps = childElementsByLocal(el, 'graphic-properties')[0];
    if (graphicProps) {
      const hpos = attrLocal(graphicProps, 'horizontal-pos');
      if (hpos) {
        def.graphicHPos = hpos;
        if (hpos === 'center') def.graphicAlign = 'center';
        else if (hpos === 'right' || hpos === 'outside') def.graphicAlign = 'right';
        else if (hpos === 'left' || hpos === 'inside') def.graphicAlign = 'left';
      }
      const hrel = attrLocal(graphicProps, 'horizontal-rel');
      if (hrel) def.graphicHRel = hrel;
      const vpos = attrLocal(graphicProps, 'vertical-pos');
      if (vpos) def.graphicVPos = vpos;
      const vrel = attrLocal(graphicProps, 'vertical-rel');
      if (vrel) def.graphicVRel = vrel;
      const wrap = attrLocal(graphicProps, 'wrap');
      if (wrap) def.graphicWrap = wrap;
      const runThrough = attrLocal(graphicProps, 'run-through');
      if (runThrough) def.graphicRunThrough = runThrough;

      const fill = attrLocal(graphicProps, 'fill');
      const fillColor = attrLocal(graphicProps, 'fill-color') || attrLocal(graphicProps, 'background-color');
      if (fill === 'none') {
        def.graphicFillColor = 'transparent';
      } else if (fillColor && fillColor !== 'transparent') {
        def.graphicFillColor = fillColor;
      }

      const stroke = attrLocal(graphicProps, 'stroke');
      const strokeColor = attrLocal(graphicProps, 'stroke-color');
      if (stroke === 'none') {
        def.graphicStrokeColor = 'transparent';
      } else if (strokeColor) {
        def.graphicStrokeColor = strokeColor;
      }
      const gBorder = normalizeOdtBorder(attrLocal(graphicProps, 'border'));
      if (gBorder) def.graphicBorder = gBorder;
      const gPad = attrLocal(graphicProps, 'padding');
      if (gPad) def.graphicPadding = gPad;

      const opacityRaw = attrLocal(graphicProps, 'opacity') || attrLocal(graphicProps, 'image-opacity');
      if (opacityRaw) {
        const pct = opacityRaw.trim().match(/^(\d+(?:\.\d+)?)%$/);
        if (pct) {
          def.graphicOpacity = Math.max(0.05, Math.min(1, parseFloat(pct[1]) / 100));
        }
      }
      const gml = attrLocal(graphicProps, 'margin-left');
      if (gml) def.graphicMarginLeft = gml;
      const gmr = attrLocal(graphicProps, 'margin-right');
      if (gmr) def.graphicMarginRight = gmr;
      const gmt = attrLocal(graphicProps, 'margin-top');
      if (gmt) def.graphicMarginTop = gmt;
      const gmb = attrLocal(graphicProps, 'margin-bottom');
      if (gmb) def.graphicMarginBottom = gmb;
    }

    map.set(key, def);
    // Keep bare fallback when not conflicting
    if (!isDefault && !map.has(rawName)) {
      map.set(rawName, def);
    }
  }
}

function resolveOdtStyle(
  name: string | null,
  family: string,
  map: Map<string, OdtStyleDef>,
  depth = 0
): OdtStyleDef {
  const empty: OdtStyleDef = { textCss: {}, paraCss: {}, tableCss: {}, cellCss: {} };
  if (!name || depth > 10) return empty;
  const current = map.get(odtStyleKey(family, name)) || map.get(name);
  if (!current) {
    if (name !== '__default__' && family) {
      return resolveOdtStyle('__default__', family, map, depth + 1);
    }
    return empty;
  }
  const parent = current.parentName
    ? resolveOdtStyle(current.parentName, current.family || family, map, depth + 1)
    : empty;

  const mergedTextCss: Record<string, string> = { ...parent.textCss, ...current.textCss };
  // Resolve relative percentage font-size against parent font-size
  if (current.fontSizePct && !current.textCss['font-size']) {
    const parentSize = parent.textCss['font-size'] || '12pt';
    const m = parentSize.match(/^(\d+(?:\.\d+)?)(pt|px|mm|cm)$/i);
    if (m) {
      const computed = Math.round(parseFloat(m[1]) * current.fontSizePct * 10) / 10;
      mergedTextCss['font-size'] = `${computed}${m[2]}`;
    }
  }

  return {
    family: current.family || parent.family,
    masterPageName: current.masterPageName || parent.masterPageName,
    textCss: mergedTextCss,
    paraCss: { ...parent.paraCss, ...current.paraCss },
    tableCss: { ...parent.tableCss, ...current.tableCss },
    tableAlign: current.tableAlign || parent.tableAlign,
    colWidth: current.colWidth || parent.colWidth,
    relColWidth: current.relColWidth ?? parent.relColWidth,
    rowHeight: current.rowHeight || parent.rowHeight,
    cellCss: { ...parent.cellCss, ...current.cellCss },
    graphicAlign: current.graphicAlign || parent.graphicAlign,
    graphicHPos: current.graphicHPos || parent.graphicHPos,
    graphicHRel: current.graphicHRel || parent.graphicHRel,
    graphicVPos: current.graphicVPos || parent.graphicVPos,
    graphicVRel: current.graphicVRel || parent.graphicVRel,
    graphicWrap: current.graphicWrap || parent.graphicWrap,
    graphicRunThrough: current.graphicRunThrough || parent.graphicRunThrough,
    graphicFillColor: current.graphicFillColor || parent.graphicFillColor,
    graphicStrokeColor: current.graphicStrokeColor || parent.graphicStrokeColor,
    graphicBorder: current.graphicBorder || parent.graphicBorder,
    graphicPadding: current.graphicPadding || parent.graphicPadding,
    graphicOpacity: current.graphicOpacity ?? parent.graphicOpacity,
    graphicMarginLeft: current.graphicMarginLeft || parent.graphicMarginLeft,
    graphicMarginRight: current.graphicMarginRight || parent.graphicMarginRight,
    graphicMarginTop: current.graphicMarginTop || parent.graphicMarginTop,
    graphicMarginBottom: current.graphicMarginBottom || parent.graphicMarginBottom,
    breakBeforePage: Boolean(current.breakBeforePage),
    breakAfterPage: Boolean(current.breakAfterPage),
  };
}

async function parseOdtFile(file: File): Promise<ParsedDocumentBundle> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const contentStr = await readZipXmlText(zip, 'content.xml');
  if (!contentStr) {
    throw new Error('Arquivo .odt inválido ou corrompido (content.xml ausente).');
  }
  const stylesStr = await readZipXmlText(zip, 'styles.xml');

  const parser = new DOMParser();
  const contentDoc = parser.parseFromString(contentStr, 'application/xml');
  const stylesDoc = stylesStr ? parser.parseFromString(stylesStr, 'application/xml') : null;

  // Preload all embedded Pictures/* (and any image paths) safely first so page backgrounds can resolve too
  const imageCache = new Map<string, string>();
  let loadedImgCount = 0;
  for (const name of Object.keys(zip.files)) {
    if (loadedImgCount >= MAX_IMAGES_PER_DOC) break;
    if (!zip.files[name].dir && guessImageMime(name)) {
      const dataUrl = await zipEntryToSafeImageDataUrl(zip, name);
      if (dataUrl) {
        imageCache.set(name, dataUrl);
        imageCache.set(name.toLowerCase(), dataUrl);
        loadedImgCount++;
      }
    }
  }

  const resolveImageHref = (href: string | null): string | null => {
    if (!href) return null;
    const clean = href.replace(/^\.?\//, '');
    return imageCache.get(clean) || imageCache.get(clean.toLowerCase()) || null;
  };

  const layout = createDefaultPageLayout();
  layout.defaultFontFamily = 'Liberation Serif';
  layout.defaultFontSizePt = '12pt';
  layout.defaultLineHeight = '1.18';

  // Resolve active Master Page ("Standard" or first master page) -> exact Page Layout
  let activeMasterPage: Element | null = null;
  let pageLayoutProps: Element | null = null;

  if (stylesDoc) {
    const allStylesNodes = stylesDoc.getElementsByTagName('*');
    const masterPages: Element[] = [];
    const pageLayouts = new Map<string, Element>();
    for (let i = 0; i < allStylesNodes.length; i++) {
      const n = allStylesNodes[i];
      if (n.localName === 'master-page') masterPages.push(n);
      if (n.localName === 'page-layout') {
        const plName = attrLocal(n, 'name');
        if (plName) pageLayouts.set(plName, n);
      }
    }
    activeMasterPage =
      masterPages.find((mp) => attrLocal(mp, 'name') === 'Standard') || masterPages[0] || null;
    const targetPlName = activeMasterPage ? attrLocal(activeMasterPage, 'page-layout-name') : null;
    const matchedPl = (targetPlName && pageLayouts.get(targetPlName)) || null;
    pageLayoutProps =
      (matchedPl && childElementsByLocal(matchedPl, 'page-layout-properties')[0]) ||
      firstDescendantByLocal(stylesDoc, 'page-layout-properties');
  }
  if (!pageLayoutProps) {
    pageLayoutProps = firstDescendantByLocal(contentDoc, 'page-layout-properties');
  }

  if (pageLayoutProps) {
    const pw = parseCssLengthToMm(attrLocal(pageLayoutProps, 'page-width'));
    const ph = parseCssLengthToMm(attrLocal(pageLayoutProps, 'page-height'));
    if (pw && pw > 60 && pw < 600) layout.widthMm = Math.round(pw * 10) / 10;
    if (ph && ph > 60 && ph < 600) layout.heightMm = Math.round(ph * 10) / 10;
    const orient = attrLocal(pageLayoutProps, 'print-orientation');
    if (orient === 'landscape' || (pw && ph && pw > ph)) {
      layout.orientation = 'landscape';
    }
    const mt = parseCssLengthToMm(attrLocal(pageLayoutProps, 'margin-top'));
    const mr = parseCssLengthToMm(attrLocal(pageLayoutProps, 'margin-right'));
    const mb = parseCssLengthToMm(attrLocal(pageLayoutProps, 'margin-bottom'));
    const ml = parseCssLengthToMm(attrLocal(pageLayoutProps, 'margin-left'));
    if (mt !== null && mt >= 0 && mt <= 80) layout.marginTopMm = Math.round(mt * 10) / 10;
    if (mr !== null && mr >= 0 && mr <= 80) layout.marginRightMm = Math.round(mr * 10) / 10;
    if (mb !== null && mb >= 0 && mb <= 80) layout.marginBottomMm = Math.round(mb * 10) / 10;
    if (ml !== null && ml >= 0 && ml <= 80) layout.marginLeftMm = Math.round(ml * 10) / 10;

    // Extract page-level background color, page background image, and page borders
    const pageBg = attrLocal(pageLayoutProps, 'background-color');
    if (pageBg && pageBg !== 'transparent') {
      layout.pageBackgroundColor = pageBg;
    }
    const bgImgEl = childElementsByLocal(pageLayoutProps, 'background-image')[0];
    if (bgImgEl) {
      const bgImgUrl = resolveImageHref(attrLocal(bgImgEl, 'href'));
      if (bgImgUrl) layout.pageBackgroundImageUrl = bgImgUrl;
    }
    const bAll = normalizeOdtBorder(attrLocal(pageLayoutProps, 'border'));
    const bTop = normalizeOdtBorder(attrLocal(pageLayoutProps, 'border-top')) || bAll;
    const bRight = normalizeOdtBorder(attrLocal(pageLayoutProps, 'border-right')) || bAll;
    const bBottom = normalizeOdtBorder(attrLocal(pageLayoutProps, 'border-bottom')) || bAll;
    const bLeft = normalizeOdtBorder(attrLocal(pageLayoutProps, 'border-left')) || bAll;
    if (bTop && bTop !== 'none') layout.pageBorderTop = bTop;
    if (bRight && bRight !== 'none') layout.pageBorderRight = bRight;
    if (bBottom && bBottom !== 'none') layout.pageBorderBottom = bBottom;
    if (bLeft && bLeft !== 'none') layout.pageBorderLeft = bLeft;
    const bPad = parseCssLengthToMm(attrLocal(pageLayoutProps, 'padding'));
    if (bPad !== null && bPad >= 0 && bPad <= 30) {
      layout.pageBorderPaddingMm = Math.round(bPad * 10) / 10;
    }
  }

  // Parse font-face declarations, list styles, and family-scoped styles
  const fontFaceMap = new Map<string, string>();
  parseOdtFontFaces(stylesDoc, fontFaceMap);
  parseOdtFontFaces(contentDoc, fontFaceMap);

  const listOrderedMap = new Map<string, boolean>();
  parseOdtListStyles(stylesDoc, listOrderedMap);
  parseOdtListStyles(contentDoc, listOrderedMap);

  const styleMap = new Map<string, OdtStyleDef>();
  parseOdtStylesXml(stylesDoc, styleMap, fontFaceMap);
  parseOdtStylesXml(contentDoc, styleMap, fontFaceMap);

  const defaultPara = resolveOdtStyle('Standard', 'paragraph', styleMap);
  const rootDefaultPara = resolveOdtStyle('__default__', 'paragraph', styleMap);
  const chosenFont = defaultPara.textCss['font-family'] || rootDefaultPara.textCss['font-family'];
  const chosenSize = defaultPara.textCss['font-size'] || rootDefaultPara.textCss['font-size'];
  const chosenLh = defaultPara.paraCss['line-height'] || rootDefaultPara.paraCss['line-height'];
  if (chosenFont) {
    layout.defaultFontFamily = chosenFont.split(',')[0].replace(/^['"]|['"]$/g, '').trim();
  }
  if (chosenSize && /pt$/i.test(chosenSize)) {
    layout.defaultFontSizePt = chosenSize;
  }
  if (chosenLh && /^\d+(?:\.\d+)?$/.test(chosenLh)) {
    layout.defaultLineHeight = chosenLh;
  }

  const pageDimsPx = getEffectivePageDimensionsPx(layout);
  const marginLeftPx = mmToPx(layout.marginLeftMm);
  const marginTopPx = mmToPx(layout.marginTopMm);
  const marginRightPx = mmToPx(layout.marginRightMm);
  const contentWidthPx = Math.max(120, pageDimsPx.widthPx - marginLeftPx - marginRightPx);

  const pagesData: { blocks: string[]; floating: FloatingElement[] }[] = [
    { blocks: [], floating: [] },
  ];

  const ensurePageAtIndex = (pageIndex: number): { blocks: string[]; floating: FloatingElement[] } => {
    const safeIdx = Math.max(0, Math.min(80, pageIndex));
    while (pagesData.length <= safeIdx) {
      pagesData.push({ blocks: [], floating: [] });
    }
    return pagesData[safeIdx];
  };

  const ensureNewPage = () => {
    const cur = pagesData[pagesData.length - 1];
    if (cur.blocks.length > 0 || cur.floating.length > 0) {
      pagesData.push({ blocks: [], floating: [] });
    }
  };

  const computeFramePositionPx = (
    el: Element,
    frameStyle: OdtStyleDef,
    wPx: number
  ): { xPx: number; yPx: number } => {
    const rawX = parseCssLengthToPx(attrLocal(el, 'x'));
    const rawY = parseCssLengthToPx(attrLocal(el, 'y'));
    const anchorType = attrLocal(el, 'anchor-type') || 'paragraph';
    const hRel = frameStyle.graphicHRel || (anchorType === 'page' ? 'page' : 'paragraph');
    const vRel = frameStyle.graphicVRel || (anchorType === 'page' ? 'page' : 'paragraph');
    const hPos = frameStyle.graphicHPos || 'from-left';

    const baseX = hRel === 'page' ? 0 : marginLeftPx;
    const areaW = hRel === 'page' ? pageDimsPx.widthPx : contentWidthPx;

    let xPx = rawX !== null ? baseX + rawX : baseX;
    if (hPos === 'center') {
      xPx = Math.round(baseX + (areaW - wPx) / 2);
    } else if (hPos === 'right' || hPos === 'outside') {
      xPx = Math.round(baseX + areaW - wPx);
    } else if (hPos === 'left' || hPos === 'inside') {
      xPx = baseX;
    }

    const baseY = vRel === 'page' ? 0 : marginTopPx;
    const yPx = rawY !== null ? baseY + rawY : baseY;
    return {
      xPx: Math.max(0, Math.min(pageDimsPx.widthPx - 16, xPx)),
      yPx: Math.max(0, Math.min(pageDimsPx.heightPx - 16, yPx)),
    };
  };

  const renderDrawingNode = (
    el: Element,
    currentFloating: FloatingElement[],
    inTableCell: boolean
  ): string => {
    const ln = el.localName;

    // Recurse into grouped shapes <draw:g>
    if (ln === 'g') {
      return Array.from(el.children)
        .map((ch) => renderDrawingNode(ch, currentFloating, inTableCell))
        .join('');
    }

    const frameStyle = resolveOdtStyle(
      attrLocal(el, 'style-name') || attrLocal(el, 'text-style-name'),
      'graphic',
      styleMap
    );
    const anchorType = attrLocal(el, 'anchor-type') || 'as-char';
    const anchorPageRaw = parseInt(attrLocal(el, 'anchor-page-number') || '0', 10);
    const targetFloating =
      anchorType === 'page' && anchorPageRaw >= 1
        ? ensurePageAtIndex(anchorPageRaw - 1).floating
        : currentFloating;

    const rawW = parseCssLengthToPx(attrLocal(el, 'width'));
    const rawH = parseCssLengthToPx(attrLocal(el, 'height'));
    const isBackground = frameStyle.graphicRunThrough === 'background';
    const isRunThrough = frameStyle.graphicWrap === 'run-through' || isBackground;
    const hasCoords = attrLocal(el, 'x') !== null || attrLocal(el, 'y') !== null;

    // Handle decorative shapes (<draw:rect>, <draw:custom-shape>, <draw:line>)
    if (ln === 'rect' || ln === 'custom-shape') {
      const innerParas = Array.from(el.children)
        .map((ch) => renderBlockElement(ch, targetFloating, true))
        .join('');
      const hasVisual =
        Boolean(innerParas.trim()) ||
        (frameStyle.graphicFillColor && frameStyle.graphicFillColor !== 'transparent') ||
        (frameStyle.graphicStrokeColor && frameStyle.graphicStrokeColor !== 'transparent');
      if (!hasVisual) return '';

      const wPx = Math.max(24, Math.min(pageDimsPx.widthPx, rawW || 180));
      const hPx = Math.max(16, Math.min(pageDimsPx.heightPx, rawH || 60));
      if (!inTableCell && (anchorType === 'page' || isRunThrough || hasCoords)) {
        const pos = computeFramePositionPx(el, frameStyle, wPx);
        targetFloating.push({
          id: createConversaoId('shp'),
          kind: 'textbox',
          xPx: pos.xPx,
          yPx: pos.yPx,
          widthPx: wPx,
          heightPx: hPx,
          rotationDeg: 0,
          opacity: frameStyle.graphicOpacity ?? 1,
          layer: isBackground ? 'behind' : 'front',
          textHtml: sanitizeConverterHtml(innerParas || '<p><br></p>'),
          bgColor: frameStyle.graphicFillColor || 'transparent',
          borderColor: frameStyle.graphicStrokeColor || 'transparent',
        });
        return '';
      }
      if (innerParas.trim()) {
        const boxCss: Record<string, string> = {};
        if (frameStyle.graphicFillColor && frameStyle.graphicFillColor !== 'transparent') {
          boxCss['background-color'] = frameStyle.graphicFillColor;
        }
        if (frameStyle.graphicStrokeColor && frameStyle.graphicStrokeColor !== 'transparent') {
          boxCss['border'] = `1px solid ${frameStyle.graphicStrokeColor}`;
        }
        if (frameStyle.graphicPadding) boxCss['padding'] = frameStyle.graphicPadding;
        return `<div style="${cssRecordToString(boxCss)}">${innerParas}</div>`;
      }
      return '';
    }

    if (ln !== 'frame') return '';

    // 1) Embedded image inside <draw:frame>
    const imgEl = firstDescendantByLocal(el, 'image');
    const src = imgEl ? resolveImageHref(attrLocal(imgEl, 'href')) : null;
    if (src) {
      const wPx = Math.max(16, Math.min(pageDimsPx.widthPx, rawW || 220));
      const hPx = Math.max(16, Math.min(pageDimsPx.heightPx, rawH || 160));
      const alt = attrLocal(el, 'name') || 'Imagem do documento';

      // Page-anchored, background watermarks, or run-through overlays -> FloatingElement
      if (anchorType === 'page' || (!inTableCell && isRunThrough)) {
        const pos = computeFramePositionPx(el, frameStyle, wPx);
        targetFloating.push({
          id: createConversaoId('img'),
          kind: 'image',
          xPx: pos.xPx,
          yPx: pos.yPx,
          widthPx: wPx,
          heightPx: hPx,
          rotationDeg: 0,
          opacity: frameStyle.graphicOpacity ?? 1,
          layer: isBackground ? 'behind' : 'front',
          src,
          alt,
          objectFit: 'contain',
          borderRadiusPx: 0,
        });
        return '';
      }

      // Paragraph/char anchored side-wrapped images (LibreOffice left/right wrap)
      const imgId = createConversaoId('inimg');
      if (
        !inTableCell &&
        anchorType !== 'as-char' &&
        (frameStyle.graphicWrap === 'right' ||
          frameStyle.graphicWrap === 'left' ||
          frameStyle.graphicWrap === 'parallel' ||
          frameStyle.graphicWrap === 'dynamic') &&
        (frameStyle.graphicAlign === 'left' || frameStyle.graphicAlign === 'right')
      ) {
        const floatSide = frameStyle.graphicAlign === 'right' ? 'right' : 'left';
        const mStyle =
          floatSide === 'left'
            ? `float:left;margin:0 ${frameStyle.graphicMarginRight || '10px'} ${frameStyle.graphicMarginBottom || '6px'} 0;`
            : `float:right;margin:0 0 ${frameStyle.graphicMarginBottom || '6px'} ${frameStyle.graphicMarginLeft || '10px'};`;
        return `<img data-conv-img-id="${imgId}" src="${src}" alt="${escapeConverterHtmlText(alt)}" width="${wPx}" height="${hPx}" style="${mStyle}width:${wPx}px;max-width:100%;height:auto;" />`;
      }

      // Inline or block-aligned image
      const alignCss =
        anchorType === 'as-char'
          ? 'display:inline-block;vertical-align:middle;'
          : frameStyle.graphicAlign === 'center'
            ? 'display:block;margin:2px auto;'
            : frameStyle.graphicAlign === 'right'
              ? 'display:block;margin:2px 0 2px auto;'
              : 'display:inline-block;vertical-align:middle;';
      return `<img data-conv-img-id="${imgId}" src="${src}" alt="${escapeConverterHtmlText(alt)}" width="${wPx}" height="${hPx}" style="${alignCss}width:${wPx}px;max-width:100%;height:auto;" />`;
    }

    // 2) Text-box inside <draw:frame>
    const tb = firstDescendantByLocal(el, 'text-box');
    if (tb) {
      const tbBlocks = Array.from(tb.children)
        .map((ch) => renderBlockElement(ch, targetFloating, true))
        .join('');
      const wPx = Math.max(48, Math.min(pageDimsPx.widthPx, rawW || 240));
      const hPx = Math.max(24, Math.min(pageDimsPx.heightPx, rawH || 80));

      if (!inTableCell && (anchorType === 'page' || isRunThrough || (anchorType !== 'as-char' && hasCoords))) {
        const pos = computeFramePositionPx(el, frameStyle, wPx);
        const borderColor =
          frameStyle.graphicBorder && frameStyle.graphicBorder !== 'none'
            ? frameStyle.graphicBorder.split(/\s+/).pop() || '#333333'
            : frameStyle.graphicStrokeColor || 'transparent';
        targetFloating.push({
          id: createConversaoId('tb'),
          kind: 'textbox',
          xPx: pos.xPx,
          yPx: pos.yPx,
          widthPx: wPx,
          heightPx: hPx,
          rotationDeg: 0,
          opacity: frameStyle.graphicOpacity ?? 1,
          layer: isBackground ? 'behind' : 'front',
          textHtml: sanitizeConverterHtml(tbBlocks || '<p><br></p>'),
          bgColor: frameStyle.graphicFillColor || 'transparent',
          borderColor,
        });
        return '';
      }

      const boxCss: Record<string, string> = {};
      if (frameStyle.graphicFillColor && frameStyle.graphicFillColor !== 'transparent') {
        boxCss['background-color'] = frameStyle.graphicFillColor;
      }
      if (frameStyle.graphicBorder && frameStyle.graphicBorder !== 'none') {
        boxCss['border'] = frameStyle.graphicBorder;
      }
      if (frameStyle.graphicPadding) boxCss['padding'] = frameStyle.graphicPadding;
      const styleStr = cssRecordToString(boxCss);
      return styleStr ? `<div style="${styleStr}">${tbBlocks}</div>` : tbBlocks;
    }

    return '';
  };

  const renderInlineNodes = (
    parent: Element,
    currentFloating: FloatingElement[],
    inTableCell: boolean
  ): { html: string; hasSoftPageBreak: boolean } => {
    let html = '';
    let hasSoftPageBreak = false;
    for (let i = 0; i < parent.childNodes.length; i++) {
      const node = parent.childNodes[i];
      if (node.nodeType === Node.TEXT_NODE) {
        html += escapeConverterHtmlText(node.textContent || '');
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        const ln = el.localName;
        if (ln === 'span') {
          const st = resolveOdtStyle(attrLocal(el, 'style-name'), 'text', styleMap);
          const css = cssRecordToString(st.textCss);
          const inner = renderInlineNodes(el, currentFloating, inTableCell);
          if (inner.hasSoftPageBreak) hasSoftPageBreak = true;
          html += css ? `<span style="${css}">${inner.html}</span>` : inner.html;
        } else if (ln === 's') {
          const count = Math.min(60, Math.max(1, parseInt(attrLocal(el, 'c') || '1', 10) || 1));
          html += '&nbsp;'.repeat(count);
        } else if (ln === 'tab') {
          html += '<span style="display:inline-block;width:32px;">&nbsp;</span>';
        } else if (ln === 'line-break') {
          html += '<br>';
        } else if (ln === 'soft-page-break') {
          hasSoftPageBreak = true;
        } else if (ln === 'a') {
          const inner = renderInlineNodes(el, currentFloating, inTableCell);
          if (inner.hasSoftPageBreak) hasSoftPageBreak = true;
          html += inner.html;
        } else if (ln === 'frame' || ln === 'g' || ln === 'rect' || ln === 'custom-shape') {
          html += renderDrawingNode(el, currentFloating, inTableCell);
        } else if (
          ln === 'bookmark' ||
          ln === 'bookmark-start' ||
          ln === 'bookmark-end' ||
          ln === 'reference-mark' ||
          ln === 'reference-mark-start' ||
          ln === 'reference-mark-end' ||
          ln === 'note'
        ) {
          // Skip invisible XML markers & footnote metadata blocks from inline flow
        } else {
          const inner = renderInlineNodes(el, currentFloating, inTableCell);
          if (inner.hasSoftPageBreak) hasSoftPageBreak = true;
          html += inner.html;
        }
      }
    }
    return { html, hasSoftPageBreak };
  };

  const renderTableElement = (
    tblEl: Element,
    currentFloating: FloatingElement[]
  ): string => {
    const tblStyle = resolveOdtStyle(attrLocal(tblEl, 'style-name'), 'table', styleMap);

    // Collect table columns with exact width or relative weight (e.g. 2000*)
    const colSpecs: { width?: string; rel?: number }[] = [];
    const collectCols = (container: Element) => {
      for (const ch of Array.from(container.children)) {
        if (ch.localName === 'table-columns' || ch.localName === 'table-header-columns') {
          collectCols(ch);
        } else if (ch.localName === 'table-column') {
          const repeat = Math.min(
            40,
            Math.max(1, parseInt(attrLocal(ch, 'number-columns-repeated') || '1', 10) || 1)
          );
          const colSt = resolveOdtStyle(attrLocal(ch, 'style-name'), 'table-column', styleMap);
          for (let r = 0; r < repeat; r++) {
            colSpecs.push({ width: colSt.colWidth, rel: colSt.relColWidth });
          }
        }
      }
    };
    collectCols(tblEl);

    const totalRel = colSpecs.reduce((sum, c) => sum + (c.rel || 0), 0);
    const totalFixedMm = colSpecs.reduce((sum, c) => sum + (parseCssLengthToMm(c.width) || 0), 0);

    const colWidthsCss = colSpecs.map((c) => {
      if (c.width && totalFixedMm > 0) {
        const wMm = parseCssLengthToMm(c.width);
        if (wMm && wMm > 0) {
          return `${Math.round((wMm / totalFixedMm) * 10000) / 100}%`;
        }
      }
      if (c.rel && totalRel > 0) {
        return `${Math.round((c.rel / totalRel) * 10000) / 100}%`;
      }
      return '';
    });

    const maxExpectedCols = Math.max(1, colSpecs.length || 30);
    const colGroupHtml = colWidthsCss.some(Boolean)
      ? `<colgroup>${colWidthsCss.map((w) => (w ? `<col style="width:${w}">` : '<col>')).join('')}</colgroup>`
      : '';

    const rowsHtml: string[] = [];
    const collectRows = (container: Element, isHeader: boolean) => {
      for (const child of Array.from(container.children)) {
        const cln = child.localName;
        if (cln === 'table-header-rows') {
          collectRows(child, true);
          continue;
        }
        if (cln === 'table-rows' || cln === 'table-row-group') {
          collectRows(child, isHeader);
          continue;
        }
        if (cln !== 'table-row') continue;

        const rowStyle = resolveOdtStyle(attrLocal(child, 'style-name'), 'table-row', styleMap);
        const rowRepeatRaw = parseInt(attrLocal(child, 'number-rows-repeated') || '1', 10) || 1;
        const cellsHtml: string[] = [];
        let colCursor = 0;

        for (const cell of Array.from(child.children)) {
          if (cell.localName === 'covered-table-cell') {
            const covRep = Math.max(
              1,
              parseInt(attrLocal(cell, 'number-columns-repeated') || '1', 10) || 1
            );
            colCursor += covRep;
            continue;
          }
          if (cell.localName !== 'table-cell') continue;

          const cellRepeatRaw = parseInt(attrLocal(cell, 'number-columns-repeated') || '1', 10) || 1;
          const isTrailingEmpty =
            cellRepeatRaw > 1 &&
            cell.children.length === 0 &&
            !(cell.textContent || '').trim();
          const remainingCols = Math.max(0, maxExpectedCols - colCursor);
          const safeRepeat = isTrailingEmpty
            ? Math.min(cellRepeatRaw, remainingCols)
            : Math.min(cellRepeatRaw, 30);
          if (safeRepeat <= 0) continue;

          const cellStyle = resolveOdtStyle(attrLocal(cell, 'style-name'), 'table-cell', styleMap);
          const colspan = Math.max(
            1,
            parseInt(attrLocal(cell, 'number-columns-spanned') || '1', 10) || 1
          );
          const rowspan = Math.max(
            1,
            parseInt(attrLocal(cell, 'number-rows-spanned') || '1', 10) || 1
          );

          // NEVER force fake borders on borderless LibreOffice layout tables!
          const mergedCellCss: Record<string, string> = {
            padding: '2px 4px',
            'vertical-align': 'top',
            ...cellStyle.cellCss,
          };
          if (rowStyle.rowHeight) {
            mergedCellCss['height'] = rowStyle.rowHeight;
          }

          const innerBlocks = Array.from(cell.children)
            .map((ch) => renderBlockElement(ch, currentFloating, true))
            .join('');
          const tag = isHeader ? 'th' : 'td';
          const spanAttrs = `${colspan > 1 ? ` colspan="${colspan}"` : ''}${rowspan > 1 ? ` rowspan="${rowspan}"` : ''}`;
          const cellMarkup = `<${tag}${spanAttrs} style="${cssRecordToString(mergedCellCss)}">${innerBlocks || '&nbsp;'}</${tag}>`;

          for (let r = 0; r < safeRepeat; r++) {
            cellsHtml.push(cellMarkup);
            colCursor += colspan;
          }
        }

        if (cellsHtml.length > 0) {
          const rowTextEmpty = !(child.textContent || '').trim();
          const safeRowRepeat =
            rowRepeatRaw > 1 && rowTextEmpty ? Math.min(rowRepeatRaw, 4) : Math.min(rowRepeatRaw, 20);
          const trStyle = rowStyle.rowHeight ? ` style="height:${rowStyle.rowHeight}"` : '';
          const rowMarkup = `<tr${trStyle}>${cellsHtml.join('')}</tr>`;
          for (let rr = 0; rr < safeRowRepeat; rr++) {
            rowsHtml.push(rowMarkup);
          }
        }
      }
    };
    collectRows(tblEl, false);

    const tblCssObj: Record<string, string> = {
      width: '100%',
      'border-collapse': 'collapse',
      'table-layout': colWidthsCss.some(Boolean) ? 'fixed' : 'auto',
      ...tblStyle.tableCss,
    };
    if (tblStyle.tableAlign === 'center') {
      tblCssObj['margin-left'] = 'auto';
      tblCssObj['margin-right'] = 'auto';
    } else if (tblStyle.tableAlign === 'right') {
      tblCssObj['margin-left'] = 'auto';
      tblCssObj['margin-right'] = '0';
    } else if (tblStyle.tableAlign === 'margins') {
      tblCssObj['width'] = '100%';
    }

    return `<table style="${cssRecordToString(tblCssObj)}">${colGroupHtml}<tbody>${rowsHtml.join('')}</tbody></table>`;
  };

  const renderBlockElement = (
    el: Element,
    currentFloating: FloatingElement[],
    inTableCell = false
  ): string => {
    const ln = el.localName;
    if (ln === 'p' || ln === 'h') {
      const styleName = attrLocal(el, 'style-name');
      const st = resolveOdtStyle(styleName, 'paragraph', styleMap);
      const mergedCss: Record<string, string> = {
        ...st.paraCss,
        ...st.textCss,
      };
      if (inTableCell) {
        if (!st.paraCss['margin-top'] && !st.paraCss['margin']) mergedCss['margin-top'] = '0';
        if (!st.paraCss['margin-bottom'] && !st.paraCss['margin']) mergedCss['margin-bottom'] = '0';
      } else {
        if (!mergedCss['margin-top'] && !mergedCss['margin']) mergedCss['margin-top'] = '0';
        if (!mergedCss['margin-bottom'] && !mergedCss['margin']) mergedCss['margin-bottom'] = '0';
      }

      const inlineRes = renderInlineNodes(el, currentFloating, inTableCell);
      const level =
        ln === 'h'
          ? Math.min(6, Math.max(1, parseInt(attrLocal(el, 'outline-level') || '1', 10) || 1))
          : 0;
      const tag = ln === 'h' ? `h${level}` : 'p';
      if (ln === 'h' && !mergedCss['font-weight']) mergedCss['font-weight'] = '700';

      const content = inlineRes.html || '<br>';
      return `<${tag} style="${cssRecordToString(mergedCss)}">${content}</${tag}>`;
    }
    if (ln === 'list') {
      const listStyleName = attrLocal(el, 'style-name') || '';
      const isOrdered = listOrderedMap.get(listStyleName) === true;
      const listTag = isOrdered ? 'ol' : 'ul';
      const itemsHtml: string[] = [];
      for (const li of childElementsByLocal(el, 'list-item')) {
        const inner = Array.from(li.children)
          .map((ch) => renderBlockElement(ch, currentFloating, inTableCell))
          .join('');
        itemsHtml.push(`<li>${inner}</li>`);
      }
      return `<${listTag} style="margin:2pt 0 4pt 0;padding-left:18pt;">${itemsHtml.join('')}</${listTag}>`;
    }
    if (ln === 'table') {
      return renderTableElement(el, currentFloating);
    }
    if (ln === 'section') {
      return Array.from(el.children)
        .map((ch) => renderBlockElement(ch, currentFloating, inTableCell))
        .join('');
    }
    if (ln === 'frame' || ln === 'g' || ln === 'rect' || ln === 'custom-shape') {
      return renderDrawingNode(el, currentFloating, inTableCell);
    }
    return '';
  };

  const officeText = firstDescendantByLocal(contentDoc, 'text');
  let explicitBreakCount = 0;

  if (officeText) {
    for (const child of Array.from(officeText.children)) {
      const ln = child.localName;
      if (
        ln === 'sequence-decls' ||
        ln === 'variable-decls' ||
        ln === 'user-field-decls' ||
        ln === 'forms' ||
        ln === 'tracked-changes'
      ) {
        continue;
      }

      // Direct page-anchored frames/shapes at top level of <office:text>
      if (ln === 'frame' || ln === 'g' || ln === 'rect' || ln === 'custom-shape') {
        const curPage = pagesData[pagesData.length - 1];
        const rendered = renderDrawingNode(child, curPage.floating, false);
        if (rendered) curPage.blocks.push(rendered);
        continue;
      }

      const styleFamily = ln === 'table' ? 'table' : 'paragraph';
      const st = resolveOdtStyle(attrLocal(child, 'style-name'), styleFamily, styleMap);
      if (st.breakBeforePage) {
        ensureNewPage();
        explicitBreakCount++;
      }

      const hasLeadingSoftBreak =
        child.firstElementChild && child.firstElementChild.localName === 'soft-page-break';
      if (hasLeadingSoftBreak) {
        ensureNewPage();
        explicitBreakCount++;
      }

      const curPage = pagesData[pagesData.length - 1];
      const rendered = renderBlockElement(child, curPage.floating, false);
      if (rendered) {
        curPage.blocks.push(rendered);
      }

      // Detect soft-page-break inside non-leading position of a paragraph/section
      if (
        !hasLeadingSoftBreak &&
        ln !== 'table' &&
        firstDescendantByLocal(child, 'soft-page-break') !== null
      ) {
        ensureNewPage();
        explicitBreakCount++;
      }

      if (st.breakAfterPage) {
        ensureNewPage();
        explicitBreakCount++;
      }
    }
  }

  // Extract header/footer specifically from the active master-page
  let headerHtml = '';
  let footerHtml = '';
  const headerSourceRoot = activeMasterPage || stylesDoc;
  if (headerSourceRoot) {
    const headerEl = childElementsByLocal(headerSourceRoot as Element, 'header')[0] ||
      (headerSourceRoot === stylesDoc ? firstDescendantByLocal(stylesDoc, 'header') : null);
    if (headerEl) {
      const tmpFloat: FloatingElement[] = [];
      const rawHeader = Array.from(headerEl.children)
        .map((ch) => renderBlockElement(ch, tmpFloat, true))
        .join('');
      const cleanedHeader = sanitizeConverterHtml(rawHeader);
      if (cleanedHeader && cleanedHeader !== '<p><br></p>') {
        headerHtml = cleanedHeader;
      }
    }
    const footerEl = childElementsByLocal(headerSourceRoot as Element, 'footer')[0] ||
      (headerSourceRoot === stylesDoc ? firstDescendantByLocal(stylesDoc, 'footer') : null);
    if (footerEl) {
      const tmpFloat: FloatingElement[] = [];
      const rawFooter = Array.from(footerEl.children)
        .map((ch) => renderBlockElement(ch, tmpFloat, true))
        .join('');
      const cleanedFooter = sanitizeConverterHtml(rawFooter);
      if (cleanedFooter && cleanedFooter !== '<p><br></p>') {
        footerHtml = cleanedFooter;
      }
    }
  }

  const rawPages: ConvertedPage[] = pagesData.map((p, idx) => ({
    id: createConversaoId('pg'),
    pageNumber: idx + 1,
    html: sanitizeConverterHtml(p.blocks.join('') || '<p><br></p>'),
    floatingElements: p.floating,
    headerHtml: headerHtml || undefined,
    footerHtml: footerHtml || undefined,
  }));

  // Automatically paginate any overflowing pages so content never clips off the bottom
  const pages = autoPaginatePages(rawPages, layout);

  const stats = countStatsFromPages(pages);
  const notes: string[] = [
    'Folha, margens, bordas de página, fontes, tabelas (inclusive tabelas sem borda de timbre) e imagens do LibreOffice (.odt) foram preservados com fidelidade.',
  ];
  if (pages.length > rawPages.length && explicitBreakCount === 0) {
    notes.push(
      `Paginação automática aplicada em ${pages.length} página(s) conforme a altura útil exata da folha.`
    );
  }
  if (stats.imageCount > 0) {
    notes.push(
      `${stats.imageCount} imagem(ns) preservada(s). Clique em qualquer imagem na folha para mover ou redimensionar.`
    );
  }

  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'odt',
    layout,
    pages,
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'odt',
      detectedFormatLabel: INPUT_FORMAT_LABELS.odt,
      pageCount: pages.length,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: stats.imageCount,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes,
      needsOcrRecommended: false,
      engineUsed: 'Motor Nativo LibreOffice ODT (Layout Fiel + Estilos + Paginação)',
    },
  };
}

// ── 2. Microsoft Word (.docx) High-Fidelity Native OOXML Parser ──────────────

async function parseDocxFile(file: File): Promise<ParsedDocumentBundle> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const docStr = await readZipXmlText(zip, 'word/document.xml');
  if (!docStr) {
    throw new Error('Arquivo .docx inválido (word/document.xml não encontrado).');
  }
  const relsStr = await readZipXmlText(zip, 'word/_rels/document.xml.rels');
  const stylesStr = await readZipXmlText(zip, 'word/styles.xml');

  const parser = new DOMParser();
  const docXml = parser.parseFromString(docStr, 'application/xml');
  const relsXml = relsStr ? parser.parseFromString(relsStr, 'application/xml') : null;
  const stylesXml = stylesStr ? parser.parseFromString(stylesStr, 'application/xml') : null;

  const layout = createDefaultPageLayout();

  // Read section properties (exact page size, orientation, margins)
  const sectPr = firstDescendantByLocal(docXml, 'sectPr');
  if (sectPr) {
    const pgSz = childElementsByLocal(sectPr, 'pgSz')[0];
    if (pgSz) {
      const wTwips = parseInt(attrLocal(pgSz, 'w') || '0', 10);
      const hTwips = parseInt(attrLocal(pgSz, 'h') || '0', 10);
      if (wTwips > 4000) layout.widthMm = twipsToMm(wTwips);
      if (hTwips > 4000) layout.heightMm = twipsToMm(hTwips);
      if (attrLocal(pgSz, 'orient') === 'landscape' || wTwips > hTwips) {
        layout.orientation = 'landscape';
      }
    }
    const pgMar = childElementsByLocal(sectPr, 'pgMar')[0];
    if (pgMar) {
      const top = parseInt(attrLocal(pgMar, 'top') || '0', 10);
      const right = parseInt(attrLocal(pgMar, 'right') || '0', 10);
      const bottom = parseInt(attrLocal(pgMar, 'bottom') || '0', 10);
      const left = parseInt(attrLocal(pgMar, 'left') || '0', 10);
      if (top > 0) layout.marginTopMm = Math.min(80, twipsToMm(top));
      if (right > 0) layout.marginRightMm = Math.min(80, twipsToMm(right));
      if (bottom > 0) layout.marginBottomMm = Math.min(80, twipsToMm(bottom));
      if (left > 0) layout.marginLeftMm = Math.min(80, twipsToMm(left));
    }
  }

  // Map rId -> safe data URL for embedded Word media
  const relMediaMap = new Map<string, string>();
  if (relsXml) {
    const relEls = relsXml.getElementsByTagName('*');
    let imgCount = 0;
    for (let i = 0; i < relEls.length; i++) {
      if (imgCount >= MAX_IMAGES_PER_DOC) break;
      const el = relEls[i];
      if (el.localName !== 'Relationship') continue;
      const id = el.getAttribute('Id') || '';
      const target = el.getAttribute('Target') || '';
      if (!id || !target || /^https?:/i.test(target)) continue;
      const fullPath = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`;
      if (guessImageMime(fullPath)) {
        const dataUrl = await zipEntryToSafeImageDataUrl(zip, fullPath);
        if (dataUrl) {
          relMediaMap.set(id, dataUrl);
          imgCount++;
        }
      }
    }
  }

  // Parse basic named styles from word/styles.xml (heading sizes, alignments, fonts)
  const namedStyles = new Map<string, { css: Record<string, string>; headingLevel?: number }>();
  if (stylesXml) {
    const styleEls = stylesXml.getElementsByTagName('*');
    for (let i = 0; i < styleEls.length; i++) {
      const s = styleEls[i];
      if (s.localName !== 'style') continue;
      const sid = attrLocal(s, 'styleId');
      if (!sid) continue;
      const css: Record<string, string> = {};
      const rPr = childElementsByLocal(s, 'rPr')[0];
      if (rPr) {
        const sz = childElementsByLocal(rPr, 'sz')[0];
        if (sz) {
          const hp = parseInt(attrLocal(sz, 'val') || '0', 10);
          if (hp > 0) css['font-size'] = `${hp / 2}pt`;
        }
        const rFonts = childElementsByLocal(rPr, 'rFonts')[0];
        const fName = rFonts && (attrLocal(rFonts, 'ascii') || attrLocal(rFonts, 'hAnsi'));
        if (fName) css['font-family'] = fName;
        if (childElementsByLocal(rPr, 'b').length > 0) css['font-weight'] = '700';
        const colorEl = childElementsByLocal(rPr, 'color')[0];
        const cVal = colorEl && attrLocal(colorEl, 'val');
        if (cVal && /^[0-9a-f]{6}$/i.test(cVal)) css['color'] = `#${cVal}`;
      }
      const pPr = childElementsByLocal(s, 'pPr')[0];
      if (pPr) {
        const jc = childElementsByLocal(pPr, 'jc')[0];
        const jcVal = jc && attrLocal(jc, 'val');
        if (jcVal === 'center' || jcVal === 'right' || jcVal === 'left') css['text-align'] = jcVal;
        if (jcVal === 'both' || jcVal === 'distribute') css['text-align'] = 'justify';
      }
      const headingMatch = sid.match(/^(?:Heading|T[ií]tulo)(\d)$/i);
      namedStyles.set(sid, {
        css,
        headingLevel: headingMatch ? Math.min(6, Math.max(1, parseInt(headingMatch[1], 10))) : undefined,
      });
    }
  }

  const pagesData: { blocks: string[]; floating: FloatingElement[] }[] = [
    { blocks: [], floating: [] },
  ];
  const pushPageBreak = () => {
    const cur = pagesData[pagesData.length - 1];
    if (cur.blocks.length > 0 || cur.floating.length > 0) {
      pagesData.push({ blocks: [], floating: [] });
    }
  };

  const renderDocxRun = (rEl: Element, currentFloating: FloatingElement[]): { html: string; hasPageBreak: boolean } => {
    let hasPageBreak = false;
    const css: Record<string, string> = {};
    const rPr = childElementsByLocal(rEl, 'rPr')[0];
    if (rPr) {
      const rFonts = childElementsByLocal(rPr, 'rFonts')[0];
      const fName = rFonts && (attrLocal(rFonts, 'ascii') || attrLocal(rFonts, 'hAnsi'));
      if (fName) css['font-family'] = fName;
      const sz = childElementsByLocal(rPr, 'sz')[0];
      if (sz) {
        const hp = parseInt(attrLocal(sz, 'val') || '0', 10);
        if (hp > 0) css['font-size'] = `${hp / 2}pt`;
      }
      const bEl = childElementsByLocal(rPr, 'b')[0];
      if (bEl && attrLocal(bEl, 'val') !== '0' && attrLocal(bEl, 'val') !== 'false') {
        css['font-weight'] = '700';
      }
      const iEl = childElementsByLocal(rPr, 'i')[0];
      if (iEl && attrLocal(iEl, 'val') !== '0' && attrLocal(iEl, 'val') !== 'false') {
        css['font-style'] = 'italic';
      }
      const uEl = childElementsByLocal(rPr, 'u')[0];
      const strikeEl = childElementsByLocal(rPr, 'strike')[0];
      const decs: string[] = [];
      if (uEl && attrLocal(uEl, 'val') !== 'none') decs.push('underline');
      if (strikeEl && attrLocal(strikeEl, 'val') !== '0') decs.push('line-through');
      if (decs.length > 0) css['text-decoration'] = decs.join(' ');
      const colorEl = childElementsByLocal(rPr, 'color')[0];
      const cVal = colorEl && attrLocal(colorEl, 'val');
      if (cVal && /^[0-9a-f]{6}$/i.test(cVal)) css['color'] = `#${cVal}`;
      const hlEl = childElementsByLocal(rPr, 'highlight')[0];
      const hlVal = hlEl && attrLocal(hlEl, 'val');
      if (hlVal && hlVal !== 'none') css['background-color'] = hlVal;
    }

    let inner = '';
    for (const child of Array.from(rEl.children)) {
      const ln = child.localName;
      if (ln === 't') {
        inner += escapeConverterHtmlText(child.textContent || '');
      } else if (ln === 'tab') {
        inner += '&nbsp;&nbsp;&nbsp;&nbsp;';
      } else if (ln === 'br') {
        if (attrLocal(child, 'type') === 'page') {
          hasPageBreak = true;
        } else {
          inner += '<br>';
        }
      } else if (ln === 'lastRenderedPageBreak') {
        hasPageBreak = true;
      } else if (ln === 'drawing') {
        const blip = firstDescendantByLocal(child, 'blip');
        const embedId = blip ? attrLocal(blip, 'embed') : null;
        const src = embedId ? relMediaMap.get(embedId) || null : null;
        if (src) {
          const extent = firstDescendantByLocal(child, 'extent');
          const cx = extent ? parseInt(attrLocal(extent, 'cx') || '0', 10) : 0;
          const cy = extent ? parseInt(attrLocal(extent, 'cy') || '0', 10) : 0;
          const wPx = cx > 0 ? Math.max(24, Math.min(720, emuToPx(cx))) : 240;
          const hPx = cy > 0 ? Math.max(24, Math.min(960, emuToPx(cy))) : 160;
          const anchorEl = firstDescendantByLocal(child, 'anchor');

          if (anchorEl) {
            const posH = firstDescendantByLocal(anchorEl, 'positionH');
            const posV = firstDescendantByLocal(anchorEl, 'positionV');
            const offH = posH ? firstDescendantByLocal(posH, 'posOffset') : null;
            const offV = posV ? firstDescendantByLocal(posV, 'posOffset') : null;
            const xPx = offH ? Math.max(12, emuToPx(parseInt(offH.textContent || '0', 10) || 0)) : 60;
            const yPx = offV ? Math.max(12, emuToPx(parseInt(offV.textContent || '0', 10) || 0)) : 80;
            const behindDoc = attrLocal(anchorEl, 'behindDoc') === '1';
            currentFloating.push({
              id: createConversaoId('img'),
              kind: 'image',
              xPx,
              yPx,
              widthPx: wPx,
              heightPx: hPx,
              rotationDeg: 0,
              opacity: 1,
              layer: behindDoc ? 'behind' : 'front',
              src,
              alt: 'Imagem do documento Word',
              objectFit: 'contain',
              borderRadiusPx: 0,
            });
          } else {
            const imgId = createConversaoId('inimg');
            inner += `<img data-conv-img-id="${imgId}" src="${src}" alt="Imagem Word" width="${wPx}" height="${hPx}" style="display:inline-block;vertical-align:middle;width:${wPx}px;max-width:100%;height:auto;" />`;
          }
        }
      }
    }

    const styleStr = cssRecordToString(css);
    return {
      html: styleStr && inner ? `<span style="${styleStr}">${inner}</span>` : inner,
      hasPageBreak,
    };
  };

  const renderDocxParagraph = (pEl: Element, currentFloating: FloatingElement[]): { html: string; pageBreakBefore: boolean; pageBreakAfter: boolean } => {
    const pPr = childElementsByLocal(pEl, 'pPr')[0];
    const css: Record<string, string> = {
      'margin-top': '0',
      'margin-bottom': '4pt',
    };
    let tag = 'p';
    let pageBreakBefore = false;
    let pageBreakAfter = false;

    if (pPr) {
      const pStyleEl = childElementsByLocal(pPr, 'pStyle')[0];
      const styleId = pStyleEl && attrLocal(pStyleEl, 'val');
      if (styleId && namedStyles.has(styleId)) {
        const st = namedStyles.get(styleId)!;
        Object.assign(css, st.css);
        if (st.headingLevel) tag = `h${st.headingLevel}`;
      }
      if (childElementsByLocal(pPr, 'pageBreakBefore').length > 0) {
        pageBreakBefore = true;
      }
      const jc = childElementsByLocal(pPr, 'jc')[0];
      const jcVal = jc && attrLocal(jc, 'val');
      if (jcVal === 'center' || jcVal === 'right' || jcVal === 'left') css['text-align'] = jcVal;
      if (jcVal === 'both' || jcVal === 'distribute') css['text-align'] = 'justify';

      const ind = childElementsByLocal(pPr, 'ind')[0];
      if (ind) {
        const leftTw = parseInt(attrLocal(ind, 'left') || '0', 10);
        const rightTw = parseInt(attrLocal(ind, 'right') || '0', 10);
        const firstTw = parseInt(attrLocal(ind, 'firstLine') || '0', 10);
        if (leftTw > 0) css['margin-left'] = `${twipsToMm(leftTw)}mm`;
        if (rightTw > 0) css['margin-right'] = `${twipsToMm(rightTw)}mm`;
        if (firstTw > 0) css['text-indent'] = `${twipsToMm(firstTw)}mm`;
      }

      const spacing = childElementsByLocal(pPr, 'spacing')[0];
      if (spacing) {
        const before = parseInt(attrLocal(spacing, 'before') || '0', 10);
        const after = parseInt(attrLocal(spacing, 'after') || '0', 10);
        const line = parseInt(attrLocal(spacing, 'line') || '0', 10);
        if (before > 0) css['margin-top'] = `${Math.round((before / 20) * 10) / 10}pt`;
        if (after > 0) css['margin-bottom'] = `${Math.round((after / 20) * 10) / 10}pt`;
        if (line >= 200 && line <= 720) {
          css['line-height'] = String(Math.round((line / 240) * 100) / 100);
        }
      }

      const shd = childElementsByLocal(pPr, 'shd')[0];
      const fill = shd && attrLocal(shd, 'fill');
      if (fill && /^[0-9a-f]{6}$/i.test(fill) && fill.toLowerCase() !== 'auto') {
        css['background-color'] = `#${fill}`;
      }
    }

    let inner = '';
    for (const child of Array.from(pEl.children)) {
      if (child.localName === 'r') {
        const res = renderDocxRun(child, currentFloating);
        if (res.hasPageBreak) {
          if (inner.trim()) pageBreakAfter = true;
          else pageBreakBefore = true;
        }
        inner += res.html;
      } else if (child.localName === 'hyperlink') {
        for (const rChild of childElementsByLocal(child, 'r')) {
          inner += renderDocxRun(rChild, currentFloating).html;
        }
      }
    }

    return {
      html: `<${tag} style="${cssRecordToString(css)}">${inner || '<br>'}</${tag}>`,
      pageBreakBefore,
      pageBreakAfter,
    };
  };

  const renderDocxTable = (tblEl: Element, currentFloating: FloatingElement[]): string => {
    const rowsHtml: string[] = [];
    for (const tr of childElementsByLocal(tblEl, 'tr')) {
      const cellsHtml: string[] = [];
      for (const tc of childElementsByLocal(tr, 'tc')) {
        const tcPr = childElementsByLocal(tc, 'tcPr')[0];
        const cellCss: Record<string, string> = {
          border: '1px solid #333333',
          padding: '4px 6px',
          'vertical-align': 'top',
        };
        let colspan = 1;
        if (tcPr) {
          const gs = childElementsByLocal(tcPr, 'gridSpan')[0];
          if (gs) colspan = Math.max(1, parseInt(attrLocal(gs, 'val') || '1', 10) || 1);
          const shd = childElementsByLocal(tcPr, 'shd')[0];
          const fill = shd && attrLocal(shd, 'fill');
          if (fill && /^[0-9a-f]{6}$/i.test(fill) && fill.toLowerCase() !== 'auto') {
            cellCss['background-color'] = `#${fill}`;
          }
          const tcW = childElementsByLocal(tcPr, 'tcW')[0];
          if (tcW && attrLocal(tcW, 'type') === 'dxa') {
            const wTw = parseInt(attrLocal(tcW, 'w') || '0', 10);
            if (wTw > 100) cellCss['width'] = `${twipsToMm(wTw)}mm`;
          }
        }

        const innerBlocks: string[] = [];
        for (const ch of Array.from(tc.children)) {
          if (ch.localName === 'p') {
            innerBlocks.push(renderDocxParagraph(ch, currentFloating).html);
          } else if (ch.localName === 'tbl') {
            innerBlocks.push(renderDocxTable(ch, currentFloating));
          }
        }
        cellsHtml.push(
          `<td${colspan > 1 ? ` colspan="${colspan}"` : ''} style="${cssRecordToString(cellCss)}">${innerBlocks.join('') || '&nbsp;'}</td>`
        );
      }
      if (cellsHtml.length > 0) rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
    }
    return `<table style="width:100%;border-collapse:collapse;margin-top:6px;margin-bottom:8px;"><tbody>${rowsHtml.join('')}</tbody></table>`;
  };

  const bodyEl = firstDescendantByLocal(docXml, 'body');
  if (bodyEl) {
    for (const child of Array.from(bodyEl.children)) {
      if (child.localName === 'p') {
        const curPage = pagesData[pagesData.length - 1];
        const res = renderDocxParagraph(child, curPage.floating);
        if (res.pageBreakBefore) pushPageBreak();
        pagesData[pagesData.length - 1].blocks.push(res.html);
        if (res.pageBreakAfter) pushPageBreak();
      } else if (child.localName === 'tbl') {
        const curPage = pagesData[pagesData.length - 1];
        curPage.blocks.push(renderDocxTable(child, curPage.floating));
      }
    }
  }

  const rawPages: ConvertedPage[] = pagesData.map((p, idx) => ({
    id: createConversaoId('pg'),
    pageNumber: idx + 1,
    html: sanitizeConverterHtml(p.blocks.join('') || '<p><br></p>'),
    floatingElements: p.floating,
  }));
  const pages = autoPaginatePages(rawPages, layout);

  const stats = countStatsFromPages(pages);
  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'docx',
    layout,
    pages,
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'docx',
      detectedFormatLabel: INPUT_FORMAT_LABELS.docx,
      pageCount: pages.length,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: stats.imageCount,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes: [
        'Estrutura OOXML do Word (.docx) lida com margens, estilos, tabelas e imagens incorporadas.',
      ],
      needsOcrRecommended: false,
      engineUsed: 'Motor Nativo Word OOXML (.docx)',
    },
  };
}

// ── 3. PDF (.pdf) High-Fidelity Visual + Positioned Text Parser ──────────────

async function parsePdfFile(file: File): Promise<ParsedDocumentBundle> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const totalPages = Math.min(pdf.numPages, MAX_PDF_PAGES);
  const layout = createDefaultPageLayout();
  layout.marginTopMm = 14;
  layout.marginRightMm = 14;
  layout.marginBottomMm = 14;
  layout.marginLeftMm = 14;

  const pages: ConvertedPage[] = [];
  let totalExtractedChars = 0;

  for (let pNum = 1; pNum <= totalPages; pNum++) {
    const page = await pdf.getPage(pNum);
    const vp1 = page.getViewport({ scale: 1 });
    if (pNum === 1) {
      const wMm = Math.round(((vp1.width * 25.4) / 72) * 10) / 10;
      const hMm = Math.round(((vp1.height * 25.4) / 72) * 10) / 10;
      if (wMm > 80 && hMm > 80) {
        layout.widthMm = Math.min(wMm, hMm);
        layout.heightMm = Math.max(wMm, hMm);
        layout.orientation = wMm > hMm ? 'landscape' : 'portrait';
      }
    }

    // Render crisp raster snapshot of the page so visual fidelity is 100% available
    let backgroundImageUrl: string | undefined;
    if (typeof document !== 'undefined') {
      const renderScale = Math.min(2.0, 1450 / Math.max(vp1.width, vp1.height));
      const vpRender = page.getViewport({ scale: Math.max(1.2, renderScale) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(vpRender.width);
      canvas.height = Math.round(vpRender.height);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vpRender, canvas }).promise;
        backgroundImageUrl = canvas.toDataURL('image/jpeg', 0.92);
      }
    }

    // Extract structured text lines grouped by Y coordinate
    const textContent = await page.getTextContent();
    interface PdfSpanItem {
      str: string;
      x: number;
      y: number;
      w: number;
      fontSize: number;
      bold: boolean;
      italic: boolean;
    }
    const spans: PdfSpanItem[] = [];
    for (const rawItem of textContent.items) {
      if (!('str' in rawItem) || typeof rawItem.str !== 'string') continue;
      const str = rawItem.str;
      if (!str.trim()) continue;
      const t = rawItem.transform || [1, 0, 0, 1, 0, 0];
      const fontSize = Math.max(7, Math.min(36, Math.round(Math.hypot(t[0], t[1]) * 10) / 10 || 11));
      const x = t[4] || 0;
      const y = vp1.height - (t[5] || 0);
      const w = rawItem.width || str.length * fontSize * 0.5;
      const fn = (rawItem.fontName || '').toLowerCase();
      spans.push({
        str,
        x,
        y,
        w,
        fontSize,
        bold: /bold|black|heavy|medi|demi/.test(fn),
        italic: /italic|oblique/.test(fn),
      });
    }

    spans.sort((a, b) => (Math.abs(a.y - b.y) > 3.5 ? a.y - b.y : a.x - b.x));

    const lines: PdfSpanItem[][] = [];
    for (const sp of spans) {
      const lastLine = lines[lines.length - 1];
      if (lastLine && Math.abs(lastLine[0].y - sp.y) <= Math.max(4, sp.fontSize * 0.45)) {
        lastLine.push(sp);
      } else {
        lines.push([sp]);
      }
    }

    const htmlBlocks: string[] = [];
    let pageChars = 0;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].sort((a, b) => a.x - b.x);
      const minX = line[0].x;
      const maxX = Math.max(...line.map((s) => s.x + s.w));
      const lineWidth = maxX - minX;
      const leftMargin = minX;
      const rightMargin = Math.max(0, vp1.width - maxX);
      let align = 'left';
      if (lineWidth < vp1.width * 0.78 && Math.abs(leftMargin - rightMargin) < 28 && leftMargin > 55) {
        align = 'center';
      } else if (leftMargin > vp1.width * 0.48 && rightMargin < 75) {
        align = 'right';
      }

      const avgFontPt = Math.round(
        line.reduce((acc, s) => acc + s.fontSize, 0) / Math.max(1, line.length)
      );

      let lineHtml = '';
      for (let si = 0; si < line.length; si++) {
        const s = line[si];
        if (si > 0) {
          const prev = line[si - 1];
          const gap = s.x - (prev.x + prev.w);
          if (gap > Math.max(2, s.fontSize * 0.18)) {
            lineHtml += gap > s.fontSize * 1.8 ? '&nbsp;&nbsp;&nbsp;' : ' ';
          }
        }
        let chunk = escapeConverterHtmlText(s.str);
        if (s.bold) chunk = `<strong>${chunk}</strong>`;
        if (s.italic) chunk = `<em>${chunk}</em>`;
        lineHtml += chunk;
        pageChars += s.str.trim().length;
      }

      const nextLine = lines[li + 1];
      const gapBelow = nextLine ? nextLine[0].y - line[0].y : avgFontPt * 1.4;
      const mbPt = gapBelow > avgFontPt * 1.9 ? 8 : 3;
      htmlBlocks.push(
        `<p style="margin:0 0 ${mbPt}pt 0;text-align:${align};font-size:${Math.max(8, Math.min(26, avgFontPt))}pt;">${lineHtml}</p>`
      );
    }

    totalExtractedChars += pageChars;
    const isLikelyScanned = pageChars < 25;

    pages.push({
      id: createConversaoId('pg'),
      pageNumber: pNum,
      html: sanitizeConverterHtml(
        isLikelyScanned ? '<p><br></p>' : htmlBlocks.join('') || '<p><br></p>'
      ),
      floatingElements: [],
      backgroundImageUrl,
      showBackground: isLikelyScanned,
      backgroundOpacity: 1,
    });
  }

  const avgCharsPerPage = totalExtractedChars / Math.max(1, pages.length);
  const needsOcr = avgCharsPerPage < 30;
  const stats = countStatsFromPages(pages);

  const notes: string[] = [];
  if (needsOcr) {
    notes.push(
      'Este PDF parece ser digitalizado (imagem). A página visual original foi preservada fielmente como fundo; clique em "Reconstruir texto com IA (OCR)" se desejar editar o texto.'
    );
  } else {
    notes.push(
      'Texto, alinhamentos e dimensões das páginas do PDF foram extraídos. Você também pode ativar a camada visual original em "Página & Layout" para conferência.'
    );
  }
  if (pdf.numPages > MAX_PDF_PAGES) {
    notes.push(`O PDF possui ${pdf.numPages} páginas; foram carregadas as primeiras ${MAX_PDF_PAGES}.`);
  }

  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'pdf',
    layout,
    pages,
    report: {
      status: needsOcr ? 'warning' : 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'pdf',
      detectedFormatLabel: INPUT_FORMAT_LABELS.pdf,
      pageCount: pages.length,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: stats.imageCount,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes,
      needsOcrRecommended: needsOcr,
      engineUsed: 'PDF.js Vetorial + Renderização HD',
    },
  };
}

// ── 4. Spreadsheets (.xlsx, .ods, .csv) ──────────────────────────────────────

function rowsToStyledHtmlTable(title: string, rows: string[][]): string {
  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length === 0) {
    return `<p><strong>${escapeConverterHtmlText(title)}</strong></p><p>(Planilha vazia)</p>`;
  }
  const maxCols = Math.min(26, Math.max(...nonEmpty.map((r) => r.length)));
  const trs = nonEmpty.slice(0, 400).map((row, rIdx) => {
    const isHeader = rIdx === 0;
    const tag = isHeader ? 'th' : 'td';
    const bg = isHeader ? 'background-color:#e9efe9;font-weight:700;' : '';
    const cells: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      const val = escapeConverterHtmlText((row[c] ?? '').trim());
      cells.push(
        `<${tag} style="border:1px solid #444444;padding:4px 6px;font-size:9.5pt;${bg}">${val || '&nbsp;'}</${tag}>`
      );
    }
    return `<tr>${cells.join('')}</tr>`;
  });
  return `<h3 style="margin:0 0 8pt 0;font-size:12pt;font-weight:700;">${escapeConverterHtmlText(title)}</h3><table style="width:100%;border-collapse:collapse;margin-bottom:10pt;"><tbody>${trs.join('')}</tbody></table>`;
}

function colLettersToIndex(letters: string): number {
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function parseXlsxFile(file: File): Promise<ParsedDocumentBundle> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  // Shared strings
  const sharedStrings: string[] = [];
  const ssText = await readZipXmlText(zip, 'xl/sharedStrings.xml');
  if (ssText) {
    const ssDoc = parser.parseFromString(ssText, 'application/xml');
    const sis = ssDoc.getElementsByTagName('*');
    for (let i = 0; i < sis.length; i++) {
      if (sis[i].localName === 'si') {
        sharedStrings.push(sis[i].textContent || '');
      }
    }
  }

  // Sheet names from workbook.xml
  const sheetNames: string[] = [];
  const wbText = await readZipXmlText(zip, 'xl/workbook.xml');
  if (wbText) {
    const wbDoc = parser.parseFromString(wbText, 'application/xml');
    const sheets = wbDoc.getElementsByTagName('*');
    for (let i = 0; i < sheets.length; i++) {
      if (sheets[i].localName === 'sheet') {
        sheetNames.push(sheets[i].getAttribute('name') || `Planilha ${sheetNames.length + 1}`);
      }
    }
  }

  const sheetFiles = Object.keys(zip.files)
    .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  if (sheetFiles.length === 0) {
    throw new Error(
      'Não foi possível ler as abas desta planilha. Se for um arquivo .xls muito antigo, salve como .xlsx ou .ods.'
    );
  }

  let widestCols = 0;
  const pages: ConvertedPage[] = [];

  for (let si = 0; si < sheetFiles.length; si++) {
    const xmlStr = await readZipXmlText(zip, sheetFiles[si]);
    if (!xmlStr) continue;
    const sDoc = parser.parseFromString(xmlStr, 'application/xml');
    const rows: string[][] = [];
    const allEls = sDoc.getElementsByTagName('*');
    for (let i = 0; i < allEls.length; i++) {
      if (allEls[i].localName !== 'row') continue;
      const rowValues: string[] = [];
      for (const cEl of childElementsByLocal(allEls[i], 'c')) {
        const ref = cEl.getAttribute('r') || '';
        const colMatch = ref.match(/^([A-Z]+)/i);
        const colIdx = colMatch ? colLettersToIndex(colMatch[1].toUpperCase()) : rowValues.length;
        const t = cEl.getAttribute('t') || '';
        let val = '';
        if (t === 's') {
          const v = childElementsByLocal(cEl, 'v')[0]?.textContent || '';
          val = sharedStrings[parseInt(v, 10)] ?? '';
        } else if (t === 'inlineStr') {
          val = cEl.textContent || '';
        } else {
          val = childElementsByLocal(cEl, 'v')[0]?.textContent || '';
        }
        rowValues[colIdx] = val;
      }
      if (rowValues.length > widestCols) widestCols = rowValues.length;
      rows.push(rowValues);
    }

    const sheetTitle = sheetNames[si] || `Planilha ${si + 1}`;
    pages.push({
      id: createConversaoId('pg'),
      pageNumber: si + 1,
      html: sanitizeConverterHtml(rowsToStyledHtmlTable(sheetTitle, rows)),
      floatingElements: [],
    });
  }

  const layout = createDefaultPageLayout();
  if (widestCols >= 6) layout.orientation = 'landscape';
  layout.marginTopMm = 14;
  layout.marginRightMm = 14;
  layout.marginBottomMm = 14;
  layout.marginLeftMm = 14;

  const stats = countStatsFromPages(pages);
  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'xlsx',
    layout,
    pages,
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'xlsx',
      detectedFormatLabel: INPUT_FORMAT_LABELS.xlsx,
      pageCount: pages.length,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: 0,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes: [`${pages.length} aba(s) da planilha convertidas em tabelas editáveis.`],
      needsOcrRecommended: false,
      engineUsed: 'Motor Nativo Excel OOXML (.xlsx)',
    },
  };
}

async function parseOdsFile(file: File): Promise<ParsedDocumentBundle> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const contentStr = await readZipXmlText(zip, 'content.xml');
  if (!contentStr) throw new Error('Planilha .ods inválida (content.xml ausente).');

  const parser = new DOMParser();
  const doc = parser.parseFromString(contentStr, 'application/xml');
  const tables = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'table'
  );

  let widestCols = 0;
  const pages: ConvertedPage[] = [];

  tables.forEach((tbl, tIdx) => {
    const sheetTitle = attrLocal(tbl, 'name') || `Planilha ${tIdx + 1}`;
    const rows: string[][] = [];
    for (const tr of childElementsByLocal(tbl, 'table-row')) {
      const rowRepeat = Math.min(20, parseInt(attrLocal(tr, 'number-rows-repeated') || '1', 10) || 1);
      const rowVals: string[] = [];
      for (const cell of childElementsByLocal(tr, 'table-cell')) {
        const colRepeat = Math.min(
          25,
          parseInt(attrLocal(cell, 'number-columns-repeated') || '1', 10) || 1
        );
        const text = (cell.textContent || '').trim();
        if (!text && rowVals.length + colRepeat > 24) break;
        for (let c = 0; c < colRepeat; c++) {
          rowVals.push(text);
        }
      }
      if (rowVals.some(Boolean)) {
        if (rowVals.length > widestCols) widestCols = rowVals.length;
        for (let r = 0; r < rowRepeat; r++) {
          rows.push([...rowVals]);
        }
      }
    }
    pages.push({
      id: createConversaoId('pg'),
      pageNumber: tIdx + 1,
      html: sanitizeConverterHtml(rowsToStyledHtmlTable(sheetTitle, rows)),
      floatingElements: [],
    });
  });

  if (pages.length === 0) {
    pages.push({
      id: createConversaoId('pg'),
      pageNumber: 1,
      html: '<p>(Planilha vazia)</p>',
      floatingElements: [],
    });
  }

  const layout = createDefaultPageLayout();
  if (widestCols >= 6) layout.orientation = 'landscape';
  layout.marginTopMm = 14;
  layout.marginRightMm = 14;
  layout.marginBottomMm = 14;
  layout.marginLeftMm = 14;

  const stats = countStatsFromPages(pages);
  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'ods',
    layout,
    pages,
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'ods',
      detectedFormatLabel: INPUT_FORMAT_LABELS.ods,
      pageCount: pages.length,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: 0,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes: [`${pages.length} aba(s) do LibreOffice Calc lidas fielmente.`],
      needsOcrRecommended: false,
      engineUsed: 'Motor Nativo LibreOffice Calc (.ods)',
    },
  };
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function parseCsvFile(file: File): Promise<ParsedDocumentBundle> {
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const sample = lines.slice(0, 5).join('\n');
  const semiCount = (sample.match(/;/g) || []).length;
  const commaCount = (sample.match(/,/g) || []).length;
  const tabCount = (sample.match(/\t/g) || []).length;
  const delimiter = tabCount > semiCount && tabCount > commaCount ? '\t' : semiCount >= commaCount ? ';' : ',';

  const rows = lines.map((l) => parseCsvLine(l, delimiter));
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 0);

  const layout = createDefaultPageLayout();
  if (maxCols >= 6) layout.orientation = 'landscape';
  layout.marginTopMm = 14;
  layout.marginRightMm = 14;
  layout.marginBottomMm = 14;
  layout.marginLeftMm = 14;

  const pages: ConvertedPage[] = [
    {
      id: createConversaoId('pg'),
      pageNumber: 1,
      html: sanitizeConverterHtml(rowsToStyledHtmlTable(stripFileExtension(file.name), rows)),
      floatingElements: [],
    },
  ];
  const stats = countStatsFromPages(pages);

  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'csv',
    layout,
    pages,
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'csv',
      detectedFormatLabel: INPUT_FORMAT_LABELS.csv,
      pageCount: 1,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: 0,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes: [`Delimitador "${delimiter === '\t' ? 'TAB' : delimiter}" detectado automaticamente.`],
      needsOcrRecommended: false,
      engineUsed: 'Leitor CSV RFC-4180',
    },
  };
}

// ── 5. Presentations (.pptx, .odp) ───────────────────────────────────────────

async function parsePptxFile(file: File): Promise<ParsedDocumentBundle> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  const slideFiles = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  const layout = createDefaultPageLayout();
  layout.orientation = 'landscape';
  layout.marginTopMm = 15;
  layout.marginRightMm = 18;
  layout.marginBottomMm = 15;
  layout.marginLeftMm = 18;

  const pages: ConvertedPage[] = [];
  for (let i = 0; i < slideFiles.length; i++) {
    const slideXmlStr = await readZipXmlText(zip, slideFiles[i]);
    if (!slideXmlStr) continue;
    const sDoc = parser.parseFromString(slideXmlStr, 'application/xml');
    const relsPath = slideFiles[i].replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    const relsStr = await readZipXmlText(zip, relsPath);
    const relMap = new Map<string, string>();
    if (relsStr) {
      const rDoc = parser.parseFromString(relsStr, 'application/xml');
      for (const rel of Array.from(rDoc.getElementsByTagName('*'))) {
        if (rel.localName !== 'Relationship') continue;
        const id = rel.getAttribute('Id') || '';
        const target = rel.getAttribute('Target') || '';
        if (id && target && target.includes('media/')) {
          const cleanTarget = 'ppt/' + target.replace(/^\.\.\//, '');
          const dataUrl = await zipEntryToSafeImageDataUrl(zip, cleanTarget);
          if (dataUrl) relMap.set(id, dataUrl);
        }
      }
    }

    const blocks: string[] = [];
    const floating: FloatingElement[] = [];

    const paragraphs = Array.from(sDoc.getElementsByTagName('*')).filter(
      (el) => el.localName === 'p'
    );
    paragraphs.forEach((pEl, pIdx) => {
      const txt = (pEl.textContent || '').trim();
      if (!txt) return;
      if (pIdx === 0) {
        blocks.push(
          `<h2 style="margin:0 0 10pt 0;font-size:18pt;font-weight:700;">${escapeConverterHtmlText(txt)}</h2>`
        );
      } else {
        blocks.push(`<p style="margin:0 0 6pt 0;font-size:12pt;">${escapeConverterHtmlText(txt)}</p>`);
      }
    });

    let imgOffset = 0;
    for (const dataUrl of relMap.values()) {
      floating.push({
        id: createConversaoId('img'),
        kind: 'image',
        xPx: 520 + imgOffset * 20,
        yPx: 90 + imgOffset * 20,
        widthPx: 340,
        heightPx: 230,
        rotationDeg: 0,
        opacity: 1,
        layer: 'front',
        src: dataUrl,
        alt: `Imagem do slide ${i + 1}`,
        objectFit: 'contain',
        borderRadiusPx: 0,
      });
      imgOffset++;
    }

    pages.push({
      id: createConversaoId('pg'),
      pageNumber: i + 1,
      html: sanitizeConverterHtml(blocks.join('') || `<p>Slide ${i + 1}</p>`),
      floatingElements: floating,
    });
  }

  if (pages.length === 0) {
    pages.push({
      id: createConversaoId('pg'),
      pageNumber: 1,
      html: '<p>(Apresentação sem slides legíveis)</p>',
      floatingElements: [],
    });
  }

  const stats = countStatsFromPages(pages);
  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'pptx',
    layout,
    pages,
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'pptx',
      detectedFormatLabel: INPUT_FORMAT_LABELS.pptx,
      pageCount: pages.length,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: stats.imageCount,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes: [`${pages.length} slide(s) convertidos em páginas paisagem editáveis com imagens móveis.`],
      needsOcrRecommended: false,
      engineUsed: 'Motor Nativo PowerPoint (.pptx)',
    },
  };
}

async function parseOdpFile(file: File): Promise<ParsedDocumentBundle> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const contentStr = await readZipXmlText(zip, 'content.xml');
  if (!contentStr) throw new Error('Apresentação .odp inválida.');

  const parser = new DOMParser();
  const doc = parser.parseFromString(contentStr, 'application/xml');
  const drawPages = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'page'
  );

  const layout = createDefaultPageLayout();
  layout.orientation = 'landscape';
  layout.marginTopMm = 15;
  layout.marginRightMm = 18;
  layout.marginBottomMm = 15;
  layout.marginLeftMm = 18;

  const pages: ConvertedPage[] = [];
  for (let i = 0; i < drawPages.length; i++) {
    const dp = drawPages[i];
    const blocks: string[] = [];
    const floating: FloatingElement[] = [];

    for (const pEl of Array.from(dp.getElementsByTagName('*')).filter((e) => e.localName === 'p')) {
      const txt = (pEl.textContent || '').trim();
      if (txt) {
        blocks.push(`<p style="margin:0 0 6pt 0;font-size:12pt;">${escapeConverterHtmlText(txt)}</p>`);
      }
    }

    for (const frame of Array.from(dp.getElementsByTagName('*')).filter((e) => e.localName === 'frame')) {
      const imgEl = firstDescendantByLocal(frame, 'image');
      const href = imgEl ? attrLocal(imgEl, 'href') : null;
      if (href) {
        const src = await zipEntryToSafeImageDataUrl(zip, href);
        if (src) {
          floating.push({
            id: createConversaoId('img'),
            kind: 'image',
            xPx: Math.max(16, parseCssLengthToPx(attrLocal(frame, 'x')) || 460),
            yPx: Math.max(16, parseCssLengthToPx(attrLocal(frame, 'y')) || 80),
            widthPx: Math.max(60, Math.min(720, parseCssLengthToPx(attrLocal(frame, 'width')) || 320)),
            heightPx: Math.max(60, Math.min(540, parseCssLengthToPx(attrLocal(frame, 'height')) || 220)),
            rotationDeg: 0,
            opacity: 1,
            layer: 'front',
            src,
            alt: `Imagem do slide ${i + 1}`,
            objectFit: 'contain',
            borderRadiusPx: 0,
          });
        }
      }
    }

    pages.push({
      id: createConversaoId('pg'),
      pageNumber: i + 1,
      html: sanitizeConverterHtml(blocks.join('') || `<p>Slide ${i + 1}</p>`),
      floatingElements: floating,
    });
  }

  const stats = countStatsFromPages(pages);
  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: 'odp',
    layout,
    pages: pages.length > 0 ? pages : [{ id: createConversaoId('pg'), pageNumber: 1, html: '<p><br></p>', floatingElements: [] }],
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: 'odp',
      detectedFormatLabel: INPUT_FORMAT_LABELS.odp,
      pageCount: Math.max(1, pages.length),
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: stats.imageCount,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes: [`${pages.length} slide(s) do LibreOffice Impress importados em modo paisagem.`],
      needsOcrRecommended: false,
      engineUsed: 'Motor Nativo LibreOffice Impress (.odp)',
    },
  };
}

// ── 6. RTF, HTML, Markdown, TXT, Legacy DOC, Images ─────────────────────────

function decodeRtfToHtml(rtf: string): string {
  // Decode RTF hex escapes \'xx using Windows-1252 and Unicode \uN
  let cleaned = rtf
    .replace(/\{\\\*\\[^}]*\}/g, '')
    .replace(/\{\\(?:fonttbl|colortbl|stylesheet|info|header|footer|pict)[\s\S]*?\}\s*/gi, '');

  cleaned = cleaned.replace(/\\u(-?\d+)\??/g, (_, numStr) => {
    let code = parseInt(numStr, 10);
    if (code < 0) code += 65536;
    return String.fromCharCode(code);
  });

  cleaned = cleaned.replace(/\\'([0-9a-f]{2})/gi, (_, hex) => {
    const byte = parseInt(hex, 16);
    try {
      return new TextDecoder('windows-1252').decode(new Uint8Array([byte]));
    } catch {
      return String.fromCharCode(byte);
    }
  });

  cleaned = cleaned
    .replace(/\\par\b\s?/g, '\n')
    .replace(/\\line\b\s?/g, '\n')
    .replace(/\\tab\b\s?/g, '    ')
    .replace(/\\[a-z]+-?\d*\s?/gi, '')
    .replace(/[{}]/g, '');

  const paragraphs = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].length > 0));

  return paragraphs.length > 0
    ? paragraphs.map((p) => `<p style="margin:0 0 6pt 0;">${p ? escapeConverterHtmlText(p) : '<br>'}</p>`).join('')
    : '<p><br></p>';
}

function markdownToHtml(md: string): string {
  const lines = md.split(/\r?\n/);
  const out: string[] = [];
  let inList = false;

  const inlineMd = (raw: string) =>
    escapeConverterHtmlText(raw)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/__(.+?)__/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<code style="background-color:#f3f4f6;padding:1px 4px;">$1</code>');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      continue;
    }
    const hMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (hMatch) {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      const lvl = hMatch[1].length;
      const sz = Math.max(11, 20 - lvl * 2);
      out.push(
        `<h${lvl} style="margin:0 0 8pt 0;font-size:${sz}pt;font-weight:700;">${inlineMd(hMatch[2])}</h${lvl}>`
      );
      continue;
    }
    const liMatch = line.match(/^[-*•]\s+(.+)$/);
    if (liMatch) {
      if (!inList) {
        out.push('<ul style="margin:4pt 0 8pt 18pt;">');
        inList = true;
      }
      out.push(`<li>${inlineMd(liMatch[1])}</li>`);
      continue;
    }
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
    out.push(`<p style="margin:0 0 6pt 0;">${inlineMd(line)}</p>`);
  }
  if (inList) out.push('</ul>');
  return out.join('') || '<p><br></p>';
}

async function parseImageFile(
  file: File,
  format: SupportedInputFormat
): Promise<ParsedDocumentBundle> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem.'));
    reader.readAsDataURL(file);
  });

  const dims = await new Promise<{ w: number; h: number }>((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 });
    img.onerror = () => resolve({ w: 800, h: 600 });
    img.src = dataUrl;
  });

  const layout = createDefaultPageLayout();
  if (dims.w > dims.h * 1.15) {
    layout.orientation = 'landscape';
  }
  const pagePx = getEffectivePageDimensionsPx(layout);
  const padX = mmToPx(layout.marginLeftMm);
  const padY = mmToPx(layout.marginTopMm);
  const maxW = pagePx.widthPx - padX * 2;
  const maxH = pagePx.heightPx - padY * 2;
  const ratio = Math.min(maxW / dims.w, maxH / dims.h, 1);
  const drawW = Math.max(80, Math.round(dims.w * ratio));
  const drawH = Math.max(80, Math.round(dims.h * ratio));

  const floatingImg: FloatingElement = {
    id: createConversaoId('img'),
    kind: 'image',
    xPx: Math.round((pagePx.widthPx - drawW) / 2),
    yPx: Math.round((pagePx.heightPx - drawH) / 2),
    widthPx: drawW,
    heightPx: drawH,
    rotationDeg: 0,
    opacity: 1,
    layer: 'front',
    src: dataUrl,
    alt: file.name,
    objectFit: 'contain',
    borderRadiusPx: 0,
  };

  const pages: ConvertedPage[] = [
    {
      id: createConversaoId('pg'),
      pageNumber: 1,
      html: '<p><br></p>',
      floatingElements: [floatingImg],
      backgroundImageUrl: dataUrl,
      showBackground: false,
      backgroundOpacity: 1,
    },
  ];

  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: format,
    layout,
    pages,
    report: {
      status: 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: format,
      detectedFormatLabel: INPUT_FORMAT_LABELS[format],
      pageCount: 1,
      wordCount: 0,
      tableCount: 0,
      imageCount: 1,
      detectedLayoutSummary: `${buildLayoutSummary(layout)} • ${dims.w}×${dims.h} px`,
      notes: [
        'Imagem posicionada como camada móvel e redimensionável na folha. Você pode arrastá-la, redimensionar, adicionar texto ou clicar em "Reconstruir texto com IA (OCR)" para extrair o texto da foto.',
      ],
      needsOcrRecommended: true,
      engineUsed: 'Leitor de Imagem de Alta Definição',
    },
  };
}

async function parseGenericOrTextFile(
  file: File,
  format: SupportedInputFormat
): Promise<ParsedDocumentBundle> {
  const rawText = await file.text();
  const layout = createDefaultPageLayout();
  let html = '';
  let engineUsed = 'Leitor de Texto Estruturado';
  const notes: string[] = [];

  if (format === 'html' || (format === 'doc' && /<html|<body|<p\b|<table\b/i.test(rawText.slice(0, 2000)))) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawText, 'text/html');
    html = sanitizeConverterHtml(doc.body?.innerHTML || rawText);
    engineUsed = format === 'doc' ? 'Leitor Word HTML (.doc)' : 'Leitor HTML Seguro';
    notes.push('Estrutura HTML, tabelas e formatações lidas e higienizadas com segurança.');
  } else if (format === 'rtf' || rawText.trimStart().startsWith('{\\rtf')) {
    html = sanitizeConverterHtml(decodeRtfToHtml(rawText));
    engineUsed = 'Leitor Rich Text (.rtf)';
    notes.push('Documento RTF decodificado com suporte completo a acentuação em português.');
  } else if (format === 'md') {
    html = sanitizeConverterHtml(markdownToHtml(rawText));
    engineUsed = 'Leitor Markdown (.md)';
    notes.push('Títulos, listas e ênfases do Markdown convertidos em página editável.');
  } else if (format === 'doc') {
    // Legacy binary OLE .doc fallback: extract readable runs cleanly
    const bytes = new Uint8Array(await file.arrayBuffer());
    const decoded = new TextDecoder('latin1').decode(bytes);
    const matches = decoded.match(/[A-Za-zÀ-ÿ0-9.,;:!?()\-/'"%ºª°\s]{12,}/g) || [];
    const cleanedLines = matches
      .map((m) => m.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length >= 10 && !/^(?:Root Entry|WordDocument|Microsoft|Normal\.dot)/i.test(l));
    html = sanitizeConverterHtml(
      cleanedLines.length > 0
        ? cleanedLines.map((l) => `<p style="margin:0 0 6pt 0;">${escapeConverterHtmlText(l)}</p>`).join('')
        : '<p>(Não foi possível extrair texto limpo deste .doc binário antigo. Salve como .docx ou .odt para fidelidade total.)</p>'
    );
    engineUsed = 'Leitor Word Legado (.doc)';
    notes.push(
      'Arquivo .doc em formato binário legado detectado. Revise o texto na folha ou salve no LibreOffice/Word como .odt/.docx para fidelidade completa de imagens e tabelas.'
    );
  } else {
    const lines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/);
    html = sanitizeConverterHtml(
      lines
        .map((line) =>
          line.trim()
            ? `<p style="margin:0 0 5pt 0;">${escapeConverterHtmlText(line)}</p>`
            : '<p style="margin:0 0 5pt 0;"><br></p>'
        )
        .join('')
    );
    notes.push('Texto lido preservando parágrafos e quebras de linha originais.');
  }

  const rawPages: ConvertedPage[] = [
    {
      id: createConversaoId('pg'),
      pageNumber: 1,
      html,
      floatingElements: [],
    },
  ];
  const pages = autoPaginatePages(rawPages, layout);
  const stats = countStatsFromPages(pages);

  return {
    sourceFileName: file.name,
    baseFileName: stripFileExtension(file.name),
    sourceFormat: format,
    layout,
    pages,
    report: {
      status: format === 'doc' && engineUsed.includes('Legado') ? 'warning' : 'success',
      fileName: file.name,
      fileSizeBytes: file.size,
      detectedFormat: format,
      detectedFormatLabel: INPUT_FORMAT_LABELS[format],
      pageCount: 1,
      wordCount: stats.wordCount,
      tableCount: stats.tableCount,
      imageCount: stats.imageCount,
      detectedLayoutSummary: buildLayoutSummary(layout),
      notes,
      needsOcrRecommended: false,
      engineUsed,
    },
  };
}

// ── Public Entry Point ───────────────────────────────────────────────────────

export async function parseUploadedDocument(file: File): Promise<ParsedDocumentBundle> {
  if (!file) {
    throw new Error('Nenhum arquivo selecionado.');
  }
  if (file.size === 0) {
    throw new Error('O arquivo enviado está vazio.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('O arquivo excede o limite de 35 MB para conversão no navegador.');
  }

  const format = detectInputFormat(file);

  switch (format) {
    case 'odt':
      return parseOdtFile(file);
    case 'docx':
      return parseDocxFile(file);
    case 'pdf':
      return parsePdfFile(file);
    case 'xlsx':
      return parseXlsxFile(file);
    case 'ods':
      return parseOdsFile(file);
    case 'csv':
      return parseCsvFile(file);
    case 'pptx':
      return parsePptxFile(file);
    case 'odp':
      return parseOdpFile(file);
    case 'png':
    case 'jpg':
    case 'webp':
    case 'gif':
    case 'bmp':
      return parseImageFile(file, format);
    case 'rtf':
    case 'html':
    case 'md':
    case 'txt':
    case 'doc':
    default:
      return parseGenericOrTextFile(file, format);
  }
}
