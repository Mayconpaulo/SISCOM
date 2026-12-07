import { googleWorkspaceApiFetch } from '../agenda/googleCalendarService';
import {
  EfetivoCustomStatus,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  EfetivoStatus,
  computeMemberFolgaMap,
  doesAccountMatchMember,
  doesStatusResetFolga,
  formatLocalDateKey,
  getMonthDateKeys,
  isEfetivoNotificationDay,
  normalizeMatchText,
  parseDateKeyLocal,
  resolveExplicitMemberRecordForDate,
} from './efetivoTypes';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export interface GoogleSheetTabInfo {
  sheetId: number;
  title: string;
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
  statusesByDate: Record<string, EfetivoStatus>;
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
  'nomes',
  'nome',
  'legenda',
  'militar',
  'militares',
  'obs',
  'observacao',
  'observacoes',
  'servico',
  'adm',
  'folga',
  'total',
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
  )}?fields=properties.title,sheets(properties(sheetId,title))`;

  const data = await googleWorkspaceApiFetch<{
    spreadsheetId?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
  }>(url);

  const tabs: GoogleSheetTabInfo[] = (data.sheets || [])
    .map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title || '',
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
  const range = `${quoteSheetTabName(tabName)}!A1:AZ100`;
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

/**
 * Parses a spreadsheet cell token into an EfetivoStatus according to the section's
 * ESCALA MEIO EXPEDIENTE conventions:
 * - EXPD. / EXPD / PRONTO   -> 'pronto'
 * - ADM / DISP / DISPENSADO -> 'dispensado'
 * - X (on individual workday, not weekend/holiday) -> 'servico'
 * - SV / SERVICO            -> 'servico'
 * - BAIXADO / FERIAS / MISSAO / SSV -> corresponding built-in status
 * - Custom admin tag label/shortLabel -> corresponding custom status
 * - Plain numbers (1, 2, 3...) or weekend/holiday X -> null
 */
export function parseSheetCellToStatus(
  rawCell: string,
  options?: {
    isWorkday?: boolean;
    isColumnAllOffDay?: boolean;
    customStatuses?: readonly EfetivoCustomStatus[];
  }
): EfetivoStatus | null {
  const clean = rawCell.trim();
  if (!clean) return null;
  const upper = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ');

  if (/^\d+$/.test(upper)) return null;

  if (upper === 'X') {
    if (options?.isWorkday && !options?.isColumnAllOffDay) {
      return 'servico';
    }
    return null;
  }

  if (upper === 'EXPD.' || upper === 'EXPD' || upper.startsWith('EXPED') || upper === 'PRONTO' || upper === 'P') {
    return 'pronto';
  }
  if (upper === 'ADM' || upper === 'ADM.' || upper === 'DISPENSADO' || upper === 'DISP' || upper === 'DISP.') {
    return 'dispensado';
  }
  if (upper === 'SV' || upper === 'SERVICO' || upper === 'SERV' || upper === 'SERV.') return 'servico';
  if (upper === 'SSV' || upper.startsWith('SAINDO')) return 'saindo_servico';
  if (upper === 'BAIXADO' || upper === 'BX' || upper === 'BAIXA') return 'baixado';
  if (upper === 'FERIAS' || upper === 'FER' || upper === 'FER.') return 'ferias';
  if (upper === 'MISSAO' || upper === 'MIS' || upper === 'MIS.') return 'missao';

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

function isReservedLegendRow(rawColA: string): boolean {
  const norm = normalizeMatchText(rawColA).replace(/[^a-z0-9\s]/g, '').trim();
  if (!norm) return true;
  if (RESERVED_ROW_LABELS.has(norm)) return true;
  if (norm.startsWith('nomes') || norm.startsWith('dias') || norm.startsWith('escala')) {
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
      // Preserve initials like "G."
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

  // Prefer fallbackYear/fallbackMonth first
  if (checkMatch(fallbackYear, fallbackMonth)) {
    return { year: fallbackYear, month: fallbackMonth };
  }

  // Search nearby months (-6..+6 months from fallback)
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
 * Parses an "ESCALA MEIO EXPEDIENTE" grid (from Google Sheets or CSV).
 */
export function parseEscalaGrid(
  grid: string[][],
  fallbackYear: number,
  fallbackMonth: number,
  customStatuses?: readonly EfetivoCustomStatus[]
): ParsedEscalaSheet {
  // 1. Find the row containing the day numbers (typically row 1: "DIAS, 7, 8, 9, ...")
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

  // 2. Collect raw roster rows below the header/legend rows
  const rawRosterRows: Array<{ rowIdx0: number; rawName: string; row: string[] }> = [];
  for (let r = daysRowIdx0 + 1; r < grid.length; r++) {
    const row = grid[r] || [];
    const rawName = (row[0] || '').trim();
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

  // 4. Parse member statuses and infer baseline folga offsets
  const memberRows: ParsedSheetMemberRow[] = [];
  for (const { rowIdx0, rawName, row } of rawRosterRows) {
    const cellsByDate: Record<string, string> = {};
    const statusesByDate: Record<string, EfetivoStatus> = {};
    let inferredFolgaOffset: number | undefined;
    let inferredFolgaOffsetDate: string | undefined;
    let sawDutyBeforeNumber = false;

    for (const col of dayColumns) {
      const cellVal = (row[col.colIndex] || '').trim();
      cellsByDate[col.dateKey] = cellVal;

      const isWorkday = Boolean(workdayByDate.get(col.dateKey));
      const parsedStatus = parseSheetCellToStatus(cellVal, {
        isWorkday,
        isColumnAllOffDay: extraOffDaySet.has(col.dateKey),
        customStatuses,
      });

      if (parsedStatus) {
        statusesByDate[col.dateKey] = parsedStatus;
        if (doesStatusResetFolga(parsedStatus, customStatuses)) {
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

  return {
    year,
    month,
    daysHeaderRowIndex: daysRowIdx0 + 1,
    dayColumns,
    extraOffDayDateKeys: Array.from(extraOffDaySet),
    memberRows,
    lastRowIndex: Math.max(grid.length, daysRowIdx0 + 2),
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
  }
  for (const m of members) {
    if (doesAccountMatchMember({ displayName: rawSheetName, username: rawSheetName }, m)) {
      return m;
    }
  }
  return null;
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

  // Active SISCOM members missing from the spreadsheet -> will be appended as new rows
  const newMembersForSheet = members.filter((m) => !matchedMemberIds.has(m.id));

  const recordsToPullToSiscom: SyncPullRecordAction[] = [];
  const folgaOffsetsToPull: SyncPullFolgaOffsetAction[] = [];

  // Simulated records list (combining existing SISCOM + pulled sheet changes) so the push preview reflects the final merged state
  const mergedRecords: EfetivoRecord[] = [...records];
  const mergedOffsets = new Map<string, { folgaOffset: number; folgaOffsetDate: string }>();

  if (includePullFromSheet) {
    for (const m of members) {
      const sheetRow = rowByMemberId.get(m.id);
      if (!sheetRow) continue;

      if (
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
        const sheetStatus = sheetRow.statusesByDate[dk];
        if (!sheetStatus) continue;
        const siscomRec = resolveExplicitMemberRecordForDate(m.id, dk, records);

        // Preserve existing SISCOM service detail when both already indicate 'servico'
        if (siscomRec && siscomRec.status === sheetStatus) {
          continue;
        }

        const detail =
          sheetStatus === 'servico'
            ? 'Serviço (Planilha)'
            : sheetStatus === 'missao'
            ? 'Missão (Planilha)'
            : '';

        recordsToPullToSiscom.push({
          memberId: m.id,
          memberName: m.name,
          dateKey: dk,
          status: sheetStatus,
          detail,
        });
        // Add to virtual mergedRecords for accurate sheet push computation
        mergedRecords.push({
          id: `virtual_pull_${m.id}_${dk}`,
          memberId: m.id,
          status: sheetStatus,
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

  // Compute Google Sheets row writes (existing matched rows + newly appended SISCOM members)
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
    rowValues[0] = existingRow ? existingRow.rawName : m.name.toUpperCase();

    let changedCells = existingRow ? 0 : 1; // +1 for name cell on new row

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
 * Creates a brand-new Google Sheets spreadsheet matching the exact ESCALA MEIO EXPEDIENTE layout,
 * pre-filled with all active SISCOM members, statuses, weekends/holidays (X), and folga counters.
 * MUST ONLY be called AFTER explicit user confirmation.
 */
export async function createEscalaGoogleSpreadsheet(params: {
  title: string;
  year: number;
  month: number;
  members: EfetivoMember[];
  records: EfetivoRecord[];
  customStatuses?: readonly EfetivoCustomStatus[];
}): Promise<{ spreadsheetId: string; spreadsheetUrl: string; tabName: string; title: string }> {
  const monthInfo = getMonthDateKeys(
    `${params.year}-${String(params.month).padStart(2, '0')}-01`
  );
  const tabName = monthInfo.label.toUpperCase();
  const dateKeys = monthInfo.keys;

  const row1Days = ['DIAS', ...dateKeys.map((dk) => String(parseInt(dk.slice(8, 10), 10)))];
  const row2Weekdays = [
    'BAIXADO',
    ...dateKeys.map((dk) => WEEKDAY_FULL_UPPER[parseDateKeyLocal(dk).getDay()] || ''),
  ];
  const row3Ferias = ['FÉRIAS'];
  const row4Expediente = ['EXPEDIENTE'];
  const row5Nomes = ['NOMES⬇️⬇️'];
  const row6Spacer = [''];

  const memberRows: string[][] = params.members.map((m) => {
    const folgaMap = computeMemberFolgaMap(m, dateKeys, params.records, params.customStatuses);
    return [m.name.toUpperCase(), ...dateKeys.map((dk) => folgaMap[dk]?.sheetCode ?? '')];
  });

  const allRows = [
    row1Days,
    row2Weekdays,
    row3Ferias,
    row4Expediente,
    row5Nomes,
    row6Spacer,
    ...memberRows,
  ];

  const created = await googleWorkspaceApiFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
  }>(SHEETS_API_BASE, {
    method: 'POST',
    body: JSON.stringify({
      properties: {
        title: params.title.trim() || `ESCALA MEIO EXPEDIENTE - ${tabName}`,
      },
      sheets: [
        {
          properties: {
            title: tabName,
            gridProperties: {
              frozenRowCount: 2,
              frozenColumnCount: 1,
            },
          },
        },
      ],
    }),
  });

  const spreadsheetId = created.spreadsheetId;
  const lastColLetter = columnIndexToLetter(dateKeys.length);
  const range = `${quoteSheetTabName(tabName)}!A1:${lastColLetter}${allRows.length}`;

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

  return {
    spreadsheetId,
    spreadsheetUrl:
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    tabName,
    title: created.properties?.title || params.title,
  };
}

export function getDefaultMonthYearForToday(todayKey?: string): { year: number; month: number } {
  const key = todayKey || formatLocalDateKey(new Date());
  const parts = key.split('-').map((n) => parseInt(n, 10));
  return {
    year: parts[0] || new Date().getFullYear(),
    month: parts[1] || new Date().getMonth() + 1,
  };
}
