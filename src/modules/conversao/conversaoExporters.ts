import JSZip from 'jszip';
import { jsPDF } from 'jspdf';
import { toCanvas, toJpeg, toPng } from 'html-to-image';
import {
  ConvertedPage,
  FloatingElement,
  PageLayoutSettings,
  TargetConvertFormat,
  getEffectivePageDimensionsMm,
  pxToMm,
  sanitizeDownloadBaseName,
} from './conversaoTypes';
import { escapeConverterHtmlText, sanitizeConverterHtml } from './conversaoSanitizer';

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseDataUrlImage(dataUrl: string): { ext: string; mime: string; base64: string } | null {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif|bmp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
  const ext =
    mime === 'image/png'
      ? 'png'
      : mime === 'image/jpeg'
        ? 'jpg'
        : mime === 'image/webp'
          ? 'webp'
          : mime === 'image/gif'
            ? 'gif'
            : 'bmp';
  return { ext, mime, base64: m[2] };
}

function mmToTwips(mm: number): number {
  return Math.round((mm / 25.4) * 1440);
}

function pxToEmu(px: number): number {
  return Math.round((px / 96) * 914400);
}

function cssColorToHex6(raw: string | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(clean)) return clean.slice(1).toUpperCase();
  if (/^#[0-9a-f]{3}$/.test(clean)) {
    return (clean[1] + clean[1] + clean[2] + clean[2] + clean[3] + clean[3]).toUpperCase();
  }
  const rgb = clean.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgb) {
    const hex = [rgb[1], rgb[2], rgb[3]]
      .map((n) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0'))
      .join('');
    return hex.toUpperCase();
  }
  return null;
}

// ── 1. WYSIWYG High-DPI PDF Export (Exact Page Fidelity) ─────────────────────

export async function exportPagesToPdf(
  pageNodes: HTMLElement[],
  layout: PageLayoutSettings,
  baseFileName: string
): Promise<void> {
  if (pageNodes.length === 0) {
    throw new Error('Nenhuma página disponível para exportar em PDF.');
  }

  const { widthMm, heightMm } = getEffectivePageDimensionsMm(layout);
  const pdf = new jsPDF({
    orientation: layout.orientation,
    unit: 'mm',
    format: [widthMm, heightMm],
    compress: true,
  });

  for (let i = 0; i < pageNodes.length; i++) {
    const node = pageNodes[i];
    node.classList.add('conv-exporting-clean');
    try {
      const dataUrl = await toJpeg(node, {
        quality: 0.95,
        pixelRatio: 2.2,
        backgroundColor: layout.pageBackgroundColor || '#ffffff',
        skipFonts: true,
        filter: (el) => {
          if (el instanceof HTMLElement && el.dataset?.convExcludeExport === 'true') {
            return false;
          }
          return true;
        },
      });
      if (i > 0) {
        pdf.addPage([widthMm, heightMm], layout.orientation);
      }
      pdf.addImage(dataUrl, 'JPEG', 0, 0, widthMm, heightMm, undefined, 'FAST');
    } finally {
      node.classList.remove('conv-exporting-clean');
    }
  }

  pdf.save(`${sanitizeDownloadBaseName(baseFileName)}.pdf`);
}

// ── 2. Image Export (PNG / JPG / WEBP — single image or ZIP of all pages) ────

export async function exportPagesToImages(
  pageNodes: HTMLElement[],
  format: 'png' | 'jpg' | 'webp',
  baseFileName: string
): Promise<void> {
  if (pageNodes.length === 0) {
    throw new Error('Nenhuma página disponível para exportar como imagem.');
  }

  const cleanBase = sanitizeDownloadBaseName(baseFileName);
  const renderedBlobs: { name: string; blob: Blob }[] = [];

  for (let i = 0; i < pageNodes.length; i++) {
    const node = pageNodes[i];
    node.classList.add('conv-exporting-clean');
    try {
      let blob: Blob | null = null;
      if (format === 'png') {
        const url = await toPng(node, {
          pixelRatio: 2.3,
          backgroundColor: '#ffffff',
          skipFonts: true,
          filter: (el) => !(el instanceof HTMLElement && el.dataset?.convExcludeExport === 'true'),
        });
        blob = await (await fetch(url)).blob();
      } else if (format === 'jpg') {
        const url = await toJpeg(node, {
          quality: 0.94,
          pixelRatio: 2.3,
          backgroundColor: '#ffffff',
          skipFonts: true,
          filter: (el) => !(el instanceof HTMLElement && el.dataset?.convExcludeExport === 'true'),
        });
        blob = await (await fetch(url)).blob();
      } else {
        const canvas = await toCanvas(node, {
          pixelRatio: 2.3,
          backgroundColor: '#ffffff',
          skipFonts: true,
          filter: (el) => !(el instanceof HTMLElement && el.dataset?.convExcludeExport === 'true'),
        });
        blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob((b) => resolve(b), 'image/webp', 0.93)
        );
      }

      if (blob) {
        const suffix =
          pageNodes.length === 1 ? '' : `_pag_${String(i + 1).padStart(2, '0')}`;
        renderedBlobs.push({
          name: `${cleanBase}${suffix}.${format}`,
          blob,
        });
      }
    } finally {
      node.classList.remove('conv-exporting-clean');
    }
  }

  if (renderedBlobs.length === 1) {
    triggerBlobDownload(renderedBlobs[0].blob, renderedBlobs[0].name);
    return;
  }

  const zip = new JSZip();
  for (const item of renderedBlobs) {
    zip.file(item.name, item.blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(zipBlob, `${cleanBase}_${format}_paginas.zip`);
}

// ── 3. Native OpenXML Word (.docx) Export ────────────────────────────────────

interface DocxMediaItem {
  rId: string;
  fileName: string;
  ext: string;
  mime: string;
  base64: string;
}

function buildDocxDrawingXml(
  rId: string,
  docPrId: number,
  widthPx: number,
  heightPx: number,
  floating?: { xPx: number; yPx: number; behind: boolean }
): string {
  const cx = Math.max(91440, pxToEmu(widthPx));
  const cy = Math.max(91440, pxToEmu(heightPx));
  const graphic = `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${docPrId}" name="Imagem ${docPrId}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;

  if (floating) {
    const posX = pxToEmu(Math.max(0, floating.xPx));
    const posY = pxToEmu(Math.max(0, floating.yPx));
    return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="${251658240 + docPrId}" behindDoc="${floating.behind ? '1' : '0'}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="page"><wp:posOffset>${posX}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${posY}</wp:posOffset></wp:positionV><wp:extent cx="${cx}" cy="${cy}"/><wp:wrapNone/><wp:docPr id="${docPrId}" name="Imagem ${docPrId}"/>${graphic}</wp:anchor></w:drawing></w:r>`;
  }

  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docPrId}" name="Imagem ${docPrId}"/>${graphic}</wp:inline></w:drawing></w:r>`;
}

