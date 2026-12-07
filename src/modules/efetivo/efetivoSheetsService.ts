import { googleWorkspaceApiFetch } from '../agenda/googleCalendarService';
import {
  EfetivoCustomStatus,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  EfetivoStatus,
  EfetivoStatusColorKey,
  computeMemberFolgaMap,
  doesAccountMatchMember,
  doesStatusResetFolga,
  formatEfetivoMemberLabel,
  formatLocalDateKey,
  getMonthDateKeys,
  getRecordStatuses,
  isBrazilianHolidayDate,
  isEfetivoNotificationDay,
  isWeekendDateKey,
  normalizeMatchText,
  parseDateKeyLocal,
  resolveExplicitMemberRecordForDate,
  resolveMemberRecordForDate,
} from './efetivoTypes';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface GoogleSheetTabInfo {
  sheetId: number;
  title: string;
  frozenRowCount?: number;
  frozenColumnCount?: number;
}

export interface GoogleSpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  tabs: GoogleSheetTabInfo[];
}

export interface ParsedSheetDayColumn {
  colIndex: number; // 0-based (1 = B, 2 = C, ...)
  colLetter: string;
  day: number;
  dateKey: string;
}

export interface ParsedSheetMemberRow {
  rowIndex: number; // 1-based Google Sheets row number
  rawName: string;
  cellsByDate: Record<string, string>;
  statusesByDate: Record<string, EfetivoStatus[]>;
  inferredFolgaOffset?: number;
  inferredFolgaOffsetDate?: string;
}

export interface ParsedEscalaSheet {
  year: number;
  month: number;
  daysHeaderRowIndex: number; // 1-based
  dayColumns: ParsedSheetDayColumn[];
  /** Workday dates where every member in the spreadsheet has "X" (local holiday / sem expediente). */
  extraOffDayDateKeys: string[];
  memberRows: ParsedSheetMemberRow[];
  lastRowIndex: number; // 1-based
}

export interface SyncPullRecordAction {
  memberId: EfetivoMemberId;
  memberName: string;
  dateKey: string;
  status: EfetivoStatus;
  secondaryStatuses?: EfetivoStatus[];
  detail: string;
}

export interface SyncPullFolgaOffsetAction {
  memberId: EfetivoMemberId;
  memberName: string;
  folgaOffset: number;
  folgaOffsetDate: string;
}

export interface SyncSheetRowWrite {
  rowIndex: number; // 1-based
  range: string;
  memberId: EfetivoMemberId;
  memberName: string;
  isNewRow: boolean;
  changedCells: number;
  values: string[];
}

export interface SyncCellChangePreview {
  memberId: EfetivoMemberId;
  memberName: string;
  dateKey: string;
  prevVal: string;
  nextVal: string;
}

export interface EscalaSyncPlan {
  year: number;
  month: number;
  tabName: string;
  dayColumns: ParsedSheetDayColumn[];
  newMembersForSiscom: Array<{ rawName: string; cleanName: string; row: ParsedSheetMemberRow }>;
  newMembersForSheet: EfetivoMember[];
  recordsToPullToSiscom: SyncPullRecordAction[];
  folgaOffsetsToPull: SyncPullFolgaOffsetAction[];
  sheetRowWrites: SyncSheetRowWrite[];
  cellChangePreviews: SyncCellChangePreview[];
  totalSheetCellsToWrite: number;
}

interface SheetsRgbColor {
  red: number;
  green: number;
  blue: number;
}

export interface SheetLegendItem {
  code: string;
  label: string;
  description: string;
  bgHex: string;
  fgHex: string;
  bg: SheetsRgbColor;
  fg: SheetsRgbColor;
}

function hexToRgbColor(hex: string): SheetsRgbColor {
  const clean = hex.replace('#', '').trim();
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return {
    red: Number((r / 255).toFixed(4)),
    green: Number((g / 255).toFixed(4)),
    blue: Number((b / 255).toFixed(4)),
  };
}

const SHEET_COLOR_BY_KEY: Record<EfetivoStatusColorKey, { bgHex: string; fgHex: string }> = {
  emerald: { bgHex: '#D1FAE5', fgHex: '#065F46' },
  gold: { bgHex: '#FEF3C7', fgHex: '#92400E' },
  orange: { bgHex: '#FFEDD5', fgHex: '#9A3412' },
  sky: { bgHex: '#E0F2FE', fgHex: '#075985' },
  violet: { bgHex: '#EDE9FE', fgHex: '#5B21B6' },
  rose: { bgHex: '#FFE4E6', fgHex: '#9F1239' },
  cyan: { bgHex: '#CFFAFE', fgHex: '#155E75' },
  indigo: { bgHex: '#E0E7FF', fgHex: '#3730A3' },
  blue: { bgHex: '#DBEAFE', fgHex: '#1E40AF' },
  teal: { bgHex: '#CCFBF1', fgHex: '#115E59' },
  amber: { bgHex: '#FEF9C3', fgHex: '#854D0E' },
  slate: { bgHex: '#E2E8F0', fgHex: '#334155' },
};

export function buildSiscomSheetLegendItems(
  customStatuses?: readonly EfetivoCustomStatus[]
): SheetLegendItem[] {
  const mk = (
    code: string,
    label: string,
    description: string,
    bgHex: string,
    fgHex: string
  ): SheetLegendItem => ({
    code,
    label,
    description,
    bgHex,
    fgHex,
    bg: hexToRgbColor(bgHex),
    fg: hexToRgbColor(fgHex),
  });

  const items: SheetLegendItem[] = [
    mk(
      'EXPD.',
      'Pronto / Expediente',
      'Militar pronto no expediente (a contagem de folga de serviço continua normalmente)',
      '#D1FAE5',
      '#065F46'
    ),
    mk(
      'SV',
      'Serviço',
      'Militar escalado de serviço — zera a contagem de folga neste dia (detalhe salvo no SISCOM)',
      '#FEF3C7',
      '#92400E'
    ),
    mk(
      'SSV',
      'Saindo de Serviço',
      'Saindo de serviço (automático no dia seguinte ao serviço — folga reinicia em 1)',
      '#FFEDD5',
      '#9A3412'
    ),
    mk('DISP.', 'Dispensado', 'Militar dispensado do expediente (folga de serviço continua)', '#E0F2FE', '#075985'),
    mk(
      'MISSÃO',
      'Missão',
      'Em missão externa ou interna (detalhe salvo no SISCOM — folga de serviço continua)',
      '#EDE9FE',
      '#5B21B6'
    ),
    mk('BAIXADO', 'Baixado', 'Afastado por motivo médico / baixado', '#FFE4E6', '#9F1239'),
    mk('FÉRIAS', 'Férias', 'Em gozo de férias regulamentares', '#CFFAFE', '#155E75'),
    mk(
      'SSV + EXPD.',
      'Situações combinadas',
      'Mais de uma situação no mesmo dia separadas por "+" (ex.: SSV + EXPD., SSV + MISSÃO)',
      '#E0E7FF',
      '#3730A3'
    ),
    mk(
      'X (FDS)',
      'Fim de semana / Feriado',
      'Sábado, domingo ou feriado sem serviço individual (folga de serviço continua)',
      '#E2E8F0',
      '#475569'
    ),
    mk(
      '1, 2, 3...',
      'Contagem de Folga',
      'Dias corridos desde o último Serviço — só zera ao tirar Serviço (não para em Expediente ou Missão)',
      '#F8FAFC',
      '#334155'
    ),
  ];

  for (const custom of customStatuses || []) {
    const palette = SHEET_COLOR_BY_KEY[custom.color] || SHEET_COLOR_BY_KEY.slate;
    const code = (custom.shortLabel || custom.label).trim().toUpperCase();
    items.push(
      mk(
        code,
        custom.label,
        custom.resetsFolga
          ? 'Etiqueta personalizada do SISCOM (zera a contagem de folga)'
          : 'Etiqueta personalizada do SISCOM',
        palette.bgHex,
        palette.fgHex
      )
    );
  }

  return items;
}

