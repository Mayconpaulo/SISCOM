export interface VistoSlot {
  id: string;
  topLabel: string;
  roleLabel: string;
}

export interface ArmamentoItem {
  id: string;
  name: string;
  existente: string;
  destino: string;
  pronto: string;
}

export interface LacreEntry {
  id: string;
  label: string;
  /** Seal code string (typically 7 digits like "6350821", rendered one character per cell). */
  code: string;
}

export interface ProntoArmamentoDocument {
  id: string;
  kind: 'pronto-armamento';
  folderName: string;
  title: string;
  orientation: 'portrait';
  fontFamily: 'Times New Roman' | 'Arial' | 'Open Sans';
  showBrasao: boolean;
  headerLines: string[];
  vistoSlots: VistoSlot[];
  dateDay: string;
  dateMonth: string;
  dateYear: string;
  closingLabel: string;
  closingHour: string;
  closingMinute: string;
  columnHeaders: {
    nr: string;
    name: string;
    existente: string;
    destino: string;
    pronto: string;
  };
  autoCalcPronto: boolean;
  items: ArmamentoItem[];
  lacresTitle: string;
  lacreDigits: number;
  leftLacres: LacreEntry[];
  rightLacres: LacreEntry[];
  updatedAt: string;
  isBuiltIn?: boolean;
}

export const PORTRAIT_A4_W_MM = 210;
export const PORTRAIT_A4_H_MM = 297;
export const PRONTO_ARMAMENTO_BUILT_IN_ID = 'doc-pronto-armamento-espaco-historico';
export const BRASAO_REPUBLICA_PATH = '/assets/cartoes/brasao_republica.png';

const DEFAULT_HEADER_LINES: readonly string[] = [
  'MINISTÉRIO DA DEFESA',
  'EXÉRCITO BRASILEIRO',
  'CML - 1ª DE – GUEs 9ª Bda Inf Mtz',
  '1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA)',
  '(Regimento de Bragança/1767)',
  'REGIMENTO SAMPAIO',
];

const DEFAULT_VISTO_SLOTS: readonly VistoSlot[] = [
  { id: 'visto-1', topLabel: 'Visto', roleLabel: 'Sub CMT' },
  { id: 'visto-2', topLabel: 'Visto', roleLabel: 'Of de Dia' },
  { id: 'visto-3', topLabel: 'Visto', roleLabel: 'Resp. Museu' },
];

const DEFAULT_ARMAMENTO_SEEDS: ReadonlyArray<[string, string, string, string]> = [
  ['Carabina Comblain , Com Sabre 1874', '01', '00', '01'],
  ['Rifle Mosquete', '01', '00', '01'],
  ['Rifle Mosquete Enfield Pattern', '01', '00', '01'],
  ['Carabina Comblain , 1873', '01', '00', '01'],
  ['Carabina Comblain , 1873', '01', '00', '01'],
  ['Remington/ Westinghouse, 1891', '01', '00', '01'],
  ['Fuzil Mauser, 1908', '01', '00', '01'],
  ['Fuzil Mauser, 1898', '01', '00', '01'],
  ['Fuzil Springfield cal.30, 1903', '01', '00', '01'],
  ['Metralhadora Browning cal.30, 1917', '01', '00', '01'],
  ['Metralhadora Madsen Cal 7,62, 1903', '01', '00', '01'],
  ['Metralhadora Browning cal.30, 1917', '01', '00', '01'],
  ['Metralhadora ZB, 1924', '01', '00', '01'],
  ['Metralhadora Hotchkiss, 1909', '01', '00', '01'],
  ['Metralhadora Browning Cal.30 Refrigerada a água 1917', '01', '00', '01'],
  ['Submetralhadora Thompson M-1 A1, Com Carregador1921', '01', '00', '01'],
  ['Metralhadora Suomi KP/31, 1931', '01', '00', '01'],
  ['Carabina M1 Cal.30, 1942', '01', '00', '01'],
  ['Submetralhadora 9mm MP-28, 1928', '01', '00', '01'],
  ['Metralhadora Hotchkiss, 1914', '01', '00', '01'],
  ['Submetralhadora Ina Cal 45', '01', '00', '01'],
  ['Lança Rojão', '01', '00', '01'],
  ['Lança Chamas', '01', '00', '01'],
  ['Pistola Imbel Cal 28 Mod Mauser Sem Carregador', '01', '00', '01'],
  ['Pistola Mauser C96 Sem Carregador', '01', '00', '01'],
  ['Revólver S&W', '01', '00', '01'],
  ['Pistola Luger Sem Carregador', '01', '00', '01'],
  ['Pistola Colt Sem Carregador', '01', '00', '01'],
  ['Fuzil Garand', '01', '00', '01'],
  ['Morteiro 81mm', '01', '00', '01'],
  ['Espada com Bainha', '02', '00', '02'],
  ['Espada Pedro II', '01', '00', '01'],
  ['Espada Caiado', '01', '00', '01'],
  ['Colete Balístico', '02', '00', '02'],
  ['Capacete', '03', '00', '03'],
  ['Cofre de Munição', '02', '00', '02'],
  ['Fita de Munição', '01', '00', '01'],
  ['OVN', '01', '00', '01'],
  ['Mira Laser', '01', '00', '01'],
  ['Bussola Silva', '01', '00', '01'],
  ['GPS', '01', '00', '01'],
  ['Faca Modelo IA2', '01', '00', '01'],
  ['Binóculo', '01', '00', '01'],
];

