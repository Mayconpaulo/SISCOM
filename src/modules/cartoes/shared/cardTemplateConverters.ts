import {
  type CartaoLivreConfig,
  DEFAULT_LIVRE_SIGNER_NAME,
  DEFAULT_LIVRE_SIGNER_TITLE,
  sanitizeCartaoLivreConfig,
} from '../livre/cartaoLivreTypes';

export interface BoasVindasTemplateSource {
  cardWidthMm: number;
  cardHeightMm: number;
  countPerPage: number;
  titleText: string;
  bodyText: string;
  dateText: string;
  includeSignature: boolean;
  signatureScale: number;
  commanderName: string;
  commanderTitle: string;
}

export function boasVindasToLivreConfig(src: BoasVindasTemplateSource): CartaoLivreConfig {
  const titleText = src.titleText.trim();
  const dateText = src.dateText.trim();
  const signerName = src.commanderName.trim();
  const signerTitle = src.commanderTitle.trim();
  const hasSigBlock = src.includeSignature || Boolean(signerName) || Boolean(signerTitle);

  return sanitizeCartaoLivreConfig({
    cardWidthMm: src.cardWidthMm,
    cardHeightMm: src.cardHeightMm,
    countPerPage: src.countPerPage,
    showWatermark: true,
    showPatches: true,
    borderStyle: 'oficial',

    showTitle: Boolean(titleText),
    titleText: titleText || 'BOAS VINDAS',
    titleFontFamily: 'serif',
    titleSizeScale: 1.05,
    titleBold: true,
    titleItalic: false,
    titleAlign: 'center',
    titleColor: '#000000',
    titleOffsetX: 0,
    titleOffsetY: 0,

    bodyText: src.bodyText,
    bodyFontFamily: 'sans',
    bodySizeScale: 1,
    bodyBold: false,
    bodyItalic: true,
    bodyAlign: 'justify',
    bodyColor: '#111111',
    bodyOffsetX: 0,
    bodyOffsetY: 0,

    showDate: Boolean(dateText),
    dateText,
    dateSizeScale: 1,
    dateOffsetX: 0,
    dateOffsetY: 0,

    showSignatureBlock: hasSigBlock,
    includeCommanderSignature: src.includeSignature,
    signatureScale: src.signatureScale,
    signatureOffsetX: 0,
    signatureOffsetY: 0,
    signerName: signerName || DEFAULT_LIVRE_SIGNER_NAME,
    signerTitle: signerTitle || DEFAULT_LIVRE_SIGNER_TITLE,
    signerSizeScale: 1,
  });
}

export interface AniversarioTemplateSource {
  headerTitle?: string;
  recipientLine: string;
  messageBody: string;
  closingText: string;
  dateLine: string;
  includeSignature: boolean;
  signatureScale: number;
  commanderName: string;
  commanderTitle: string;
}

export function aniversarioToLivreConfig(src: AniversarioTemplateSource): CartaoLivreConfig {
  const headerTitle = (src.headerTitle ?? '').trim();
  const recipient = src.recipientLine.trim();
  const closing = src.closingText.trim();
  const bodyParts = [
    headerTitle && recipient ? recipient : '',
    src.messageBody.trim(),
    closing,
  ].filter(Boolean);
  const titleText = headerTitle || recipient || 'FELIZ ANIVERSÁRIO';
  const signerName = src.commanderName.trim();
  const signerTitle = src.commanderTitle.trim();
  const hasSigBlock = src.includeSignature || Boolean(signerName) || Boolean(signerTitle);

  return sanitizeCartaoLivreConfig({
    cardWidthMm: 134,
    cardHeightMm: 95,
    countPerPage: 4,
    showWatermark: true,
    showPatches: true,
    borderStyle: 'oficial',

    showTitle: true,
    titleText,
    titleFontFamily: 'serif',
    titleSizeScale: 0.95,
    titleBold: true,
    titleItalic: false,
    titleAlign: 'center',
    titleColor: '#0F172A',
    titleOffsetX: 0,
    titleOffsetY: 0,

    bodyText: bodyParts.join('\n\n'),
    bodyFontFamily: 'serif',
    bodySizeScale: 1,
    bodyBold: false,
    bodyItalic: false,
    bodyAlign: 'justify',
    bodyColor: '#111111',
    bodyOffsetX: 0,
    bodyOffsetY: 0,

    showDate: Boolean(src.dateLine.trim()),
    dateText: src.dateLine.trim(),
    dateSizeScale: 1,
    dateOffsetX: 0,
    dateOffsetY: 0,

    showSignatureBlock: hasSigBlock,
    includeCommanderSignature: src.includeSignature,
    signatureScale: src.signatureScale,
    signatureOffsetX: 0,
    signatureOffsetY: 0,
    signerName: signerName || DEFAULT_LIVRE_SIGNER_NAME,
    signerTitle: signerTitle || DEFAULT_LIVRE_SIGNER_TITLE,
    signerSizeScale: 1,
  });
}

