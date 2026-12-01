export type SupportedInputFormat =
  | 'odt'
  | 'docx'
  | 'doc'
  | 'pdf'
  | 'xlsx'
  | 'ods'
  | 'csv'
  | 'pptx'
  | 'odp'
  | 'rtf'
  | 'html'
  | 'md'
  | 'txt'
  | 'png'
  | 'jpg'
  | 'webp'
  | 'gif'
  | 'bmp'
  | 'unknown';

export type TargetConvertFormat =
  | 'pdf'
  | 'docx'
  | 'odt'
  | 'xlsx'
  | 'csv'
  | 'png'
  | 'jpg'
  | 'webp'
  | 'html'
  | 'rtf'
  | 'md'
  | 'txt';

export type PageOrientation = 'portrait' | 'landscape';

export interface PageLayoutSettings {
  widthMm: number;
  heightMm: number;
  orientation: PageOrientation;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  defaultFontFamily: string;
  defaultFontSizePt: string;
  defaultLineHeight: string;
  pageBackgroundColor?: string;
  pageBackgroundImageUrl?: string;
  pageBorderTop?: string;
  pageBorderRight?: string;
  pageBorderBottom?: string;
  pageBorderLeft?: string;
  pageBorderPaddingMm?: number;
}

export interface FloatingElement {
  id: string;
  kind: 'image' | 'textbox';
  xPx: number;
  yPx: number;
  widthPx: number;
  heightPx: number;
  rotationDeg: number;
  opacity: number;
  layer: 'front' | 'behind';
  src?: string;
  alt?: string;
  objectFit?: 'contain' | 'cover' | 'fill';
  borderRadiusPx?: number;
  textHtml?: string;
  bgColor?: string;
  borderColor?: string;
}

export interface ConvertedPage {
  id: string;
  pageNumber: number;
  html: string;
  floatingElements: FloatingElement[];
  backgroundImageUrl?: string;
  showBackground?: boolean;
  backgroundOpacity?: number;
  headerHtml?: string;
  footerHtml?: string;
}

export interface ReadDiagnosticReport {
  status: 'success' | 'warning' | 'error';
  fileName: string;
  fileSizeBytes: number;
  detectedFormat: SupportedInputFormat;
  detectedFormatLabel: string;
  pageCount: number;
  wordCount: number;
  tableCount: number;
  imageCount: number;
  detectedLayoutSummary: string;
  notes: string[];
  needsOcrRecommended: boolean;
  engineUsed: string;
}

export interface ParsedDocumentBundle {
  sourceFileName: string;
  baseFileName: string;
  sourceFormat: SupportedInputFormat;
  layout: PageLayoutSettings;
  pages: ConvertedPage[];
  report: ReadDiagnosticReport;
}

export interface TargetFormatOption {
  id: TargetConvertFormat;
  ext: string;
  label: string;
  shortLabel: string;
  category: 'Documentos' | 'Planilhas' | 'Imagens' | 'Texto & Web';
  description: string;
  mimeType: string;
}

export const MM_TO_PX = 96 / 25.4; // ~3.779527559 px per mm at 96 DPI

export function mmToPx(mm: number): number {
  return Math.round(mm * MM_TO_PX);
}

export function pxToMm(px: number): number {
  return Math.round((px / MM_TO_PX) * 10) / 10;
}

export function getEffectivePageDimensionsMm(layout: PageLayoutSettings): {
  widthMm: number;
  heightMm: number;
} {
  const shortSide = Math.min(layout.widthMm, layout.heightMm);
  const longSide = Math.max(layout.widthMm, layout.heightMm);
  if (layout.orientation === 'landscape') {
    return { widthMm: longSide, heightMm: shortSide };
  }
  return { widthMm: shortSide, heightMm: longSide };
}

export function getEffectivePageDimensionsPx(layout: PageLayoutSettings): {
  widthPx: number;
  heightPx: number;
} {
  const { widthMm, heightMm } = getEffectivePageDimensionsMm(layout);
  return {
    widthPx: mmToPx(widthMm),
    heightPx: mmToPx(heightMm),
  };
}

export function createDefaultPageLayout(): PageLayoutSettings {
  return {
    widthMm: 210,
    heightMm: 297,
    orientation: 'portrait',
    marginTopMm: 20,
    marginRightMm: 20,
    marginBottomMm: 20,
    marginLeftMm: 20,
    defaultFontFamily: 'Arial',
    defaultFontSizePt: '11pt',
    defaultLineHeight: '1.35',
  };
}

export function createConversaoId(prefix = 'conv'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function stripFileExtension(fileName: string): string {
  const cleaned = fileName.trim();
  const lastDot = cleaned.lastIndexOf('.');
  if (lastDot <= 0) return cleaned || 'documento';
  return cleaned.slice(0, lastDot);
}

export function sanitizeDownloadBaseName(raw: string): string {
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_\- ]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return normalized || 'documento_convertido';
}

