export interface RanchoItem {
  id: string;
  label: string;
}

export interface RanchoConfig {
  widthMm: number;
  heightMm: number; // Full unfolded height (top face + bottom face = 2 * faceHeightMm)
  perPage: number;
  fontSizePt: number;
  autoFitFont: boolean;
  uppercase: boolean;
  showCutMarks: boolean;
  showFoldLine: boolean;
  items: RanchoItem[];
}

export const RANCHO_A4_W_MM = 210;
export const RANCHO_A4_H_MM = 297;
export const RANCHO_MARGIN_X_MM = 6;
export const RANCHO_MARGIN_Y_MM = 6;
export const RANCHO_USABLE_W_MM = RANCHO_A4_W_MM - RANCHO_MARGIN_X_MM * 2; // 198 mm
export const RANCHO_USABLE_H_MM = RANCHO_A4_H_MM - RANCHO_MARGIN_Y_MM * 2; // 285 mm

// Exact proportions from the reference Rancho PDF (97.61 x 31.44 mm -> 98 x 32 mm default)
export const DEFAULT_RANCHO_WIDTH_MM = 98;
export const DEFAULT_RANCHO_HEIGHT_MM = 32; // Each face is 16 mm
export const MIN_RANCHO_WIDTH_MM = 45;
export const MAX_RANCHO_WIDTH_MM = 198;
export const MIN_RANCHO_HEIGHT_MM = 20;
export const MAX_RANCHO_HEIGHT_MM = 140;

export const DEFAULT_RANCHO_FONT_PT = 26;
export const MIN_RANCHO_FONT_PT = 8;
export const MAX_RANCHO_FONT_PT = 56;

export const RANCHO_ORNAMENT_SRC = '/assets/rancho_ornament.svg';
export const RANCHO_FONT_FAMILY = '"CMU Serif", Georgia, "Times New Roman", Times, serif';

export const DEFAULT_RANCHO_ITEMS: RanchoItem[] = [
  { id: 'rancho-1', label: 'Drumet' },
  { id: 'rancho-2', label: 'Carne' },
];

