export interface PrismaData {
  nome: string;
  funcao: string;
}

export interface PrismaFontSettings {
  nomePt: number;
  funcaoPt: number;
}

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const PRISMA_WIDTH_MM = 153.75;
export const PRISMA_HEIGHT_MM = 102.5;
export const PRISMA_ASPECT_RATIO = PRISMA_WIDTH_MM / PRISMA_HEIGHT_MM; // 1.5
export const PRISMA_GAP_MM = 0; // Zero gap so 1 straight cut cleanly separates 2 adjacent prismas
export const FACE_HEIGHT_MM = PRISMA_HEIGHT_MM / 2; // 51.25mm
export const BORDER_MM = 1.06;

export const PRISMA_PAGE_MARGIN_X_MM = 6;
export const PRISMA_PAGE_MARGIN_Y_MM = 6;

export const MIN_PRISMA_SCALE = 0.4; // 61.5 x 41.0 mm
export const MAX_PRISMA_SCALE = 1.28; // 196.8 x 131.2 mm (fits cleanly inside A4 usable width 198 mm)
export const DEFAULT_PRISMA_SCALE = 1.0;

export const PRISMA_LEFT_MM = (A4_WIDTH_MM - PRISMA_WIDTH_MM) / 2; // 28.125mm

export const LEFT_CREST = {
  src: '/assets/brasao_exercito.png',
  insetLeftMm: 4.0,
  widthMm: 24.7,
  heightMm: 37.26,
};

export const RIGHT_CREST = {
  src: '/assets/brasao_1bimec.png',
  insetRightMm: 4.6,
  widthMm: 24.1,
  heightMm: 33.54,
};

const TEXT_SAFETY_PAD_MM = 4.0;
export const TEXT_LEFT_LIMIT_MM = LEFT_CREST.insetLeftMm + LEFT_CREST.widthMm + TEXT_SAFETY_PAD_MM; // 32.7mm
export const TEXT_RIGHT_LIMIT_MM =
  PRISMA_WIDTH_MM - RIGHT_CREST.insetRightMm - RIGHT_CREST.widthMm - TEXT_SAFETY_PAD_MM; // 121.05mm
export const TEXT_SAFE_WIDTH_MM = TEXT_RIGHT_LIMIT_MM - TEXT_LEFT_LIMIT_MM; // 88.35mm
export const TEXT_CENTER_X_MM = (TEXT_LEFT_LIMIT_MM + TEXT_RIGHT_LIMIT_MM) / 2; // 76.875mm

export const STANDARD_FONT_PT = 20;
export const MIN_CUSTOM_FONT_PT = 8;
export const MAX_CUSTOM_FONT_PT = 40;
const MIN_FONT_PT = 2.5;

export const DEFAULT_PRISMA_FONT_SETTINGS: PrismaFontSettings = {
  nomePt: STANDARD_FONT_PT,
  funcaoPt: STANDARD_FONT_PT,
};

export interface ScaledPrismaMetrics {
  scale: number;
  widthMm: number;
  heightMm: number;
  faceHeightMm: number;
  borderMm: number;
  leftCrest: {
    src: string;
    insetLeftMm: number;
    widthMm: number;
    heightMm: number;
  };
  rightCrest: {
    src: string;
    insetRightMm: number;
    widthMm: number;
    heightMm: number;
  };
  textSafetyPadMm: number;
  textLeftLimitMm: number;
  textRightLimitMm: number;
  textSafeWidthMm: number;
  textCenterXMm: number;
}

export interface PlacedPrismaUnit {
  index: number;
  col: number;
  row: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm: number;
}

export interface PrismaGridLayout {
  metrics: ScaledPrismaMetrics;
  placed: PlacedPrismaUnit[];
  cols: number;
  rows: number;
  maxCols: number;
  maxRows: number;
  maxPerPage: number;
  effectiveCount: number;
  blockXMm: number;
  blockYMm: number;
  blockWMm: number;
  blockHMm: number;
  verticalCutLinesMm: number[];
  horizontalCutLinesMm: number[];
}

export function clampPrismaScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PRISMA_SCALE;
  const clamped = Math.min(MAX_PRISMA_SCALE, Math.max(MIN_PRISMA_SCALE, value));
  return Math.round(clamped * 100) / 100;
}

export function scaleFromWidthMm(widthMm: number): number {
  if (!Number.isFinite(widthMm)) return DEFAULT_PRISMA_SCALE;
  return clampPrismaScale(widthMm / PRISMA_WIDTH_MM);
}