const WEEKDAY_NAMES_PT: Record<string, number> = {
  DOMINGO: 0,
  DOM: 0,
  SEGUNDA: 1,
  'SEGUNDA-FEIRA': 1,
  SEG: 1,
  TERCA: 2,
  'TERCA-FEIRA': 2,
  TER: 2,
  QUARTA: 3,
  'QUARTA-FEIRA': 3,
  QUA: 3,
  QUINTA: 4,
  'QUINTA-FEIRA': 4,
  QUI: 4,
  SEXTA: 5,
  'SEXTA-FEIRA': 5,
  SEX: 5,
  SABADO: 6,
  SAB: 6,
};

const WEEKDAY_FULL_UPPER = [
  'DOMINGO',
  'SEGUNDA',
  'TERÇA',
  'QUARTA',
  'QUINTA',
  'SEXTA',
  'SÁBADO',
];

const RESERVED_ROW_LABELS = new Set([
  'dias',
  'dia',
  'baixado',
  'ferias',
  'expediente',
  'expd',
  'disp',
  'dispensado',
  'ssv',
  'missao',
  'nomes',
  'nome',
  'legenda',
  'legenda de cores',
  'codigo',
  'significado',
  'militar',
  'militares',
  'obs',
  'observacao',
  'observacoes',
  'servico',
  'adm',
  'folga',
  'total',
  'x',
  'x fds',
  'ssv expd',
  '1 2 3',
]);

export function columnIndexToLetter(zeroBasedIndex: number): string {
  let n = zeroBasedIndex + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

/**
 * Extracts a Google Sheets spreadsheet ID from either a full URL or raw ID.
 */
export function extractSpreadsheetId(rawInput: string): string {
  const clean = rawInput.trim();
  if (!clean) return '';
  const urlMatch = clean.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,120})/);
  if (urlMatch) return urlMatch[1];
  const idParamMatch = clean.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/);
  if (idParamMatch) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{15,120}$/.test(clean)) return clean;
  return '';
}

function quoteSheetTabName(tabName: string): string {
  return `'${tabName.replace(/'/g, "''")}'`;
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string
): Promise<GoogleSpreadsheetMetadata> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) {
    throw new Error('Informe um link ou ID válido da planilha do Google Sheets.');
  }
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(
    cleanId
  )}?fields=properties.title,sheets(properties(sheetId,title,gridProperties(frozenRowCount,frozenColumnCount)))`;

  const data = await googleWorkspaceApiFetch<{
    spreadsheetId?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: {
          frozenRowCount?: number;
          frozenColumnCount?: number;
        };
      };
    }>;
  }>(url);

  const tabs: GoogleSheetTabInfo[] = (data.sheets || [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || '',
      frozenRowCount: s.properties?.gridProperties?.frozenRowCount ?? 0,
      frozenColumnCount: s.properties?.gridProperties?.frozenColumnCount ?? 0,
    }))
    .filter((t) => Boolean(t.title));

  return {
    spreadsheetId: data.spreadsheetId || cleanId,
    title: data.properties?.title || 'Planilha de Escala',
    tabs,
  };
}

export async function readEscalaSheetValues(
  spreadsheetId: string,
  tabName: string
): Promise<string[][]> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId || !tabName.trim()) {
    throw new Error('Planilha ou aba inválida.');
  }
  const range = `${quoteSheetTabName(tabName)}!A1:AZ120`;
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(
    range
  )}?valueRenderOption=FORMATTED_VALUE`;

  const data = await googleWorkspaceApiFetch<{ values?: unknown[][] }>(url);
  if (!Array.isArray(data.values)) return [];
  return data.values.map((row) =>
    Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : []
  );
}

/**
 * Simple RFC-4180 CSV parser for local CSV import/testing of ESCALA sheets.
 */
