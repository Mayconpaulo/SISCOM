import JSZip from 'jszip';
import { inferPortugueseRecipientPrefix } from '../../../shared/portugueseGender';
import {
  A4_H_MM,
  A4_W_MM,
  clampCardDimensions,
  computeCartaoLayout,
  getMaxCardsPerPage,
} from '../boasVindas/boasVindasPdf';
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
  const day = now.getDate();
  const dayStr = day === 1 ? '1º' : String(day);
  return `Quartel na Vila Militar, RJ, ${dayStr} de ${
    MONTHS_PT_CAPITALIZED[now.getMonth()]
  } de ${now.getFullYear()}`;
}

export type PromocaoPrefixMode = 'AUTO' | 'AO' | 'À' | 'NENHUM';

export interface PromocaoRecipientCard {
  id: string;
  prefix: PromocaoPrefixMode;
  postoGraduacao: string;
  armaQuadro: string;
  nomeCompleto: string;
  nomeGuerra: string;
  dateText: string;
}

export interface PromocaoBatchConfig {
  cardWidthMm: number;
  cardHeightMm: number;
  cardsPerPage: number;
  headerTitle: string;
  bodyText: string;
  includeSignature: boolean;
  signatureScale: number;
  commanderName: string;
  commanderTitle: string;
  cards: PromocaoRecipientCard[];
}

export interface RecipientTextSegment {
  text: string;
  bold: boolean;
}

export interface PromocaoRecipientRenderInfo {
  fullText: string;
  segments: RecipientTextSegment[];
  warNameMatched: boolean;
}