export async function exportPagesToDocx(
  pages: ConvertedPage[],
  layout: PageLayoutSettings,
  baseFileName: string
): Promise<void> {
  const mediaList: DocxMediaItem[] = [];
  let nextMediaNum = 1;
  let nextDocPrId = 1;

  const registerMedia = (dataUrl: string): DocxMediaItem | null => {
    const parsed = parseDataUrlImage(dataUrl);
    if (!parsed) return null;
    const item: DocxMediaItem = {
      rId: `rIdImg${nextMediaNum}`,
      fileName: `image${nextMediaNum}.${parsed.ext}`,
      ext: parsed.ext,
      mime: parsed.mime,
      base64: parsed.base64,
    };
    nextMediaNum++;
    mediaList.push(item);
    return item;
  };

  interface RunStyle {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strike?: boolean;
    colorHex?: string;
    fontSizeHalfPt?: number;
    fontFamily?: string;
  }

  const renderRunsFromNode = (node: Node, style: RunStyle): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent || '';
      if (!txt) return '';
      const rPrParts: string[] = [];
      if (style.fontFamily) {
        const f = escapeXml(style.fontFamily);
        rPrParts.push(`<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>`);
      }
      if (style.bold) rPrParts.push('<w:b/>');
      if (style.italic) rPrParts.push('<w:i/>');
      if (style.underline) rPrParts.push('<w:u w:val="single"/>');
      if (style.strike) rPrParts.push('<w:strike/>');
      if (style.colorHex) rPrParts.push(`<w:color w:val="${style.colorHex}"/>`);
      if (style.fontSizeHalfPt) {
        rPrParts.push(`<w:sz w:val="${style.fontSizeHalfPt}"/><w:szCs w:val="${style.fontSizeHalfPt}"/>`);
      }
      const rPr = rPrParts.length > 0 ? `<w:rPr>${rPrParts.join('')}</w:rPr>` : '';
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(txt)}</w:t></w:r>`;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'BR') return '<w:r><w:br/></w:r>';
    if (tag === 'IMG') {
      const src = el.getAttribute('src') || '';
      const media = registerMedia(src);
      if (!media) return '';
      const wPx = parseInt(el.getAttribute('width') || el.style.width || '240', 10) || 240;
      const hPx = parseInt(el.getAttribute('height') || el.style.height || '160', 10) || 160;
      return buildDocxDrawingXml(media.rId, nextDocPrId++, wPx, hPx);
    }

    const nextStyle: RunStyle = { ...style };
    if (tag === 'STRONG' || tag === 'B' || /^H[1-6]$/.test(tag)) nextStyle.bold = true;
    if (tag === 'EM' || tag === 'I') nextStyle.italic = true;
    if (tag === 'U') nextStyle.underline = true;
    if (tag === 'S' || tag === 'STRIKE') nextStyle.strike = true;

    const fw = el.style?.fontWeight;
    if (fw === 'bold' || parseInt(fw || '0', 10) >= 600) nextStyle.bold = true;
    if (el.style?.fontStyle === 'italic') nextStyle.italic = true;
    if (el.style?.textDecoration?.includes('underline')) nextStyle.underline = true;
    if (el.style?.textDecoration?.includes('line-through')) nextStyle.strike = true;
    const hex = cssColorToHex6(el.style?.color);
    if (hex) nextStyle.colorHex = hex;
    if (el.style?.fontFamily) {
      nextStyle.fontFamily = el.style.fontFamily.split(',')[0].replace(/['"]/g, '').trim();
    }
    const fsMatch = el.style?.fontSize?.match(/^(\d+(?:\.\d+)?)pt$/i);
    if (fsMatch) {
      nextStyle.fontSizeHalfPt = Math.round(parseFloat(fsMatch[1]) * 2);
    }

    return Array.from(el.childNodes)
      .map((ch) => renderRunsFromNode(ch, nextStyle))
      .join('');
  };

  const renderBlockToOoxml = (el: HTMLElement): string => {
    const tag = el.tagName.toUpperCase();
    if (tag === 'TABLE') {
      const trXmls: string[] = [];
      for (const tr of Array.from(el.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr'))) {
        const tcXmls: string[] = [];
        for (const cell of Array.from(tr.children)) {
          const cEl = cell as HTMLElement;
          const colspan = Math.max(1, parseInt(cEl.getAttribute('colspan') || '1', 10) || 1);
          const bgHex = cssColorToHex6(cEl.style?.backgroundColor);
          const tcPrParts: string[] = [];
          if (colspan > 1) tcPrParts.push(`<w:gridSpan w:val="${colspan}"/>`);
          if (bgHex) tcPrParts.push(`<w:shd w:val="clear" w:color="auto" w:fill="${bgHex}"/>`);
          const innerBlocks = Array.from(cEl.children).filter((ch) =>
            ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(ch.tagName.toUpperCase())
          );
          const cellBody =
            innerBlocks.length > 0
              ? innerBlocks.map((b) => renderBlockToOoxml(b as HTMLElement)).join('')
              : `<w:p>${renderRunsFromNode(cEl, cEl.tagName.toUpperCase() === 'TH' ? { bold: true } : {})}</w:p>`;
          tcXmls.push(`<w:tc><w:tcPr>${tcPrParts.join('')}</w:tcPr>${cellBody}</w:tc>`);
        }
        if (tcXmls.length > 0) trXmls.push(`<w:tr>${tcXmls.join('')}</w:tr>`);
      }
      const hasVisibleBorders = Array.from(el.querySelectorAll('td, th')).some((c) => {
        const st = (c as HTMLElement).getAttribute('style') || '';
        return /border(?:-(?:top|right|bottom|left))?\s*:\s*(?!none\b|0(?:px|pt|mm|cm)?\b)/i.test(st);
      });
      const bordersXml = hasVisibleBorders
        ? '<w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="333333"/><w:left w:val="single" w:sz="4" w:space="0" w:color="333333"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="333333"/><w:right w:val="single" w:sz="4" w:space="0" w:color="333333"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="333333"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="333333"/></w:tblBorders>'
        : '<w:tblBorders><w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/></w:tblBorders>';
      return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/>${bordersXml}</w:tblPr>${trXmls.join('')}</w:tbl>`;
    }

    if (tag === 'UL' || tag === 'OL') {
      return Array.from(el.children)
        .map((li, idx) => {
          const prefix = tag === 'OL' ? `${idx + 1}. ` : '• ';
          return `<w:p><w:pPr><w:ind w:left="420"/></w:pPr><w:r><w:t xml:space="preserve">${escapeXml(prefix)}</w:t></w:r>${renderRunsFromNode(li, {})}</w:p>`;
        })
        .join('');
    }

    const align = (el.style?.textAlign || el.getAttribute('align') || '').toLowerCase();
    const jcVal =
      align === 'center'
        ? 'center'
        : align === 'right'
          ? 'right'
          : align === 'justify'
            ? 'both'
            : 'left';
    const baseStyle: RunStyle = {};
    if (/^H[1-6]$/.test(tag)) {
      baseStyle.bold = true;
      const lvl = parseInt(tag[1], 10);
      baseStyle.fontSizeHalfPt = Math.max(22, (19 - lvl * 2) * 2);
    }
    const runs = renderRunsFromNode(el, baseStyle);
    return `<w:p><w:pPr><w:jc w:val="${jcVal}"/><w:spacing w:after="100"/></w:pPr>${runs}</w:p>`;
  };

  const bodyParts: string[] = [];
  const parser = new DOMParser();

  pages.forEach((page, pIdx) => {
    if (pIdx > 0) {
      bodyParts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    }

    // Floating elements (images & textboxes)
    const floatingRuns: string[] = [];
    for (const fl of page.floatingElements) {
      if (fl.kind === 'image' && fl.src) {
        const media = registerMedia(fl.src);
        if (media) {
          floatingRuns.push(
            buildDocxDrawingXml(media.rId, nextDocPrId++, fl.widthPx, fl.heightPx, {
              xPx: fl.xPx,
              yPx: fl.yPx,
              behind: fl.layer === 'behind',
            })
          );
        }
      } else if (fl.kind === 'textbox' && fl.textHtml) {
        const tbDoc = parser.parseFromString(sanitizeConverterHtml(fl.textHtml), 'text/html');
        const txt = (tbDoc.body.textContent || '').trim();
        if (txt) {
          bodyParts.push(
            `<w:p><w:r><w:t xml:space="preserve">${escapeXml(txt)}</w:t></w:r></w:p>`
          );
        }
      }
    }
    if (floatingRuns.length > 0) {
      bodyParts.push(`<w:p>${floatingRuns.join('')}</w:p>`);
    }

    const doc = parser.parseFromString(sanitizeConverterHtml(page.html), 'text/html');
    for (const child of Array.from(doc.body.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = (child.textContent || '').trim();
        if (txt) {
          bodyParts.push(`<w:p><w:r><w:t xml:space="preserve">${escapeXml(txt)}</w:t></w:r></w:p>`);
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        bodyParts.push(renderBlockToOoxml(child as HTMLElement));
      }
    }
  });

  const { widthMm, heightMm } = getEffectivePageDimensionsMm(layout);
  const sectPr = `<w:sectPr><w:pgSz w:w="${mmToTwips(widthMm)}" w:h="${mmToTwips(heightMm)}"${layout.orientation === 'landscape' ? ' w:orient="landscape"' : ''}/><w:pgMar w:top="${mmToTwips(layout.marginTopMm)}" w:right="${mmToTwips(layout.marginRightMm)}" w:bottom="${mmToTwips(layout.marginBottomMm)}" w:left="${mmToTwips(layout.marginLeftMm)}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>${bodyParts.join('')}${sectPr}</w:body>
</w:document>`;

  const relEntries = mediaList
    .map(
      (m) =>
        `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.fileName}"/>`
    )
    .join('');

  const documentRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  ${relEntries}
</Relationships>`;

  const uniqueExts = Array.from(new Set(mediaList.map((m) => `${m.ext}|${m.mime}`)));
  const extraDefaults = uniqueExts
    .map((pair) => {
      const [ext, mime] = pair.split('|');
      return `<Default Extension="${ext}" ContentType="${mime}"/>`;
    })
    .join('');

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${extraDefaults}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const defaultFont = escapeXml(layout.defaultFontFamily || 'Arial');
  const defaultHalfPt = Math.round((parseFloat(layout.defaultFontSizePt) || 11) * 2);
  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr><w:rFonts w:ascii="${defaultFont}" w:hAnsi="${defaultFont}" w:cs="${defaultFont}"/><w:sz w:val="${defaultHalfPt}"/><w:szCs w:val="${defaultHalfPt}"/></w:rPr></w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('word/document.xml', documentXml);
  zip.file('word/styles.xml', stylesXml);
  zip.file('word/_rels/document.xml.rels', documentRelsXml);
  for (const media of mediaList) {
    zip.file(`word/media/${media.fileName}`, media.base64, { base64: true });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  triggerBlobDownload(blob, `${sanitizeDownloadBaseName(baseFileName)}.docx`);
}

// ── 4. Native LibreOffice Writer (.odt) Export ───────────────────────────────

export async function exportPagesToOdt(
  pages: ConvertedPage[],
  layout: PageLayoutSettings,
  baseFileName: string
): Promise<void> {
  const pictures: { path: string; mime: string; base64: string }[] = [];
  let picIdx = 1;

  const registerPic = (dataUrl: string): string | null => {
    const parsed = parseDataUrlImage(dataUrl);
    if (!parsed) return null;
    const p = `Pictures/img_${picIdx++}.${parsed.ext}`;
    pictures.push({ path: p, mime: parsed.mime, base64: parsed.base64 });
    return p;
  };

  const renderInlineOdt = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return escapeXml(node.textContent || '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'BR') return '<text:line-break/>';
    if (tag === 'IMG') {
      const picPath = registerPic(el.getAttribute('src') || '');
      if (!picPath) return '';
      const wMm = pxToMm(parseInt(el.getAttribute('width') || el.style.width || '220', 10) || 220);
      const hMm = pxToMm(parseInt(el.getAttribute('height') || el.style.height || '150', 10) || 150);
      return `<draw:frame text:anchor-type="as-char" svg:width="${wMm}mm" svg:height="${hMm}mm"><draw:image xlink:href="${picPath}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
    }
    const inner = Array.from(el.childNodes).map(renderInlineOdt).join('');
    if (tag === 'STRONG' || tag === 'B') return `<text:span text:style-name="T_Bold">${inner}</text:span>`;
    if (tag === 'EM' || tag === 'I') return `<text:span text:style-name="T_Italic">${inner}</text:span>`;
    if (tag === 'U') return `<text:span text:style-name="T_Underline">${inner}</text:span>`;
    return inner;
  };

  const renderBlockOdt = (el: HTMLElement, forceBreakBefore = false): string => {
    const tag = el.tagName.toUpperCase();
    if (tag === 'TABLE') {
      const trs = Array.from(el.querySelectorAll(':scope > tr, :scope > thead > tr, :scope > tbody > tr'));
      const maxCols = Math.max(
        1,
        ...trs.map((tr) =>
          Array.from(tr.children).reduce(
            (sum, c) => sum + (parseInt((c as HTMLElement).getAttribute('colspan') || '1', 10) || 1),
            0
          )
        )
      );
      const rowsXml = trs
        .map((tr) => {
          const cellsXml = Array.from(tr.children)
            .map((cell) => {
              const cEl = cell as HTMLElement;
              const cs = parseInt(cEl.getAttribute('colspan') || '1', 10) || 1;
              const spanAttr = cs > 1 ? ` table:number-columns-spanned="${cs}"` : '';
              return `<table:table-cell table:style-name="TblCell"${spanAttr}><text:p text:style-name="P_Left">${renderInlineOdt(cEl)}</text:p></table:table-cell>`;
            })
            .join('');
          return `<table:table-row>${cellsXml}</table:table-row>`;
        })
        .join('');
      return `<table:table table:style-name="TblDefault"><table:table-column table:number-columns-repeated="${maxCols}"/>${rowsXml}</table:table>`;
    }

    const align = (el.style?.textAlign || el.getAttribute('align') || 'left').toLowerCase();
    const baseName =
      align === 'center'
        ? 'P_Center'
        : align === 'right'
          ? 'P_Right'
          : align === 'justify'
            ? 'P_Justify'
            : 'P_Left';
    const styleName = forceBreakBefore ? `${baseName}_Break` : baseName;

    if (tag === 'UL' || tag === 'OL') {
      const items = Array.from(el.children)
        .map(
          (li, idx) =>
            `<text:p text:style-name="${idx === 0 && forceBreakBefore ? 'P_Left_Break' : 'P_Left'}">${tag === 'OL' ? `${idx + 1}. ` : '• '}${renderInlineOdt(li)}</text:p>`
        )
        .join('');
      return items;
    }

    if (/^H[1-6]$/.test(tag)) {
      return `<text:h text:outline-level="${tag[1]}" text:style-name="${forceBreakBefore ? 'P_Heading_Break' : 'P_Heading'}">${renderInlineOdt(el)}</text:h>`;
    }

    return `<text:p text:style-name="${styleName}">${renderInlineOdt(el)}</text:p>`;
  };

  const bodyParts: string[] = [];
  const parser = new DOMParser();

  pages.forEach((page, pIdx) => {
    let needsBreak = pIdx > 0;
    for (const fl of page.floatingElements) {
      if (fl.kind === 'image' && fl.src) {
        const picPath = registerPic(fl.src);
        if (picPath) {
          bodyParts.push(
            `<text:p text:style-name="${needsBreak ? 'P_Left_Break' : 'P_Left'}"><draw:frame text:anchor-type="paragraph" svg:x="${pxToMm(fl.xPx)}mm" svg:y="${pxToMm(fl.yPx)}mm" svg:width="${pxToMm(fl.widthPx)}mm" svg:height="${pxToMm(fl.heightPx)}mm"><draw:image xlink:href="${picPath}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame></text:p>`
          );
          needsBreak = false;
        }
      } else if (fl.kind === 'textbox' && fl.textHtml) {
        const tbDoc = parser.parseFromString(sanitizeConverterHtml(fl.textHtml), 'text/html');
        bodyParts.push(
          `<text:p text:style-name="${needsBreak ? 'P_Left_Break' : 'P_Left'}">${escapeXml((tbDoc.body.textContent || '').trim())}</text:p>`
        );
        needsBreak = false;
      }
    }

    const doc = parser.parseFromString(sanitizeConverterHtml(page.html), 'text/html');
    const nodes = Array.from(doc.body.childNodes);
    nodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = (child.textContent || '').trim();
        if (txt) {
          bodyParts.push(
            `<text:p text:style-name="${needsBreak ? 'P_Left_Break' : 'P_Left'}">${escapeXml(txt)}</text:p>`
          );
          needsBreak = false;
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        bodyParts.push(renderBlockOdt(child as HTMLElement, needsBreak));
        needsBreak = false;
      }
    });
  });

  const { widthMm, heightMm } = getEffectivePageDimensionsMm(layout);
  const fontFam = escapeXml(layout.defaultFontFamily || 'Arial');
  const fontSz = escapeXml(layout.defaultFontSizePt || '11pt');

  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" office:version="1.2">
  <office:styles>
    <style:default-style style:family="paragraph">
      <style:text-properties fo:font-family="${fontFam}" fo:font-size="${fontSz}"/>
    </style:default-style>
  </office:styles>
  <office:automatic-styles>
    <style:page-layout style:name="pm1">
      <style:page-layout-properties fo:page-width="${widthMm}mm" fo:page-height="${heightMm}mm" style:print-orientation="${layout.orientation}" fo:margin-top="${layout.marginTopMm}mm" fo:margin-right="${layout.marginRightMm}mm" fo:margin-bottom="${layout.marginBottomMm}mm" fo:margin-left="${layout.marginLeftMm}mm"/>
    </style:page-layout>
  </office:automatic-styles>
  <office:master-styles>
    <style:master-page style:name="Standard" style:page-layout-name="pm1"/>
  </office:master-styles>
