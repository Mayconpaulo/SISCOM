import {
  A4_H_MM,
  A4_W_MM,
  computeCartaoLayout,
} from '../boasVindas/boasVindasPdf';
import {
  CARTAO_ASSET_RATIOS,
  CARTOES_ASSETS,
  type JustifiedWord,
} from '../shared/cartoesAssets';
import type {
  CartaoLivreBodyAlign,
  CartaoLivreBodyFont,
  CartaoLivreConfig,
  CartaoLivreTitleFont,
} from './cartaoLivreTypes';
import { parseBodyParagraphs, stripBodyAlignmentMarkers } from './bodyAlignment';

export function getLivreFontFamilyCss(
  family: CartaoLivreTitleFont | CartaoLivreBodyFont
): string {
  if (family === 'serif') return '"Times New Roman", Georgia, serif';
  if (family === 'cursive') {
    return '"Great Vibes", "Edwardian Script ITC", "Brush Script MT", Georgia, cursive';
  }
  return '"Open Sans", "Plus Jakarta Sans", Arial, sans-serif';
}

export interface LivreWrappedLine {
  words: JustifiedWord[];
  rawText: string;
  lineWidthMm: number;
  isLastInParagraph: boolean;
}

export interface LivreBodyLayout {
  lines: LivreWrappedLine[];
  fontSizeMm: number;
  lineHeightMm: number;
  totalHeightMm: number;
}

export interface CartaoLivreMetrics {
  unit: number;
  hasBorder: boolean;
  outerThickness: number;
  whiteGap: number;
  innerThickness: number;
  innerInset: number;
  innerLeft: number;
  innerTop: number;
  innerW: number;
  innerH: number;
  leftPatch: { x: number; y: number; w: number; h: number };
  rightPatch: { x: number; y: number; w: number; h: number };
  watermarkBox: { x: number; y: number; w: number; h: number };
  contentLeft: number;
  contentRight: number;
  contentMaxW: number;
  titleBaseX: number;
  titleBaseY: number;
  titleFontSizeMm: number;
  titleLineHeightMm: number;
  titleMaxW: number;
  bodyX: number;
  bodyY: number;
  bodyMaxW: number;
  bodyBaseFontSizeMm: number;
  dateX: number;
  dateY: number;
  dateFontSizeMm: number;
  dateMaxW: number;
  sigCenterX: number;
  sigImgBox: { x: number; y: number; w: number; h: number };
  signerNameY: number;
  signerNameSizeMm: number;
  signerTitleY: number;
  signerTitleSizeMm: number;
  signerMaxW: number;
  sigGroupTopY: number;
  sigGroupBottomY: number;
}

