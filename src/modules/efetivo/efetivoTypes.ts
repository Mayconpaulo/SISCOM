import type { Timestamp } from 'firebase/firestore';

export type EfetivoMemberId = string;

export type EfetivoBuiltInStatus =
  | 'pronto'
  | 'servico'
  | 'saindo_servico'
  | 'dispensado'
  | 'missao'
  | 'baixado'
  | 'ferias';

export type EfetivoLegacyStatus = 'expediente' | 'adm';

export type EfetivoStatus = EfetivoBuiltInStatus | EfetivoLegacyStatus | (string & {});

export type EfetivoStatusColorKey =
  | 'emerald'
  | 'gold'
  | 'orange'
  | 'sky'
  | 'violet'
  | 'rose'
  | 'cyan'
  | 'indigo'
  | 'blue'
  | 'teal'
  | 'amber'
  | 'slate';

export interface EfetivoCustomStatus {
  value: string;
  label: string;
  shortLabel: string;
  color: EfetivoStatusColorKey;
  needsDetail: boolean;
  needsPeriod: boolean;
  resetsFolga: boolean;
}

export const EFETIVO_STATUS_COLOR_PRESETS: Record<
  EfetivoStatusColorKey,
  {
    name: string;
    dotClass: string;
    badgeClass: string;
    cellClass: string;
    buttonActiveClass: string;
  }
> = {
  emerald: {
    name: 'Verde',
    dotClass: 'bg-emerald-400',
    badgeClass: 'bg-emerald-500/18 text-emerald-200 border-emerald-400/35',
    cellClass: 'bg-emerald-500/14 border-emerald-400/30 text-emerald-100',
    buttonActiveClass: 'bg-emerald-500/22 border-emerald-400/65 text-emerald-100',
  },
  gold: {
    name: 'Ouro',
    dotClass: 'bg-[#E5C17B]',
    badgeClass: 'bg-[#C9A961]/20 text-[#F4E6C4] border-[#D8B46E]/45',
    cellClass: 'bg-[#C9A961]/16 border-[#D8B46E]/35 text-[#F4E6C4]',
    buttonActiveClass: 'bg-[#C9A961]/26 border-[#E5C17B]/75 text-[#FFF5DC]',
  },
  orange: {
    name: 'Laranja',
    dotClass: 'bg-orange-400',
    badgeClass: 'bg-orange-500/20 text-orange-200 border-orange-400/42',
    cellClass: 'bg-orange-500/16 border-orange-400/35 text-orange-100',
    buttonActiveClass: 'bg-orange-500/26 border-orange-400/75 text-orange-50',
  },
  sky: {
    name: 'Azul claro',
    dotClass: 'bg-sky-400',
    badgeClass: 'bg-sky-500/18 text-sky-200 border-sky-400/35',
    cellClass: 'bg-sky-500/14 border-sky-400/30 text-sky-100',
    buttonActiveClass: 'bg-sky-500/24 border-sky-400/70 text-sky-100',
  },
  violet: {
    name: 'Violeta',
    dotClass: 'bg-violet-400',
    badgeClass: 'bg-violet-500/20 text-violet-200 border-violet-400/40',
    cellClass: 'bg-violet-500/15 border-violet-400/30 text-violet-100',
    buttonActiveClass: 'bg-violet-500/25 border-violet-400/70 text-violet-100',
  },
  rose: {
    name: 'Vermelho',
    dotClass: 'bg-rose-400',
    badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
    cellClass: 'bg-rose-500/15 border-rose-400/35 text-rose-100',
    buttonActiveClass: 'bg-rose-500/25 border-rose-400/70 text-rose-100',
  },
  cyan: {
    name: 'Ciano',
    dotClass: 'bg-cyan-400',
    badgeClass: 'bg-cyan-500/18 text-cyan-200 border-cyan-400/38',
    cellClass: 'bg-cyan-500/14 border-cyan-400/30 text-cyan-100',
    buttonActiveClass: 'bg-cyan-500/24 border-cyan-400/70 text-cyan-100',
  },
  indigo: {
    name: 'Índigo',
    dotClass: 'bg-indigo-400',
    badgeClass: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/42',
    cellClass: 'bg-indigo-500/18 border-indigo-400/38 text-indigo-100',
    buttonActiveClass: 'bg-indigo-500/28 border-indigo-400/75 text-indigo-50',
  },
  blue: {
    name: 'Azul',
    dotClass: 'bg-blue-400',
    badgeClass: 'bg-blue-500/20 text-blue-200 border-blue-400/42',
    cellClass: 'bg-blue-500/18 border-blue-400/38 text-blue-100',
    buttonActiveClass: 'bg-blue-500/28 border-blue-400/75 text-blue-50',
  },
  teal: {
    name: 'Turquesa',
    dotClass: 'bg-teal-400',
    badgeClass: 'bg-teal-500/20 text-teal-200 border-teal-400/40',
    cellClass: 'bg-teal-500/16 border-teal-400/35 text-teal-100',
    buttonActiveClass: 'bg-teal-500/26 border-teal-400/70 text-teal-50',
  },
  amber: {
    name: 'Âmbar',
    dotClass: 'bg-amber-400',
    badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
    cellClass: 'bg-amber-500/16 border-amber-400/35 text-amber-100',
    buttonActiveClass: 'bg-amber-500/26 border-amber-400/75 text-amber-50',
  },
  slate: {
    name: 'Cinza',
    dotClass: 'bg-slate-400',
    badgeClass: 'bg-slate-500/20 text-slate-200 border-slate-400/40',
    cellClass: 'bg-slate-500/15 border-slate-400/30 text-slate-100',
    buttonActiveClass: 'bg-slate-500/25 border-slate-400/70 text-slate-100',
  },
};

