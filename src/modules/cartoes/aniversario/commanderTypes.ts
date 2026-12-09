import type { Timestamp } from 'firebase/firestore';
import {
  MONTHS_PT,
  formatBirthdayCardDate,
  inferPortugueseRecipientPrefix,
  monthNumberToName,
} from './aniversariantesParser';

export interface OmCommander {
  id: string;
  fullName: string;
  rank: string;
  branch: string;
  birthDay: number;
  birthMonth: number;
  birthYear: number; // 0 when unknown
  omName: string;
  customCardConfigJson: string;
  agendaEventId: string;
  agendaCardAttachmentId: string;
  sectionScope: 'comsoc';
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  // Procedência da informação (preenchida pela API de Comandantes / conector).
  source?: string;
  sourceUrl?: string;
  confidence?: 'alta' | 'media' | 'baixa';
  verifiedAt?: Timestamp;
  updatedVia?: string;
}

export interface OmCommanderInput {
  fullName: string;
  rank: string;
  branch: string;
  birthDay: number;
  birthMonth: number;
  birthYear: number;
  omName: string;
}

export type CommanderCardBlockKey =
  | 'headerTitle'
  | 'recipientLine'
  | 'omSubtitle'
  | 'greetingLine'
  | 'bodyText'
  | 'dateLine'
  | 'signerName'
  | 'signerTitle';

export type CommanderFontFamily =
  | 'Times New Roman'
  | 'Georgia'
  | 'Open Sans'
  | 'Plus Jakarta Sans'
  | 'Arial'
  | 'Courier New';

export type CommanderTextAlign = 'left' | 'center' | 'right' | 'justify';

export interface CommanderTextBlockStyle {
  fontFamily: CommanderFontFamily;
  fontSize: number;
  color: string;
  bold: boolean;
  italic: boolean;
  align: CommanderTextAlign;
  offsetX: number;
  offsetY: number;
  letterSpacing: number;
}

export interface CommanderCardConfig {
  headerTitle: string;
  recipientLine: string;
  omSubtitle: string;
  greetingLine: string;
  bodyText: string;
  dateLine: string;
  signerName: string;
  signerTitle: string;
  showSignatureImage: boolean;
  signatureScale: number;
  styles: Record<CommanderCardBlockKey, CommanderTextBlockStyle>;
}

/**
 * Partial override persisted per commander.
 * Only customized fields and block styles are saved so individual edits never
 * alter the default template for other commanders, and unmodified auto-filled
 * fields stay in sync if the commander record is updated.
 */
export interface CommanderCardCustomization {
  version: 1;
  headerTitle?: string;
  recipientLine?: string;
  omSubtitle?: string;
  greetingLine?: string;
  bodyText?: string;
  dateLine?: string;
  signerName?: string;
  signerTitle?: string;
  showSignatureImage?: boolean;
  signatureScale?: number;
  styles?: Partial<Record<CommanderCardBlockKey, Partial<CommanderTextBlockStyle>>>;
}

export interface ExtractedCommanderCandidate {
  fullName: string;
  rank: string;
  branch: string;
  birthDay: number;
  birthMonth: number;
  birthYear: number;
  birthDateRaw: string;
  omName: string;
  doubtfulFields: string[];
  notes: string;
}

export type DuplicateResolutionAction = 'update' | 'skip' | 'create_new';

export interface CommanderImportDraftRow {
  rowId: string;
  selected: boolean;
  fullName: string;
  rank: string;
  branch: string;
  birthDay: string;
  birthMonth: string;
  birthYear: string;
  birthDateRaw: string;
  omName: string;
  doubtfulFields: string[];
  notes: string;
  duplicateMatchId: string | null;
  duplicateReason: string | null;
  duplicateAction: DuplicateResolutionAction;
}

export const COMMANDER_CARD_BLOCK_LABELS: Record<CommanderCardBlockKey, string> = {
  headerTitle: 'Título superior',
  recipientLine: 'Destinatário (Posto / Nome)',
  omSubtitle: 'Subtítulo da OM',
  greetingLine: 'Saudação',
  bodyText: 'Corpo da mensagem',
  dateLine: 'Local e data',
  signerName: 'Nome do signatário',
  signerTitle: 'Cargo / Função da assinatura',
};

