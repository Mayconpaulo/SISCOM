import { CARTAO_ASSET_RATIOS, CARTOES_ASSETS } from '../shared/cartoesAssets';

export type PesamesPrefix = 'AO' | 'À' | 'NENHUM';
export type PesamesPhotoMode = 'sem_foto' | 'com_foto';

/** Instagram Stories 9:16 native resolution */
export const PESAMES_W_PX = 1080;
export const PESAMES_H_PX = 1920;

export const PESAMES_BG_ASSET =
  '/assets/aistudio/Story_Instagram_Nota_de_Falecimento_com_Foto_Minimalista_Preto__2__86568e31.png';

/** Original template natural dimensions (used for 1:1 unstretched hero photo placement) */
export const PESAMES_SOURCE_H_PX = 1350;
export const PESAMES_HERO_TOP_OFFSET_PX = 120;
export const PESAMES_HERO_VISIBLE_H_PX = 665;

export const PESAMES_CIRCLE = {
  cx: 540,
  cy: 521.5,
  r: 205,
  diam: 410,
} as const;

export const PESAMES_CROSS = {
  cx: 540,
  cy: 896,
  width: 25,
  height: 39,
  thickness: 4.8,
  barYOffset: -7.5,
} as const;

export const PESAMES_HEADER_TITLE_Y_PX = 746;
export const PESAMES_RECIPIENT_Y_PX = 815;

export const PESAMES_MESSAGE_BOX = {
  centerY: 1270,
  maxWidth: 930,
  maxHeight: 610,
} as const;

export const PESAMES_MESSAGE_BOX_WITH_FOOTER = {
  centerY: 1170,
  maxWidth: 930,
  maxHeight: 435,
} as const;

export const PESAMES_DATE_Y_PX = 1412;
export const PESAMES_SIGNER_NAME_Y_PX = 1525;
export const PESAMES_SIGNER_TITLE_Y_PX = 1564;

export const PESAMES_CREST_BOX = {
  x: 479,
  y: 1645,
  width: 122,
  height: 169,
} as const;

export const DEFAULT_PESAMES_SIGNER_NAME = 'ALEX FERREIRA GOMES JÚNIOR - TC';
export const DEFAULT_PESAMES_SIGNER_TITLE =
  'Comandante do 1º Batalhão de Infantaria Mecanizado (Escola)';

export function getPesamesSignatureBox(signatureScale = 1): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const safeScale = Math.max(
    0.5,
    Math.min(2.0, Number.isFinite(signatureScale) ? signatureScale : 1)
  );
  const height = 215 * safeScale;
  const width = height * CARTAO_ASSET_RATIOS.assinaturaCmt;
  return {
    x: PESAMES_W_PX / 2 - width / 2,
    y: PESAMES_SIGNER_NAME_Y_PX - height * 0.65,
    width,
    height,
  };
}

export const PESAMES_CIRCLE_OFFSET_BOUNDS = {
  minX: -360,
  maxX: 360,
  minY: -320,
  maxY: 1180,
} as const;

export const PESAMES_CROSS_OFFSET_BOUNDS = {
  minX: -490,
  maxX: 490,
  minY: -840,
  maxY: 960,
} as const;

export const DEFAULT_PESAMES_MESSAGE =
  'Receba nossos mais sinceros sentimentos pela sua perda. O 1° Batalhão de Infantaria Mecanizado (Escola) lamenta profundamente este momento difícil e se coloca à disposição para o que for necessário. Esperamos que encontre forças na união de seus familiares e amigos para atravessar este período de luto com serenidade. Conte com nosso apoio e respeito.';

export interface PesamesCardData {
  headerTitle?: string;
  prefix: PesamesPrefix;
  recipientName: string;
  messageText: string;
  dateText?: string;
  includeSignature?: boolean;
  signatureScale?: number;
  signerName?: string;
  signerTitle?: string;
  photoMode: PesamesPhotoMode;
  photoUrl: string | null;
  photoNaturalW: number;
  photoNaturalH: number;
  /** User multiplier around cover-fit size (0.4 to 4.0) */
  photoScale: number;
  /** Photo crop pan offset inside the circle (in 1080x1920 pixels) */
  photoOffsetX: number;
  photoOffsetY: number;
  /** Position offset of the circular frame on the Story card (in 1080x1920 pixels) */
  circleOffsetX: number;
  circleOffsetY: number;
  /** Position offset of the cross (†) on the Story card (in 1080x1920 pixels) */
  crossOffsetX: number;
  crossOffsetY: number;
}

