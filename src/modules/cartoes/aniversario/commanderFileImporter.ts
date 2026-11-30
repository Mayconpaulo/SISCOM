import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { auth } from '../../../core/auth/firebase';
import {
  type CommanderImportDraftRow,
  type ExtractedCommanderCandidate,
  type OmCommander,
  findDuplicateCommander,
} from './commanderTypes';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PageImagePayload {
  mimeType: string;
  dataBase64: string;
}

export interface CommanderImportExtractionResult {
  fileName: string;
  rows: CommanderImportDraftRow[];
  usedVisionOcr: boolean;
}

const MAX_VISION_PAGES = 12;
const MAX_RAW_TEXT_CHARS = 115_000;

export const COMMANDER_IMPORT_ACCEPT =
  '.pdf,.doc,.docx,.odt,.rtf,.xls,.xlsx,.ods,.csv,.txt,.png,.jpg,.jpeg,.webp';

function decodeBufferBestEffort(buffer: ArrayBuffer): string {
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return utf8.replace(/^\uFEFF/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

function stripRtfFormatting(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\line/g, '\n')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractReadableStringsFromLegacyBinary(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const runs: string[] = [];

  // Extract UTF-16LE readable text runs (common in .doc and .xls)
  let current = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if (
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 255) ||
      code === 9 ||
      code === 10 ||
      code === 13
    ) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 3) {
        runs.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 3) runs.push(current.trim());

  // Also check Latin-1 runs if UTF-16LE found very little
  if (runs.join('\n').length < 80) {
    let latin = '';
    const latinRuns: string[] = [];
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if ((b >= 32 && b <= 126) || (b >= 192 && b <= 255) || b === 9 || b === 10 || b === 13) {
        latin += String.fromCharCode(b);
      } else {
        if (latin.trim().length >= 4) latinRuns.push(latin.trim());
        latin = '';
      }
    }
    if (latin.trim().length >= 4) latinRuns.push(latin.trim());
    if (latinRuns.join('\n').length > runs.join('\n').length) {
      return latinRuns.join('\n').slice(0, MAX_RAW_TEXT_CHARS);
    }
  }

  return runs.join('\n').slice(0, MAX_RAW_TEXT_CHARS);
}

function parseXmlDocument(xmlText: string): Document {
  return new DOMParser().parseFromString(xmlText, 'application/xml');
}

function getLocalName(node: Element): string {
  return node.localName || node.nodeName.split(':').pop() || node.nodeName;
}

async function extractDocxText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Arquivo Word (.docx) inválido ou sem documento principal.');
  }
  const xml = await docFile.async('string');
  const parsed = parseXmlDocument(xml);
  const body = parsed.getElementsByTagNameNS('*', 'body')[0] || parsed.documentElement;
  const lines: string[] = [];

  const extractParagraphText = (el: Element): string => {
    const pieces: string[] = [];
    const walk = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const elem = node as Element;
        const local = getLocalName(elem);
        if (local === 't') {
          pieces.push(elem.textContent || '');
          return;
        }
        if (local === 'tab') {
          pieces.push('\t');
          return;
        }
        if (local === 'br' || local === 'cr') {
          pieces.push(' ');
          return;
        }
      }
      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]);
      }
    };
    walk(el);
    return pieces.join('').replace(/\s+/g, ' ').trim();
  };

  for (let i = 0; i < body.childNodes.length; i++) {
    const child = body.childNodes[i];
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const elem = child as Element;
    const local = getLocalName(elem);

    if (local === 'p') {
      const txt = extractParagraphText(elem);
      if (txt) lines.push(txt);
    } else if (local === 'tbl') {
      const rows = Array.from(elem.getElementsByTagNameNS('*', 'tr'));
      for (const row of rows) {
        const cells = Array.from(row.getElementsByTagNameNS('*', 'tc'));
        const cellTexts = cells
          .map((cell) => {
            const paras = Array.from(cell.getElementsByTagNameNS('*', 'p'))
              .map(extractParagraphText)
              .filter(Boolean);
            return paras.join(' / ');
          })
          .map((t) => t.trim());
        if (cellTexts.some(Boolean)) {
          lines.push(cellTexts.join(' | '));
        }
      }
    }
  }

  return lines.join('\n').slice(0, MAX_RAW_TEXT_CHARS);
}