const DEFAULT_LEFT_LACRES: ReadonlyArray<[string, string]> = [
  ['Janela 1', '6350821'],
  ['Janela 2', '6350822'],
  ['Janela 3', '6350823'],
  ['Janela 4', '6350824'],
  ['Janela 5', '6350825'],
  ['Janela 6', '6350826'],
  ['Janela 7', '6350827'],
  ['Janela 8', '6350828'],
];

const DEFAULT_RIGHT_LACRES: ReadonlyArray<[string, string]> = [
  ['Janela 9', '6350829'],
  ['Janela 10', '6350830'],
  ['Janela 11', '6350831'],
  ['Janela 12', '6350832'],
  ['Janela 13', '6350833'],
  ['Janela 14', '6350834'],
  ['Porta Lateral 1', '6350835'],
  ['Porta Lateral 2', '6350836'],
];

export function createDefaultProntoArmamentoDocument(): ProntoArmamentoDocument {
  return {
    id: PRONTO_ARMAMENTO_BUILT_IN_ID,
    kind: 'pronto-armamento',
    folderName: 'Espaço Histórico',
    title: 'PRONTO DO ARMAMENTO DO ESPAÇO HISTÓRICO DO REGIMENTO SAMPAIO',
    orientation: 'portrait',
    fontFamily: 'Times New Roman',
    showBrasao: true,
    headerLines: [...DEFAULT_HEADER_LINES],
    vistoSlots: DEFAULT_VISTO_SLOTS.map((v) => ({ ...v })),
    dateDay: '',
    dateMonth: '',
    dateYear: '2026',
    closingLabel: 'HORÁRIO DO FECHAMENTO:',
    closingHour: '',
    closingMinute: '',
    columnHeaders: {
      nr: 'Nr',
      name: 'ARMAMENTOS DO MUSEU',
      existente: 'Existente',
      destino: 'Destino',
      pronto: 'Pronto',
    },
    autoCalcPronto: true,
    items: DEFAULT_ARMAMENTO_SEEDS.map(([name, existente, destino, pronto], idx) => ({
      id: `arm-${idx + 1}`,
      name,
      existente,
      destino,
      pronto,
    })),
    lacresTitle: 'LACRES',
    lacreDigits: 7,
    leftLacres: DEFAULT_LEFT_LACRES.map(([label, code], idx) => ({
      id: `lac-l-${idx + 1}`,
      label,
      code,
    })),
    rightLacres: DEFAULT_RIGHT_LACRES.map(([label, code], idx) => ({
      id: `lac-r-${idx + 1}`,
      label,
      code,
    })),
    updatedAt: new Date().toISOString(),
    isBuiltIn: true,
  };
}

export function sanitizeProntoArmamentoDocument(raw: unknown): ProntoArmamentoDocument | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<ProntoArmamentoDocument>;
  if (obj.kind !== 'pronto-armamento' || typeof obj.id !== 'string') return null;

  const fallback = createDefaultProntoArmamentoDocument();

  const headerLines = Array.isArray(obj.headerLines)
    ? obj.headerLines.filter((l): l is string => typeof l === 'string').slice(0, 10)
    : fallback.headerLines;

  const vistoSlots: VistoSlot[] = Array.isArray(obj.vistoSlots) && obj.vistoSlots.length > 0
    ? obj.vistoSlots
        .filter((v): v is VistoSlot => Boolean(v && typeof v === 'object'))
        .slice(0, 5)
        .map((v, idx) => ({
          id: typeof v.id === 'string' && v.id ? v.id : `visto-${idx + 1}`,
          topLabel: typeof v.topLabel === 'string' ? v.topLabel : 'Visto',
          roleLabel: typeof v.roleLabel === 'string' ? v.roleLabel : '',
        }))
    : fallback.vistoSlots;

  const items: ArmamentoItem[] = Array.isArray(obj.items)
    ? obj.items
        .filter((it): it is ArmamentoItem => Boolean(it && typeof it === 'object'))
        .slice(0, 120)
        .map((it, idx) => ({
          id: typeof it.id === 'string' && it.id ? it.id : `arm-${idx + 1}`,
          name: typeof it.name === 'string' ? it.name : '',
          existente: typeof it.existente === 'string' ? it.existente : '00',
          destino: typeof it.destino === 'string' ? it.destino : '00',
          pronto: typeof it.pronto === 'string' ? it.pronto : '00',
        }))
    : fallback.items;

  const parseLacres = (arr: unknown, prefix: string, def: LacreEntry[]): LacreEntry[] => {
    if (!Array.isArray(arr)) return def;
    return arr
      .filter((l): l is LacreEntry => Boolean(l && typeof l === 'object'))
      .slice(0, 30)
      .map((l, idx) => ({
        id: typeof l.id === 'string' && l.id ? l.id : `${prefix}-${idx + 1}`,
        label: typeof l.label === 'string' ? l.label : '',
        code: typeof l.code === 'string' ? l.code : '',
      }));
  };

  const colH = obj.columnHeaders;
  return {
    id: obj.id,
    kind: 'pronto-armamento',
    folderName: typeof obj.folderName === 'string' ? obj.folderName : fallback.folderName,
    title: typeof obj.title === 'string' ? obj.title : fallback.title,
    orientation: 'portrait',
    fontFamily:
      obj.fontFamily === 'Times New Roman' ||
      obj.fontFamily === 'Arial' ||
      obj.fontFamily === 'Open Sans'
        ? obj.fontFamily
        : 'Times New Roman',
    showBrasao: typeof obj.showBrasao === 'boolean' ? obj.showBrasao : true,
    headerLines,
    vistoSlots,
    dateDay: typeof obj.dateDay === 'string' ? obj.dateDay : '',
    dateMonth: typeof obj.dateMonth === 'string' ? obj.dateMonth : '',
    dateYear: typeof obj.dateYear === 'string' ? obj.dateYear : '2026',
    closingLabel: typeof obj.closingLabel === 'string' ? obj.closingLabel : fallback.closingLabel,
    closingHour: typeof obj.closingHour === 'string' ? obj.closingHour : '',
    closingMinute: typeof obj.closingMinute === 'string' ? obj.closingMinute : '',
    columnHeaders: {
      nr: typeof colH?.nr === 'string' ? colH.nr : fallback.columnHeaders.nr,
      name: typeof colH?.name === 'string' ? colH.name : fallback.columnHeaders.name,
      existente:
        typeof colH?.existente === 'string' ? colH.existente : fallback.columnHeaders.existente,
      destino: typeof colH?.destino === 'string' ? colH.destino : fallback.columnHeaders.destino,
      pronto: typeof colH?.pronto === 'string' ? colH.pronto : fallback.columnHeaders.pronto,
    },
    autoCalcPronto: typeof obj.autoCalcPronto === 'boolean' ? obj.autoCalcPronto : true,
    items,
    lacresTitle: typeof obj.lacresTitle === 'string' ? obj.lacresTitle : fallback.lacresTitle,
    lacreDigits:
      typeof obj.lacreDigits === 'number' && Number.isFinite(obj.lacreDigits)
        ? Math.max(4, Math.min(10, Math.floor(obj.lacreDigits)))
        : 7,
    leftLacres: parseLacres(obj.leftLacres, 'lac-l', fallback.leftLacres),
    rightLacres: parseLacres(obj.rightLacres, 'lac-r', fallback.rightLacres),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    isBuiltIn: Boolean(obj.isBuiltIn),
  };
}