export const EFETIVO_STATUS_COLOR_KEYS: readonly EfetivoStatusColorKey[] = [
  'emerald',
  'gold',
  'orange',
  'sky',
  'violet',
  'rose',
  'cyan',
  'indigo',
  'blue',
  'teal',
  'amber',
  'slate',
] as const;

export const EFETIVO_DAILY_NOTIFY_HOUR = 6;
export const EFETIVO_DAILY_NOTIFY_MINUTE = 30;
export const EFETIVO_POPUP_CUTOFF_HOUR = 7;

export interface EfetivoRosterSeed {
  id: string;
  rank: string;
  name: string;
  order: number;
  matchTokens: string[];
}

export const EFETIVO_DEFAULT_ROSTER: readonly EfetivoRosterSeed[] = [
  {
    id: 'paulo_silva',
    rank: '',
    name: 'Paulo Silva',
    order: 1,
    matchTokens: ['paulo silva', 'paulo.silva', 'paulo_silva', 'maycon paulo', 'paulo'],
  },
  {
    id: 'joao_marcos',
    rank: '',
    name: 'João Marcos',
    order: 2,
    matchTokens: ['joao marcos', 'joao.marcos', 'joao_marcos', 'j. marcos', 'joao'],
  },
  {
    id: 'perluci',
    rank: '',
    name: 'Perluci',
    order: 3,
    matchTokens: ['perluci'],
  },
  {
    id: 'barros',
    rank: '',
    name: 'Barros',
    order: 4,
    matchTokens: ['barros'],
  },
  {
    id: 'g_sousa',
    rank: '',
    name: 'G. Sousa',
    order: 5,
    matchTokens: [
      'g. sousa',
      'g sousa',
      'g.sousa',
      'g_sousa',
      'gsousa',
      'sousa',
      'g. souza',
      'g souza',
      'g.souza',
      'g_souza',
      'gsouza',
      'souza',
    ],
  },
  {
    id: 'guimaraes',
    rank: '',
    name: 'Guimarães',
    order: 6,
    matchTokens: ['guimaraes'],
  },
  {
    id: 'moreira',
    rank: '',
    name: 'Moreira',
    order: 7,
    matchTokens: ['moreira'],
  },
] as const;

export const EFETIVO_DEFAULT_MEMBER_IDS: readonly string[] = EFETIVO_DEFAULT_ROSTER.map(
  (m) => m.id
);

export const EFETIVO_RANK_SUGGESTIONS: readonly string[] = [
  'Cel',
  'Ten Cel',
  'Maj',
  'Cap',
  '1º Ten',
  '2º Ten',
  'Asp',
  'Subten',
  '1º Sgt',
  '2º Sgt',
  '3º Sgt',
  'Sgt',
  'Cb',
  'Sd',
  'Sd EP',
  'Sd EV',
] as const;

export interface EfetivoMember {
  id: EfetivoMemberId;
  rank: string;
  name: string;
  order: number;
  active: boolean;
  notifyDaily0630: boolean;
  canSelfEdit: boolean;
  /** Starting folga offset before `folgaOffsetDate` (imported from spreadsheet or manually adjusted). */
  folgaOffset?: number;
  /** Reference YYYY-MM-DD date for `folgaOffset` (inclusive day where counter starts at folgaOffset + 1). */
  folgaOffsetDate?: string;
  linkedUid: string;
  linkedUsername: string;
  linkedDisplayName: string;
  sectionScope: 'siscom';
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: Timestamp;
}

export interface EfetivoConfig {
  id: 'settings';
  sectionScope: 'siscom';
  /** UIDs of non-admin SISCOM users authorized to manage the Efetivo roster and sheet sync. */
  editorUids: string[];
  /** Built-in status keys hidden by an administrator. */
  disabledStatuses?: string[];
  /** Custom status tags created by an administrator. */
  customStatuses?: EfetivoCustomStatus[];
  /** Connected Google Sheets spreadsheet metadata (NEVER stores OAuth tokens). */
  sheetSpreadsheetId?: string;
  sheetSpreadsheetTitle?: string;
  sheetTabName?: string;
  sheetYear?: number;
  sheetMonth?: number;
  sheetLastSyncedAt?: string;
  sheetLastSyncedBy?: string;
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: Timestamp;
}

export interface EfetivoRecord {
  id: string;
  memberId: EfetivoMemberId;
  status: EfetivoStatus;
  /** Additional simultaneous statuses on the same day (e.g. Saindo de Serviço + Pronto or Missão). */
  secondaryStatuses?: EfetivoStatus[];
  detail: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  sectionScope: 'siscom';
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  /** True when computed automatically (e.g., "Saindo de Serviço" on the day after "Serviço"). */
  isAutoDerived?: boolean;
  /** Source date (YYYY-MM-DD) that originated an auto-derived status. */
  autoSourceDate?: string;
}

export function getRecordStatuses(
  rec?: Pick<EfetivoRecord, 'status' | 'secondaryStatuses'> | null
): EfetivoStatus[] {
  if (!rec || !rec.status) return [];
  const out: EfetivoStatus[] = [rec.status];
  if (Array.isArray(rec.secondaryStatuses)) {
    for (const s of rec.secondaryStatuses) {
      if (s && !out.includes(s)) {
        out.push(s);
      }
    }
  }
  return out;
}