function excelSerialToBrDate(serial: number): string {
  // Excel epoch starts at 1899-12-30 (accounting for Excel's 1900 leap year bug)
  const utcMs = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400 * 1000;
  const d = new Date(utcMs);
  if (Number.isNaN(d.getTime())) return String(serial);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let index = 0;
  for (let i = 0; i < letters.length; i++) {
    index = index * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, index - 1);
}

async function extractXlsxText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);

  // 1. Parse shared strings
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

  // 2. Detect date-formatted cell style indices from xl/styles.xml
  const dateStyleIndexes = new Set<number>();
  const stylesFile = zip.file('xl/styles.xml');
  if (stylesFile) {
    const stylesXml = await stylesFile.async('string');
    const sdoc = parseXmlDocument(stylesXml);
    const customDateFmtIds = new Set<number>();
    const numFmts = Array.from(sdoc.getElementsByTagNameNS('*', 'numFmt'));
    for (const nf of numFmts) {
      const id = Number(nf.getAttribute('numFmtId'));
      const code = (nf.getAttribute('formatCode') || '').toLowerCase();
      if (/[dmy]/.test(code) && !/\[h\]/.test(code)) {
        customDateFmtIds.add(id);
      }
    }
    const cellXfs = sdoc.getElementsByTagNameNS('*', 'cellXfs')[0];
    if (cellXfs) {
      const xfs = Array.from(cellXfs.getElementsByTagNameNS('*', 'xf'));
      xfs.forEach((xf, idx) => {
        const fmtId = Number(xf.getAttribute('numFmtId'));
        if ((fmtId >= 14 && fmtId <= 22) || customDateFmtIds.has(fmtId)) {
          dateStyleIndexes.add(idx);
        }
      });
    }
  }

  // 3. Parse all worksheets in order
  const sheetPaths = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(p))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (sheetPaths.length === 0) {
    throw new Error('Nenhuma planilha encontrada no arquivo Excel (.xlsx).');
  }

  const allLines: string[] = [];

  for (const path of sheetPaths) {
    const sheetFile = zip.file(path);
    if (!sheetFile) continue;
    const sheetXml = await sheetFile.async('string');
    const doc = parseXmlDocument(sheetXml);
    const rows = Array.from(doc.getElementsByTagNameNS('*', 'row'));

    if (sheetPaths.length > 1) {
      allLines.push(`--- ${path.replace(/^xl\/worksheets\/|\.xml$/g, '')} ---`);
    }

    for (const row of rows) {
      const cells = Array.from(row.getElementsByTagNameNS('*', 'c'));
      const rowValues: string[] = [];

      for (const cell of cells) {
        const ref = cell.getAttribute('r') || '';
        const colIdx = ref ? colRefToIndex(ref) : rowValues.length;
        const type = cell.getAttribute('t') || '';
        const styleIdx = Number(cell.getAttribute('s') ?? -1);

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
          const raw = (vNode?.textContent || '').trim();
          if (raw && type !== 'str' && dateStyleIndexes.has(styleIdx)) {
            const serial = Number(raw);
            if (Number.isFinite(serial) && serial > 1 && serial < 90000) {
              value = excelSerialToBrDate(serial);
            } else {
              value = raw;
            }
          } else {
            value = raw;
          }
        }

        while (rowValues.length < colIdx) rowValues.push('');
        rowValues[colIdx] = value.replace(/\s+/g, ' ').trim();
      }

      if (rowValues.some(Boolean)) {
        allLines.push(rowValues.join(' | '));
      }
    }
  }

  return allLines.join('\n').slice(0, MAX_RAW_TEXT_CHARS);
}