export interface PlacedRanchoUnit {
  itemIndex: number;
  item: RanchoItem;
  col: number;
  row: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface RanchoPageLayout {
  pageIndex: number;
  units: PlacedRanchoUnit[];
  cols: number;
  rows: number;
  blockXMm: number;
  blockYMm: number;
  blockWMm: number;
  blockHMm: number;
  verticalCutLinesMm: number[];
  horizontalCutLinesMm: number[];
}

export interface RanchoLayoutResult {
  pages: RanchoPageLayout[];
  widthMm: number;
  heightMm: number;
  faceHeightMm: number;
  maxCols: number;
  maxRows: number;
  maxPerPage: number;
  effectivePerPage: number;
  capacityAdjusted: boolean;
}

export function clampRanchoWidthMm(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RANCHO_WIDTH_MM;
  return Math.round(Math.min(MAX_RANCHO_WIDTH_MM, Math.max(MIN_RANCHO_WIDTH_MM, value)) * 10) / 10;
}

export function clampRanchoHeightMm(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RANCHO_HEIGHT_MM;
  return Math.round(Math.min(MAX_RANCHO_HEIGHT_MM, Math.max(MIN_RANCHO_HEIGHT_MM, value)) * 10) / 10;
}

export function clampRanchoFontPt(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_RANCHO_FONT_PT;
  return Math.round(Math.min(MAX_RANCHO_FONT_PT, Math.max(MIN_RANCHO_FONT_PT, value)) * 2) / 2;
}

export function getRanchoMaxCapacity(widthMm: number, heightMm: number): {
  maxCols: number;
  maxRows: number;
  maxPerPage: number;
} {
  const safeW = clampRanchoWidthMm(widthMm);
  const safeH = clampRanchoHeightMm(heightMm);
  const maxCols = Math.max(1, Math.floor((RANCHO_USABLE_W_MM + 0.01) / safeW));
  const maxRows = Math.max(1, Math.floor((RANCHO_USABLE_H_MM + 0.01) / safeH));
  return { maxCols, maxRows, maxPerPage: maxCols * maxRows };
}

/**
 * Computes proportional visual geometry for a Rancho prism face so the border,
 * green corner ornaments, and text clearance scale harmoniously at any size.
 */
export function getRanchoFaceMetrics(widthMm: number, heightMm: number) {
  const faceHeightMm = heightMm / 2;
  // Reference PDF: 97.61 x 15.72 mm face -> border 0.53 mm, ornament 14.65 mm (~91% of face height)
  const scaleRef = faceHeightMm / (DEFAULT_RANCHO_HEIGHT_MM / 2);
  const borderMm = Math.max(0.32, Math.min(1.4, 0.53 * scaleRef));
  const insetMm = borderMm + Math.max(0.35, faceHeightMm * 0.032);
  const maxOrnByHeight = Math.max(4, faceHeightMm - insetMm * 2);
  const maxOrnByWidth = Math.max(4, widthMm * 0.24);
  const ornamentSizeMm = Math.min(maxOrnByHeight, maxOrnByWidth);
  // Keep centered text comfortably clear of both diagonal corner flourishes
  const textSafeWidthMm = Math.max(14, widthMm - ornamentSizeMm * 1.9 - insetMm * 2);
  const textSafeHeightMm = Math.max(5, faceHeightMm - borderMm * 2.4);

  return {
    faceHeightMm,
    borderMm,
    insetMm,
    ornamentSizeMm,
    textSafeWidthMm,
    textSafeHeightMm,
  };
}

/**
 * Arranges Rancho prisms on A4 in a zero-gap aligned grid (just like Crachás disposition,
 * with gapX = 0 and gapY = 0 so 1 single straight cut cleanly separates 2 prisms).
 */
export function computeRanchoLayout(config: RanchoConfig): RanchoLayoutResult {
  const safeW = clampRanchoWidthMm(config.widthMm);
  const safeH = clampRanchoHeightMm(config.heightMm);
  const { maxCols, maxRows, maxPerPage } = getRanchoMaxCapacity(safeW, safeH);

  const requestedPerPage = Number.isFinite(config.perPage) ? Math.floor(config.perPage) : maxPerPage;
  const effectivePerPage = Math.max(1, Math.min(maxPerPage, requestedPerPage));
  const capacityAdjusted = requestedPerPage > maxPerPage;

  // Build effective items list: at least 1 placeholder if empty, otherwise user's items
  const items = config.items.length > 0 ? config.items : [{ id: 'rancho-empty', label: '' }];
  const totalPages = Math.max(1, Math.ceil(items.length / effectivePerPage));
  const pages: RanchoPageLayout[] = [];

  for (let p = 0; p < totalPages; p++) {
    const startIdx = p * effectivePerPage;
    const endIdx = Math.min(items.length, startIdx + effectivePerPage);
    const pageCount = endIdx - startIdx;
    const cols = Math.min(maxCols, pageCount);
    const rows = Math.ceil(pageCount / cols);

    const blockWMm = cols * safeW;
    const blockHMm = rows * safeH;
    const blockXMm = (RANCHO_A4_W_MM - blockWMm) / 2;
    const blockYMm = (RANCHO_A4_H_MM - blockHMm) / 2;

    const units: PlacedRanchoUnit[] = [];
    for (let i = 0; i < pageCount; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const itemIndex = startIdx + i;
      units.push({
        itemIndex,
        item: items[itemIndex],
        col,
        row,
        xMm: blockXMm + col * safeW,
        yMm: blockYMm + row * safeH,
        widthMm: safeW,
        heightMm: safeH,
      });
    }

    const verticalCutLinesMm: number[] = [];
    for (let c = 0; c <= cols; c++) {
      verticalCutLinesMm.push(blockXMm + c * safeW);
    }

    const horizontalCutLinesMm: number[] = [];
    for (let r = 0; r <= rows; r++) {
      horizontalCutLinesMm.push(blockYMm + r * safeH);
    }

    pages.push({
      pageIndex: p,
      units,
      cols,
      rows,
      blockXMm,
      blockYMm,
      blockWMm,
      blockHMm,
      verticalCutLinesMm,
      horizontalCutLinesMm,
    });
  }

  return {
    pages,
    widthMm: safeW,
    heightMm: safeH,
    faceHeightMm: safeH / 2,
    maxCols,
    maxRows,
    maxPerPage,
    effectivePerPage,
    capacityAdjusted,
  };
}

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) measureCanvas = document.createElement('canvas');
  return measureCanvas.getContext('2d');
}