export function getCartaoLivreMetrics(config: CartaoLivreConfig): CartaoLivreMetrics {
  const cardW = config.cardWidthMm;
  const cardH = config.cardHeightMm;
  const unit = Math.min(cardW / 134, cardH / 95);

  const hasBorder = config.borderStyle !== 'sem_borda';
  const outerThickness = hasBorder ? 2.55 * unit : 0;
  const whiteGap = hasBorder ? 0.55 * unit : 0;
  const innerThickness =
    config.borderStyle === 'oficial'
      ? 1.95 * unit
      : config.borderStyle === 'luto'
        ? 1.55 * unit
        : 0;
  const innerInset = outerThickness + whiteGap;

  const innerLeft = hasBorder ? innerInset + innerThickness : 4.2 * unit;
  const innerTop = hasBorder ? innerInset + innerThickness : 4.2 * unit;
  const innerW = Math.max(10, cardW - innerLeft * 2);
  const innerH = Math.max(10, cardH - innerTop * 2);

  // Side patches
  const leftPatchH = cardH * 0.195;
  const leftPatchW = leftPatchH * CARTAO_ASSET_RATIOS.distintivo1BiMec;
  const leftPatch = {
    x: innerLeft + innerW * 0.032,
    y: innerTop + innerH * 0.032,
    w: leftPatchW,
    h: leftPatchH,
  };

  const rightPatchH = cardH * 0.19;
  const rightPatchW = rightPatchH * CARTAO_ASSET_RATIOS.distintivoFeb;
  const rightPatch = {
    x: innerLeft + innerW - innerW * 0.032 - rightPatchW,
    y: innerTop + innerH * 0.036,
    w: rightPatchW,
    h: rightPatchH,
  };

  // Watermark box
  let wmW = innerW * 0.94;
  let wmH = wmW / CARTAO_ASSET_RATIOS.marcaDagua;
  if (wmH > innerH * 0.92) {
    wmH = innerH * 0.92;
    wmW = wmH * CARTAO_ASSET_RATIOS.marcaDagua;
  }
  const watermarkBox = {
    x: cardW / 2 - wmW / 2,
    y: innerTop + (innerH - wmH) * 0.56,
    w: wmW,
    h: wmH,
  };

  const contentPadX = innerW * 0.065;
  const contentLeft = innerLeft + contentPadX;
  const contentRight = innerLeft + innerW - contentPadX;
  const contentMaxW = Math.max(12, contentRight - contentLeft);

  // Title metrics
  const titleFontBase =
    config.titleFontFamily === 'cursive' ? 7.8 * unit : 5.4 * unit;
  const titleFontSizeMm = titleFontBase * config.titleSizeScale;
  const titleLineHeightMm = titleFontSizeMm * 1.18;
  const titleAnchorBaseX =
    config.titleAlign === 'left'
      ? contentLeft
      : config.titleAlign === 'right'
        ? contentRight
        : cardW / 2;
  const titleBaseX = titleAnchorBaseX + config.titleOffsetX;
  const titleDefaultY = config.showPatches ? innerTop + innerH * 0.175 : innerTop + innerH * 0.155;
  const titleBaseY = titleDefaultY + config.titleOffsetY;
  const titleMaxW = config.showPatches && config.titleOffsetY < 8 ? innerW * 0.62 : contentMaxW;

  // Body metrics
  const hasVisibleTitle = config.showTitle && config.titleText.trim().length > 0;
  const bodyDefaultY = hasVisibleTitle
    ? innerTop + innerH * 0.305
    : config.showPatches
      ? innerTop + innerH * 0.27
      : innerTop + innerH * 0.19;
  const bodyX = contentLeft + config.bodyOffsetX;
  const bodyY = bodyDefaultY + config.bodyOffsetY;
  const bodyMaxW = contentMaxW;
  const bodyBaseFontSizeMm = 3.25 * unit * config.bodySizeScale;

  // Date metrics
  const dateX = cardW / 2 + config.dateOffsetX;
  const dateY = innerTop + innerH * 0.675 + config.dateOffsetY;
  const dateFontSizeMm = 3.0 * unit * config.dateSizeScale;
  const dateMaxW = contentMaxW;

  // Signature block metrics
  const sigCenterX = cardW / 2 + config.signatureOffsetX;
  const sigH = cardH * 0.245 * config.signatureScale;
  const sigW = sigH * CARTAO_ASSET_RATIOS.assinaturaCmt;
  const signerNameSizeMm = 2.4 * unit * config.signerSizeScale;
  const signerTitleSizeMm = 2.05 * unit * config.signerSizeScale;

  const signerNameY = innerTop + innerH * 0.875 + config.signatureOffsetY;
  const signerTitleY = signerNameY + Math.max(2.9 * unit, signerNameSizeMm * 1.38);

  const sigImgBox = {
    x: sigCenterX - sigW / 2,
    y: signerNameY - sigH * 0.82,
    w: sigW,
    h: sigH,
  };

  const sigGroupTopY = config.includeCommanderSignature
    ? sigImgBox.y
    : signerNameY - signerNameSizeMm * 1.4;
  const sigGroupBottomY =
    config.signerTitle.trim().length > 0
      ? signerTitleY + signerTitleSizeMm * 0.9
      : signerNameY + signerNameSizeMm * 0.9;

  return {
    unit,
    hasBorder,
    outerThickness,
    whiteGap,
    innerThickness,
    innerInset,
    innerLeft,
    innerTop,
    innerW,
    innerH,
    leftPatch,
    rightPatch,
    watermarkBox,
    contentLeft,
    contentRight,
    contentMaxW,
    titleBaseX,
    titleBaseY,
    titleFontSizeMm,
    titleLineHeightMm,
    titleMaxW,
    bodyX,
    bodyY,
    bodyMaxW,
    bodyBaseFontSizeMm,
    dateX,
    dateY,
    dateFontSizeMm,
    dateMaxW,
    sigCenterX,
    sigImgBox,
    signerNameY,
    signerNameSizeMm,
    signerTitleY,
    signerTitleSizeMm,
    signerMaxW: innerW * 0.84,
    sigGroupTopY,
    sigGroupBottomY,
  };
}

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
  }
  return measureCanvas.getContext('2d');
}

