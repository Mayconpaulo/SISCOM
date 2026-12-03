import type { Timestamp } from 'firebase/firestore';

export type CartaoLivreBorderStyle = 'oficial' | 'luto' | 'sem_borda';
export type CartaoLivreTitleFont = 'serif' | 'sans' | 'cursive';
export type CartaoLivreBodyFont = 'serif' | 'sans';
export type CartaoLivreTitleAlign = 'left' | 'center' | 'right';
export type CartaoLivreBodyAlign = 'justify' | 'center' | 'left' | 'right';

export interface CartaoLivreConfig {
  cardWidthMm: number;
  cardHeightMm: number;
  countPerPage: number;
  showWatermark: boolean;
  showPatches: boolean;
  borderStyle: CartaoLivreBorderStyle;

  showTitle: boolean;
  titleText: string;
  titleFontFamily: CartaoLivreTitleFont;
  titleSizeScale: number;
  titleBold: boolean;
  titleItalic: boolean;
  titleAlign: CartaoLivreTitleAlign;
  titleColor: string;
  titleOffsetX: number;
  titleOffsetY: number;

  bodyText: string;
  bodyFontFamily: CartaoLivreBodyFont;
  bodySizeScale: number;
  bodyBold: boolean;
  bodyItalic: boolean;
  bodyAlign: CartaoLivreBodyAlign;
  bodyColor: string;
  bodyOffsetX: number;
  bodyOffsetY: number;

  showDate: boolean;
  dateText: string;
  dateSizeScale: number;
  dateOffsetX: number;
  dateOffsetY: number;

  showSignatureBlock: boolean;
  includeCommanderSignature: boolean;
  signatureScale: number;
  signatureOffsetX: number;
  signatureOffsetY: number;
  signerName: string;
  signerTitle: string;
  signerSizeScale: number;
}

export interface CustomCardTemplate {
  id: string;
  name: string;
  config: CartaoLivreConfig;
  sectionScope: 'comsoc';
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const DEFAULT_LIVRE_SIGNER_NAME = 'ALEX FERREIRA GOMES JÚNIOR - TC';
export const DEFAULT_LIVRE_SIGNER_TITLE =
  'Comandante do 1º Batalhão de Infantaria Mecanizado (Escola)';

const MONTHS_PT_LOWER = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function formatTodayLivreDate(): string {
  const now = new Date();
  return `Quartel na Vila Militar, RJ, ${now.getDate()} de ${MONTHS_PT_LOWER[now.getMonth()]} de ${now.getFullYear()}.`;
}

export const DEFAULT_CARTAO_LIVRE_CONFIG: CartaoLivreConfig = {
  cardWidthMm: 134,
  cardHeightMm: 95,
  countPerPage: 4,
  showWatermark: true,
  showPatches: true,
  borderStyle: 'oficial',

  showTitle: true,
  titleText: 'CARTÃO INSTITUCIONAL',
  titleFontFamily: 'serif',
  titleSizeScale: 1,
  titleBold: true,
  titleItalic: false,
  titleAlign: 'center',
  titleColor: '#0F172A',
  titleOffsetX: 0,
  titleOffsetY: 0,

  bodyText:
    'O Comandante e os integrantes do 1º Batalhão de Infantaria Mecanizado (Escola) — Regimento Sampaio — apresentam a presente mensagem com votos de estima e consideração.',
  bodyFontFamily: 'sans',
  bodySizeScale: 1,
  bodyBold: false,
  bodyItalic: false,
  bodyAlign: 'justify',
  bodyColor: '#111111',
  bodyOffsetX: 0,
  bodyOffsetY: 0,

  showDate: true,
  dateText: formatTodayLivreDate(),
  dateSizeScale: 1,
  dateOffsetX: 0,
  dateOffsetY: 0,

  showSignatureBlock: true,
  includeCommanderSignature: true,
  signatureScale: 1,
  signatureOffsetX: 0,
  signatureOffsetY: 0,
  signerName: DEFAULT_LIVRE_SIGNER_NAME,
  signerTitle: DEFAULT_LIVRE_SIGNER_TITLE,
  signerSizeScale: 1,
};

function clampNum(value: unknown, min: number, max: number, fallback: number, decimals = 2): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.min(max, Math.max(min, n));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function clampStr(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback.slice(0, maxLen);
  return value.slice(0, maxLen);
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed) && trimmed.length >= 4 && trimmed.length <= 16) {
      return trimmed;
    }
  }
  return fallback;
}

/**
 * Produces an exact 38-key CartaoLivreConfig strictly conforming to firestore.rules
 * `isValidCustomCardConfigMap`.
 */
