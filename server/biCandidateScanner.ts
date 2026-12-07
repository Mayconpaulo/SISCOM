import type {
  BiBulletinMetadata,
  BiBulletinPageInput,
  BiDiscardedHomonymServer,
  BiExtractedOccurrenceServer,
  BiMilitaryTargetInput,
} from './biExtractionService.js';

const MONTH_NUMBER_TO_PT: Record<number, string> = {
  1: 'JANEIRO',
  2: 'FEVEREIRO',
  3: 'MARÇO',
  4: 'ABRIL',
  5: 'MAIO',
  6: 'JUNHO',
  7: 'JULHO',
  8: 'AGOSTO',
  9: 'SETEMBRO',
  10: 'OUTUBRO',
  11: 'NOVEMBRO',
  12: 'DEZEMBRO',
};

const MONTH_NAME_TO_NUMBER: Record<string, number> = {
  JAN: 1,
  JANEIRO: 1,
  FEV: 2,
  FEVEREIRO: 2,
  MAR: 3,
  MARCO: 3,
  ABR: 4,
  ABRIL: 4,
  MAI: 5,
  MAIO: 5,
  JUN: 6,
  JUNHO: 6,
  JUL: 7,
  JULHO: 7,
  AGO: 8,
  AGOSTO: 8,
  SET: 9,
  SETEMBRO: 9,
  OUT: 10,
  OUTUBRO: 10,
  NOV: 11,
  NOVEMBRO: 11,
  DEZ: 12,
  DEZEMBRO: 12,
};

const STOP_WORDS = new Set(['DA', 'DE', 'DO', 'DAS', 'DOS', 'E', 'DI', 'DU', 'DEL']);

export function stripAccentsUpper(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim();
}

