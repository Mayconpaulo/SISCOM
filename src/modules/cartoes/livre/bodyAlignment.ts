import type { CartaoLivreBodyAlign } from './cartaoLivreTypes';

export interface BodyParagraph {
  text: string;
  align: CartaoLivreBodyAlign;
}

const ALIGN_PREFIX_RE = /^\[\[align:(left|center|right|justify)\]\]/;

export function isValidBodyAlign(value: string): value is CartaoLivreBodyAlign {
  return value === 'left' || value === 'center' || value === 'right' || value === 'justify';
}

export function parseBodyParagraphs(
  raw: string,
  defaultAlign: CartaoLivreBodyAlign
): BodyParagraph[] {
  const normalized = (raw ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return normalized.split('\n').map((line) => {
    const match = ALIGN_PREFIX_RE.exec(line);
    if (match && isValidBodyAlign(match[1])) {
      return {
        text: line.slice(match[0].length),
        align: match[1],
      };
    }
    return {
      text: line,
      align: defaultAlign,
    };
  });
}

export function serializeBodyParagraphs(
  paragraphs: BodyParagraph[],
  defaultAlign: CartaoLivreBodyAlign
): string {
  if (paragraphs.length === 0) return '';
  return paragraphs
    .map((para) => {
      const cleanText = para.text.replace(/\r?\n/g, ' ');
      if (para.align !== defaultAlign) {
        return `[[align:${para.align}]]${cleanText}`;
      }
      return cleanText;
    })
    .join('\n');
}

export function stripBodyAlignmentMarkers(raw: string): string {
  return (raw ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.replace(ALIGN_PREFIX_RE, ''))
    .join('\n');
}

export function applyAlignToAllParagraphs(
  raw: string,
  _align: CartaoLivreBodyAlign
): string {
  return stripBodyAlignmentMarkers(raw);
}

export function hasMixedBodyAlignments(
  raw: string,
  defaultAlign: CartaoLivreBodyAlign
): boolean {
  const paragraphs = parseBodyParagraphs(raw, defaultAlign);
  const nonEmpty = paragraphs.filter((p) => p.text.trim().length > 0);
  if (nonEmpty.length === 0) {
    return paragraphs.some((p) => p.align !== defaultAlign);
  }
  const first = nonEmpty[0].align;
  return nonEmpty.some((p) => p.align !== first) || first !== defaultAlign;
}