export function layoutLivreBodyText(
  text: string,
  maxWidthMm: number,
  fontSizeMm: number,
  fontFamily: CartaoLivreBodyFont,
  bold: boolean,
  italic: boolean,
  align: CartaoLivreBodyAlign
): LivreBodyLayout {
  const ctx = getMeasureCtx();
  const pxScale = 10;
  const cssFamily = getLivreFontFamilyCss(fontFamily);
  const fontStyle = `${italic ? 'italic ' : ''}${bold ? 700 : 400} ${fontSizeMm * pxScale}px ${cssFamily}`;

  if (ctx) {
    ctx.font = fontStyle;
  }

  const measurePx = (s: string): number => {
    if (ctx) return ctx.measureText(s).width;
    return s.length * fontSizeMm * pxScale * 0.48;
  };

  const maxWidthPx = Math.max(20, maxWidthMm * pxScale);
  const spacePx = measurePx(' ');
  const paragraphs = parseBodyParagraphs(text, align);
  const lines: LivreWrappedLine[] = [];

  for (const para of paragraphs) {
    const trimmed = para.text.trim();
    const paraAlign = para.align;
    if (!trimmed) {
      lines.push({
        words: [],
        rawText: '',
        lineWidthMm: 0,
        isLastInParagraph: true,
      });
      continue;
    }

    const rawWords = trimmed.split(/\s+/);
    const paraLines: string[][] = [];
    let currentWords: string[] = [];

    for (const word of rawWords) {
      const candidate = currentWords.length > 0 ? `${currentWords.join(' ')} ${word}` : word;
      if (measurePx(candidate) <= maxWidthPx || currentWords.length === 0) {
        currentWords.push(word);
      } else {
        paraLines.push(currentWords);
        currentWords = [word];
      }
    }
    if (currentWords.length > 0) paraLines.push(currentWords);

    paraLines.forEach((lineWords, idx) => {
      const isLast = idx === paraLines.length - 1;
      const wordWidthsPx = lineWords.map((w) => measurePx(w));
      const naturalStr = lineWords.join(' ');
      const naturalWidthPx = measurePx(naturalStr);

      if (paraAlign === 'justify' && !isLast && lineWords.length > 1) {
        const sumWordsPx = wordWidthsPx.reduce((acc, v) => acc + v, 0);
        const gapPx = Math.max(spacePx * 0.65, (maxWidthPx - sumWordsPx) / (lineWords.length - 1));
        let cursorPx = 0;
        const justified: JustifiedWord[] = lineWords.map((w, wi) => {
          const item = { text: w, xOffsetMm: cursorPx / pxScale };
          cursorPx += wordWidthsPx[wi] + gapPx;
          return item;
        });
        lines.push({
          words: justified,
          rawText: naturalStr,
          lineWidthMm: maxWidthMm,
          isLastInParagraph: false,
        });
      } else {
        const lineWidthMm = naturalWidthPx / pxScale;
        const startOffsetMm =
          paraAlign === 'center'
            ? (maxWidthMm - lineWidthMm) / 2
            : paraAlign === 'right'
              ? maxWidthMm - lineWidthMm
              : 0;
        let cursorPx = startOffsetMm * pxScale;
        const placed: JustifiedWord[] = lineWords.map((w, wi) => {
          const item = { text: w, xOffsetMm: cursorPx / pxScale };
          cursorPx += wordWidthsPx[wi] + spacePx;
          return item;
        });
        lines.push({
          words: placed,
          rawText: naturalStr,
          lineWidthMm,
          isLastInParagraph: isLast,
        });
      }
    });
  }

  const lineHeightMm = fontSizeMm * 1.34;
  return {
    lines,
    fontSizeMm,
    lineHeightMm,
    totalHeightMm: lines.length * lineHeightMm,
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

interface LoadedLivreImages {
  marcaDagua: HTMLImageElement;
  distintivo1BiMec: HTMLImageElement;
  distintivoFeb: HTMLImageElement;
  assinaturaCmt: HTMLImageElement;
}

let cachedImagesPromise: Promise<LoadedLivreImages> | null = null;

function loadLivreImages(): Promise<LoadedLivreImages> {
  if (!cachedImagesPromise) {
    cachedImagesPromise = Promise.all([
      loadImage(CARTOES_ASSETS.marcaDagua),
      loadImage(CARTOES_ASSETS.distintivo1BiMec),
      loadImage(CARTOES_ASSETS.distintivoFeb),
      loadImage(CARTOES_ASSETS.assinaturaCmt),
    ])
      .then(([marcaDagua, distintivo1BiMec, distintivoFeb, assinaturaCmt]) => ({
        marcaDagua,
        distintivo1BiMec,
        distintivoFeb,
        assinaturaCmt,
      }))
      .catch((err) => {
        cachedImagesPromise = null;
        throw err;
      });
  }
  return cachedImagesPromise;
}

function drawFittedTextCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  fontStr: (sizePx: number) => string,
  baseSizePx: number
) {
  let size = baseSizePx;
  ctx.font = fontStr(size);
  const measured = ctx.measureText(text).width;
  if (measured > maxW && measured > 0) {
    size = Math.max(baseSizePx * 0.5, baseSizePx * (maxW / measured));
    ctx.font = fontStr(size);
  }
  ctx.fillText(text, x, y);
}

export function drawSingleCartaoLivreOnCanvas(
  ctx: CanvasRenderingContext2D,
  config: CartaoLivreConfig,
  pxPerMm: number,
  imgs: LoadedLivreImages
): void {
  const wPx = config.cardWidthMm * pxPerMm;
  const hPx = config.cardHeightMm * pxPerMm;
  const m = getCartaoLivreMetrics(config);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, wPx, hPx);
  ctx.clip();

  // White card surface
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, wPx, hPx);

  // Border styles
  if (m.hasBorder) {
    const outerPx = m.outerThickness * pxPerMm;
    const innerInsetPx = m.innerInset * pxPerMm;
    const innerPx = m.innerThickness * pxPerMm;

    ctx.strokeStyle = config.borderStyle === 'luto' ? '#111111' : '#4A94FA';
    ctx.lineWidth = outerPx;
    ctx.strokeRect(outerPx / 2, outerPx / 2, wPx - outerPx, hPx - outerPx);

    ctx.strokeStyle = config.borderStyle === 'luto' ? '#52525B' : '#FC2902';
    ctx.lineWidth = innerPx;
    ctx.strokeRect(
      innerInsetPx + innerPx / 2,
      innerInsetPx + innerPx / 2,
      wPx - (innerInsetPx + innerPx / 2) * 2,
      hPx - (innerInsetPx + innerPx / 2) * 2
    );
  }

  // Watermark
  if (config.showWatermark) {
    ctx.save();
    ctx.globalAlpha = config.borderStyle === 'luto' ? 0.22 : 0.42;
    ctx.drawImage(
      imgs.marcaDagua,
      m.watermarkBox.x * pxPerMm,
      m.watermarkBox.y * pxPerMm,
      m.watermarkBox.w * pxPerMm,
      m.watermarkBox.h * pxPerMm
    );
    ctx.restore();
  }

  // Side patches
  if (config.showPatches) {
    ctx.drawImage(
      imgs.distintivo1BiMec,
      m.leftPatch.x * pxPerMm,
      m.leftPatch.y * pxPerMm,
      m.leftPatch.w * pxPerMm,
      m.leftPatch.h * pxPerMm
    );
    ctx.drawImage(
      imgs.distintivoFeb,
      m.rightPatch.x * pxPerMm,
      m.rightPatch.y * pxPerMm,
      m.rightPatch.w * pxPerMm,
      m.rightPatch.h * pxPerMm
    );
  }

  // Title
  if (config.showTitle && config.titleText.trim()) {
    const titleLines = config.titleText.replace(/\r\n/g, '\n').split('\n');
    const titleCss = getLivreFontFamilyCss(config.titleFontFamily);
    ctx.fillStyle = config.titleColor;
    ctx.textAlign = config.titleAlign;
    ctx.textBaseline = 'middle';

    titleLines.forEach((lineText, idx) => {
      const cleaned = lineText.trim();
      if (!cleaned) return;
      const lineY = (m.titleBaseY + idx * m.titleLineHeightMm) * pxPerMm;
      drawFittedTextCanvas(
        ctx,
        cleaned,
        m.titleBaseX * pxPerMm,
        lineY,
        m.titleMaxW * pxPerMm,
        (sz) =>
          `${config.titleItalic ? 'italic ' : ''}${config.titleBold ? 700 : 400} ${sz}px ${titleCss}`,
        m.titleFontSizeMm * pxPerMm
      );
    });
  }

  // Body text
  if (stripBodyAlignmentMarkers(config.bodyText).trim()) {
    const bodyLayout = layoutLivreBodyText(
      config.bodyText,
      m.bodyMaxW,
      m.bodyBaseFontSizeMm,
      config.bodyFontFamily,
      config.bodyBold,
      config.bodyItalic,
      config.bodyAlign
    );
    const bodyCss = getLivreFontFamilyCss(config.bodyFontFamily);
    ctx.fillStyle = config.bodyColor;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `${config.bodyItalic ? 'italic ' : ''}${config.bodyBold ? 700 : 400} ${bodyLayout.fontSizeMm * pxPerMm}px ${bodyCss}`;

    let curY = m.bodyY * pxPerMm;
    const baseX = m.bodyX * pxPerMm;
    for (const line of bodyLayout.lines) {
      for (const word of line.words) {
        ctx.fillText(word.text, baseX + word.xOffsetMm * pxPerMm, curY);
      }
      curY += bodyLayout.lineHeightMm * pxPerMm;
    }
  }

  // Date
  if (config.showDate && config.dateText.trim()) {
    ctx.fillStyle = config.bodyColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawFittedTextCanvas(
      ctx,
      config.dateText.trim(),
      m.dateX * pxPerMm,
      m.dateY * pxPerMm,
      m.dateMaxW * pxPerMm,
      (sz) => `italic 400 ${sz}px "Open Sans", "Plus Jakarta Sans", Arial, sans-serif`,
      m.dateFontSizeMm * pxPerMm
    );
  }

  // Signature block
  if (config.showSignatureBlock) {
    if (config.includeCommanderSignature) {
      ctx.drawImage(
        imgs.assinaturaCmt,
        m.sigImgBox.x * pxPerMm,
        m.sigImgBox.y * pxPerMm,
        m.sigImgBox.w * pxPerMm,
        m.sigImgBox.h * pxPerMm
      );
    }

    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (config.signerName.trim()) {
      drawFittedTextCanvas(
        ctx,
        config.signerName.trim(),
        m.sigCenterX * pxPerMm,
        m.signerNameY * pxPerMm,
        m.signerMaxW * pxPerMm,
        (sz) => `700 ${sz}px "Times New Roman", Georgia, serif`,
        m.signerNameSizeMm * pxPerMm
      );
    }

    if (config.signerTitle.trim()) {
      drawFittedTextCanvas(
        ctx,
        config.signerTitle.trim(),
        m.sigCenterX * pxPerMm,
        m.signerTitleY * pxPerMm,
        m.signerMaxW * pxPerMm,
        (sz) => `400 ${sz}px "Times New Roman", Georgia, serif`,
        m.signerTitleSizeMm * pxPerMm
      );
    }
  }

  ctx.restore();
}