export function clampPesamesCircleOffset(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.round(
      Math.min(PESAMES_CIRCLE_OFFSET_BOUNDS.maxX, Math.max(PESAMES_CIRCLE_OFFSET_BOUNDS.minX, x))
    ),
    y: Math.round(
      Math.min(PESAMES_CIRCLE_OFFSET_BOUNDS.maxY, Math.max(PESAMES_CIRCLE_OFFSET_BOUNDS.minY, y))
    ),
  };
}

export function clampPesamesCrossOffset(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.round(
      Math.min(PESAMES_CROSS_OFFSET_BOUNDS.maxX, Math.max(PESAMES_CROSS_OFFSET_BOUNDS.minX, x))
    ),
    y: Math.round(
      Math.min(PESAMES_CROSS_OFFSET_BOUNDS.maxY, Math.max(PESAMES_CROSS_OFFSET_BOUNDS.minY, y))
    ),
  };
}

/**
 * Formats the optional recipient line.
 * Returns empty string when no recipient name is provided so the card stays completely clean.
 */
export function formatPesamesRecipientLine(prefix: PesamesPrefix, rawName: string): string {
  const collapsed = rawName.trim().replace(/\s+/g, ' ').toUpperCase();
  if (!collapsed || collapsed === '(REMETENTE)') return '';

  if (prefix === 'NENHUM') {
    return collapsed;
  }

  const stripped = collapsed.replace(/^(AO|À)\s+/i, '').trim();
  if (!stripped) return '';
  return `${prefix} ${stripped}`;
}

export interface CircleImageGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Shared cover + resize + pan geometry inside a circle of diameter `circleDiam`
 * centered at `(cx, cy)`. Used identically by the interactive circle cropper,
 * SVG card preview, and high-res Canvas PNG exporter.
 */
export function computeCircleImageGeometry(
  imgW: number,
  imgH: number,
  cx: number,
  cy: number,
  circleDiam: number,
  userScale: number,
  offsetX: number,
  offsetY: number
): CircleImageGeometry {
  const safeW = Math.max(1, imgW);
  const safeH = Math.max(1, imgH);
  const coverScale = Math.max(circleDiam / safeW, circleDiam / safeH);
  const finalScale = coverScale * Math.max(0.25, Math.min(5, userScale || 1));
  const width = safeW * finalScale;
  const height = safeH * finalScale;
  return {
    x: cx - width / 2 + offsetX,
    y: cy - height / 2 + offsetY,
    width,
    height,
  };
}

let measureCanvas: HTMLCanvasElement | null = null;
function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvas) measureCanvas = document.createElement('canvas');
  return measureCanvas.getContext('2d');
}

export interface FittedPesamesRecipient {
  lines: string[];
  fontSizePx: number;
  lineHeightPx: number;
  letterSpacingPx: number;
}

/**
 * Fits recipient line ("À ...", "AO ...", or free text) cleanly inside the Story recipient band.
 */