export const COMMANDER_CARD_BLOCK_ORDER: CommanderCardBlockKey[] = [
  'headerTitle',
  'recipientLine',
  'omSubtitle',
  'greetingLine',
  'bodyText',
  'dateLine',
  'signerName',
  'signerTitle',
];

export const COMMANDER_FONT_OPTIONS: { value: CommanderFontFamily; label: string }[] = [
  { value: 'Times New Roman', label: 'Times New Roman (Clássica)' },
  { value: 'Georgia', label: 'Georgia (Editorial)' },
  { value: 'Open Sans', label: 'Open Sans (Padrão Corpo)' },
  { value: 'Plus Jakarta Sans', label: 'Plus Jakarta Sans (Moderna)' },
  { value: 'Arial', label: 'Arial (Clean)' },
  { value: 'Courier New', label: 'Courier New (Oficial Mono)' },
];

export const EB_RANK_SUGGESTIONS = [
  'Gen Ex',
  'Gen Div',
  'Gen Bda',
  'Cel',
  'TC',
  'Maj',
  'Cap',
  '1º Ten',
  '2º Ten',
  'ST',
  '1º Sgt',
] as const;

export const EB_BRANCH_SUGGESTIONS = [
  'Inf',
  'Cav',
  'Art',
  'Eng',
  'Com',
  'Int',
  'QMB',
  'Sau',
  'Med',
  'Dent',
  'Farm',
  'QEM',
  'QCO',
  'QAO',
  'Av',
] as const;

export const DEFAULT_COMMANDER_SIGNER_NAME = 'ALEX FERREIRA GOMES JÚNIOR - TC';
export const DEFAULT_COMMANDER_SIGNER_TITLE =
  'Comandante do 1º Batalhão de Infantaria Mecanizado (Escola)';

export const DEFAULT_COMMANDER_CARD_STYLES: Record<
  CommanderCardBlockKey,
  CommanderTextBlockStyle
> = {
  headerTitle: {
    fontFamily: 'Times New Roman',
    fontSize: 30,
    color: '#1C3E6E',
    bold: true,
    italic: false,
    align: 'center',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 3.5,
  },
  recipientLine: {
    fontFamily: 'Times New Roman',
    fontSize: 35,
    color: '#111111',
    bold: true,
    italic: false,
    align: 'center',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 2.6,
  },
  omSubtitle: {
    fontFamily: 'Times New Roman',
    fontSize: 27,
    color: '#2B2B2B',
    bold: false,
    italic: true,
    align: 'center',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 0.8,
  },
  greetingLine: {
    fontFamily: 'Open Sans',
    fontSize: 30,
    color: '#111111',
    bold: false,
    italic: true,
    align: 'left',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 0,
  },
  bodyText: {
    fontFamily: 'Open Sans',
    fontSize: 34,
    color: '#111111',
    bold: false,
    italic: true,
    align: 'justify',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 0,
  },
  dateLine: {
    fontFamily: 'Times New Roman',
    fontSize: 33,
    color: '#111111',
    bold: false,
    italic: false,
    align: 'center',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 0,
  },
  signerName: {
    fontFamily: 'Times New Roman',
    fontSize: 35,
    color: '#000000',
    bold: true,
    italic: false,
    align: 'center',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 0,
  },
  signerTitle: {
    fontFamily: 'Times New Roman',
    fontSize: 30,
    color: '#000000',
    bold: false,
    italic: false,
    align: 'center',
    offsetX: 0,
    offsetY: 0,
    letterSpacing: 0,
  },
};