</office:document-styles>`;

  const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.2">
  <office:automatic-styles>
    <style:style style:name="P_Left" style:family="paragraph"><style:paragraph-properties fo:text-align="left" fo:margin-bottom="2.5mm"/></style:style>
    <style:style style:name="P_Center" style:family="paragraph"><style:paragraph-properties fo:text-align="center" fo:margin-bottom="2.5mm"/></style:style>
    <style:style style:name="P_Right" style:family="paragraph"><style:paragraph-properties fo:text-align="right" fo:margin-bottom="2.5mm"/></style:style>
    <style:style style:name="P_Justify" style:family="paragraph"><style:paragraph-properties fo:text-align="justify" fo:margin-bottom="2.5mm"/></style:style>
    <style:style style:name="P_Heading" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="3.5mm"/><style:text-properties fo:font-weight="bold" fo:font-size="14pt"/></style:style>
    <style:style style:name="P_Left_Break" style:family="paragraph"><style:paragraph-properties fo:text-align="left" fo:margin-bottom="2.5mm" fo:break-before="page"/></style:style>
    <style:style style:name="P_Center_Break" style:family="paragraph"><style:paragraph-properties fo:text-align="center" fo:margin-bottom="2.5mm" fo:break-before="page"/></style:style>
    <style:style style:name="P_Right_Break" style:family="paragraph"><style:paragraph-properties fo:text-align="right" fo:margin-bottom="2.5mm" fo:break-before="page"/></style:style>
    <style:style style:name="P_Justify_Break" style:family="paragraph"><style:paragraph-properties fo:text-align="justify" fo:margin-bottom="2.5mm" fo:break-before="page"/></style:style>
    <style:style style:name="P_Heading_Break" style:family="paragraph"><style:paragraph-properties fo:margin-bottom="3.5mm" fo:break-before="page"/><style:text-properties fo:font-weight="bold" fo:font-size="14pt"/></style:style>
    <style:style style:name="T_Bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
    <style:style style:name="T_Italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
    <style:style style:name="T_Underline" style:family="text"><style:text-properties style:text-underline-style="solid"/></style:style>
    <style:style style:name="TblDefault" style:family="table"><style:table-properties style:rel-width="100%"/></style:style>
    <style:style style:name="TblCell" style:family="table-cell"><style:table-cell-properties fo:border="0.5pt solid #333333" fo:padding="1.5mm"/></style:style>
  </office:automatic-styles>
  <office:body><office:text>${bodyParts.join('')}</office:text></office:body>
</office:document-content>`;

  const picManifest = pictures
    .map((p) => `<manifest:file-entry manifest:full-path="${p.path}" manifest:media-type="${p.mime}"/>`)
    .join('');

  const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  ${picManifest}