export function fitPesamesRecipientText(recipientLine: string): FittedPesamesRecipient {
  const clean = recipientLine.trim();
  if (!clean) {
    return { lines: [], fontSizePx: 48, lineHeightPx: 54, letterSpacingPx: 4.3 };
  }

  const ctx = getMeasureCtx();
  const maxWidth = 930;

  const measureWithTracking = (text: string, fontSize: number, tracking: number): number => {
    if (!ctx) return text.length * (fontSize * 0.58 + tracking);
    ctx.font = `400 ${fontSize}px "Plus Jakarta Sans", "Manrope", Arial, sans-serif`;
    const baseW = ctx.measureText(text).width;
    return baseW + Math.max(0, text.length - 1) * tracking;
  };

  for (let size = 48; size >= 28; size -= 1) {
    const tracking = size * 0.09;
    if (measureWithTracking(clean, size, tracking) <= maxWidth) {
      return {
        lines: [clean],
        fontSizePx: size,
        lineHeightPx: size * 1.12,
        letterSpacingPx: tracking,
      };
    }
  }

  const words = clean.split(/\s+/);
  for (let size = 34; size >= 22; size -= 1) {
    const tracking = size * 0.075;
    let bestSplit: [string, string] | null = null;
    let bestDiff = Infinity;

    for (let splitIdx = 1; splitIdx < words.length; splitIdx++) {
      const l1 = words.slice(0, splitIdx).join(' ');
      const l2 = words.slice(splitIdx).join(' ');
      const w1 = measureWithTracking(l1, size, tracking);
      const w2 = measureWithTracking(l2, size, tracking);
      if (w1 <= maxWidth && w2 <= maxWidth) {
        const diff = Math.abs(w1 - w2);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSplit = [l1, l2];
        }
      }
    }

    if (bestSplit) {
      return {
        lines: bestSplit,
        fontSizePx: size,
        lineHeightPx: size * 1.12,
        letterSpacingPx: tracking,
      };
    }
  }

  const mid = Math.ceil(words.length / 2);
  const line1 = words.slice(0, mid).join(' ');
  const line2 = words.slice(mid).join(' ');
  return {
    lines: line2 ? [line1, line2] : [line1],
    fontSizePx: 22,
    lineHeightPx: 25,
    letterSpacingPx: 1.5,
  };
}

export interface FittedPesamesMessageLine {
  text: string;
  yPx: number;
}

export interface FittedPesamesMessage {
  lines: FittedPesamesMessageLine[];
  fontSizePx: number;
  lineHeightPx: number;
  shrunk: boolean;
}

const PESAMES_BASE_MESSAGE_FONT_PX = 45;

/**
 * Wraps and auto-fits the condolence message inside PESAMES_MESSAGE_BOX (Story 9:16 space).
 * Preserves intentional line breaks and centers the block vertically.
 */
export function fitPesamesMessageText(
  rawMessage: string,
  hasFooterBlock = false
): FittedPesamesMessage {
  const box = hasFooterBlock ? PESAMES_MESSAGE_BOX_WITH_FOOTER : PESAMES_MESSAGE_BOX;
  const normalized = rawMessage.replace(/\r\n?/g, '\n');
  if (!normalized.trim()) {
    return {
      lines: [],
      fontSizePx: PESAMES_BASE_MESSAGE_FONT_PX,
      lineHeightPx: PESAMES_BASE_MESSAGE_FONT_PX * 1.24,
      shrunk: false,
    };
  }

  const ctx = getMeasureCtx();
  const paragraphs = normalized.split('\n');

  const measureTextW = (text: string, fontSize: number): number => {
    if (!ctx) return text.length * fontSize * 0.51;
    ctx.font = `400 ${fontSize}px "Plus Jakarta Sans", "Manrope", Arial, sans-serif`;
    return ctx.measureText(text).width;
  };

  const wrapForSize = (
    fontSize: number
  ): { items: Array<{ text: string; isBlank: boolean }>; totalH: number; lineH: number } => {
    const lineH = fontSize * 1.24;
    const blankH = fontSize * 0.7;
    const items: Array<{ text: string; isBlank: boolean }> = [];

    for (const para of paragraphs) {
      const trimmed = para.trim();
      if (!trimmed) {
        if (items.length > 0 && !items[items.length - 1].isBlank) {
          items.push({ text: '', isBlank: true });
        }
        continue;
      }

      const words = trimmed.split(/\s+/);
      let current = '';

      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (measureTextW(candidate, fontSize) <= PESAMES_MESSAGE_BOX.maxWidth) {
          current = candidate;
        } else {
          if (current) {
            items.push({ text: current, isBlank: false });
          }
          if (measureTextW(word, fontSize) > PESAMES_MESSAGE_BOX.maxWidth) {
            let chunk = '';
            for (const ch of word) {
              if (measureTextW(chunk + ch, fontSize) <= PESAMES_MESSAGE_BOX.maxWidth) {
                chunk += ch;
              } else {
                if (chunk) items.push({ text: chunk, isBlank: false });
                chunk = ch;
              }
            }
            current = chunk;
          } else {
            current = word;
          }
        }
      }
      if (current) {
        items.push({ text: current, isBlank: false });
      }
    }

    while (items.length > 0 && items[items.length - 1].isBlank) {
      items.pop();
    }

    const totalH = items.reduce((acc, item) => acc + (item.isBlank ? blankH : lineH), 0);
    return { items, totalH, lineH };
  };

  let chosenSize = 18;
  let chosen = wrapForSize(18);

  for (let size = PESAMES_BASE_MESSAGE_FONT_PX; size >= 18; size -= 1) {
    const attempt = wrapForSize(size);
    if (attempt.totalH <= box.maxHeight) {
      chosenSize = size;
      chosen = attempt;
      break;
    }
  }

  const blankH = chosenSize * 0.7;
  let cursorY = box.centerY - chosen.totalH / 2;
  const lines: FittedPesamesMessageLine[] = [];

  for (const item of chosen.items) {
    if (item.isBlank) {
      cursorY += blankH;
    } else {
      lines.push({
        text: item.text,
        yPx: cursorY + chosen.lineH / 2,
      });
      cursorY += chosen.lineH;
    }
  }

  return {
    lines,
    fontSizePx: chosenSize,
    lineHeightPx: chosen.lineH,
    shrunk: chosenSize < PESAMES_BASE_MESSAGE_FONT_PX,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('blob:') && !src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Falha ao carregar imagem para o cartão de pêsames.'));
    img.src = src;
  });
}

function drawTrackedLineCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  fontSizePx: number,
  trackingPx: number
) {
  ctx.font = `400 ${fontSizePx}px "Plus Jakarta Sans", "Manrope", Arial, sans-serif`;
  let totalW = 0;
  for (let i = 0; i < text.length; i++) {
    totalW += ctx.measureText(text[i]).width;
    if (i < text.length - 1) totalW += trackingPx;
  }

  let cursorX = cx - totalW / 2;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    ctx.fillText(ch, cursorX, cy);
    cursorX += ctx.measureText(ch).width + trackingPx;
  }
}

export async function renderPesamesCardCanvas(card: PesamesCardData): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const [bgImg, crestImg, photoImg, sigImg] = await Promise.all([
    loadImage(PESAMES_BG_ASSET),
    loadImage(CARTOES_ASSETS.distintivo1BiMec),
    card.photoMode === 'com_foto' && card.photoUrl ? loadImage(card.photoUrl) : Promise.resolve(null),
    card.includeSignature ? loadImage(CARTOES_ASSETS.assinaturaCmt) : Promise.resolve(null),
  ]);

  const canvas = document.createElement('canvas');
  canvas.width = PESAMES_W_PX;
  canvas.height = PESAMES_H_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D indisponível.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Solid black Story base (1080 x 1920)
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, PESAMES_W_PX, PESAMES_H_PX);

  // Seamless monochrome sky extension at top (safe zone for Instagram Stories header)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, PESAMES_HERO_TOP_OFFSET_PX + 6);
  skyGrad.addColorStop(0, '#858585');
  skyGrad.addColorStop(1, '#8E8E8E');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, PESAMES_W_PX, PESAMES_HERO_TOP_OFFSET_PX + 6);

  // Aerial Regimento Sampaio hero photo + mourning ribbon (1:1 unstretched slice)
  ctx.drawImage(
    bgImg,
    0,
    0,
    PESAMES_W_PX,
    PESAMES_HERO_VISIBLE_H_PX,
    0,
    PESAMES_HERO_TOP_OFFSET_PX,
    PESAMES_W_PX,
    PESAMES_HERO_VISIBLE_H_PX
  );

  // Seamless black fade merging the bottom of the aerial photo into the Story black canvas
  const fadeStartY = PESAMES_HERO_TOP_OFFSET_PX + 530; // 650
  const fadeEndY = PESAMES_HERO_TOP_OFFSET_PX + PESAMES_HERO_VISIBLE_H_PX; // 785
  const maskGrad = ctx.createLinearGradient(0, fadeStartY, 0, fadeEndY);
  maskGrad.addColorStop(0, 'rgba(0,0,0,0)');
  maskGrad.addColorStop(0.62, 'rgba(0,0,0,1)');
  maskGrad.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = maskGrad;
  ctx.fillRect(0, fadeStartY, PESAMES_W_PX, fadeEndY - fadeStartY + 10);

  // 1º BI Mec crest anchored cleanly near the bottom of the Story
  ctx.drawImage(
    crestImg,
    PESAMES_CREST_BOX.x,
    PESAMES_CREST_BOX.y,
    PESAMES_CREST_BOX.width,
    PESAMES_CREST_BOX.height
  );

  // Circular photo frame when "Com foto" is selected (at customizable circle position)
  const circleCx = PESAMES_CIRCLE.cx + card.circleOffsetX;
  const circleCy = PESAMES_CIRCLE.cy + card.circleOffsetY;

  if (card.photoMode === 'com_foto' && photoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(circleCx, circleCy, PESAMES_CIRCLE.r, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#111111';
    ctx.fillRect(
      circleCx - PESAMES_CIRCLE.r,
      circleCy - PESAMES_CIRCLE.r,
      PESAMES_CIRCLE.diam,
      PESAMES_CIRCLE.diam
    );

    const imgW = photoImg.naturalWidth || card.photoNaturalW || PESAMES_CIRCLE.diam;
    const imgH = photoImg.naturalHeight || card.photoNaturalH || PESAMES_CIRCLE.diam;
    const geom = computeCircleImageGeometry(
      imgW,
      imgH,
      circleCx,
      circleCy,
      PESAMES_CIRCLE.diam,
      card.photoScale,
      card.photoOffsetX,
      card.photoOffsetY
    );
    ctx.drawImage(photoImg, geom.x, geom.y, geom.width, geom.height);
    ctx.restore();
  }

  // Optional Header Title above recipient
  const headerTitleClean = (card.headerTitle ?? '').trim().toUpperCase();
  if (headerTitleClean) {
    ctx.fillStyle = '#FFFFFF';
    let titleSize = 30;
    const maxTitleW = 920;
    ctx.font = `600 ${titleSize}px "Plus Jakarta Sans", "Manrope", Arial, sans-serif`;
    const baseW = ctx.measureText(headerTitleClean).width + Math.max(0, headerTitleClean.length - 1) * 3.5;
    if (baseW > maxTitleW && baseW > 0) {
      titleSize = Math.max(18, titleSize * (maxTitleW / baseW));
    }
    drawTrackedLineCanvas(
      ctx,
      headerTitleClean,
      PESAMES_W_PX / 2,
      PESAMES_HEADER_TITLE_Y_PX,
      titleSize,
      Math.max(1.2, titleSize * 0.11)
    );
  }

  // Optional Recipient line ("À ..." / "AO ..." / free text)
  const recipientLine = formatPesamesRecipientLine(card.prefix, card.recipientName);
  if (recipientLine) {
    const fitted = fitPesamesRecipientText(recipientLine);
    ctx.fillStyle = '#FFFFFF';
    if (fitted.lines.length === 1) {
      drawTrackedLineCanvas(
        ctx,
        fitted.lines[0],
        PESAMES_W_PX / 2,
        PESAMES_RECIPIENT_Y_PX,
        fitted.fontSizePx,
        fitted.letterSpacingPx
      );
    } else {
      const startY =
        PESAMES_RECIPIENT_Y_PX - ((fitted.lines.length - 1) * fitted.lineHeightPx) / 2;
      fitted.lines.forEach((line, idx) => {
        drawTrackedLineCanvas(
          ctx,
          line,
          PESAMES_W_PX / 2,
          startY + idx * fitted.lineHeightPx,
          fitted.fontSizePx,
          fitted.letterSpacingPx
        );
      });
    }
  }

  // Crisp movable white vector cross (†)
  const crossCx = PESAMES_CROSS.cx + card.crossOffsetX;
  const crossCy = PESAMES_CROSS.cy + card.crossOffsetY;
  ctx.fillStyle = '#FFFFFF';
  // Vertical bar
  ctx.fillRect(
    crossCx - PESAMES_CROSS.thickness / 2,
    crossCy - PESAMES_CROSS.height / 2,
    PESAMES_CROSS.thickness,
    PESAMES_CROSS.height
  );
  // Horizontal bar
  ctx.fillRect(
    crossCx - PESAMES_CROSS.width / 2,
    crossCy + PESAMES_CROSS.barYOffset - PESAMES_CROSS.thickness / 2,
    PESAMES_CROSS.width,
    PESAMES_CROSS.thickness
  );

  const dateLine = (card.dateText ?? '').trim();
  const signerNameLine = (card.signerName ?? '').trim();
  const signerTitleLine = (card.signerTitle ?? '').trim();
  const hasFooterBlock = Boolean(
    card.includeSignature || dateLine || signerNameLine || signerTitleLine
  );

  // Editable condolence message body
  const fittedMessage = fitPesamesMessageText(card.messageText, hasFooterBlock);
  if (fittedMessage.lines.length > 0) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `400 ${fittedMessage.fontSizePx}px "Plus Jakarta Sans", "Manrope", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const line of fittedMessage.lines) {
      ctx.fillText(line.text, PESAMES_W_PX / 2, line.yPx);
    }
  }

  // Optional Date line
  if (dateLine) {
    let dateSize = 26;
    ctx.fillStyle = '#E5E7EB';
    ctx.font = `italic 400 ${dateSize}px "Plus Jakarta Sans", "Manrope", Arial, sans-serif`;
    const dw = ctx.measureText(dateLine).width;
    if (dw > 920 && dw > 0) {
      dateSize = Math.max(16, dateSize * (920 / dw));
      ctx.font = `italic 400 ${dateSize}px "Plus Jakarta Sans", "Manrope", Arial, sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dateLine, PESAMES_W_PX / 2, PESAMES_DATE_Y_PX);
  }

  // Optional white-tinted Commander Signature
  if (card.includeSignature && sigImg) {
    const sigBox = getPesamesSignatureBox(card.signatureScale);
    const offCanvas = document.createElement('canvas');
    offCanvas.width = Math.max(1, Math.ceil(sigBox.width));
    offCanvas.height = Math.max(1, Math.ceil(sigBox.height));
    const offCtx = offCanvas.getContext('2d');
    if (offCtx) {
      offCtx.drawImage(sigImg, 0, 0, offCanvas.width, offCanvas.height);
      offCtx.globalCompositeOperation = 'source-in';
      offCtx.fillStyle = '#FFFFFF';
      offCtx.fillRect(0, 0, offCanvas.width, offCanvas.height);
      ctx.drawImage(offCanvas, sigBox.x, sigBox.y, sigBox.width, sigBox.height);
    }
  }

  // Optional Signer Name & Title
  if (signerNameLine) {
    let nameSize = 28;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${nameSize}px "Times New Roman", Georgia, serif`;
    const nw = ctx.measureText(signerNameLine).width;
    if (nw > 920 && nw > 0) {
      nameSize = Math.max(17, nameSize * (920 / nw));
      ctx.font = `700 ${nameSize}px "Times New Roman", Georgia, serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(signerNameLine, PESAMES_W_PX / 2, PESAMES_SIGNER_NAME_Y_PX);
  }

  if (signerTitleLine) {
    let roleSize = 23;
    ctx.fillStyle = '#E5E7EB';
    ctx.font = `400 ${roleSize}px "Times New Roman", Georgia, serif`;
    const rw = ctx.measureText(signerTitleLine).width;
    if (rw > 920 && rw > 0) {
      roleSize = Math.max(15, roleSize * (920 / rw));
      ctx.font = `400 ${roleSize}px "Times New Roman", Georgia, serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(signerTitleLine, PESAMES_W_PX / 2, PESAMES_SIGNER_TITLE_Y_PX);
  }

  return canvas;
}

export async function generatePesamesPngBlob(card: PesamesCardData): Promise<Blob> {
  const canvas = await renderPesamesCardCanvas(card);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar PNG do cartão de pêsames.'));
    }, 'image/png');
  });
}