export function recordHasStatus(
  rec: Pick<EfetivoRecord, 'status' | 'secondaryStatuses'> | null | undefined,
  target: EfetivoStatus
): boolean {
  return getRecordStatuses(rec).includes(target);
}

export interface EfetivoStatusMeta {
  value: EfetivoStatus;
  label: string;
  shortLabel: string;
  color: EfetivoStatusColorKey;
  needsDetail: boolean;
  detailLabel: string;
  detailPlaceholder: string;
  needsPeriod: boolean;
  resetsFolga: boolean;
  isCustom?: boolean;
  dotClass: string;
  badgeClass: string;
  cellClass: string;
  buttonActiveClass: string;
}

export const EFETIVO_STATUS_ORDER: readonly EfetivoBuiltInStatus[] = [
  'pronto',
  'servico',
  'saindo_servico',
  'dispensado',
  'missao',
  'baixado',
  'ferias',
] as const;

export const EFETIVO_STATUS_META: Record<EfetivoBuiltInStatus, EfetivoStatusMeta> = {
  pronto: {
    value: 'pronto',
    label: 'Pronto',
    shortLabel: 'Pronto',
    color: 'emerald',
    needsDetail: false,
    detailLabel: 'Observação (opcional)',
    detailPlaceholder: 'Opcional',
    needsPeriod: false,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.emerald,
  },
  servico: {
    value: 'servico',
    label: 'Serviço',
    shortLabel: 'Serviço',
    color: 'gold',
    needsDetail: true,
    detailLabel: 'Qual serviço?',
    detailPlaceholder: 'Ex.: Guarda ao Quartel, Oficial de Dia, Cmt Gd...',
    needsPeriod: false,
    resetsFolga: true,
    ...EFETIVO_STATUS_COLOR_PRESETS.gold,
  },
  saindo_servico: {
    value: 'saindo_servico',
    label: 'Saindo de Serviço',
    shortLabel: 'Saindo de Sv',
    color: 'orange',
    needsDetail: false,
    detailLabel: 'Serviço anterior (opcional)',
    detailPlaceholder: 'Ex.: Guarda ao Quartel, Oficial de Dia...',
    needsPeriod: false,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.orange,
  },
  dispensado: {
    value: 'dispensado',
    label: 'Dispensado',
    shortLabel: 'Dispensado',
    color: 'sky',
    needsDetail: false,
    detailLabel: 'Motivo (opcional)',
    detailPlaceholder: 'Ex.: Dispensa recompensa, pós-serviço...',
    needsPeriod: false,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.sky,
  },
  missao: {
    value: 'missao',
    label: 'Missão',
    shortLabel: 'Missão',
    color: 'violet',
    needsDetail: true,
    detailLabel: 'Qual missão?',
    detailPlaceholder: 'Ex.: Cobertura fotográfica, Apoio 9ª Bda, Solenidade...',
    needsPeriod: false,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.violet,
  },
  baixado: {
    value: 'baixado',
    label: 'Baixado',
    shortLabel: 'Baixado',
    color: 'rose',
    needsDetail: false,
    detailLabel: 'Observação (opcional)',
    detailPlaceholder: 'Ex.: Atestado médico, HCE...',
    needsPeriod: true,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.rose,
  },
  ferias: {
    value: 'ferias',
    label: 'Férias',
    shortLabel: 'Férias',
    color: 'cyan',
    needsDetail: false,
    detailLabel: 'Observação (opcional)',
    detailPlaceholder: 'Ex.: 1º período de férias regulamentares...',
    needsPeriod: true,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.cyan,
  },
};

/** Legacy metadata preserved only for displaying existing historical records or spreadsheet imports safely. */
export const EFETIVO_LEGACY_STATUS_META: Record<EfetivoLegacyStatus, EfetivoStatusMeta> = {
  expediente: {
    value: 'expediente',
    label: 'Expediente (EXPD.)',
    shortLabel: 'EXPD.',
    color: 'indigo',
    needsDetail: false,
    detailLabel: 'Observação (opcional)',
    detailPlaceholder: 'Ex.: Meio expediente, expediente completo...',
    needsPeriod: false,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.indigo,
  },
  adm: {
    value: 'adm',
    label: 'ADM',
    shortLabel: 'ADM',
    color: 'blue',
    needsDetail: false,
    detailLabel: 'Observação (opcional)',
    detailPlaceholder: 'Ex.: Serviço administrativo...',
    needsPeriod: false,
    resetsFolga: false,
    ...EFETIVO_STATUS_COLOR_PRESETS.blue,
  },
};

const VALID_MEMBER_ID_RE = /^[a-z0-9_-]{2,48}$/;
const VALID_STATUS_ID_RE = /^[a-z0-9_]{2,32}$/;

export function isValidEfetivoMemberId(value: string): boolean {
  return typeof value === 'string' && VALID_MEMBER_ID_RE.test(value);
}

export function isValidEfetivoStatusId(value: string): boolean {
  return typeof value === 'string' && VALID_STATUS_ID_RE.test(value);
}

export function slugifyEfetivoStatusId(rawLabel: string): string {
  const slug = rawLabel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 28);
  if (slug.length >= 2) return slug;
  return `tag_${Date.now().toString(36).slice(-5)}`;
}

