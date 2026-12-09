import { ANIV_H_PX, ANIV_METRICS, ANIV_W_PX } from './aniversarioCard';
import { CARTAO_ASSET_RATIOS, CARTOES_ASSETS } from '../shared/cartoesAssets';
import type {
  CommanderCardBlockKey,
  CommanderCardConfig,
  CommanderFontFamily,
  CommanderTextBlockStyle,
} from './commanderTypes';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Falha ao carregar imagem: ${src}`));
    img.src = src;
  });
}

interface LoadedCardAssets {
  marcaDagua: HTMLImageElement;
  distintivo1BiMec: HTMLImageElement;
  distintivoFeb: HTMLImageElement;
  assinaturaCmt: HTMLImageElement;
}

let cachedCommanderAssetsPromise: Promise<LoadedCardAssets> | null = null;

function loadCommanderCardAssets(): Promise<LoadedCardAssets> {
  if (!cachedCommanderAssetsPromise) {
    cachedCommanderAssetsPromise = Promise.all([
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
  return cachedCommanderAssetsPromise;
}

function getFontStack(family: CommanderFontFamily): string {
  switch (family) {
    case 'Times New Roman':
      return '"Times New Roman", Georgia, serif';
    case 'Georgia':
      return 'Georgia, "Times New Roman", serif';
    case 'Open Sans':
      return '"Open Sans", "Plus Jakarta Sans", Arial, sans-serif';
    case 'Plus Jakarta Sans':
      return '"Plus Jakarta Sans", "Open Sans", Arial, sans-serif';
    case 'Arial':
      return 'Arial, Helvetica, sans-serif';
    case 'Courier New':
      return '"Courier New", Courier, monospace';
  }
}

function buildCanvasFont(style: CommanderTextBlockStyle, sizeOverride?: number): string {
  const italic = style.italic ? 'italic ' : '';
  const weight = style.bold ? '700' : '400';
  const size = Math.max(10, Math.round((sizeOverride ?? style.fontSize) * 10) / 10);
  return `${italic}${weight} ${size}px ${getFontStack(style.fontFamily)}`;
}

function measureTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  letterSpacing: number
): number {
  if (!text) return 0;
  if (!letterSpacing) return ctx.measureText(text).width;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += ctx.measureText(text[i]).width;
    if (i < text.length - 1) total += letterSpacing;
  }
  return total;
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  letterSpacing: number
) {
  if (!letterSpacing) {
    ctx.fillText(text, x, y);
    return;
  }
  let cursorX = x;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + letterSpacing;
  }
}

function drawSingleLineBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  style: CommanderTextBlockStyle,
  box: { left: number; width: number; baselineY: number },
  autoShrinkMinSize = 16
): { x: number; y: number; w: number; h: number } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  let fontSize = style.fontSize;
  let tracking = style.letterSpacing;
  ctx.font = buildCanvasFont(style, fontSize);
  let textW = measureTrackedText(ctx, trimmed, tracking);

  if (textW > box.width && textW > 0) {
    const ratio = box.width / textW;
    fontSize = Math.max(autoShrinkMinSize, fontSize * ratio);
    tracking = tracking * ratio;
    ctx.font = buildCanvasFont(style, fontSize);
    textW = measureTrackedText(ctx, trimmed, tracking);
  }

  let drawX = box.left;
  if (style.align === 'center' || style.align === 'justify') {
    drawX = box.left + (box.width - textW) / 2;
  } else if (style.align === 'right') {
    drawX = box.left + box.width - textW;
  }

  const finalX = drawX + style.offsetX;
  const finalY = box.baselineY + style.offsetY;

  ctx.fillStyle = style.color || '#111111';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  drawTrackedText(ctx, trimmed, finalX, finalY, tracking);

  return {
    x: finalX - 10,
    y: finalY - fontSize * 0.65,
    w: textW + 20,
    h: fontSize * 1.3,
  };
}

interface WrappedParagraphLine {
  words: string[];
  isLastInParagraph: boolean;
}

function wrapTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  letterSpacing: number
): WrappedParagraphLine[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: WrappedParagraphLine[] = [];

  for (const rawPara of paragraphs) {
    const para = rawPara.trim();
    if (!para) {
      lines.push({ words: [], isLastInParagraph: true });
      continue;
    }

    const rawWords = para.split(/\s+/);
    let currentWords: string[] = [];

    for (const word of rawWords) {
      const candidate = currentWords.length > 0 ? `${currentWords.join(' ')} ${word}` : word;
      const w = measureTrackedText(ctx, candidate, letterSpacing);
      if (w <= maxWidth || currentWords.length === 0) {
        currentWords.push(word);
      } else {
        lines.push({ words: currentWords, isLastInParagraph: false });
        currentWords = [word];
      }
    }
    if (currentWords.length > 0) {
      lines.push({ words: currentWords, isLastInParagraph: true });
    }
  }

  return lines;
}

function drawMultiLineBlock(
  ctx: CanvasRenderingContext2D,
  text: string,
  style: CommanderTextBlockStyle,
  box: { left: number; top: number; width: number; maxHeight: number },
  lineHeightRatio = 1.54
): { x: number; y: number; w: number; h: number } | null {
  if (!text.trim()) return null;

  let fontSize = style.fontSize;
  const minFont = Math.min(18, style.fontSize);
  let lines: WrappedParagraphLine[] = [];

  while (fontSize >= minFont) {
    ctx.font = buildCanvasFont(style, fontSize);
    lines = wrapTextToWidth(ctx, text, box.width, style.letterSpacing);
    const totalH = lines.length * fontSize * lineHeightRatio;
    if (totalH <= box.maxHeight || fontSize <= minFont) break;
    fontSize -= 1;
  }

  ctx.font = buildCanvasFont(style, fontSize);
  ctx.fillStyle = style.color || '#111111';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const lineHeight = fontSize * lineHeightRatio;
  const spaceW = measureTrackedText(ctx, ' ', style.letterSpacing);
  const startX = box.left + style.offsetX;
  const startY = box.top + style.offsetY;

  let cursorY = startY;
  for (const line of lines) {
    if (line.words.length === 0) {
      cursorY += lineHeight * 0.65;
      continue;
    }

    const joined = line.words.join(' ');
    const lineW = measureTrackedText(ctx, joined, style.letterSpacing);

    if (style.align === 'justify' && !line.isLastInParagraph && line.words.length > 1) {
      const wordWidths = line.words.map((w) => measureTrackedText(ctx, w, style.letterSpacing));
      const sumWords = wordWidths.reduce((a, b) => a + b, 0);
      const gap = Math.max(spaceW * 0.65, (box.width - sumWords) / (line.words.length - 1));
      let cx = startX;
      for (let i = 0; i < line.words.length; i++) {
        drawTrackedText(ctx, line.words[i], cx, cursorY, style.letterSpacing);
        cx += wordWidths[i] + gap;
      }
    } else if (style.align === 'center') {
      drawTrackedText(ctx, joined, startX + (box.width - lineW) / 2, cursorY, style.letterSpacing);
    } else if (style.align === 'right') {
      drawTrackedText(ctx, joined, startX + box.width - lineW, cursorY, style.letterSpacing);
    } else {
      drawTrackedText(ctx, joined, startX, cursorY, style.letterSpacing);
    }

    cursorY += lineHeight;
  }

  return {
    x: startX - 10,
    y: startY - 8,
    w: box.width + 20,
    h: Math.max(lineHeight, cursorY - startY) + 12,
  };
}

export interface RenderCommanderCardOptions {
  highlightBlock?: CommanderCardBlockKey | null;
}

export async function renderCommanderCardToCanvas(
  canvas: HTMLCanvasElement,
  config: CommanderCardConfig,
  options?: RenderCommanderCardOptions
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const assets = await loadCommanderCardAssets();

  if (canvas.width !== ANIV_W_PX) canvas.width = ANIV_W_PX;
  if (canvas.height !== ANIV_H_PX) canvas.height = ANIV_H_PX;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível.');

  const m = ANIV_METRICS;

  // White card base
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, ANIV_W_PX, ANIV_H_PX);

  // Outer blue border (#4A94FA) touching inner red border (#FC2902) directly
  ctx.strokeStyle = '#4A94FA';
  ctx.lineWidth = m.blueBorder;
  ctx.strokeRect(
    m.blueBorder / 2,
    m.blueBorder / 2,
    ANIV_W_PX - m.blueBorder,
    ANIV_H_PX - m.blueBorder
  );

  ctx.strokeStyle = '#FC2902';
  ctx.lineWidth = m.redBorder;
  ctx.strokeRect(
    m.blueBorder + m.redBorder / 2,
    m.blueBorder + m.redBorder / 2,
    ANIV_W_PX - (m.blueBorder + m.redBorder / 2) * 2,
    ANIV_H_PX - (m.blueBorder + m.redBorder / 2) * 2
  );

  // Institutional watermark
  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.drawImage(assets.marcaDagua, m.innerLeft, m.innerTop + 30, m.innerW, m.innerH - 30);
  ctx.restore();

  // Top-left & top-right badges
  ctx.drawImage(
    assets.distintivo1BiMec,
    m.leftPatch.x,
    m.leftPatch.y,
    m.leftPatch.w,
    m.leftPatch.h
  );
  ctx.drawImage(
    assets.distintivoFeb,
    m.rightPatch.x,
    m.rightPatch.y,
    m.rightPatch.w,
    m.rightPatch.h
  );

  const bounds: Partial<
    Record<CommanderCardBlockKey, { x: number; y: number; w: number; h: number }>
  > = {};

  // 1. Optional Header Title (between badges, centered nicely at top)
  const headerRect = drawSingleLineBlock(
    ctx,
    config.headerTitle,
    config.styles.headerTitle,
    { left: 320, width: 960, baselineY: 215 },
    16
  );
  if (headerRect) bounds.headerTitle = headerRect;

  // Dynamic vertical spacing depending on whether OM subtitle / greeting are present
  const hasOmSubtitle = Boolean(config.omSubtitle.trim());
  const hasGreeting = Boolean(config.greetingLine.trim());

  // 2. Recipient Line
  const recipientY = hasOmSubtitle ? 378 : 400;
  const recipientRect = drawSingleLineBlock(
    ctx,
    config.recipientLine,
    config.styles.recipientLine,
    { left: 140, width: 1320, baselineY: recipientY },
    18
  );
  if (recipientRect) bounds.recipientLine = recipientRect;

  // 3. OM Subtitle
  const omSubtitleRect = drawSingleLineBlock(
    ctx,
    config.omSubtitle,
    config.styles.omSubtitle,
    { left: 160, width: 1280, baselineY: 425 },
    16
  );
  if (omSubtitleRect) bounds.omSubtitle = omSubtitleRect;

  // 4. Greeting Line
  const greetingY = hasOmSubtitle ? 476 : 458;
  const greetingRect = drawSingleLineBlock(
    ctx,
    config.greetingLine,
    config.styles.greetingLine,
    { left: m.bodyX, width: m.bodyMaxW, baselineY: greetingY },
    16
  );
  if (greetingRect) bounds.greetingLine = greetingRect;

  // 5. Body Text
  const bodyTop = hasGreeting ? (hasOmSubtitle ? 512 : 495) : hasOmSubtitle ? 472 : 488;
  const bodyMaxH = Math.max(180, 772 - bodyTop);
  const bodyRect = drawMultiLineBlock(
    ctx,
    config.bodyText,
    config.styles.bodyText,
    { left: m.bodyX, top: bodyTop, width: m.bodyMaxW, maxHeight: bodyMaxH },
    1.52
  );
  if (bodyRect) bounds.bodyText = bodyRect;

  // 6. Date Line
  const dateRect = drawSingleLineBlock(
    ctx,
    config.dateLine,
    config.styles.dateLine,
    { left: 190, width: 1220, baselineY: 804 },
    18
  );
  if (dateRect) bounds.dateLine = dateRect;

  // 7. Handwritten Signature Image (optional & resizable)
  if (config.showSignatureImage) {
    const safeSigScale = Math.max(
      0.5,
      Math.min(2.0, Number.isFinite(config.signatureScale) ? config.signatureScale : 1)
    );
    const sigH = 320 * safeSigScale;
    const sigW = sigH * CARTAO_ASSET_RATIOS.assinaturaCmt;
    const sigX = ANIV_W_PX / 2 + config.styles.signerName.offsetX - sigW / 2;
    const sigY = m.cmdNameY + config.styles.signerName.offsetY - sigH * 0.62;
    ctx.drawImage(assets.assinaturaCmt, sigX, sigY, sigW, sigH);
  }

  // 8. Signer Name
  const signerNameRect = drawSingleLineBlock(
    ctx,
    config.signerName,
    config.styles.signerName,
    { left: 180, width: 1240, baselineY: m.cmdNameY },
    18
  );
  if (signerNameRect) bounds.signerName = signerNameRect;

  // 9. Signer Title
  const signerTitleRect = drawSingleLineBlock(
    ctx,
    config.signerTitle,
    config.styles.signerTitle,
    { left: 180, width: 1240, baselineY: m.cmdTitleY },
    16
  );
  if (signerTitleRect) bounds.signerTitle = signerTitleRect;

  // Optional editor focus frame (only shown in live editor when adjusting styles, never on export)
  if (options?.highlightBlock && bounds[options.highlightBlock]) {
    const b = bounds[options.highlightBlock]!;
    ctx.save();
    ctx.strokeStyle = 'rgba(45, 90, 67, 0.85)';
    ctx.fillStyle = 'rgba(45, 90, 67, 0.06)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.restore();
  }
}

export async function renderCommanderCardCanvas(
  config: CommanderCardConfig
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = ANIV_W_PX;
  canvas.height = ANIV_H_PX;
  await renderCommanderCardToCanvas(canvas, config);
  return canvas;
}

export async function generateCommanderCardPngBlob(
  config: CommanderCardConfig
): Promise<Blob> {
  const canvas = await renderCommanderCardCanvas(config);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar a imagem PNG do cartão do Comandante de OM.'));
    }, 'image/png');
  });
}
