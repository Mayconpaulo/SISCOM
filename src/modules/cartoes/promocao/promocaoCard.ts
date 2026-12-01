import {
  A4_H_MM,
  A4_W_MM,
  clampCardDimensions,
  computeCartaoLayout,
  getMaxCardsPerPage,
} from '../boasVindas/boasVindasPdf';
import { formatAniversarianteRecipientLine } from '../aniversario/aniversariantesParser';
import {
  CARTAO_ASSET_RATIOS,
  CARTOES_ASSETS,
  type FittedBodyLine,
  type FittedBodyText,
  type JustifiedWord,
} from '../shared/cartoesAssets';

export { A4_H_MM, A4_W_MM, clampCardDimensions, computeCartaoLayout, getMaxCardsPerPage };

export const PROMOCAO_DEFAULT_COMMANDER_NAME = 'ALEX FERREIRA GOMES JÚNIOR - TC';
export const PROMOCAO_DEFAULT_COMMANDER_TITLE =
  'Comandante do 1º Batalhão de Infantaria Mecanizado (Escola)';

export const DEFAULT_PROMOCAO_BODY =
  'Os integrantes do 1° Batalhão de Infantaria Mecanizado (Escola) - Regimento Sampaio - "Os Punhos de Aço da 9ª de Guerra" congratulam o estimado companheiro por sua justa e meritória promoção, desejando-lhe pleno êxito nas novas responsabilidades e contínuas conquistas ao longo de sua carreira militar.';

const MONTHS_PT_CAPITALIZED = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export function formatTodayPromocaoDate(): string {
  const now = new Date();
  return `Quartel na Vila Militar, RJ, ${now.getDate()} de ${
    MONTHS_PT_CAPITALIZED[now.getMonth()]
  } de ${now.getFullYear()}`;
}

export type PromocaoPrefixMode = 'AUTO' | 'AO' | 'À';

export interface PromocaoConfig {
  cardWidthMm: number;
  cardHeightMm: number;
  countPerPage: number;
  prefix: PromocaoPrefixMode;
  postoGraduacao: string;
  armaQuadro: string;
  nome: string;
  bodyText: string;
  dateText: string;
  includeSignature: boolean;
  commanderName: string;
  commanderTitle: string;
}

export const DEFAULT_PROMOCAO_CONFIG: PromocaoConfig = {
  cardWidthMm: 134,
  cardHeightMm: 95,
  countPerPage: 4,
  prefix: 'AUTO',
  postoGraduacao: 'Cap',
  armaQuadro: 'Inf',
  nome: 'Antônio Igor Ferreira da Silva',
  bodyText: DEFAULT_PROMOCAO_BODY,
  dateText: formatTodayPromocaoDate(),
  includeSignature: true,
  commanderName: PROMOCAO_DEFAULT_COMMANDER_NAME,
  commanderTitle: PROMOCAO_DEFAULT_COMMANDER_TITLE,
};

export function buildPromocaoRecipientLine(config: PromocaoConfig): string {
  const nome = config.nome.trim();
  const posto = config.postoGraduacao.trim();
  const arma = config.armaQuadro.trim();
  if (!nome && !posto && !arma) return 'AO MILITAR';
  return formatAniversarianteRecipientLine(posto, arma, nome, config.prefix);
}

/**
 * Exact proportional metrics matching the Aniversário card layout
 * (outer blue border #4A94FA directly touching inner red border #FC2902,
 *  Regimento Sampaio watermark, top-left 1º BI MEC patch, top-right FEB patch,
 *  wide-tracked serif recipient line, justified italic body, centered serif date,
 *  optional Commander digital signature, bold commander name + title),
 * scaled cleanly to any cardWidthMm × cardHeightMm.
 */
export interface PromocaoCardMetrics {
  unit: number;
  blueBorder: number;
  redBorder: number;
  innerLeft: number;
  innerTop: number;
  innerW: number;
  innerH: number;
  leftPatch: { x: number; y: number; w: number; h: number };
  rightPatch: { x: number; y: number; w: number; h: number };
  recipientY: number;
  recipientSize: number;
  recipientTracking: number;
  recipientMaxW: number;
  bodyX: number;
  bodyY: number;
  bodyMaxW: number;
  bodyMaxH: number;
  dateY: number;
  dateSize: number;
  dateMaxW: number;
  sigBox: { x: number; y: number; w: number; h: number };
  cmdNameY: number;
  cmdNameSize: number;
  cmdTitleY: number;
  cmdTitleSize: number;
  cmdMaxW: number;
}

