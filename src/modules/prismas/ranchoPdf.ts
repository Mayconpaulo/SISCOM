import { A4_HEIGHT_MM, A4_WIDTH_MM } from './prismaPdf';

/**
 * Motor dos prismas de Rancho (cardápio do refeitório).
 *
 * Geometria decidida pelo Maycon (2026-12-07), a partir do PDF "PRISMA RANCHO":
 * cada prisma são DOIS retângulos empilhados. O de baixo é exatamente o desenho do
 * PDF — tira larga, comida escrita uma vez, centralizada, fonte serifada grande,
 * enfeite floral verde nos cantos. O de cima é o mesmo retângulo duplicado e
 * invertido (girado 180°). A dobra é na linha horizontal entre os dois retângulos
 * e forma o triângulo/tenda com a comida legível dos dois lados.
 *
 * Na folha A4 vão SOMENTE os prismas — nada de título, instruções ou rodapé.
 * Paginação: nunca encolher para caber tudo numa folha; o modelo é uma folha com
 * quantos prismas couberem naquele tamanho e os excedentes fluem para outras
 * folhas geradas sozinhas.
 */

export interface RanchoSettings {
  /** Escala do prisma em % (100 = tamanho do PDF). */
  scalePct: number;
  /** Tamanho alvo da fonte do texto, em pt. */
  fontPt: number;
}

export const RANCHO_SERIF_FONT = '"Cormorant Garamond", Georgia, "Times New Roman", serif';

export const RANCHO_FACE_WIDTH_MM = 187;
export const RANCHO_FACE_HEIGHT_MM = 17;
export const RANCHO_PRISM_GAP_MM = 6;
export const RANCHO_PAGE_MARGIN_MM = 8;
/** Largura útil de uma linha de prismas na folha (margens laterais de 11,5 mm). */
export const RANCHO_MAX_ROW_WIDTH_MM = 187;
export const RANCHO_BORDER_MM = 0.5;
export const RANCHO_FOLD_LINE_MM = 0.35;

export const RANCHO_ORNAMENTO = {
  src: '/assets/rancho-ornamento.svg',
  /** Tamanho base (escala 100%) — o ornamento escala junto com o prisma. */
  sizeMm: 15,
  insetMm: 1.2,
};

export const RANCHO_STANDARD_FONT_PT = 40;
export const RANCHO_MIN_FONT_PT = 12;
export const RANCHO_MAX_FONT_PT = 80;
export const RANCHO_DEFAULT_SCALE_PCT = 100;
export const RANCHO_MIN_SCALE_PCT = 40;
export const RANCHO_MAX_SCALE_PCT = 200;

export const DEFAULT_RANCHO_SETTINGS: RanchoSettings = {
  scalePct: RANCHO_DEFAULT_SCALE_PCT,
  fontPt: RANCHO_STANDARD_FONT_PT,
};

export const DEFAULT_RANCHO_ITEMS: string[] = [
  'Vinagrete',
  'Arroz',
  'Carne',
  'Drumet',
  'Linguiça',
  'Frango',
  'Lombo Suíno',
  'Batata Frita',
  'Pão de Alho',
];

export function clampRanchoFontPt(value: number): number {
  if (!Number.isFinite(value)) return RANCHO_STANDARD_FONT_PT;
  const clamped = Math.min(RANCHO_MAX_FONT_PT, Math.max(RANCHO_MIN_FONT_PT, value));
  return Math.round(clamped * 2) / 2;
}

export function clampRanchoScalePct(value: number): number {
  if (!Number.isFinite(value)) return RANCHO_DEFAULT_SCALE_PCT;
  return Math.min(
    RANCHO_MAX_SCALE_PCT,
    Math.max(RANCHO_MIN_SCALE_PCT, Math.round(value))
  );
}

export interface RanchoGeometry {
  faceWmm: number;
  faceHmm: number;
  prismWmm: number;
  prismHmm: number;
  /** 1 ou 2 prismas por linha (2 só quando cabem lado a lado). */
  cols: number;
  rows: number;
  perPage: number;
  /** Ornamento escalado junto com o prisma (nunca maior que a face). */
  ornSizeMm: number;
  ornInsetMm: number;
}

export function getRanchoGeometry(settings: RanchoSettings): RanchoGeometry {
  const scale = clampRanchoScalePct(settings.scalePct) / 100;
  const faceWmm = RANCHO_FACE_WIDTH_MM * scale;
  const faceHmm = RANCHO_FACE_HEIGHT_MM * scale;
  const prismWmm = faceWmm;
  const prismHmm = faceHmm * 2;
  const cols = prismWmm * 2 <= RANCHO_MAX_ROW_WIDTH_MM + 0.01 ? 2 : 1;
  const rows = Math.max(
    1,
    Math.floor(
      (A4_HEIGHT_MM - RANCHO_PAGE_MARGIN_MM * 2 + RANCHO_PRISM_GAP_MM) /
        (prismHmm + RANCHO_PRISM_GAP_MM)
    )
  );
  return {
    faceWmm,
    faceHmm,
    prismWmm,
    prismHmm,
    cols,
    rows,
    perPage: rows * cols,
    ornSizeMm: RANCHO_ORNAMENTO.sizeMm * scale,
    ornInsetMm: RANCHO_ORNAMENTO.insetMm * scale,
  };
}