export function computeProntoValue(existente: string, destino: string): string {
  const ex = parseInt(existente.replace(/\D/g, ''), 10);
  const de = parseInt(destino.replace(/\D/g, ''), 10);
  if (Number.isNaN(ex)) return existente;
  const diff = Math.max(0, ex - (Number.isNaN(de) ? 0 : de));
  return String(diff).padStart(2, '0');
}

export function getLacreCharArray(code: string, digits: number): string[] {
  const clean = (code || '').slice(0, digits);
  const out: string[] = [];
  for (let i = 0; i < digits; i++) {
    out.push(clean[i] ?? '');
  }
  return out;
}

export interface ProntoPortraitMetrics {
  padXMm: number;
  padTopMm: number;
  padBottomMm: number;
  usableWMm: number;
  brasaoHMm: number;
  headerLinePt: number;
  titlePt: number;
  vistoBoxHMm: number;
  vistoFontPt: number;
  tableHeaderHMm: number;
  itemRowHMm: number;
  itemFontPt: number;
  gapBeforeLacresMm: number;
  lacreTitleHMm: number;
  lacreRowHMm: number;
  lacreFontPt: number;
}

/**
 * Guarantees the entire Pronto do Armamento (Brasão + Header + Vistos + all Items + LACRES)
 * fits cleanly on ONE A4 Portrait page (210 x 297 mm) regardless of how many items/lacres exist.
 */