let cardIdCounter = 0;
export function createPromocaoCardId(): string {
  cardIdCounter += 1;
  return `promo_${Date.now().toString(36)}_${cardIdCounter.toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

export function createDefaultPromocaoCard(overrides?: Partial<PromocaoRecipientCard>): PromocaoRecipientCard {
  return {
    id: createPromocaoCardId(),
    prefix: 'AUTO',
    postoGraduacao: 'Cap',
    armaQuadro: 'Inf',
    nomeCompleto: 'Antônio Igor Ferreira da Silva',
    nomeGuerra: 'Igor',
    dateText: formatTodayPromocaoDate(),
    ...overrides,
  };
}

export const DEFAULT_PROMOCAO_BATCH_CONFIG: PromocaoBatchConfig = {
  cardWidthMm: 134,
  cardHeightMm: 95,
  cardsPerPage: 4,
  headerTitle: '',
  bodyText: DEFAULT_PROMOCAO_BODY,
  includeSignature: true,
  signatureScale: 1,
  commanderName: PROMOCAO_DEFAULT_COMMANDER_NAME,
  commanderTitle: PROMOCAO_DEFAULT_COMMANDER_TITLE,
  cards: [createDefaultPromocaoCard({ id: 'promo_initial_1' })],
};

/**
 * Strips Portuguese diacritics character-by-character so normalized string indices
 * always match the exact character positions of the original uppercase string.
 */
function stripAccents1to1(upperText: string): string {
  let out = '';
  for (let i = 0; i < upperText.length; i++) {
    const ch = upperText[i];
    const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    out += base.length > 0 ? base[0] : ch;
  }
  return out;
}

interface WordSpan {
  start: number;
  end: number;
  norm: string;
}

function getWordSpans(normText: string): WordSpan[] {
  const spans: WordSpan[] = [];
  const regex = /[A-Z0-9]+/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(normText)) !== null) {
    spans.push({ start: m.index, end: m.index + m[0].length, norm: m[0] });
  }
  return spans;
}

/**
 * Builds the recipient line split into normal & bold segments so the military person's
 * Nome de Guerra appears in bold inside their full name (e.g. "AO CB LUCAS **FERREIRA** DA SILVA"
 * or non-contiguous "**JOÃO** CARLOS **SILVA**" or substring "U**BIRA**TAN").
 */
export function buildPromocaoRecipientSegments(
  card: PromocaoRecipientCard
): PromocaoRecipientRenderInfo {
  const posto = card.postoGraduacao.replace(/\s+/g, ' ').trim().toUpperCase();
  const arma = card.armaQuadro.replace(/\s+/g, ' ').trim().toUpperCase();
  const nomeCompleto = card.nomeCompleto.replace(/\s+/g, ' ').trim().toUpperCase();
  const nomeGuerra = card.nomeGuerra.replace(/\s+/g, ' ').trim().toUpperCase();

  const resolvedPrefix =
    card.prefix === 'NENHUM'
      ? ''
      : card.prefix === 'AUTO'
        ? inferPortugueseRecipientPrefix(nomeCompleto || nomeGuerra) === 'A'
          ? 'À'
          : 'AO'
        : card.prefix;

  const headParts = [resolvedPrefix, posto, arma].filter(Boolean);
  const headStr = headParts.join(' ');

  if (!nomeCompleto && !nomeGuerra) {
    const fallback = headStr
      ? `${headStr} MILITAR`
      : card.prefix === 'NENHUM'
        ? 'MILITAR'
        : 'AO MILITAR';
    return {
      fullText: fallback,
      segments: [{ text: fallback, bold: false }],
      warNameMatched: false,
    };
  }

  // If only Nome de Guerra is filled (no full name yet), display it bold
  if (!nomeCompleto && nomeGuerra) {
    const segments: RecipientTextSegment[] = [];
    if (headStr) segments.push({ text: `${headStr} `, bold: false });
    segments.push({ text: nomeGuerra, bold: true });
    return {
      fullText: segments.map((s) => s.text).join(''),
      segments,
      warNameMatched: true,
    };
  }

  // Full name exists, no war name -> all regular weight
  if (!nomeGuerra) {
    const fullText = headStr ? `${headStr} ${nomeCompleto}` : nomeCompleto;
    return {
      fullText,
      segments: [{ text: fullText, bold: false }],
      warNameMatched: false,
    };
  }

  const normFull = stripAccents1to1(nomeCompleto);
  const normWar = stripAccents1to1(nomeGuerra);
  const boldMask = new Array<boolean>(nomeCompleto.length).fill(false);
  let matched = false;

  // 1) Try whole-word / exact phrase match first
  const escapedWar = normWar.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordBoundaryRegex = new RegExp(`(^|[^A-Z0-9])(${escapedWar})(?=$|[^A-Z0-9])`);
  const exactWordMatch = wordBoundaryRegex.exec(normFull);
  if (exactWordMatch) {
    const start = exactWordMatch.index + exactWordMatch[1].length;
    const end = start + exactWordMatch[2].length;
    for (let i = start; i < end; i++) boldMask[i] = true;
    matched = true;
  }

  // 2) Try matching individual tokens of multi-word Nome de Guerra (e.g. "JOÃO SILVA" or "F. SILVA")
  if (!matched) {
    const warTokens = normWar.split(/\s+/).filter(Boolean);
    const fullWords = getWordSpans(normFull);
    if (warTokens.length > 1 && fullWords.length > 0) {
      const matchedSpans: Array<[number, number]> = [];
      let searchFrom = 0;

      for (const rawTok of warTokens) {
        const cleanTok = rawTok.replace(/[^A-Z0-9]/g, '');
        if (!cleanTok) continue;
        const isInitial = rawTok.endsWith('.') && cleanTok.length === 1;

        let foundIdx = -1;
        // Exact word match first
        for (let wi = searchFrom; wi < fullWords.length; wi++) {
          if (isInitial ? fullWords[wi].norm.startsWith(cleanTok) : fullWords[wi].norm === cleanTok) {
            foundIdx = wi;
            break;
          }
        }
        // Fallback: search anywhere in words (in case order differs)
        if (foundIdx === -1) {
          for (let wi = 0; wi < fullWords.length; wi++) {
            if (isInitial ? fullWords[wi].norm.startsWith(cleanTok) : fullWords[wi].norm === cleanTok) {
              foundIdx = wi;
              break;
            }
          }
        }
        // Fallback: substring inside a word (e.g. "FER" in "FERREIRA")
        if (foundIdx !== -1) {
          const sp = fullWords[foundIdx];
          if (isInitial) {
            matchedSpans.push([sp.start, sp.start + 1]);
          } else {
            matchedSpans.push([sp.start, sp.end]);
          }
          searchFrom = Math.max(searchFrom, foundIdx + 1);
        } else if (cleanTok.length >= 2) {
          const subIdx = normFull.indexOf(cleanTok);
          if (subIdx >= 0) {
            matchedSpans.push([subIdx, subIdx + cleanTok.length]);
          }
        }
      }

      if (matchedSpans.length > 0) {
        for (const [s, e] of matchedSpans) {
          for (let i = s; i < e; i++) boldMask[i] = true;
        }
        matched = true;
      }
    }
  }

  // 3) Single-token substring match inside full name (e.g. "BIRA" inside "UBIRATAN", "NANDO" inside "FERNANDO")
  if (!matched) {
    const cleanSingle = normWar.replace(/[^A-Z0-9]/g, '');
    if (cleanSingle.length >= 2) {
      const subIdx = normFull.indexOf(cleanSingle);
      if (subIdx >= 0) {
        for (let i = subIdx; i < subIdx + cleanSingle.length; i++) boldMask[i] = true;
        matched = true;
      }
    }
  }

  const segments: RecipientTextSegment[] = [];
  if (headStr) {
    segments.push({ text: `${headStr} `, bold: false });
  }

  let runStart = 0;
  let runBold = boldMask[0] ?? false;
  for (let i = 1; i <= nomeCompleto.length; i++) {
    const nextBold = i < nomeCompleto.length ? boldMask[i] : !runBold;
    if (i === nomeCompleto.length || nextBold !== runBold) {
      const slice = nomeCompleto.slice(runStart, i);
      if (slice) {
        const prev = segments[segments.length - 1];
        if (prev && prev.bold === runBold) {
          prev.text += slice;
        } else {
          segments.push({ text: slice, bold: runBold });
        }
      }
      runStart = i;
      runBold = nextBold;
    }
  }

  return {
    fullText: segments.map((s) => s.text).join(''),
    segments,
    warNameMatched: matched,
  };
}

export function chunkPromocaoPages(
  cards: PromocaoRecipientCard[],
  cardsPerPage: number,
  cardWidthMm: number,
  cardHeightMm: number
): PromocaoRecipientCard[][] {
  const maxPerPage = getMaxCardsPerPage(cardWidthMm, cardHeightMm).maxPerPage;
  const effectivePerPage = Math.max(1, Math.min(maxPerPage, Math.floor(cardsPerPage) || 1));
  if (cards.length === 0) return [];
  const pages: PromocaoRecipientCard[][] = [];
  for (let i = 0; i < cards.length; i += effectivePerPage) {
    pages.push(cards.slice(i, i + effectivePerPage));
  }
  return pages;
}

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
  headerTitleY: number;
  headerTitleSize: number;
  headerTitleMaxW: number;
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

export function getPromocaoCardMetrics(
  cardW: number,
  cardH: number,
  signatureScale = 1
): PromocaoCardMetrics {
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

  const safeSigScale = Math.max(
    0.5,
    Math.min(2.0, Number.isFinite(signatureScale) ? signatureScale : 1)
  );
  const cmdNameY = 936 * sy;
  const sigH = 320 * unit * safeSigScale;
  const sigW = sigH * CARTAO_ASSET_RATIOS.assinaturaCmt;
  const sigBox = {
    x: cardW / 2 - sigW / 2,
    y: cmdNameY - sigH * 0.62,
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
    headerTitleY: 215 * sy,
    headerTitleSize: 38 * unit,
    headerTitleMaxW: cardW * 0.56,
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
    cmdNameY,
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

function drawTrackedCenteredSegments(
  ctx: CanvasRenderingContext2D,
  segments: RecipientTextSegment[],
  cx: number,
  y: number,
  maxW: number,
  fontStr: (size: number, bold: boolean) => string,
  baseSize: number,
  baseTracking: number
) {
  const flatChars: { ch: string; bold: boolean }[] = [];
  for (const seg of segments) {
    for (let i = 0; i < seg.text.length; i++) {
      flatChars.push({ ch: seg.text[i], bold: seg.bold });
    }
  }
  if (flatChars.length === 0) return;

  const measureTotal = (sz: number, tr: number): number => {
    let w = 0;
    let lastBold: boolean | null = null;
    for (let i = 0; i < flatChars.length; i++) {
      const item = flatChars[i];
      if (item.bold !== lastBold) {
        ctx.font = fontStr(sz, item.bold);
        lastBold = item.bold;
      }
      w += ctx.measureText(item.ch).width;
      if (i < flatChars.length - 1) w += tr;
    }
    return w;
  };

  let size = baseSize;
  let tracking = baseTracking;
  let totalW = measureTotal(size, tracking);

  if (totalW > maxW && totalW > 0) {
    const ratio = maxW / totalW;
    size = Math.max(baseSize * 0.46, baseSize * ratio);
    tracking = baseTracking * ratio;
    totalW = measureTotal(size, tracking);
  }

  let cursorX = cx - totalW / 2;
  ctx.textAlign = 'left';
  let lastBold: boolean | null = null;
  for (let i = 0; i < flatChars.length; i++) {
    const item = flatChars[i];
    if (item.bold !== lastBold) {
      ctx.font = fontStr(size, item.bold);
      lastBold = item.bold;
    }
    ctx.fillText(item.ch, cursorX, y);
    cursorX += ctx.measureText(item.ch).width + tracking;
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
  sharedConfig: Omit<PromocaoBatchConfig, 'cards'>,
  card: PromocaoRecipientCard,
  assets: PromocaoLoadedAssets
) {
  const wPx = cardW * pxPerMm;
  const hPx = cardH * pxPerMm;
  const m = getPromocaoCardMetrics(cardW, cardH, sharedConfig.signatureScale);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, wPx, hPx);
  ctx.clip();

  // White card base
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, wPx, hPx);

  // Outer blue border (#4A94FA) directly touching inner red border (#FC2902)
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

  // Optional Header Title between patches
  const headerTitleLine = (sharedConfig.headerTitle ?? '').trim();
  if (headerTitleLine) {
    ctx.fillStyle = '#0F172A';
    ctx.textBaseline = 'middle';
    drawFittedCenteredText(
      ctx,
      headerTitleLine,
      wPx / 2,
      m.headerTitleY * pxPerMm,
      m.headerTitleMaxW * pxPerMm,
      (sz) => `700 ${sz}px "Times New Roman", Georgia, serif`,
      m.headerTitleSize * pxPerMm
    );
  }

  // Recipient line with bold Nome de Guerra
  const { segments } = buildPromocaoRecipientSegments(card);
  ctx.fillStyle = '#111111';
  ctx.textBaseline = 'middle';
  drawTrackedCenteredSegments(
    ctx,
    segments,
    wPx / 2,
    m.recipientY * pxPerMm,
    m.recipientMaxW * pxPerMm,
    (sz, bold) => `${bold ? 700 : 400} ${sz}px "Times New Roman", Georgia, serif`,
    m.recipientSize * pxPerMm,
    m.recipientTracking * pxPerMm
  );

  // Justified italic Open Sans body paragraph
  const fitted = fitPromocaoBodyText(sharedConfig.bodyText, m.bodyMaxW, m.bodyMaxH, m.unit);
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

  // Per-card centered serif Date line
  const dateLine = card.dateText.trim();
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

  // Optional Commander digital signature
  if (sharedConfig.includeSignature) {
    ctx.drawImage(
      assets.assinaturaCmt,
      m.sigBox.x * pxPerMm,
      m.sigBox.y * pxPerMm,
      m.sigBox.w * pxPerMm,
      m.sigBox.h * pxPerMm
    );
  }

  // Commander Name & Title (blankable)
  const cmdName = sharedConfig.commanderName.trim();
  const cmdTitle = sharedConfig.commanderTitle.trim();
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'middle';
  if (cmdName) {
    drawFittedCenteredText(
      ctx,
      cmdName,
      wPx / 2,
      m.cmdNameY * pxPerMm,
      m.cmdMaxW * pxPerMm,
      (sz) => `700 ${sz}px "Times New Roman", Georgia, serif`,
      m.cmdNameSize * pxPerMm
    );
  }
  if (cmdTitle) {
    drawFittedCenteredText(
      ctx,
      cmdTitle,
      wPx / 2,
      m.cmdTitleY * pxPerMm,
      m.cmdMaxW * pxPerMm,
      (sz) => `400 ${sz}px "Times New Roman", Georgia, serif`,
      m.cmdTitleSize * pxPerMm
    );
  }

  ctx.restore();
}

export async function renderPromocaoA4PageCanvas(
  config: PromocaoBatchConfig,
  pageCards: PromocaoRecipientCard[],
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

  const safeCards = pageCards.length > 0 ? pageCards : [createDefaultPromocaoCard()];
  const layout = computeCartaoLayout(config.cardWidthMm, config.cardHeightMm, safeCards.length);
  const assets = await loadPromocaoAssets();

  for (const unit of layout.placedCards) {
    const card = safeCards[unit.index] || safeCards[0];
    ctx.save();
    const xPx = unit.xMm * pxPerMm;
    const yPx = unit.yMm * pxPerMm;
    if (unit.rotated90) {
      ctx.translate(xPx + unit.slotW * pxPerMm, yPx);
      ctx.rotate(Math.PI / 2);
      drawSinglePromocaoCardOnCanvas(ctx, unit.cardW, unit.cardH, pxPerMm, config, card, assets);
    } else {
      ctx.translate(xPx, yPx);
      drawSinglePromocaoCardOnCanvas(ctx, unit.cardW, unit.cardH, pxPerMm, config, card, assets);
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

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generates a true multi-page A4 300 DPI PDF packing every unique promotion card
 * cleanly across as many A4 pages as needed.
 */
export async function generatePromocaoMultiPagePdfBlob(
  config: PromocaoBatchConfig,
  onProgress?: (current: number, total: number) => void
): Promise<Blob> {
  const pages = chunkPromocaoPages(
    config.cards.length > 0 ? config.cards : [createDefaultPromocaoCard()],
    config.cardsPerPage,
    config.cardWidthMm,
    config.cardHeightMm
  );

  const pageImages: { width: number; height: number; jpegBytes: Uint8Array }[] = [];
  for (let i = 0; i < pages.length; i++) {
    onProgress?.(i + 1, pages.length);
    const canvas = await renderPromocaoA4PageCanvas(config, pages[i], 300);
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.96);
    const jpegBytes = base64ToBytes(jpegDataUrl.split(',')[1]);
    pageImages.push({ width: canvas.width, height: canvas.height, jpegBytes });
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

  // Object 1: Catalog
  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // Object 2: Pages tree (each page uses 3 objects: Page, Image XObject, Content stream)
  const pageObjIds: number[] = [];
  for (let i = 0; i < pageImages.length; i++) {
    pageObjIds.push(3 + i * 3);
  }
  offsets.push(bytePos);
  pushStr(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageImages.length} >>\nendobj\n`
  );

  const contentStream = 'q\n595.2756 0 0 841.8898 0 0 cm\n/Im0 Do\nQ\n';

  for (let i = 0; i < pageImages.length; i++) {
    const img = pageImages[i];
    const pageObjId = 3 + i * 3;
    const imgObjId = pageObjId + 1;
    const contentObjId = pageObjId + 2;

    // Page object
    offsets.push(bytePos);
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    // Image XObject
    offsets.push(bytePos);
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${img.width} /Height ${img.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(img.jpegBytes);
    pushStr('\nendstream\nendobj\n');

    // Content stream
    offsets.push(bytePos);
    pushStr(
      `${contentObjId} 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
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

export async function generatePromocaoA4PngBlob(
  config: PromocaoBatchConfig,
  pageCards: PromocaoRecipientCard[]
): Promise<Blob> {
  const canvas = await renderPromocaoA4PageCanvas(config, pageCards, 300);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar PNG da folha A4.'));
    }, 'image/png');
  });
}

export async function generatePromocaoSinglePngBlob(
  config: PromocaoBatchConfig,
  card: PromocaoRecipientCard
): Promise<Blob> {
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

  drawSinglePromocaoCardOnCanvas(ctx, cardW, cardH, pxPerMm, config, card, assets);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Falha ao gerar PNG individual do cartão de promoção.'));
    }, 'image/png');
  });
}

function sanitizeFilenamePart(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export async function generatePromocaoIndividualZipBlob(
  config: PromocaoBatchConfig,
  onProgress?: (current: number, total: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const cards = config.cards;
  const usedNames = new Set<string>();

  for (let i = 0; i < cards.length; i++) {
    onProgress?.(i + 1, cards.length);
    const card = cards[i];
    const blob = await generatePromocaoSinglePngBlob(config, card);
    const { fullText } = buildPromocaoRecipientSegments(card);
    const base = sanitizeFilenamePart(fullText) || `promocao-${i + 1}`;
    let fileName = `${String(i + 1).padStart(2, '0')}-${base}.png`;
    let suffix = 2;
    while (usedNames.has(fileName)) {
      fileName = `${String(i + 1).padStart(2, '0')}-${base}-${suffix}.png`;
      suffix += 1;
    }
    usedNames.add(fileName);
    zip.file(fileName, blob);
  }

  return zip.generateAsync({ type: 'blob' });
}
