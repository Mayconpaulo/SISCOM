/**
 * Organizador inteligente de Cursos e Estágios por ano de realização
 * para o Roteiro de Apresentação de Militares.
 *
 * Aceita texto colado em formatos diversos (ex.: "2021 - Curso...",
 * "Curso... (2022)", "15/03/2020 - Estágio...", blocos agrupados por ano,
 * ou lista separada por ponto e vírgula) e organiza na ordem cronológica:
 *
 * 2020
 * - Curso ...
 * - Estágio ...
 *
 * 2022
 * - Curso ...
 */

const MIN_VALID_YEAR = 1960;
const MAX_VALID_YEAR = 2099;

const STANDALONE_YEAR_RE = /^(?:ANO(?:\s+DE)?\s*[:\-–—]?\s*)?((?:19|20)\d{2})\s*[:\-–—.)]*$/i;
const NO_YEAR_HEADER_RE = /^SEM\s+ANO(?:\s+INFORMADO)?\s*:?$/i;

function isValidYear(num: number): boolean {
  return Number.isInteger(num) && num >= MIN_VALID_YEAR && num <= MAX_VALID_YEAR;
}

function normalizeDedupeKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCourseItemText(raw: string): string {
  return raw
    .replace(/^[\s•●▪◦‣–—\-*]+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/^[\s\-–—:;,.|/]+/, '')
    .replace(/[\s\-–—:;,|/]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Extracts a year from a line and returns the cleaned course/internship description.
 */
function extractYearAndCourse(line: string): { year: number | null; text: string } {
  const trimmed = line.replace(/^[\s•●▪◦‣–—\-*]+/, '').trim();
  if (!trimmed) return { year: null, text: '' };

  // 1. Leading Brazilian date: "15/03/2022 - Curso..." or "03/2022 - Curso..."
  const leadingDate = trimmed.match(
    /^(?:\d{1,2}\/)?\d{1,2}\/((?:19|20)\d{2})(?:\s*[-–—:|/,]\s*|\s+)(.+)$/
  );
  if (leadingDate) {
    const y = Number(leadingDate[1]);
    if (isValidYear(y)) {
      return { year: y, text: cleanCourseItemText(leadingDate[2]) };
    }
  }

  // 2. Leading year: "2022 - Curso..." or "(2022) Curso..." or "2022: Curso..."
  const leadingYear = trimmed.match(
    /^(?:\(|\[)?((?:19|20)\d{2})(?:\)|\])?(?:\s*[-–—:|/,]\s*|\s+)(.+)$/
  );
  if (leadingYear) {
    const y = Number(leadingYear[1]);
    if (isValidYear(y)) {
      return { year: y, text: cleanCourseItemText(leadingYear[2]) };
    }
  }

  // 3. Trailing year in parentheses/brackets: "Curso... (2022)" or "Curso... (10/04/2022)"
  const trailingParen = trimmed.match(
    /^(.+?)\s*[(\[]\s*(?:(?:\d{1,2}\/)?\d{1,2}\/)?((?:19|20)\d{2})\s*[)\]]\s*[.;,]?$/
  );
  if (trailingParen) {
    const y = Number(trailingParen[2]);
    if (isValidYear(y)) {
      return { year: y, text: cleanCourseItemText(trailingParen[1]) };
    }
  }

  // 4. Trailing date or year after separator: "Curso... - 15/03/2022" or "Curso... - 2022" or "Curso... em 2022"
  const trailingSep = trimmed.match(
    /^(.+?)(?:\s*[-–—:|/,]\s*|\s+(?:em|ano|conclu[ií]do\s+em|realizado\s+em)\s+)(?:(?:\d{1,2}\/)?\d{1,2}\/)?((?:19|20)\d{2})\s*[.;,]?$/i
  );
  if (trailingSep) {
    const y = Number(trailingSep[2]);
    if (isValidYear(y)) {
      return { year: y, text: cleanCourseItemText(trailingSep[1]) };
    }
  }

  // 5. Trailing standalone year separated by whitespace: "Curso Básico Paraquedista 2021"
  const trailingSpaceYear = trimmed.match(/^(.+?)\s+((?:19|20)\d{2})\s*[.;,]?$/);
  if (trailingSpaceYear) {
    const y = Number(trailingSpaceYear[2]);
    if (isValidYear(y)) {
      return { year: y, text: cleanCourseItemText(trailingSpaceYear[1]) };
    }
  }

  // 6. Any Brazilian date DD/MM/YYYY or MM/YYYY inside the line
  const inlineDate = trimmed.match(/\b(?:\d{1,2}\/)?\d{1,2}\/((?:19|20)\d{2})\b/);
  if (inlineDate) {
    const y = Number(inlineDate[1]);
    if (isValidYear(y)) {
      const stripped = trimmed
        .replace(inlineDate[0], '')
        .replace(/\(\s*\)/g, '')
        .replace(/\[\s*\]/g, '');
      return { year: y, text: cleanCourseItemText(stripped) };
    }
  }

  // 7. Any standalone 4-digit year inside the text (prefer the last valid year)
  const allYears = Array.from(trimmed.matchAll(/\b((?:19|20)\d{2})\b/g))
    .map((m) => Number(m[1]))
    .filter(isValidYear);
  if (allYears.length > 0) {
    const y = allYears[allYears.length - 1];
    const stripped = trimmed
      .replace(new RegExp(`\\(?\\b${y}\\b\\)?`), '')
      .replace(/\(\s*\)/g, '')
      .replace(/\[\s*\]/g, '');
    return { year: y, text: cleanCourseItemText(stripped) };
  }

  return { year: null, text: cleanCourseItemText(trimmed) };
}

/**
 * Splits lines that contain multiple semicolon-separated dated entries
 * (e.g. "2021 - Curso A; 2019 - Estágio B") into individual lines.
 */
function expandRawInputLines(rawText: string): string[] {
  const lines: string[] = [];
  for (const rawLine of rawText.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Ignore redundant heading line if user pasted "CURSOS E ESTÁGIOS:"
    if (/^CURSOS\s+E\s+EST[ÁA]GIOS\s*:?$/i.test(trimmed)) {
      continue;
    }

    if (trimmed.includes(';')) {
      const parts = trimmed
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length > 1) {
        lines.push(...parts);
        continue;
      }
    }

    lines.push(trimmed);
  }
  return lines;
}

export interface CoursesOrganizeResult {
  formatted: string;
  yearsCount: number;
  itemsCount: number;
  undatedCount: number;
}

export function organizeCoursesAndInternshipsByYearDetailed(
  rawText: string
): CoursesOrganizeResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { formatted: '', yearsCount: 0, itemsCount: 0, undatedCount: 0 };
  }

  const lines = expandRawInputLines(trimmed);
  const byYear = new Map<number, string[]>();
  const seenByYear = new Map<number, Set<string>>();
  const undated: string[] = [];
  const seenUndated = new Set<string>();

  let currentYearContext: number | null = null;
  let totalItems = 0;

  const pushToYear = (year: number, itemText: string) => {
    const clean = cleanCourseItemText(itemText);
    if (!clean) return;
    const key = normalizeDedupeKey(clean);
    let seen = seenByYear.get(year);
    if (!seen) {
      seen = new Set<string>();
      seenByYear.set(year, seen);
    }
    if (key && seen.has(key)) return;
    if (key) seen.add(key);

    const list = byYear.get(year) || [];
    list.push(clean);
    byYear.set(year, list);
    totalItems += 1;
  };

  const pushUndated = (itemText: string) => {
    const clean = cleanCourseItemText(itemText);
    if (!clean) return;
    const key = normalizeDedupeKey(clean);
    if (key && seenUndated.has(key)) return;
    if (key) seenUndated.add(key);
    undated.push(clean);
    totalItems += 1;
  };

  for (const line of lines) {
    if (NO_YEAR_HEADER_RE.test(line)) {
      currentYearContext = null;
      continue;
    }

    const standaloneMatch = line.match(STANDALONE_YEAR_RE);
    if (standaloneMatch) {
      const y = Number(standaloneMatch[1]);
      if (isValidYear(y)) {
        currentYearContext = y;
        continue;
      }
    }

    const extracted = extractYearAndCourse(line);
    if (extracted.year !== null) {
      if (extracted.text) {
        pushToYear(extracted.year, extracted.text);
      } else {
        currentYearContext = extracted.year;
      }
      continue;
    }

    if (currentYearContext !== null) {
      pushToYear(currentYearContext, extracted.text || line);
    } else {
      pushUndated(extracted.text || line);
    }
  }

  const sortedYears = Array.from(byYear.keys()).sort((a, b) => a - b);
  const sections: string[] = [];

  for (const year of sortedYears) {
    const items = byYear.get(year) || [];
    if (items.length === 0) continue;
    sections.push([String(year), ...items.map((item) => `- ${item}`)].join('\n'));
  }

  if (undated.length > 0) {
    if (sections.length > 0) {
      sections.push(['SEM ANO INFORMADO', ...undated.map((item) => `- ${item}`)].join('\n'));
    } else {
      sections.push(undated.map((item) => `- ${item}`).join('\n'));
    }
  }

  return {
    formatted: sections.join('\n\n'),
    yearsCount: sortedYears.length,
    itemsCount: totalItems,
    undatedCount: undated.length,
  };
}

export function organizeCoursesAndInternshipsByYear(rawText: string): string {
  return organizeCoursesAndInternshipsByYearDetailed(rawText).formatted;
}