export function formatFileSizePt(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

export const PAGE_SIZE_PRESETS: readonly {
  id: string;
  label: string;
  widthMm: number;
  heightMm: number;
}[] = [
  { id: 'A4', label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  { id: 'Letter', label: 'Carta (216 × 279 mm)', widthMm: 216, heightMm: 279 },
  { id: 'Legal', label: 'Ofício (216 × 356 mm)', widthMm: 216, heightMm: 356 },
  { id: 'A5', label: 'A5 (148 × 210 mm)', widthMm: 148, heightMm: 210 },
];

export const TARGET_FORMAT_CATALOG: readonly TargetFormatOption[] = [
  {
    id: 'pdf',
    ext: 'pdf',
    label: 'PDF Fiel à Página',
    shortLabel: 'PDF',
    category: 'Documentos',
    description: 'Reproduz exatamente a folha, margens, textos e imagens posicionadas.',
    mimeType: 'application/pdf',
  },
  {
    id: 'docx',
    ext: 'docx',
    label: 'Microsoft Word',
    shortLabel: 'DOCX',
    category: 'Documentos',
    description: 'Documento Word moderno editável com estilos, tabelas e imagens.',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  {
    id: 'odt',
    ext: 'odt',
    label: 'LibreOffice Writer',
    shortLabel: 'ODT',
    category: 'Documentos',
    description: 'Formato nativo do LibreOffice preservando margens, tabelas e imagens.',
    mimeType: 'application/vnd.oasis.opendocument.text',
  },
  {
    id: 'rtf',
    ext: 'rtf',
    label: 'Rich Text Format',
    shortLabel: 'RTF',
    category: 'Documentos',
    description: 'Texto formatado compatível com qualquer editor de texto.',
    mimeType: 'application/rtf',
  },
  {
    id: 'xlsx',
    ext: 'xlsx',
    label: 'Excel / Planilha',
    shortLabel: 'XLSX',
    category: 'Planilhas',
    description: 'Converte tabelas e linhas estruturadas em planilha do Excel/Calc.',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  {
    id: 'csv',
    ext: 'csv',
    label: 'CSV (Ponto e Vírgula)',
    shortLabel: 'CSV',
    category: 'Planilhas',
    description: 'Dados tabulares prontos para abrir no Excel brasileiro com acentos.',
    mimeType: 'text/csv;charset=utf-8',
  },
  {
    id: 'png',
    ext: 'png',
    label: 'Imagem PNG (Alta Def.)',
    shortLabel: 'PNG',
    category: 'Imagens',
    description: 'Cada página vira imagem nítida sem perda (ZIP se múltiplas páginas).',
    mimeType: 'image/png',
  },
  {
    id: 'jpg',
    ext: 'jpg',
    label: 'Imagem JPG',
    shortLabel: 'JPG',
    category: 'Imagens',
    description: 'Páginas em JPEG leve para envio rápido em WhatsApp e e-mail.',
    mimeType: 'image/jpeg',
  },
  {
    id: 'webp',
    ext: 'webp',
    label: 'Imagem WebP',
    shortLabel: 'WEBP',
    category: 'Imagens',
    description: 'Alta qualidade com arquivo supercompacto para web.',
    mimeType: 'image/webp',
  },
  {
    id: 'html',
    ext: 'html',
    label: 'Página Web HTML',
    shortLabel: 'HTML',
    category: 'Texto & Web',
    description: 'Documento HTML autocontido com layout de página e imagens.',
    mimeType: 'text/html;charset=utf-8',
  },
  {
    id: 'md',
    ext: 'md',
    label: 'Markdown',
    shortLabel: 'MD',
    category: 'Texto & Web',
    description: 'Texto estruturado com títulos, listas e tabelas em Markdown.',
    mimeType: 'text/markdown;charset=utf-8',
  },
  {
    id: 'txt',
    ext: 'txt',
    label: 'Texto Puro',
    shortLabel: 'TXT',
    category: 'Texto & Web',
    description: 'Extração limpa somente do texto, sem formatação visual.',
    mimeType: 'text/plain;charset=utf-8',
  },
];

export const ACCEPTED_UPLOAD_EXTENSIONS =
  '.odt,.ods,.odp,.docx,.doc,.pdf,.xlsx,.xls,.csv,.pptx,.rtf,.html,.htm,.md,.markdown,.txt,.png,.jpg,.jpeg,.webp,.gif,.bmp';

export const INPUT_FORMAT_LABELS: Record<SupportedInputFormat, string> = {
  odt: 'LibreOffice Writer (.odt)',
  docx: 'Microsoft Word (.docx)',
  doc: 'Word Legado (.doc)',
  pdf: 'Documento PDF (.pdf)',
  xlsx: 'Planilha Excel (.xlsx)',
  ods: 'LibreOffice Calc (.ods)',
  csv: 'Tabela CSV (.csv)',
  pptx: 'PowerPoint (.pptx)',
  odp: 'LibreOffice Impress (.odp)',
  rtf: 'Rich Text (.rtf)',
  html: 'Documento HTML (.html)',
  md: 'Markdown (.md)',
  txt: 'Texto Simples (.txt)',
  png: 'Imagem PNG (.png)',
  jpg: 'Imagem JPEG (.jpg)',
  webp: 'Imagem WebP (.webp)',
  gif: 'Imagem GIF (.gif)',
  bmp: 'Imagem BMP (.bmp)',
  unknown: 'Documento Genérico',
};

export function suggestDefaultTargetFormat(source: SupportedInputFormat): TargetConvertFormat {
  if (source === 'pdf') return 'docx';
  if (source === 'xlsx' || source === 'ods' || source === 'csv') return 'pdf';
  if (source === 'png' || source === 'jpg' || source === 'webp' || source === 'gif' || source === 'bmp') {
    return 'pdf';
  }
  return 'pdf';
}