export function parseCsvToGrid(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"' && csvText[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      // skip CR
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function parseSingleSheetTokenToStatus(
  token: string,
  options?: {
    isWorkday?: boolean;
    isColumnAllOffDay?: boolean;
    isCombinedCell?: boolean;
    customStatuses?: readonly EfetivoCustomStatus[];
  }
): EfetivoStatus | null {
  const clean = token.trim();
  if (!clean) return null;
  const upper = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ');

  if (/^\d+$/.test(upper)) return null;

  if (upper === 'X') {
    if (options?.isCombinedCell || (options?.isWorkday && !options?.isColumnAllOffDay)) {
      return 'servico';
    }
    return null;
  }

  if (
    upper === 'EXPD.' ||
    upper === 'EXPD' ||
    upper.startsWith('EXPED') ||
    upper === 'PRONTO' ||
    upper === 'P'
  ) {
    return 'pronto';
  }
  if (upper === 'DISP.' || upper === 'DISP' || upper === 'DISPENSADO') {
    return 'dispensado';
  }
  if (upper === 'SV' || upper === 'SV.' || upper === 'SERVICO' || upper === 'SERV' || upper === 'SERV.') {
    return 'servico';
  }
  if (upper === 'SSV' || upper === 'SSV.' || upper.startsWith('SAINDO')) {
    return 'saindo_servico';
  }
  if (upper === 'BAIXADO' || upper === 'BX' || upper === 'BAIXA') {
    return 'baixado';
  }
  if (upper === 'FERIAS' || upper === 'FER' || upper === 'FER.') {
    return 'ferias';
  }
  if (upper === 'MISSAO' || upper === 'MIS' || upper === 'MIS.') {
    return 'missao';
  }

  if (options?.customStatuses && options.customStatuses.length > 0) {
    for (const custom of options.customStatuses) {
      const normShort = custom.shortLabel
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .trim();
      const normLabel = custom.label
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toUpperCase()
        .trim();
      if (upper === normShort || upper === normLabel) {
        return custom.value;
      }
    }
  }

  return null;
}

/**
 * Parses a spreadsheet cell (single or combined with "+", "/", "&") into one or more EfetivoStatus values:
 * - EXPD. / EXPD / PRONTO -> 'pronto'
 * - DISP. / DISP / DISPENSADO -> 'dispensado'
 * - X (individual workday) / SV / SERVIÇO -> 'servico'
 * - SSV / SAINDO -> 'saindo_servico'
 * - MISSÃO -> 'missao'
 * - BAIXADO -> 'baixado'
 * - FÉRIAS -> 'ferias'
 * - Combined e.g. "SSV + EXPD." -> ['saindo_servico', 'pronto']
 */
export function parseSheetCellToStatuses(
  rawCell: string,
  options?: {
    isWorkday?: boolean;
    isColumnAllOffDay?: boolean;
    customStatuses?: readonly EfetivoCustomStatus[];
  }
): EfetivoStatus[] {
  const clean = rawCell.trim();
  if (!clean) return [];
  const parts = clean
    .split(/[+/&]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const isCombinedCell = parts.length > 1;
  const out: EfetivoStatus[] = [];

  for (const part of parts) {
    const parsed = parseSingleSheetTokenToStatus(part, {
      ...options,
      isCombinedCell,
    });
    if (parsed && !out.includes(parsed)) {
      out.push(parsed);
    }
  }

  return out.slice(0, 5);
}

export function parseSheetCellToStatus(
  rawCell: string,
  options?: {
    isWorkday?: boolean;
    isColumnAllOffDay?: boolean;
    customStatuses?: readonly EfetivoCustomStatus[];
  }
): EfetivoStatus | null {
  return parseSheetCellToStatuses(rawCell, options)[0] ?? null;
}

function isLegendStartRow(rawColA: string): boolean {
  const norm = normalizeMatchText(rawColA).replace(/[^a-z0-9\s]/g, '').trim();
  return norm === 'legenda' || norm.startsWith('legenda ');
}

function isReservedLegendRow(rawColA: string): boolean {
  const norm = normalizeMatchText(rawColA).replace(/[^a-z0-9\s]/g, '').trim();
  if (!norm) return true;
  if (RESERVED_ROW_LABELS.has(norm)) return true;
  if (
    norm.startsWith('nomes') ||
    norm.startsWith('dias') ||
    norm.startsWith('escala') ||
    norm.startsWith('siscom') ||
    norm.startsWith('pronto da secao') ||
    norm.startsWith('legenda')
  ) {
    return true;
  }
  return false;
}

function toTitleCaseWarName(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lowercaseWords = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
  return clean
    .split(' ')
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && lowercaseWords.has(lower)) return lower;
      if (/^[a-z]\.$/i.test(word)) return word.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

function inferYearMonthFromWeekdays(
  dayHeaderPairs: Array<{ day: number; weekday?: number }>,
  fallbackYear: number,
  fallbackMonth: number
): { year: number; month: number } {
  const withWeekdays = dayHeaderPairs.filter(
    (p): p is { day: number; weekday: number } => typeof p.weekday === 'number'
  );
  if (withWeekdays.length < 3) {
    return { year: fallbackYear, month: fallbackMonth };
  }

  const checkMatch = (y: number, m: number): boolean => {
    const daysInMonth = new Date(y, m, 0).getDate();
    for (const pair of withWeekdays.slice(0, 7)) {
      if (pair.day > daysInMonth) return false;
      const dow = new Date(y, m - 1, pair.day, 12, 0, 0).getDay();
      if (dow !== pair.weekday) return false;
    }
    return true;
  };

  if (checkMatch(fallbackYear, fallbackMonth)) {
    return { year: fallbackYear, month: fallbackMonth };
  }

  for (let delta = 1; delta <= 6; delta++) {
    for (const sign of [1, -1]) {
      const dt = new Date(fallbackYear, fallbackMonth - 1 + delta * sign, 1, 12, 0, 0);
      const y = dt.getFullYear();
      const m = dt.getMonth() + 1;
      if (checkMatch(y, m)) return { year: y, month: m };
    }
  }

  return { year: fallbackYear, month: fallbackMonth };
}

/**
 * Parses an "ESCALA / PRONTO DA SEÇÃO" grid (from Google Sheets or CSV).
 */
export function parseEscalaGrid(
  grid: string[][],
  fallbackYear: number,
  fallbackMonth: number,
  customStatuses?: readonly EfetivoCustomStatus[]
): ParsedEscalaSheet {
  // 1. Find the row containing the day numbers (typically row 1 or 2: "DIAS, 1, 2, 3, ...")
  let daysRowIdx0 = -1;
  for (let r = 0; r < Math.min(grid.length, 10); r++) {
    const row = grid[r] || [];
    let numericCount = 0;
    for (let c = 1; c < row.length; c++) {
      const val = (row[c] || '').trim();
      if (/^\d{1,2}$/.test(val)) {
        const num = parseInt(val, 10);
        if (num >= 1 && num <= 31) numericCount++;
      }
    }
    if (numericCount >= 5) {
      daysRowIdx0 = r;
      break;
    }
  }

  if (daysRowIdx0 < 0) {
    throw new Error(
      'Não foi possível encontrar a linha de DIAS (números de 1 a 31) nesta aba da planilha.'
    );
  }

  const daysRow = grid[daysRowIdx0] || [];
  const weekdayRow = grid[daysRowIdx0 + 1] || [];

  const rawDayCols: Array<{ colIndex: number; day: number; weekday?: number }> = [];
  for (let c = 1; c < daysRow.length; c++) {
    const raw = (daysRow[c] || '').trim();
    if (!/^\d{1,2}$/.test(raw)) continue;
    const day = parseInt(raw, 10);
    if (day < 1 || day > 31) continue;
    const wdRaw = (weekdayRow[c] || '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();
    rawDayCols.push({
      colIndex: c,
      day,
      weekday: WEEKDAY_NAMES_PT[wdRaw],
    });
  }

  const { year, month } = inferYearMonthFromWeekdays(rawDayCols, fallbackYear, fallbackMonth);
  const mm = String(month).padStart(2, '0');
  const maxDayInMonth = new Date(year, month, 0).getDate();

  const dayColumns: ParsedSheetDayColumn[] = rawDayCols
    .filter((d) => d.day <= maxDayInMonth)
    .map((d) => ({
      colIndex: d.colIndex,
      colLetter: columnIndexToLetter(d.colIndex),
      day: d.day,
      dateKey: `${year}-${mm}-${String(d.day).padStart(2, '0')}`,
    }));

  // 2. Collect raw roster rows below the header/weekday rows, stopping before LEGENDA DE CORES
  const rawRosterRows: Array<{ rowIdx0: number; rawName: string; row: string[] }> = [];
  let legendRowIdx0 = -1;
  for (let r = daysRowIdx0 + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const rawName = (row[0] || '').trim();
    if (rawName && isLegendStartRow(rawName)) {
      legendRowIdx0 = r;
      break;
    }
    if (!rawName || isReservedLegendRow(rawName)) continue;
    rawRosterRows.push({ rowIdx0: r, rawName, row });
  }

  // 3. Detect workday columns where every populated member has "X" (local holiday / sem expediente)
  const extraOffDaySet = new Set<string>();
  const workdayByDate = new Map<string, boolean>();
  for (const col of dayColumns) {
    const isWorkday = isEfetivoNotificationDay(parseDateKeyLocal(col.dateKey));
    workdayByDate.set(col.dateKey, isWorkday);
    if (!isWorkday || rawRosterRows.length < 3) continue;

    let nonEmpty = 0;
    let xCount = 0;
    for (const item of rawRosterRows) {
      const cellVal = (item.row[col.colIndex] || '').trim().toUpperCase();
      if (!cellVal) continue;
      nonEmpty++;
      if (cellVal === 'X') xCount++;
    }
    if (nonEmpty >= 3 && xCount === nonEmpty) {
      extraOffDaySet.add(col.dateKey);
    }
  }

  // 4. Parse member statuses (supporting multi-status cells) and infer baseline folga offsets
  const memberRows: ParsedSheetMemberRow[] = [];
  for (const { rowIdx0, rawName, row } of rawRosterRows) {
    const cellsByDate: Record<string, string> = {};
    const statusesByDate: Record<string, EfetivoStatus[]> = {};
    let inferredFolgaOffset: number | undefined;
    let inferredFolgaOffsetDate: string | undefined;
    let sawDutyBeforeNumber = false;

    for (const col of dayColumns) {
      const cellVal = (row[col.colIndex] || '').trim();
      cellsByDate[col.dateKey] = cellVal;

      const isWorkday = Boolean(workdayByDate.get(col.dateKey));
      const parsedStatuses = parseSheetCellToStatuses(cellVal, {
        isWorkday,
        isColumnAllOffDay: extraOffDaySet.has(col.dateKey),
        customStatuses,
      });

      if (parsedStatuses.length > 0) {
        statusesByDate[col.dateKey] = parsedStatuses;
        if (
          parsedStatuses.some(
            (s) => doesStatusResetFolga(s, customStatuses) || s === 'saindo_servico'
          )
        ) {
          sawDutyBeforeNumber = true;
        }
      } else if (
        !sawDutyBeforeNumber &&
        inferredFolgaOffset === undefined &&
        /^\d+$/.test(cellVal)
      ) {
        const num = parseInt(cellVal, 10);
        if (num >= 1 && num <= 365) {
          inferredFolgaOffset = Math.max(0, num - 1);
          inferredFolgaOffsetDate = col.dateKey;
        }
      }
    }

    memberRows.push({
      rowIndex: rowIdx0 + 1, // 1-based for Sheets A1 notation
      rawName,
      cellsByDate,
      statusesByDate,
      inferredFolgaOffset,
      inferredFolgaOffsetDate,
    });
  }

  const lastRosterRowIndex =
    memberRows.length > 0
      ? memberRows[memberRows.length - 1].rowIndex
      : Math.max(daysRowIdx0 + 2, 3);

  return {
    year,
    month,
    daysHeaderRowIndex: daysRowIdx0 + 1,
    dayColumns,
    extraOffDayDateKeys: Array.from(extraOffDaySet),
    memberRows,
    lastRowIndex: legendRowIdx0 > 0 ? lastRosterRowIndex : Math.max(grid.length, lastRosterRowIndex),
  };
}

export function matchSheetNameToMember(
  rawSheetName: string,
  members: EfetivoMember[]
): EfetivoMember | null {
  const normRaw = normalizeMatchText(rawSheetName);
  if (!normRaw) return null;

  for (const m of members) {
    if (normalizeMatchText(m.name) === normRaw) return m;
    if (normalizeMatchText(formatEfetivoMemberLabel(m)) === normRaw) return m;
  }
  for (const m of members) {
    if (doesAccountMatchMember({ displayName: rawSheetName, username: rawSheetName }, m)) {
      return m;
    }
  }
  return null;
}

function areStatusSetsEqual(a: readonly EfetivoStatus[], b: readonly EfetivoStatus[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((s) => setA.has(s));
}

/**
 * Builds a complete preview plan for syncing SISCOM <-> Google Sheets.
 * Used to present the mandatory confirmation dialog before mutating Google Sheets.
 */
export function buildEscalaSyncPlan(params: {
  parsed: ParsedEscalaSheet;
  tabName: string;
  members: EfetivoMember[];
  records: EfetivoRecord[];
  includePullFromSheet: boolean;
  customStatuses?: readonly EfetivoCustomStatus[];
}): EscalaSyncPlan {
  const { parsed, tabName, members, records, includePullFromSheet, customStatuses } = params;
  const dateKeys = parsed.dayColumns.map((c) => c.dateKey);
  const extraOffDaySet = new Set(parsed.extraOffDayDateKeys || []);

  const matchedMemberIds = new Set<string>();
  const rowByMemberId = new Map<string, ParsedSheetMemberRow>();
  const newMembersForSiscom: EscalaSyncPlan['newMembersForSiscom'] = [];

  for (const row of parsed.memberRows) {
    const matched = matchSheetNameToMember(row.rawName, members);
    if (matched) {
      matchedMemberIds.add(matched.id);
      rowByMemberId.set(matched.id, row);
    } else {
      newMembersForSiscom.push({
        rawName: row.rawName,
        cleanName: toTitleCaseWarName(row.rawName),
        row,
      });
    }
  }

  const newMembersForSheet = members.filter((m) => !matchedMemberIds.has(m.id));

  const recordsToPullToSiscom: SyncPullRecordAction[] = [];
  const folgaOffsetsToPull: SyncPullFolgaOffsetAction[] = [];

  const mergedRecords: EfetivoRecord[] = [...records];
  const mergedOffsets = new Map<string, { folgaOffset: number; folgaOffsetDate: string }>();

  if (includePullFromSheet) {
    for (const m of members) {
      const sheetRow = rowByMemberId.get(m.id);
      if (!sheetRow) continue;

      const hasEarlierDutyInSiscom =
        Boolean(sheetRow.inferredFolgaOffsetDate) &&
        records.some(
          (r) =>
            !r.isAutoDerived &&
            r.memberId === m.id &&
            r.startDate <= sheetRow.inferredFolgaOffsetDate! &&
            (getRecordStatuses(r).some((s) => doesStatusResetFolga(s, customStatuses)) ||
              getRecordStatuses(r).includes('saindo_servico'))
        );

      if (
        !hasEarlierDutyInSiscom &&
        typeof sheetRow.inferredFolgaOffset === 'number' &&
        sheetRow.inferredFolgaOffsetDate &&
        (m.folgaOffset !== sheetRow.inferredFolgaOffset ||
          m.folgaOffsetDate !== sheetRow.inferredFolgaOffsetDate)
      ) {
        folgaOffsetsToPull.push({
          memberId: m.id,
          memberName: m.name,
          folgaOffset: sheetRow.inferredFolgaOffset,
          folgaOffsetDate: sheetRow.inferredFolgaOffsetDate,
        });
        mergedOffsets.set(m.id, {
          folgaOffset: sheetRow.inferredFolgaOffset,
          folgaOffsetDate: sheetRow.inferredFolgaOffsetDate,
        });
      }

      for (const dk of dateKeys) {
        const sheetStatuses = sheetRow.statusesByDate[dk];
        if (!sheetStatuses || sheetStatuses.length === 0) continue;

        // Compare against effective SISCOM record (including auto-derived SSV!) so auto SSV isn't redundantly duplicated
        const effectiveSiscomRec = resolveMemberRecordForDate(m.id, dk, mergedRecords);
        const explicitSiscomRec = resolveExplicitMemberRecordForDate(m.id, dk, records);
        const effectiveStatuses = getRecordStatuses(effectiveSiscomRec);

        if (areStatusSetsEqual(effectiveStatuses, sheetStatuses)) {
          continue;
        }

        const primaryStatus = sheetStatuses[0];
        const secondaryStatuses = sheetStatuses.slice(1);
        const existingDetail = explicitSiscomRec?.detail || '';
        const detail =
          existingDetail ||
          (sheetStatuses.includes('servico')
            ? 'Serviço (Planilha)'
            : sheetStatuses.includes('missao')
            ? 'Missão (Planilha)'
            : '');

        recordsToPullToSiscom.push({
          memberId: m.id,
          memberName: m.name,
          dateKey: dk,
          status: primaryStatus,
          ...(secondaryStatuses.length > 0 ? { secondaryStatuses } : {}),
          detail,
        });
        mergedRecords.push({
          id: `virtual_pull_${m.id}_${dk}`,
          memberId: m.id,
          status: primaryStatus,
          ...(secondaryStatuses.length > 0 ? { secondaryStatuses } : {}),
          detail,
          startDate: dk,
          endDate: dk,
          sectionScope: 'siscom',
          createdByUid: 'sync',
          createdByName: 'Planilha',
          updatedByUid: 'sync',
          updatedByName: 'Planilha',
        });
      }
    }
  }

  const sheetRowWrites: SyncSheetRowWrite[] = [];
  const statusPreviews: SyncCellChangePreview[] = [];
  const numberPreviews: SyncCellChangePreview[] = [];
  const lastColIndex = parsed.dayColumns[parsed.dayColumns.length - 1]?.colIndex ?? 1;
  const lastColLetter = columnIndexToLetter(lastColIndex);

  let nextAppendRowIndex = Math.max(
    parsed.lastRowIndex + 1,
    parsed.memberRows.reduce((max, r) => Math.max(max, r.rowIndex), parsed.daysHeaderRowIndex + 1) +
      1
  );

  for (const m of members) {
    const existingRow = rowByMemberId.get(m.id);
    const effectiveMember: EfetivoMember = mergedOffsets.has(m.id)
      ? { ...m, ...mergedOffsets.get(m.id)! }
      : m;

    const folgaMap = computeMemberFolgaMap(
      effectiveMember,
      dateKeys,
      mergedRecords,
      customStatuses,
      extraOffDaySet
    );
    const rowValues: string[] = new Array(lastColIndex + 1).fill('');
    rowValues[0] = existingRow ? existingRow.rawName : formatEfetivoMemberLabel(m).toUpperCase();

    let changedCells = existingRow ? 0 : 1;

    for (const col of parsed.dayColumns) {
      const nextVal = folgaMap[col.dateKey]?.sheetCode ?? '';
      rowValues[col.colIndex] = nextVal;
      const prevVal = existingRow ? (existingRow.cellsByDate[col.dateKey] || '').trim() : '';
      if (prevVal.toUpperCase() !== nextVal.toUpperCase()) {
        changedCells++;
        const preview: SyncCellChangePreview = {
          memberId: m.id,
          memberName: m.name,
          dateKey: col.dateKey,
          prevVal: prevVal || '—',
          nextVal: nextVal || '—',
        };
        const isStatusToken = !/^\d+$/.test(nextVal) || !/^\d+$/.test(prevVal);
        if (isStatusToken) {
          statusPreviews.push(preview);
        } else {
          numberPreviews.push(preview);
        }
      }
    }

    if (changedCells > 0) {
      const targetRowIndex = existingRow ? existingRow.rowIndex : nextAppendRowIndex++;
      sheetRowWrites.push({
        rowIndex: targetRowIndex,
        range: `${quoteSheetTabName(tabName)}!A${targetRowIndex}:${lastColLetter}${targetRowIndex}`,
        memberId: m.id,
        memberName: m.name,
        isNewRow: !existingRow,
        changedCells,
        values: rowValues,
      });
    }
  }

  const totalSheetCellsToWrite = sheetRowWrites.reduce((sum, w) => sum + w.changedCells, 0);
  const cellChangePreviews = [...statusPreviews, ...numberPreviews].slice(0, 12);

  return {
    year: parsed.year,
    month: parsed.month,
    tabName,
    dayColumns: parsed.dayColumns,
    newMembersForSiscom,
    newMembersForSheet,
    recordsToPullToSiscom,
    folgaOffsetsToPull,
    sheetRowWrites,
    cellChangePreviews,
    totalSheetCellsToWrite,
  };
}

/**
 * Executes batch write of updated/appended rows to Google Sheets.
 * MUST ONLY be called AFTER explicit user confirmation.
 */
export async function applyPushToGoogleSheet(
  spreadsheetId: string,
  writes: SyncSheetRowWrite[]
): Promise<number> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId || writes.length === 0) return 0;

  const url = `${SHEETS_API_BASE}/${encodeURIComponent(cleanId)}/values:batchUpdate`;
  await googleWorkspaceApiFetch(url, {
    method: 'POST',
    body: JSON.stringify({
      valueInputOption: 'USER_ENTERED',
      data: writes.map((w) => ({
        range: w.range,
        majorDimension: 'ROWS',
        values: [w.values],
      })),
    }),
  });

  return writes.reduce((sum, w) => sum + w.changedCells, 0);
}

/**
 * Builds Google Sheets batchUpdate formatting & conditional formatting requests
 * for a SISCOM roster grid + color legend table.
 */
function buildSiscomSheetStylingRequests(params: {
  sheetId: number;
  totalDayCols: number;
  dateKeys: string[];
  bannerRowIndex0?: number;
  daysRowIndex0: number;
  weekdayRowIndex0: number;
  rosterStartRowIndex0: number;
  rosterEndRowIndex0Exclusive: number;
  legendStartRowIndex0: number;
  legendItems: SheetLegendItem[];
  customStatuses?: readonly EfetivoCustomStatus[];
  frozenColumnCount?: number;
}): unknown[] {
  const {
    sheetId,
    totalDayCols,
    dateKeys,
    bannerRowIndex0,
    daysRowIndex0,
    weekdayRowIndex0,
    rosterStartRowIndex0,
    rosterEndRowIndex0Exclusive,
    legendStartRowIndex0,
    legendItems,
    customStatuses,
    frozenColumnCount = 0,
  } = params;

  const totalCols = totalDayCols + 1; // Col A + day columns
  const requests: unknown[] = [];

  const forestDark = hexToRgbColor('#163325');
  const forestHeader = hexToRgbColor('#1F4633');
  const forestSubheader = hexToRgbColor('#2A5640');
  const goldLight = hexToRgbColor('#F6E6BF');
  const white = hexToRgbColor('#FFFFFF');
  const nameBg = hexToRgbColor('#F1F5F2');
  const nameFg = hexToRgbColor('#0F2319');
  const offHeaderBg = hexToRgbColor('#3B4B43');
  const borderGray = hexToRgbColor('#CBD5E1');
  const legendHeaderBg = hexToRgbColor('#1F4633');

  // 1. Optional institutional title banner on row 1 (never merge across frozen/unfrozen column boundary)
  if (typeof bannerRowIndex0 === 'number') {
    const bannerMergeStartCol = Math.max(1, frozenColumnCount);
    if (totalCols > bannerMergeStartCol + 1) {
      requests.push({
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: bannerRowIndex0,
            endRowIndex: bannerRowIndex0 + 1,
            startColumnIndex: bannerMergeStartCol,
            endColumnIndex: totalCols,
          },
          mergeType: 'MERGE_ALL',
        },
      });
    }
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: bannerRowIndex0,
          endRowIndex: bannerRowIndex0 + 1,
          startColumnIndex: 0,
          endColumnIndex: totalCols,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: forestDark,
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            textFormat: {
              foregroundColor: goldLight,
              bold: true,
              fontSize: 12,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
      },
    });
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: bannerRowIndex0,
          endIndex: bannerRowIndex0 + 1,
        },
        properties: { pixelSize: 34 },
        fields: 'pixelSize',
      },
    });
  }

  // 2. Days number header row
  requests.push({
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: daysRowIndex0,
        endRowIndex: daysRowIndex0 + 1,
        startColumnIndex: 0,
        endColumnIndex: totalCols,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: forestHeader,
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          textFormat: {
            foregroundColor: white,
            bold: true,
            fontSize: 10,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
    },
  });

  // 3. Weekday header row
  requests.push({
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: weekdayRowIndex0,
        endRowIndex: weekdayRowIndex0 + 1,
        startColumnIndex: 0,
        endColumnIndex: totalCols,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: forestSubheader,
          horizontalAlignment: 'CENTER',
          verticalAlignment: 'MIDDLE',
          textFormat: {
            foregroundColor: goldLight,
            bold: true,
            fontSize: 9,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
    },
  });

  // Highlight weekend/holiday header cells slightly darker
  for (let i = 0; i < dateKeys.length; i++) {
    const dk = dateKeys[i];
    const isOff = isWeekendDateKey(dk) || isBrazilianHolidayDate(parseDateKeyLocal(dk));
    if (isOff) {
      requests.push({
        repeatCell: {
          range: {
            sheetId,
            startRowIndex: daysRowIndex0,
            endRowIndex: weekdayRowIndex0 + 1,
            startColumnIndex: i + 1,
            endColumnIndex: i + 2,
          },
          cell: {
            userEnteredFormat: {
              backgroundColor: offHeaderBg,
            },
          },
          fields: 'userEnteredFormat.backgroundColor',
        },
      });
    }
  }

  // 4. Roster name column (Col A) styling
  if (rosterEndRowIndex0Exclusive > rosterStartRowIndex0) {
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: rosterStartRowIndex0,
          endRowIndex: rosterEndRowIndex0Exclusive,
          startColumnIndex: 0,
          endColumnIndex: 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: nameBg,
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            textFormat: {
              foregroundColor: nameFg,
              bold: true,
              fontSize: 10,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
      },
    });

    // 5. Roster data cells base alignment & font
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: rosterStartRowIndex0,
          endRowIndex: rosterEndRowIndex0Exclusive,
          startColumnIndex: 1,
          endColumnIndex: totalCols,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: hexToRgbColor('#F8FAFC'),
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            wrapStrategy: 'CLIP',
            textFormat: {
              foregroundColor: hexToRgbColor('#334155'),
              bold: false,
              fontSize: 9,
            },
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,wrapStrategy,textFormat)',
      },
    });

    // Row height for roster rows
    requests.push({
      updateDimensionProperties: {
        range: {
          sheetId,
          dimension: 'ROWS',
          startIndex: rosterStartRowIndex0,
          endIndex: rosterEndRowIndex0Exclusive,
        },
        properties: { pixelSize: 28 },
        fields: 'pixelSize',
      },
    });

    // Borders around entire roster table
    requests.push({
      updateBorders: {
        range: {
          sheetId,
          startRowIndex: daysRowIndex0,
          endRowIndex: rosterEndRowIndex0Exclusive,
          startColumnIndex: 0,
          endColumnIndex: totalCols,
        },
        top: { style: 'SOLID', color: forestDark },
        bottom: { style: 'SOLID', color: forestDark },
        left: { style: 'SOLID', color: forestDark },
        right: { style: 'SOLID', color: forestDark },
        innerHorizontal: { style: 'SOLID', color: borderGray },
        innerVertical: { style: 'SOLID', color: borderGray },
      },
    });

    // 6. Live Conditional Formatting Rules across roster grid (B{start}:lastCol{end})
    const dataGridRange = {
      sheetId,
      startRowIndex: rosterStartRowIndex0,
      endRowIndex: rosterEndRowIndex0Exclusive,
      startColumnIndex: 1,
      endColumnIndex: totalCols,
    };

    const addCondRule = (
      index: number,
      condition: Record<string, unknown>,
      bgHex: string,
      fgHex: string,
      bold = true,
      ranges: Array<Record<string, unknown>> = [dataGridRange]
    ) => {
      if (ranges.length === 0) return;
      requests.push({
        addConditionalFormatRule: {
          index,
          rule: {
            ranges,
            booleanRule: {
              condition,
              format: {
                backgroundColor: hexToRgbColor(bgHex),
                textFormat: {
                  foregroundColor: hexToRgbColor(fgHex),
                  bold,
                },
              },
            },
          },
        },
      });
    };

    let ruleIdx = 0;
    // Combined statuses containing "+" (e.g. SSV + EXPD., SSV + MISSÃO)
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: '+' }] },
      '#E0E7FF',
      '#3730A3'
    );
    // EXPD. (Pronto / Expediente)
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'EXPD' }] },
      '#D1FAE5',
      '#065F46'
    );
    // SSV (Saindo de Serviço) — evaluated before SV
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'SSV' }] },
      '#FFEDD5',
      '#9A3412'
    );
    // SV (Serviço — works on ANY day including Saturday, Sunday & holidays)
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_EQ', values: [{ userEnteredValue: 'SV' }] },
      '#FEF3C7',
      '#92400E'
    );
    // DISP. (Dispensado)
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'DISP' }] },
      '#E0F2FE',
      '#075985'
    );
    // MISSÃO
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'MISS' }] },
      '#EDE9FE',
      '#5B21B6'
    );
    // BAIXADO
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'BAIXADO' }] },
      '#FFE4E6',
      '#9F1239'
    );
    // FÉRIAS
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'FÉRIAS' }] },
      '#CFFAFE',
      '#155E75'
    );
    addCondRule(
      ruleIdx++,
      { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: 'FERIAS' }] },
      '#CFFAFE',
      '#155E75'
    );
    // Custom admin statuses
    for (const custom of customStatuses || []) {
      const palette = SHEET_COLOR_BY_KEY[custom.color] || SHEET_COLOR_BY_KEY.slate;
      const token = (custom.shortLabel || custom.label).trim().toUpperCase();
      if (token.length >= 2) {
        addCondRule(
          ruleIdx++,
          { type: 'TEXT_CONTAINS', values: [{ userEnteredValue: token }] },
          palette.bgHex,
          palette.fgHex
        );
      }
    }
    // Group workday vs weekend/holiday columns into contiguous GridRanges for locale-safe TEXT_EQ rules
    const buildColumnRanges = (targetOffDay: boolean): Array<Record<string, unknown>> => {
      const ranges: Array<Record<string, unknown>> = [];
      let runStart = -1;
      for (let i = 0; i < dateKeys.length; i++) {
        const dk = dateKeys[i];
        const isOff = isWeekendDateKey(dk) || isBrazilianHolidayDate(parseDateKeyLocal(dk));
        const colIdx = i + 1;
        if (isOff === targetOffDay) {
          if (runStart < 0) runStart = colIdx;
        } else if (runStart >= 0) {
          ranges.push({
            sheetId,
            startRowIndex: rosterStartRowIndex0,
            endRowIndex: rosterEndRowIndex0Exclusive,
            startColumnIndex: runStart,
            endColumnIndex: colIdx,
          });
          runStart = -1;
        }
      }
      if (runStart >= 0) {
        ranges.push({
          sheetId,
          startRowIndex: rosterStartRowIndex0,
          endRowIndex: rosterEndRowIndex0Exclusive,
          startColumnIndex: runStart,
          endColumnIndex: dateKeys.length + 1,
        });
      }
      return ranges;
    };

    const offDayRanges = buildColumnRanges(true);
    const workdayRanges = buildColumnRanges(false);

    // Weekend/Holiday X (Gray) vs Workday Serviço X (Gold) using locale-independent TEXT_EQ
    if (offDayRanges.length > 0) {
      addCondRule(
        ruleIdx++,
        { type: 'TEXT_EQ', values: [{ userEnteredValue: 'X' }] },
        '#E2E8F0',
        '#64748B',
        false,
        offDayRanges
      );
    }
    if (workdayRanges.length > 0) {
      addCondRule(
        ruleIdx++,
        { type: 'TEXT_EQ', values: [{ userEnteredValue: 'X' }] },
        '#FEF3C7',
        '#92400E',
        true,
        workdayRanges
      );
    }
  }

  // 7. Color Legend Table (LEGENDA DE CORES) below the roster
  const legendDescEndCol = Math.min(totalCols, 10);
  const canMergeLegendDesc = frozenColumnCount <= 2 && legendDescEndCol > 3;

  if (canMergeLegendDesc) {
    // Clear any prior partial merges in the legend description columns before applying clean row merges
    requests.push({
      unmergeCells: {
        range: {
          sheetId,
          startRowIndex: legendStartRowIndex0,
          endRowIndex: legendStartRowIndex0 + 1 + legendItems.length,
          startColumnIndex: 2,
          endColumnIndex: legendDescEndCol,
        },
      },
    });
    // Header row of legend
    requests.push({
      mergeCells: {
        range: {
          sheetId,
          startRowIndex: legendStartRowIndex0,
          endRowIndex: legendStartRowIndex0 + 1,
          startColumnIndex: 2,
          endColumnIndex: legendDescEndCol,
        },
        mergeType: 'MERGE_ALL',
      },
    });
  }
  requests.push({
    repeatCell: {
      range: {
        sheetId,
        startRowIndex: legendStartRowIndex0,
        endRowIndex: legendStartRowIndex0 + 1,
        startColumnIndex: 0,
        endColumnIndex: legendDescEndCol,
      },
      cell: {
        userEnteredFormat: {
          backgroundColor: legendHeaderBg,
          horizontalAlignment: 'LEFT',
          verticalAlignment: 'MIDDLE',
          textFormat: {
            foregroundColor: goldLight,
            bold: true,
            fontSize: 10,
          },
        },
      },
      fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
    },
  });

  // Individual legend rows with actual color swatch cells
  legendItems.forEach((item, idx) => {
    const r0 = legendStartRowIndex0 + 1 + idx;
    // Merge description across columns C..J (only when not crossing frozen column boundaries)
    if (canMergeLegendDesc) {
      requests.push({
        mergeCells: {
          range: {
            sheetId,
            startRowIndex: r0,
            endRowIndex: r0 + 1,
            startColumnIndex: 2,
            endColumnIndex: legendDescEndCol,
          },
          mergeType: 'MERGE_ALL',
        },
      });
    }
    // Col A: Status Label
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: r0,
          endRowIndex: r0 + 1,
          startColumnIndex: 0,
          endColumnIndex: 1,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: white,
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            textFormat: {
              foregroundColor: nameFg,
              bold: true,
              fontSize: 9,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
      },
    });
    // Col B: Colored Code Swatch
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: r0,
          endRowIndex: r0 + 1,
          startColumnIndex: 1,
          endColumnIndex: 2,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: item.bg,
            horizontalAlignment: 'CENTER',
            verticalAlignment: 'MIDDLE',
            textFormat: {
              foregroundColor: item.fg,
              bold: true,
              fontSize: 9,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
      },
    });
    // Col C..J: Description
    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: r0,
          endRowIndex: r0 + 1,
          startColumnIndex: 2,
          endColumnIndex: legendDescEndCol,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: white,
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
            textFormat: {
              foregroundColor: hexToRgbColor('#334155'),
              bold: false,
              fontSize: 9,
            },
          },
        },
        fields: 'userEnteredFormat(backgroundColor,horizontalAlignment,verticalAlignment,textFormat)',
      },
    });
  });

  // Borders around Legend block
  requests.push({
    updateBorders: {
      range: {
        sheetId,
        startRowIndex: legendStartRowIndex0,
        endRowIndex: legendStartRowIndex0 + 1 + legendItems.length,
        startColumnIndex: 0,
        endColumnIndex: legendDescEndCol,
      },
      top: { style: 'SOLID', color: forestDark },
      bottom: { style: 'SOLID', color: forestDark },
      left: { style: 'SOLID', color: forestDark },
      right: { style: 'SOLID', color: forestDark },
      innerHorizontal: { style: 'SOLID', color: borderGray },
      innerVertical: { style: 'SOLID', color: borderGray },
    },
  });

  // 8. Column widths (Col A = 195px, Day cols = 78px so combined "SSV + EXPD." fits cleanly)
  requests.push({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex: 0,
        endIndex: 1,
      },
      properties: { pixelSize: 195 },
      fields: 'pixelSize',
    },
  });
  requests.push({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex: 1,
        endIndex: totalCols,
      },
      properties: { pixelSize: 78 },
      fields: 'pixelSize',
    },
  });

  return requests;
}