function cleanSpaces(value: string): string {
  return value
    .replace(/[\u00a0\u2000-\u200f\u202f\u205f\u3000]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeTwoDigitYear(rawYear: string): number {
  const n = parseInt(rawYear, 10);
  if (rawYear.length === 4) return n;
  return n >= 70 ? 1900 + n : 2000 + n;
}

function buildDateMeta(
  day: number,
  monthNum: number,
  year: number
): Pick<BiBulletinMetadata, 'bulletinDateIso' | 'bulletinDay' | 'bulletinMonth' | 'bulletinYear'> | null {
  if (
    !Number.isFinite(day) ||
    day < 1 ||
    day > 31 ||
    !Number.isFinite(monthNum) ||
    monthNum < 1 ||
    monthNum > 12 ||
    !Number.isFinite(year) ||
    year < 1950 ||
    year > 2100
  ) {
    return null;
  }
  const monthPt = MONTH_NUMBER_TO_PT[monthNum];
  if (!monthPt) return null;
  return {
    bulletinDay: day,
    bulletinMonth: monthPt,
    bulletinYear: year,
    bulletinDateIso: `${year}-${String(monthNum).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

function parseDateFromText(text: string): Pick<
  BiBulletinMetadata,
  'bulletinDateIso' | 'bulletinDay' | 'bulletinMonth' | 'bulletinYear'
> | null {
  // Collapse line wraps like "Vila Militar, RJ, 01 de março de\n2010"
  const flat = text.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ');

  // 1) Long Portuguese date: "04 de janeiro de 2010" OR "de 28 Junho de 2010"
  const longRe =
    /\b(\d{1,2})\s+(?:de\s+)?(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(19\d{2}|20\d{2})\b/i;
  const longMatch = longRe.exec(flat);
  if (longMatch) {
    const monthNum = MONTH_NAME_TO_NUMBER[stripAccentsUpper(longMatch[2]).replace(/[^A-Z]/g, '')];
    const parsed = buildDateMeta(parseInt(longMatch[1], 10), monthNum, parseInt(longMatch[3], 10));
    if (parsed) return parsed;
  }

  // 2) Slash date: "de 30/01/2026"
  const slashRe = /\bde\s+(\d{1,2})\/(\d{1,2})\/(19\d{2}|20\d{2})\b/i;
  const slashMatch = slashRe.exec(flat);
  if (slashMatch) {
    const parsed = buildDateMeta(
      parseInt(slashMatch[1], 10),
      parseInt(slashMatch[2], 10),
      parseInt(slashMatch[3], 10)
    );
    if (parsed) return parsed;
  }

  // 3) Abbreviated EB date: "de 04 Jan 10", "de 23 Abr 10", "28 Jun 10"
  const abbrRe =
    /\b(?:de\s+)?(\d{1,2})[\s_\-]+(jan|fev|mar|abr|mai|maio|jun|jul|ago|set|out|nov|dez)[\s_\-]+(\d{2,4})\b/i;
  const abbrMatch = abbrRe.exec(flat);
  if (abbrMatch) {
    const monthNum = MONTH_NAME_TO_NUMBER[stripAccentsUpper(abbrMatch[2]).replace(/[^A-Z]/g, '')];
    const parsed = buildDateMeta(
      parseInt(abbrMatch[1], 10),
      monthNum,
      normalizeTwoDigitYear(abbrMatch[3])
    );
    if (parsed) return parsed;
  }

  // 4) ISO date: "2026-01-30"
  const isoRe = /\b(19\d{2}|20\d{2})-(\d{2})-(\d{2})\b/;
  const isoMatch = isoRe.exec(flat);
  if (isoMatch) {
    const parsed = buildDateMeta(
      parseInt(isoMatch[3], 10),
      parseInt(isoMatch[2], 10),
      parseInt(isoMatch[1], 10)
    );
    if (parsed) return parsed;
  }

  return null;
}

export interface EnhancedBulletinMetaResult {
  meta: BiBulletinMetadata;
  isAditamento: boolean;
  isClassicWordLayout: boolean;
  hasHighConfidenceNumber: boolean;
  hasHighConfidenceDate: boolean;
}

/**
 * Extracts high-precision metadata from both classic Word-exported EB Bulletins/Aditamentos
 * (e.g. "ADITAMENTO 001 AO BOLETIM INTERNO NÚMERO 036", "BOLETIM INTERNO NÚMERO 001", wrapped dates,
 * "de 28 Junho de 2010") and modern SisBol bulletins.
 * Strictly prioritizes Page 1 cover header before 1ª Parte so dates from cited Portarias in the body
 * NEVER override the bulletin's own publication date.
 */
export function detectEnhancedBulletinMetadata(
  fileName: string,
  pages: BiBulletinPageInput[]
): EnhancedBulletinMetaResult {
  const page1Text = pages[0]?.text || '';
  const page2Text = pages[1]?.text || '';
  const firstTwoPages = `${page1Text}\n${page2Text}`;

  // Isolate Page 1 header block BEFORE "1ª PARTE" / "PARA O CONHECIMENTO" body starts
  const bodyBoundaryIdx = page1Text.search(
    /(?:^|\n)\s*(?:1[ªa]\s*PARTE\b|2[ªa]\s*PARTE\b|3[ªa]\s*PARTE\b)/i
  );
  const coverHeader =
    bodyBoundaryIdx > 0 ? page1Text.slice(0, bodyBoundaryIdx) : page1Text.slice(0, 1400);
  const coverFlat = coverHeader.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ');
  const firstTwoFlat = firstTwoPages.replace(/\r?\n+/g, ' ').replace(/\s+/g, ' ');

  const isClassicWordLayout =
    /\b(?:ADITAMENTO(?:\s+\d+)?\s+AO\s+)?BOLETIM\s+INTERNO\s+N[ÚU]MERO\b/i.test(coverFlat) ||
    /PARA\s+(?:O\s+)?CONHECIMENTO\s+DO\s+BATALH[ÃA]O\s+E\s+DEVIDA\s+EXECU[ÇC][ÃA]O/i.test(coverFlat) ||
    /(?:^|\n)\s*[1-4][ªa]\s*PARTE\s*[–\-—]\s*(?:SERVI[ÇC]OS|INSTRU[ÇC][ÃA]O|ASSUNTOS|JUSTI[ÇC]A)/i.test(
      firstTwoPages
    );

  let bulletinNumber = '';
  let isAditamento = false;
  let hasHighConfidenceNumber = false;

  // 1) Aditamento patterns in cover header (highest priority!)
  const aditHeaderMatch =
    coverFlat.match(
      /ADITAMENTO\s*(?:(?:N[º°o]|N\s*R\.?|N[ÚU]MERO)\s*)?(\d{1,3})?\s+AO\s+BOLETIM\s+INTERNO(?:\s+OSTENSIVO)?\s*(?:N[ÚU]MERO|N[º°o]|N\s*R\.?)?\s*0*(\d{1,4})\b/i
    ) ||
    firstTwoFlat.match(
      /Continua?[çc][ãa]o\s+do\s+Adit(?:amento)?\s*(?:(?:N\s*r\.?|N[º°o])\s*)?(\d{1,3})?\s+ao\s+BI\s*(?:N\s*r\.?|N[º°o])?\s*0*(\d{1,4})\b/i
    );

  if (aditHeaderMatch) {
    isAditamento = true;
    const aditNum = aditHeaderMatch[1] ? aditHeaderMatch[1].trim() : '';
    const biNum = String(parseInt(aditHeaderMatch[2], 10));
    bulletinNumber = aditNum ? `Adt ${aditNum} ao BI ${biNum}` : `Adt ao BI ${biNum}`;
    hasHighConfidenceNumber = true;
  }

  // 2) Standard BI patterns in cover header / continuation header
  if (!bulletinNumber) {
    const biHeaderMatch =
      coverFlat.match(
        /BOLETIM\s+INTERNO(?:\s+OSTENSIVO)?\s*(?:N[ÚU]MERO|N[º°o]|N\s*R\.?)?\s*0*(\d{1,4})(?:\s*\/\s*(20\d{2}))?/i
      ) ||
      firstTwoFlat.match(
        /Continua?[çc][ãa]o\s+do\s+BI\s*(?:N\s*r\.?|N[º°o])?\s*0*(\d{1,4})\b/i
      );
    if (biHeaderMatch) {
      bulletinNumber = String(parseInt(biHeaderMatch[1], 10));
      hasHighConfidenceNumber = true;
    }
  }

  // 3) Filename fallback for Aditamento or BI number
  if (!bulletinNumber) {
    const fileAdit = fileName.match(
      /adit(?:amento)?[\s_\-]*(\d{1,3})?[\s_\-]*(?:ao[\s_\-]*)?bi[\s_\-]*(?:nr|n[º°o])?[\s_\-]*0*(\d{1,4})/i
    );
    if (fileAdit) {
      isAditamento = true;
      const aditNum = fileAdit[1] ? fileAdit[1].trim() : '';
      const biNum = String(parseInt(fileAdit[2], 10));
      bulletinNumber = aditNum ? `Adt ${aditNum} ao BI ${biNum}` : `Adt ao BI ${biNum}`;
      hasHighConfidenceNumber = true;
    } else {
      const fileBi =
        fileName.match(/\bbi[\s_\-]*(?:nr|n[º°o])?[\s_\-]*0*(\d{1,4})\b/i) ||
        fileName.match(/(?:_|-)0*(\d{1,4})(?:_|-)boletim/i);
      if (fileBi) {
        bulletinNumber = String(parseInt(fileBi[1], 10));
        hasHighConfidenceNumber = true;
      }
    }
  }

  // Date detection: strictly Cover Header -> Continuation Header -> File Name
  let dateMeta = parseDateFromText(coverHeader);
  let hasHighConfidenceDate = Boolean(dateMeta);

  if (!dateMeta) {
    const contHeaderLine = firstTwoPages
      .split(/\r?\n/)
      .find((l) => /Continua?[çc][ãa]o\s+do\s+(?:Adit|BI)/i.test(l));
    if (contHeaderLine) {
      dateMeta = parseDateFromText(contHeaderLine);
      hasHighConfidenceDate = Boolean(dateMeta);
    }
  }

  if (!dateMeta) {
    dateMeta = parseDateFromText(fileName);
    hasHighConfidenceDate = Boolean(dateMeta);
  }

  // OM name detection
  let omName = '';
  const sisbolOm = firstTwoFlat.match(
    /Continua?[çc][ãa]o\s+do\s+(?:Adit[^,]*ao\s+)?BI\s*(?:N\s*r\.?|N[º°o])?\s*\d+\s*,\s*de\s+[^,]+,\s*do(?:\(a\))?\s+([^)|]+?)(?:\)|\s*\||\s*\d{1,4}\s*$|$)/i
  );
  if (sisbolOm) {
    omName = cleanSpaces(sisbolOm[1]);
  } else if (/1[º°o]\s*\|?\s*B[Il]\s*\|?\s*Mtz\s*\|?\s*\(Es\)/i.test(coverFlat)) {
    omName = '1º BI Mtz (Es)';
  } else if (/REGIMENTO\s+\|?\s*SAMPAIO/i.test(coverFlat)) {
    omName = 'REGIMENTO SAMPAIO';
  }

  return {
    meta: {
      bulletinNumber,
      bulletinDateIso: dateMeta?.bulletinDateIso || '',
      bulletinDay: dateMeta?.bulletinDay ?? null,
      bulletinMonth: dateMeta?.bulletinMonth || '',
      bulletinYear: dateMeta?.bulletinYear ?? null,
      omName,
    },
    isAditamento,
    isClassicWordLayout,
    hasHighConfidenceNumber,
    hasHighConfidenceDate,
  };
}

function normalizeRankGroup(rawRank: string): string {
  const u = stripAccentsUpper(rawRank).replace(/\./g, ' ').replace(/\s+/g, ' ').trim();
  if (!u) return '';
  if (/\b(?:GEN|GENERAL)\b/.test(u)) return 'GEN';
  if (/\b(?:TC|TEN\s*CEL|TENCEL|TENENTE\s*CORONEL)\b/.test(u)) return 'TC';
  if (/\b(?:CEL|CORONEL)\b/.test(u)) return 'CEL';
  if (/\b(?:MAJ|MAJOR)\b/.test(u)) return 'MAJ';
  if (/\b(?:CAP|CAPITAO)\b/.test(u)) return 'CAP';
  if (/\b1[º°O]?\s*TEN\b/.test(u)) return '1TEN';
  if (/\b2[º°O]?\s*TEN\b/.test(u)) return '2TEN';
  if (/\bTEN\b/.test(u)) return 'TEN';
  if (/\bASP\b/.test(u)) return 'ASP';
  if (/\b(?:ST|SUBTEN|S\s*TEN|SUBTENENTE)\b/.test(u)) return 'ST';
  if (/\b1[º°O]?\s*SGT\b/.test(u)) return '1SGT';
  if (/\b2[º°O]?\s*SGT\b/.test(u)) return '2SGT';
  if (/\b3[º°O]?\s*SGT\b/.test(u)) return '3SGT';
  if (/\bSGT\b/.test(u)) return 'SGT';
  if (/\b(?:CB|CABO)\b/.test(u)) return 'CB';
  if (/\b(?:SD|SOLDADO)\b/.test(u)) return 'SD';
  return '';
}

function areRanksCompatible(a: string, b: string): boolean {
  if (!a || !b) return true;
  if (a === b) return true;
  if (a === 'SGT' && ['1SGT', '2SGT', '3SGT'].includes(b)) return true;
  if (b === 'SGT' && ['1SGT', '2SGT', '3SGT'].includes(a)) return true;
  if (a === 'TEN' && ['1TEN', '2TEN'].includes(b)) return true;
  if (b === 'TEN' && ['1TEN', '2TEN'].includes(a)) return true;
  return false;
}

/**
 * Computes bounded Damerau-Levenshtein edit distance (catches transpositions like CARVLAHO/CARVALHO
 * and missing letters like THAGO/THIAGO, CURZ/CRUZ, RAPAHEL/RAPHAEL, WELLINTON/WELLINGTON).
 */
function editDistanceLeq1(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (la < 4 || lb < 4) return false;

  // Adjacent transposition check (e.g. CARVLAHO <-> CARVALHO, CURZ <-> CRUZ, RAPAHEL <-> RAPHAEL)
  if (la === lb) {
    let diffs = 0;
    const diffIdx: number[] = [];
    for (let i = 0; i < la; i++) {
      if (a[i] !== b[i]) {
        diffs++;
        diffIdx.push(i);
        if (diffs > 2) return false;
      }
    }
    if (diffs === 1) return true;
    if (
      diffs === 2 &&
      diffIdx[1] === diffIdx[0] + 1 &&
      a[diffIdx[0]] === b[diffIdx[1]] &&
      a[diffIdx[1]] === b[diffIdx[0]]
    ) {
      return true;
    }
    return false;
  }

  // Single insertion/deletion check (e.g. THAGO <-> THIAGO, WELLINTON <-> WELLINGTON)
  const shorter = la < lb ? a : b;
  const longer = la < lb ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i++;
      j++;
    } else if (!skipped) {
      skipped = true;
      j++;
    } else {
      return false;
    }
  }
  return true;
}

export interface TargetProfile {
  fullNameNorm: string;
  fullNameCollapsed: string;
  significantTokens: string[];
  warNameNorm: string;
  warNameTokens: string[];
  surnameToken: string;
  rankGroup: string;
  identidadeDigits: string;
  subunidadeNorm: string;
}

export function buildTargetProfile(military: BiMilitaryTargetInput): TargetProfile {
  const fullNameNorm = stripAccentsUpper(military.nomeCompleto || '')
    .replace(/[^A-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const significantTokens = fullNameNorm
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  const fullNameCollapsed = fullNameNorm.replace(/\s+/g, '');

  const warNameNorm = stripAccentsUpper(military.nomeGuerra || '')
    .replace(/[^A-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const warNameTokens = warNameNorm
    .split(' ')
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

  const surnameToken =
    warNameTokens[warNameTokens.length - 1] ||
    significantTokens[significantTokens.length - 1] ||
    '';

  return {
    fullNameNorm,
    fullNameCollapsed,
    significantTokens,
    warNameNorm,
    warNameTokens,
    surnameToken,
    rankGroup: normalizeRankGroup(military.postoGraduacao || ''),
    identidadeDigits: (military.identidade || '').replace(/\D/g, ''),
    subunidadeNorm: stripAccentsUpper(military.subunidade || ''),
  };
}

function containsWholeWord(haystackNorm: string, phrase: string): boolean {
  if (!phrase) return false;
  return new RegExp(`(?:^|[^A-Z])${escapeRegExp(phrase)}(?:$|[^A-Z])`).test(haystackNorm);
}

const RANK_INLINE_PATTERN =
  '(?:Gen\\s+(?:Ex|Div|Bda)|Ten\\s*Cel|TenCel|TC|Cel|Maj|Cap|1[º°o]?\\s*Ten|2[º°o]?\\s*Ten|Asp(?:\\s+Of)?|Subten|S\\s*Ten|ST|1[º°o]?\\s*Sgt|2[º°o]?\\s*Sgt|3[º°o]?\\s*Sgt|Sgt|Cb(?:\\s+(?:Nu\\s*B|EV|EP|NB))?|Sd(?:\\s+(?:Ef\\s*Vrv|Nu\\s*B|Ef|EV|EP|NB|Rec))?)';

const RANK_EXTRACT_RE = new RegExp(`\\b(${RANK_INLINE_PATTERN})\\b`, 'i');

interface LineMatchResult {
  kind: 'exact' | 'fuzzy' | 'war_name' | 'parent_only' | 'homonym' | 'none';
  reason: string;
  foundRank?: string;
  foundName?: string;
}

/**
 * Evaluates a line (or small multi-line span) against the target military profile.
 * Handles:
 * - Exact full name & Identity/RA digits
 * - Glued PDF tokens ("DAMIÃOLEONARDO", "SILVACOELHO")
 * - Single-char typo/transposition ("CARVLAHO", "THAGO", "RAPAHEL", "CURZ", "WELLINTON")
 * - Abbreviated middle initials ("TIAGO DE M. DAMASCENA", "DOUGLAS VERDINI R. DE LIMA")
 * - War name + compatible rank ("Maj PÉRICLES", "2º Sgt CESÁRIO")
 * - Anti-parent filtering ("filho de ..." / "Filiação: ...")
 * - Homonym detection for audit transparency
 */
function matchLineAgainstTarget(rawText: string, target: TargetProfile): LineMatchResult {
  const clean = cleanSpaces(rawText);
  if (!clean || clean.length < 3) return { kind: 'none', reason: '' };

  const norm = stripAccentsUpper(clean)
    .replace(/[^A-Z0-9\s|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const digitsOnly = clean.replace(/\D/g, '');
  const collapsed = norm.replace(/[^A-Z]/g, '');

  // Check if line contains a parent section ("filho de ..." / "Filiação: ...")
  const parentSplitMatch = /\b(?:FILHO\s+DE|FILIACAO\s*:)/i.exec(stripAccentsUpper(clean));
  const beforeParentText = parentSplitMatch ? clean.slice(0, parentSplitMatch.index) : clean;
  const beforeParentNorm = stripAccentsUpper(beforeParentText)
    .replace(/[^A-Z0-9\s|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const beforeParentCollapsed = beforeParentNorm.replace(/[^A-Z]/g, '');

  // Helper to run full/fuzzy name check on a given normalized text slice
  const checkFullNameInSlice = (
    sliceNorm: string,
    sliceCollapsed: string
  ): 'exact' | 'fuzzy' | 'none' => {
    if (!target.fullNameNorm) return 'none';

    // 1. Exact whole-phrase full name
    if (target.significantTokens.length >= 2 && containsWholeWord(sliceNorm, target.fullNameNorm)) {
      return 'exact';
    }

    // 2. Glued-word full name match (e.g., "DAMIÃOLEONARDO PEREIRA LUIZ" or "DIEGO VALÉRIO DA SILVAMELO")
    if (
      target.fullNameCollapsed.length >= 10 &&
      sliceCollapsed.includes(target.fullNameCollapsed)
    ) {
      return 'exact';
    }

    // 3. Token-level resilient match (handles typos, missing middle prepositions, and middle-name initials!)
    if (target.significantTokens.length >= 2) {
      const words = sliceNorm.split(/[\s|]+/).filter((w) => w.length >= 1 && !STOP_WORDS.has(w));
      const firstTok = target.significantTokens[0];
      const lastTok = target.significantTokens[target.significantTokens.length - 1];

      const hasFirst = words.some((w) => editDistanceLeq1(w, firstTok));
      const hasLast = words.some((w) => editDistanceLeq1(w, lastTok));

      if (hasFirst && hasLast) {
        if (target.significantTokens.length === 2) {
          // Verify first and last tokens appear close together (within 4 tokens)
          const firstIdx = words.findIndex((w) => editDistanceLeq1(w, firstTok));
          const lastIdx = words.findIndex(
            (w, idx) => idx > firstIdx && idx - firstIdx <= 4 && editDistanceLeq1(w, lastTok)
          );
          if (firstIdx >= 0 && lastIdx > firstIdx) {
            const exactBoth = words[firstIdx] === firstTok && words[lastIdx] === lastTok;
            return exactBoth ? 'exact' : 'fuzzy';
          }
        } else {
          // 3+ tokens: require middle tokens to match either full/fuzzy OR single-letter initial (e.g. "M." / "R.")
          const middleToks = target.significantTokens.slice(1, -1);
          let matchedMiddle = 0;
          for (const mt of middleToks) {
            if (words.some((w) => editDistanceLeq1(w, mt) || (w.length === 1 && w === mt[0]))) {
              matchedMiddle++;
            }
          }
          const ratio = (2 + matchedMiddle) / target.significantTokens.length;
          if (ratio >= 0.75) {
            // Confirm proximity between first and last token
            const firstPositions = words
              .map((w, i) => (editDistanceLeq1(w, firstTok) ? i : -1))
              .filter((i) => i >= 0);
            const lastPositions = words
              .map((w, i) => (editDistanceLeq1(w, lastTok) ? i : -1))
              .filter((i) => i >= 0);
            const closePair = firstPositions.some((fi) =>
              lastPositions.some((li) => li > fi && li - fi <= target.significantTokens.length + 3)
            );
            if (closePair) {
              const allExact = target.significantTokens.every((t) => words.includes(t));
              return allExact ? 'exact' : 'fuzzy';
            }
          }
        }
      }
    }

    return 'none';
  };

  // 1) Identity / RA digits check (always exact if >= 7 digits and NOT inside CPF/PIS/Bank)
  if (target.identidadeDigits.length >= 7 && digitsOnly.includes(target.identidadeDigits)) {
    return { kind: 'exact', reason: `Identidade ${target.identidadeDigits} localizada` };
  }

  // 2) Full/Fuzzy name check on the SUBJECT portion (before "filho de" / "Filiação:")
  const subjectMatch = checkFullNameInSlice(beforeParentNorm, beforeParentCollapsed);
  if (subjectMatch === 'exact') {
    return { kind: 'exact', reason: 'Nome completo confirmado no texto' };
  }
  if (subjectMatch === 'fuzzy') {
    return { kind: 'fuzzy', reason: 'Nome completo compatível (com abreviação ou grafia variante)' };
  }

  // If NOT in subject portion, check if it ONLY matched inside "filho de ..." / "Filiação:"!
  if (parentSplitMatch) {
    const fullCheck = checkFullNameInSlice(norm, collapsed);
    if (fullCheck !== 'none') {
      return {
        kind: 'parent_only',
        reason: 'Citado apenas na filiação (pai/mãe) de outro militar',
        foundName: clean.slice(parentSplitMatch.index, parentSplitMatch.index + 80),
      };
    }
  }

  // 3) War-name / Surname candidate check (only on subject portion, never inside parent names)
  const warPhrase = target.warNameNorm || (target.significantTokens.length === 1 ? target.significantTokens[0] : '');
  const keyToken = warPhrase || target.surnameToken;

  if (keyToken && keyToken.length >= 3) {
    const words = beforeParentNorm.split(/[\s|]+/).filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
    const hasWarPhrase =
      warPhrase.length >= 3 &&
      (containsWholeWord(beforeParentNorm, warPhrase) ||
        (target.warNameTokens.length === 1 &&
          words.some((w) => editDistanceLeq1(w, target.warNameTokens[0]))));

    const hasSurname =
      target.surnameToken.length >= 4 &&
      (containsWholeWord(beforeParentNorm, target.surnameToken) ||
        words.some((w) => editDistanceLeq1(w, target.surnameToken)));

    if (hasWarPhrase || hasSurname) {
      const rankMatch = RANK_EXTRACT_RE.exec(beforeParentText);
      const foundRank = rankMatch ? cleanSpaces(rankMatch[1]) : '';
      const foundRankGroup = normalizeRankGroup(foundRank);
      const rankOk = areRanksCompatible(target.rankGroup, foundRankGroup);

      // Extract nearby uppercase person name (if a different full person name is present -> homonym!)
      const firstTargetTok = target.significantTokens[0] || '';
      const hasDifferentFullName = (() => {
        if (target.significantTokens.length < 2) return false;
        // Look for an uppercase multi-word name containing the key token
        const nameCandidates = beforeParentText.split('|').map((s) => cleanSpaces(s));
        for (const seg of nameCandidates) {
          const segNorm = stripAccentsUpper(seg).replace(/[^A-Z\s]/g, ' ').replace(/\s+/g, ' ').trim();
          const segWords = segNorm.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
          if (!segWords.some((w) => editDistanceLeq1(w, keyToken.split(' ')[0]))) continue;

          // Strip leading rank words from segment
          const strippedSeg = seg.replace(new RegExp(`^[-–—\\d.)\\s]*(?:${RANK_INLINE_PATTERN})\\b[\\s\\-]*`, 'i'), '');
          const nameOnlyWords = stripAccentsUpper(strippedSeg)
            .replace(/[^A-Z\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

          // If this looks like a full person name (>= 2 name tokens) AND does NOT contain our first name
          // and is NOT purely our multi-word war name
          if (nameOnlyWords.length >= 2) {
            const isOurWarName =
              target.warNameTokens.length >= 2 &&
              target.warNameTokens.every((wt) => nameOnlyWords.includes(wt));
            if (isOurWarName) return false;

            const hasOurFirst = firstTargetTok && nameOnlyWords.some((w) => editDistanceLeq1(w, firstTargetTok));
            if (!hasOurFirst) {
              return true;
            }
          }
        }
        return false;
      })();

      if (hasDifferentFullName) {
        return {
          kind: 'homonym',
          reason: `Outro militar com sobrenome/nome de guerra semelhante`,
          foundRank,
          foundName: clean.slice(0, 90),
        };
      }

      // If user explicitly provided a war name (or single-word search) and it matches with compatible rank:
      if (hasWarPhrase && rankOk) {
        return {
          kind: 'war_name',
          reason: foundRank
            ? `Nome de guerra compatível (${foundRank} ${warPhrase})`
            : `Nome de guerra localizado (${warPhrase})`,
          foundRank,
          foundName: clean.slice(0, 90),
        };
      }

      if (hasWarPhrase && !rankOk) {
        return {
          kind: 'homonym',
          reason: `Posto/graduação incompatível (${foundRank || 'outro'})`,
          foundRank,
          foundName: clean.slice(0, 90),
        };
      }
    }
  }

  return { kind: 'none', reason: '' };
}

interface IndexedLine {
  index: number;
  pageNumber: number;
  text: string;
  isNoise: boolean;
  isSignatureFooter: boolean;
  part: string;
  sectionId: number;
  sectionTitle: string;
  subsectionPath: string[];
  itemIntro: string;
  tableHeader: string;
}

export interface CandidateWindow {
  windowId: number;
  matchStrength: 'exact' | 'fuzzy' | 'war_name';
  matchReason: string;
  part: string;
  sectionTitle: string;
  subsectionPath: string[];
  itemIntro: string;
  tableHeader: string;
  sourcePages: number[];
  localLines: Array<{ pageNumber: number; text: string }>;
  trailingContext: string[];
  matchedLineText: string;
}

export interface BulletinScanResult {
  windows: CandidateWindow[];
  discardedHomonyms: BiDiscardedHomonymServer[];
  totalLinesScanned: number;
}

const CONTINUATION_LINE_RE =
  /^\(?\s*Continua?[çc][ãa]o\s+do\s+(?:Adit(?:amento)?\s+[^,]*ao\s+)?BI\s*(?:N\s*r\.?|N[º°o])?\s*\d+/i;

const PAGE_NUM_ONLY_RE = /^(?:Pag\s*n[º°o]\.?\s*\d+|\d{1,3})$/i;

const PART_LINE_RE =
  /^([1-4])[ªaº°]\s*PARTE(?:\s*[–\-—:]\s*(.+))?$/i;

const SECTION_HEADING_RE =
  /^(\d{1,2})\.\s+([A-ZÀ-Ý0-9][A-ZÀ-Ý0-9\s\/\-–—(),º°ª]{3,})$/;

const SUBSECTION_LETTER_RE = /^([a-z])\.\s+([A-ZÀ-Ý][^.;!?]{2,115})$/;

const QO_HIERARCHY_RE = /^(\d+(?:\.\d+)+)\.?\s+([A-ZÀ-Ý].{2,95})$/;

const ITEM_NUMBERED_INTRO_RE =
  /^(?:(\d{1,3})\s*[\.\)]\s+)(Licencio|No\s+requerimento|Conforme\s+prev[êe]|Dando\s+solu[çc][ãa]o|De\s+acordo\s+com|Em\s+solu[çc][ãa]o|Com\s+a\s+Parte|Com\s+o\s+Of|Foram|Foi|Ficam|Torna-se|Designo|Concedo|Prorrogo|Autorizo|Publique-se)/i;

const BULLET_MILITARY_RE = new RegExp(
  `^[-–—•]\\s*(?:${RANK_INLINE_PATTERN})\\b`,
  'i'
);

const TABLE_HEADER_RE =
  /(?:\b(?:NR|N[º°o]|ORD|ANTIGUIDADE|GRAD|POSTO|P\s+OU\s+GRAD|CARGO)\b.*\b(?:NOME|COMPLETO|GUERRA|ALTERA[ÇC][ÕO]ES|MEN[ÇC][ÃA]O|SITUA[ÇC][ÃA]O|SU|PBD|PAD|QCP|CLASSE)\b)/i;

const EM_CONSEQUENCIA_RE = /^(?:\d+\.\s*)?Em\s+consequ[êe]ncia\b/i;

const TRAILING_CONTEXT_START_RE =
  /^(?:Legenda\s*:|Observa[çc][õo]es\s*:|Despacho\s+do\s+OD\s*:|Parecer\s*:|\(?Transcrito\s+do|\(?Por\s+n[ãa]o\s+ter\s+sido\s+publicado|\(?Solu[çc][ãa]o\s+[àa]\s+Parte)/i;

const SIGNATURE_LINE_RE =
  /^(?:_{5,}|ASSINA\s*:|CONFERE\s+COM\s+O\s+ORIGINAL|CONFERIDO\s+E\s+AUTENTICADO|Cmt\s+\d+[º°]|Rsp\s+Cmt\b|Ordenador\s+de\s+Despesas|Subcomandante\b)/i;

function isLikelySectionHeading(line: string, part: string): boolean {
  if (!line || line.length > 125 || /[.;!?]$/.test(line)) return false;
  if (EM_CONSEQUENCIA_RE.test(line)) return false;
  if (ITEM_NUMBERED_INTRO_RE.test(line)) return false;

  const norm = stripAccentsUpper(line);
  if (
    /^(?:\d{1,2}\.\s+)?(?:ALTERACOES\s+DE\s+|SERVICO\s+DE\s+SAUDE|ARRACOAMENTO|RELATORIO\s+REFERENTE|ASSISTENCIA\s+PRE-ESCOLAR|CADBEN|MODULO\s+E1|EXERCICIO\s+FINANCEIRO|PASTA\s+DE\s+HABILITACAO|QUADRO\s+DE\s+NUMERACAO|QUADRO\s+OPERACIONAL|FISCALIZACAO\s+ADMINISTRATIVA|SETOR\s+DE\s+PAGAMENTO|JUSTICA|DISCIPLINA|DIVERSOS|\d+[º°O]?\s*TESTE\s+DE\s+APTIDAO\s+FISICA)/.test(
      norm
    )
  ) {
    return true;
  }

  if ((part === '3ª Parte' || part === '4ª Parte') && SECTION_HEADING_RE.test(line)) {
    const withoutPrep = line.replace(/\b(?:de|da|do|das|dos|e|em|[àa]|ao|aos)\b/gi, '');
    const letters = withoutPrep.replace(/[^A-Za-zÀ-ÿ]/g, '');
    if (letters.length >= 5 && withoutPrep === withoutPrep.toUpperCase()) {
      return true;
    }
  }

  return false;
}

/**
 * Extracts numeric/alphanumeric alteration codes from a soldier's table row (e.g., "01, 02, 06" or "06")
 * so giant 58-code Legenda tables can be filtered to ONLY the codes relevant to that soldier!
 */
function extractCodesFromTableRow(rowText: string): Set<string> {
  const codes = new Set<string>();
  const parts = rowText.split('|').map((p) => p.trim());
  const lastCol = parts[parts.length - 1] || rowText;
  const matches = lastCol.match(/\b\d{1,2}\b/g);
  if (matches) {
    for (const m of matches) {
      codes.add(String(parseInt(m, 10)));
      codes.add(m.padStart(2, '0'));
    }
  }
  return codes;
}

/**
 * Deterministically scans ALL pages of a bulletin/aditamento, builds a live structural map
 * (Part -> Section -> Subsection -> Item Intro -> Table Header -> Trailing Legenda/Despacho/Observações),
 * locates EVERY possible hit for the target military with typo/abbreviation/glued-word resilience,
 * rejects parent-only mentions & Commander signature blocks, and returns surgical self-contained
 * Candidate Windows ready for high-precision AI extraction.
 */
export function scanBulletinForCandidateWindows(params: {
  military: BiMilitaryTargetInput;
  pages: BiBulletinPageInput[];
  includeFirstPart: boolean;
}): BulletinScanResult {
  const { military, pages, includeFirstPart } = params;
  const target = buildTargetProfile(military);

  // 1) Flatten & structurally annotate all lines
  const indexed: IndexedLine[] = [];
  let currentPart = '';
  let currentSectionId = 0;
  let currentSectionTitle = '';
  let subsectionStack: string[] = [];
  let currentItemIntro = '';
  let currentTableHeader = '';
  let inSignatureFooter = false;

  const maxPage = pages.length > 0 ? pages[pages.length - 1].pageNumber : 1;

  for (const page of pages) {
    const rawLines = page.text.replace(/\r\n/g, '\n').split('\n');
    let prevWasContHeader = false;

    for (let li = 0; li < rawLines.length; li++) {
      const clean = cleanSpaces(rawLines[li]);
      if (!clean) continue;

      if (clean === '[[TABELA_INICIO]]' || clean === '[[TABELA_FIM]]') {
        indexed.push({
          index: indexed.length,
          pageNumber: page.pageNumber,
          text: clean,
          isNoise: true,
          isSignatureFooter: inSignatureFooter,
          part: currentPart,
          sectionId: currentSectionId,
          sectionTitle: currentSectionTitle,
          subsectionPath: [...subsectionStack],
          itemIntro: currentItemIntro,
          tableHeader: currentTableHeader,
        });
        continue;
      }

      // Skip continuation headers and their immediate page number line
      if (CONTINUATION_LINE_RE.test(clean)) {
        prevWasContHeader = true;
        continue;
      }
      if (prevWasContHeader && PAGE_NUM_ONLY_RE.test(clean)) {
        prevWasContHeader = false;
        continue;
      }
      prevWasContHeader = false;

      if (/^Pag\s*n[º°o]\.?\s*\d+$/i.test(clean)) continue;

      // Detect Part transition (handles both single-line "3ª PARTE – ASSUNTOS GERAIS..." and standalone "3ª Parte")
      const partMatch = PART_LINE_RE.exec(clean);
      if (partMatch && clean.length <= 70) {
        const num = partMatch[1];
        currentPart = `${num}ª Parte`;
        currentSectionId++;
        currentSectionTitle =
          num === '1'
            ? 'SERVIÇOS DIÁRIOS'
            : num === '2'
              ? 'INSTRUÇÃO'
              : num === '3'
                ? 'ASSUNTOS GERAIS E ADMINISTRATIVOS'
                : 'JUSTIÇA E DISCIPLINA';
        subsectionStack = [];
        currentItemIntro = '';
        currentTableHeader = '';
        inSignatureFooter = false;
        indexed.push({
          index: indexed.length,
          pageNumber: page.pageNumber,
          text: clean,
          isNoise: false,
          isSignatureFooter: false,
          part: currentPart,
          sectionId: currentSectionId,
          sectionTitle: currentSectionTitle,
          subsectionPath: [],
          itemIntro: '',
          tableHeader: '',
        });
        continue;
      }

      // Detect final Commander Signature Block on the last page (or after 4ª Parte)
      if (
        (currentPart === '4ª Parte' || page.pageNumber === maxPage) &&
        !inSignatureFooter
      ) {
        const nextLine = cleanSpaces(rawLines[li + 1] || '');
        const isCmtLine =
          SIGNATURE_LINE_RE.test(clean) ||
          (/^[A-ZÀ-Ý\s]{6,}\s*[–\-—]\s*(?:Gen|Cel|Ten\s*Cel|TC|Maj|Cap)\b/.test(clean) &&
            /\b(?:Cmt|Rsp\s+Cmt|Subcmt|Subcomandante|Ordenador)\b/i.test(nextLine));
        if (isCmtLine) {
          inSignatureFooter = true;
        }
      }

      if (inSignatureFooter) {
        indexed.push({
          index: indexed.length,
          pageNumber: page.pageNumber,
          text: clean,
          isNoise: true,
          isSignatureFooter: true,
          part: currentPart,
          sectionId: currentSectionId,
          sectionTitle: currentSectionTitle,
          subsectionPath: [...subsectionStack],
          itemIntro: currentItemIntro,
          tableHeader: currentTableHeader,
        });
        continue;
      }

      // Ignore cover header lines before 1ª Parte
      if (!currentPart) {
        indexed.push({
          index: indexed.length,
          pageNumber: page.pageNumber,
          text: clean,
          isNoise: true,
          isSignatureFooter: false,
          part: '',
          sectionId: 0,
          sectionTitle: '',
          subsectionPath: [],
          itemIntro: '',
          tableHeader: '',
        });
        continue;
      }

      // Detect Major Section Heading
      if (isLikelySectionHeading(clean, currentPart)) {
        currentSectionId++;
        currentSectionTitle = clean;
        subsectionStack = [];
        currentItemIntro = '';
        currentTableHeader = '';
      } else if (QO_HIERARCHY_RE.test(clean) && !TABLE_HEADER_RE.test(clean)) {
        // Quadro Operacional multi-level hierarchy (e.g., "1.3. 1ª Cia Fuz" -> "1.3.2. 1º Pel" -> "1.3.2.2. 1º GC")
        const qm = QO_HIERARCHY_RE.exec(clean)!;
        const depth = qm[1].split('.').filter(Boolean).length;
        // Keep only ancestors with strictly smaller depth
        subsectionStack = subsectionStack.filter((s) => {
          const sm = QO_HIERARCHY_RE.exec(s);
          if (!sm) return true;
          return sm[1].split('.').filter(Boolean).length < depth;
        });
        subsectionStack.push(clean);
      } else if (SUBSECTION_LETTER_RE.test(clean) && !BULLET_MILITARY_RE.test(clean)) {
        // Lettered subsection like "a. Férias – Autorização" or "c. 1ª Cia Fuz"
        subsectionStack = [clean];
        currentItemIntro = '';
        if (!/^(?:[a-e]\.\s*(?:Estado\s+Maior|Cia|Banda|\d+[ªa]\s*Cia))/i.test(clean)) {
          currentTableHeader = '';
        }
      } else if (
        currentSectionTitle &&
        subsectionStack.length === 0 &&
        clean.length <= 95 &&
        !/[.;!?]$/.test(clean) &&
        !ITEM_NUMBERED_INTRO_RE.test(clean) &&
        !BULLET_MILITARY_RE.test(clean) &&
        !TABLE_HEADER_RE.test(clean) &&
        !/^(?:-\s*)?Sem\s+Altera[çc][ãa]o/i.test(clean) &&
        !/^\d+\s*\|/.test(clean) &&
        !/^(?:Dia\s+\d{1,2}\s+[A-Za-z]{3})/i.test(clean) &&
        !/^(?:Dados\s+Pessoais|Nome:|Identidade:|CPF|PIS|Filia|PREC|Posto|Endere|Banco|Data|Per[íi]odo)/i.test(
          clean
        )
      ) {
        // Unlettered subsection right under a section heading (e.g. "Licenciamento de Soldados",
        // "Prorrogação de Tempo de Serviço – Entrada de requerimentos", "Compensações pecuniárias – Despacho dos Requerentes")
        const prevIdx = indexed[indexed.length - 1];
        if (prevIdx && prevIdx.sectionId === currentSectionId && prevIdx.text === currentSectionTitle) {
          subsectionStack = [clean];
        }
      } else if (/^Dia\s+\d{1,2}\s+[A-Za-zÀ-ÿ]{3,}\s+\d{2,4}\b/i.test(clean)) {
        // Date subheader in Inspeção de Saúde ("Dia 04 Nov 09")
        subsectionStack = [
          ...subsectionStack.filter((s) => !/^Dia\s+\d{1,2}\s+/i.test(s)),
          clean,
        ];
      }

      // Detect Numbered Item Intro (e.g. "4. Licencio das fileiras...", "2) No requerimento...")
      if (ITEM_NUMBERED_INTRO_RE.test(clean)) {
        // Gather up to 3 continuation lines of the intro sentence
        const introParts = [clean];
        for (let k = li + 1; k < Math.min(rawLines.length, li + 5); k++) {
          const nxt = cleanSpaces(rawLines[k]);
          if (!nxt) break;
          if (BULLET_MILITARY_RE.test(nxt) || TABLE_HEADER_RE.test(nxt) || /^(?:DEFERIDO|Dados\s+Pessoais|Dia\s+\d)/i.test(nxt)) {
            break;
          }
          introParts.push(nxt);
          if (/:$/.test(nxt) || /\.$/.test(nxt)) break;
        }
        currentItemIntro = introParts.join(' ');
      }

      // Detect Table Column Header
      if (TABLE_HEADER_RE.test(clean) && clean.length <= 160) {
        currentTableHeader = clean;
      }

      indexed.push({
        index: indexed.length,
        pageNumber: page.pageNumber,
        text: clean,
        isNoise: false,
        isSignatureFooter: false,
        part: currentPart,
        sectionId: currentSectionId,
        sectionTitle: currentSectionTitle,
        subsectionPath: [...subsectionStack],
        itemIntro: currentItemIntro,
        tableHeader: currentTableHeader,
      });
    }
  }

  // 2) Pre-index trailing context (Legenda, Observações, Despacho do OD, Em consequência) per sectionId
  const sectionTrailingMap = new Map<number, IndexedLine[]>();
  for (let i = 0; i < indexed.length; i++) {
    const line = indexed[i];
    if (line.isNoise || line.isSignatureFooter || !line.sectionId) continue;
    if (
      TRAILING_CONTEXT_START_RE.test(line.text) ||
      EM_CONSEQUENCIA_RE.test(line.text)
    ) {
      let bucket = sectionTrailingMap.get(line.sectionId);
      if (!bucket) {
        bucket = [];
        sectionTrailingMap.set(line.sectionId, bucket);
      }
      // Capture lines belonging to this trailing block until next major heading / next numbered item / next section
      for (let j = i; j < indexed.length && j < i + 160; j++) {
        const cur = indexed[j];
        if (cur.sectionId !== line.sectionId || cur.isSignatureFooter) break;
        if (cur.isNoise) continue;
        if (
          j > i &&
          (ITEM_NUMBERED_INTRO_RE.test(cur.text) ||
            SUBSECTION_LETTER_RE.test(cur.text) ||
            TABLE_HEADER_RE.test(cur.text))
        ) {
          break;
        }
        if (!bucket.includes(cur)) {
          bucket.push(cur);
        }
        // Stop right after Em consequência sentence ends (unless sub-items a), b))
        if (
          EM_CONSEQUENCIA_RE.test(line.text) &&
          j > i &&
          /[.!]$/.test(indexed[j - 1].text) &&
          !/^[a-z]\)\s+/i.test(cur.text)
        ) {
          break;
        }
      }
    }
  }

  // 3) Scan every non-noise, non-signature line for target matches & homonyms
  const discardedHomonyms: BiDiscardedHomonymServer[] = [];
  const seenHomonymKeys = new Set<string>();
  const recordHomonym = (
    nameFound: string,
    rankFound: string,
    pageNumber: number,
    bulletinPart: string,
    reason: string
  ) => {
    const key = `${stripAccentsUpper(nameFound).slice(0, 60)}|${pageNumber}`;
    if (seenHomonymKeys.has(key)) return;
    seenHomonymKeys.add(key);
    discardedHomonyms.push({
      nameFound: cleanSpaces(nameFound).slice(0, 120),
      rankFound: cleanSpaces(rankFound),
      pageNumber,
      bulletinPart,
      reason,
    });
  };

  interface RawHit {
    lineIdx: number;
    strength: 'exact' | 'fuzzy' | 'war_name';
    reason: string;
  }
  const hits: RawHit[] = [];

  for (let i = 0; i < indexed.length; i++) {
    const row = indexed[i];
    if (row.isNoise || row.isSignatureFooter || !row.part) continue;

    // Also test a 2-line joined pair for names wrapped across two PDF lines!
    const nextRow = indexed[i + 1];
    const canJoinNext =
      nextRow &&
      !nextRow.isNoise &&
      !nextRow.isSignatureFooter &&
      nextRow.sectionId === row.sectionId &&
      !BULLET_MILITARY_RE.test(nextRow.text) &&
      !ITEM_NUMBERED_INTRO_RE.test(nextRow.text) &&
      !/^\d{1,3}\s*\|/.test(nextRow.text);

    let res = matchLineAgainstTarget(row.text, target);
    if (res.kind === 'none' && canJoinNext) {
      const joinedRes = matchLineAgainstTarget(`${row.text} ${nextRow.text}`, target);
      // Only accept joined match if the first line actually contains at least one token of the name
      const firstLineNorm = stripAccentsUpper(row.text);
      const firstHasAnchor =
        target.significantTokens.some((t) => t.length >= 3 && firstLineNorm.includes(t)) ||
        (target.warNameNorm.length >= 3 && firstLineNorm.includes(target.warNameNorm));
      if (firstHasAnchor && (joinedRes.kind === 'exact' || joinedRes.kind === 'fuzzy')) {
        res = joinedRes;
      }
    }

    if (res.kind === 'none') continue;

    if (!includeFirstPart && row.part === '1ª Parte') {
      if (res.kind === 'exact' || res.kind === 'fuzzy' || res.kind === 'war_name') {
        recordHomonym(
          res.foundName || military.nomeCompleto,
          res.foundRank || military.postoGraduacao || '',
          row.pageNumber,
          '1ª Parte',
          '1ª Parte (Serviços Diários / Escala) ignorada por padrão'
        );
      }
      continue;
    }

    if (res.kind === 'parent_only') {
      recordHomonym(
        res.foundName || military.nomeCompleto,
        '',
        row.pageNumber,
        row.part,
        res.reason
      );
      continue;
    }

    if (res.kind === 'homonym') {
      recordHomonym(
        res.foundName || row.text.slice(0, 80),
        res.foundRank || '',
        row.pageNumber,
        row.part,
        res.reason
      );
      continue;
    }

    hits.push({
      lineIdx: i,
      strength: res.kind,
      reason: res.reason,
    });
  }

  if (hits.length === 0) {
    discardedHomonyms.sort((a, b) => a.pageNumber - b.pageNumber);
    return {
      windows: [],
      discardedHomonyms,
      totalLinesScanned: indexed.length,
    };
  }

  // 4) Cluster nearby hits within the SAME section & same sub-block, then expand surgically!
  const windows: CandidateWindow[] = [];
  const consumedHitIndices = new Set<number>();

  for (let hIdx = 0; hIdx < hits.length; hIdx++) {
    if (consumedHitIndices.has(hIdx)) continue;
    const primary = hits[hIdx];
    const anchor = indexed[primary.lineIdx];

    // Determine exact surgical slice [startIdx .. endIdx] around anchor
    let startIdx = primary.lineIdx;
    let endIdx = primary.lineIdx;

    const isNumberedRequerimentoLine =
      /^(?:Nome|Identidade|Posto\/Gradua[çc][ãa]o|Dados\s+Pessoais)/i.test(anchor.text) ||
      /\bCompensa[çc][õo]es\s+pecuni[áa]rias\b/i.test(
        `${anchor.sectionTitle} ${anchor.subsectionPath.join(' ')}`
      );

    const isTableLikeLine =
      Boolean(anchor.tableHeader) ||
      anchor.text.includes(' | ') ||
      /^\d{1,3}\s*\|/.test(anchor.text);

    if (isNumberedRequerimentoLine) {
      // Expand backward to "N) No requerimento..." and forward to next "(N+1)) No requerimento..."
      for (let k = primary.lineIdx; k >= Math.max(0, primary.lineIdx - 35); k--) {
        if (indexed[k].sectionId !== anchor.sectionId) break;
        startIdx = k;
        if (/^\d{1,3}\)\s+No\s+requerimento/i.test(indexed[k].text)) break;
      }
      for (let k = primary.lineIdx + 1; k < Math.min(indexed.length, primary.lineIdx + 35); k++) {
        if (indexed[k].sectionId !== anchor.sectionId || indexed[k].isSignatureFooter) break;
        if (/^\d{1,3}\)\s+No\s+requerimento/i.test(indexed[k].text)) break;
        endIdx = k;
      }
    } else if (BULLET_MILITARY_RE.test(anchor.text)) {
      // Bullet list of soldiers (Licenciamento / Prorrogação / Inspeção de Saúde):
      // Capture ONLY this soldier's complete bullet (even if wrapped across 6 lines & page break!)
      startIdx = primary.lineIdx;
      for (let k = primary.lineIdx + 1; k < Math.min(indexed.length, primary.lineIdx + 12); k++) {
        const cur = indexed[k];
        if (cur.sectionId !== anchor.sectionId || cur.isSignatureFooter) break;
        if (cur.isNoise) continue;
        if (
          BULLET_MILITARY_RE.test(cur.text) ||
          ITEM_NUMBERED_INTRO_RE.test(cur.text) ||
          SUBSECTION_LETTER_RE.test(cur.text) ||
          EM_CONSEQUENCIA_RE.test(cur.text) ||
          /^Parecer\s*:/i.test(cur.text) ||
          /^Observa[çc][õo]es\s*:/i.test(cur.text) ||
          /^Dia\s+\d{1,2}\s+/i.test(cur.text)
        ) {
          break;
        }
        endIdx = k;
      }
      // If this is an Inspeção de Saúde bullet list (followed by Parecer: / Observações:), attach that Parecer & Observações!
      for (let k = endIdx + 1; k < Math.min(indexed.length, endIdx + 60); k++) {
        const cur = indexed[k];
        if (cur.sectionId !== anchor.sectionId || cur.isSignatureFooter) break;
        if (ITEM_NUMBERED_INTRO_RE.test(cur.text) || SUBSECTION_LETTER_RE.test(cur.text)) break;
        if (/^(?:-\s*)?Parecer\s*:/i.test(cur.text)) {
          // Attach Parecer + Observações block right up to next numbered item / Em consequência
          for (let m = k; m < Math.min(indexed.length, k + 25); m++) {
            const pLine = indexed[m];
            if (pLine.sectionId !== anchor.sectionId || pLine.isSignatureFooter) break;
            if (m > k && (ITEM_NUMBERED_INTRO_RE.test(pLine.text) || SUBSECTION_LETTER_RE.test(pLine.text))) {
              break;
            }
            if (EM_CONSEQUENCIA_RE.test(pLine.text)) break;
            endIdx = m;
          }
          break;
        }
      }
    } else if (isTableLikeLine) {
      // Tabular entry (Adit 025 Pagamento, Adit 072 QO, Adit 075 Antiguidade, Adit 115 TAF):
      // Keep 2 lines before and 2 lines after ONLY for wrapped multi-line cells (e.g. "GOMES DA" / "COSTA" or wrapped codes)
      startIdx = Math.max(0, primary.lineIdx - 2);
      endIdx = Math.min(indexed.length - 1, primary.lineIdx + 2);
      // Trim neighbors that belong to a different section or signature block
      while (startIdx < primary.lineIdx && indexed[startIdx].sectionId !== anchor.sectionId) {
        startIdx++;
      }
      while (
        endIdx > primary.lineIdx &&
        (indexed[endIdx].sectionId !== anchor.sectionId || indexed[endIdx].isSignatureFooter)
      ) {
        endIdx--;
      }
    } else {
      // General prose nota (Férias, Função, Concurso, Dependente, Sindicância, Justiça, etc.):
      // Expand backward to subsection/item start (up to 18 lines) and forward to next subsection/Em consequência (up to 25 lines)
      for (let k = primary.lineIdx; k >= Math.max(0, primary.lineIdx - 18); k--) {
        const cur = indexed[k];
        if (cur.sectionId !== anchor.sectionId) break;
        startIdx = k;
        if (
          SUBSECTION_LETTER_RE.test(cur.text) ||
          ITEM_NUMBERED_INTRO_RE.test(cur.text) ||
          cur.text === anchor.sectionTitle
        ) {
          break;
        }
        if (k < primary.lineIdx && EM_CONSEQUENCIA_RE.test(cur.text)) {
          startIdx = k + 1;
          break;
        }
      }
      for (let k = primary.lineIdx + 1; k < Math.min(indexed.length, primary.lineIdx + 28); k++) {
        const cur = indexed[k];
        if (cur.sectionId !== anchor.sectionId || cur.isSignatureFooter) break;
        if (
          SUBSECTION_LETTER_RE.test(cur.text) ||
          ITEM_NUMBERED_INTRO_RE.test(cur.text)
        ) {
          break;
        }
        endIdx = k;
        if (EM_CONSEQUENCIA_RE.test(cur.text)) {
          // Include continuation of Em consequência sentence
          if (k + 1 < indexed.length && !/[.!]$/.test(cur.text)) {
            endIdx = k + 1;
          }
          break;
        }
      }
    }

    // Consume any other hits that already fall inside [startIdx .. endIdx]
    let bestStrength = primary.strength;
    let bestReason = primary.reason;
    for (let otherIdx = hIdx + 1; otherIdx < hits.length; otherIdx++) {
      const other = hits[otherIdx];
      if (other.lineIdx >= startIdx && other.lineIdx <= endIdx) {
        consumedHitIndices.add(otherIdx);
        if (
          other.strength === 'exact' ||
          (other.strength === 'fuzzy' && bestStrength === 'war_name')
        ) {
          bestStrength = other.strength;
          bestReason = other.reason;
        }
      }
    }

    // Gather clean local lines
    const localLines: Array<{ pageNumber: number; text: string }> = [];
    const pageSet = new Set<number>();
    for (let k = startIdx; k <= endIdx; k++) {
      const cur = indexed[k];
      if (cur.isNoise || cur.isSignatureFooter) continue;
      localLines.push({ pageNumber: cur.pageNumber, text: cur.text });
      pageSet.add(cur.pageNumber);
    }

    // Attach section trailing context (Legenda / Observações / Despacho do OD / Em consequência)
    const rawTrailing = sectionTrailingMap.get(anchor.sectionId) || [];
    const trailingContext: string[] = [];
    if (rawTrailing.length > 0) {
      const localLineSet = new Set(localLines.map((l) => l.text));
      const rowCodes = isTableLikeLine ? extractCodesFromTableRow(anchor.text) : new Set<string>();
      const hasLargeLegend =
        rawTrailing.length > 22 && rawTrailing.some((t) => /^Legenda\s*:/i.test(t.text));

      let insideLegend = false;
      for (const tLine of rawTrailing) {
        if (localLineSet.has(tLine.text)) continue;

        if (/^Legenda\s*:/i.test(tLine.text)) {
          insideLegend = true;
          trailingContext.push(tLine.text);
          continue;
        }
        if (/^(?:Despacho\s+do\s+OD|Observa[çc][õo]es|Em\s+consequ[êe]ncia)/i.test(tLine.text)) {
          insideLegend = false;
          trailingContext.push(tLine.text);
          continue;
        }

        if (insideLegend && hasLargeLegend && rowCodes.size > 0) {
          // Keep ONLY legend entries whose numeric code matches the soldier's row!
          const codeLead = /^0*(\d{1,2})\s*[-–—:.]/.exec(tLine.text);
          if (codeLead) {
            const cNum = String(parseInt(codeLead[1], 10));
            if (rowCodes.has(cNum) || rowCodes.has(cNum.padStart(2, '0'))) {
              trailingContext.push(tLine.text);
            }
          }
        } else {
          trailingContext.push(tLine.text);
        }

        if (trailingContext.length >= 45) break;
      }
    }

    windows.push({
      windowId: windows.length + 1,
      matchStrength: bestStrength,
      matchReason: bestReason,
      part: anchor.part,
      sectionTitle: anchor.sectionTitle,
      subsectionPath: anchor.subsectionPath,
      itemIntro: anchor.itemIntro,
      tableHeader: anchor.tableHeader,
      sourcePages: Array.from(pageSet).sort((a, b) => a - b),
      localLines,
      trailingContext,
      matchedLineText: anchor.text,
    });
  }

  discardedHomonyms.sort((a, b) => a.pageNumber - b.pageNumber);

  return {
    windows,
    discardedHomonyms,
    totalLinesScanned: indexed.length,
  };
}

/**
 * Formats a batch of CandidateWindows into a crisp, zero-noise prompt payload for the AI model.
 */
export function formatCandidateWindowsForPrompt(windows: CandidateWindow[]): string {
  return windows
    .map((w) => {
      const lines: string[] = [
        `=== OCORRÊNCIA CANDIDATA #${w.windowId} (PÁGINAS: ${w.sourcePages.join(', ')}) ===`,
        `PARTE DO BOLETIM: ${w.part || 'Não informada'}`,
        `SEÇÃO ATIVA: ${w.sectionTitle || 'Não informada'}`,
      ];
      if (w.subsectionPath.length > 0) {
        lines.push(`SUBSEÇÃO / HIERARQUIA: ${w.subsectionPath.join(' > ')}`);
      }
      if (w.itemIntro) {
        lines.push(`INTRODUÇÃO DO ITEM ATIVO: ${w.itemIntro}`);
      }
      if (w.tableHeader) {
        lines.push(`CABEÇALHO DA TABELA ATIVA: ${w.tableHeader}`);
      }
      lines.push(`SINAL DETECTADO: ${w.matchReason}`);
      lines.push('TRECHO ORIGINAL DO BOLETIM:');
      let lastPage = -1;
      for (const l of w.localLines) {
        if (l.pageNumber !== lastPage) {
          lines.push(`[[PAGINA ${l.pageNumber}]]`);
          lastPage = l.pageNumber;
        }
        lines.push(l.text);
      }
      if (w.trailingContext.length > 0) {
        lines.push('COMPLEMENTO DA MESMA SEÇÃO (Legenda / Observações / Despacho / Em consequência):');
        lines.push(...w.trailingContext);
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

/**
 * Splits CandidateWindows into compact batches (max ~22,000 chars each) so the AI never suffers
 * lost-in-the-middle degradation even when a soldier appears in 10+ sections of a huge Aditamento.
 */
export function batchCandidateWindows(
  windows: CandidateWindow[],
  maxCharsPerBatch = 22_000
): CandidateWindow[][] {
  if (windows.length === 0) return [];
  const batches: CandidateWindow[][] = [];
  let current: CandidateWindow[] = [];
  let currentChars = 0;

  for (const w of windows) {
    const size = formatCandidateWindowsForPrompt([w]).length;
    if (current.length > 0 && (currentChars + size > maxCharsPerBatch || current.length >= 8)) {
      batches.push(current);
      current = [w];
      currentChars = size;
    } else {
      current.push(w);
      currentChars += size;
    }
  }
  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

/**
 * Post-extraction grounding & anti-hallucination verifier:
 * 1. Verifies each returned occurrence is actually grounded in the source pages (rejects fabrications).
 * 2. Locks deterministic cover-page bulletinMeta so body dates/numbers never corrupt metadata.
 * 3. Returns IDs of any high-confidence ('exact') candidate windows missed by the AI so a targeted retry can recover them.
 */
export function verifyAndGroundOccurrences(params: {
  occurrences: BiExtractedOccurrenceServer[];
  military: BiMilitaryTargetInput;
  pages: BiBulletinPageInput[];
  windows: CandidateWindow[];
  metaResult: EnhancedBulletinMetaResult;
}): {
  verifiedOccurrences: BiExtractedOccurrenceServer[];
  missedExactWindows: CandidateWindow[];
} {
  const { occurrences, military, pages, windows, metaResult } = params;
  const target = buildTargetProfile(military);
  const pageMap = new Map<number, string>();
  for (const p of pages) {
    pageMap.set(p.pageNumber, p.text);
  }

  const verifiedOccurrences: BiExtractedOccurrenceServer[] = [];

  for (const occ of occurrences) {
    // Check grounding in cited sourcePages (+/- 1 page tolerance for page breaks)
    const candidatePages = new Set<number>();
    for (const p of occ.sourcePages) {
      candidatePages.add(p);
      if (p > 1) candidatePages.add(p - 1);
      candidatePages.add(p + 1);
    }

    // If AI omitted sourcePages, allow checking all pages (only if small) or matched windows
    let pageBundleText = '';
    if (candidatePages.size > 0) {
      pageBundleText = Array.from(candidatePages)
        .map((n) => pageMap.get(n) || '')
        .join('\n');
    } else {
      pageBundleText = pages.map((p) => p.text).join('\n');
    }

    const bundleMatch = matchLineAgainstTarget(pageBundleText, target);
    const isGrounded =
      bundleMatch.kind === 'exact' ||
      bundleMatch.kind === 'fuzzy' ||
      bundleMatch.kind === 'war_name';

    if (!isGrounded) {
      // Reject ungrounded / hallucinated occurrence!
      continue;
    }

    // Enforce locked high-confidence cover metadata so body Portaria dates never leak into BI reference
    const fixedOcc: BiExtractedOccurrenceServer = {
      ...occ,
      bulletinNumber: metaResult.hasHighConfidenceNumber
        ? metaResult.meta.bulletinNumber
        : occ.bulletinNumber || metaResult.meta.bulletinNumber,
      bulletinDateIso: metaResult.hasHighConfidenceDate
        ? metaResult.meta.bulletinDateIso
        : occ.bulletinDateIso || metaResult.meta.bulletinDateIso,
      bulletinDay: metaResult.hasHighConfidenceDate
        ? metaResult.meta.bulletinDay
        : occ.bulletinDay ?? metaResult.meta.bulletinDay,
      bulletinMonth: metaResult.hasHighConfidenceDate
        ? metaResult.meta.bulletinMonth
        : occ.bulletinMonth || metaResult.meta.bulletinMonth,
      bulletinYear: metaResult.hasHighConfidenceDate
        ? metaResult.meta.bulletinYear
        : occ.bulletinYear ?? metaResult.meta.bulletinYear,
    };

    verifiedOccurrences.push(fixedOcc);
  }

  // Check recall: did any confirmed 'exact' candidate window get missed?
  const coveredPageSet = new Set<number>();
  for (const occ of verifiedOccurrences) {
    for (const p of occ.sourcePages) coveredPageSet.add(p);
  }

  const missedExactWindows = windows.filter((w) => {
    if (w.matchStrength !== 'exact') return false;
    // Consider covered if any verified occurrence shares a source page AND similar section/table
    const hasCoveringOcc = verifiedOccurrences.some((occ) => {
      const sharesPage = w.sourcePages.some((p) => occ.sourcePages.includes(p));
      if (!sharesPage) return false;
      if (!w.sectionTitle) return true;
      const wSec = stripAccentsUpper(w.sectionTitle).replace(/^\d+\.\s*/, '');
      const occHead = stripAccentsUpper(`${occ.title} ${occ.subtitle}`);
      // If same page has multiple different sections (e.g. Adit 025 or BI 001), verify section token overlap
      const wWords = wSec.split(/\s+/).filter((x) => x.length >= 4);
      if (wWords.length === 0) return true;
      return wWords.some((word) => occHead.includes(word)) || w.sourcePages.length > 1;
    });
    return !hasCoveringOcc;
  });

  return { verifiedOccurrences, missedExactWindows };
}