export function getPromocaoCardMetrics(cardW: number, cardH: number): PromocaoCardMetrics {
  // Reference Aniversário canvas is 1600 × 1135 (aspect ~1.4097, virtually identical to 134 × 95 = 1.4105)
  const sx = cardW / 1600;
  const sy = cardH / 1135;
  const unit = Math.min(sx, sy);

  const blueBorder = 22 * unit;
  const redBorder = 23 * unit;
  const innerLeft = blueBorder + redBorder;
  const innerTop = blueBorder + redBorder;
  const innerW = Math.max(10, cardW - innerLeft * 2);
  const innerH = Math.max(10, cardH - innerTop * 2);

  const leftPatchH = 246 * unit;
  const leftPatchW = leftPatchH * CARTAO_ASSET_RATIOS.distintivo1BiMec;
  const leftPatch = {
    x: innerLeft + 68 * sx,
    y: innerTop + 43 * sy,
    w: leftPatchW,
    h: leftPatchH,
  };

  const rightPatchH = 225 * unit;
  const rightPatchW = rightPatchH * CARTAO_ASSET_RATIOS.distintivoFeb;
  const rightPatch = {
    x: cardW - innerLeft - 59 * sx - rightPatchW,
    y: innerTop + 54 * sy,
    w: rightPatchW,
    h: rightPatchH,
  };

  const sigH = 245 * unit;
  const sigW = sigH * CARTAO_ASSET_RATIOS.assinaturaCmt;
  const sigBox = {
    x: cardW / 2 - sigW / 2,
    y: 828 * sy,
    w: sigW,
    h: sigH,
  };

  return {
    unit,
    blueBorder,
    redBorder,
    innerLeft,
    innerTop,
    innerW,
    innerH,
    leftPatch,
    rightPatch,
    recipientY: 405 * sy,
    recipientSize: 36 * unit,
    recipientTracking: 3.2 * unit,
    recipientMaxW: cardW * 0.825,
    bodyX: cardW * 0.0975,
    bodyY: 492 * sy,
    bodyMaxW: cardW * 0.805,
    bodyMaxH: 262 * sy,
    dateY: 805 * sy,
    dateSize: 34 * unit,
    dateMaxW: cardW * 0.78,
    sigBox,
    cmdNameY: 936 * sy,
    cmdNameSize: 35 * unit,
    cmdTitleY: 976 * sy,
    cmdTitleSize: 31 * unit,
    cmdMaxW: cardW * 0.8,
  };
}

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) measureCanvas = document.createElement('canvas');
  return measureCanvas.getContext('2d');
}