export interface CommanderTemplateSource {
  recipientLine: string;
  titleLine: string;
  bodyText: string;
  mottoLine: string;
  closingLine: string;
  dateLine: string;
  showSignatureImage: boolean;
  signatureScale: number;
  signerName: string;
  signerTitle: string;
}

export function commanderToLivreConfig(src: CommanderTemplateSource): CartaoLivreConfig {
  const titleText = src.titleLine.trim() || src.recipientLine.trim() || 'FELIZ ANIVERSÁRIO';
  const bodyParts = [
    src.titleLine.trim() ? src.recipientLine.trim() : '',
    src.bodyText.trim(),
    src.mottoLine.trim(),
    src.closingLine.trim(),
  ].filter(Boolean);
  const signerName = src.signerName.trim();
  const signerTitle = src.signerTitle.trim();
  const hasSigBlock = src.showSignatureImage || Boolean(signerName) || Boolean(signerTitle);

  return sanitizeCartaoLivreConfig({
    cardWidthMm: 134,
    cardHeightMm: 95,
    countPerPage: 4,
    showWatermark: true,
    showPatches: true,
    borderStyle: 'oficial',

    showTitle: true,
    titleText,
    titleFontFamily: 'serif',
    titleSizeScale: 0.95,
    titleBold: true,
    titleItalic: false,
    titleAlign: 'center',
    titleColor: '#0F172A',
    titleOffsetX: 0,
    titleOffsetY: 0,

    bodyText: bodyParts.join('\n\n'),
    bodyFontFamily: 'serif',
    bodySizeScale: 1,
    bodyBold: false,
    bodyItalic: false,
    bodyAlign: 'justify',
    bodyColor: '#111111',
    bodyOffsetX: 0,
    bodyOffsetY: 0,

    showDate: Boolean(src.dateLine.trim()),
    dateText: src.dateLine.trim(),
    dateSizeScale: 1,
    dateOffsetX: 0,
    dateOffsetY: 0,

    showSignatureBlock: hasSigBlock,
    includeCommanderSignature: src.showSignatureImage,
    signatureScale: src.signatureScale,
    signatureOffsetX: 0,
    signatureOffsetY: 0,
    signerName: signerName || DEFAULT_LIVRE_SIGNER_NAME,
    signerTitle: signerTitle || DEFAULT_LIVRE_SIGNER_TITLE,
    signerSizeScale: 1,
  });
}

export interface PromocaoTemplateSource {
  cardWidthMm: number;
  cardHeightMm: number;
  countPerPage: number;
  headerTitle: string;
  recipientLine: string;
  bodyText: string;
  dateText: string;
  includeSignature: boolean;
  signatureScale: number;
  commanderName: string;
  commanderTitle: string;
}