/**
 * Creates a brand-new, fully formatted SISCOM Google Sheets spreadsheet with:
 * - Institutional title banner, day numbers & weekdays
 * - All active SISCOM members with statuses (EXPD., X, SSV, DISP., MISSÃO, BAIXADO, FÉRIAS, combined SSV + EXPD.) and folga counters
 * - Color Legend block (LEGENDA DE CORES) with color swatches below the roster
 * - Live Conditional Formatting rules so manual edits in Google Sheets automatically colorize
 * MUST ONLY be called AFTER explicit user confirmation.
 */
export async function createEscalaGoogleSpreadsheet(params: {
  title: string;
  year: number;
  month: number;
  members: EfetivoMember[];
  records: EfetivoRecord[];
  customStatuses?: readonly EfetivoCustomStatus[];
}): Promise<{
  spreadsheetId: string;
  spreadsheetUrl: string;
  tabName: string;
  sheetId: number;
  title: string;
}> {
  const monthInfo = getMonthDateKeys(
    `${params.year}-${String(params.month).padStart(2, '0')}-01`
  );
  const tabName = monthInfo.label.toUpperCase();
  const dateKeys = monthInfo.keys;
  const legendItems = buildSiscomSheetLegendItems(params.customStatuses);

  const row1Banner = ['SISCOM', `PRONTO DA SEÇÃO — ESCALA (${tabName})`];
  const row2Days = ['DIAS', ...dateKeys.map((dk) => String(parseInt(dk.slice(8, 10), 10)))];
  const row3Weekdays = [
    'MILITAR',
    ...dateKeys.map((dk) => WEEKDAY_FULL_UPPER[parseDateKeyLocal(dk).getDay()] || ''),
  ];

  const memberRows: string[][] = params.members.map((m) => {
    const folgaMap = computeMemberFolgaMap(m, dateKeys, params.records, params.customStatuses);
    return [
      formatEfetivoMemberLabel(m).toUpperCase(),
      ...dateKeys.map((dk) => folgaMap[dk]?.sheetCode ?? ''),
    ];
  });

  const spacerRow = [''];
  const legendHeaderRow = ['LEGENDA DE CORES', 'CÓDIGO', 'SIGNIFICADO NO SISCOM'];
  const legendRows = legendItems.map((item) => [item.label, item.code, item.description]);

  const allRows = [
    row1Banner,
    row2Days,
    row3Weekdays,
    ...memberRows,
    spacerRow,
    legendHeaderRow,
    ...legendRows,
  ];

  const finalTitle = params.title.trim() || `SISCOM PRONTO DA SEÇÃO - ${tabName}`;

  const created = await googleWorkspaceApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(SHEETS_API_BASE, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: finalTitle,
        locale: 'pt_BR',
      },
      sheets: [
        {
          properties: {
            title: tabName,
            gridProperties: {
              rowCount: Math.max(40, allRows.length + 10),
              columnCount: Math.max(dateKeys.length + 2, 12),
              frozenRowCount: 3,
              frozenColumnCount: 1,
            },
          },
        },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  const sheetId = created.sheets?.[0]?.properties?.sheetId ?? 0;
  const lastColLetter = columnIndexToLetter(Math.max(dateKeys.length, 9));
  const range = `${quoteSheetTabName(tabName)}!A1:${lastColLetter}${allRows.length}`;

  // 1. Write all values (banner, headers, members, spacer, legend)
  await googleWorkspaceApiFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(
      range
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({
        range,
        majorDimension: 'ROWS',
        values: allRows,
      }),
    }
  );

  // 2. Apply full SISCOM color formatting, borders, column widths, legend swatches, and live conditional formatting
  const rosterStartRowIndex0 = 3;
  const rosterEndRowIndex0Exclusive = 3 + memberRows.length;
  const legendStartRowIndex0 = rosterEndRowIndex0Exclusive + 1;

  const stylingRequests = buildSiscomSheetStylingRequests({
    sheetId,
    totalDayCols: dateKeys.length,
    dateKeys,
    bannerRowIndex0: 0,
    daysRowIndex0: 1,
    weekdayRowIndex0: 2,
    rosterStartRowIndex0,
    rosterEndRowIndex0Exclusive,
    legendStartRowIndex0,
    legendItems,
    customStatuses: params.customStatuses,
    frozenColumnCount: 1,
  });

  await googleWorkspaceApiFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    {
      method: 'POST',
      body: JSON.stringify({ requests: stylingRequests }),
    }
  );

  return {
    spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    tabName,
    sheetId,
    title: created.properties?.title || finalTitle,
  };
}