export function computeProntoPortraitMetrics(doc: ProntoArmamentoDocument): ProntoPortraitMetrics {
  const itemCount = Math.max(1, doc.items.length);
  const lacreRowCount = Math.max(doc.leftLacres.length, doc.rightLacres.length, 1);

  const padXMm = 10.5;
  const padTopMm = 6.5;
  const padBottomMm = 8.0;
  const usableWMm = PORTRAIT_A4_W_MM - padXMm * 2;
  const usableHMm = PORTRAIT_A4_H_MM - padTopMm - padBottomMm;

  const isDense = itemCount > 45 || lacreRowCount > 9;
  const brasaoHMm = doc.showBrasao ? (isDense ? 11.5 : 13.5) : 0;
  const headerLinesCount = Math.max(1, doc.headerLines.length);
  const headerBlockHMm = brasaoHMm + headerLinesCount * 2.85 + 4.4;

  const vistoBoxHMm = isDense ? 17.5 : 20.0;
  const tableHeaderHMm = isDense ? 4.0 : 4.6;
  const gapBeforeLacresMm = isDense ? 4.0 : 6.2;
  const lacreTitleHMm = 4.2;

  const remainingForRows = Math.max(
    90,
    usableHMm - headerBlockHMm - vistoBoxHMm - tableHeaderHMm - gapBeforeLacresMm - lacreTitleHMm
  );

  // Target lacre row slightly taller than item row (~1.18x), matching the reference PDF
  const weightedTotalRows = itemCount + lacreRowCount * 1.18;
  const rawItemRowH = remainingForRows / weightedTotalRows;
  const itemRowHMm = Math.max(2.6, Math.min(5.2, rawItemRowH));
  const lacreRowHMm = Math.max(3.0, Math.min(5.8, itemRowHMm * 1.18));

  const itemFontPt = Number(Math.max(5.6, Math.min(9.0, (itemRowHMm * 0.66 * 72) / 25.4)).toFixed(1));
  const lacreFontPt = Number(Math.max(5.8, Math.min(9.0, (lacreRowHMm * 0.62 * 72) / 25.4)).toFixed(1));

  return {
    padXMm,
    padTopMm,
    padBottomMm,
    usableWMm,
    brasaoHMm,
    headerLinePt: isDense ? 6.8 : 7.4,
    titlePt: isDense ? 7.6 : 8.2,
    vistoBoxHMm,
    vistoFontPt: isDense ? 7.6 : 8.4,
    tableHeaderHMm,
    itemRowHMm,
    itemFontPt,
    gapBeforeLacresMm,
    lacreTitleHMm,
    lacreRowHMm,
    lacreFontPt,
  };
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fitTextCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidthPx: number,
  startPx: number,
  bold: boolean,
  fontFamily: string
): number {
  let px = startPx;
  const minPx = Math.max(4.5, startPx * 0.54);
  while (px > minPx) {
    ctx.font = `${bold ? 700 : 400} ${px}px "${fontFamily}", "Times New Roman", serif`;
    if (ctx.measureText(text).width <= maxWidthPx) return px;
    px -= 0.5;
  }
  return minPx;
}

/**
 * Renders the Pronto do Armamento onto a crisp 300-DPI A4 Portrait canvas (2480 x 3508 px).
 */