export function inferOmArticle(omName: string): 'do' | 'da' {
  const clean = omName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (!clean) return 'do';

  // Common feminine EB Military Organization prefixes & abbreviations
  const femininePatterns = [
    /^\d+[ªa]\s*(bda|de|rm|cia|bia|ba|csm|dl|df|dc|d\s*gp)/i,
    /^(bda|brigada|cia|companhia|bia|bateria|divisao|regiao|escola|academia|diretoria|policlinica|base|estacao|comissao|guarnicao|inspetoria|secretaria|chefia|subchefia|auditoria|procuradoria|secao)\b/i,
    /^(aman|esao|eceme|espcex|essa|esslog|esie|esefex|esfc|escom|escomex|esimex|ime|dgp|dec|decex|dct|dmat|dsm|dsau|d\s*abast|om\b|c\s*cia|cia\s*c)/i,
  ];

  if (femininePatterns.some((rx) => rx.test(clean))) {
    return 'da';
  }
  return 'do';
}

export function formatCommanderTitleShort(
  commander: Pick<OmCommanderInput, 'rank' | 'branch' | 'fullName'>
): string {
  return [commander.rank.trim(), commander.branch.trim(), commander.fullName.trim()]
    .filter(Boolean)
    .join(' ');
}

export function buildCommanderRecipientLine(
  commander: Pick<OmCommanderInput, 'rank' | 'branch' | 'fullName'>
): string {
  const prefix = inferPortugueseRecipientPrefix(commander.fullName);
  const parts = [
    prefix,
    commander.rank.trim().toUpperCase(),
    commander.branch.trim().toUpperCase(),
    commander.fullName.trim().toUpperCase(),
  ].filter(Boolean);
  return parts.join(' ');
}

export function buildCommanderOmSubtitle(omName: string): string {
  const cleanOm = omName.trim();
  if (!cleanOm) return 'Comandante de Organização Militar';
  if (/^comandante\b/i.test(cleanOm)) return cleanOm;
  const article = inferOmArticle(cleanOm);
  return `Comandante ${article} ${cleanOm}`;
}

export function buildDefaultCommanderBodyText(
  commander: Pick<OmCommanderInput, 'omName' | 'fullName'>
): string {
  const cleanOm = commander.omName.trim();
  const isFemale = inferPortugueseRecipientPrefix(commander.fullName) === 'A';
  const treatment = isFemale ? 'a prezada Comandante' : 'o prezado Comandante';
  if (cleanOm) {
    const article = inferOmArticle(cleanOm);
    return `Os integrantes do 1º Batalhão de Infantaria Mecanizado (Escola) - Regimento Sampaio - "Os Punhos de Aço da 9ª de Guerra" cumprimentam ${treatment} ${article} ${cleanOm} pelo transcurso de sua data natalícia, formulando votos de saúde, felicidades e contínuo êxito à frente de seu Comando, extensivos à sua digníssima família.`;
  }
  return `Os integrantes do 1º Batalhão de Infantaria Mecanizado (Escola) - Regimento Sampaio - "Os Punhos de Aço da 9ª de Guerra" cumprimentam ${treatment} de Organização Militar pelo transcurso de sua data natalícia, formulando votos de saúde, felicidades e contínuo êxito à frente de seu Comando, extensivos à sua digníssima família.`;
}