function measureSafeWidthPx(ctx: CanvasRenderingContext2D, text: string): number {
  const metrics = ctx.measureText(text);
  const bbox =
    typeof metrics.actualBoundingBoxLeft === 'number' &&
    typeof metrics.actualBoundingBoxRight === 'number'
      ? metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight
      : 0;
  return Math.max(metrics.width, bbox);
}

/**
 * Fits dish label text cleanly inside a Rancho face (1 or 2 lines if long),
 * scaling proportionally with the prism's face height while keeping clear of corner flourishes.
 */
export function computeRanchoTextLayout(params: {
  text: string;
  widthMm: number;
  heightMm: number;
  targetFontPt: number;
  autoFitFont: boolean;
}): { lines: string[]; fontPt: number } {
  const clean = params.text.trim();
  if (!clean) return { lines: [], fontPt: params.targetFontPt };

  const face = getRanchoFaceMetrics(params.widthMm, params.heightMm);
  // Scale the user's target font proportionally with the prism face height (16mm = 1.0x reference)
  const heightScale = face.faceHeightMm / (DEFAULT_RANCHO_HEIGHT_MM / 2);
  const scaledStartPt = Math.max(6, Number((clampRanchoFontPt(params.targetFontPt) * heightScale).toFixed(1)));
  // Cap so single-line text always stays comfortably inside face height (~74% of safe face height)
  const maxSingleLinePt = Math.max(6, ((face.textSafeHeightMm * 0.78) * 72) / 25.4);
  const startPt = Math.min(scaledStartPt, maxSingleLinePt);

  if (!params.autoFitFont) {
    return { lines: [clean], fontPt: Number(startPt.toFixed(1)) };
  }

  const ctx = getMeasureCtx();
  if (!ctx) return { lines: [clean], fontPt: Number(startPt.toFixed(1)) };

  const mmToPx = 96 / 25.4;
  const ptToPx = 96 / 72;
  const maxW = face.textSafeWidthMm * 0.96 * mmToPx;
  const maxH = face.textSafeHeightMm * 0.88 * mmToPx;

  // Try single line first down to 68% of startPt (matches classic single-line dish cards)
  const singleLineFloor = Math.max(8, startPt * 0.62);
  for (let pt = startPt; pt >= singleLineFloor; pt = Number((pt - 0.5).toFixed(1))) {
    ctx.font = `400 ${pt * ptToPx}px ${RANCHO_FONT_FAMILY}`;
    if (measureSafeWidthPx(ctx, clean) <= maxW) {
      return { lines: [clean], fontPt: pt };
    }
  }

  // If multi-word and still wide, try balanced 2-line wrap
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const maxTwoLinePt = Math.min(startPt * 0.72, ((face.textSafeHeightMm * 0.42) * 72) / 25.4);
    for (let pt = maxTwoLinePt; pt >= 6; pt = Number((pt - 0.5).toFixed(1))) {
      ctx.font = `400 ${pt * ptToPx}px ${RANCHO_FONT_FAMILY}`;
      // Find best split point minimizing max line width
      let bestPair: [string, string] | null = null;
      let bestMaxW = Infinity;
      for (let split = 1; split < words.length; split++) {
        const l1 = words.slice(0, split).join(' ');
        const l2 = words.slice(split).join(' ');
        const w = Math.max(measureSafeWidthPx(ctx, l1), measureSafeWidthPx(ctx, l2));
        if (w < bestMaxW) {
          bestMaxW = w;
          bestPair = [l1, l2];
        }
      }
      if (bestPair && bestMaxW <= maxW && pt * ptToPx * 2.15 <= maxH) {
        return { lines: bestPair, fontPt: pt };
      }
    }
  }

  // Final fallback: shrink single line to fit width
  for (let pt = singleLineFloor; pt >= 5; pt = Number((pt - 0.5).toFixed(1))) {
    ctx.font = `400 ${pt * ptToPx}px ${RANCHO_FONT_FAMILY}`;
    if (measureSafeWidthPx(ctx, clean) <= maxW) {
      return { lines: [clean], fontPt: pt };
    }
  }

  ctx.font = `400 ${5 * ptToPx}px ${RANCHO_FONT_FAMILY}`;
  const w5 = measureSafeWidthPx(ctx, clean);
  const finalPt = w5 > maxW && w5 > 0 ? Math.max(3, Number(((5 * maxW) / w5).toFixed(1))) : 5;
  return { lines: [clean], fontPt: finalPt };
}

