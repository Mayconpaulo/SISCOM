import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { auth } from '../../core/auth/firebase';
import {
  type PromocaoBulletinBlock,
  type PromocaoMilitary,
  createRoteiroId,
} from './roteirosTypes';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PageImagePayload {
  mimeType: string;
  dataBase64: string;
}

interface ExtractedBulletinPayload {
  sourceReference?: string;
  transcriptionText?: string;
}

interface ExtractedMilitaryPayload {
  previousRank?: string;
  newRank?: string;
  branch?: string;
  warName?: string;
  fullName?: string;
  criterionOrDate?: string;
}

export interface RoteiroPromocaoImportResult {
  fileName: string;
  bulletins: PromocaoBulletinBlock[];
  promotedMilitary: PromocaoMilitary[];
  usedVisionOcr: boolean;
}

const MAX_VISION_PAGES = 12;
const MAX_RAW_TEXT_CHARS = 115_000;

export const ROTEIRO_PROMOCAO_IMPORT_ACCEPT =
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
      if (current.trim().length >= 3) runs.push(current.trim());
      current = '';
    }
  }
  if (current.trim().length >= 3) runs.push(current.trim());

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

async function extractDocxTextWithBold(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Arquivo Word (.docx) inválido ou sem documento principal.');
  }
  const xml = await docFile.async('string');
  const parsed = parseXmlDocument(xml);
  const body = parsed.getElementsByTagNameNS('*', 'body')[0] || parsed.documentElement;
  const lines: string[] = [];

  const isRunBold = (rEl: Element): boolean => {
    for (let i = 0; i < rEl.childNodes.length; i++) {
      const ch = rEl.childNodes[i];
      if (ch.nodeType !== Node.ELEMENT_NODE) continue;
      if (getLocalName(ch as Element) === 'rPr') {
        const rPr = ch as Element;
        for (let j = 0; j < rPr.childNodes.length; j++) {
          const prop = rPr.childNodes[j];
          if (prop.nodeType !== Node.ELEMENT_NODE) continue;
          const pEl = prop as Element;
          const local = getLocalName(pEl);
          if (local === 'b' || local === 'u') {
            const val = (pEl.getAttribute('w:val') || pEl.getAttribute('val') || '').toLowerCase();
            if (val !== '0' && val !== 'false' && val !== 'none') return true;
          }
        }
      }
    }
    return false;
  };

  const extractParagraphText = (pEl: Element): string => {
    const tokens: { text: string; bold: boolean }[] = [];
    const walk = (node: Node, bold: boolean) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const elem = node as Element;
        const local = getLocalName(elem);
        if (local === 'r') {
          const runBold = bold || isRunBold(elem);
          for (let i = 0; i < elem.childNodes.length; i++) {
            walk(elem.childNodes[i], runBold);
          }
          return;
        }
        if (local === 't') {
          const t = elem.textContent || '';
          if (t) tokens.push({ text: t, bold });
          return;
        }
        if (local === 'tab') {
          tokens.push({ text: '\t', bold: false });
          return;
        }
        if (local === 'br' || local === 'cr') {
          tokens.push({ text: ' ', bold: false });
          return;
        }
      }
      for (let i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i], bold);
      }
    };
    walk(pEl, false);

    const merged: { text: string; bold: boolean }[] = [];
    for (const tk of tokens) {
      const prev = merged[merged.length - 1];
      if (prev && prev.bold === tk.bold) {
        prev.text += tk.text;
      } else {
        merged.push({ ...tk });
      }
    }

    const hasBold = merged.some((m) => m.bold && m.text.trim().length > 0);
    const hasNormal = merged.some((m) => !m.bold && m.text.trim().length > 0);

    return merged
      .map((m) => {
        if (hasBold && hasNormal && m.bold && m.text.trim()) {
          const lead = m.text.match(/^\s*/)?.[0] || '';
          const trail = m.text.match(/\s*$/)?.[0] || '';
          return `${lead}**${m.text.trim()}**${trail}`;
        }
        return m.text;
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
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

  if (sheetPaths.length === 0) {
    throw new Error('Nenhuma planilha encontrada no arquivo Excel (.xlsx).');
  }

  const allLines: string[] = [];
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
        allLines.push(rowValues.join(' | '));
      }
    }
  }

  return allLines.join('\n').slice(0, MAX_RAW_TEXT_CHARS);
}