export function fitPromocaoBodyText(
  text: string,
  maxWidthMm: number,
  maxHeightMm: number,
  unit: number
): FittedBodyText {
  const ctx = getMeasureCtx();
  const baseFontSizeMm = 36.5 * unit;
  const minFontSizeMm = 19 * unit;
  const pxScale = 12;

  const cleanParagraphs = text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((p) => p.trim());

  const measurePx = (s: string, fontSizeMm: number): number => {
    if (ctx) return ctx.measureText(s).width;
    return s.length * fontSizeMm * pxScale * 0.45;
  };

  const wrapAt = (fontSizeMm: number): FittedBodyLine[] => {
    if (ctx) {
      ctx.font = `italic 400 ${fontSizeMm * pxScale}px "Open Sans", "Plus Jakarta Sans", Arial, sans-serif`;
    }
    const maxWidthPx = maxWidthMm * pxScale;
    const spacePx = measurePx(' ', fontSizeMm);
    const result: FittedBodyLine[] = [];

    for (const para of cleanParagraphs) {
      if (!para) {
        result.push({ words: [], isLastInParagraph: true, rawText: '' });
        continue;
      }
      const rawWords = para.split(/\s+/);
      const paraLines: string[][] = [];
      let cur: string[] = [];

      for (const w of rawWords) {
        const cand = cur.length > 0 ? `${cur.join(' ')} ${w}` : w;
        if (measurePx(cand, fontSizeMm) <= maxWidthPx || cur.length === 0) {
          cur.push(w);
        } else {
          paraLines.push(cur);
          cur = [w];
        }
      }
      if (cur.length > 0) paraLines.push(cur);

      paraLines.forEach((lineWords, idx) => {
        const isLast = idx === paraLines.length - 1;
        const widths = lineWords.map((w) => measurePx(w, fontSizeMm));

        if (!isLast && lineWords.length > 1) {
          const sumW = widths.reduce((a, b) => a + b, 0);
          const gap = Math.max(spacePx * 0.65, (maxWidthPx - sumW) / (lineWords.length - 1));
          let cx = 0;
          const words: JustifiedWord[] = lineWords.map((w, wi) => {
            const item = { text: w, xOffsetMm: cx / pxScale };
            cx += widths[wi] + gap;
            return item;
          });
          result.push({ words, isLastInParagraph: false, rawText: lineWords.join(' ') });
        } else {
          let cx = 0;
          const words: JustifiedWord[] = lineWords.map((w, wi) => {
            const item = { text: w, xOffsetMm: cx / pxScale };
            cx += widths[wi] + spacePx;
            return item;
          });
          result.push({ words, isLastInParagraph: true, rawText: lineWords.join(' ') });
        }
      });
    }

    return result;
  };

  let size = baseFontSizeMm;
  let lines = wrapAt(size);
  const lineRatio = 1.56;

  while (size > minFontSizeMm) {
    if (lines.length * size * lineRatio <= maxHeightMm) break;
    size -= 1 * unit;
    lines = wrapAt(size);
  }

  return {
    lines,
    fontSizeMm: Math.max(minFontSizeMm, size),
    lineHeightMm: Math.max(minFontSizeMm, size) * lineRatio,
  };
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

interface PromocaoLoadedAssets {
  marcaDagua: HTMLImageElement;
  distintivo1BiMec: HTMLImageElement;
  distintivoFeb: HTMLImageElement;
  assinaturaCmt: HTMLImageElement;
}

let cachedAssetsPromise: Promise<PromocaoLoadedAssets> | null = null;
function loadPromocaoAssets(): Promise<PromocaoLoadedAssets> {
  if (!cachedAssetsPromise) {
    cachedAssetsPromise = Promise.all([
      loadImage(CARTOES_ASSETS.marcaDagua),
      loadImage(CARTOES_ASSETS.distintivo1BiMec),
      loadImage(CARTOES_ASSETS.distintivoFeb),
      loadImage(CARTOES_ASSETS.assinaturaCmt),
    ]).then(([marcaDagua, distintivo1BiMec, distintivoFeb, assinaturaCmt]) => ({
      marcaDagua,
      distintivo1BiMec,
      distintivoFeb,
      assinaturaCmt,
    }));
  }
  return cachedAssetsPromise;
}

function drawTrackedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxW: number,
  fontStr: (size: number) => string,
  baseSize: number,
  baseTracking: number
) {
  let size = baseSize;
  let tracking = baseTracking;
  const measureTotal = (s: string, tr: number) => {
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      w += ctx.measureText(s[i]).width;
      if (i < s.length - 1) w += tr;
    }
    return w;
  };

  ctx.font = fontStr(size);
  let totalW = measureTotal(text, tracking);
  if (totalW > maxW && totalW > 0) {
    const ratio = maxW / totalW;
    size = Math.max(baseSize * 0.48, baseSize * ratio);
    tracking = baseTracking * ratio;
    ctx.font = fontStr(size);
    totalW = measureTotal(text, tracking);
  }

  let cursorX = cx - totalW / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + tracking;
  }
}

function drawFittedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  y: number,
  maxW: number,
  fontStr: (sizePx: number) => string,
  baseSizePx: number
) {
  let size = baseSizePx;
  ctx.font = fontStr(size);
  const measured = ctx.measureText(text).width;
  if (measured > maxW && measured > 0) {
    size = Math.max(baseSizePx * 0.52, baseSizePx * (maxW / measured));
    ctx.font = fontStr(size);
  }
  ctx.textAlign = 'center';
  ctx.fillText(text, cx, y);
}