export interface RanchoPrismBox {
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  faceHmm: number;
}

/** Posições dos prismas de uma folha com `count` itens, bloco centralizado na A4. */
export function getRanchoPageBoxes(
  count: number,
  settings: RanchoSettings
): RanchoPrismBox[] {
  if (count <= 0) return [];
  const { faceWmm, faceHmm, prismWmm, prismHmm, cols } = getRanchoGeometry(settings);
  const rowsUsed = Math.max(1, Math.ceil(count / cols));
  const blockH = rowsUsed * prismHmm + (rowsUsed - 1) * RANCHO_PRISM_GAP_MM;
  const topY = (A4_HEIGHT_MM - blockH) / 2;
  const boxes: RanchoPrismBox[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const itemsInRow = Math.min(cols, count - row * cols);
    const yMm = topY + row * (prismHmm + RANCHO_PRISM_GAP_MM);
    let xMm: number;
    if (cols === 2 && itemsInRow === 2) {
      // Dois prismas lado a lado dividem a linha central da folha (um corte só
      // separa os dois): o da esquerda termina no centro e o da direita começa nele.
      xMm = A4_WIDTH_MM / 2 - prismWmm + col * prismWmm;
    } else {
      xMm = (A4_WIDTH_MM - prismWmm) / 2;
    }
    boxes.push({ xMm, yMm, wMm: prismWmm, hMm: prismHmm, faceHmm });
  }
  return boxes;
}

/** Divide os itens em folhas (cada folha = quantos prismas cabem nela). */
export function paginateRanchoItems(
  items: string[],
  settings: RanchoSettings
): string[][] {
  const { perPage } = getRanchoGeometry(settings);
  const pages: string[][] = [];
  for (let i = 0; i < items.length; i += perPage) {
    pages.push(items.slice(i, i + perPage));
  }
  return pages.length > 0 ? pages : [[]];
}

const TEXT_PAD_MM = 2;