async function extractOpenDocumentText(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Arquivo OpenDocument (.odt/.ods) inválido.');
  }
  const xml = await contentFile.async('string');
  const doc = parseXmlDocument(xml);
  const lines: string[] = [];

  const rows = Array.from(doc.getElementsByTagNameNS('*', 'table-row'));
  if (rows.length > 0) {
    for (const row of rows) {
      const cells = Array.from(row.getElementsByTagNameNS('*', 'table-cell'));
      const vals = cells.map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim());
      if (vals.some(Boolean)) {
        lines.push(vals.join(' | '));
      }
    }
  } else {
    const paras = Array.from(doc.getElementsByTagNameNS('*', 'p'));
    for (const p of paras) {
      const txt = (p.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) lines.push(txt);
    }
  }

  return lines.join('\n').slice(0, MAX_RAW_TEXT_CHARS);
}

async function extractPdfContent(
  buffer: ArrayBuffer,
  onProgress?: (pct: number, label: string) => void
): Promise<{ rawText: string; pageImages: PageImagePayload[] }> {
  const data = new Uint8Array(buffer);
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const numPages = pdf.numPages;

  const pageTextBlocks: string[] = [];
  const lowTextPages: number[] = [];

  for (let p = 1; p <= numPages; p++) {
    onProgress?.(
      Math.round(10 + (p / numPages) * 30),
      `Lendo texto do PDF (página ${p}/${numPages})...`
    );
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    // Group PDF text items by Y row to keep tabular columns aligned
    const rowBuckets: { y: number; items: { x: number; text: string }[] }[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const x = item.transform?.[4] ?? 0;
      const y = item.transform?.[5] ?? 0;
      let bucket = rowBuckets.find((b) => Math.abs(b.y - y) <= 4);
      if (!bucket) {
        bucket = { y, items: [] };
        rowBuckets.push(bucket);
      }
      bucket.items.push({ x, text: item.str.trim() });
    }

    rowBuckets.sort((a, b) => b.y - a.y);
    const pageLines = rowBuckets
      .map((bucket) => {
        bucket.items.sort((a, b) => a.x - b.x);
        // Separate distant columns with " | "
        let line = '';
        let prevX = -999;
        for (const it of bucket.items) {
          if (line && it.x - prevX > 36) {
            line += ' | ';
          } else if (line) {
            line += ' ';
          }
          line += it.text;
          prevX = it.x + it.text.length * 4.5;
        }
        return line.trim();
      })
      .filter(Boolean);

    const joined = pageLines.join('\n');
    pageTextBlocks.push(`=== PÁGINA ${p} ===\n${joined}`);

    if (joined.replace(/\s+/g, '').length < 45) {
      lowTextPages.push(p);
    }
  }

  // Render scanned / image-heavy PDF pages for Gemini Vision OCR
  const pageImages: PageImagePayload[] = [];
  if (lowTextPages.length > 0 && typeof document !== 'undefined') {
    const pagesToRender = lowTextPages.slice(0, MAX_VISION_PAGES);
    for (let idx = 0; idx < pagesToRender.length; idx++) {
      const pageNum = pagesToRender[idx];
      onProgress?.(
        Math.round(42 + ((idx + 1) / pagesToRender.length) * 24),
        `Preparando OCR visual da página ${pageNum}/${numPages}...`
      );
      const page = await pdf.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.75 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
      const base64 = dataUrl.split(',')[1] || '';
      if (base64) {
        pageImages.push({ mimeType: 'image/jpeg', dataBase64: base64 });
      }
    }
  }

  return {
    rawText: pageTextBlocks.join('\n\n').slice(0, MAX_RAW_TEXT_CHARS),
    pageImages,
  };
}