export async function renderProntoArmamentoCanvas(
  doc: ProntoArmamentoDocument
): Promise<HTMLCanvasElement> {
  if (typeof document !== 'undefined' && document.fonts) {
    await document.fonts.ready;
  }

  const DPI = 300;
  const mmToPx = (mm: number) => (mm * DPI) / 25.4;
  const ptToPx = (pt: number) => (pt * DPI) / 72;

  const canvas = document.createElement('canvas');
  canvas.width = 2480; // 210mm at 300 DPI
  canvas.height = 3508; // 297mm at 300 DPI
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Contexto gráfico indisponível.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const m = computeProntoPortraitMetrics(doc);
  const startX = mmToPx(m.padXMm);
  const tableW = mmToPx(m.usableWMm);
  const centerX = startX + tableW / 2;
  let curY = mmToPx(m.padTopMm);

  // 1. Grayscale Brasão da República
  if (doc.showBrasao && m.brasaoHMm > 0) {
    const img = await loadImageElement(BRASAO_REPUBLICA_PATH);
    const bh = mmToPx(m.brasaoHMm);
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const bw = (img.naturalWidth / img.naturalHeight) * bh;
      ctx.save();
      ctx.filter = 'grayscale(100%) contrast(1.15)';
      ctx.drawImage(img, centerX - bw / 2, curY, bw, bh);
      ctx.restore();
    }
    curY += bh + mmToPx(0.8);
  }

  // 2. Military Header Lines
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const hdrLineStep = mmToPx(2.85);
  doc.headerLines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed) {
      const basePt = idx === 0 ? m.headerLinePt + 0.6 : idx === 1 ? m.headerLinePt + 0.2 : m.headerLinePt;
      const px = fitTextCanvas(ctx, trimmed, tableW * 0.96, ptToPx(basePt), true, doc.fontFamily);
      ctx.font = `700 ${px}px "${doc.fontFamily}", "Times New Roman", serif`;
      ctx.fillText(trimmed, centerX, curY + hdrLineStep / 2);
    }
    curY += hdrLineStep;
  });

  // 3. Document Title
  const titleText = doc.title.trim();
  const titleStep = mmToPx(4.2);
  if (titleText) {
    const px = fitTextCanvas(ctx, titleText, tableW * 0.98, ptToPx(m.titlePt), true, doc.fontFamily);
    ctx.font = `700 ${px}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.fillText(titleText, centerX, curY + titleStep / 2);
  }
  curY += titleStep;

  // 4. Vistos + Date/Time Box
  const vistoH = mmToPx(m.vistoBoxHMm);
  const splitX = startX + tableW * 0.495;

  ctx.strokeStyle = '#000000';
  ctx.lineWidth = mmToPx(0.28);
  ctx.strokeRect(startX, curY, tableW, vistoH);

  // Middle divider between Vistos and Date/Closing box
  ctx.beginPath();
  ctx.moveTo(splitX, curY);
  ctx.lineTo(splitX, curY + vistoH);
  ctx.stroke();

  // Visto columns
  const slots = doc.vistoSlots.length > 0 ? doc.vistoSlots : DEFAULT_VISTO_SLOTS;
  const leftW = splitX - startX;
  const slotW = leftW / slots.length;
  const vistoPx = ptToPx(m.vistoFontPt);

  slots.forEach((slot, idx) => {
    const sx = startX + slotW * idx + slotW / 2;
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.font = `400 ${vistoPx}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.fillText(slot.topLabel || 'Visto', sx, curY + vistoH * 0.22);

    // Signature underline
    const lineHalf = Math.min(slotW * 0.36, mmToPx(11));
    ctx.beginPath();
    ctx.lineWidth = mmToPx(0.22);
    ctx.moveTo(sx - lineHalf, curY + vistoH * 0.67);
    ctx.lineTo(sx + lineHalf, curY + vistoH * 0.67);
    ctx.stroke();

    const rolePx = fitTextCanvas(ctx, slot.roleLabel, slotW - mmToPx(2), vistoPx, false, doc.fontFamily);
    ctx.font = `400 ${rolePx}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.fillText(slot.roleLabel, sx, curY + vistoH * 0.82);
  });

  // Right side: Date + Horário do Fechamento
  const rightX = splitX + mmToPx(3.0);
  const rightW = startX + tableW - rightX - mmToPx(3.0);
  const dateY = curY + vistoH * 0.25;
  const closingY = curY + vistoH * 0.80;

  ctx.fillStyle = '#000000';
  ctx.font = `700 ${vistoPx}px "${doc.fontFamily}", "Times New Roman", serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Draw underlined Date line: [day] DE [month] DE [year]
  const dayStr = doc.dateDay.trim();
  const monthStr = doc.dateMonth.trim();
  const yearStr = doc.dateYear.trim() || '2026';

  let dx = rightX;
  const dayLineW = mmToPx(11.5);
  ctx.beginPath();
  ctx.lineWidth = mmToPx(0.24);
  ctx.moveTo(dx, dateY + vistoPx * 0.48);
  ctx.lineTo(dx + dayLineW, dateY + vistoPx * 0.48);
  ctx.stroke();
  if (dayStr) {
    ctx.textAlign = 'center';
    ctx.fillText(dayStr, dx + dayLineW / 2, dateY);
    ctx.textAlign = 'left';
  }
  dx += dayLineW + mmToPx(1.4);

  const deText = 'DE';
  ctx.fillText(deText, dx, dateY);
  dx += ctx.measureText(deText).width + mmToPx(1.8);

  const monthLineW = Math.max(mmToPx(24), rightW - dayLineW - mmToPx(32));
  ctx.beginPath();
  ctx.moveTo(dx, dateY + vistoPx * 0.48);
  ctx.lineTo(dx + monthLineW, dateY + vistoPx * 0.48);
  ctx.stroke();
  if (monthStr) {
    ctx.textAlign = 'center';
    const mPx = fitTextCanvas(ctx, monthStr, monthLineW - mmToPx(1), vistoPx, true, doc.fontFamily);
    ctx.font = `700 ${mPx}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.fillText(monthStr, dx + monthLineW / 2, dateY);
    ctx.font = `700 ${vistoPx}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.textAlign = 'left';
  }
  dx += monthLineW + mmToPx(1.6);

  ctx.fillText(deText, dx, dateY);
  dx += ctx.measureText(deText).width + mmToPx(1.6);

  const yearW = Math.max(ctx.measureText(yearStr).width + mmToPx(1.5), mmToPx(10));
  ctx.fillText(yearStr, dx, dateY);
  ctx.beginPath();
  ctx.moveTo(dx, dateY + vistoPx * 0.48);
  ctx.lineTo(dx + yearW, dateY + vistoPx * 0.48);
  ctx.stroke();

  // Draw Horário do Fechamento line
  const closeLbl = doc.closingLabel.trim() || 'HORÁRIO DO FECHAMENTO:';
  ctx.font = `700 ${vistoPx}px "${doc.fontFamily}", "Times New Roman", serif`;
  ctx.textAlign = 'left';
  ctx.fillText(closeLbl, rightX, closingY);
  let cxClose = rightX + ctx.measureText(closeLbl).width + mmToPx(2.0);
  const timeSlotW = mmToPx(7.5);
  ctx.beginPath();
  ctx.moveTo(cxClose, closingY + vistoPx * 0.48);
  ctx.lineTo(cxClose + timeSlotW, closingY + vistoPx * 0.48);
  ctx.stroke();
  if (doc.closingHour.trim()) {
    ctx.textAlign = 'center';
    ctx.fillText(doc.closingHour.trim(), cxClose + timeSlotW / 2, closingY);
    ctx.textAlign = 'left';
  }
  cxClose += timeSlotW + mmToPx(0.8);
  ctx.fillText(':', cxClose, closingY);
  cxClose += ctx.measureText(':').width + mmToPx(0.8);
  ctx.beginPath();
  ctx.moveTo(cxClose, closingY + vistoPx * 0.48);
  ctx.lineTo(cxClose + timeSlotW, closingY + vistoPx * 0.48);
  ctx.stroke();
  if (doc.closingMinute.trim()) {
    ctx.textAlign = 'center';
    ctx.fillText(doc.closingMinute.trim(), cxClose + timeSlotW / 2, closingY);
    ctx.textAlign = 'left';
  }

  curY += vistoH;

  // 5. Main Armaments Table
  const colFracs = [0.064, 0.676, 0.088, 0.086, 0.086];
  const colWidths = colFracs.map((f) => tableW * f);
  const hdrH = mmToPx(m.tableHeaderHMm);
  const rowH = mmToPx(m.itemRowHMm);
  const items = doc.items;
  const mainTableH = hdrH + items.length * rowH;

  // Gray header background matching PDF
  ctx.fillStyle = '#A6A6A6';
  ctx.fillRect(startX, curY, tableW, hdrH);

  // Header labels
  const headers = [
    doc.columnHeaders.nr,
    doc.columnHeaders.name,
    doc.columnHeaders.existente,
    doc.columnHeaders.destino,
    doc.columnHeaders.pronto,
  ];
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'middle';
  let hx = startX;
  headers.forEach((lbl, idx) => {
    const cw = colWidths[idx];
    const px = fitTextCanvas(ctx, lbl, cw - mmToPx(1.2), ptToPx(m.itemFontPt + 0.3), true, doc.fontFamily);
    ctx.font = `700 ${px}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.textAlign = idx === 0 ? 'left' : 'center';
    ctx.fillText(lbl, idx === 0 ? hx + mmToPx(1.5) : hx + cw / 2, curY + hdrH / 2);
    hx += cw;
  });

  // Body rows
  const baseItemPx = ptToPx(m.itemFontPt);
  items.forEach((item, rIdx) => {
    const ry = curY + hdrH + rIdx * rowH;
    const rowMidY = ry + rowH / 2;
    let rx = startX;

    // Nr
    ctx.font = `700 ${baseItemPx}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.textAlign = 'left';
    ctx.fillText(String(rIdx + 1), rx + mmToPx(1.5), rowMidY);
    rx += colWidths[0];

    // Armamento name
    const namePx = fitTextCanvas(ctx, item.name, colWidths[1] - mmToPx(3), baseItemPx, true, doc.fontFamily);
    ctx.font = `700 ${namePx}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.textAlign = 'left';
    ctx.fillText(item.name, rx + mmToPx(1.6), rowMidY);
    rx += colWidths[1];

    // Existente / Destino / Pronto
    const nums = [item.existente, item.destino, item.pronto];
    nums.forEach((val, nIdx) => {
      const cw = colWidths[2 + nIdx];
      const numPx = fitTextCanvas(ctx, val, cw - mmToPx(1.2), baseItemPx, true, doc.fontFamily);
      ctx.font = `700 ${numPx}px "${doc.fontFamily}", "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.fillText(val, rx + cw / 2, rowMidY);
      rx += cw;
    });
  });

  // Crisp black borders for main table
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = mmToPx(0.28);
  ctx.strokeRect(startX, curY, tableW, mainTableH);

  ctx.beginPath();
  ctx.moveTo(startX, curY + hdrH);
  ctx.lineTo(startX + tableW, curY + hdrH);
  for (let r = 1; r < items.length; r++) {
    const y = curY + hdrH + r * rowH;
    ctx.moveTo(startX, y);
    ctx.lineTo(startX + tableW, y);
  }
  ctx.stroke();

  ctx.beginPath();
  let vx = startX;
  for (let i = 0; i < colWidths.length - 1; i++) {
    vx += colWidths[i];
    ctx.moveTo(vx, curY);
    ctx.lineTo(vx, curY + mainTableH);
  }
  ctx.stroke();

  curY += mainTableH + mmToPx(m.gapBeforeLacresMm);

  // 6. LACRES Section
  const lacreTitleH = mmToPx(m.lacreTitleHMm);
  if (doc.lacresTitle.trim()) {
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${ptToPx(m.vistoFontPt)}px "${doc.fontFamily}", "Times New Roman", serif`;
    ctx.fillText(doc.lacresTitle.trim(), centerX, curY + lacreTitleH / 2);
  }
  curY += lacreTitleH;

  const lacreRows = Math.max(doc.leftLacres.length, doc.rightLacres.length, 1);
  const digits = Math.max(4, Math.min(10, doc.lacreDigits || 7));
  const lacreRowH = mmToPx(m.lacreRowHMm);
  const lacreTableH = lacreRows * lacreRowH;

  // Match PDF: left half ~47.5%, right half ~52.5% (slightly wider label for "Porta Lateral 1")
  const leftLabelW = tableW * 0.095;
  const rightLabelW = tableW * 0.145;
  const digitW = (tableW - leftLabelW - rightLabelW) / (digits * 2);

  const lacrePx = ptToPx(m.lacreFontPt);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'middle';

  for (let r = 0; r < lacreRows; r++) {
    const ry = curY + r * lacreRowH;
    const midY = ry + lacreRowH / 2;

    const leftEntry = doc.leftLacres[r];
    if (leftEntry) {
      const lPx = fitTextCanvas(ctx, leftEntry.label, leftLabelW - mmToPx(2), lacrePx, true, doc.fontFamily);
      ctx.font = `700 ${lPx}px "${doc.fontFamily}", "Times New Roman", serif`;
      ctx.textAlign = 'left';
      ctx.fillText(leftEntry.label, startX + mmToPx(1.5), midY);

      const chars = getLacreCharArray(leftEntry.code, digits);
      ctx.font = `700 ${lacrePx}px "${doc.fontFamily}", "Times New Roman", serif`;
      ctx.textAlign = 'center';
      chars.forEach((ch, dIdx) => {
        if (ch) {
          ctx.fillText(ch, startX + leftLabelW + dIdx * digitW + digitW / 2, midY);
        }
      });
    }

    const rightStart = startX + leftLabelW + digits * digitW;
    const rightEntry = doc.rightLacres[r];
    if (rightEntry) {
      const rPx = fitTextCanvas(ctx, rightEntry.label, rightLabelW - mmToPx(2), lacrePx, true, doc.fontFamily);
      ctx.font = `700 ${rPx}px "${doc.fontFamily}", "Times New Roman", serif`;
      ctx.textAlign = 'left';
      ctx.fillText(rightEntry.label, rightStart + mmToPx(1.5), midY);

      const chars = getLacreCharArray(rightEntry.code, digits);
      ctx.font = `700 ${lacrePx}px "${doc.fontFamily}", "Times New Roman", serif`;
      ctx.textAlign = 'center';
      chars.forEach((ch, dIdx) => {
        if (ch) {
          ctx.fillText(ch, rightStart + rightLabelW + dIdx * digitW + digitW / 2, midY);
        }
      });
    }
  }

  // LACRES grid lines
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = mmToPx(0.28);
  ctx.strokeRect(startX, curY, tableW, lacreTableH);

  ctx.beginPath();
  for (let r = 1; r < lacreRows; r++) {
    const y = curY + r * lacreRowH;
    ctx.moveTo(startX, y);
    ctx.lineTo(startX + tableW, y);
  }
  ctx.stroke();

  ctx.beginPath();
  let lvx = startX + leftLabelW;
  ctx.moveTo(lvx, curY);
  ctx.lineTo(lvx, curY + lacreTableH);
  for (let d = 1; d <= digits; d++) {
    lvx += digitW;
    ctx.moveTo(lvx, curY);
    ctx.lineTo(lvx, curY + lacreTableH);
  }
  lvx += rightLabelW;
  ctx.moveTo(lvx, curY);
  ctx.lineTo(lvx, curY + lacreTableH);
  for (let d = 1; d < digits; d++) {
    lvx += digitW;
    ctx.moveTo(lvx, curY);
    ctx.lineTo(lvx, curY + lacreTableH);
  }
  ctx.stroke();

  return canvas;
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Generates an exact 1-page A4 Portrait PDF (595.2756 x 841.8898 pt).
 */
export async function generateProntoArmamentoPdfBlob(
  doc: ProntoArmamentoDocument
): Promise<Blob> {
  const canvas = await renderProntoArmamentoCanvas(doc);
  const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.96);
  const jpegBytes = base64ToBytes(jpegDataUrl.split(',')[1]);

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    bytePos += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n');

  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  offsets.push(bytePos);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  offsets.push(bytePos);
  pushStr(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.2756 841.8898] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n'
  );

  offsets.push(bytePos);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  const contentStream = 'q\n595.2756 0 0 841.8898 0 0 cm\n/Im0 Do\nQ\n';
  offsets.push(bytePos);
  pushStr(
    `5 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`
  );

  const xrefStart = bytePos;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`);

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function generateProntoArmamentoWordBlob(doc: ProntoArmamentoDocument): Blob {
  const m = computeProntoPortraitMetrics(doc);
  const digits = Math.max(4, Math.min(10, doc.lacreDigits || 7));
  const lacreRows = Math.max(doc.leftLacres.length, doc.rightLacres.length, 1);

  const headerHtml = doc.headerLines
    .map(
      (line) =>
        `<div style="text-align:center; font-weight:bold; font-size:${m.headerLinePt}pt; line-height:1.2;">${escapeHtml(
          line
        )}</div>`
    )
    .join('');

  const vistoColsHtml = doc.vistoSlots
    .map(
      (slot) =>
        `<td style="text-align:center; vertical-align:top; padding:3pt 2pt; border:none;">
          <div style="font-size:${m.vistoFontPt}pt;">${escapeHtml(slot.topLabel)}</div>
          <div style="margin-top:16pt; font-size:${m.vistoFontPt}pt;">__________</div>
          <div style="font-size:${m.vistoFontPt}pt;">${escapeHtml(slot.roleLabel)}</div>
        </td>`
    )
    .join('');

  const dateStr = `${doc.dateDay.trim() || '_____'} DE ${
    doc.dateMonth.trim() || '______________________'
  } DE ${doc.dateYear.trim() || '2026'}`;
  const closeStr = `${doc.closingLabel} ${doc.closingHour.trim() || '____'}:${
    doc.closingMinute.trim() || '____'
  }`;

  const itemRowsHtml = doc.items
    .map(
      (item, idx) =>
        `<tr>
          <td style="border:1px solid #000; padding:0.5pt 3pt; font-weight:bold; font-size:${m.itemFontPt}pt;">${
            idx + 1
          }</td>
          <td style="border:1px solid #000; padding:0.5pt 4pt; font-weight:bold; font-size:${m.itemFontPt}pt;">${escapeHtml(
            item.name
          )}</td>
          <td style="border:1px solid #000; padding:0.5pt 2pt; font-weight:bold; text-align:center; font-size:${m.itemFontPt}pt;">${escapeHtml(
            item.existente
          )}</td>
          <td style="border:1px solid #000; padding:0.5pt 2pt; font-weight:bold; text-align:center; font-size:${m.itemFontPt}pt;">${escapeHtml(
            item.destino
          )}</td>
          <td style="border:1px solid #000; padding:0.5pt 2pt; font-weight:bold; text-align:center; font-size:${m.itemFontPt}pt;">${escapeHtml(
            item.pronto
          )}</td>
        </tr>`
    )
    .join('');

  const lacreRowsHtml = Array.from({ length: lacreRows }, (_, r) => {
    const left = doc.leftLacres[r];
    const right = doc.rightLacres[r];
    const lChars = getLacreCharArray(left?.code || '', digits);
    const rChars = getLacreCharArray(right?.code || '', digits);
    return `<tr>
      <td style="border:1px solid #000; padding:1pt 3pt; font-weight:bold; font-size:${m.lacreFontPt}pt;">${escapeHtml(
        left?.label || ''
      )}</td>
      ${lChars
        .map(
          (ch) =>
            `<td style="border:1px solid #000; text-align:center; font-weight:bold; font-size:${m.lacreFontPt}pt;">${escapeHtml(
              ch
            )}</td>`
        )
        .join('')}
      <td style="border:1px solid #000; padding:1pt 3pt; font-weight:bold; font-size:${m.lacreFontPt}pt;">${escapeHtml(
        right?.label || ''
      )}</td>
      ${rChars
        .map(
          (ch) =>
            `<td style="border:1px solid #000; text-align:center; font-weight:bold; font-size:${m.lacreFontPt}pt;">${escapeHtml(
              ch
            )}</td>`
        )
        .join('')}
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(doc.title)}</title>
  <style>
    @page Section1 { size: 210mm 297mm; mso-page-orientation: portrait; margin: ${m.padTopMm}mm ${m.padXMm}mm ${m.padBottomMm}mm ${m.padXMm}mm; }
    div.Section1 { page: Section1; }
    body { font-family: '${doc.fontFamily}', 'Times New Roman', serif; color: #000; margin: 0; }
    table { width: 100%; border-collapse: collapse; }
  </style>
</head>
<body>
  <div class="Section1">
    ${headerHtml}
    <div style="text-align:center; font-weight:bold; font-size:${m.titlePt}pt; margin:2pt 0;">${escapeHtml(
      doc.title
    )}</div>
    <table style="border:1px solid #000; border-bottom:none;">
      <tr>
        <td style="width:49.5%; border-right:1px solid #000; padding:2pt;">
          <table><tr>${vistoColsHtml}</tr></table>
        </td>
        <td style="width:50.5%; padding:4pt 6pt; vertical-align:top;">
          <div style="font-weight:bold; font-size:${m.vistoFontPt}pt;">${escapeHtml(dateStr)}</div>
          <div style="font-weight:bold; font-size:${m.vistoFontPt}pt; margin-top:20pt;">${escapeHtml(
            closeStr
          )}</div>
        </td>
      </tr>
    </table>
    <table>
      <thead>
        <tr style="background:#a6a6a6;">
          <th style="width:6.4%; border:1px solid #000; text-align:left; padding:1pt 3pt; font-size:${m.itemFontPt}pt;">${escapeHtml(
            doc.columnHeaders.nr
          )}</th>
          <th style="width:67.6%; border:1px solid #000; text-align:center; padding:1pt 3pt; font-size:${m.itemFontPt}pt;">${escapeHtml(
            doc.columnHeaders.name
          )}</th>
          <th style="width:8.8%; border:1px solid #000; text-align:center; padding:1pt 2pt; font-size:${m.itemFontPt}pt;">${escapeHtml(
            doc.columnHeaders.existente
          )}</th>
          <th style="width:8.6%; border:1px solid #000; text-align:center; padding:1pt 2pt; font-size:${m.itemFontPt}pt;">${escapeHtml(
            doc.columnHeaders.destino
          )}</th>
          <th style="width:8.6%; border:1px solid #000; text-align:center; padding:1pt 2pt; font-size:${m.itemFontPt}pt;">${escapeHtml(
            doc.columnHeaders.pronto
          )}</th>
        </tr>
      </thead>
      <tbody>${itemRowsHtml}</tbody>
    </table>
    <div style="text-align:center; font-weight:bold; font-size:${m.vistoFontPt}pt; margin-top:10pt; margin-bottom:2pt;">${escapeHtml(
      doc.lacresTitle
    )}</div>
    <table><tbody>${lacreRowsHtml}</tbody></table>
  </div>
</body>
</html>`;

  return new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
}

export function generateProntoArmamentoCsvBlob(doc: ProntoArmamentoDocument): Blob {
  const esc = (v: string) => {
    const clean = v.replaceAll('"', '""');
    return /[",\n]/.test(clean) ? `"${clean}"` : clean;
  };
  const lines: string[] = [];
  lines.push(esc(doc.title));
  lines.push(
    [
      doc.columnHeaders.nr,
      doc.columnHeaders.name,
      doc.columnHeaders.existente,
      doc.columnHeaders.destino,
      doc.columnHeaders.pronto,
    ]
      .map(esc)
      .join(',')
  );
  doc.items.forEach((item, idx) => {
    lines.push([String(idx + 1), item.name, item.existente, item.destino, item.pronto].map(esc).join(','));
  });
  lines.push('');
  lines.push(esc(doc.lacresTitle));
  lines.push(['Local', 'Lacre'].map(esc).join(','));
  [...doc.leftLacres, ...doc.rightLacres].forEach((l) => {
    lines.push([l.label, l.code].map(esc).join(','));
  });
  return new Blob(['\ufeff', lines.join('\n')], { type: 'text/csv;charset=utf-8' });
}