function drawSinglePromocaoCardOnCanvas(
  ctx: CanvasRenderingContext2D,
  cardW: number,
  cardH: number,
  pxPerMm: number,
  config: PromocaoConfig,
  assets: PromocaoLoadedAssets
) {
  const wPx = cardW * pxPerMm;
  const hPx = cardH * pxPerMm;
  const m = getPromocaoCardMetrics(cardW, cardH);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, wPx, hPx);
  ctx.clip();

  // White card base
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, wPx, hPx);

  // Outer blue border (#4A94FA) touching inner red border (#FC2902) directly (exact Aniversário look)
  const bluePx = m.blueBorder * pxPerMm;
  const redPx = m.redBorder * pxPerMm;

  ctx.strokeStyle = '#4A94FA';
  ctx.lineWidth = bluePx;
  ctx.strokeRect(bluePx / 2, bluePx / 2, wPx - bluePx, hPx - bluePx);

  ctx.strokeStyle = '#FC2902';
  ctx.lineWidth = redPx;
  ctx.strokeRect(
    bluePx + redPx / 2,
    bluePx + redPx / 2,
    wPx - (bluePx + redPx / 2) * 2,
    hPx - (bluePx + redPx / 2) * 2
  );

  // Regimento Sampaio Watermark
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.drawImage(
    assets.marcaDagua,
    m.innerLeft * pxPerMm,
    (m.innerTop + 30 * m.unit) * pxPerMm,
    m.innerW * pxPerMm,
    Math.max(10, (m.innerH - 30 * m.unit) * pxPerMm)
  );
  ctx.restore();

  // Top-left 1º BI MEC patch & Top-right BRASIL FEB patch
  ctx.drawImage(
    assets.distintivo1BiMec,
    m.leftPatch.x * pxPerMm,
    m.leftPatch.y * pxPerMm,
    m.leftPatch.w * pxPerMm,
    m.leftPatch.h * pxPerMm
  );
  ctx.drawImage(
    assets.distintivoFeb,
    m.rightPatch.x * pxPerMm,
    m.rightPatch.y * pxPerMm,
    m.rightPatch.w * pxPerMm,
    m.rightPatch.h * pxPerMm
  );

  // Recipient line (centered wide-tracked Times New Roman)
  const recipientLine = buildPromocaoRecipientLine(config);
  ctx.fillStyle = '#111111';
  ctx.textBaseline = 'middle';
  drawTrackedCenteredText(
    ctx,
    recipientLine,
    wPx / 2,
    m.recipientY * pxPerMm,
    m.recipientMaxW * pxPerMm,
    (sz) => `400 ${sz}px "Times New Roman", Georgia, serif`,
    m.recipientSize * pxPerMm,
    m.recipientTracking * pxPerMm
  );

  // Justified italic Open Sans body paragraph
  const fitted = fitPromocaoBodyText(config.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit);
  ctx.fillStyle = '#111111';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `italic 400 ${fitted.fontSizeMm * pxPerMm}px "Open Sans", "Plus Jakarta Sans", Arial, sans-serif`;

  let by = m.bodyY * pxPerMm;
  const startX = m.bodyX * pxPerMm;
  for (const line of fitted.lines) {
    for (const w of line.words) {
      ctx.fillText(w.text, startX + w.xOffsetMm * pxPerMm, by);
    }
    by += fitted.lineHeightMm * pxPerMm;
  }

  // Centered serif Date line
  const dateLine = config.dateText.trim();
  if (dateLine) {
    ctx.fillStyle = '#111111';
    ctx.textBaseline = 'middle';
    drawFittedCenteredText(
      ctx,
      dateLine,
      wPx / 2,
      m.dateY * pxPerMm,
      m.dateMaxW * pxPerMm,
      (sz) => `400 ${sz}px "Times New Roman", Georgia, serif`,
      m.dateSize * pxPerMm
    );
  }

  // Optional Commander digital signature (controlled by user toggle!)
  if (config.includeSignature) {
    ctx.drawImage(
      assets.assinaturaCmt,
      m.sigBox.x * pxPerMm,
      m.sigBox.y * pxPerMm,
      m.sigBox.w * pxPerMm,
      m.sigBox.h * pxPerMm
    );
  }

  // Commander Name & Title
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'middle';
  drawFittedCenteredText(
    ctx,
    config.commanderName.trim() || PROMOCAO_DEFAULT_COMMANDER_NAME,
    wPx / 2,
    m.cmdNameY * pxPerMm,
    m.cmdMaxW * pxPerMm,
    (sz) => `700 ${sz}px "Times New Roman", Georgia, serif`,
    m.cmdNameSize * pxPerMm
  );
  drawFittedCenteredText(
    ctx,
    config.commanderTitle.trim() || PROMOCAO_DEFAULT_COMMANDER_TITLE,
    wPx / 2,
    m.cmdTitleY * pxPerMm,
    m.cmdMaxW * pxPerMm,
    (sz) => `400 ${sz}px "Times New Roman", Georgia, serif`,
    m.cmdTitleSize * pxPerMm
  );

  ctx.restore();
}