</manifest:manifest>`;

  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.file('META-INF/manifest.xml', manifestXml);
  zip.file('styles.xml', stylesXml);
  zip.file('content.xml', contentXml);
  for (const p of pictures) {
    zip.file(p.path, p.base64, { base64: true });
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.oasis.opendocument.text',
  });
  triggerBlobDownload(blob, `${sanitizeDownloadBaseName(baseFileName)}.odt`);
}

// ── 5. Native Excel (.xlsx) & Brazilian CSV (.csv) Export ────────────────────

function extractTabularRows(pages: ConvertedPage[]): string[][] {
  const parser = new DOMParser();
  const rows: string[][] = [];

  for (const page of pages) {
    const doc = parser.parseFromString(sanitizeConverterHtml(page.html), 'text/html');
    const tables = Array.from(doc.body.querySelectorAll('table'));
    if (tables.length > 0) {
      for (const tbl of tables) {
        for (const tr of Array.from(tbl.querySelectorAll('tr'))) {
          const cells = Array.from(tr.children).map((c) =>
            (c.textContent || '').replace(/\s+/g, ' ').trim()
          );
          if (cells.some(Boolean)) rows.push(cells);
        }
      }
    } else {
      const blocks = Array.from(doc.body.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li, div'));
      for (const b of blocks) {
        const txt = (b.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) rows.push([txt]);
      }
    }
  }
  return rows.length > 0 ? rows : [['Documento sem linhas tabulares']];
}

function colIndexToExcelLetters(index: number): string {
  let n = index + 1;
  let str = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    str = String.fromCharCode(65 + rem) + str;
    n = Math.floor((n - 1) / 26);
  }
  return str;
}

export async function exportPagesToXlsx(
  pages: ConvertedPage[],
  baseFileName: string
): Promise<void> {
  const rows = extractTabularRows(pages);
  const sheetRowsXml = rows
    .map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const cells = row
        .map((val, cIdx) => {
          const ref = `${colIndexToExcelLetters(cIdx)}${rowNum}`;
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`;
        })
        .join('');
      return `<row r="${rowNum}">${cells}</row>`;
    })
    .join('');

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRowsXml}</sheetData>
</worksheet>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Dados" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', rootRelsXml);
  zip.file('xl/workbook.xml', workbookXml);
  zip.file('xl/_rels/workbook.xml.rels', wbRelsXml);
  zip.file('xl/worksheets/sheet1.xml', sheetXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `${sanitizeDownloadBaseName(baseFileName)}.xlsx`);
}