export function sanitizeCartaoLivreConfig(
  raw: Partial<CartaoLivreConfig> | null | undefined
): CartaoLivreConfig {
  const d = DEFAULT_CARTAO_LIVRE_CONFIG;
  const src = raw ?? {};

  const borderStyle: CartaoLivreBorderStyle =
    src.borderStyle === 'luto' || src.borderStyle === 'sem_borda' ? src.borderStyle : 'oficial';
  const titleFontFamily: CartaoLivreTitleFont =
    src.titleFontFamily === 'sans' || src.titleFontFamily === 'cursive'
      ? src.titleFontFamily
      : 'serif';
  const titleAlign: CartaoLivreTitleAlign =
    src.titleAlign === 'left' || src.titleAlign === 'right' ? src.titleAlign : 'center';
  const bodyFontFamily: CartaoLivreBodyFont = src.bodyFontFamily === 'serif' ? 'serif' : 'sans';
  const bodyAlign: CartaoLivreBodyAlign =
    src.bodyAlign === 'center' || src.bodyAlign === 'left' || src.bodyAlign === 'right'
      ? src.bodyAlign
      : 'justify';

  return {
    cardWidthMm: clampNum(src.cardWidthMm, 45, 290, d.cardWidthMm, 1),
    cardHeightMm: clampNum(src.cardHeightMm, 35, 290, d.cardHeightMm, 1),
    countPerPage: clampInt(src.countPerPage, 1, 24, d.countPerPage),
    showWatermark: typeof src.showWatermark === 'boolean' ? src.showWatermark : d.showWatermark,
    showPatches: typeof src.showPatches === 'boolean' ? src.showPatches : d.showPatches,
    borderStyle,

    showTitle: typeof src.showTitle === 'boolean' ? src.showTitle : d.showTitle,
    titleText: clampStr(src.titleText, 220, d.titleText),
    titleFontFamily,
    titleSizeScale: clampNum(src.titleSizeScale, 0.4, 2.4, d.titleSizeScale, 2),
    titleBold: typeof src.titleBold === 'boolean' ? src.titleBold : d.titleBold,
    titleItalic: typeof src.titleItalic === 'boolean' ? src.titleItalic : d.titleItalic,
    titleAlign,
    titleColor: sanitizeHexColor(src.titleColor, d.titleColor),
    titleOffsetX: clampNum(src.titleOffsetX, -60, 60, d.titleOffsetX, 1),
    titleOffsetY: clampNum(src.titleOffsetY, -45, 60, d.titleOffsetY, 1),

    bodyText: clampStr(src.bodyText, 3000, d.bodyText),
    bodyFontFamily,
    bodySizeScale: clampNum(src.bodySizeScale, 0.4, 2.0, d.bodySizeScale, 2),
    bodyBold: typeof src.bodyBold === 'boolean' ? src.bodyBold : d.bodyBold,
    bodyItalic: typeof src.bodyItalic === 'boolean' ? src.bodyItalic : d.bodyItalic,
    bodyAlign,
    bodyColor: sanitizeHexColor(src.bodyColor, d.bodyColor),
    bodyOffsetX: clampNum(src.bodyOffsetX, -50, 50, d.bodyOffsetX, 1),
    bodyOffsetY: clampNum(src.bodyOffsetY, -40, 50, d.bodyOffsetY, 1),

    showDate: typeof src.showDate === 'boolean' ? src.showDate : d.showDate,
    dateText: clampStr(src.dateText, 220, d.dateText),
    dateSizeScale: clampNum(src.dateSizeScale, 0.5, 1.8, d.dateSizeScale, 2),
    dateOffsetX: clampNum(src.dateOffsetX, -50, 50, d.dateOffsetX, 1),
    dateOffsetY: clampNum(src.dateOffsetY, -45, 45, d.dateOffsetY, 1),

    showSignatureBlock:
      typeof src.showSignatureBlock === 'boolean' ? src.showSignatureBlock : d.showSignatureBlock,
    includeCommanderSignature:
      typeof src.includeCommanderSignature === 'boolean'
        ? src.includeCommanderSignature
        : d.includeCommanderSignature,
    signatureScale: clampNum(src.signatureScale, 0.5, 2.0, d.signatureScale, 2),
    signatureOffsetX: clampNum(src.signatureOffsetX, -50, 50, d.signatureOffsetX, 1),
    signatureOffsetY: clampNum(src.signatureOffsetY, -45, 45, d.signatureOffsetY, 1),
    signerName: clampStr(src.signerName, 180, d.signerName),
    signerTitle: clampStr(src.signerTitle, 220, d.signerTitle),
    signerSizeScale: clampNum(src.signerSizeScale, 0.5, 1.8, d.signerSizeScale, 2),
  };
}

export function areCartaoLivreConfigsEqual(a: CartaoLivreConfig, b: CartaoLivreConfig): boolean {
  const keys = Object.keys(DEFAULT_CARTAO_LIVRE_CONFIG) as (keyof CartaoLivreConfig)[];
  for (const k of keys) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

export function sanitizeLivreFilename(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}