async function encodeImageFileForOcr(file: File): Promise<PageImagePayload> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Falha ao abrir a imagem enviada.'));
      el.src = objectUrl;
    });

    const maxEdge = 2000;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxEdge || height > maxEdge) {
      if (width >= height) {
        height = Math.max(1, Math.round((height * maxEdge) / width));
        width = maxEdge;
      } else {
        width = Math.max(1, Math.round((width * maxEdge) / height));
        height = maxEdge;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
    const dataBase64 = dataUrl.split(',')[1] || '';
    return { mimeType: 'image/jpeg', dataBase64 };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractCommandersFromFile(
  file: File,
  existingCommanders: OmCommander[],
  onProgress?: (pct: number, label: string) => void
): Promise<CommanderImportExtractionResult> {
  const lower = file.name.toLowerCase();
  let rawText = '';
  let pageImages: PageImagePayload[] = [];

  onProgress?.(8, `Lendo arquivo "${file.name}"...`);

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    const buffer = await file.arrayBuffer();
    const res = await extractPdfContent(buffer, onProgress);
    rawText = res.rawText;
    pageImages = res.pageImages;
  } else if (lower.endsWith('.docx')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Extraindo tabelas e textos do documento Word...');
    rawText = await extractDocxText(buffer);
  } else if (lower.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Lendo planilhas do Excel...');
    rawText = await extractXlsxText(buffer);
  } else if (lower.endsWith('.odt') || lower.endsWith('.ods')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Extraindo dados do documento OpenDocument...');
    rawText = await extractOpenDocumentText(buffer);
  } else if (lower.endsWith('.rtf')) {
    const buffer = await file.arrayBuffer();
    rawText = stripRtfFormatting(decodeBufferBestEffort(buffer)).slice(0, MAX_RAW_TEXT_CHARS);
  } else if (lower.endsWith('.doc') || lower.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Extraindo texto do formato legado (.doc/.xls)...');
    rawText = extractReadableStringsFromLegacyBinary(buffer);
  } else if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    file.type.startsWith('image/')
  ) {
    onProgress?.(35, 'Preparando imagem para leitura OCR por IA...');
    pageImages = [await encodeImageFileForOcr(file)];
  } else {
    // CSV, TXT, TSV, etc.
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Decodificando arquivo de texto/planilha...');
    rawText = decodeBufferBestEffort(buffer).slice(0, MAX_RAW_TEXT_CHARS);
  }

  if (!rawText.trim() && pageImages.length === 0) {
    throw new Error(
      'Não foi possível extrair conteúdo legível deste arquivo. Verifique se o documento não está vazio ou protegido por senha.'
    );
  }

  onProgress?.(
    70,
    pageImages.length > 0
      ? 'Analisando relação de comandantes com IA + OCR...'
      : 'Identificando comandantes, postos, OMs e datas com IA...'
  );

  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Sessão expirada. Faça login novamente no SISCOM para importar relações.');
  }

  const response = await fetch('/api/cartoes/extract-commanders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      fileName: file.name,
      rawText,
      pageImages,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string;
    records?: ExtractedCommanderCandidate[];
  };

  if (!response.ok) {
    throw new Error(
      payload.error || `Falha na extração inteligente (HTTP ${response.status}).`
    );
  }

  const candidates = Array.isArray(payload.records) ? payload.records : [];
  onProgress?.(94, 'Verificando duplicidades com a base existente...');

  const rows: CommanderImportDraftRow[] = candidates.map((rec, idx) => {
    const dup = findDuplicateCommander(
      {
        fullName: rec.fullName,
        omName: rec.omName,
        birthDay: rec.birthDay,
        birthMonth: rec.birthMonth,
      },
      existingCommanders
    );

    const doubts = new Set(rec.doubtfulFields || []);
    if (!rec.fullName.trim()) doubts.add('fullName');
    if (!rec.omName.trim()) doubts.add('omName');
    if (!rec.birthDay) doubts.add('birthDay');
    if (!rec.birthMonth) doubts.add('birthMonth');

    return {
      rowId: `imp_${Date.now().toString(36)}_${idx}`,
      selected: true,
      fullName: rec.fullName || '',
      rank: rec.rank || '',
      branch: rec.branch || '',
      birthDay: rec.birthDay > 0 ? String(rec.birthDay) : '',
      birthMonth: rec.birthMonth > 0 ? String(rec.birthMonth) : '',
      birthYear: rec.birthYear > 0 ? String(rec.birthYear) : '',
      birthDateRaw: rec.birthDateRaw || '',
      omName: rec.omName || '',
      doubtfulFields: Array.from(doubts),
      notes: rec.notes || '',
      duplicateMatchId: dup ? dup.commander.id : null,
      duplicateReason: dup ? dup.reason : null,
      duplicateAction: dup ? 'update' : 'create_new',
    };
  });

  onProgress?.(100, 'Conferência pronta.');

  return {
    fileName: file.name,
    rows,
    usedVisionOcr: pageImages.length > 0,
  };
}