export function exportPagesToCsv(pages: ConvertedPage[], baseFileName: string): void {
  const rows = extractTabularRows(pages);
  const csv =
    '\uFEFF' +
    rows
      .map((r) =>
        r
          .map((cell) => {
            const clean = cell.replace(/"/g, '""');
            return /[;"\n\r]/.test(clean) ? `"${clean}"` : clean;
          })
          .join(';')
      )
      .join('\r\n');
  triggerBlobDownload(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    `${sanitizeDownloadBaseName(baseFileName)}.csv`
  );
}

// ── 6. HTML, RTF, Markdown, TXT Exports ──────────────────────────────────────

function renderFloatingHtmlForExport(fl: FloatingElement): string {
  const basePos = `position:absolute;left:${fl.xPx}px;top:${fl.yPx}px;width:${fl.widthPx}px;height:${fl.heightPx}px;transform:rotate(${fl.rotationDeg}deg);opacity:${fl.opacity};z-index:${fl.layer === 'behind' ? 1 : 20};`;
  if (fl.kind === 'image' && fl.src) {
    return `<div style="${basePos}"><img src="${fl.src}" alt="${escapeConverterHtmlText(fl.alt || '')}" style="width:100%;height:100%;object-fit:${fl.objectFit || 'contain'};border-radius:${fl.borderRadiusPx || 0}px;" /></div>`;
  }
  if (fl.kind === 'textbox') {
    return `<div style="${basePos}padding:6px 8px;box-sizing:border-box;background:${fl.bgColor || 'transparent'};border:${fl.borderColor && fl.borderColor !== 'transparent' ? `1px solid ${fl.borderColor}` : 'none'};">${sanitizeConverterHtml(fl.textHtml || '')}</div>`;
  }
  return '';
}

export function exportPagesToHtml(
  pages: ConvertedPage[],
  layout: PageLayoutSettings,
  baseFileName: string
): void {
  const { widthMm, heightMm } = getEffectivePageDimensionsMm(layout);
  const borderPadMm = layout.pageBorderPaddingMm || 0;
  const hasPageBorder = Boolean(
    layout.pageBorderTop || layout.pageBorderRight || layout.pageBorderBottom || layout.pageBorderLeft
  );
  const pagesMarkup = pages
    .map(
      (p) => `
    <section class="page">
      ${layout.pageBackgroundImageUrl ? `<img src="${layout.pageBackgroundImageUrl}" class="bg-img" style="opacity:1" />` : ''}
      ${hasPageBorder ? `<div class="page-border"></div>` : ''}
      ${p.showBackground && p.backgroundImageUrl ? `<img src="${p.backgroundImageUrl}" class="bg-img" style="opacity:${p.backgroundOpacity ?? 1}" />` : ''}
      <div class="content">${sanitizeConverterHtml(p.html)}</div>
      ${p.floatingElements.map(renderFloatingHtmlForExport).join('')}
    </section>`
    )
    .join('\n');

  const doc = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${escapeConverterHtmlText(baseFileName)}</title>
<style>
  @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
  body { margin: 0; padding: 24px; background: #e5e7eb; font-family: ${layout.defaultFontFamily}, Arial, sans-serif; font-size: ${layout.defaultFontSizePt}; line-height: ${layout.defaultLineHeight}; color: #000; }
  .page { position: relative; width: ${widthMm}mm; height: ${heightMm}mm; margin: 0 auto 20px auto; background: ${layout.pageBackgroundColor || '#fff'}; box-shadow: 0 4px 18px rgba(0,0,0,0.14); box-sizing: border-box; padding: ${layout.marginTopMm + borderPadMm}mm ${layout.marginRightMm + borderPadMm}mm ${layout.marginBottomMm + borderPadMm}mm ${layout.marginLeftMm + borderPadMm}mm; overflow: hidden; page-break-after: always; }
  .page-border { position: absolute; top: ${layout.marginTopMm}mm; right: ${layout.marginRightMm}mm; bottom: ${layout.marginBottomMm}mm; left: ${layout.marginLeftMm}mm; border-top: ${layout.pageBorderTop || 'none'}; border-right: ${layout.pageBorderRight || 'none'}; border-bottom: ${layout.pageBorderBottom || 'none'}; border-left: ${layout.pageBorderLeft || 'none'}; pointer-events: none; box-sizing: border-box; z-index: 2; }
  .bg-img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: fill; pointer-events: none; z-index: 0; }
  .content { position: relative; z-index: 10; }
  .content p { margin: 0; }
  table { border-collapse: collapse; width: 100%; }
  @media print { body { padding: 0; background: #fff; } .page { margin: 0; box-shadow: none; } }
</style>
</head>
<body>${pagesMarkup}</body>
</html>`;

  triggerBlobDownload(
    new Blob([doc], { type: 'text/html;charset=utf-8' }),
    `${sanitizeDownloadBaseName(baseFileName)}.html`
  );
}

function encodeRtfUnicode(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (text[i] === '\\' || text[i] === '{' || text[i] === '}') {
      out += `\\${text[i]}`;
    } else if (code > 127) {
      out += `\\u${code > 32767 ? code - 65536 : code}?`;
    } else {
      out += text[i];
    }
  }
  return out;
}

export function exportPagesToRtf(pages: ConvertedPage[], baseFileName: string): void {
  const parser = new DOMParser();
  const bodyLines: string[] = [];

  pages.forEach((page, pIdx) => {
    if (pIdx > 0) bodyLines.push('\\page ');
    const doc = parser.parseFromString(sanitizeConverterHtml(page.html), 'text/html');
    const blocks = Array.from(doc.body.children);
    for (const el of blocks) {
      const text = (el.textContent || '').trim();
      const align = (el as HTMLElement).style?.textAlign || '';
      const q =
        align === 'center' ? '\\qc ' : align === 'right' ? '\\qr ' : align === 'justify' ? '\\qj ' : '\\ql ';
      const isHeading = /^H[1-6]$/.test(el.tagName.toUpperCase());
      bodyLines.push(`\\pard${q}${isHeading ? '\\b\\fs28 ' : '\\fs22 '}${encodeRtfUnicode(text)}${isHeading ? '\\b0' : ''}\\par`);
    }
  });

  const rtf = `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 Arial;}}\\f0\\fs22 ${bodyLines.join('\n')}}`;
  triggerBlobDownload(
    new Blob([rtf], { type: 'application/rtf' }),
    `${sanitizeDownloadBaseName(baseFileName)}.rtf`
  );
}

export function exportPagesToMarkdown(pages: ConvertedPage[], baseFileName: string): void {
  const parser = new DOMParser();
  const sections: string[] = [];

  pages.forEach((page, pIdx) => {
    if (pIdx > 0) sections.push('\n---\n');
    const doc = parser.parseFromString(sanitizeConverterHtml(page.html), 'text/html');
    for (const el of Array.from(doc.body.children)) {
      const tag = el.tagName.toUpperCase();
      if (/^H([1-6])$/.test(tag)) {
        const lvl = parseInt(tag[1], 10);
        sections.push(`${'#'.repeat(lvl)} ${(el.textContent || '').trim()}\n`);
      } else if (tag === 'TABLE') {
        const trs = Array.from(el.querySelectorAll('tr'));
        trs.forEach((tr, rIdx) => {
          const cols = Array.from(tr.children).map((c) =>
            (c.textContent || '').replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim()
          );
          sections.push(`| ${cols.join(' | ')} |`);
          if (rIdx === 0) sections.push(`| ${cols.map(() => '---').join(' | ')} |`);
        });
        sections.push('');
      } else if (tag === 'UL' || tag === 'OL') {
        Array.from(el.children).forEach((li, i) => {
          sections.push(`${tag === 'OL' ? `${i + 1}.` : '-'} ${(li.textContent || '').trim()}`);
        });
        sections.push('');
      } else {
        const t = (el.textContent || '').trim();
        if (t) sections.push(`${t}\n`);
      }
    }
  });

  triggerBlobDownload(
    new Blob([sections.join('\n')], { type: 'text/markdown;charset=utf-8' }),
    `${sanitizeDownloadBaseName(baseFileName)}.md`
  );
}

export function exportPagesToTxt(pages: ConvertedPage[], baseFileName: string): void {
  const parser = new DOMParser();
  const chunks: string[] = [];

  pages.forEach((page, pIdx) => {
    if (pIdx > 0) chunks.push(`\n========== PÁGINA ${pIdx + 1} ==========\n`);
    const doc = parser.parseFromString(sanitizeConverterHtml(page.html), 'text/html');
    for (const el of Array.from(doc.body.children)) {
      const tag = el.tagName.toUpperCase();
      if (tag === 'TABLE') {
        for (const tr of Array.from(el.querySelectorAll('tr'))) {
          const cols = Array.from(tr.children).map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim());
          chunks.push(cols.join('\t'));
        }
        chunks.push('');
      } else {
        const txt = (el.textContent || '').trim();
        if (txt) chunks.push(txt);
      }
    }
    for (const fl of page.floatingElements) {
      if (fl.kind === 'textbox' && fl.textHtml) {
        const tbDoc = parser.parseFromString(sanitizeConverterHtml(fl.textHtml), 'text/html');
        const txt = (tbDoc.body.textContent || '').trim();
        if (txt) chunks.push(txt);
      }
    }
  });

  triggerBlobDownload(
    new Blob([chunks.join('\n')], { type: 'text/plain;charset=utf-8' }),
    `${sanitizeDownloadBaseName(baseFileName)}.txt`
  );
}

export async function executeDocumentConversionExport(params: {
  targetFormat: TargetConvertFormat;
  pages: ConvertedPage[];
  pageNodes: HTMLElement[];
  layout: PageLayoutSettings;
  baseFileName: string;
}): Promise<void> {
  const { targetFormat, pages, pageNodes, layout, baseFileName } = params;
  switch (targetFormat) {
    case 'pdf':
      await exportPagesToPdf(pageNodes, layout, baseFileName);
      return;
    case 'docx':
      await exportPagesToDocx(pages, layout, baseFileName);
      return;
    case 'odt':
      await exportPagesToOdt(pages, layout, baseFileName);
      return;
    case 'xlsx':
      await exportPagesToXlsx(pages, baseFileName);
      return;
    case 'csv':
      exportPagesToCsv(pages, baseFileName);
      return;
    case 'png':
    case 'jpg':
    case 'webp':
      await exportPagesToImages(pageNodes, targetFormat, baseFileName);
      return;
    case 'html':
      exportPagesToHtml(pages, layout, baseFileName);
      return;
    case 'rtf':
      exportPagesToRtf(pages, baseFileName);
      return;
    case 'md':
      exportPagesToMarkdown(pages, baseFileName);
      return;
    case 'txt':
      exportPagesToTxt(pages, baseFileName);
      return;
  }
}