async function extractOpenDocumentTextWithBold(buffer: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const contentFile = zip.file('content.xml');
  if (!contentFile) {
    throw new Error('Arquivo OpenDocument (.odt/.ods) inválido.');
  }
  const xml = await contentFile.async('string');
  const doc = parseXmlDocument(xml);

  const boldStyleNames = new Set<string>();
  const styleNodes = Array.from(doc.getElementsByTagNameNS('*', 'style'));
  for (const st of styleNodes) {
    const name = st.getAttribute('style:name') || st.getAttribute('name') || '';
    if (!name) continue;
    const textProps = Array.from(st.getElementsByTagNameNS('*', 'text-properties'));
    for (const tp of textProps) {
      const weight = (tp.getAttribute('fo:font-weight') || '').toLowerCase();
      const ul = (tp.getAttribute('style:text-underline-style') || '').toLowerCase();
      if (weight === 'bold' || Number(weight) >= 600 || (ul && ul !== 'none')) {
        boldStyleNames.add(name);
      }
    }
  }

  const extractPara = (pEl: Element): string => {
    const tokens: { text: string; bold: boolean }[] = [];
    const walk = (node: Node, bold: boolean) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const t = node.textContent || '';
        if (t) tokens.push({ text: t, bold });
        return;
      }
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        const local = getLocalName(el);
        if (local === 's') {
          const c = Number(el.getAttribute('text:c') || '1') || 1;
          tokens.push({ text: ' '.repeat(c), bold });
          return;
        }
        if (local === 'tab') {
          tokens.push({ text: '\t', bold: false });
          return;
        }
        const styleName = el.getAttribute('text:style-name') || '';
        const nextBold = bold || boldStyleNames.has(styleName);
        for (let i = 0; i < el.childNodes.length; i++) {
          walk(el.childNodes[i], nextBold);
        }
      }
    };
    walk(pEl, false);

    const merged: { text: string; bold: boolean }[] = [];
    for (const tk of tokens) {
      const prev = merged[merged.length - 1];
      if (prev && prev.bold === tk.bold) {
        prev.text += tk.text;
      } else {
        merged.push({ ...tk });
      }
    }

    const hasBold = merged.some((m) => m.bold && m.text.trim().length > 0);
    const hasNormal = merged.some((m) => !m.bold && m.text.trim().length > 0);

    return merged
      .map((m) => {
        if (hasBold && hasNormal && m.bold && m.text.trim()) {
          const lead = m.text.match(/^\s*/)?.[0] || '';
          const trail = m.text.match(/\s*$/)?.[0] || '';
          return `${lead}**${m.text.trim()}**${trail}`;
        }
        return m.text;
      })
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const lines: string[] = [];
  const rows = Array.from(doc.getElementsByTagNameNS('*', 'table-row'));
  if (rows.length > 0) {
    for (const row of rows) {
      const cells = Array.from(row.getElementsByTagNameNS('*', 'table-cell'));
      const vals = cells.map((cell) => {
        const ps = Array.from(cell.getElementsByTagNameNS('*', 'p'))
          .map(extractPara)
          .filter(Boolean);
        return ps.join(' / ');
      });
      if (vals.some(Boolean)) lines.push(vals.join(' | '));
    }
  } else {
    const paras = Array.from(doc.getElementsByTagNameNS('*', 'p'));
    for (const p of paras) {
      const txt = extractPara(p);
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
      Math.round(10 + (p / numPages) * 32),
      `Lendo texto do PDF (página ${p}/${numPages})...`
    );
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    const boldFontKeys = new Set<string>();
    const stylesMap = (content.styles || {}) as Record<string, { fontFamily?: string }>;
    for (const [fontKey, styleObj] of Object.entries(stylesMap)) {
      const fam = `${fontKey} ${styleObj?.fontFamily || ''}`;
      if (/bold|black|heavy|demi|-b\b|bd\b/i.test(fam)) {
        boldFontKeys.add(fontKey);
      }
    }

    const rowBuckets: { y: number; items: { x: number; text: string; bold: boolean }[] }[] = [];
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const x = item.transform?.[4] ?? 0;
      const y = item.transform?.[5] ?? 0;
      const fontName = 'fontName' in item && typeof item.fontName === 'string' ? item.fontName : '';
      const bold = boldFontKeys.has(fontName) || /bold|black|heavy/i.test(fontName);

      let bucket = rowBuckets.find((b) => Math.abs(b.y - y) <= 4);
      if (!bucket) {
        bucket = { y, items: [] };
        rowBuckets.push(bucket);
      }
      bucket.items.push({ x, text: item.str.trim(), bold });
    }

    rowBuckets.sort((a, b) => b.y - a.y);
    const pageLines = rowBuckets
      .map((bucket) => {
        bucket.items.sort((a, b) => a.x - b.x);
        const hasBold = bucket.items.some((i) => i.bold);
        const hasNormal = bucket.items.some((i) => !i.bold);
        const markBold = hasBold && hasNormal;

        let line = '';
        let prevX = -999;
        for (const it of bucket.items) {
          if (line && it.x - prevX > 36) {
            line += ' | ';
          } else if (line) {
            line += ' ';
          }
          line += markBold && it.bold ? `**${it.text}**` : it.text;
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

  const pageImages: PageImagePayload[] = [];
  if (lowTextPages.length > 0 && typeof document !== 'undefined') {
    const pagesToRender = lowTextPages.slice(0, MAX_VISION_PAGES);
    for (let idx = 0; idx < pagesToRender.length; idx++) {
      const pageNum = pagesToRender[idx];
      onProgress?.(
        Math.round(44 + ((idx + 1) / pagesToRender.length) * 22),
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

export async function extractRoteiroPromocaoFromFile(
  file: File,
  onProgress?: (pct: number, label: string) => void
): Promise<RoteiroPromocaoImportResult> {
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
    onProgress?.(35, 'Extraindo texto e destaques do Word...');
    rawText = await extractDocxTextWithBold(buffer);
  } else if (lower.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Lendo planilha Excel...');
    rawText = await extractXlsxText(buffer);
  } else if (lower.endsWith('.odt') || lower.endsWith('.ods')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Extraindo texto do arquivo LibreOffice...');
    rawText = await extractOpenDocumentTextWithBold(buffer);
  } else if (lower.endsWith('.rtf')) {
    const buffer = await file.arrayBuffer();
    rawText = stripRtfFormatting(decodeBufferBestEffort(buffer)).slice(0, MAX_RAW_TEXT_CHARS);
  } else if (lower.endsWith('.doc') || lower.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Lendo arquivo legado (.doc/.xls)...');
    rawText = extractReadableStringsFromLegacyBinary(buffer);
  } else if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    file.type.startsWith('image/')
  ) {
    onProgress?.(35, 'Preparando imagem para leitura OCR...');
    pageImages = [await encodeImageFileForOcr(file)];
  } else {
    const buffer = await file.arrayBuffer();
    onProgress?.(35, 'Lendo arquivo de texto/CSV...');
    rawText = decodeBufferBestEffort(buffer).slice(0, MAX_RAW_TEXT_CHARS);
  }

  if (!rawText.trim() && pageImages.length === 0) {
    throw new Error(
      'Não foi possível extrair conteúdo legível deste arquivo. Verifique se não está vazio ou protegido.'
    );
  }

  onProgress?.(
    70,
    pageImages.length > 0
      ? 'Extraindo boletim e militares promovidos com IA + OCR...'
      : 'Extraindo transcrição do boletim e nomes dos promovidos...'
  );

  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) {
    throw new Error('Sessão expirada. Faça login novamente no SISCOM para importar boletins.');
  }

  const response = await fetch('/api/roteiros/extract-promocao-boletim', {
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
    bulletins?: ExtractedBulletinPayload[];
    promotedMilitary?: ExtractedMilitaryPayload[];
  };

  if (!response.ok) {
    throw new Error(
      payload.error || `Falha na leitura do arquivo (HTTP ${response.status}).`
    );
  }

  const rawBulletins = Array.isArray(payload.bulletins) ? payload.bulletins : [];
  const bulletins: PromocaoBulletinBlock[] = rawBulletins
    .map((b): PromocaoBulletinBlock | null => {
      const transcriptionText = (b.transcriptionText || '').trim();
      if (!transcriptionText) return null;
      return {
        id: createRoteiroId('bol'),
        sourceFileName: file.name,
        referenceLabel: (b.sourceReference || file.name).trim(),
        transcriptionText,
      };
    })
    .filter((b): b is PromocaoBulletinBlock => b !== null);

  const rawMilitary = Array.isArray(payload.promotedMilitary) ? payload.promotedMilitary : [];
  const promotedMilitary: PromocaoMilitary[] = rawMilitary
    .map((m): PromocaoMilitary | null => {
      const fullName = (m.fullName || '').trim();
      const warName = (m.warName || '').trim();
      if (!fullName && !warName) return null;
      return {
        id: createRoteiroId('prom'),
        previousRank: (m.previousRank || '').trim(),
        newRank: (m.newRank || '').trim(),
        branch: (m.branch || '').trim(),
        ...(warName ? { warName } : {}),
        fullName: fullName || warName,
        criterionOrDate: (m.criterionOrDate || '').trim(),
      };
    })
    .filter((m): m is PromocaoMilitary => m !== null);

  onProgress?.(
    100,
    `${promotedMilitary.length} militar(es) e ${bulletins.length} boletim(ns) extraído(s).`
  );

  return {
    fileName: file.name,
    bulletins,
    promotedMilitary,
    usedVisionOcr: pageImages.length > 0,
  };
}