export function scaleFromHeightMm(heightMm: number): number {
  if (!Number.isFinite(heightMm)) return DEFAULT_PRISMA_SCALE;
  return clampPrismaScale(heightMm / PRISMA_HEIGHT_MM);
}

export function getScaledPrismaMetrics(scale: number = DEFAULT_PRISMA_SCALE): ScaledPrismaMetrics {
  const s = clampPrismaScale(scale);
  const widthMm = PRISMA_WIDTH_MM * s;
  const heightMm = PRISMA_HEIGHT_MM * s;
  const faceHeightMm = FACE_HEIGHT_MM * s;
  const borderMm = BORDER_MM * s;
  const leftCrest = {
    src: LEFT_CREST.src,
    insetLeftMm: LEFT_CREST.insetLeftMm * s,
    widthMm: LEFT_CREST.widthMm * s,
    heightMm: LEFT_CREST.heightMm * s,
  };
  const rightCrest = {
    src: RIGHT_CREST.src,
    insetRightMm: RIGHT_CREST.insetRightMm * s,
    widthMm: RIGHT_CREST.widthMm * s,
    heightMm: RIGHT_CREST.heightMm * s,
  };
  const textSafetyPadMm = TEXT_SAFETY_PAD_MM * s;
  const textLeftLimitMm = leftCrest.insetLeftMm + leftCrest.widthMm + textSafetyPadMm;
  const textRightLimitMm = widthMm - rightCrest.insetRightMm - rightCrest.widthMm - textSafetyPadMm;
  const textSafeWidthMm = textRightLimitMm - textLeftLimitMm;
  const textCenterXMm = (textLeftLimitMm + textRightLimitMm) / 2;

  return {
    scale: s,
    widthMm,
    heightMm,
    faceHeightMm,
    borderMm,
    leftCrest,
    rightCrest,
    textSafetyPadMm,
    textLeftLimitMm,
    textRightLimitMm,
    textSafeWidthMm,
    textCenterXMm,
  };
}

export function computePrismaGridLayout(
  count: number,
  scale: number = DEFAULT_PRISMA_SCALE
): PrismaGridLayout {
  const metrics = getScaledPrismaMetrics(scale);
  const usableW = A4_WIDTH_MM - PRISMA_PAGE_MARGIN_X_MM * 2;
  const usableH = A4_HEIGHT_MM - PRISMA_PAGE_MARGIN_Y_MM * 2;

  const maxCols = Math.max(1, Math.floor((usableW + 0.01) / metrics.widthMm));
  const maxRows = Math.max(1, Math.floor((usableH + 0.01) / metrics.heightMm));
  const maxPerPage = maxCols * maxRows;

  const requested = Number.isFinite(count) ? Math.floor(count) : 1;
  const effectiveCount = Math.max(1, Math.min(maxPerPage, requested));
  const cols = Math.min(effectiveCount, maxCols);
  const rows = Math.ceil(effectiveCount / cols);

  const blockWMm = cols * metrics.widthMm;
  const blockHMm = rows * metrics.heightMm;
  const blockXMm = (A4_WIDTH_MM - blockWMm) / 2;
  const blockYMm = (A4_HEIGHT_MM - blockHMm) / 2;

  const placed: PlacedPrismaUnit[] = [];
  for (let i = 0; i < effectiveCount; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    placed.push({
      index: i,
      col,
      row,
      xMm: blockXMm + col * metrics.widthMm,
      yMm: blockYMm + row * metrics.heightMm,
      widthMm: metrics.widthMm,
      heightMm: metrics.heightMm,
    });
  }

  const verticalCutLinesMm: number[] = [];
  for (let c = 0; c <= cols; c++) {
    verticalCutLinesMm.push(blockXMm + c * metrics.widthMm);
  }

  const horizontalCutLinesMm: number[] = [];
  for (let r = 0; r <= rows; r++) {
    horizontalCutLinesMm.push(blockYMm + r * metrics.heightMm);
  }

  return {
    metrics,
    placed,
    cols,
    rows,
    maxCols,
    maxRows,
    maxPerPage,
    effectiveCount,
    blockXMm,
    blockYMm,
    blockWMm,
    blockHMm,
    verticalCutLinesMm,
    horizontalCutLinesMm,
  };
}