export async function renderPromocaoA4PageCanvas(
  config: PromocaoConfig,
  dpi = 300
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const pxPerMm = dpi / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(A4_W_MM * pxPerMm);
  canvas.height = Math.round(A4_H_MM * pxPerMm);

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const layout = computeCartaoLayout(config.cardWidthMm, config.cardHeightMm, config.countPerPage);
  const assets = await loadPromocaoAssets();

  for (const unit of layout.placedCards) {
    ctx.save();
    const xPx = unit.xMm * pxPerMm;
    const yPx = unit.yMm * pxPerMm;
    if (unit.rotated90) {
      ctx.translate(xPx + unit.slotW * pxPerMm, yPx);
      ctx.rotate(Math.PI / 2);
      drawSinglePromocaoCardOnCanvas(ctx, unit.cardW, unit.cardH, pxPerMm, config, assets);
    } else {
      ctx.translate(xPx, yPx);
      drawSinglePromocaoCardOnCanvas(ctx, unit.cardW, unit.cardH, pxPerMm, config, assets);
    }
    ctx.restore();
  }

  // External crop ticks & shared cut seams (identical to Boas-Vindas A4 sheet)
  const tickLen = 2.6 * pxPerMm;
  const tickOffset = 0.6 * pxPerMm;
  const bx0 = layout.blockXMm * pxPerMm;
  const by0 = layout.blockYMm * pxPerMm;
  const bx1 = (layout.blockXMm + layout.blockWMm) * pxPerMm;
  const by1 = (layout.blockYMm + layout.blockHMm) * pxPerMm;

  ctx.save();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
  ctx.lineWidth = Math.max(1, 0.16 * pxPerMm);

  const allVerticalXs = [bx0, ...layout.sharedVerticalSeamsMm.map((x) => x * pxPerMm), bx1];
  for (const vx of allVerticalXs) {
    ctx.beginPath();
    ctx.moveTo(vx, Math.max(0, by0 - tickOffset - tickLen));
    ctx.lineTo(vx, Math.max(0, by0 - tickOffset));
    ctx.moveTo(vx, Math.min(canvas.height, by1 + tickOffset));
    ctx.lineTo(vx, Math.min(canvas.height, by1 + tickOffset + tickLen));
    ctx.stroke();
  }

  const allHorizontalYs = [by0, ...layout.sharedHorizontalSeamsMm.map((y) => y * pxPerMm), by1];
  for (const hy of allHorizontalYs) {
    ctx.beginPath();
    ctx.moveTo(Math.max(0, bx0 - tickOffset - tickLen), hy);
    ctx.lineTo(Math.max(0, bx0 - tickOffset), hy);
    ctx.moveTo(Math.min(canvas.width, bx1 + tickOffset), hy);
    ctx.lineTo(Math.min(canvas.width, bx1 + tickOffset + tickLen), hy);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = Math.max(1, 0.14 * pxPerMm);
  for (const vxMm of layout.sharedVerticalSeamsMm) {
    const vx = vxMm * pxPerMm;
    ctx.beginPath();
    ctx.moveTo(vx, by0);
    ctx.lineTo(vx, by1);
    ctx.stroke();
  }
  for (const hyMm of layout.sharedHorizontalSeamsMm) {
    const hy = hyMm * pxPerMm;
    ctx.beginPath();
    ctx.moveTo(bx0, hy);
    ctx.lineTo(bx1, hy);
    ctx.stroke();
  }

  ctx.restore();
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

export async function generatePromocaoA4PdfBlob(config: PromocaoConfig): Promise<Blob> {
  const canvas = await renderPromocaoA4PageCanvas(config, 300);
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

export async function generatePromocaoA4PngBlob(config: PromocaoConfig): Promise<Blob> {
  const canvas = await renderPromocaoA4PageCanvas(config, 300);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar PNG da folha A4.'));
    }, 'image/png');
  });
}

export async function generatePromocaoSinglePngBlob(config: PromocaoConfig): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
  const assets = await loadPromocaoAssets();
  const { cardW, cardH } = clampCardDimensions(config.cardWidthMm, config.cardHeightMm);
  const targetWidthPx = 1600;
  const pxPerMm = targetWidthPx / Math.max(1, cardW);
  const canvas = document.createElement('canvas');
  canvas.width = targetWidthPx;
  canvas.height = Math.round(cardH * pxPerMm);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível.');

  drawSinglePromocaoCardOnCanvas(ctx, cardW, cardH, pxPerMm, config, assets);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar PNG individual do cartão de promoção.'));
    }, 'image/png');
  });
}