export function customStatusToMeta(custom: EfetivoCustomStatus): EfetivoStatusMeta {
  const preset = EFETIVO_STATUS_COLOR_PRESETS[custom.color] || EFETIVO_STATUS_COLOR_PRESETS.slate;
  const cleanLabel = custom.label.trim() || custom.value;
  const cleanShort = (custom.shortLabel || '').trim() || cleanLabel.slice(0, 14);
  return {
    value: custom.value,
    label: cleanLabel,
    shortLabel: cleanShort,
    color: custom.color in EFETIVO_STATUS_COLOR_PRESETS ? custom.color : 'slate',
    needsDetail: Boolean(custom.needsDetail),
    detailLabel: custom.needsDetail ? `Detalhe (${cleanLabel})` : 'Observação (opcional)',
    detailPlaceholder: custom.needsDetail
      ? `Informe o detalhe para ${cleanLabel}...`
      : 'Observação opcional...',
    needsPeriod: Boolean(custom.needsPeriod),
    resetsFolga: Boolean(custom.resetsFolga),
    isCustom: true,
    ...preset,
  };
}

export function buildActiveEfetivoStatuses(
  config?: Pick<EfetivoConfig, 'disabledStatuses' | 'customStatuses'> | null
): EfetivoStatusMeta[] {
  const disabledSet = new Set(config?.disabledStatuses || []);
  const out: EfetivoStatusMeta[] = [];
  const seen = new Set<string>();

  for (const key of EFETIVO_STATUS_ORDER) {
    if (!disabledSet.has(key)) {
      out.push(EFETIVO_STATUS_META[key]);
      seen.add(key);
    }
  }

  for (const custom of config?.customStatuses || []) {
    if (!isValidEfetivoStatusId(custom.value) || seen.has(custom.value)) continue;
    out.push(customStatusToMeta(custom));
    seen.add(custom.value);
  }

  return out;
}

export function buildHiddenBuiltInEfetivoStatuses(
  config?: Pick<EfetivoConfig, 'disabledStatuses'> | null
): EfetivoStatusMeta[] {
  const disabledSet = new Set(config?.disabledStatuses || []);
  return EFETIVO_STATUS_ORDER.filter((key) => disabledSet.has(key)).map(
    (key) => EFETIVO_STATUS_META[key]
  );
}

export function resolveEfetivoStatusMeta(
  status: string,
  customStatuses?: readonly EfetivoCustomStatus[]
): EfetivoStatusMeta {
  if (customStatuses && customStatuses.length > 0) {
    const customMatch = customStatuses.find((c) => c.value === status);
    if (customMatch) return customStatusToMeta(customMatch);
  }

  if (status in EFETIVO_STATUS_META) {
    return EFETIVO_STATUS_META[status as EfetivoBuiltInStatus];
  }

  if (status in EFETIVO_LEGACY_STATUS_META) {
    return EFETIVO_LEGACY_STATUS_META[status as EfetivoLegacyStatus];
  }

  const fallbackLabel =
    status
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .slice(0, 32) || 'Situação';

  return {
    value: status,
    label: fallbackLabel,
    shortLabel: fallbackLabel.slice(0, 14),
    color: 'slate',
    needsDetail: false,
    detailLabel: 'Observação (opcional)',
    detailPlaceholder: 'Opcional',
    needsPeriod: false,
    resetsFolga: false,
    isCustom: true,
    ...EFETIVO_STATUS_COLOR_PRESETS.slate,
  };
}

export function slugifyEfetivoMemberId(rawName: string): string {
  const slug = rawName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 36);
  if (slug.length >= 2) return slug;
  return `mil_${Date.now().toString(36).slice(-6)}`;
}

// Ordered from most specific compound military ranks to simple abbreviations
const RANK_PREFIX_REGEX =
  /^(?:(Gen\s+Ex|Gen\s+Div|Gen\s+Bda|Ten\s+Cel|Sub\s+Ten|Subten|S\s*Ten|ST|Cel|Maj|Cap|1[º°o]\s*Ten|2[º°o]\s*Ten|Ten|Asp(?:\s*Of)?|1[º°o]\s*Sgt|2[º°o]\s*Sgt|3[º°o]\s*Sgt|Sgt|Cb(?:\s+(?:EP|EV|Nu\s+B|Ef\s+Vrv))?|Sd(?:\s+(?:EP|EV|Nu\s+B|Ef\s+Vrv))?)(?:\.|\s)+)(.+)$/i;

function normalizeRankDisplay(rawRank: string): string {
  return rawRank
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^([123])[°o]\s*/i, '$1º ')
    .replace(/\s+/g, ' ')
    .slice(0, 40);
}

/**
 * Splits a SISCOM account displayName (saved as "Posto/graduação + Nome de guerra")
 * into `{ rank, warName }`.
 */
export function parseRankAndWarName(rawDisplayName: string): {
  rank: string;
  warName: string;
} {
  const clean = rawDisplayName.replace(/\s+/g, ' ').trim();
  if (!clean) return { rank: '', warName: '' };

  const match = RANK_PREFIX_REGEX.exec(clean);
  if (match) {
    return {
      rank: normalizeRankDisplay(match[1]),
      warName: match[2].trim().slice(0, 80),
    };
  }
  return { rank: '', warName: clean.slice(0, 80) };
}

/**
 * Formats a member as "Graduação Nome" (e.g., "3º Sgt Paulo Silva"),
 * avoiding duplicating the rank if `name` already begins with it.
 */