export function promocaoToLivreConfig(src: PromocaoTemplateSource): CartaoLivreConfig {
  const headerTitle = src.headerTitle.trim();
  const recipient = src.recipientLine.trim();
  const titleText = headerTitle || recipient || 'CUMPRIMENTOS PELA PROMOÇÃO';
  const bodyParts = [headerTitle && recipient ? recipient : '', src.bodyText.trim()].filter(Boolean);
  const signerName = src.commanderName.trim();
  const signerTitle = src.commanderTitle.trim();
  const hasSigBlock = src.includeSignature || Boolean(signerName) || Boolean(signerTitle);

  return sanitizeCartaoLivreConfig({
    cardWidthMm: src.cardWidthMm,
    cardHeightMm: src.cardHeightMm,
    countPerPage: src.countPerPage,
    showWatermark: true,
    showPatches: true,
    borderStyle: 'oficial',

    showTitle: true,
    titleText,
    titleFontFamily: 'serif',
    titleSizeScale: 0.95,
    titleBold: true,
    titleItalic: false,
    titleAlign: 'center',
    titleColor: '#0F172A',
    titleOffsetX: 0,
    titleOffsetY: 0,

    bodyText: bodyParts.join('\n\n'),
    bodyFontFamily: 'serif',
    bodySizeScale: 1,
    bodyBold: false,
    bodyItalic: false,
    bodyAlign: 'justify',
    bodyColor: '#111111',
    bodyOffsetX: 0,
    bodyOffsetY: 0,

    showDate: Boolean(src.dateText.trim()),
    dateText: src.dateText.trim(),
    dateSizeScale: 1,
    dateOffsetX: 0,
    dateOffsetY: 0,

    showSignatureBlock: hasSigBlock,
    includeCommanderSignature: src.includeSignature,
    signatureScale: src.signatureScale,
    signatureOffsetX: 0,
    signatureOffsetY: 0,
    signerName: signerName || DEFAULT_LIVRE_SIGNER_NAME,
    signerTitle: signerTitle || DEFAULT_LIVRE_SIGNER_TITLE,
    signerSizeScale: 1,
  });
}

export interface PesamesTemplateSource {
  headerTitle: string;
  recipientLine: string;
  messageBody: string;
  dateText: string;
  includeSignature: boolean;
  signatureScale: number;
  signerName: string;
  signerTitle: string;
}

export function pesamesToLivreConfig(src: PesamesTemplateSource): CartaoLivreConfig {
  const headerTitle = src.headerTitle.trim();
  const recipient = src.recipientLine.trim();
  const titleText = headerTitle || recipient || 'NOTA DE PESAR';
  const bodyParts = [headerTitle && recipient ? recipient : '', src.messageBody.trim()].filter(
    Boolean
  );
  const signerName = src.signerName.trim();
  const signerTitle = src.signerTitle.trim();
  const hasSigBlock = src.includeSignature || Boolean(signerName) || Boolean(signerTitle);

  return sanitizeCartaoLivreConfig({
    cardWidthMm: 95,
    cardHeightMm: 134,
    countPerPage: 2,
    showWatermark: false,
    showPatches: true,
    borderStyle: 'luto',

    showTitle: true,
    titleText,
    titleFontFamily: 'serif',
    titleSizeScale: 1,
    titleBold: true,
    titleItalic: false,
    titleAlign: 'center',
    titleColor: '#0F172A',
    titleOffsetX: 0,
    titleOffsetY: 0,

    bodyText: bodyParts.join('\n\n'),
    bodyFontFamily: 'serif',
    bodySizeScale: 1,
    bodyBold: false,
    bodyItalic: false,
    bodyAlign: 'center',
    bodyColor: '#111111',
    bodyOffsetX: 0,
    bodyOffsetY: 0,

    showDate: Boolean(src.dateText.trim()),
    dateText: src.dateText.trim(),
    dateSizeScale: 1,
    dateOffsetX: 0,
    dateOffsetY: 0,

    showSignatureBlock: hasSigBlock,
    includeCommanderSignature: src.includeSignature,
    signatureScale: src.signatureScale,
    signatureOffsetX: 0,
    signatureOffsetY: 0,
    signerName: signerName || DEFAULT_LIVRE_SIGNER_NAME,
    signerTitle: signerTitle || DEFAULT_LIVRE_SIGNER_TITLE,
    signerSizeScale: 1,
  });
}