/**
 * Parses pasted or extracted menu text into clean dish labels (one per item).
 */
export function parseRanchoMenuText(raw: string): string[] {
  const normalized = raw.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  let parts = normalized.split('\n');
  if (parts.length === 1 && /[,;|•]/.test(normalized)) {
    parts = normalized.split(/[,;|•]+/);
  }

  return parts
    .map((line) =>
      line
        .replace(/^\s*(?:[-–—•*▪►▸]+|\d+[.)-])\s*/u, '')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter((line) => line.length > 0 && line.length <= 120);
}

/**
 * Extracts dish names from .txt, .csv, .pdf, or .docx files.
 */
export async function extractRanchoItemsFromFile(file: File): Promise<string[]> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.txt') || name.endsWith('.csv')) {
    const text = await file.text();
    return parseRanchoMenuText(text);
  }

  if (name.endsWith('.pdf')) {
    const pdfjsLib = await import('pdfjs-dist');
    const workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
    const allLines: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const rows = new Map<number, Array<{ x: number; text: string }>>();

      for (const item of content.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 4) * 4;
        const x = item.transform[4];
        const bucket = rows.get(y) ?? [];
        bucket.push({ x, text: item.str.trim() });
        rows.set(y, bucket);
      }

      const sortedY = Array.from(rows.keys()).sort((a, b) => b - a);
      for (const y of sortedY) {
        const lineText = (rows.get(y) ?? [])
          .sort((a, b) => a.x - b.x)
          .map((t) => t.text)
          .join(' ')
          .trim();
        if (lineText) allLines.push(lineText);
      }
    }

    return parseRanchoMenuText(allLines.join('\n'));
  }

  if (name.endsWith('.docx') || name.endsWith('.odt')) {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const xmlFile = zip.file('word/document.xml') ?? zip.file('content.xml');
    if (!xmlFile) return [];
    const xml = await xmlFile.async('string');
    const withBreaks = xml
      .replace(/<\/(?:w:p|text:p|w:tr|table:table-row)>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    return parseRanchoMenuText(withBreaks);
  }

  throw new Error('Formato não suportado. Use TXT, CSV, PDF ou DOCX.');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Falha ao carregar imagem: ${src}`));
    img.src = src;
  });
}

function drawRanchoExternalCropMarks(
  ctx: CanvasRenderingContext2D,
  page: RanchoPageLayout,
  mmToPx: (mm: number) => number
) {
  const offsetMm = 1.2;
  const tickMm = 3.0;

  ctx.save();
  ctx.strokeStyle = '#6B7280';
  ctx.lineWidth = mmToPx(0.22);

  for (const xMm of page.verticalCutLinesMm) {
    const x = mmToPx(xMm);
    const topEnd = Math.max(1.0, page.blockYMm - offsetMm);
    const topStart = Math.max(0.5, topEnd - tickMm);
    if (topEnd > topStart + 0.4) {
      ctx.beginPath();
      ctx.moveTo(x, mmToPx(topStart));
      ctx.lineTo(x, mmToPx(topEnd));
      ctx.stroke();
    }

    const botStart = Math.min(RANCHO_A4_H_MM - 1.0, page.blockYMm + page.blockHMm + offsetMm);
    const botEnd = Math.min(RANCHO_A4_H_MM - 0.5, botStart + tickMm);
    if (botEnd > botStart + 0.4) {
      ctx.beginPath();
      ctx.moveTo(x, mmToPx(botStart));
      ctx.lineTo(x, mmToPx(botEnd));
      ctx.stroke();
    }
  }

  for (const yMm of page.horizontalCutLinesMm) {
    const y = mmToPx(yMm);
    const leftEnd = Math.max(1.0, page.blockXMm - offsetMm);
    const leftStart = Math.max(0.5, leftEnd - tickMm);
    if (leftEnd > leftStart + 0.4) {
      ctx.beginPath();
      ctx.moveTo(mmToPx(leftStart), y);
      ctx.lineTo(mmToPx(leftEnd), y);
      ctx.stroke();
    }

    const rightStart = Math.min(RANCHO_A4_W_MM - 1.0, page.blockXMm + page.blockWMm + offsetMm);
    const rightEnd = Math.min(RANCHO_A4_W_MM - 0.5, rightStart + tickMm);
    if (rightEnd > rightStart + 0.4) {
      ctx.beginPath();
      ctx.moveTo(mmToPx(rightStart), y);
      ctx.lineTo(mmToPx(rightEnd), y);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Renders one A4 Rancho sheet at 300 DPI (2480 x 3508 px) matching the exact PDF model.
 */
export async function renderRanchoPageCanvas(
  config: RanchoConfig,
  page: RanchoPageLayout
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const ornamentImg = await loadImage(RANCHO_ORNAMENT_SRC);

  const DPI = 300;
  const mmToPx = (mm: number) => (mm * DPI) / 25.4;
  const ptToPx = (pt: number) => (pt * DPI) / 72;

  const widthPx = 2480;
  const heightPx = 3508;

  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível inicializar o contexto gráfico.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const face = getRanchoFaceMetrics(config.widthMm, config.heightMm);
  const borderPx = mmToPx(face.borderMm);
  const insetPx = mmToPx(face.insetMm);
  const ornSizePx = mmToPx(face.ornamentSizeMm);

  const drawFace = (
    xPx: number,
    yPx: number,
    wPx: number,
    hPx: number,
    lines: string[],
    fontPt: number,
    rotated: boolean
  ) => {
    ctx.save();
    if (rotated) {
      ctx.translate(xPx + wPx / 2, yPx + hPx / 2);
      ctx.rotate(Math.PI);
      ctx.translate(-(xPx + wPx / 2), -(yPx + hPx / 2));
    }

    // Crisp black border around this half-face
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = borderPx;
    ctx.strokeRect(
      xPx + borderPx / 2,
      yPx + borderPx / 2,
      wPx - borderPx,
      hPx - borderPx
    );

    // Top-left green filigree corner ornament
    ctx.drawImage(ornamentImg, xPx + insetPx, yPx + insetPx, ornSizePx, ornSizePx);

    // Bottom-right green filigree corner ornament (rotated 180°)
    ctx.save();
    const brCenterX = xPx + wPx - insetPx - ornSizePx / 2;
    const brCenterY = yPx + hPx - insetPx - ornSizePx / 2;
    ctx.translate(brCenterX, brCenterY);
    ctx.rotate(Math.PI);
    ctx.drawImage(ornamentImg, -ornSizePx / 2, -ornSizePx / 2, ornSizePx, ornSizePx);
    ctx.restore();

    // Centered classic serif text
    if (lines.length > 0) {
      const fontPx = ptToPx(fontPt);
      ctx.fillStyle = '#000000';
      ctx.font = `400 ${fontPx}px ${RANCHO_FONT_FAMILY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const centerX = xPx + wPx / 2;
      const centerY = yPx + hPx / 2;
      if (lines.length === 1) {
        ctx.fillText(lines[0], centerX, centerY);
      } else {
        const lineHeight = fontPx * 1.12;
        const startY = centerY - ((lines.length - 1) * lineHeight) / 2;
        lines.forEach((line, idx) => {
          ctx.fillText(line, centerX, startY + idx * lineHeight);
        });
      }
    }

    ctx.restore();
  };

  for (const unit of page.units) {
    const xPx = mmToPx(unit.xMm);
    const yPx = mmToPx(unit.yMm);
    const wPx = mmToPx(unit.widthMm);
    const faceHPx = mmToPx(unit.heightMm / 2);

    const rawLabel = unit.item.label.trim();
    const displayLabel = config.uppercase ? rawLabel.toUpperCase() : rawLabel;
    const { lines, fontPt } = computeRanchoTextLayout({
      text: displayLabel,
      widthMm: unit.widthMm,
      heightMm: unit.heightMm,
      targetFontPt: config.fontSizePt,
      autoFitFont: config.autoFitFont,
    });

    // Top half (rotated 180° for tent folding)
    drawFace(xPx, yPx, wPx, faceHPx, lines, fontPt, true);
    // Bottom half (upright)
    drawFace(xPx, yPx + faceHPx, wPx, faceHPx, lines, fontPt, false);

    // Optional subtle center fold indicator (light dashed crease right over the shared middle border)
    if (config.showFoldLine) {
      ctx.save();
      ctx.strokeStyle = 'rgba(69, 109, 61, 0.55)';
      ctx.lineWidth = mmToPx(0.18);
      ctx.setLineDash([mmToPx(1.8), mmToPx(1.4)]);
      ctx.beginPath();
      ctx.moveTo(xPx, yPx + faceHPx);
      ctx.lineTo(xPx + wPx, yPx + faceHPx);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (config.showCutMarks) {
    drawRanchoExternalCropMarks(ctx, page, mmToPx);
  }

  return canvas;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generates a multi-page A4 PDF (300 DPI) containing all Rancho prism sheets.
 */
export async function generateRanchoPdfBlob(config: RanchoConfig): Promise<Blob> {
  const layout = computeRanchoLayout(config);
  const pageImages: Array<{ width: number; height: number; jpegBytes: Uint8Array }> = [];

  for (const page of layout.pages) {
    const canvas = await renderRanchoPageCanvas(config, page);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.96);
    pageImages.push({
      width: canvas.width,
      height: canvas.height,
      jpegBytes: base64ToBytes(dataUrl.split(',')[1]),
    });
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    bytePos += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n');

  // 1: Catalog, 2: Pages
  const pageObjIds = pageImages.map((_, idx) => 3 + idx * 3);

  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(bytePos);
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageImages.length} >>\nendobj\n`
  );

  pageImages.forEach((img, idx) => {
    const pageId = 3 + idx * 3;
    const imgId = pageId + 1;
    const contentId = pageId + 2;

    offsets.push(bytePos);
    pushStr(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );

    offsets.push(bytePos);
    pushStr(
      `${imgId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(img.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const stream = 'q\n595.2756 0 0 841.8898 0 0 cm\n/Im0 Do\nQ\n';
    offsets.push(bytePos);
    pushStr(`${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`);
  });

  const xrefStart = bytePos;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export async function generateRanchoPngBlob(
  config: RanchoConfig,
  pageIndex: number = 0
): Promise<Blob> {
  const layout = computeRanchoLayout(config);
  const page = layout.pages[Math.max(0, Math.min(layout.pages.length - 1, pageIndex))];
  const canvas = await renderRanchoPageCanvas(config, page);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar imagem PNG.'));
    }, 'image/png');
  });
}