export function formatEfetivoMemberLabel(member: Pick<EfetivoMember, 'rank' | 'name'>): string {
  const cleanRank = (member.rank || '').trim();
  const cleanName = (member.name || '').trim();
  if (!cleanRank) return cleanName;
  if (!cleanName) return cleanRank;

  const normRank = normalizeMatchText(cleanRank);
  const normName = normalizeMatchText(cleanName);
  if (normRank && (normName === normRank || normName.startsWith(`${normRank} `))) {
    return cleanName;
  }
  return `${cleanRank} ${cleanName}`;
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKeyLocal(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map((n) => parseInt(n, 10));
  return new Date(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysToKey(dateKey: string, deltaDays: number): string {
  const dt = parseDateKeyLocal(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return formatLocalDateKey(dt);
}

export function formatShortPtBrDate(dateKey: string): string {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateKey;
  return `${match[3]}/${match[2]}`;
}

export function formatFullPtBrDate(dateKey: string): string {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateKey;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatWeekdayShortPtBr(dateKey: string): string {
  const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  return days[parseDateKeyLocal(dateKey).getDay()] || '';
}

export function isWeekendDateKey(dateKey: string): boolean {
  const dow = parseDateKeyLocal(dateKey).getDay();
  return dow === 0 || dow === 6;
}

function getEasterDateUtc(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function formatUtcMonthDayOffset(
  year: number,
  month1Based: number,
  day: number,
  offsetDays: number
): string {
  const dt = new Date(Date.UTC(year, month1Based - 1, day + offsetDays));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${mm}-${dd}`;
}

/**
 * Checks whether a local date is a Brazilian national/movable holiday
 * (fixed national holidays + Carnaval Mon/Tue + Sexta-feira Santa + Corpus Christi).
 */
export function isBrazilianHolidayDate(date: Date): boolean {
  const year = date.getFullYear();
  const md = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const fixed = new Set([
    '01-01', // Confraternização Universal
    '04-21', // Tiradentes
    '05-01', // Dia do Trabalhador
    '09-07', // Independência do Brasil
    '10-12', // Nossa Senhora Aparecida
    '11-02', // Finados
    '11-15', // Proclamação da República
    '11-20', // Dia Nacional de Zumbi e da Consciência Negra
    '12-25', // Natal
  ]);
  if (fixed.has(md)) return true;

  const easter = getEasterDateUtc(year);
  const movable = new Set([
    formatUtcMonthDayOffset(year, easter.month, easter.day, -48), // Segunda de Carnaval
    formatUtcMonthDayOffset(year, easter.month, easter.day, -47), // Terça de Carnaval
    formatUtcMonthDayOffset(year, easter.month, easter.day, -2), // Sexta-feira Santa
    formatUtcMonthDayOffset(year, easter.month, easter.day, 60), // Corpus Christi
  ]);
  return movable.has(md);
}

/**
 * Daily 06:30 notifications run ONLY from Monday to Friday and never on Brazilian holidays.
 */
export function isEfetivoNotificationDay(date: Date = new Date()): boolean {
  const dow = date.getDay();
  if (dow < 1 || dow > 5) return false;
  return !isBrazilianHolidayDate(date);
}

/**
 * Automatic daily check-in popup only appears if the user enters BEFORE 07:00 AM.
 * Entering at or after 07:00 does NOT trigger the automatic popup.
 */
export function isWithinEfetivoPopupWindow(now: Date = new Date()): boolean {
  return now.getHours() < EFETIVO_POPUP_CUTOFF_HOUR;
}

/**
 * Daily Situação do Dia window: every day (including weekends/holidays) between 06:30 and 07:00.
 */
export function isWithinEfetivoDailyWindow(now: Date = new Date()): boolean {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const startMinutes = EFETIVO_DAILY_NOTIFY_HOUR * 60 + EFETIVO_DAILY_NOTIFY_MINUTE;
  const endMinutes = EFETIVO_POPUP_CUTOFF_HOUR * 60;
  return minutes >= startMinutes && minutes < endMinutes;
}

export function buildDateKeysRange(startKey: string, totalDays: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < totalDays; i++) {
    out.push(addDaysToKey(startKey, i));
  }
  return out;
}

export function getMondayOfWeekKey(anchorKey: string): string {
  const dt = parseDateKeyLocal(anchorKey);
  const dow = dt.getDay(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  dt.setDate(dt.getDate() + diffToMon);
  return formatLocalDateKey(dt);
}

export function getMonthDateKeys(anchorKey: string): {
  label: string;
  keys: string[];
  firstKey: string;
} {
  const dt = parseDateKeyLocal(anchorKey);
  const year = dt.getFullYear();
  const month = dt.getMonth();
  const monthNames = [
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
  const lastDay = new Date(year, month + 1, 0).getDate();
  const firstKey = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const keys = buildDateKeysRange(firstKey, lastDay);
  return {
    label: `${monthNames[month]} de ${year}`,
    keys,
    firstKey,
  };
}

export function normalizeMatchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.\s_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildTokensForMember(member: Pick<EfetivoMember, 'id' | 'name'>): string[] {
  const tokens = new Set<string>();
  const seed = EFETIVO_DEFAULT_ROSTER.find((s) => s.id === member.id);
  if (seed) {
    for (const t of seed.matchTokens) {
      tokens.add(normalizeMatchText(t));
    }
  }
  const cleanName = normalizeMatchText(member.name);
  if (cleanName) {
    tokens.add(cleanName);
    tokens.add(cleanName.replace(/\s+/g, '.'));
    tokens.add(cleanName.replace(/\s+/g, '_'));
    tokens.add(cleanName.replace(/[.\s]+/g, ''));
  }
  return Array.from(tokens).filter((t) => t.length >= 3);
}

export function doesAccountMatchMember(
  accountLike: {
    uid?: string | null;
    username?: string | null;
    displayName?: string | null;
    email?: string | null;
    isBootstrappedOwner?: boolean;
  },
  member: Pick<EfetivoMember, 'id' | 'name' | 'linkedUid'>
): boolean {
  if (accountLike.uid && member.linkedUid && member.linkedUid === accountLike.uid) {
    return true;
  }
  if (accountLike.isBootstrappedOwner && member.id === 'paulo_silva') {
    return true;
  }

  const parsedDisplay = parseRankAndWarName(accountLike.displayName || '');
  const candidates = [
    normalizeMatchText(parsedDisplay.warName),
    normalizeMatchText(accountLike.displayName || ''),
    normalizeMatchText(accountLike.username || ''),
    normalizeMatchText((accountLike.email || '').split('@')[0] || ''),
  ].filter(Boolean);

  if (candidates.length === 0) return false;

  const memberTokens = buildTokensForMember(member);
  for (const token of memberTokens) {
    const spacedToken = token.replace(/[._-]+/g, ' ').trim();
    for (const cand of candidates) {
      const spacedCand = cand.replace(/[._-]+/g, ' ').trim();
      if (
        cand === token ||
        spacedCand === spacedToken ||
        (spacedToken.length >= 5 && spacedCand.includes(spacedToken)) ||
        (spacedCand.length >= 5 && spacedToken.includes(spacedCand))
      ) {
        return true;
      }
      // Exact whole-word match for single-word war names like "barros", "perluci", "guimaraes"
      if (spacedToken.length >= 4 && !spacedToken.includes(' ')) {
        const words = spacedCand.split(' ');
        if (words.includes(spacedToken)) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Matches a logged-in account against the currently ACTIVE Efetivo roster.
 * Explicit `linkedUid` always wins; otherwise matches unlinked active members by name/username.
 */
export function resolveActiveMemberForAccount(
  activeMembers: EfetivoMember[],
  accountLike: {
    uid?: string | null;
    username?: string | null;
    displayName?: string | null;
    email?: string | null;
    isBootstrappedOwner?: boolean;
  }
): { member: EfetivoMember | null; explicitlyLinked: boolean } {
  if (!accountLike.uid) {
    return { member: null, explicitlyLinked: false };
  }

  const explicit = activeMembers.find((m) => m.linkedUid === accountLike.uid);
  if (explicit) {
    return { member: explicit, explicitlyLinked: true };
  }

  for (const m of activeMembers) {
    // Do not match a slot already linked to a different account
    if (m.linkedUid && m.linkedUid !== accountLike.uid) continue;
    if (doesAccountMatchMember(accountLike, m)) {
      return { member: m, explicitlyLinked: false };
    }
  }

  return { member: null, explicitlyLinked: false };
}

function getRecordTimestampMs(rec: EfetivoRecord): number {
  const upd = rec.updatedAt?.toMillis?.();
  if (typeof upd === 'number' && upd > 0) return upd;
  const crt = rec.createdAt?.toMillis?.();
  if (typeof crt === 'number' && crt > 0) return crt;
  return 0;
}

/**
 * Resolves only explicit (persisted) status records covering a specific date.
 */
export function resolveExplicitMemberRecordForDate(
  memberId: EfetivoMemberId,
  dateKey: string,
  records: EfetivoRecord[]
): EfetivoRecord | null {
  const covering = records.filter(
    (r) =>
      !r.isAutoDerived &&
      r.memberId === memberId &&
      r.startDate <= dateKey &&
      r.endDate >= dateKey
  );
  if (covering.length === 0) return null;
  if (covering.length === 1) return covering[0];

  covering.sort((a, b) => {
    const aMs = getRecordTimestampMs(a);
    const bMs = getRecordTimestampMs(b);
    if (aMs !== bMs) return bMs - aMs;
    const aExact = a.startDate === dateKey && a.endDate === dateKey ? 1 : 0;
    const bExact = b.startDate === dateKey && b.endDate === dateKey ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;
    return b.id.localeCompare(a.id);
  });

  return covering[0];
}

/**
 * Resolves the effective status record for a given military member on a specific date.
 * If no explicit record exists on `dateKey`, automatically derives `saindo_servico`
 * whenever the previous day (`dateKey - 1`) had an explicit `servico` record.
 */
export function resolveMemberRecordForDate(
  memberId: EfetivoMemberId,
  dateKey: string,
  records: EfetivoRecord[]
): EfetivoRecord | null {
  const explicit = resolveExplicitMemberRecordForDate(memberId, dateKey, records);
  if (explicit) return explicit;

  const prevDateKey = addDaysToKey(dateKey, -1);
  const prevExplicit = resolveExplicitMemberRecordForDate(memberId, prevDateKey, records);
  if (prevExplicit && recordHasStatus(prevExplicit, 'servico')) {
    return {
      id: `auto_saindo_${memberId}_${dateKey}`,
      memberId,
      status: 'saindo_servico',
      detail: prevExplicit.detail ? `Pós: ${prevExplicit.detail}` : '',
      startDate: dateKey,
      endDate: dateKey,
      sectionScope: 'siscom',
      createdByUid: prevExplicit.createdByUid,
      createdByName: prevExplicit.createdByName,
      updatedByUid: prevExplicit.updatedByUid,
      updatedByName: prevExplicit.updatedByName,
      createdAt: prevExplicit.createdAt,
      updatedAt: prevExplicit.updatedAt,
      isAutoDerived: true,
      autoSourceDate: prevDateKey,
    };
  }

  return null;
}

/**
 * Collects dates (today + next 45 days) already updated or covered by an active Baixado/Férias
 * period for a given member, so the 06:30 push notification skips those days automatically.
 */
export function collectCoveredDatesForMember(
  memberId: EfetivoMemberId,
  todayKey: string,
  records: EfetivoRecord[],
  horizonDays = 45
): string[] {
  const covered: string[] = [];
  for (let offset = 0; offset <= horizonDays; offset++) {
    const key = addDaysToKey(todayKey, offset);
    if (resolveMemberRecordForDate(memberId, key, records)) {
      covered.push(key);
    }
  }
  return covered;
}

export function formatRecordPeriodLabel(record: EfetivoRecord): string {
  if (record.startDate === record.endDate) {
    return formatShortPtBrDate(record.startDate);
  }
  return `${formatShortPtBrDate(record.startDate)} a ${formatShortPtBrDate(record.endDate)}`;
}

/**
 * Statuses that reset the military folga (days since last duty) counter back to 0 on that day:
 * - ONLY Serviço (X) resets the folga counter to 0 (the very next day restarts at 1).
 * - Pronto / Expediente (EXPD.), Missão, Dispensado (DISP.), Saindo de Serviço (SSV),
 *   Baixado, Férias, and weekends/holidays NEVER stop or pause the folga counter.
 * - Any custom tag explicitly flagged with `resetsFolga: true` also resets the counter.
 */
export function doesStatusResetFolga(
  status: EfetivoStatus,
  customStatuses?: readonly EfetivoCustomStatus[]
): boolean {
  if (customStatuses && customStatuses.length > 0) {
    const customMatch = customStatuses.find((c) => c.value === status);
    if (customMatch) return Boolean(customMatch.resetsFolga);
  }
  return status === 'servico';
}

export function doesRecordResetFolga(
  rec: Pick<EfetivoRecord, 'status' | 'secondaryStatuses'> | null | undefined,
  customStatuses?: readonly EfetivoCustomStatus[]
): boolean {
  return getRecordStatuses(rec).some((s) => doesStatusResetFolga(s, customStatuses));
}

export function formatRecordStatusLabels(
  rec: Pick<EfetivoRecord, 'status' | 'secondaryStatuses'>,
  customStatuses?: readonly EfetivoCustomStatus[],
  short = false
): string {
  return getRecordStatuses(rec)
    .map((s) => {
      const meta = resolveEfetivoStatusMeta(s, customStatuses);
      return short ? meta.shortLabel : meta.label;
    })
    .join(' + ');
}

export interface EfetivoFolgaDayCell {
  /** Current folga count on this date (0 ONLY on Serviço / reset tags; increments continuously every day without stopping). */
  folgaCount: number;
  /** True when this date is a weekend, holiday, or sheet-wide off-day with no explicit status (rendered as "X" on sheet). */
  isOffDayX: boolean;
  /** Exact token written to the Google Sheet cell for this day (EXPD., DISP., X, SSV, MISSÃO, BAIXADO, FÉRIAS, combined with +, or folga number). */
  sheetCode: string;
}

/**
 * Maps a SISCOM status to its Google Sheets cell token:
 * - pronto / expediente -> "EXPD."
 * - dispensado          -> "DISP."
 * - servico             -> "SV"
 * - saindo_servico      -> "SSV"
 * - missao              -> "MISSÃO"
 * - baixado             -> "BAIXADO"
 * - ferias              -> "FÉRIAS"
 */
export function statusToSheetCode(
  status: EfetivoStatus,
  customStatuses?: readonly EfetivoCustomStatus[]
): string {
  if (status === 'pronto' || status === 'expediente') return 'EXPD.';
  if (status === 'dispensado' || status === 'adm') return 'DISP.';
  if (status === 'servico') return 'SV';
  if (status === 'saindo_servico') return 'SSV';
  if (status === 'missao') return 'MISSÃO';
  if (status === 'baixado') return 'BAIXADO';
  if (status === 'ferias') return 'FÉRIAS';
  return resolveEfetivoStatusMeta(status, customStatuses).shortLabel.toUpperCase();
}

/**
 * Formats one or more statuses on the same day into a spreadsheet cell value.
 * Places SSV first when combined (e.g., "SSV + EXPD.", "SSV + MISSÃO").
 */
export function statusesToSheetCode(
  statuses: readonly EfetivoStatus[],
  customStatuses?: readonly EfetivoCustomStatus[]
): string {
  if (statuses.length === 0) return '';
  const ordered = [...statuses].sort((a, b) => {
    if (a === 'saindo_servico' && b !== 'saindo_servico') return -1;
    if (b === 'saindo_servico' && a !== 'saindo_servico') return 1;
    return 0;
  });
  const tokens: string[] = [];
  for (const s of ordered) {
    const token = statusToSheetCode(s, customStatuses);
    if (token && !tokens.includes(token)) {
      tokens.push(token);
    }
  }
  return tokens.join(' + ');
}

/**
 * Computes the spreadsheet-compatible "Contagem de Folga de Serviço" for a member across a set of dates.
 * Includes auto-derived "Saindo de Serviço" (SSV) on the day after "Serviço" so Google Sheets always shows SSV.
 */
export function computeMemberFolgaMap(
  member: Pick<EfetivoMember, 'id' | 'folgaOffset' | 'folgaOffsetDate'>,
  targetDateKeys: string[],
  records: EfetivoRecord[],
  customStatuses?: readonly EfetivoCustomStatus[],
  extraOffDayKeys?: ReadonlySet<string>
): Record<string, EfetivoFolgaDayCell> {
  if (targetDateKeys.length === 0) return {};

  const sortedTargets = [...targetDateKeys].sort();
  const firstTarget = sortedTargets[0];
  const lastTarget = sortedTargets[sortedTargets.length - 1];

  // Determine the earliest anchor date needed to compute accurate running folga since last Serviço / Saindo de Serviço
  const memberDutyAnchorDates = records
    .filter(
      (r) =>
        !r.isAutoDerived &&
        r.memberId === member.id &&
        (doesRecordResetFolga(r, customStatuses) || recordHasStatus(r, 'saindo_servico')) &&
        r.startDate <= lastTarget
    )
    .map((r) => (r.endDate <= lastTarget ? r.endDate : r.startDate))
    .sort();

  const offsetDate =
    member.folgaOffsetDate && /^\d{4}-\d{2}-\d{2}$/.test(member.folgaOffsetDate)
      ? member.folgaOffsetDate
      : '';

  // Start walking from the earliest relevant anchor, clamped to 120 days before firstTarget for performance
  const minClamp = addDaysToKey(firstTarget, -120);
  const firstOfMonthAnchor = `${firstTarget.slice(0, 7)}-01`;
  let walkStart = firstTarget;

  // Real Serviço or Saindo de Serviço anchors ALWAYS take precedence over an older/stale folgaOffsetDate
  const lastDutyAnchorBeforeFirstTarget = [...memberDutyAnchorDates]
    .reverse()
    .find((d) => d <= firstTarget);

  if (lastDutyAnchorBeforeFirstTarget) {
    walkStart = lastDutyAnchorBeforeFirstTarget;
  } else if (offsetDate && offsetDate <= lastTarget) {
    walkStart = offsetDate < walkStart ? offsetDate : walkStart;
  } else if (memberDutyAnchorDates.length > 0 && memberDutyAnchorDates[0] < walkStart) {
    walkStart = memberDutyAnchorDates[0];
  } else {
    // No Serviço, SSV, or offset yet: anchor at 1st of the month so Semana / 15 dias / Mês / Folga hoje always match
    walkStart = firstOfMonthAnchor;
  }

  if (walkStart < minClamp) {
    walkStart = minClamp;
  }

  const targetSet = new Set(sortedTargets);
  const result: Record<string, EfetivoFolgaDayCell> = {};

  // Only seed counter with folgaOffset when we have NOT yet hit a real Serviço / Saindo de Serviço anchor
  const startsOnRealAnchor = Boolean(
    lastDutyAnchorBeforeFirstTarget && walkStart === lastDutyAnchorBeforeFirstTarget
  );
  let hasSeenRealDutyAnchor = false;
  let counter =
    !startsOnRealAnchor &&
    ((offsetDate && walkStart === offsetDate && typeof member.folgaOffset === 'number') ||
      (!offsetDate && typeof member.folgaOffset === 'number'))
      ? Math.max(0, Math.min(365, Math.floor(member.folgaOffset)))
      : 0;

  let cur = walkStart;
  let guard = 0;
  while (cur <= lastTarget && guard < 400) {
    guard++;
    // Only apply folgaOffset mid-walk if NO real Serviço / Saindo de Serviço has occurred yet
    if (!hasSeenRealDutyAnchor && offsetDate && cur === offsetDate && walkStart !== offsetDate) {
      counter = Math.max(0, Math.min(365, Math.floor(member.folgaOffset || 0)));
    }

    // Resolve effective record including auto-derived "Saindo de Serviço" so Sheets receives "SSV"
    const rec = resolveMemberRecordForDate(member.id, cur, records);
    const statuses = getRecordStatuses(rec);
    const isOffDay =
      !isEfetivoNotificationDay(parseDateKeyLocal(cur)) || Boolean(extraOffDayKeys?.has(cur));
    const resets = statuses.some((s) => doesStatusResetFolga(s, customStatuses));
    const isSaindoServico = !resets && statuses.includes('saindo_servico');

    let sheetCode = '';
    let isOffDayX = false;

    if (resets) {
      // ONLY Serviço (or custom resetsFolga tag) resets the folga counter back to 0
      counter = 0;
      hasSeenRealDutyAnchor = true;
      sheetCode = statusesToSheetCode(statuses, customStatuses);
    } else if (isSaindoServico) {
      // Saindo de Serviço is ALWAYS day 1 of folga after duty (even if previous day's Serviço wasn't logged)
      counter = 1;
      hasSeenRealDutyAnchor = true;
      sheetCode = statusesToSheetCode(statuses, customStatuses);
    } else {
      // Folga NEVER pauses or stops — continues counting through Expediente, Missão, Dispensa, Baixado, Férias, and off-days
      counter += 1;
      if (statuses.length > 0) {
        sheetCode = statusesToSheetCode(statuses, customStatuses);
      } else if (isOffDay) {
        isOffDayX = true;
        sheetCode = 'X';
      } else {
        sheetCode = String(counter);
      }
    }

    if (targetSet.has(cur)) {
      result[cur] = {
        folgaCount: counter,
        isOffDayX,
        sheetCode,
      };
    }

    cur = addDaysToKey(cur, 1);
  }

  return result;
}