/**
 * Applies SISCOM conditional formatting colors and appends/updates the LEGENDA DE CORES block
 * on an already-linked Google Sheets tab.
 * MUST ONLY be called AFTER explicit user confirmation.
 */
export async function applySiscomColorsAndLegendToExistingSheet(params: {
  spreadsheetId: string;
  tabName: string;
  year: number;
  month: number;
  customStatuses?: readonly EfetivoCustomStatus[];
}): Promise<void> {
  const cleanId = extractSpreadsheetId(params.spreadsheetId);
  if (!cleanId || !params.tabName.trim()) {
    throw new Error('Planilha ou aba inválida.');
  }

  const meta = await fetchSpreadsheetMetadata(cleanId);
  const tab = meta.tabs.find((t) => t.title === params.tabName);
  if (!tab) {
    throw new Error(`Aba "${params.tabName}" não encontrada na planilha.`);
  }

  const grid = await readEscalaSheetValues(cleanId, params.tabName);
  const parsed = parseEscalaGrid(grid, params.year, params.month, params.customStatuses);
  const legendItems = buildSiscomSheetLegendItems(params.customStatuses);

  const daysRowIndex0 = parsed.daysHeaderRowIndex - 1;
  const weekdayRowIndex0 = daysRowIndex0 + 1;
  const rosterStartRowIndex0 =
    parsed.memberRows.length > 0 ? parsed.memberRows[0].rowIndex - 1 : weekdayRowIndex0 + 1;
  const rosterEndRowIndex0Exclusive =
    parsed.memberRows.length > 0
      ? parsed.memberRows[parsed.memberRows.length - 1].rowIndex
      : rosterStartRowIndex0;
  const legendStartRowIndex0 = rosterEndRowIndex0Exclusive + 1;

  const legendHeaderRow = ['LEGENDA DE CORES', 'CÓDIGO', 'SIGNIFICADO NO SISCOM'];
  const legendRows = legendItems.map((item) => [item.label, item.code, item.description]);
  const legendBlockValues = [legendHeaderRow, ...legendRows];

  const legendStartRow1 = legendStartRowIndex0 + 1;
  const legendEndRow1 = legendStartRow1 + legendBlockValues.length - 1;
  const legendRange = `${quoteSheetTabName(params.tabName)}!A${legendStartRow1}:C${legendEndRow1}`;

  await googleWorkspaceApiFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(
      legendRange
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      body: JSON.stringify({
        range: legendRange,
        majorDimension: 'ROWS',
        values: legendBlockValues,
      }),
    }
  );

  const stylingRequests = buildSiscomSheetStylingRequests({
    sheetId: tab.sheetId,
    totalDayCols: parsed.dayColumns.length,
    dateKeys: parsed.dayColumns.map((c) => c.dateKey),
    daysRowIndex0,
    weekdayRowIndex0,
    rosterStartRowIndex0,
    rosterEndRowIndex0Exclusive,
    legendStartRowIndex0,
    legendItems,
    customStatuses: params.customStatuses,
    frozenColumnCount: tab.frozenColumnCount ?? 0,
  });

  await googleWorkspaceApiFetch(`${SHEETS_API_BASE}/${encodeURIComponent(cleanId)}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ requests: stylingRequests }),
  });
}

export function getDefaultMonthYearForToday(todayKey?: string): { year: number; month: number } {
  const key = todayKey || formatLocalDateKey(new Date());
  const parts = key.split('-').map((n) => parseInt(n, 10));
  return {
    year: parts[0] || new Date().getFullYear(),
    month: parts[1] || new Date().getMonth() + 1,
  };
}