export function getNextBirthdayYear(
  birthDay: number,
  birthMonth: number,
  now = new Date()
): number {
  const year = now.getFullYear();
  const safeMonth = Math.max(1, Math.min(12, birthMonth || 1));
  const maxDayThisYear = new Date(year, safeMonth, 0).getDate();
  const safeDay = Math.max(1, Math.min(maxDayThisYear, birthDay || 1));
  const todayStart = new Date(year, now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const candidate = new Date(year, safeMonth - 1, safeDay, 0, 0, 0, 0);
  return candidate.getTime() >= todayStart.getTime() ? year : year + 1;
}

export function getNextCommanderBirthdayIso(
  birthDay: number,
  birthMonth: number,
  now = new Date()
): string {
  const targetYear = getNextBirthdayYear(birthDay, birthMonth, now);
  const safeMonth = Math.max(1, Math.min(12, birthMonth || 1));
  const maxDay = new Date(targetYear, safeMonth, 0).getDate();
  const safeDay = Math.max(1, Math.min(maxDay, birthDay || 1));
  return `${targetYear}-${String(safeMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function getDaysUntilCommanderBirthday(
  birthDay: number,
  birthMonth: number,
  now = new Date()
): number {
  const targetYear = getNextBirthdayYear(birthDay, birthMonth, now);
  const safeMonth = Math.max(1, Math.min(12, birthMonth || 1));
  const maxDay = new Date(targetYear, safeMonth, 0).getDate();
  const safeDay = Math.max(1, Math.min(maxDay, birthDay || 1));
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const targetDate = new Date(targetYear, safeMonth - 1, safeDay, 0, 0, 0, 0);
  return Math.round((targetDate.getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000));
}

export function formatCommanderBirthdayShort(
  birthDay: number,
  birthMonth: number,
  birthYear?: number
): string {
  if (!birthDay || !birthMonth) return 'Data não informada';
  const dd = String(birthDay).padStart(2, '0');
  const mm = String(birthMonth).padStart(2, '0');
  if (birthYear && birthYear >= 1900 && birthYear <= 2100) {
    return `${dd}/${mm}/${birthYear}`;
  }
  return `${dd}/${mm}`;
}

export function formatCommanderBirthdayLong(birthDay: number, birthMonth: number): string {
  if (!birthDay || !birthMonth) return 'Data pendente';
  const monthName = monthNumberToName(birthMonth);
  return `${String(birthDay).padStart(2, '0')} de ${monthName}`;
}

export function cloneDefaultCommanderStyles(): Record<
  CommanderCardBlockKey,
  CommanderTextBlockStyle
> {
  const out = {} as Record<CommanderCardBlockKey, CommanderTextBlockStyle>;
  for (const key of COMMANDER_CARD_BLOCK_ORDER) {
    out[key] = { ...DEFAULT_COMMANDER_CARD_STYLES[key] };
  }
  return out;
}

export function buildDefaultCommanderCardConfig(
  commander: Pick<
    OmCommanderInput,
    'fullName' | 'rank' | 'branch' | 'birthDay' | 'birthMonth' | 'omName'
  >,
  targetYear?: number
): CommanderCardConfig {
  const year = targetYear ?? getNextBirthdayYear(commander.birthDay, commander.birthMonth);
  const monthName =
    MONTHS_PT[Math.max(0, Math.min(11, (commander.birthMonth || 1) - 1))] || 'Janeiro';
  const isFemale = inferPortugueseRecipientPrefix(commander.fullName) === 'A';

  return {
    headerTitle: '',
    recipientLine: buildCommanderRecipientLine(commander),
    omSubtitle: buildCommanderOmSubtitle(commander.omName),
    greetingLine: isFemale ? 'Prezada Comandante,' : 'Prezado Comandante,',
    bodyText: buildDefaultCommanderBodyText(commander),
    dateLine: formatBirthdayCardDate(String(commander.birthDay || 1), monthName, year),
    signerName: DEFAULT_COMMANDER_SIGNER_NAME,
    signerTitle: DEFAULT_COMMANDER_SIGNER_TITLE,
    showSignatureImage: true,
    signatureScale: 1,
    styles: cloneDefaultCommanderStyles(),
  };
}

export function parseCommanderCardCustomization(
  rawJson?: string
): CommanderCardCustomization | null {
  if (!rawJson || !rawJson.trim()) return null;
  try {
    const parsed = JSON.parse(rawJson) as Partial<CommanderCardCustomization>;
    if (!parsed || typeof parsed !== 'object') return null;
    const rawScale = Number(parsed.signatureScale);
    const signatureScale =
      Number.isFinite(rawScale) && rawScale >= 0.5 && rawScale <= 2.0 ? rawScale : undefined;
    return {
      version: 1,
      headerTitle: typeof parsed.headerTitle === 'string' ? parsed.headerTitle : undefined,
      recipientLine: typeof parsed.recipientLine === 'string' ? parsed.recipientLine : undefined,
      omSubtitle: typeof parsed.omSubtitle === 'string' ? parsed.omSubtitle : undefined,
      greetingLine: typeof parsed.greetingLine === 'string' ? parsed.greetingLine : undefined,
      bodyText: typeof parsed.bodyText === 'string' ? parsed.bodyText : undefined,
      dateLine: typeof parsed.dateLine === 'string' ? parsed.dateLine : undefined,
      signerName: typeof parsed.signerName === 'string' ? parsed.signerName : undefined,
      signerTitle: typeof parsed.signerTitle === 'string' ? parsed.signerTitle : undefined,
      showSignatureImage:
        typeof parsed.showSignatureImage === 'boolean' ? parsed.showSignatureImage : undefined,
      signatureScale,
      styles:
        parsed.styles && typeof parsed.styles === 'object' ? parsed.styles : undefined,
    };
  } catch {
    return null;
  }
}

export function resolveCommanderCardConfig(
  commander: Pick<
    OmCommanderInput,
    'fullName' | 'rank' | 'branch' | 'birthDay' | 'birthMonth' | 'omName'
  >,
  customization?: CommanderCardCustomization | null,
  targetYear?: number
): CommanderCardConfig {
  const base = buildDefaultCommanderCardConfig(commander, targetYear);
  if (!customization) return base;

  const mergedStyles = cloneDefaultCommanderStyles();
  if (customization.styles) {
    for (const key of COMMANDER_CARD_BLOCK_ORDER) {
      const override = customization.styles[key];
      if (override && typeof override === 'object') {
        mergedStyles[key] = {
          ...mergedStyles[key],
          ...override,
        };
      }
    }
  }

  return {
    headerTitle: customization.headerTitle ?? base.headerTitle,
    recipientLine: customization.recipientLine ?? base.recipientLine,
    omSubtitle: customization.omSubtitle ?? base.omSubtitle,
    greetingLine: customization.greetingLine ?? base.greetingLine,
    bodyText: customization.bodyText ?? base.bodyText,
    dateLine: customization.dateLine ?? base.dateLine,
    signerName: customization.signerName ?? base.signerName,
    signerTitle: customization.signerTitle ?? base.signerTitle,
    showSignatureImage: customization.showSignatureImage ?? base.showSignatureImage,
    signatureScale: customization.signatureScale ?? base.signatureScale,
    styles: mergedStyles,
  };
}

/**
 * Extracts only the fields that differ from the commander's default template
 * so unmodified fields stay dynamically linked to the commander record and
 * resetting cleanly clears customCardConfigJson to "".
 */
export function buildCommanderCardCustomizationDiff(
  config: CommanderCardConfig,
  commander: Pick<
    OmCommanderInput,
    'fullName' | 'rank' | 'branch' | 'birthDay' | 'birthMonth' | 'omName'
  >,
  targetYear?: number
): CommanderCardCustomization | null {
  const base = buildDefaultCommanderCardConfig(commander, targetYear);
  const diff: CommanderCardCustomization = { version: 1 };
  let hasChanges = false;

  const textFields: Array<
    | 'headerTitle'
    | 'recipientLine'
    | 'omSubtitle'
    | 'greetingLine'
    | 'bodyText'
    | 'dateLine'
    | 'signerName'
    | 'signerTitle'
  > = [
    'headerTitle',
    'recipientLine',
    'omSubtitle',
    'greetingLine',
    'bodyText',
    'dateLine',
    'signerName',
    'signerTitle',
  ];

  for (const field of textFields) {
    if (config[field] !== base[field]) {
      diff[field] = config[field];
      hasChanges = true;
    }
  }

  if (config.showSignatureImage !== base.showSignatureImage) {
    diff.showSignatureImage = config.showSignatureImage;
    hasChanges = true;
  }

  if (Math.abs((config.signatureScale ?? 1) - base.signatureScale) > 0.001) {
    diff.signatureScale = config.signatureScale;
    hasChanges = true;
  }

  const styleDiffs: Partial<
    Record<CommanderCardBlockKey, Partial<CommanderTextBlockStyle>>
  > = {};
  for (const key of COMMANDER_CARD_BLOCK_ORDER) {
    const cur = config.styles[key];
    const def = base.styles[key];
    const blockDiff: Partial<CommanderTextBlockStyle> = {};
    let blockChanged = false;

    if (cur.fontFamily !== def.fontFamily) {
      blockDiff.fontFamily = cur.fontFamily;
      blockChanged = true;
    }
    if (cur.fontSize !== def.fontSize) {
      blockDiff.fontSize = cur.fontSize;
      blockChanged = true;
    }
    if (cur.color.toLowerCase() !== def.color.toLowerCase()) {
      blockDiff.color = cur.color;
      blockChanged = true;
    }
    if (cur.bold !== def.bold) {
      blockDiff.bold = cur.bold;
      blockChanged = true;
    }
    if (cur.italic !== def.italic) {
      blockDiff.italic = cur.italic;
      blockChanged = true;
    }
    if (cur.align !== def.align) {
      blockDiff.align = cur.align;
      blockChanged = true;
    }
    if (cur.offsetX !== def.offsetX) {
      blockDiff.offsetX = cur.offsetX;
      blockChanged = true;
    }
    if (cur.offsetY !== def.offsetY) {
      blockDiff.offsetY = cur.offsetY;
      blockChanged = true;
    }
    if (cur.letterSpacing !== def.letterSpacing) {
      blockDiff.letterSpacing = cur.letterSpacing;
      blockChanged = true;
    }

    if (blockChanged) {
      styleDiffs[key] = blockDiff;
      hasChanges = true;
    }
  }

  if (Object.keys(styleDiffs).length > 0) {
    diff.styles = styleDiffs;
  }

  return hasChanges ? diff : null;
}

export function normalizeCompareKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function findDuplicateCommander(
  candidate: { fullName: string; omName: string; birthDay?: number; birthMonth?: number },
  existing: OmCommander[]
): { commander: OmCommander; reason: string } | null {
  const candName = normalizeCompareKey(candidate.fullName);
  const candOm = normalizeCompareKey(candidate.omName);

  if (!candName && !candOm) return null;

  // 1. Exact full name match
  if (candName) {
    const exactName = existing.find((c) => normalizeCompareKey(c.fullName) === candName);
    if (exactName) {
      return {
        commander: exactName,
        reason: `Mesmo nome já cadastrado (${exactName.omName})`,
      };
    }
  }

  // 2. Strong token overlap on name + same OM or same birthday
  if (candName) {
    const candTokens = candName.split(' ').filter((t) => t.length >= 3);
    if (candTokens.length >= 2) {
      for (const ex of existing) {
        const exName = normalizeCompareKey(ex.fullName);
        const exTokens = exName.split(' ').filter((t) => t.length >= 3);
        const shared = candTokens.filter((t) => exTokens.includes(t));
        const sameOm = candOm && normalizeCompareKey(ex.omName) === candOm;
        const sameBday =
          candidate.birthDay &&
          candidate.birthMonth &&
          ex.birthDay === candidate.birthDay &&
          ex.birthMonth === candidate.birthMonth;

        if (
          shared.length >= Math.min(candTokens.length, exTokens.length) &&
          shared.length >= 2
        ) {
          return {
            commander: ex,
            reason: `Nome equivalente já cadastrado (${ex.fullName})`,
          };
        }
        if (shared.length >= 2 && (sameOm || sameBday)) {
          return {
            commander: ex,
            reason: sameOm
              ? `Mesmo comandante na OM ${ex.omName}`
              : `Nome semelhante com mesma data de aniversário`,
          };
        }
      }
    }
  }

  // 3. Exact same OM match (likely updated commander or spelling variant)
  if (candOm && candOm.length >= 3) {
    const sameOmCmd = existing.find((c) => normalizeCompareKey(c.omName) === candOm);
    if (sameOmCmd) {
      return {
        commander: sameOmCmd,
        reason: `OM já cadastrada (${sameOmCmd.omName} — ${sameOmCmd.fullName})`,
      };
    }
  }

  return null;
}

export function buildCommanderEventId(commanderId: string): string {
  const safe = commanderId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 110);
  return `evt_cmd_${safe}`;
}

export function sanitizeCommanderFilename(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .toLowerCase()
    .slice(0, 72);
}