export function clampPrismaFontPt(value: number): number {
  if (!Number.isFinite(value)) return STANDARD_FONT_PT;
  const clamped = Math.min(MAX_CUSTOM_FONT_PT, Math.max(MIN_CUSTOM_FONT_PT, value));
  return Math.round(clamped * 2) / 2;
}

export function computePrismaLineOffsetsMm(
  nomePt: number,
  funcaoPt: number,
  scale: number = DEFAULT_PRISMA_SCALE
): { nomeOffsetMm: number; funcaoOffsetMm: number } {
  const s = clampPrismaScale(scale);
  const nomeMm = (nomePt * 25.4) / 72;
  const funcaoMm = (funcaoPt * 25.4) / 72;
  const avgMm = (nomeMm + funcaoMm) / 2;
  // Matches exact 4.2mm offset at 20pt / 20pt while scaling proportionally without overlap
  const gapMm = avgMm * 0.1905;
  const rawNomeOffset = -(funcaoMm + gapMm) / 2;
  const rawFuncaoOffset = (nomeMm + gapMm) / 2;
  const maxHalfMm = (FACE_HEIGHT_MM * s) / 2 - 4.0 * s;
  const topEdge = Math.abs(rawNomeOffset) + nomeMm / 2;
  const botEdge = Math.abs(rawFuncaoOffset) + funcaoMm / 2;
  const maxEdge = Math.max(topEdge, botEdge);
  const clampFactor = maxEdge > maxHalfMm && maxEdge > 0 ? maxHalfMm / maxEdge : 1;
  return {
    nomeOffsetMm: rawNomeOffset * clampFactor,
    funcaoOffsetMm: rawFuncaoOffset * clampFactor,
  };
}

export function getPrismaTopPositionsMm(count: 1 | 2): number[] {
  const layout = computePrismaGridLayout(count, DEFAULT_PRISMA_SCALE);
  return layout.placed.map((u) => u.yMm);
}

let measureCanvas: HTMLCanvasElement | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
  }
  return measureCanvas.getContext('2d');
}

function measureTextSafeWidthPx(ctx: CanvasRenderingContext2D, text: string): number {
  const metrics = ctx.measureText(text);
  const bboxWidth =
    typeof metrics.actualBoundingBoxLeft === 'number' &&
    typeof metrics.actualBoundingBoxRight === 'number'
      ? metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight
      : 0;
  return Math.max(metrics.width, bboxWidth);
}

/**
 * Scales targetFontPt proportionally with prismaScale, then shrinks only if the text
 * would encroach on the safe area between the two proportionally scaled crests.
 */
