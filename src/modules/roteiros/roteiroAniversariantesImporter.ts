import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  type AniversarianteEntry,
  MONTHS_PT,
  createRoteiroId,
} from './roteirosTypes';

if (typeof window !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export const ROTEIRO_ANIVERSARIANTES_IMPORT_ACCEPT =
  '.pdf,.xlsx,.xls,.ods,.csv,.tsv,.docx,.odt,.txt,.png,.jpg,.jpeg,.webp';

export interface RoteiroAniversariantesImportResult {
  fileName: string;
  entries: AniversarianteEntry[];
  detectedMonth: string | null;
  usedOcr: boolean;
}

export interface PdfPositionedItem {
  x: number;
  y: number;
  width: number;
  height: number;
  str: string;
}

const MILITARY_RANK_ORDER: readonly { pattern: RegExp; weight: number }[] = [
  { pattern: /^(MAL|MARECHAL)\b/i, weight: 1 },
  { pattern: /^(GEN\s+EX|GENERAL\s+DE\s+EX[ÉE]RCITO)\b/i, weight: 2 },
  { pattern: /^(GEN\s+DIV|GENERAL\s+DE\s+DIVIS[ÃA]O)\b/i, weight: 3 },
  { pattern: /^(GEN\s+BDA|GENERAL\s+DE\s+BRIGADA)\b/i, weight: 4 },
  { pattern: /^(CEL|CORONEL)\b/i, weight: 5 },
  { pattern: /^(TC|TEN[\s-]*CEL|TENENTE[\s-]*CORONEL)\b/i, weight: 6 },
  { pattern: /^(MAJ|MAJOR)\b/i, weight: 7 },
  { pattern: /^(CAP|CAPIT[ÃA]O)\b/i, weight: 8 },
  { pattern: /^(1[º°]?\s*TEN|1[º°]?\s*TENENTE)\b/i, weight: 9 },
  { pattern: /^(2[º°]?\s*TEN|2[º°]?\s*TENENTE)\b/i, weight: 10 },
  { pattern: /^(ASP(?:\s+OF)?|ASPIRANTE)\b/i, weight: 11 },
  { pattern: /^(ST|S\s*TEN|SUB[\s-]*TEN|SUBTENENTE)\b/i, weight: 12 },
  { pattern: /^(1[º°]?\s*SGT|1[º°]?\s*SARGENTO)\b/i, weight: 13 },
  { pattern: /^(2[º°]?\s*SGT|2[º°]?\s*SARGENTO)\b/i, weight: 14 },
  { pattern: /^(3[º°]?\s*SGT|3[º°]?\s*SARGENTO)\b/i, weight: 15 },
  { pattern: /^(CB|CABO)\b/i, weight: 16 },
  { pattern: /^(SD\s+EP|SD\s+NB|SOLDADO\s+EP)\b/i, weight: 17 },
  { pattern: /^(SD|SOLDADO)$/i, weight: 18 },
  { pattern: /^(SD\s+EV|SD\s+RCR|SOLDADO\s+EV|SOLDADO\s+RECRUTA)\b/i, weight: 19 },
];

export function getMilitaryRankSortWeight(rank: string): number {
  const clean = normalizeRankDisplay(rank);
  for (const item of MILITARY_RANK_ORDER) {
    if (item.pattern.test(clean)) return item.weight;
  }
  return 99;
}

export function sortAniversariantesByHierarchy(
  list: AniversarianteEntry[]
): AniversarianteEntry[] {
  return [...list].sort((a, b) => {
    const wA = getMilitaryRankSortWeight(a.rank);
    const wB = getMilitaryRankSortWeight(b.rank);
    if (wA !== wB) return wA - wB;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

function stripDiacriticsUpper(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeRankDisplay(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(\d)\s*[°ºo]\b/gi, '$1º')
    .toUpperCase();
}

function normalizeWarNameDisplay(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

export function detectMonthFromText(text: string): string | null {
  if (!text) return null;
  const normalized = stripDiacriticsUpper(text);

  // Prefer explicit "ANIVERSARIANTES ... <MÊS>" or "MÊS DE <MÊS>" match first
  const contextual = normalized.match(
    /(?:ANIVERSARIANTES(?:\s+DO\s+MES)?(?:\s+DE)?|MES\s+DE)\s+(JANEIRO|FEVEREIRO|MARCO|ABRIL|MAIO|JUNHO|JULHO|AGOSTO|SETEMBRO|OUTUBRO|NOVEMBRO|DEZEMBRO)\b/
  );
  const candidate = contextual?.[1];
  if (candidate) {
    return candidate === 'MARCO' ? 'MARÇO' : candidate;
  }

  for (const month of MONTHS_PT) {
    const cleanMonth = stripDiacriticsUpper(month);
    const rx = new RegExp(`\\b${cleanMonth}\\b`);
    if (rx.test(normalized)) {
      return month;
    }
  }
  return null;
}

const KNOWN_RANK_PATTERN =
  /^(GEN\s+EX|GEN\s+DIV|GEN\s+BDA|GENERAL(?:\s+DE\s+(?:EX[ÉE]RCITO|DIVIS[ÃA]O|BRIGADA))?|CORONEL|TENENTE[\s-]CORONEL|TEN[\s-]+CEL|TC|CEL|MAJOR|MAJ|CAPIT[ÃA]O|CAP|1[º°]?\s*TENENTE|2[º°]?\s*TENENTE|1[º°]?\s*TEN|2[º°]?\s*TEN|ASPIRANTE(?:\s+A\s+OFICIAL)?|ASP(?:\s+OF)?|SUBTENENTE|SUB[\s-]+TEN|S\s*TEN|ST|1[º°]?\s*SARGENTO|2[º°]?\s*SARGENTO|3[º°]?\s*SARGENTO|1[º°]?\s*SGT|2[º°]?\s*SGT|3[º°]?\s*SGT|CABO|CB|SOLDADO(?:\s+(?:EP|EV|NB|RCR|RECRUTA))?|SD\s+(?:EP|EV|NB|RCR)|SD)\b/i;

function looksLikeMilitaryRank(raw: string): boolean {
  const clean = normalizeRankDisplay(raw);
  if (!clean || clean.length > 26) return false;
  return KNOWN_RANK_PATTERN.test(clean);
}

interface ColumnHeaderNode {
  key: 'ord' | 'identidade' | 'om' | 'sigla' | 'qualificacao' | 'nome_guerra' | 'nome' | 'data_nasc' | 'dia' | 'situacao' | 'other';
  centerX: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  label: string;
}

function classifyHeaderLabel(rawLabel: string): ColumnHeaderNode['key'] {
  const clean = stripDiacriticsUpper(rawLabel);
  if (clean === 'ORD' || clean === 'ORD.' || clean === 'N' || clean === 'Nº' || clean === 'NO') {
    return 'ord';
  }
  if (clean.includes('IDENTIDADE') || clean === 'IDT' || clean === 'PREC' || clean === 'PRECCP') {
    return 'identidade';
  }
  if (clean === 'OM' || clean === 'CODOM' || clean === 'UNIDADE' || clean === 'SU') {
    return 'om';
  }
  if (
    clean === 'SIGLA' ||
    clean === 'P/G' ||
    clean === 'POSTO' ||
    clean === 'GRAD' ||
    clean === 'GRADUACAO' ||
    clean.includes('POSTO/GRAD') ||
    clean.includes('POSTO / GRAD') ||
    clean.includes('POSTO GRAD')
  ) {
    return 'sigla';
  }
  if (
    clean.includes('QUALIFICACAO') ||
    clean === 'QMS' ||
    clean === 'QAS' ||
    clean === 'A/Q/S' ||
    clean === 'ARMA' ||
    clean === 'QUADRO'
  ) {
    return 'qualificacao';
  }
  if (clean.includes('GUERRA') || clean === 'NG' || clean === 'N GUERRA' || clean === 'NOME DE GUERRA') {
    return 'nome_guerra';
  }
  if (clean === 'NOME' || clean === 'NOME COMPLETO') {
    return 'nome';
  }
  if (clean.includes('DATA') || clean.includes('NASC')) {
    return 'data_nasc';
  }
  if (clean === 'DIA') {
    return 'dia';
  }
  if (clean.includes('SITUACAO') || clean === 'SIT') {
    return 'situacao';
  }
  return 'other';
}

function findPdfTableHeaders(items: PdfPositionedItem[]): {
  headers: ColumnHeaderNode[];
  headerBottomY: number;
} | null {
  // Find candidate header items near the top half of the page
  const siglaItem = items.find((it) => {
    const k = classifyHeaderLabel(it.str);
    return k === 'sigla';
  });
  if (!siglaItem) return null;

  const headerBandY = siglaItem.y;
  // Collect all items within ±18pt vertically of the header row (handles 2-line headers like "NOME\nGUERRA")
  const headerItems = items.filter((it) => Math.abs(it.y - headerBandY) <= 18);
  if (headerItems.length < 2) return null;

  // Cluster header items horizontally when vertically stacked (e.g., "NOME" directly above "GUERRA")
  const sorted = [...headerItems].sort((a, b) => a.x - b.x);
  const groups: PdfPositionedItem[][] = [];

  for (const item of sorted) {
    const itemCenterX = item.x + item.width / 2;
    const matchGroup = groups.find((grp) => {
      const grpMinX = Math.min(...grp.map((g) => g.x));
      const grpMaxX = Math.max(...grp.map((g) => g.x + g.width));
      const grpCenterX = (grpMinX + grpMaxX) / 2;
      const overlapsX = item.x <= grpMaxX + 6 && item.x + item.width >= grpMinX - 6;
      const closeCenter = Math.abs(itemCenterX - grpCenterX) <= 18;
      // Only merge horizontally overlapping stacked words (different Y) or very tight same-line words
      const differentLine = grp.some((g) => Math.abs(g.y - item.y) > 4);
      if (differentLine) return overlapsX || closeCenter;
      const rightGap = item.x - grpMaxX;
      return rightGap >= -4 && rightGap <= 8;
    });

    if (matchGroup) {
      matchGroup.push(item);
    } else {
      groups.push([item]);
    }
  }

  const headers: ColumnHeaderNode[] = groups
    .map((grp) => {
      const ordered = [...grp].sort((a, b) => {
        if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
        return a.x - b.x;
      });
      const label = ordered.map((g) => g.str.trim()).join(' ');
      const minX = Math.min(...grp.map((g) => g.x));
      const maxX = Math.max(...grp.map((g) => g.x + g.width));
      const minY = Math.min(...grp.map((g) => g.y));
      const maxY = Math.max(...grp.map((g) => g.y));
      return {
        key: classifyHeaderLabel(label),
        centerX: (minX + maxX) / 2,
        minX,
        maxX,
        minY,
        maxY,
        label,
      };
    })
    .sort((a, b) => a.centerX - b.centerX);

  const hasSigla = headers.some((h) => h.key === 'sigla');
  const hasName = headers.some((h) => h.key === 'nome_guerra' || h.key === 'nome');
  if (!hasSigla || !hasName) return null;

  const headerBottomY = Math.min(...headers.map((h) => h.minY));
  return { headers, headerBottomY };
}

function getColumnXRange(
  headers: ColumnHeaderNode[],
  targetIdx: number
): { left: number; right: number } {
  const curr = headers[targetIdx];
  const prev = targetIdx > 0 ? headers[targetIdx - 1] : null;
  const next = targetIdx < headers.length - 1 ? headers[targetIdx + 1] : null;

  // Use midpoint between adjacent header bounding edges for tight separation even with uneven column widths
  const left = prev ? (prev.maxX + curr.minX) / 2 : 0;
  const right = next ? (curr.maxX + next.minX) / 2 : 10_000;
  return { left, right };
}

function isPageFooterNoise(item: PdfPositionedItem, minDataY: number): boolean {
  const txt = item.str.trim();
  if (!txt) return true;
  if (item.y < 32) {
    if (
      /^about:blank$/i.test(txt) ||
      /^\d+\s*\/\s*\d+$/.test(txt) ||
      /^\d{2}\/\d{2}\/\d{4}/.test(txt)
    ) {
      return true;
    }
  }
  return item.y < minDataY;
}

/**
 * Extracts { rank, name } rows directly from positioned PDF text items across pages.
 * Recognizes SiCaPEx / Exército Brasileiro "Aniversariantes do mês" tabular reports
 * (columns: ORD | IDENTIDADE | OM | SIGLA | QUALIFICACAO | NOME GUERRA | NOME | DATA NASC | DIA | SITUACAO)
 * as well as other military tables with Posto/Grad + Nome de Guerra columns.
 */
export function extractAniversariantesFromPdfPages(
  pages: PdfPositionedItem[][]
): { entries: AniversarianteEntry[]; detectedMonth: string | null } {
  const entries: AniversarianteEntry[] = [];
  let detectedMonth: string | null = null;
  let lastKnownHeaders: ColumnHeaderNode[] | null = null;

  for (const pageItems of pages) {
    const cleanItems = pageItems.filter((it) => it.str.trim().length > 0);
    if (cleanItems.length === 0) continue;

    // Detect month from page top text (e.g., "Aniversariantes do mês de Agosto")
    if (!detectedMonth) {
      const topText = [...cleanItems]
        .sort((a, b) => b.y - a.y)
        .slice(0, 12)
        .map((it) => it.str)
        .join(' ');
      detectedMonth = detectMonthFromText(topText);
    }

    const detected = findPdfTableHeaders(cleanItems);
    const headers = detected?.headers ?? lastKnownHeaders;
    if (!headers) continue;
    if (detected) {
      lastKnownHeaders = detected.headers;
    }

    const headerBottomY = detected ? detected.headerBottomY : Math.max(...cleanItems.map((i) => i.y)) + 20;

    const siglaIdx = headers.findIndex((h) => h.key === 'sigla');
    const guerraIdx = headers.findIndex((h) => h.key === 'nome_guerra');
    const fallbackNomeIdx = headers.findIndex((h) => h.key === 'nome');
    const nameIdx = guerraIdx !== -1 ? guerraIdx : fallbackNomeIdx;
    if (siglaIdx === -1 || nameIdx === -1) continue;

    const ordIdx = headers.findIndex((h) => h.key === 'ord');
    const idtIdx = headers.findIndex((h) => h.key === 'identidade');

    const siglaRange = getColumnXRange(headers, siglaIdx);
    const nameRange = getColumnXRange(headers, nameIdx);
    const ordRange = ordIdx !== -1 ? getColumnXRange(headers, ordIdx) : null;
    const idtRange = idtIdx !== -1 ? getColumnXRange(headers, idtIdx) : null;

    // Filter out header items and bottom page footer ("about:blank", "1/5", print timestamp)
    const bodyItems = cleanItems.filter(
      (it) => it.y < headerBottomY - 6 && !isPageFooterNoise(it, 22)
    );
    if (bodyItems.length === 0) continue;

    const itemCenterX = (it: PdfPositionedItem) => it.x + it.width / 2;

    // Anchor rows reliably using ORD -> IDENTIDADE -> SIGLA items
    let rowAnchorYs: number[] = [];

    if (ordRange) {
      const ordItems = bodyItems.filter((it) => {
        const cx = itemCenterX(it);
        return cx >= ordRange.left && cx <= ordRange.right && /^\d{1,4}$/.test(it.str.trim());
      });
      rowAnchorYs = ordItems.map((it) => it.y);
    }

    if (rowAnchorYs.length === 0 && idtRange) {
      const idtItems = bodyItems.filter((it) => {
        const cx = itemCenterX(it);
        return (
          cx >= idtRange.left &&
          cx <= idtRange.right &&
          /^\d[\d.\-\s]{5,14}\d$/.test(it.str.trim())
        );
      });
      rowAnchorYs = idtItems.map((it) => it.y);
    }

    if (rowAnchorYs.length === 0) {
      const siglaItems = bodyItems
        .filter((it) => {
          const cx = itemCenterX(it);
          return (
            cx >= siglaRange.left &&
            cx <= siglaRange.right &&
            looksLikeMilitaryRank(it.str)
          );
        })
        .sort((a, b) => b.y - a.y);

      for (const it of siglaItems) {
        if (
          rowAnchorYs.length === 0 ||
          Math.abs(rowAnchorYs[rowAnchorYs.length - 1] - it.y) > 16
        ) {
          rowAnchorYs.push(it.y);
        }
      }
    }

    if (rowAnchorYs.length === 0) continue;

    // Sort row anchors top-to-bottom (descending PDF Y) and deduplicate near-identical Ys
    rowAnchorYs.sort((a, b) => b - a);
    const dedupAnchors: number[] = [];
    for (const y of rowAnchorYs) {
      if (dedupAnchors.length === 0 || Math.abs(dedupAnchors[dedupAnchors.length - 1] - y) > 10) {
        dedupAnchors.push(y);
      }
    }

    // Estimate typical row height on this page for clean top/bottom clamping
    const gaps: number[] = [];
    for (let i = 1; i < dedupAnchors.length; i++) {
      gaps.push(dedupAnchors[i - 1] - dedupAnchors[i]);
    }
    const medianGap =
      gaps.length > 0
        ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
        : 52;
    const halfBandCap = Math.min(Math.max(medianGap * 0.56, 24), 42);

    const siglaBodyItems = bodyItems.filter((it) => {
      const cx = itemCenterX(it);
      return cx >= siglaRange.left && cx <= siglaRange.right;
    });
    const nameBodyItems = bodyItems.filter((it) => {
      const cx = itemCenterX(it);
      return cx >= nameRange.left && cx <= nameRange.right;
    });

    for (let i = 0; i < dedupAnchors.length; i++) {
      const anchorY = dedupAnchors[i];
      const upperLimit =
        i === 0
          ? Math.min(headerBottomY - 6, anchorY + halfBandCap)
          : (dedupAnchors[i - 1] + anchorY) / 2;
      const lowerLimit =
        i === dedupAnchors.length - 1
          ? Math.max(22, anchorY - halfBandCap)
          : (anchorY + dedupAnchors[i + 1]) / 2;

      const sortCellItems = (list: PdfPositionedItem[]) =>
        [...list].sort((a, b) => {
          if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
          return a.x - b.x;
        });

      const rankParts = sortCellItems(
        siglaBodyItems.filter((it) => it.y <= upperLimit && it.y > lowerLimit)
      );
      const nameParts = sortCellItems(
        nameBodyItems.filter((it) => it.y <= upperLimit && it.y > lowerLimit)
      );

      const rank = normalizeRankDisplay(rankParts.map((p) => p.str.trim()).join(' '));
      const name = normalizeWarNameDisplay(nameParts.map((p) => p.str.trim()).join(' '));

      if (!rank && !name) continue;
      if (!name) continue;

      entries.push({
        id: createRoteiroId('aniv'),
        rank,
        name,
      });
    }
  }

  return { entries, detectedMonth };
}

/**
 * Extracts { rank, name } from tabular row arrays (Excel, ODS, CSV, TSV, Word/ODT tables).
 */
export function extractAniversariantesFromTableRows(
  rows: string[][]
): { entries: AniversarianteEntry[]; detectedMonth: string | null } {
  let detectedMonth: string | null = null;
  let siglaCol = -1;
  let guerraCol = -1;
  let fallbackNomeCol = -1;
  let headerRowIdx = -1;

  for (let r = 0; r < Math.min(rows.length, 25); r++) {
    const row = rows[r];
    if (!detectedMonth) {
      detectedMonth = detectMonthFromText(row.join(' '));
    }

    let foundSigla = -1;
    let foundGuerra = -1;
    let foundNome = -1;

    row.forEach((cell, cIdx) => {
      const key = classifyHeaderLabel(cell);
      if (key === 'sigla' && foundSigla === -1) foundSigla = cIdx;
      if (key === 'nome_guerra' && foundGuerra === -1) foundGuerra = cIdx;
      if (key === 'nome' && foundNome === -1) foundNome = cIdx;
    });

    if (foundSigla !== -1 && (foundGuerra !== -1 || foundNome !== -1)) {
      siglaCol = foundSigla;
      guerraCol = foundGuerra;
      fallbackNomeCol = foundNome;
      headerRowIdx = r;
      break;
    }
  }

  const nameCol = guerraCol !== -1 ? guerraCol : fallbackNomeCol;
  const entries: AniversarianteEntry[] = [];

  if (headerRowIdx !== -1 && siglaCol !== -1 && nameCol !== -1) {
    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      const rawRank = (row[siglaCol] || '').trim();
      const rawName = (row[nameCol] || '').trim();
      if (!rawRank && !rawName) continue;
      // Skip repeated headers across pages
      if (classifyHeaderLabel(rawRank) === 'sigla' || classifyHeaderLabel(rawName) === 'nome_guerra') {
        continue;
      }
      const rank = normalizeRankDisplay(rawRank);
      const name = normalizeWarNameDisplay(rawName);
      if (!name) continue;
      entries.push({
        id: createRoteiroId('aniv'),
        rank,
        name,
      });
    }
    return { entries, detectedMonth };
  }

  // Fallback for headerless 2-column or multi-column spreadsheets where one cell looks like a military rank
  for (const row of rows) {
    const nonEmpty = row.map((c) => c.trim()).filter(Boolean);
    if (nonEmpty.length === 0) continue;
    const rankCellIdx = row.findIndex((c) => looksLikeMilitaryRank(c));
    if (rankCellIdx !== -1) {
      const rank = normalizeRankDisplay(row[rankCellIdx]);
      // Pick the next plausible name column (skipping short qualification tokens like "Inf", "-", "SvTT")
      let chosenName = '';
      for (let c = rankCellIdx + 1; c < row.length; c++) {
        const val = row[c].trim();
        if (!val || val === '-' || val.length < 2) continue;
        if (/^(INF|INT|SAU|COM|CAV|ART|ENG|MAT\s*BEL|TMPR|EBCT|SVTT|MUS|CORN\/CLAR|QAO|QMB|QCO)$/i.test(val)) {
          continue;
        }
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(val) || /^\d+$/.test(val)) continue;
        chosenName = normalizeWarNameDisplay(val);
        break;
      }
      if (chosenName) {
        entries.push({
          id: createRoteiroId('aniv'),
          rank,
          name: chosenName,
        });
      }
    }
  }

  return { entries, detectedMonth };
}

/**
 * Fallback parser for plain text, pasted reports, or OCR output.
 */
export function extractAniversariantesFromPlainText(
  rawText: string
): { entries: AniversarianteEntry[]; detectedMonth: string | null } {
  const detectedMonth = detectMonthFromText(rawText);
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // If lines look tab/semicolon/pipe-delimited, try table extraction first
  const delimitedRows = lines.map((l) => {
    if (l.includes('\t')) return l.split('\t').map((c) => c.trim());
    if (l.includes(';')) return l.split(';').map((c) => c.trim());
    if (l.includes('|')) return l.split('|').map((c) => c.trim());
    return [l];
  });

  if (delimitedRows.some((r) => r.length >= 2)) {
    const tableRes = extractAniversariantesFromTableRows(delimitedRows);
    if (tableRes.entries.length > 0) {
      return {
        entries: tableRes.entries,
        detectedMonth: tableRes.detectedMonth || detectedMonth,
      };
    }
  }

  // Otherwise parse each line for "<RANK> <NAME>"
  const entries: AniversarianteEntry[] = [];
  const lineRankRx =
    /^(?:\d{1,4}[\s.)\-–]+)?(?:\d{8,12}\s+)?(?:1[º°]?\s*BI\s*Mec(?:\s*\(Es\))?\s*[-–]?\s*\d{4,6}\s+)?(GEN\s+EX|GEN\s+DIV|GEN\s+BDA|CORONEL|TENENTE[\s-]CORONEL|TEN[\s-]+CEL|TC|CEL|MAJOR|MAJ|CAPIT[ÃA]O|CAP|1[º°]?\s*TENENTE|2[º°]?\s*TENENTE|1[º°]?\s*TEN|2[º°]?\s*TEN|ASPIRANTE(?:\s+A\s+OFICIAL)?|ASP(?:\s+OF)?|SUBTENENTE|SUB[\s-]+TEN|S\s*TEN|ST|1[º°]?\s*SARGENTO|2[º°]?\s*SARGENTO|3[º°]?\s*SARGENTO|1[º°]?\s*SGT|2[º°]?\s*SGT|3[º°]?\s*SGT|CABO|CB|SOLDADO(?:\s+(?:EP|EV|NB|RCR))?|SD\s+(?:EP|EV|NB|RCR)|SD)\b[\s\-–:]*(.+)$/i;

  for (const line of lines) {
    if (/^(ORD|IDENTIDADE|ANIVERSARIANTES|ABOUT:BLANK|\d+\/\d+$)/i.test(line)) continue;
    const match = line.match(lineRankRx);
    if (!match) continue;
    const rank = normalizeRankDisplay(match[1]);
    let rest = (match[2] || '').trim();
    // Strip optional qualification token at the start (e.g., "Inf", "SvTT", "-")
    rest = rest.replace(
      /^(?:[-–]|INF|INT|SAU|COM|CAV|ART|ENG|TMPR|EBCT|SVTT|MUS|CORN\/CLAR|QAO|QMB|QCO)\s+/i,
      ''
    );
    // Strip trailing date / day / status if present
    rest = rest.replace(/\s+\d{2}\/\d{2}\/\d{4}.*$/, '').trim();
    rest = rest.replace(/\s+(?:EFETIVO\s+PRONTO|N[ÃA]O\s+APRESENTADO).*$/i, '').trim();
    const name = normalizeWarNameDisplay(rest);
    if (!name) continue;
    entries.push({
      id: createRoteiroId('aniv'),
      rank,
      name,
    });
  }

  return { entries, detectedMonth };
}

function decodeBufferBestEffort(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function parseXmlDocument(xmlText: string): Document {
  return new DOMParser().parseFromString(xmlText, 'application/xml');
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, index - 1);
}

async function extractXlsxRows(buffer: ArrayBuffer): Promise<string[][]> {
  const zip = await JSZip.loadAsync(buffer);
  const sharedStrings: string[] = [];
  const sharedFile = zip.file('xl/sharedStrings.xml');
  if (sharedFile) {
    const sharedXml = await sharedFile.async('string');
    const doc = parseXmlDocument(sharedXml);
    const sis = Array.from(doc.getElementsByTagNameNS('*', 'si'));
    for (const si of sis) {
      const ts = Array.from(si.getElementsByTagNameNS('*', 't'));
      sharedStrings.push(ts.map((t) => t.textContent || '').join(''));
    }
  }

  const sheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const allRows: string[][] = [];
  for (const sheetPath of sheetPaths) {
    const sheetFile = zip.file(sheetPath);
    if (!sheetFile) continue;
    const sheetXml = await sheetFile.async('string');
    const doc = parseXmlDocument(sheetXml);
    const rows = Array.from(doc.getElementsByTagNameNS('*', 'row'));

    for (const row of rows) {
      const cells = Array.from(row.getElementsByTagNameNS('*', 'c'));
      const rowValues: string[] = [];
      for (const cell of cells) {
        const ref = cell.getAttribute('r') || '';
        const colIdx = ref ? colRefToIndex(ref) : rowValues.length;
        const type = cell.getAttribute('t') || '';

        let value = '';
        if (type === 's') {
          const vNode = cell.getElementsByTagNameNS('*', 'v')[0];
          const idx = Number(vNode?.textContent || -1);
          value = idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : '';
        } else if (type === 'inlineStr') {
          const ts = Array.from(cell.getElementsByTagNameNS('*', 't'));
          value = ts.map((t) => t.textContent || '').join('');
        } else {
          const vNode = cell.getElementsByTagNameNS('*', 'v')[0];
          value = (vNode?.textContent || '').trim();
        }

        while (rowValues.length < colIdx) rowValues.push('');
        rowValues[colIdx] = value.replace(/\s+/g, ' ').trim();
      }
      if (rowValues.some(Boolean)) {
        allRows.push(rowValues);
      }
    }
  }

  return allRows;
}

async function extractDocxRowsAndText(
  buffer: ArrayBuffer
): Promise<{ rows: string[][]; plainText: string }> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Arquivo Word (.docx) inválido.');
  }
  const xml = await docFile.async('string');
  const parsed = parseXmlDocument(xml);

  const rows: string[][] = [];
  const trs = Array.from(parsed.getElementsByTagNameNS('*', 'tr'));
  for (const tr of trs) {
    const tcs = Array.from(tr.getElementsByTagNameNS('*', 'tc'));
    const vals = tcs.map((tc) =>
      Array.from(tc.getElementsByTagNameNS('*', 't'))
        .map((t) => t.textContent || '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    );
    if (vals.some(Boolean)) rows.push(vals);
  }

  const paras = Array.from(parsed.getElementsByTagNameNS('*', 'p'))
    .map((p) =>
      Array.from(p.getElementsByTagNameNS('*', 't'))
        .map((t) => t.textContent || '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);

  return { rows, plainText: paras.join('\n') };
}

async function extractOpenDocumentRowsAndText(
  buffer: ArrayBuffer
): Promise<{ rows: string[][]; plainText: string }> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Arquivo OpenDocument (.odt/.ods) inválido.');
  }
  const xml = await contentFile.async('string');
  const doc = parseXmlDocument(xml);

  const rows: string[][] = [];
  const tableRows = Array.from(doc.getElementsByTagNameNS('*', 'table-row'));
  for (const row of tableRows) {
    const cells = Array.from(row.getElementsByTagNameNS('*', 'table-cell'));
    const vals: string[] = [];
    for (const cell of cells) {
      const repeat = Number(cell.getAttribute('table:number-columns-repeated') || '1') || 1;
      const text = Array.from(cell.getElementsByTagNameNS('*', 'p'))
        .map((p) => (p.textContent || '').replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join(' ');
      const boundedRepeat = Math.min(repeat, 20);
      for (let k = 0; k < boundedRepeat; k++) {
        vals.push(text);
      }
    }
    if (vals.some(Boolean)) rows.push(vals);
  }

  const paras = Array.from(doc.getElementsByTagNameNS('*', 'p'))
    .map((p) => (p.textContent || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  return { rows, plainText: paras.join('\n') };
}

function parseCsvRows(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const firstSample = lines.slice(0, 5).join('\n');
  const delimiter =
    (firstSample.match(/;/g)?.length || 0) >= (firstSample.match(/,/g)?.length || 0)
      ? firstSample.includes('\t')
        ? '\t'
        : ';'
      : ',';

  return lines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

async function runOcrOnImageSource(
  source: File | HTMLCanvasElement,
  onProgress?: (pct: number, label: string) => void
): Promise<string> {
  onProgress?.(40, 'Executando leitura OCR...');
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('por');
  try {
    const {
      data: { text },
    } = await worker.recognize(source);
    return text || '';
  } finally {
    await worker.terminate();
  }
}

export async function extractAniversariantesFromFile(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<RoteiroAniversariantesImportResult> {
  const lower = file.name.toLowerCase();
  const filenameMonth = detectMonthFromText(file.name.replace(/[_-]+/g, ' '));
  let entries: AniversarianteEntry[] = [];
  let detectedMonth: string | null = null;
  let usedOcr = false;

  onProgress?.(10, `Lendo "${file.name}"...`);

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const buffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
    const numPages = pdf.numPages;

    const pagesItems: PdfPositionedItem[][] = [];
    const plainLinesAll: string[] = [];

    for (let p = 1; p <= numPages; p++) {
      onProgress?.(
        Math.round(12 + (p / numPages) * 68),
        `Extraindo tabela do PDF (página ${p}/${numPages})...`
      );
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const positioned: PdfPositionedItem[] = [];

      for (const rawItem of content.items) {
        if (!('str' in rawItem) || !rawItem.str.trim()) continue;
        positioned.push({
          x: rawItem.transform?.[4] ?? 0,
          y: rawItem.transform?.[5] ?? 0,
          width: rawItem.width ?? rawItem.str.length * 4.5,
          height: rawItem.height ?? 10,
          str: rawItem.str,
        });
      }

      pagesItems.push(positioned);

      // Keep plain-text backup sorted by Y then X
      const buckets: { y: number; items: PdfPositionedItem[] }[] = [];
      for (const it of positioned) {
        let bucket = buckets.find((b) => Math.abs(b.y - it.y) <= 4);
        if (!bucket) {
          bucket = { y: it.y, items: [] };
          buckets.push(bucket);
        }
        bucket.items.push(it);
      }
      buckets.sort((a, b) => b.y - a.y);
      for (const b of buckets) {
        b.items.sort((a, c) => a.x - c.x);
        plainLinesAll.push(b.items.map((i) => i.str.trim()).join(' '));
      }
    }

    const tableRes = extractAniversariantesFromPdfPages(pagesItems);
    entries = tableRes.entries;
    detectedMonth = tableRes.detectedMonth;

    // Fallback to plain-text parsing if PDF did not have standard table headers
    if (entries.length === 0 && plainLinesAll.join('').length > 30) {
      const plainRes = extractAniversariantesFromPlainText(plainLinesAll.join('\n'));
      entries = plainRes.entries;
      detectedMonth = detectedMonth || plainRes.detectedMonth;
    }

    // Fallback to local OCR if PDF was a scanned image with no selectable text
    if (entries.length === 0 && typeof document !== 'undefined') {
      usedOcr = true;
      const ocrTexts: string[] = [];
      const pagesToScan = Math.min(numPages, 6);
      for (let p = 1; p <= pagesToScan; p++) {
        onProgress?.(
          Math.round(50 + (p / pagesToScan) * 40),
          `Lendo PDF escaneado via OCR (página ${p}/${pagesToScan})...`
        );
        const page = await pdf.getPage(p);
        const viewport = page.getViewport({ scale: 1.8 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width);
        canvas.height = Math.round(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        ocrTexts.push(await runOcrOnImageSource(canvas));
      }
      const ocrRes = extractAniversariantesFromPlainText(ocrTexts.join('\n'));
      entries = ocrRes.entries;
      detectedMonth = detectedMonth || ocrRes.detectedMonth;
    }
  } else if (lower.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(45, 'Lendo planilha Excel...');
    const rows = await extractXlsxRows(buffer);
    const res = extractAniversariantesFromTableRows(rows);
    entries = res.entries;
    detectedMonth = res.detectedMonth;
  } else if (lower.endsWith('.docx')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(45, 'Lendo tabela do Word...');
    const { rows, plainText } = await extractDocxRowsAndText(buffer);
    const tableRes = extractAniversariantesFromTableRows(rows);
    if (tableRes.entries.length > 0) {
      entries = tableRes.entries;
      detectedMonth = tableRes.detectedMonth || detectMonthFromText(plainText);
    } else {
      const plainRes = extractAniversariantesFromPlainText(plainText);
      entries = plainRes.entries;
      detectedMonth = plainRes.detectedMonth;
    }
  } else if (lower.endsWith('.odt') || lower.endsWith('.ods')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(45, 'Lendo arquivo LibreOffice...');
    const { rows, plainText } = await extractOpenDocumentRowsAndText(buffer);
    const tableRes = extractAniversariantesFromTableRows(rows);
    if (tableRes.entries.length > 0) {
      entries = tableRes.entries;
      detectedMonth = tableRes.detectedMonth || detectMonthFromText(plainText);
    } else {
      const plainRes = extractAniversariantesFromPlainText(plainText);
      entries = plainRes.entries;
      detectedMonth = plainRes.detectedMonth;
    }
  } else if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(45, 'Lendo arquivo CSV/TSV...');
    const text = decodeBufferBestEffort(buffer);
    const rows = parseCsvRows(text);
    const res = extractAniversariantesFromTableRows(rows);
    entries = res.entries;
    detectedMonth = res.detectedMonth;
    if (entries.length === 0) {
      const plainRes = extractAniversariantesFromPlainText(text);
      entries = plainRes.entries;
      detectedMonth = detectedMonth || plainRes.detectedMonth;
    }
  } else if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    file.type.startsWith('image/')
  ) {
    usedOcr = true;
    const text = await runOcrOnImageSource(file, onProgress);
    const res = extractAniversariantesFromPlainText(text);
    entries = res.entries;
    detectedMonth = res.detectedMonth;
  } else {
    const buffer = await file.arrayBuffer();
    onProgress?.(45, 'Lendo texto do arquivo...');
    const text = decodeBufferBestEffort(buffer);
    const res = extractAniversariantesFromPlainText(text);
    entries = res.entries;
    detectedMonth = res.detectedMonth;
  }

  onProgress?.(100, `${entries.length} aniversariante(s) extraído(s).`);

  return {
    fileName: file.name,
    entries,
    detectedMonth: detectedMonth || filenameMonth,
    usedOcr,
  };
}