export async function renderCartaoLivreA4Canvas(
  config: CartaoLivreConfig,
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
  const imgs = await loadLivreImages();

  for (const unit of layout.placedCards) {
    ctx.save();
    const xPx = unit.xMm * pxPerMm;
    const yPx = unit.yMm * pxPerMm;
    const adjustedConfig: CartaoLivreConfig = {
      ...config,
      cardWidthMm: unit.cardW,
      cardHeightMm: unit.cardH,
    };

    if (unit.rotated90) {
      ctx.translate(xPx + unit.slotW * pxPerMm, yPx);
      ctx.rotate(Math.PI / 2);
      drawSingleCartaoLivreOnCanvas(ctx, adjustedConfig, pxPerMm, imgs);
    } else {
      ctx.translate(xPx, yPx);
      drawSingleCartaoLivreOnCanvas(ctx, adjustedConfig, pxPerMm, imgs);
    }
    ctx.restore();
  }

  // External crop ticks & shared cut seams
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

export async function renderCartaoLivreSingleCanvas(
  config: CartaoLivreConfig,
  dpi = 300
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const pxPerMm = dpi / 25.4;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(100, Math.round(config.cardWidthMm * pxPerMm));
  canvas.height = Math.max(100, Math.round(config.cardHeightMm * pxPerMm));

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível.');

  const imgs = await loadLivreImages();
  drawSingleCartaoLivreOnCanvas(ctx, config, pxPerMm, imgs);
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

export async function generateCartaoLivreA4PdfBlob(config: CartaoLivreConfig): Promise<Blob> {
  const canvas = await renderCartaoLivreA4Canvas(config, 300);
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

export async function generateCartaoLivreA4PngBlob(config: CartaoLivreConfig): Promise<Blob> {
  const canvas = await renderCartaoLivreA4Canvas(config, 300);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar PNG da folha A4.'));
    }, 'image/png');
  });
}

export async function generateCartaoLivreSinglePngBlob(config: CartaoLivreConfig): Promise<Blob> {
  const canvas = await renderCartaoLivreSingleCanvas(config, 300);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar PNG do cartão.'));
    }, 'image/png');
  });
}