export function computeFittedFontPt(
  text: string,
  weight: '400' | '700',
  targetFontPt: number = STANDARD_FONT_PT,
  scale: number = DEFAULT_PRISMA_SCALE
): number {
  const s = clampPrismaScale(scale);
  const startPt = Number((clampPrismaFontPt(targetFontPt) * s).toFixed(1));
  const clean = text.trim();
  if (!clean) return startPt;

  const ctx = getMeasureContext();
  if (!ctx) return startPt;

  const mmToPx = 96 / 25.4;
  const ptToPx = 96 / 72;
  const maxWidthPx = TEXT_SAFE_WIDTH_MM * s * 0.97 * mmToPx;
  const minPt = Math.max(1.8, Number((MIN_FONT_PT * s).toFixed(1)));

  let sizePt = startPt;
  while (sizePt > minPt) {
    ctx.font = `${weight} ${sizePt * ptToPx}px "Open Sans", Arial, sans-serif`;
    if (measureTextSafeWidthPx(ctx, clean) <= maxWidthPx) {
      return sizePt;
    }
    sizePt = Number((sizePt - 0.3).toFixed(1));
  }

  ctx.font = `${weight} ${minPt * ptToPx}px "Open Sans", Arial, sans-serif`;
  const minW = measureTextSafeWidthPx(ctx, clean);
  if (minW > maxWidthPx && minW > 0) {
    return Math.max(1.5, Number(((minPt * maxWidthPx) / minW).toFixed(1)));
  }
  return minPt;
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

function drawExternalCropMarks(
  ctx: CanvasRenderingContext2D,
  layout: PrismaGridLayout,
  mmToPx: (mm: number) => number
) {
  const offsetMm = 1.4;
  const tickMm = 3.2;

  ctx.save();
  ctx.strokeStyle = '#6B7280';
  ctx.lineWidth = mmToPx(0.22);

  // Top & Bottom vertical cut marks
  for (const xMm of layout.verticalCutLinesMm) {
    const x = mmToPx(xMm);
    const topEnd = Math.max(1.2, layout.blockYMm - offsetMm);
    const topStart = Math.max(0.6, topEnd - tickMm);
    if (topEnd > topStart + 0.5) {
      ctx.beginPath();
      ctx.moveTo(x, mmToPx(topStart));
      ctx.lineTo(x, mmToPx(topEnd));
      ctx.stroke();
    }

    const botStart = Math.min(A4_HEIGHT_MM - 1.2, layout.blockYMm + layout.blockHMm + offsetMm);
    const botEnd = Math.min(A4_HEIGHT_MM - 0.6, botStart + tickMm);
    if (botEnd > botStart + 0.5) {
      ctx.beginPath();
      ctx.moveTo(x, mmToPx(botStart));
      ctx.lineTo(x, mmToPx(botEnd));
      ctx.stroke();
    }
  }

  // Left & Right horizontal cut marks
  for (const yMm of layout.horizontalCutLinesMm) {
    const y = mmToPx(yMm);
    const leftEnd = Math.max(1.2, layout.blockXMm - offsetMm);
    const leftStart = Math.max(0.6, leftEnd - tickMm);
    if (leftEnd > leftStart + 0.5) {
      ctx.beginPath();
      ctx.moveTo(mmToPx(leftStart), y);
      ctx.lineTo(mmToPx(leftEnd), y);
      ctx.stroke();
    }

    const rightStart = Math.min(A4_WIDTH_MM - 1.2, layout.blockXMm + layout.blockWMm + offsetMm);
    const rightEnd = Math.min(A4_WIDTH_MM - 0.6, rightStart + tickMm);
    if (rightEnd > rightStart + 0.5) {
      ctx.beginPath();
      ctx.moveTo(mmToPx(rightStart), y);
      ctx.lineTo(mmToPx(rightEnd), y);
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Renders the exact A4 page at 300 DPI (2480 x 3508 px) on an HTML5 canvas.
 */
export async function renderA4PrismaCanvas(
  count: number,
  prismas: PrismaData[],
  uppercase: boolean,
  fontSettings: PrismaFontSettings = DEFAULT_PRISMA_FONT_SETTINGS,
  scale: number = DEFAULT_PRISMA_SCALE
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const [exercitoImg, batalhaoImg] = await Promise.all([
    loadImage(LEFT_CREST.src),
    loadImage(RIGHT_CREST.src),
  ]);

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

  // Crisp white A4 paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, widthPx, heightPx);

  const layout = computePrismaGridLayout(count, scale);
  const { metrics } = layout;

  const rectW = mmToPx(metrics.widthMm);
  const rectH = mmToPx(metrics.heightMm);
  const faceH = mmToPx(metrics.faceHeightMm);
  const strokePx = mmToPx(metrics.borderMm);

  const leftCrestW = mmToPx(metrics.leftCrest.widthMm);
  const leftCrestH = mmToPx(metrics.leftCrest.heightMm);
  const rightCrestW = mmToPx(metrics.rightCrest.widthMm);
  const rightCrestH = mmToPx(metrics.rightCrest.heightMm);

  for (const unit of layout.placed) {
    const item = prismas[unit.index] ?? { nome: '', funcao: '' };
    const rectX = mmToPx(unit.xMm);
    const rectY = mmToPx(unit.yMm);

    const leftCrestX = rectX + mmToPx(metrics.leftCrest.insetLeftMm);
    const rightCrestX = rectX + rectW - mmToPx(metrics.rightCrest.insetRightMm) - rightCrestW;
    const textCenterX = rectX + mmToPx(metrics.textCenterXMm);

    const rawNome = item.nome.trim();
    const rawFuncao = item.funcao.trim();
    const nome = uppercase ? rawNome.toUpperCase() : rawNome;
    const funcao = uppercase ? rawFuncao.toUpperCase() : rawFuncao;

    const nomePt = computeFittedFontPt(nome, '700', fontSettings.nomePt, metrics.scale);
    const funcaoPt = computeFittedFontPt(funcao, '400', fontSettings.funcaoPt, metrics.scale);
    const { nomeOffsetMm, funcaoOffsetMm } = computePrismaLineOffsetsMm(
      nomePt,
      funcaoPt,
      metrics.scale
    );

    const nomePx = ptToPx(nomePt);
    const funcaoPx = ptToPx(funcaoPt);

    const drawFace = (faceY: number, rotated: boolean) => {
      const leftCrestY = faceY + (faceH - leftCrestH) / 2;
      const rightCrestY = faceY + (faceH - rightCrestH) / 2;
      const faceCenterY = faceY + faceH / 2;

      // Left crest (Brasão do Exército)
      ctx.save();
      if (rotated) {
        ctx.translate(leftCrestX + leftCrestW / 2, leftCrestY + leftCrestH / 2);
        ctx.rotate(Math.PI);
        ctx.drawImage(exercitoImg, -leftCrestW / 2, -leftCrestH / 2, leftCrestW, leftCrestH);
      } else {
        ctx.drawImage(exercitoImg, leftCrestX, leftCrestY, leftCrestW, leftCrestH);
      }
      ctx.restore();

      // Right crest (Brasão 1º BI MEC (ES))
      ctx.save();
      if (rotated) {
        ctx.translate(rightCrestX + rightCrestW / 2, rightCrestY + rightCrestH / 2);
        ctx.rotate(Math.PI);
        ctx.drawImage(batalhaoImg, -rightCrestW / 2, -rightCrestH / 2, rightCrestW, rightCrestH);
      } else {
        ctx.drawImage(batalhaoImg, rightCrestX, rightCrestY, rightCrestW, rightCrestH);
      }
      ctx.restore();

      // Centered text block (Nome bold + Função regular)
      ctx.save();
      ctx.translate(textCenterX, faceCenterY);
      if (rotated) {
        ctx.rotate(Math.PI);
      }
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const nomeOffsetPx = mmToPx(nomeOffsetMm);
      const funcaoOffsetPx = mmToPx(funcaoOffsetMm);
      if (nome && funcao) {
        ctx.font = `700 ${nomePx}px "Open Sans", Arial, sans-serif`;
        ctx.fillText(nome, 0, nomeOffsetPx);

        ctx.font = `400 ${funcaoPx}px "Open Sans", Arial, sans-serif`;
        ctx.fillText(funcao, 0, funcaoOffsetPx);
      } else if (nome) {
        ctx.font = `700 ${nomePx}px "Open Sans", Arial, sans-serif`;
        ctx.fillText(nome, 0, 0);
      } else if (funcao) {
        ctx.font = `400 ${funcaoPx}px "Open Sans", Arial, sans-serif`;
        ctx.fillText(funcao, 0, 0);
      }
      ctx.restore();
    };

    // Top half-face (rotated 180° for folding)
    drawFace(rectY, true);
    // Bottom half-face (upright)
    drawFace(rectY + faceH, false);

    // Outer black rectangle frame
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = strokePx;
    ctx.strokeRect(rectX + strokePx / 2, rectY + strokePx / 2, rectW - strokePx, rectH - strokePx);
    ctx.restore();
  }

  // Subtle external crop ticks outside the aligned block so 1 cut cleanly separates 2 prismas
  if (layout.effectiveCount > 1) {
    drawExternalCropMarks(ctx, layout, mmToPx);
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
 * Wraps the 300-DPI A4 JPEG render inside a clean, valid PDF 1.4 A4 document (595.2756 x 841.8898 pt).
 */
export async function generateA4PdfBlob(
  count: number,
  prismas: PrismaData[],
  uppercase: boolean,
  fontSettings: PrismaFontSettings = DEFAULT_PRISMA_FONT_SETTINGS,
  scale: number = DEFAULT_PRISMA_SCALE
): Promise<Blob> {
  const canvas = await renderA4PrismaCanvas(count, prismas, uppercase, fontSettings, scale);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.96);
  const jpegBytes = base64ToBytes(jpegDataUrl.split(',')[1]);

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

  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(bytePos);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(bytePos);
  pushStr(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n'
  );

  offsets.push(bytePos);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = 'q\n595.2756 0 0 841.8898 0 0 cm\n/Im0 Do\nQ\n';
  offsets.push(bytePos);
  pushStr(`5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  const xrefStart = bytePos;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

export async function generateA4PngBlob(
  count: number,
  prismas: PrismaData[],
  uppercase: boolean,
  fontSettings: PrismaFontSettings = DEFAULT_PRISMA_FONT_SETTINGS,
  scale: number = DEFAULT_PRISMA_SCALE
): Promise<Blob> {
  const canvas = await renderA4PrismaCanvas(count, prismas, uppercase, fontSettings, scale);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar imagem PNG.'));
    }, 'image/png');
  });
}