function getRanchoSafeWidthMm(
  faceWmm: number,
  ornSizeMm: number = RANCHO_ORNAMENTO.sizeMm,
  ornInsetMm: number = RANCHO_ORNAMENTO.insetMm
): number {
  return Math.max(
    10,
    faceWmm - 2 * (ornInsetMm + ornSizeMm + TEXT_PAD_MM)
  );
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
 * Tamanho de fonte ajustado: igual ao alvo, salvo se o texto não couber na largura
 * segura entre os ornamentos ou na altura da face — aí encolhe até caber.
 */
export function computeRanchoFittedFontPt(
  text: string,
  targetFontPt: number,
  faceWmm: number,
  faceHmm: number,
  ornSizeMm: number = RANCHO_ORNAMENTO.sizeMm,
  ornInsetMm: number = RANCHO_ORNAMENTO.insetMm
): number {
  const startPt = clampRanchoFontPt(targetFontPt);
  const clean = text.trim();
  // Altura útil da face: a altura de caixa (~0,72em) precisa caber com folga.
  const heightCapPt = Math.max(
    8,
    ((faceHmm - TEXT_PAD_MM * 2) * 72) / 25.4 / 0.72
  );
  let sizePt = Math.min(startPt, heightCapPt);
  if (!clean) return sizePt;

  const ctx = getMeasureContext();
  if (!ctx) return sizePt;

  const mmToPx = 96 / 25.4;
  const ptToPx = 96 / 72;
  const maxWidthPx = getRanchoSafeWidthMm(faceWmm, ornSizeMm, ornInsetMm) * 0.97 * mmToPx;

  while (sizePt > 8) {
    ctx.font = `600 ${sizePt * ptToPx}px ${RANCHO_SERIF_FONT}`;
    if (measureTextSafeWidthPx(ctx, clean) <= maxWidthPx) {
      return sizePt;
    }
    sizePt = Number((sizePt - 0.5).toFixed(1));
  }
  return 8;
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

/**
 * Renderiza uma folha A4 com os prismas da página em canvas 300 DPI (2480 x 3508).
 */
export async function renderRanchoPageCanvas(
  pageItems: string[],
  settings: RanchoSettings,
  uppercase: boolean
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const ornamentoImg = await loadImage(RANCHO_ORNAMENTO.src);

  const DPI = 300;
  const mmToPx = (mm: number) => (mm * DPI) / 25.4;
  const ptToPx = (pt: number) => (pt * DPI) / 72;

  const canvas = document.createElement('canvas');
  canvas.width = 2480;
  canvas.height = 3508;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Não foi possível inicializar o contexto gráfico.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const { faceWmm, faceHmm, ornSizeMm, ornInsetMm } = getRanchoGeometry(settings);
  const boxes = getRanchoPageBoxes(pageItems.length, settings);
  const ornSizePx = mmToPx(ornSizeMm);
  const ornInsetPx = mmToPx(ornInsetMm);
  const strokePx = mmToPx(RANCHO_BORDER_MM);
  const foldPx = mmToPx(RANCHO_FOLD_LINE_MM);

  for (let idx = 0; idx < pageItems.length; idx++) {
    const box = boxes[idx];
    const rawText = pageItems[idx].trim();
    const text = uppercase ? rawText.toUpperCase() : rawText;
    const fittedPt = computeRanchoFittedFontPt(text, settings.fontPt, faceWmm, faceHmm, ornSizeMm, ornInsetMm);
    const fontPx = ptToPx(fittedPt);

    const rectX = mmToPx(box.xMm);
    const rectW = mmToPx(box.wMm);
    const rectY = mmToPx(box.yMm);
    const rectH = mmToPx(box.hMm);
    const faceH = mmToPx(box.faceHmm);
    const textCenterX = rectX + rectW / 2;

    const drawFace = (faceY: number, rotated: boolean) => {
      const faceCenterY = faceY + faceH / 2;

      // Ornamento do canto superior esquerdo da face
      ctx.drawImage(ornamentoImg, rectX + ornInsetPx, faceY + ornInsetPx, ornSizePx, ornSizePx);
      // Ornamento do canto inferior direito (mesma arte, girada 180°)
      ctx.save();
      ctx.translate(
        rectX + rectW - ornInsetPx - ornSizePx / 2,
        faceY + faceH - ornInsetPx - ornSizePx / 2
      );
      ctx.rotate(Math.PI);
      ctx.drawImage(ornamentoImg, -ornSizePx / 2, -ornSizePx / 2, ornSizePx, ornSizePx);
      ctx.restore();

      // Texto centralizado da face (a face de cima é girada 180°)
      ctx.save();
      ctx.translate(textCenterX, faceCenterY);
      if (rotated) {
        ctx.rotate(Math.PI);
      }
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${fontPx}px ${RANCHO_SERIF_FONT}`;
      if (text) {
        ctx.fillText(text, 0, 0);
      }
      ctx.restore();
    };

    // Face de cima (girada 180° para a dobra) e face de baixo (direita)
    drawFace(rectY, true);
    drawFace(rectY + faceH, false);

    // Linha de dobra tracejada entre as duas faces
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = foldPx;
    ctx.setLineDash([mmToPx(2.2), mmToPx(1.6)]);
    ctx.beginPath();
    ctx.moveTo(rectX, rectY + faceH);
    ctx.lineTo(rectX + rectW, rectY + faceH);
    ctx.stroke();
    ctx.restore();

    // Contorno do prisma (linha de corte)
    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = strokePx;
    ctx.strokeRect(rectX + strokePx / 2, rectY + strokePx / 2, rectW - strokePx, rectH - strokePx);
    ctx.restore();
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
 * Gera o PDF A4 com todas as folhas (uma página por folha de prismas),
 * no mesmo formato do exportador de prismas de nome (PDF 1.4, JPEG 300 DPI).
 */
export async function generateRanchoPdfBlob(
  items: string[],
  settings: RanchoSettings,
  uppercase: boolean
): Promise<Blob> {
  const pages = paginateRanchoItems(items, settings);
  const canvases: HTMLCanvasElement[] = [];
  for (const pageItems of pages) {
    canvases.push(await renderRanchoPageCanvas(pageItems, settings, uppercase));
  }
  const jpegs = canvases.map((canvas) =>
    base64ToBytes(canvas.toDataURL('image/jpeg', 0.96).split(',')[1])
  );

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

  const pageCount = canvases.length;
  const kids = Array.from({ length: pageCount }, (_, i) => `${3 + i * 3} 0 R`).join(' ');

  pushStr('%PDF-1.4\n');

  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(bytePos);
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>\nendobj\n`);

  for (let i = 0; i < pageCount; i++) {
    const pageObj = 3 + i * 3;
    const imgObj = 4 + i * 3;
    const contentObj = 5 + i * 3;
    const jpegBytes = jpegs[i];
    const canvas = canvases[i];

    offsets.push(bytePos);
    pushStr(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Resources << /XObject << /Im${i} ${imgObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`
    );

    offsets.push(bytePos);
    pushStr(
      `${imgObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushStr('\nendstream\nendobj\n');

    const contentStream = 'q\n595.2756 0 0 841.8898 0 0 cm\n/Im' + i + ' Do\nQ\n';
    offsets.push(bytePos);
    pushStr(
      `${contentObj} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
    );
  }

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
  pageItems: string[],
  settings: RanchoSettings,
  uppercase: boolean
): Promise<Blob> {
  const canvas = await renderRanchoPageCanvas(pageItems, settings, uppercase);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar imagem PNG.'));
    }, 'image/png');
  });
}
