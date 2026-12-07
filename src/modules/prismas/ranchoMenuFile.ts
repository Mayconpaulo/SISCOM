import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_RANCHO_ITEMS = 200;

/** Separa o texto colado em itens: uma linha por item, sem linhas vazias. */
export function parseRanchoMenuText(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .slice(0, MAX_RANCHO_ITEMS);
}

interface PdfTextItemLike {
  str: string;
  transform: number[];
}

/** Extrai as linhas de texto de um PDF (uma linha por linha visual do documento). */
export async function extractRanchoMenuFromPdf(file: File): Promise<string[]> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buffer) }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const chunks: { text: string; x: number; y: number }[] = [];
      for (const rawItem of content.items) {
        const item = rawItem as PdfTextItemLike;
        if (typeof item.str !== 'string') continue;
        const text = item.str.replace(/\u00a0/g, ' ');
        if (!text.trim()) continue;
        chunks.push({
          text,
          x: item.transform?.[4] ?? 0,
          y: item.transform?.[5] ?? 0,
        });
      }
      // Agrupa os pedaços por linha visual (mesma altura, de cima para baixo)
      chunks.sort((a, b) => b.y - a.y || a.x - b.x);
      const rows: { text: string; x: number; y: number }[][] = [];
      for (const chunk of chunks) {
        const last = rows[rows.length - 1];
        if (!last || Math.abs(last[0].y - chunk.y) > 3.5) {
          rows.push([chunk]);
        } else {
          last.push(chunk);
        }
      }
      for (const row of rows) {
        const joined = [...row]
          .sort((a, b) => a.x - b.x)
          .map((c) => c.text)
          .join(' ')
          .replace(/[ \t]+/g, ' ')
          .trim();
        if (joined) lines.push(joined);
      }
  }
  return parseRanchoMenuText(lines.join('\n'));
}

export async function extractRanchoMenuFromTxt(file: File): Promise<string[]> {
  const text = await file.text();
  return parseRanchoMenuText(text);
}

/** Lê um arquivo de cardápio (.txt ou .pdf) e devolve os itens. */
export async function extractRanchoMenuFromFile(file: File): Promise<string[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    return extractRanchoMenuFromPdf(file);
  }
  if (name.endsWith('.txt') || file.type.startsWith('text/')) {
    return extractRanchoMenuFromTxt(file);
  }
  throw new Error('Formato não suportado. Envie um arquivo .txt ou .pdf.');
}
