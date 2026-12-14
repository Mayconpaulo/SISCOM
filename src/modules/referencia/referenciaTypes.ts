import JSZip from 'jszip';
import { sanitizeAlteracaoHtml, sanitizeCssFontFamily, sanitizeCssFontSizePt, sanitizeCssLineHeight } from '../../shared/htmlSanitizer';

export type ReferenciaTextAlign = 'left' | 'center' | 'right';

export interface ReferenciaDocumentState {
  includeCover: boolean;
  coverOmTop: string;
  coverRegiment: string;
  coverTitleLine1: string;
  coverTitleLine2: string;
  coverMottoLine1: string;
  coverMottoLine2: string;
  honoreeRank: string;
  honoreeQm: string;
  honoreeFullName: string;
  honoreeName: string;
  bodyHeaderTitle: string;
  bodyHeaderAlign: ReferenciaTextAlign;
  elogioHeading: string;
  elogioHeadingAlign: ReferenciaTextAlign;
  pagesHtml: string[];
  // O final
  closingMotto: string;
  closingMottoAlign: ReferenciaTextAlign;
  footerLine1: string;
  footerLine2: string;
  footerLine3: string;
  footerAlign: ReferenciaTextAlign;
  // Quem vai assinar
  signerName: string;
  // A função de quem vai assinar
  signerRole: string;
  signerAlign: ReferenciaTextAlign;
  // A data
  dateCity: string;
  dateIso: string;
  dateMonthUppercase: boolean;
  dateCustomText: string;
  dateAlign: ReferenciaTextAlign;
  dateOffsetXmm: number;
  // Posicionamento fino do fecho e da folha
  closingTopGapPt: number;
  mottoBottomGapPt: number;
  dateBottomGapPt: number;
  signerBottomGapPt: number;
  bodyPaddingTopMm: number;
  bodyPaddingBottomMm: number;
  bodyPaddingXmm: number;
  headingBottomGapPt: number;
  allowParagraphSplit: boolean;
  // Formatação Word
  fontFamily: string;
  fontSizePt: string;
  lineHeight: string;
  paragraphIndentCm: number;
  paragraphSpacingPt: number;
  watermarkOpacity: number;
  closingInBody?: boolean;
}

export type ReferenciaClosingRole =
  | 'closing-motto'
  | 'closing-date'
  | 'closing-signer-name'
  | 'closing-signer-role'
  | 'closing-footer-1'
  | 'closing-footer-2'
  | 'closing-footer-3';

export const CLOSING_ROLE_ORDER: readonly ReferenciaClosingRole[] = [
  'closing-motto',
  'closing-date',
  'closing-signer-name',
  'closing-signer-role',
  'closing-footer-1',
  'closing-footer-2',
  'closing-footer-3',
];

export type SpellcheckCategory = 'ortografia' | 'pontuacao' | 'concordancia' | 'espacamento';

export interface ReferenciaSpellIssue {
  id: string;
  source: 'local' | 'revisor';
  scope: 'heading' | 'body' | 'closing';
  pageIndex: number;
  paragraphIndex: number;
  globalParagraphIndex: number;
  fieldKey?: 'elogioHeading' | 'closingMotto' | 'signerName' | 'signerRole';
  original: string;
  suggestion: string;
  category: SpellcheckCategory;
  explanation: string;
}

export const REFERENCIA_STORAGE_KEY = 'siscom_referencia_elogiosa_v1';
export const STANDARD_REFERENCIA_INDENT_CM = 1.25;
export const STANDARD_REFERENCIA_SPACING_PT = 10;

export const SHIELD_WATERMARK_URL = '/assets/cartoes/distintivo_1bimec.png';
export const REGIMENTO_CREST_URL = '/assets/brasao_regimento_sampaio.jpg';

const PT_MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatReferenciaDateLine(
  city: string,
  dateIso: string,
  monthUppercase = false
): string {
  const cleanCity = city.trim().replace(/[,.\s]+$/, '') || 'Rio de Janeiro';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateIso || '').trim());
  if (!match) {
    return `${cleanCity}, ${dateIso || ''}.`;
  }
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthRaw = PT_MONTHS[monthIdx] || 'janeiro';
  const monthText = monthUppercase ? monthRaw.toUpperCase() : monthRaw;
  const dayText = day === 1 ? '1º' : String(day);
  return `${cleanCity}, ${dayText} de ${monthText} de ${year}.`;
}

export function resolveReferenciaDateLine(
  doc: Pick<ReferenciaDocumentState, 'dateCity' | 'dateIso' | 'dateMonthUppercase' | 'dateCustomText'>
): string {
  if (doc.dateCustomText && doc.dateCustomText.trim()) {
    return doc.dateCustomText.trim();
  }
  return formatReferenciaDateLine(doc.dateCity, doc.dateIso, doc.dateMonthUppercase);
}

export function buildSingleClosingRoleStyle(
  role: ReferenciaClosingRole,
  doc: ReferenciaDocumentState
): string {
  const dateOffsetXmm = Number.isFinite(doc.dateOffsetXmm) ? doc.dateOffsetXmm : 0;
  const padLeft = dateOffsetXmm > 0 ? `padding-left:${dateOffsetXmm}mm;` : '';
  const padRight = dateOffsetXmm < 0 ? `padding-right:${Math.abs(dateOffsetXmm)}mm;` : '';

  switch (role) {
    case 'closing-motto':
      return `text-align:${doc.closingMottoAlign || 'center'};font-weight:bold;margin-top:${doc.closingTopGapPt ?? 8}pt;margin-bottom:${doc.mottoBottomGapPt ?? 16}pt`;
    case 'closing-date':
      return `text-align:${doc.dateAlign || 'center'};${padLeft}${padRight}margin-bottom:${doc.dateBottomGapPt ?? 40}pt`;
    case 'closing-signer-name':
      return `text-align:${doc.signerAlign || 'center'};font-weight:bold;margin-bottom:2pt`;
    case 'closing-signer-role':
      return `text-align:${doc.signerAlign || 'center'};margin-bottom:${doc.signerBottomGapPt ?? 26}pt`;
    case 'closing-footer-1':
      return `text-align:${doc.footerAlign || 'center'};font-size:10.5pt;font-weight:bold;margin-bottom:0pt`;
    case 'closing-footer-2':
      return `text-align:${doc.footerAlign || 'center'};font-size:10.5pt;margin-bottom:0pt`;
    case 'closing-footer-3':
      return `text-align:${doc.footerAlign || 'center'};font-size:10.5pt;font-style:italic;margin-bottom:0pt`;
  }
}

export function getClosingRoleTextFromDoc(
  role: ReferenciaClosingRole,
  doc: ReferenciaDocumentState
): string {
  switch (role) {
    case 'closing-motto':
      return doc.closingMotto.trim();
    case 'closing-date':
      return resolveReferenciaDateLine(doc).trim();
    case 'closing-signer-name':
      return doc.signerName.trim();
    case 'closing-signer-role':
      return doc.signerRole.trim();
    case 'closing-footer-1':
      return doc.footerLine1.trim();
    case 'closing-footer-2':
      return doc.footerLine2.trim();
    case 'closing-footer-3':
      return doc.footerLine3.trim();
  }
}

export function buildClosingBlocksHtml(doc: ReferenciaDocumentState): string {
  const blocks: string[] = [];
  for (const role of CLOSING_ROLE_ORDER) {
    const text = getClosingRoleTextFromDoc(role, doc);
    if (!text) continue;
    const style = buildSingleClosingRoleStyle(role, doc);
    blocks.push(
      `<p data-ref-role="${role}" data-ref-cont="true" style="${style}">${escapeHtmlText(text)}</p>`
    );
  }
  return blocks.join('');
}

export function pagesContainClosingRoles(pagesHtml: string[]): boolean {
  return pagesHtml.some((html) => /data-ref-role\s*=\s*["']closing-/i.test(html || ''));
}

export function ensureClosingBlocksInPagesHtml(
  doc: ReferenciaDocumentState
): ReferenciaDocumentState {
  if (doc.closingInBody || pagesContainClosingRoles(doc.pagesHtml)) {
    return doc.closingInBody ? doc : { ...doc, closingInBody: true };
  }
  const closingHtml = buildClosingBlocksHtml(doc);
  if (!closingHtml) {
    return { ...doc, closingInBody: true };
  }
  const nextPages =
    doc.pagesHtml.length > 0 ? [...doc.pagesHtml] : ['<p><br></p>'];
  const lastIdx = nextPages.length - 1;
  const existingLast = nextPages[lastIdx] || '';
  const stripped = existingLast.replace(/<p[^>]*>\s*<br\s*\/?>\s*<\/p>/gi, '').trim();
  nextPages[lastIdx] = stripped ? `${existingLast}${closingHtml}` : closingHtml;
  return {
    ...doc,
    pagesHtml: nextPages,
    closingInBody: true,
  };
}

/**
 * Updates specific closing role paragraphs inside `pagesHtml` when the user changes
 * Fecho text, alignment, horizontal offset, or spacing sliders in the sidebar.
 */
export function syncClosingRolesInPagesHtml(
  pagesHtml: string[],
  doc: ReferenciaDocumentState,
  roles: ReadonlyArray<ReferenciaClosingRole>,
  options?: { updateText?: boolean; updateStyle?: boolean }
): string[] {
  if (typeof DOMParser === 'undefined' || roles.length === 0) return pagesHtml;
  const updateText = options?.updateText !== false;
  const updateStyle = options?.updateStyle !== false;

  const docs = pagesHtml.map((html) =>
    new DOMParser().parseFromString(html || '<p><br></p>', 'text/html')
  );

  const findRoleEl = (role: ReferenciaClosingRole): { docIdx: number; el: HTMLElement } | null => {
    for (let i = 0; i < docs.length; i++) {
      const found = docs[i].body.querySelector(`[data-ref-role="${role}"]`) as HTMLElement | null;
      if (found) return { docIdx: i, el: found };
    }
    return null;
  };

  for (const role of roles) {
    const nextText = getClosingRoleTextFromDoc(role, doc);
    const nextStyle = buildSingleClosingRoleStyle(role, doc);
    const existing = findRoleEl(role);

    if (existing) {
      if (updateText && !nextText) {
        existing.el.remove();
        continue;
      }
      if (updateText) {
        existing.el.textContent = nextText;
      }
      if (updateStyle) {
        existing.el.setAttribute('style', nextStyle);
      }
    } else if (updateText && nextText) {
      // Re-insert in natural closing order right before the next existing closing role, or at the end
      const roleOrderIdx = CLOSING_ROLE_ORDER.indexOf(role);
      let inserted = false;
      for (let afterIdx = roleOrderIdx + 1; afterIdx < CLOSING_ROLE_ORDER.length; afterIdx++) {
        const nextAnchor = findRoleEl(CLOSING_ROLE_ORDER[afterIdx]);
        if (nextAnchor) {
          const p = docs[nextAnchor.docIdx].createElement('p');
          p.setAttribute('data-ref-role', role);
          p.setAttribute('data-ref-cont', 'true');
          p.setAttribute('style', nextStyle);
          p.textContent = nextText;
          nextAnchor.el.parentNode?.insertBefore(p, nextAnchor.el);
          inserted = true;
          break;
        }
      }
      if (!inserted) {
        const targetDoc = docs[docs.length - 1];
        const p = targetDoc.createElement('p');
        p.setAttribute('data-ref-role', role);
        p.setAttribute('data-ref-cont', 'true');
        p.setAttribute('style', nextStyle);
        p.textContent = nextText;
        targetDoc.body.appendChild(p);
      }
    }
  }

  return docs.map((d) => d.body.innerHTML.trim() || '<p><br></p>');
}

/**
 * Reads any direct inline edits the user made on closing-role paragraphs on the A4 sheets
 * back into the matching sidebar document fields so both stay in sync.
 */
export function extractClosingSyncFromPagesHtml(
  pagesHtml: string[],
  currentDoc: ReferenciaDocumentState
): Partial<ReferenciaDocumentState> | null {
  if (typeof DOMParser === 'undefined') return null;
  const foundText = new Map<ReferenciaClosingRole, string>();
  for (const html of pagesHtml) {
    if (!html || !html.includes('data-ref-role')) continue;
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    for (const role of CLOSING_ROLE_ORDER) {
      if (foundText.has(role)) continue;
      const el = parsed.body.querySelector(`[data-ref-role="${role}"]`);
      if (el) {
        foundText.set(role, (el.textContent || '').replace(/\u00a0/g, ' ').trim());
      }
    }
  }

  const patch: Partial<ReferenciaDocumentState> = {};
  let hasChange = false;

  const maybeSet = <K extends keyof ReferenciaDocumentState>(
    role: ReferenciaClosingRole,
    key: K,
    currentVal: string
  ) => {
    if (!foundText.has(role)) return;
    const val = foundText.get(role) || '';
    if (val !== currentVal) {
      patch[key] = val as ReferenciaDocumentState[K];
      hasChange = true;
    }
  };

  maybeSet('closing-motto', 'closingMotto', currentDoc.closingMotto);
  maybeSet('closing-signer-name', 'signerName', currentDoc.signerName);
  maybeSet('closing-signer-role', 'signerRole', currentDoc.signerRole);
  maybeSet('closing-footer-1', 'footerLine1', currentDoc.footerLine1);
  maybeSet('closing-footer-2', 'footerLine2', currentDoc.footerLine2);
  maybeSet('closing-footer-3', 'footerLine3', currentDoc.footerLine3);

  if (foundText.has('closing-date')) {
    const editedDate = foundText.get('closing-date') || '';
    const expectedDate = resolveReferenciaDateLine(currentDoc).trim();
    if (editedDate && editedDate !== expectedDate) {
      patch.dateCustomText = editedDate;
      hasChange = true;
    }
  }

  return hasChange ? patch : null;
}

export function createDefaultReferenciaState(): ReferenciaDocumentState {
  const base: ReferenciaDocumentState = {
    includeCover: true,
    coverOmTop: '1º Batalhão de Infantaria Mecanizado (Escola)',
    coverRegiment: 'REGIMENTO SAMPAIO',
    coverTitleLine1: 'REFERÊNCIA',
    coverTitleLine2: 'ELOGIOSA',
    coverMottoLine1: 'LEÕES DE GUERRA! AÇO!',
    coverMottoLine2: 'SAMPAIO!',
    honoreeRank: '1º SGT',
    honoreeQm: 'INF',
    honoreeFullName: 'ROBSON DOS SANTOS BARBOSA',
    honoreeName: '1º SGT INF ROBSON DOS SANTOS BARBOSA',
    bodyHeaderTitle: 'REFERÊNCIA ELOGIOSA',
    bodyHeaderAlign: 'center',
    elogioHeading: 'ELOGIO DE SARGENTO – 1º SGT INF ROBSON DOS SANTOS BARBOSA',
    elogioHeadingAlign: 'left',
    pagesHtml: [
      [
        '<p>No momento em que se despede do convívio da família militar do 1º Batalhão de Infantaria Mecanizado (Escola), em razão de sua movimentação, por necessidade do serviço, para a nova Organização Militar, cumpro, com elevada satisfação e por um dever de justiça, a honrosa missão de consignar-lhe a presente Referência Elogiosa, como reconhecimento pelos relevantes serviços prestados a esta Organização Militar, ao longo de uma trajetória marcada pela dedicação, pelo profissionalismo, pela lealdade e pelo elevado espírito de cumprimento do dever.</p>',
        '<p>Desde a sua chegada à guarnição da Vila Militar, demonstrou elevado padrão técnico-profissional em diversas funções essenciais à administração e à operacionalidade da Unidade. Evidenciou sólida formação profissional, elevado senso de responsabilidade e notável capacidade de adaptação às diferentes missões que lhe foram confiadas, conquistando, por seus próprios méritos, o respeito e a confiança de superiores, pares e subordinados.</p>',
        '<p>Ao longo de sua trajetória nesta Organização Militar, destacou-se pela postura exemplar, pela disciplina consciente e pelo comprometimento permanente com os valores do Exército Brasileiro, contribuindo de forma decisiva para o êxito das atividades administrativas e operacionais do Regimento Sampaio.</p>',
        '<p>Ao seguir para o novo desafio de sua carreira, leva consigo a gratidão deste Comando e a certeza de que continuará honrando as tradições da Arma de Infantaria. Que Deus o ilumine e o proteja, juntamente com seus familiares, desejando-lhe pleno êxito e contínuas realizações em sua nova jornada.</p>',
      ].join(''),
    ],
    closingMotto: 'Leões de Guerra! Aço – SAMPAIO!',
    closingMottoAlign: 'center',
    footerLine1: '1º Batalhão de Infantaria Mecanizado (Escola)',
    footerLine2: 'Regimento Sampaio',
    footerLine3: '"Os Punhos de Aço da Nona de Guerra"',
    footerAlign: 'center',
    signerName: 'ALEX FERREIRA GOMES JÚNIOR – TC',
    signerRole: 'Comandante do 1º Batalhão de Infantaria Mecanizado (Escola)',
    signerAlign: 'center',
    dateCity: 'Rio de Janeiro',
    dateIso: getTodayIsoLocal(),
    dateMonthUppercase: false,
    dateCustomText: '',
    dateAlign: 'center',
    dateOffsetXmm: 0,
    closingTopGapPt: 8,
    mottoBottomGapPt: 16,
    dateBottomGapPt: 40,
    signerBottomGapPt: 26,
    bodyPaddingTopMm: 8,
    bodyPaddingBottomMm: 9,
    bodyPaddingXmm: 9.5,
    headingBottomGapPt: 12,
    allowParagraphSplit: true,
    fontFamily: 'Courier New',
    fontSizePt: '12pt',
    lineHeight: '1.42',
    paragraphIndentCm: 1.25,
    paragraphSpacingPt: 10,
    watermarkOpacity: 0.17,
    closingInBody: false,
  };
  return ensureClosingBlocksInPagesHtml(base);
}

export function escapeHtmlText(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Normalizes editor HTML so every paragraph is a clean <p> block (ensuring
 * automatic first-line paragraph indentation and consistent inter-paragraph spacing),
 * while preserving inline formatting like bold, italic, underline, color, highlight.
 */
export function normalizeReferenciaPageHtml(
  rawHtml: string,
  fixPunctuationSpacing = false,
  preserveEmptySpacers = false
): string {
  const safe = sanitizeAlteracaoHtml(rawHtml || '<p><br></p>');
  if (typeof DOMParser === 'undefined') return safe;

  const doc = new DOMParser().parseFromString(safe, 'text/html');
  const outBlocks: HTMLElement[] = [];

  const copyRefAttrs = (source: HTMLElement, target: HTMLElement) => {
    const styleAttr = source.getAttribute('style');
    if (styleAttr) target.setAttribute('style', styleAttr);
    if (source.getAttribute('data-ref-cont') === 'true') {
      target.setAttribute('data-ref-cont', 'true');
    }
    if (source.getAttribute('data-ref-split-end') === 'true') {
      target.setAttribute('data-ref-split-end', 'true');
    }
    if (source.getAttribute('data-ref-break-before') === 'true') {
      target.setAttribute('data-ref-break-before', 'true');
    }
    const roleAttr = source.getAttribute('data-ref-role');
    if (roleAttr) {
      target.setAttribute('data-ref-role', roleAttr);
    }
  };

  const pushTextParagraph = (
    htmlStr: string,
    styleAttr?: string | null,
    isCont = false,
    isSplitEnd = false,
    isBreakBefore = false,
    roleAttr?: string | null
  ) => {
    const p = doc.createElement('p');
    if (styleAttr) p.setAttribute('style', styleAttr);
    if (isCont) p.setAttribute('data-ref-cont', 'true');
    if (isSplitEnd) p.setAttribute('data-ref-split-end', 'true');
    if (isBreakBefore) p.setAttribute('data-ref-break-before', 'true');
    if (roleAttr) p.setAttribute('data-ref-role', roleAttr);
    p.innerHTML = (fixPunctuationSpacing ? htmlStr.trim() : htmlStr) || '<br>';
    outBlocks.push(p);
  };

  const processBlockNode = (el: HTMLElement) => {
    const tag = el.tagName.toUpperCase();
    if (tag === 'UL' || tag === 'OL') {
      outBlocks.push(el.cloneNode(true) as HTMLElement);
      return;
    }

    const inner = el.innerHTML;
    const styleAttr = el.getAttribute('style');
    const isCont = el.getAttribute('data-ref-cont') === 'true';
    const isSplitEnd = el.getAttribute('data-ref-split-end') === 'true';
    const isBreakBefore = el.getAttribute('data-ref-break-before') === 'true';
    const roleAttr = el.getAttribute('data-ref-role');

    if (/<br\s*\/?>/i.test(inner)) {
      const parts = inner.split(/<br\s*\/?>/i);
      const nonEmpty = parts.filter((part) => {
        const tmp = doc.createElement('div');
        tmp.innerHTML = part;
        return (tmp.textContent || '').replace(/\u00a0/g, '').trim().length > 0;
      });
      if (nonEmpty.length === 0) {
        pushTextParagraph('<br>', styleAttr, isCont, isSplitEnd, isBreakBefore, roleAttr);
      } else {
        nonEmpty.forEach((part, idx) => {
          pushTextParagraph(
            part,
            styleAttr,
            idx === 0 ? isCont : false,
            idx === nonEmpty.length - 1 ? isSplitEnd : false,
            idx === 0 ? isBreakBefore : false,
            idx === 0 ? roleAttr : null
          );
        });
      }
      return;
    }

    const p = doc.createElement('p');
    copyRefAttrs(el, p);
    p.innerHTML = inner || '<br>';
    outBlocks.push(p);
  };

  for (const child of Array.from(doc.body.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = (child.textContent || '').trim();
      if (txt) {
        const p = doc.createElement('p');
        p.textContent = txt;
        outBlocks.push(p);
      }
      continue;
    }
    if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      const tag = el.tagName.toUpperCase();
      if (tag === 'DIV' || tag === 'P' || tag === 'UL' || tag === 'OL') {
        processBlockNode(el);
      } else {
        const p = doc.createElement('p');
        p.appendChild(el.cloneNode(true));
        outBlocks.push(p);
      }
    }
  }

  const cleanedBlocks = preserveEmptySpacers
    ? outBlocks
    : outBlocks.filter((block, idx) => {
        const tag = block.tagName.toUpperCase();
        if (tag === 'UL' || tag === 'OL') return true;
        const txt = (block.textContent || '').replace(/\u00a0/g, '').trim();
        if (txt.length > 0) return true;
        return outBlocks.length === 1 && idx === 0;
      });

  if (fixPunctuationSpacing) {
    for (const block of cleanedBlocks) {
      cleanSpacingInsideElement(block);
    }
  }

  if (cleanedBlocks.length === 0) {
    return '<p><br></p>';
  }

  return cleanedBlocks.map((b) => b.outerHTML).join('');
}

function cleanSpacingInsideElement(el: HTMLElement): void {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let node: Node | null;
  while ((node = walker.nextNode())) {
    textNodes.push(node as Text);
  }
  for (let i = 0; i < textNodes.length; i++) {
    const tn = textNodes[i];
    let v = tn.data;
    v = v.replace(/\u00a0+/g, ' ');
    v = v.replace(/[ \t]{2,}/g, ' ');
    v = v.replace(/\s+([,.;:!?])/g, '$1');
    v = v.replace(/([,;:])([^\s\d.,;:!?)"'”’\]])/g, '$1 $2');
    v = v.replace(/([A-Za-zÀ-ÿ])(\()/g, '$1 $2');
    v = v.replace(/(\()(\s+)/g, '$1');
    v = v.replace(/(\s+)(\))/g, '$2');
    if (i === 0) v = v.replace(/^\s+/, '');
    if (i === textNodes.length - 1) v = v.replace(/\s+$/, '');
    tn.data = v;
  }
}

export function extractParagraphTextsFromHtml(html: string): string[] {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(html || '<p><br></p>', 'text/html');
  const results: string[] = [];
  for (const child of Array.from(doc.body.children)) {
    const txt = (child.textContent || '').replace(/\u00a0/g, ' ').trim();
    if (txt.length > 0) {
      results.push(txt);
    }
  }
  return results;
}

// Common PT-BR and military spelling/typing fixes caught instantly offline
const COMMON_TYPO_MAP: ReadonlyArray<{ pattern: RegExp; replacement: string; reason: string; category: SpellcheckCategory }> = [
  { pattern: /\bSARNGETO\b/g, replacement: 'SARGENTO', reason: 'Grafia incorreta de "SARGENTO".', category: 'ortografia' },
  { pattern: /\bsarngeto\b/gi, replacement: 'sargento', reason: 'Grafia incorreta de "sargento".', category: 'ortografia' },
  { pattern: /\bComandantedo\b/g, replacement: 'Comandante do', reason: 'Palavras unidas indevidamente.', category: 'espacamento' },
  { pattern: /\bNo momento em se\b/g, replacement: 'No momento em que se', reason: 'Falta o pronome "que" na locução.', category: 'concordancia' },
  { pattern: /\bno momento em se\b/g, replacement: 'no momento em que se', reason: 'Falta o pronome "que" na locução.', category: 'concordancia' },
  { pattern: /\bservicos\b/g, replacement: 'serviços', reason: 'Falta cedilha em "serviços".', category: 'ortografia' },
  { pattern: /\borganizacao\b/g, replacement: 'organização', reason: 'Falta acentuação em "organização".', category: 'ortografia' },
  { pattern: /\bOrganizacao\b/g, replacement: 'Organização', reason: 'Falta acentuação em "Organização".', category: 'ortografia' },
  { pattern: /\bdedicacao\b/g, replacement: 'dedicação', reason: 'Falta acentuação em "dedicação".', category: 'ortografia' },
  { pattern: /\badministracao\b/g, replacement: 'administração', reason: 'Falta acentuação em "administração".', category: 'ortografia' },
  { pattern: /\bguarnicao\b/g, replacement: 'guarnição', reason: 'Falta acentuação em "guarnição".', category: 'ortografia' },
  { pattern: /\bexercicio\b/g, replacement: 'exercício', reason: 'Falta acento agudo em "exercício".', category: 'ortografia' },
  { pattern: /\batribuicoes\b/g, replacement: 'atribuições', reason: 'Falta acentuação em "atribuições".', category: 'ortografia' },
  { pattern: /\bmissoes\b/g, replacement: 'missões', reason: 'Falta til em "missões".', category: 'ortografia' },
  { pattern: /\bfuncao\b/g, replacement: 'função', reason: 'Falta acentuação em "função".', category: 'ortografia' },
  { pattern: /\bfuncoes\b/g, replacement: 'funções', reason: 'Falta acentuação em "funções".', category: 'ortografia' },
  { pattern: /\btrajetoria\b/g, replacement: 'trajetória', reason: 'Falta acento agudo em "trajetória".', category: 'ortografia' },
  { pattern: /\breferencia\b/g, replacement: 'referência', reason: 'Falta acento circunflexo em "referência".', category: 'ortografia' },
  { pattern: /\bReferencia\b/g, replacement: 'Referência', reason: 'Falta acento circunflexo em "Referência".', category: 'ortografia' },
  { pattern: /\bbatalhao\b/g, replacement: 'batalhão', reason: 'Falta til em "batalhão".', category: 'ortografia' },
  { pattern: /\bBatalhao\b/g, replacement: 'Batalhão', reason: 'Falta til em "Batalhão".', category: 'ortografia' },
  { pattern: /\bfamilia\b/g, replacement: 'família', reason: 'Falta acento agudo em "família".', category: 'ortografia' },
  { pattern: /\bmovimentacao\b/g, replacement: 'movimentação', reason: 'Falta acentuação em "movimentação".', category: 'ortografia' },
  { pattern: /\bsatisfacao\b/g, replacement: 'satisfação', reason: 'Falta acentuação em "satisfação".', category: 'ortografia' },
  { pattern: /\bformacao\b/g, replacement: 'formação', reason: 'Falta acentuação em "formação".', category: 'ortografia' },
  { pattern: /\badaptacao\b/g, replacement: 'adaptação', reason: 'Falta acentuação em "adaptação".', category: 'ortografia' },
  { pattern: /\bconfianca\b/g, replacement: 'confiança', reason: 'Falta cedilha em "confiança".', category: 'ortografia' },
  { pattern: /\bmeritos\b/g, replacement: 'méritos', reason: 'Falta acento agudo em "méritos".', category: 'ortografia' },
  { pattern: /\binicio\b/g, replacement: 'início', reason: 'Falta acento agudo em "início".', category: 'ortografia' },
  { pattern: /\btecnico\b/g, replacement: 'técnico', reason: 'Falta acento agudo em "técnico".', category: 'ortografia' },
  { pattern: /\btambem\b/g, replacement: 'também', reason: 'Falta acento agudo em "também".', category: 'ortografia' },
  { pattern: /\balem\b/g, replacement: 'além', reason: 'Falta acento agudo em "além".', category: 'ortografia' },
  { pattern: /\batraves\b/g, replacement: 'através', reason: 'Falta acento agudo em "através".', category: 'ortografia' },
  { pattern: /\bnao\b/g, replacement: 'não', reason: 'Falta til em "não".', category: 'ortografia' },
  { pattern: /\bsao\b/g, replacement: 'são', reason: 'Falta til em "são".', category: 'ortografia' },
  { pattern: /\bentao\b/g, replacement: 'então', reason: 'Falta til em "então".', category: 'ortografia' },
  { pattern: /\bapos\b/g, replacement: 'após', reason: 'Falta acento agudo em "após".', category: 'ortografia' },
  { pattern: /\bespirito\b/g, replacement: 'espírito', reason: 'Falta acento agudo em "espírito".', category: 'ortografia' },
  { pattern: /\bsolida\b/g, replacement: 'sólida', reason: 'Falta acento agudo em "sólida".', category: 'ortografia' },
  { pattern: /\bnotavel\b/g, replacement: 'notável', reason: 'Falta acento agudo em "notável".', category: 'ortografia' },
  { pattern: /\bexcelencia\b/g, replacement: 'excelência', reason: 'Falta acento circunflexo em "excelência".', category: 'ortografia' },
  { pattern: /\bimpecavel\b/g, replacement: 'impecável', reason: 'Falta acento agudo em "impecável".', category: 'ortografia' },
  { pattern: /\bindispensavel\b/g, replacement: 'indispensável', reason: 'Falta acento agudo em "indispensável".', category: 'ortografia' },
  { pattern: /\bincansavel\b/g, replacement: 'incansável', reason: 'Falta acento agudo em "incansável".', category: 'ortografia' },
  { pattern: /\bExercito\b/g, replacement: 'Exército', reason: 'Falta acento agudo em "Exército".', category: 'ortografia' },
  { pattern: /\bexercito\b/g, replacement: 'Exército', reason: 'Falta acento agudo em "Exército".', category: 'ortografia' },
  { pattern: /\bpatria\b/g, replacement: 'pátria', reason: 'Falta acento agudo em "pátria".', category: 'ortografia' },
  { pattern: /\bPatria\b/g, replacement: 'Pátria', reason: 'Falta acento agudo em "Pátria".', category: 'ortografia' },
  { pattern: /\bproprio\b/g, replacement: 'próprio', reason: 'Falta acento agudo em "próprio".', category: 'ortografia' },
  { pattern: /\bproprios\b/g, replacement: 'próprios', reason: 'Falta acento agudo em "próprios".', category: 'ortografia' },
  { pattern: /\bgratidao\b/g, replacement: 'gratidão', reason: 'Falta til em "gratidão".', category: 'ortografia' },
  { pattern: /\btradicoes\b/g, replacement: 'tradições', reason: 'Falta acentuação em "tradições".', category: 'ortografia' },
  { pattern: /\brealizacoes\b/g, replacement: 'realizações', reason: 'Falta acentuação em "realizações".', category: 'ortografia' },
  { pattern: /\bcontinuas\b/g, replacement: 'contínuas', reason: 'Falta acento agudo em "contínuas".', category: 'ortografia' },
  { pattern: /\bexito\b/g, replacement: 'êxito', reason: 'Falta acento circunflexo em "êxito".', category: 'ortografia' },
];

export function runLocalReferenciaSpellcheck(docState: ReferenciaDocumentState): ReferenciaSpellIssue[] {
  const issues: ReferenciaSpellIssue[] = [];
  const seen = new Set<string>();

  const addIssue = (item: Omit<ReferenciaSpellIssue, 'id'>) => {
    if (!item.original || item.original === item.suggestion) return;
    const key = `${item.scope}:${item.pageIndex}:${item.paragraphIndex}:${item.original}:${item.suggestion}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({
      ...item,
      id: `loc-${issues.length}-${item.globalParagraphIndex}`,
    });
  };

  const inspectText = (
    text: string,
    meta: {
      scope: 'heading' | 'body' | 'closing';
      pageIndex: number;
      paragraphIndex: number;
      globalParagraphIndex: number;
      fieldKey?: 'elogioHeading' | 'closingMotto' | 'signerName' | 'signerRole';
      requireTerminalPunctuation: boolean;
      requireInitialCapitalization?: boolean;
    }
  ) => {
    if (!text.trim()) return;

    // 1. Common typo dictionary
    for (const rule of COMMON_TYPO_MAP) {
      if (!rule.reason) continue;
      rule.pattern.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = rule.pattern.exec(text)) !== null) {
        addIssue({
          source: 'local',
          ...meta,
          original: match[0],
          suggestion: rule.replacement,
          category: rule.category,
          explanation: rule.reason,
        });
      }
    }

    // 2. Double spaces
    const dblSpaceRe = /(\S+\s{2,}\S+)/g;
    let m: RegExpExecArray | null;
    while ((m = dblSpaceRe.exec(text)) !== null) {
      addIssue({
        source: 'local',
        ...meta,
        original: m[1],
        suggestion: m[1].replace(/\s{2,}/g, ' '),
        category: 'espacamento',
        explanation: 'Espaço duplicado entre palavras.',
      });
    }

    // 3. Space before punctuation
    const spaceBeforePunctRe = /(\S+\s+[,.;:!?])/g;
    while ((m = spaceBeforePunctRe.exec(text)) !== null) {
      addIssue({
        source: 'local',
        ...meta,
        original: m[1],
        suggestion: m[1].replace(/\s+([,.;:!?])/, '$1'),
        category: 'pontuacao',
        explanation: 'Remova o espaço antes da pontuação.',
      });
    }

    // 4. Missing space before opening parenthesis (e.g., Mecanizado(Escola))
    const stuckParenRe = /([A-Za-zÀ-ÿ]{2,}\([A-Za-zÀ-ÿ]+)/g;
    while ((m = stuckParenRe.exec(text)) !== null) {
      addIssue({
        source: 'local',
        ...meta,
        original: m[1],
        suggestion: m[1].replace('(', ' ('),
        category: 'espacamento',
        explanation: 'Adicione um espaço antes do parêntese.',
      });
    }

    // 5. Missing space after comma/semicolon/colon (e.g., palavra,outra)
    const missingAfterPunctRe = /([A-Za-zÀ-ÿ]+[,;:][A-Za-zÀ-ÿ]+)/g;
    while ((m = missingAfterPunctRe.exec(text)) !== null) {
      addIssue({
        source: 'local',
        ...meta,
        original: m[1],
        suggestion: m[1].replace(/([,;:])/, '$1 '),
        category: 'pontuacao',
        explanation: 'Adicione espaço após o sinal de pontuação.',
      });
    }

    // 6. Consecutive duplicated word (e.g., "de de", "que que")
    const dupWordRe = /\b([A-Za-zÀ-ÿ]{2,})\s+\1\b/gi;
    while ((m = dupWordRe.exec(text)) !== null) {
      addIssue({
        source: 'local',
        ...meta,
        original: m[0],
        suggestion: m[1],
        category: 'ortografia',
        explanation: 'Palavra repetida em sequência.',
      });
    }

    // 7. Body paragraph terminal punctuation & initial capitalization check
    if (text.length >= 35) {
      const trimmed = text.trim();
      if (meta.requireTerminalPunctuation && !/[.!?:;"”»]$/.test(trimmed)) {
        const tailWords = trimmed.split(/\s+/).slice(-3).join(' ');
        if (tailWords) {
          addIssue({
            source: 'local',
            ...meta,
            original: tailWords,
            suggestion: `${tailWords}.`,
            category: 'pontuacao',
            explanation: 'Parágrafo sem pontuação final.',
          });
        }
      }
      // Check lowercase start only on standard paragraphs (skip unindented continuations)
      if (meta.requireInitialCapitalization && /^[a-zà-öø-ÿ]/.test(trimmed)) {
        const firstWord = trimmed.split(/\s+/)[0] || '';
        if (firstWord.length > 1) {
          addIssue({
            source: 'local',
            ...meta,
            original: firstWord,
            suggestion: firstWord.charAt(0).toUpperCase() + firstWord.slice(1),
            category: 'ortografia',
            explanation: 'Inicie o parágrafo com letra maiúscula.',
          });
        }
      }
    }
  };

  let globalIdx = 0;

  // Check elogioHeading
  if (docState.elogioHeading.trim()) {
    inspectText(docState.elogioHeading, {
      scope: 'heading',
      pageIndex: 0,
      paragraphIndex: 0,
      globalParagraphIndex: globalIdx++,
      fieldKey: 'elogioHeading',
      requireTerminalPunctuation: false,
    });
  }

  // Check all body & inline closing paragraphs (avoiding terminal-punctuation alerts on closing role lines)
  const hasInlineClosing = docState.closingInBody || pagesContainClosingRoles(docState.pagesHtml);
  docState.pagesHtml.forEach((pageHtml, pageIndex) => {
    if (typeof DOMParser === 'undefined') return;
    const parsed = new DOMParser().parseFromString(pageHtml || '<p><br></p>', 'text/html');
    let paragraphIndex = 0;
    for (const child of Array.from(parsed.body.children)) {
      const el = child as HTMLElement;
      const paraText = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
      if (!paraText) continue;
      const isClosingRole = Boolean(el.getAttribute('data-ref-role'));
      const isContinuation = el.getAttribute('data-ref-cont') === 'true';
      const isSplitEnd = el.getAttribute('data-ref-split-end') === 'true';
      inspectText(paraText, {
        scope: 'body',
        pageIndex,
        paragraphIndex,
        globalParagraphIndex: globalIdx++,
        requireTerminalPunctuation: !isClosingRole && !isSplitEnd,
        requireInitialCapitalization: !isClosingRole && !isContinuation,
      });
      paragraphIndex += 1;
    }
  });

  // Legacy fallback: check separate closing fields only if not already inline inside pagesHtml
  if (!hasInlineClosing) {
    const closingFields: Array<{ key: 'closingMotto' | 'signerName' | 'signerRole'; value: string }> = [
      { key: 'closingMotto', value: docState.closingMotto },
      { key: 'signerName', value: docState.signerName },
      { key: 'signerRole', value: docState.signerRole },
    ];
    for (const cf of closingFields) {
      if (cf.value.trim()) {
        inspectText(cf.value, {
          scope: 'closing',
          pageIndex: -1,
          paragraphIndex: 0,
          globalParagraphIndex: globalIdx++,
          fieldKey: cf.key,
          requireTerminalPunctuation: false,
        });
      }
    }
  }

  return issues;
}

/**
 * Replaces the exact substring inside the target paragraph of an HTML page string,
 * preserving inline tags whenever possible.
 */
export function replaceTextInPageHtml(
  pageHtml: string,
  targetParagraphIndex: number,
  original: string,
  suggestion: string
): { html: string; replaced: boolean } {
  if (!original || typeof DOMParser === 'undefined') {
    return { html: pageHtml, replaced: false };
  }

  const doc = new DOMParser().parseFromString(pageHtml || '<p><br></p>', 'text/html');
  const nonEmptyChildren: HTMLElement[] = [];
  for (const child of Array.from(doc.body.children)) {
    const el = child as HTMLElement;
    if ((el.textContent || '').replace(/\u00a0/g, ' ').trim().length > 0) {
      nonEmptyChildren.push(el);
    }
  }

  const targetEl = nonEmptyChildren[targetParagraphIndex];
  if (!targetEl) {
    return { html: pageHtml, replaced: false };
  }

  // Fast path: replace inside a single text node so bold/italic spans stay intact
  const walker = doc.createTreeWalker(targetEl, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const tn = node as Text;
    const idx = tn.data.indexOf(original);
    if (idx !== -1) {
      tn.data = tn.data.slice(0, idx) + suggestion + tn.data.slice(idx + original.length);
      return { html: doc.body.innerHTML, replaced: true };
    }
  }

  // Fallback: match spans across multiple text nodes inside the paragraph
  const fullText = (targetEl.textContent || '').replace(/\u00a0/g, ' ');
  const idx = fullText.indexOf(original);
  if (idx !== -1) {
    const nextText = fullText.slice(0, idx) + suggestion + fullText.slice(idx + original.length);
    targetEl.textContent = nextText;
    return { html: doc.body.innerHTML, replaced: true };
  }

  return { html: pageHtml, replaced: false };
}

export interface ReferenciaSheetMetrics {
  usableWidthPx?: number;
  firstPageMaxPx?: number;
  nextPageMaxPx?: number;
  closingBlockHeightPx?: number;
}

export interface PageCaretAddress {
  pageIndex: number;
  blockIndexInPage: number;
  charOffset: number;
}

export interface LogicalCaretAddress {
  blockIndex: number;
  charOffset: number;
}

export interface ReflowReferenciaResult {
  pagesHtml: string[];
  mappedCaret: PageCaretAddress | null;
  closingNeedsSeparatePage: boolean;
  lastPageUsedHeightPx: number;
}

export function isEmptyParagraphBlock(el: HTMLElement): boolean {
  const tag = el.tagName.toUpperCase();
  if (tag === 'UL' || tag === 'OL' || tag === 'TABLE') return false;
  const txt = (el.textContent || '').replace(/\u00a0/g, '').trim();
  return txt.length === 0;
}

export function getElementPlainTextLength(el: HTMLElement): number {
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let total = 0;
  let current: Node | null;
  while ((current = walker.nextNode())) {
    total += (current as Text).data.length;
  }
  return total;
}

export function getTextOffsetInElement(
  container: HTMLElement,
  targetNode: Node,
  targetOffset: number
): number {
  if (targetNode === container) {
    let total = 0;
    const limit = Math.min(targetOffset, container.childNodes.length);
    for (let i = 0; i < limit; i++) {
      total += (container.childNodes[i].textContent || '').length;
    }
    return total;
  }

  const doc = container.ownerDocument;
  const walker = doc.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let total = 0;
  let current: Node | null;

  if (targetNode.nodeType === Node.TEXT_NODE) {
    while ((current = walker.nextNode())) {
      if (current === targetNode) {
        return total + Math.min(targetOffset, (current as Text).data.length);
      }
      total += (current as Text).data.length;
    }
    return total;
  }

  // targetNode is an Element inside container
  const targetEl = targetNode as Element;
  const limit = Math.min(targetOffset, targetEl.childNodes.length);
  const boundaryChild = limit < targetEl.childNodes.length ? targetEl.childNodes[limit] : null;

  while ((current = walker.nextNode())) {
    if (boundaryChild) {
      const rel = current.compareDocumentPosition(boundaryChild);
      if (rel & Node.DOCUMENT_POSITION_PRECEDING) {
        // current is after boundaryChild
        break;
      }
      if (current === boundaryChild || (boundaryChild.contains && boundaryChild.contains(current))) {
        break;
      }
      total += (current as Text).data.length;
    } else {
      // targetOffset is at the end of targetEl
      const rel = targetEl.compareDocumentPosition(current);
      if (rel & Node.DOCUMENT_POSITION_FOLLOWING && !targetEl.contains(current)) {
        break;
      }
      total += (current as Text).data.length;
    }
  }
  return total;
}

export function setCaretAtTextOffsetInElement(el: HTMLElement, charOffset: number): boolean {
  if (typeof window === 'undefined') return false;
  const sel = window.getSelection();
  if (!sel) return false;
  const doc = el.ownerDocument;
  const range = doc.createRange();

  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, charOffset);
  let lastText: Text | null = null;
  let current: Node | null;

  while ((current = walker.nextNode())) {
    const tn = current as Text;
    lastText = tn;
    if (remaining <= tn.data.length) {
      range.setStart(tn, remaining);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    }
    remaining -= tn.data.length;
  }

  if (lastText) {
    range.setStart(lastText, lastText.data.length);
    range.collapse(true);
  } else {
    range.setStart(el, 0);
    range.collapse(true);
  }
  sel.removeAllRanges();
  sel.addRange(range);
  return true;
}

function getLastTextNode(el: HTMLElement): Text | null {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let last: Text | null = null;
  let current: Node | null;
  while ((current = walker.nextNode())) {
    if ((current as Text).data.length > 0) {
      last = current as Text;
    }
  }
  return last;
}

function getFirstTextNode(el: HTMLElement): Text | null {
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let current: Node | null;
  while ((current = walker.nextNode())) {
    if ((current as Text).data.length > 0) {
      return current as Text;
    }
  }
  return null;
}

function trimTrailingTextWhitespace(el: HTMLElement): number {
  let removed = 0;
  let last = getLastTextNode(el);
  while (last) {
    const m = /[\s\u00a0]+$/.exec(last.data);
    if (!m) break;
    removed += m[0].length;
    last.data = last.data.slice(0, last.data.length - m[0].length);
    if (last.data.length === 0) {
      last.parentNode?.removeChild(last);
      last = getLastTextNode(el);
    } else {
      break;
    }
  }
  return removed;
}

function trimLeadingTextWhitespace(el: HTMLElement): number {
  let removed = 0;
  let first = getFirstTextNode(el);
  while (first) {
    const m = /^[\s\u00a0]+/.exec(first.data);
    if (!m) break;
    removed += m[0].length;
    first.data = first.data.slice(m[0].length);
    if (first.data.length === 0) {
      first.parentNode?.removeChild(first);
      first = getFirstTextNode(el);
    } else {
      break;
    }
  }
  return removed;
}

/**
 * Joins `second` paragraph's inline content onto the end of `first` paragraph,
 * preserving inline tags (`<b>`, `<i>`, `<span>`, etc.).
 */
export function joinSplitParagraphElements(
  first: HTMLElement,
  second: HTMLElement,
  insertSpaceIfNeeded: boolean
): { spaceAdded: number } {
  const ownerDoc = first.ownerDocument;
  // Remove lone <br> placeholder in first if it is empty
  if (isEmptyParagraphBlock(first)) {
    first.innerHTML = '';
  }

  let spaceAdded = 0;
  if (insertSpaceIfNeeded) {
    const lastText = getLastTextNode(first);
    const firstText = getFirstTextNode(second);
    const endsWithSpace = lastText ? /[\s\u00a0]$/.test(lastText.data) : true;
    const startsWithSpace = firstText ? /^[\s\u00a0]/.test(firstText.data) : true;
    if (!endsWithSpace && !startsWithSpace) {
      first.appendChild(ownerDoc.createTextNode(' '));
      spaceAdded = 1;
    }
  }

  if (!isEmptyParagraphBlock(second)) {
    while (second.firstChild) {
      const child = second.firstChild;
      if (child.nodeType === Node.ELEMENT_NODE && (child as Element).tagName === 'BR' && !second.textContent?.trim()) {
        second.removeChild(child);
        continue;
      }
      first.appendChild(ownerDoc.importNode(child, true));
      second.removeChild(child);
    }
  }

  first.removeAttribute('data-ref-split-end');
  if (second.getAttribute('data-ref-split-end') === 'true') {
    first.setAttribute('data-ref-split-end', 'true');
  }

  if (!first.innerHTML.trim()) {
    first.innerHTML = '<br>';
  }

  return { spaceAdded };
}

/**
 * Splits a single <p> element at a character index in its plain text, preserving inline HTML tags.
 */
function splitElementAtTextOffset(
  sourceEl: HTMLElement,
  charOffset: number
): { first: HTMLElement; second: HTMLElement; trimmedLeadSpaces: number } | null {
  const ownerDoc = sourceEl.ownerDocument;
  const clone = sourceEl.cloneNode(true) as HTMLElement;
  const walker = ownerDoc.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  let remaining = charOffset;
  let splitNode: Text | null = null;
  let splitLocalOffset = 0;

  let current: Node | null;
  while ((current = walker.nextNode())) {
    const tn = current as Text;
    if (remaining <= tn.data.length) {
      splitNode = tn;
      splitLocalOffset = remaining;
      break;
    }
    remaining -= tn.data.length;
  }

  if (!splitNode) return null;

  const beforeRange = ownerDoc.createRange();
  beforeRange.selectNodeContents(clone);
  beforeRange.setEnd(splitNode, splitLocalOffset);

  const afterRange = ownerDoc.createRange();
  afterRange.selectNodeContents(clone);
  afterRange.setStart(splitNode, splitLocalOffset);

  const first = ownerDoc.createElement('p');
  const second = ownerDoc.createElement('p');

  const styleAttr = sourceEl.getAttribute('style');
  if (styleAttr) {
    first.setAttribute('style', styleAttr);
    second.setAttribute('style', styleAttr);
  }
  if (sourceEl.getAttribute('data-ref-cont') === 'true') {
    first.setAttribute('data-ref-cont', 'true');
  }
  if (sourceEl.getAttribute('data-ref-break-before') === 'true') {
    first.setAttribute('data-ref-break-before', 'true');
  }
  first.setAttribute('data-ref-split-end', 'true');
  second.setAttribute('data-ref-cont', 'true');
  second.style.marginTop = '';

  first.appendChild(beforeRange.cloneContents());
  second.appendChild(afterRange.cloneContents());

  // Trim boundary whitespace using DOM text nodes (preserving inline formatting & trailing active space on second)
  trimTrailingTextWhitespace(first);
  const trimmedLeadSpaces = trimLeadingTextWhitespace(second);

  const firstText = (first.textContent || '').replace(/\u00a0/g, ' ').trim();
  const secondText = (second.textContent || '').replace(/\u00a0/g, ' ').trim();
  if (!firstText || !secondText) return null;

  return { first, second, trimmedLeadSpaces };
}

/**
 * Uses word-level binary search inside the offscreen A4 measurement box to split a paragraph
 * across the exact last word that fits on the current page — going all the way to the very
 * last available line inside the double border (even when only 1 word overflows to the next sheet).
 */
function trySplitParagraphToFit(
  block: HTMLElement,
  host: HTMLElement,
  maxH: number
): { first: HTMLElement; second: HTMLElement; splitCharPos: number; trimmedLeadSpaces: number } | null {
  if (block.tagName.toUpperCase() !== 'P') return null;
  const fullText = (block.textContent || '').replace(/\u00a0/g, ' ');
  const splitOffsets: number[] = [];
  const wordRe = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = wordRe.exec(fullText)) !== null) {
    const endPos = m.index + m[0].length;
    if (endPos < fullText.length) {
      // Only push if there is at least one non-whitespace char after endPos
      if (/\S/.test(fullText.slice(endPos))) {
        splitOffsets.push(endPos);
      }
    }
  }
  if (splitOffsets.length < 1) return null;

  let lo = 0;
  let hi = splitOffsets.length - 1;
  let bestIdx = -1;

  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const candidate = splitElementAtTextOffset(block, splitOffsets[mid]);
    if (!candidate) {
      hi = mid - 1;
      continue;
    }
    host.appendChild(candidate.first);
    const fits = host.scrollHeight <= maxH;
    host.removeChild(candidate.first);

    if (fits) {
      bestIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (bestIdx < 0) return null;

  const splitCharPos = splitOffsets[bestIdx];
  const finalSplit = splitElementAtTextOffset(block, splitCharPos);
  if (!finalSplit) return null;

  return {
    ...finalSplit,
    splitCharPos,
  };
}

export interface ReflowReferenciaOptions {
  fontFamily: string;
  fontSizePt: string;
  lineHeight: string;
  paragraphIndentCm: number;
  paragraphSpacingPt: number;
  hasBodyHeader: boolean;
  hasElogioHeading: boolean;
  allowParagraphSplit?: boolean;
  bodyPaddingTopMm?: number;
  bodyPaddingBottomMm?: number;
  bodyPaddingXmm?: number;
  headingBottomGapPt?: number;
  preserveEmptySpacers?: boolean;
  clearManualBreaks?: boolean;
  caret?: PageCaretAddress | null;
  logicalCaret?: LogicalCaretAddress | null;
  metrics?: ReferenciaSheetMetrics;
}

/**
 * Full Word-like continuous A4 reflow engine:
 * - Re-joins previously auto-split paragraphs into continuous logical blocks
 * - Preserves manual blank lines (<p><br></p>) created with Enter and manual breaks
 * - Packs lines down to the exact last available line inside the A4 double border
 * - Splits paragraphs word-by-word across sheets seamlessly
 * - Maps the user's exact caret position before -> after reflow (even across newly created or removed pages!)
 * - Detects automatically whether the closing block fits on the last body sheet or needs a separate closing sheet.
 */
export function reflowReferenciaPagesWithCaret(
  pagesHtml: string[],
  options: ReflowReferenciaOptions
): ReflowReferenciaResult {
  if (typeof document === 'undefined' || typeof DOMParser === 'undefined') {
    return {
      pagesHtml: pagesHtml.length > 0 ? pagesHtml : ['<p><br></p>'],
      mappedCaret: options.caret || null,
      closingNeedsSeparatePage: false,
      lastPageUsedHeightPx: 0,
    };
  }

  const preserveEmptySpacers = options.preserveEmptySpacers !== false;
  const clearManualBreaks = options.clearManualBreaks === true;
  const caretIn = options.caret || null;
  let resolvedLogicalCaret: LogicalCaretAddress | null = options.logicalCaret
    ? { ...options.logicalCaret }
    : null;

  // Step 1: Flatten all pages into logical blocks, re-joining auto-split halves
  const logicalBlocks: HTMLElement[] = [];

  for (let pageIdx = 0; pageIdx < pagesHtml.length; pageIdx++) {
    const rawPage = pagesHtml[pageIdx] || '<p><br></p>';
    const normalized = normalizeReferenciaPageHtml(rawPage, false, true);
    const parsed = new DOMParser().parseFromString(normalized, 'text/html');
    const children = Array.from(parsed.body.children) as HTMLElement[];

    for (let blockIdxInPage = 0; blockIdxInPage < children.length; blockIdxInPage++) {
      const el = children[blockIdxInPage];
      const isCaretBlock =
        caretIn !== null && caretIn.pageIndex === pageIdx && caretIn.blockIndexInPage === blockIdxInPage;
      const isEmpty = isEmptyParagraphBlock(el);
      const prev = logicalBlocks[logicalBlocks.length - 1];
      const hasManualBreak = !clearManualBreaks && el.getAttribute('data-ref-break-before') === 'true';

      const canRejoinWithPrev =
        prev &&
        prev.tagName.toUpperCase() === 'P' &&
        el.tagName.toUpperCase() === 'P' &&
        prev.getAttribute('data-ref-split-end') === 'true' &&
        el.getAttribute('data-ref-cont') === 'true' &&
        !hasManualBreak;

      if (canRejoinWithPrev) {
        const prevLen = getElementPlainTextLength(prev);
        if (isEmpty) {
          // The continuation half on the next sheet was emptied -> collapse back into prev
          prev.removeAttribute('data-ref-split-end');
          if (isCaretBlock) {
            resolvedLogicalCaret = {
              blockIndex: logicalBlocks.length - 1,
              charOffset: prevLen,
            };
          }
          continue;
        }
        const { spaceAdded } = joinSplitParagraphElements(prev, el, true);
        if (isCaretBlock && caretIn) {
          resolvedLogicalCaret = {
            blockIndex: logicalBlocks.length - 1,
            charOffset: prevLen + spaceAdded + caretIn.charOffset,
          };
        }
        continue;
      }

      if (!preserveEmptySpacers && isEmpty && !isCaretBlock) {
        continue;
      }

      if (clearManualBreaks) {
        el.removeAttribute('data-ref-break-before');
      }
      // Keep data-ref-split-end only temporarily if the next page's first child needs to rejoin with it;
      // otherwise clear any stale split-end attribute once moved past.
      const isLastChildOfPage = blockIdxInPage === children.length - 1;
      if (!isLastChildOfPage) {
        el.removeAttribute('data-ref-split-end');
      }

      if (isCaretBlock && caretIn) {
        resolvedLogicalCaret = {
          blockIndex: logicalBlocks.length,
          charOffset: caretIn.charOffset,
        };
      }
      logicalBlocks.push(el);
    }
  }

  // Clear any leftover data-ref-split-end that was not rejoined
  for (const blk of logicalBlocks) {
    blk.removeAttribute('data-ref-split-end');
  }

  if (logicalBlocks.length === 0) {
    const emptyDoc = new DOMParser().parseFromString('<p><br></p>', 'text/html');
    logicalBlocks.push(emptyDoc.body.firstElementChild as HTMLElement);
  }

  // Clamp logical caret safely
  if (resolvedLogicalCaret) {
    resolvedLogicalCaret.blockIndex = Math.max(
      0,
      Math.min(logicalBlocks.length - 1, resolvedLogicalCaret.blockIndex)
    );
    const maxLen = getElementPlainTextLength(logicalBlocks[resolvedLogicalCaret.blockIndex]);
    resolvedLogicalCaret.charOffset = Math.max(0, Math.min(maxLen, resolvedLogicalCaret.charOffset));
  }

  const safeFont = sanitizeCssFontFamily(options.fontFamily, 'Courier New');
  const safeSize = sanitizeCssFontSizePt(options.fontSizePt, '12pt');
  const safeLH = sanitizeCssLineHeight(options.lineHeight, '1.42');
  const padTopMm = Number.isFinite(options.bodyPaddingTopMm) ? (options.bodyPaddingTopMm as number) : 8;
  const padBottomMm = Number.isFinite(options.bodyPaddingBottomMm)
    ? (options.bodyPaddingBottomMm as number)
    : 9;
  const padXMm = Number.isFinite(options.bodyPaddingXmm) ? (options.bodyPaddingXmm as number) : 9.5;
  const headingGapPt = Number.isFinite(options.headingBottomGapPt)
    ? (options.headingBottomGapPt as number)
    : 12;
  const allowSplit = options.allowParagraphSplit !== false;

  // Measure fallback millimeter-to-pixel sizes if live DOM metrics aren't provided
  let usableWidthPx = options.metrics?.usableWidthPx;
  let firstPageMaxPx = options.metrics?.firstPageMaxPx;
  let nextPageMaxPx = options.metrics?.nextPageMaxPx;
  const closingBlockHeightPx =
    options.metrics?.closingBlockHeightPx && options.metrics.closingBlockHeightPx > 40
      ? options.metrics.closingBlockHeightPx
      : 245;

  if (!usableWidthPx || !firstPageMaxPx || !nextPageMaxPx) {
    const innerWidthMm = Math.max(120, 190 - padXMm * 2);
    const innerHeightMm = Math.max(150, 277 - padTopMm - padBottomMm);
    const ruler = document.createElement('div');
    ruler.style.position = 'fixed';
    ruler.style.left = '-99999px';
    ruler.style.height = `${innerHeightMm}mm`;
    ruler.style.width = `${innerWidthMm}mm`;
    document.body.appendChild(ruler);
    const rect = ruler.getBoundingClientRect();
    document.body.removeChild(ruler);

    const measuredW = Math.max(300, rect.width - 13);
    const measuredH = Math.max(400, rect.height - 13);
    const fallbackHeaderReserve =
      (options.hasBodyHeader ? 46 : 0) +
      (options.hasElogioHeading ? 30 + headingGapPt * 1.33 : 0);

    usableWidthPx = usableWidthPx || measuredW;
    firstPageMaxPx = firstPageMaxPx || Math.max(300, measuredH - fallbackHeaderReserve - 2);
    nextPageMaxPx = nextPageMaxPx || Math.max(300, measuredH - 2);
  }

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-99999px';
  host.style.top = '0';
  host.style.width = `${usableWidthPx}px`;
  host.style.boxSizing = 'border-box';
  host.style.visibility = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.fontFamily = `'${safeFont}', 'Courier New', monospace`;
  host.style.fontSize = safeSize;
  host.style.lineHeight = safeLH;
  host.style.textAlign = 'justify';
  host.style.wordBreak = 'break-word';
  host.className = 'referencia-editor';
  host.style.setProperty('--ref-indent', `${options.paragraphIndentCm}cm`);
  host.style.setProperty('--ref-para-gap', `${options.paragraphSpacingPt}pt`);

  document.body.appendChild(host);

  interface QueueItem {
    el: HTMLElement;
    logicalBlockIndex: number;
    baseOffsetInLogical: number;
  }

  const pages: string[] = [];
  let currentEls: HTMLElement[] = [];
  let mappedCaret: PageCaretAddress | null = null;
  let lastPageUsedHeightPx = 0;

  const flushPage = (isFinal = false) => {
    if (currentEls.length > 0) {
      if (isFinal) {
        lastPageUsedHeightPx = host.scrollHeight;
      }
      pages.push(currentEls.map((e) => e.outerHTML).join(''));
      currentEls = [];
      host.innerHTML = '';
    }
  };

  const placeItemOnCurrentPage = (item: QueueItem) => {
    const pageIndex = pages.length;
    const blockIndexInPage = currentEls.length;
    currentEls.push(item.el);

    if (
      resolvedLogicalCaret &&
      resolvedLogicalCaret.blockIndex === item.logicalBlockIndex &&
      mappedCaret === null
    ) {
      const localOffset = Math.max(0, resolvedLogicalCaret.charOffset - item.baseOffsetInLogical);
      mappedCaret = {
        pageIndex,
        blockIndexInPage,
        charOffset: localOffset,
      };
    }
  };

  const queue: QueueItem[] = logicalBlocks.map((el, idx) => ({
    el,
    logicalBlockIndex: idx,
    baseOffsetInLogical: 0,
  }));

  try {
    let safety = 0;
    while (queue.length > 0 && safety < 2500) {
      safety += 1;
      const item = queue.shift()!;
      const block = item.el;

      // Honor manual page breaks (created by "Cortar p/ próx. folha" or "+ Folha")
      if (block.getAttribute('data-ref-break-before') === 'true' && currentEls.length > 0) {
        flushPage(false);
        queue.unshift(item);
        continue;
      }

      const clone = block.cloneNode(true) as HTMLElement;
      host.appendChild(clone);
      const maxH = pages.length === 0 ? firstPageMaxPx : nextPageMaxPx;

      if (host.scrollHeight > maxH) {
        host.removeChild(clone);

        if (
          allowSplit &&
          block.tagName.toUpperCase() === 'P' &&
          !isEmptyParagraphBlock(block) &&
          !block.getAttribute('data-ref-role')
        ) {
          const splitResult = trySplitParagraphToFit(block, host, maxH);
          if (splitResult) {
            const pageIndex = pages.length;
            const blockIndexInPage = currentEls.length;

            if (
              resolvedLogicalCaret &&
              resolvedLogicalCaret.blockIndex === item.logicalBlockIndex &&
              mappedCaret === null
            ) {
              const relOffset = resolvedLogicalCaret.charOffset - item.baseOffsetInLogical;
              if (relOffset <= splitResult.splitCharPos) {
                mappedCaret = {
                  pageIndex,
                  blockIndexInPage,
                  charOffset: Math.max(0, relOffset),
                };
              }
            }

            currentEls.push(splitResult.first);
            flushPage(false);
            queue.unshift({
              el: splitResult.second,
              logicalBlockIndex: item.logicalBlockIndex,
              baseOffsetInLogical:
                item.baseOffsetInLogical + splitResult.splitCharPos + splitResult.trimmedLeadSpaces,
            });
            continue;
          }
        }

        if (currentEls.length > 0) {
          flushPage(false);
          queue.unshift(item);
        } else {
          // Single unsplittable block taller than a full empty page
          host.appendChild(clone);
          placeItemOnCurrentPage(item);
        }
      } else {
        placeItemOnCurrentPage(item);
      }
    }
    flushPage(true);
  } finally {
    document.body.removeChild(host);
  }

  const finalPages = pages.length > 0 ? pages : ['<p><br></p>'];
  const lastPageMaxPx = finalPages.length === 1 ? firstPageMaxPx : nextPageMaxPx;
  const closingNeedsSeparatePage = lastPageUsedHeightPx + closingBlockHeightPx > lastPageMaxPx;

  return {
    pagesHtml: finalPages,
    mappedCaret,
    closingNeedsSeparatePage,
    lastPageUsedHeightPx,
  };
}

/**
 * Convenience wrapper for file imports and one-click "Repaginar A4" cleanup.
 */
export function paginateReferenciaHtmlInDom(
  pagesHtml: string[],
  options: Omit<ReflowReferenciaOptions, 'caret' | 'logicalCaret'>
): string[] {
  const result = reflowReferenciaPagesWithCaret(pagesHtml, {
    ...options,
    preserveEmptySpacers: options.preserveEmptySpacers ?? false,
    clearManualBreaks: options.clearManualBreaks ?? true,
  });
  return result.pagesHtml;
}

export function inferElogioCategoryFromRank(rank: string): string {
  const u = (rank || '').trim().toUpperCase();
  if (!u) return 'MILITAR';
  if (/\b(1[º°]?\s*SGT|2[º°]?\s*SGT|3[º°]?\s*SGT|SGT|SARGENTO)\b/.test(u)) return 'SARGENTO';
  if (/\b(ST|SUBTEN|SUBTENENTE)\b/.test(u)) return 'SUBTENENTE';
  if (/\b(CB|CABO)\b/.test(u)) return 'CABO';
  if (/\b(SD|SOLDADO)\b/.test(u)) return 'SOLDADO';
  if (/\b(ASP|ASPIRANTE)\b/.test(u)) return 'ASPIRANTE';
  if (/\b(1[º°]?\s*TEN|2[º°]?\s*TEN|TEN|CAP|MAJ|TC|TEN\s*CEL|CEL|GEN)\b/.test(u)) return 'OFICIAL';
  return 'MILITAR';
}

export function buildFormattedHonoreeLine(
  rank: string,
  qm: string,
  fullName: string
): string {
  return [rank, qm, fullName]
    .map((part) => (part || '').replace(/\s+/g, ' ').trim().toUpperCase())
    .filter(Boolean)
    .join(' ');
}

export function buildFormattedElogioHeading(
  rank: string,
  qm: string,
  fullName: string,
  categoryOverride?: string
): string {
  const honoreeLine = buildFormattedHonoreeLine(rank, qm, fullName);
  const category = (categoryOverride || inferElogioCategoryFromRank(rank) || 'MILITAR')
    .trim()
    .toUpperCase();
  if (!honoreeLine) return `ELOGIO DE ${category}`;
  return `ELOGIO DE ${category} – ${honoreeLine}`;
}

export interface ParsedReferenciaFileOutput {
  postoGrad: string;
  qm: string;
  nomeCompleto: string;
  elogioCategory: string;
  paragraphs: string[];
  closingMotto: string;
  signerName: string;
  signerRole: string;
  dateCity: string;
  dateIso: string;
}

function decodeTextBufferSmart(buffer: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(buffer);
  // If UTF-8 produced replacement chars (common in Windows ANSI/Latin-1 .txt files), decode as Windows-1252
  if (utf8.includes('\uFFFD')) {
    try {
      return new TextDecoder('windows-1252').decode(buffer);
    } catch {
      return utf8;
    }
  }
  return utf8;
}

function stripRtfToPlainText(rtf: string): string {
  let out = rtf
    .replace(/\\par[d]?\b/g, '\n')
    .replace(/\\line\b/g, '\n')
    .replace(/\\tab\b/g, ' ')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16))
    )
    .replace(/\\u(-?\d+)\??/g, (_, codeStr: string) => {
      let code = parseInt(codeStr, 10);
      if (code < 0) code += 65536;
      return String.fromCharCode(code);
    })
    .replace(/\{\\\*[^{}]*\}/g, '')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '');
  out = out.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n');
  return out.trim();
}

function extractTextFromHtmlDocument(html: string): string {
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  parsed.querySelectorAll('script, style, meta, link').forEach((n) => n.remove());
  const blocks: string[] = [];
  const blockEls = parsed.body.querySelectorAll('p, div, li, h1, h2, h3, h4, tr');
  if (blockEls.length > 0) {
    blockEls.forEach((el) => {
      if (el.querySelector('p, div, tr')) return;
      const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (t) blocks.push(t);
    });
  }
  if (blocks.length > 0) return blocks.join('\n\n');
  return (parsed.body.textContent || '').trim();
}

/**
 * Extracts raw plain text from almost any user-uploaded text or document file:
 * .txt, .md, .docx, .odt, .rtf, .doc (HTML or text), .pdf, .html, etc.
 */
export async function extractRawTextFromAnyFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();

  if (name.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const xmlFile = zip.file('word/document.xml');
    if (!xmlFile) {
      throw new Error('Arquivo .docx inválido (word/document.xml não encontrado).');
    }
    const xmlText = await xmlFile.async('string');
    const xmlDoc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const pNodes = Array.from(xmlDoc.getElementsByTagName('w:p'));
    const lines: string[] = [];
    for (const pNode of pNodes) {
      const tNodes = Array.from(pNode.getElementsByTagName('w:t'));
      const line = tNodes.map((t) => t.textContent || '').join('').replace(/\s+/g, ' ').trim();
      if (line) lines.push(line);
    }
    return lines.join('\n\n');
  }

  if (name.endsWith('.odt')) {
    const arrayBuffer = await file.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);
    const xmlFile = zip.file('content.xml');
    if (!xmlFile) {
      throw new Error('Arquivo .odt inválido (content.xml não encontrado).');
    }
    const xmlText = await xmlFile.async('string');
    const xmlDoc = new DOMParser().parseFromString(xmlText, 'application/xml');
    const pNodes = Array.from(xmlDoc.getElementsByTagName('text:p'));
    const lines = pNodes
      .map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    return lines.join('\n\n');
  }

  if (name.endsWith('.pdf')) {
    const pdfjs = await import('pdfjs-dist');
    const workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();
    pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;

    const buffer = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: buffer }).promise;
    const allLines: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();
      let currentLine = '';
      let lastY: number | null = null;
      for (const item of textContent.items) {
        if (!('str' in item)) continue;
        const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) allLines.push(currentLine.trim());
          currentLine = item.str;
        } else {
          currentLine +=
            (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')
              ? ' '
              : '') + item.str;
        }
        lastY = y;
      }
      if (currentLine.trim()) allLines.push(currentLine.trim());
    }
    return allLines.join('\n');
  }

  const buffer = await file.arrayBuffer();
  const decoded = decodeTextBufferSmart(buffer);

  if (name.endsWith('.rtf') || decoded.trimStart().startsWith('{\\rtf')) {
    return stripRtfToPlainText(decoded);
  }

  if (
    name.endsWith('.html') ||
    name.endsWith('.htm') ||
    (name.endsWith('.doc') && /<html|<body|<p\b/i.test(decoded))
  ) {
    return extractTextFromHtmlDocument(decoded);
  }

  if (name.endsWith('.doc') && /\u0000/.test(decoded)) {
    // Best-effort extraction from binary legacy .doc files
    const readable = decoded
      .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]+/g, '\n')
      .split(/\n+/)
      .map((s) => s.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length >= 12 && /[A-Za-zÀ-ÿ]{3,}/.test(s));
    return readable.join('\n\n');
  }

  return decoded.replace(/^\uFEFF/, '').trim();
}

const QM_FULL_TO_ABBR: ReadonlyArray<{ re: RegExp; abbr: string }> = [
  { re: /\b(?:de\s+)?infantaria\b/i, abbr: 'INF' },
  { re: /\b(?:de\s+)?comunica(?:ç|c)(?:õ|o)es\b/i, abbr: 'COM' },
  { re: /\b(?:de\s+)?cavalaria\b/i, abbr: 'CAV' },
  { re: /\b(?:de\s+)?artilharia\b/i, abbr: 'ART' },
  { re: /\b(?:de\s+)?engenharia\b/i, abbr: 'ENG' },
  { re: /\b(?:de\s+)?intend(?:ê|e)ncia\b/i, abbr: 'INT' },
  { re: /\b(?:de\s+)?material\s+b(?:é|e)lico\b/i, abbr: 'MB' },
  { re: /\b(?:de\s+)?sa(?:ú|u)de\b/i, abbr: 'SAU' },
  { re: /\b(?:de\s+)?m(?:ú|u)sic[ao]\b/i, abbr: 'MÚS' },
  { re: /\b(?:de\s+)?avia(?:ç|c)(?:ã|a)o\b/i, abbr: 'AV' },
  { re: /\b(?:de\s+)?topografia\b/i, abbr: 'TOP' },
  { re: /\b(?:de\s+)?corneteiro\b/i, abbr: 'COR' },
];

const KNOWN_QM_ABBR_RE =
  /\b(INF|COM|CAV|ART|ENG|INT|MB|MAT\s*BEL|QMB|SAU|SAÚDE|MÚS|MUS|AV|QAO|QCO|QEM|QEMA|TOP|COR|VET|MED|DENT|FARM|ENF|MNT\s*COM|MNT\s*ARM|MNT\s*VTR(?:\s*AUTO)?|0\d\/\d{2})\b/i;

function normalizeRankToken(raw: string): string {
  const clean = raw.replace(/\s+/g, ' ').trim().toUpperCase().replace(/°/g, 'º');
  if (/^1[º]?\s*S(?:GT|ARGENTO)$/.test(clean)) return '1º SGT';
  if (/^2[º]?\s*S(?:GT|ARGENTO)$/.test(clean)) return '2º SGT';
  if (/^3[º]?\s*S(?:GT|ARGENTO)$/.test(clean)) return '3º SGT';
  if (/^S(?:UB)?T(?:EN(?:ENTE)?)?$/.test(clean)) return 'ST';
  if (/^C(?:B|ABO)$/.test(clean)) return 'CB';
  if (/^S(?:D|OLDADO)$/.test(clean)) return 'SD';
  if (/^ASP(?:IRANTE)?(?:\s*OF)?$/.test(clean)) return 'ASP';
  if (/^1[º]?\s*T(?:EN|ENENTE)$/.test(clean)) return '1º TEN';
  if (/^2[º]?\s*T(?:EN|ENENTE)$/.test(clean)) return '2º TEN';
  if (/^CAP(?:IT(?:Ã|A)O)?$/.test(clean)) return 'CAP';
  if (/^MAJ(?:OR)?$/.test(clean)) return 'MAJ';
  if (/^(?:TC|TEN\s*CEL|TENENTE[\s-]CORONEL)$/.test(clean)) return 'TC';
  if (/^CEL|CORONEL$/.test(clean)) return 'CEL';
  return clean;
}

const RANK_PATTERN_STR =
  '(?:[123][º°]\\s*S(?:gt|argento)|Subten(?:ente)?|ST|Cb|Cabo|Sd|Soldado|Asp(?:irante)?(?:\\s*Of)?|[12][º°]\\s*Ten(?:ente)?|Cap(?:it[ãa]o)?|Maj(?:or)?|Ten\\s*Cel|TC|Cel|Coronel)';

/**
 * Robust local heuristic parser that extracts rank, QM, full name, and clean body paragraphs
 * from any raw text file (works 100% offline and as a safety net alongside the server parser).
 */
export function parseReferenciaTextLocally(
  rawText: string,
  fileName = ''
): ParsedReferenciaFileOutput {
  const normalizedNewlines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // Split into blocks (double newline if present, else line-by-line smart merge)
  const hasBlankLineParagraphs = /\n\s*\n/.test(normalizedNewlines);
  let rawLines: string[] = [];

  if (hasBlankLineParagraphs) {
    rawLines = normalizedNewlines
      .split(/\n\s*\n+/)
      .map((blk) => blk.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
  } else {
    const singleLines = normalizedNewlines
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    // Keep short metadata/header lines separate; merge wrapped sentences if needed
    for (const line of singleLines) {
      rawLines.push(line);
    }
  }

  let postoGrad = '';
  let qm = '';
  let nomeCompleto = '';
  let closingMotto = '';
  let signerName = '';
  let signerRole = '';
  let dateCity = '';
  let dateIso = '';

  const fullText = normalizedNewlines;

  // 1. Look for explicit labeled fields (Nome:, Militar:, QM:, QMS:, Posto/Grad:)
  const explicitQmMatch = fullText.match(
    /\b(?:QM|QMS|QAS|ARMA|QUADRO)\s*[:\-–]\s*([A-Za-zÀ-ÿ0-9/ ]{2,30})/i
  );
  if (explicitQmMatch) {
    const cand = explicitQmMatch[1].trim().split(/[\n,;.]/)[0].trim();
    const mapped = QM_FULL_TO_ABBR.find((item) => item.re.test(cand));
    qm = mapped ? mapped.abbr : cand.toUpperCase();
  }

  const explicitNameMatch = fullText.match(
    /\b(?:MILITAR|HOMENAGEADO|NOME(?:\s+COMPLETO)?)\s*[:\-–]\s*([^\n]+)/i
  );
  if (explicitNameMatch) {
    const line = explicitNameMatch[1].trim();
    const rMatch = line.match(new RegExp(`^(${RANK_PATTERN_STR})\\s+(.+)$`, 'i'));
    if (rMatch) {
      postoGrad = normalizeRankToken(rMatch[1]);
      const rest = rMatch[2].trim();
      const qmPrefix = rest.match(
        new RegExp(`^(${KNOWN_QM_ABBR_RE.source})\\s+(.+)$`, 'i')
      );
      if (qmPrefix) {
        if (!qm) qm = qmPrefix[1].toUpperCase();
        nomeCompleto = qmPrefix[2].trim().toUpperCase();
      } else {
        nomeCompleto = rest.toUpperCase();
      }
    } else {
      nomeCompleto = line.toUpperCase();
    }
  }

  // 2. Look for "ELOGIO DE ... - <RANK> <QM?> <NAME>"
  const elogioLineMatch = fullText.match(
    /ELOGIO\s+DE\s+[A-ZÀ-Ÿ]+\s*[–—-]\s*([^\n]+)/i
  );
  if (elogioLineMatch) {
    const tail = elogioLineMatch[1].trim();
    const rankAndRest = tail.match(new RegExp(`^(${RANK_PATTERN_STR})\\s+(.+)$`, 'i'));
    if (rankAndRest) {
      if (!postoGrad) postoGrad = normalizeRankToken(rankAndRest[1]);
      let rest = rankAndRest[2].trim();
      const qmLead = rest.match(
        new RegExp(`^(?:de\\s+)?(${KNOWN_QM_ABBR_RE.source})\\s+(.+)$`, 'i')
      );
      if (qmLead) {
        if (!qm) qm = qmLead[1].toUpperCase();
        rest = qmLead[2].trim();
      } else {
        for (const item of QM_FULL_TO_ABBR) {
          const fullLead = rest.match(new RegExp(`^${item.re.source}\\s+(.+)$`, 'i'));
          if (fullLead) {
            if (!qm) qm = item.abbr;
            rest = fullLead[1].trim();
            break;
          }
        }
      }
      if (!nomeCompleto && rest.length >= 3) {
        nomeCompleto = rest.replace(/[.,;]+$/, '').toUpperCase();
      }
    }
  }

  // 3. Scan body text for "<Rank> [de <Arma> | <QM>] <Proper Name>"
  if (!postoGrad || !nomeCompleto || !qm) {
    const inlineRankRe = new RegExp(
      `\\b(${RANK_PATTERN_STR})\\s+(?:(de\\s+[A-Za-zÀ-ÿ]+(?:\\s+[A-Za-zÀ-ÿ]+)?|${KNOWN_QM_ABBR_RE.source})\\s+)?([A-ZÀ-Ÿ][a-zà-ÿA-ZÀ-Ÿ]+(?:\\s+(?:d[aeo]s?\\s+)?[A-ZÀ-Ÿ][a-zà-ÿA-ZÀ-Ÿ]+){1,5})`,
      'g'
    );
    let m: RegExpExecArray | null;
    while ((m = inlineRankRe.exec(fullText)) !== null) {
      const candRank = normalizeRankToken(m[1]);
      const candMid = (m[2] || '').trim();
      const candName = (m[3] || '').trim();
      // Skip commander signature lines (TC / Cel at the bottom)
      if (/^(?:TC|CEL)$/.test(candRank) && /COMANDANTE/i.test(fullText.slice(m.index, m.index + 160))) {
        continue;
      }
      if (!postoGrad) postoGrad = candRank;
      if (!qm && candMid) {
        const mapped = QM_FULL_TO_ABBR.find((item) => item.re.test(candMid));
        if (mapped) {
          qm = mapped.abbr;
        } else if (KNOWN_QM_ABBR_RE.test(candMid)) {
          qm = candMid.toUpperCase();
        }
      }
      if (!nomeCompleto && candName.length >= 5) {
        nomeCompleto = candName.toUpperCase();
      }
      if (postoGrad && qm && nomeCompleto) break;
    }
  }

  // 4. Fallback QM scan across whole text if still missing (e.g. "Arma de Infantaria", "1º Sgt de Infantaria")
  if (!qm) {
    for (const item of QM_FULL_TO_ABBR) {
      if (
        new RegExp(
          `(?:${RANK_PATTERN_STR}\\s+${item.re.source}|Arma\\s+${item.re.source}|QM[S]?\\s+${item.re.source})`,
          'i'
        ).test(fullText)
      ) {
        qm = item.abbr;
        break;
      }
    }
  }

  // 5. Fallback from filename (e.g. "REF-1º-Sgt-Robson-Santos.txt")
  if (!nomeCompleto && fileName) {
    const cleanFile = fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/\b(?:ref|referencia|elogiosa|elogio|\(\d+\))\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const fnRank = cleanFile.match(new RegExp(`(${RANK_PATTERN_STR})\\s+(.+)`, 'i'));
    if (fnRank) {
      if (!postoGrad) postoGrad = normalizeRankToken(fnRank[1]);
      nomeCompleto = fnRank[2].trim().toUpperCase();
    }
  }

  // 6. Detect explicit closing date line (e.g. "Rio de Janeiro, 12 de novembro de 2026.")
  const dateRe =
    /^([A-Za-zÀ-ÿ\s]+?),\s*(\d{1,2})[º°]?\s+de\s+(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})\.?$/i;

  const monthIdxMap: Record<string, string> = {
    janeiro: '01',
    fevereiro: '02',
    marco: '03',
    março: '03',
    abril: '04',
    maio: '05',
    junho: '06',
    julho: '07',
    agosto: '08',
    setembro: '09',
    outubro: '10',
    novembro: '11',
    dezembro: '12',
  };

  // Filter out metadata/header/footer lines to keep clean body paragraphs
  const paragraphs: string[] = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const upper = trimmed.toUpperCase();

    if (
      upper === 'REFERÊNCIA ELOGIOSA' ||
      upper === 'REFERENCIA ELOGIOSA' ||
      upper === 'REFERÊNCIA' ||
      upper === 'ELOGIOSA' ||
      upper === 'REGIMENTO SAMPAIO' ||
      upper === 'SAMPAIO!' ||
      /^LEÕES DE GUERRA!?\s*AÇO!?$/i.test(trimmed) ||
      /^1[º°]\s*BATALH[ÃA]O\s+DE\s+INFANTARIA\s+MECANIZADO/i.test(trimmed) ||
      /^"OS PUNHOS DE A[ÇC]O/i.test(trimmed) ||
      /^ELOGIO\s+DE\s+/i.test(trimmed) ||
      /^(?:QM|QMS|QAS|NOME|MILITAR|HOMENAGEADO|POSTO|GRADUA[ÇC][ÃA]O)\s*[:\-–]/i.test(trimmed)
    ) {
      continue;
    }

    // Exact match to detected honoree line alone on cover
    if (
      nomeCompleto &&
      upper.includes(nomeCompleto) &&
      trimmed.length <= nomeCompleto.length + 24 &&
      !/[.!?;]/.test(trimmed)
    ) {
      continue;
    }

    if (/^Le[õo]es de Guerra.*SAMPAIO!?$/i.test(trimmed)) {
      closingMotto = trimmed;
      continue;
    }

    const dm = trimmed.match(dateRe);
    if (dm) {
      dateCity = dm[1].trim();
      const dayPad = String(Number(dm[2])).padStart(2, '0');
      const monthPad = monthIdxMap[dm[3].toLowerCase()] || '01';
      dateIso = `${dm[4]}-${monthPad}-${dayPad}`;
      continue;
    }

    if (/^[A-ZÀ-Ÿ\s]{6,}\s*[–—-]\s*(?:TC|CEL|MAJ|CAP|GEN)\b/.test(trimmed)) {
      signerName = trimmed;
      continue;
    }

    if (/^Comandante\s+d[eo]\b/i.test(trimmed) && trimmed.length <= 120) {
      signerRole = trimmed;
      continue;
    }

    paragraphs.push(trimmed);
  }

  return {
    postoGrad,
    qm,
    nomeCompleto,
    elogioCategory: inferElogioCategoryFromRank(postoGrad),
    paragraphs,
    closingMotto,
    signerName,
    signerRole,
    dateCity,
    dateIso,
  };
}

/**
 * Legacy helper kept for compatibility — wraps universal raw extractor + local parser.
 */
export async function importReferenciaFileText(file: File): Promise<{
  paragraphsHtml: string;
  detectedHonoree?: string;
  detectedHeading?: string;
}> {
  const rawText = await extractRawTextFromAnyFile(file);
  const parsed = parseReferenciaTextLocally(rawText, file.name);
  const honoreeLine = buildFormattedHonoreeLine(
    parsed.postoGrad,
    parsed.qm,
    parsed.nomeCompleto
  );
  const headingLine = honoreeLine
    ? buildFormattedElogioHeading(
        parsed.postoGrad,
        parsed.qm,
        parsed.nomeCompleto,
        parsed.elogioCategory
      )
    : undefined;
  const paragraphsHtml =
    parsed.paragraphs.length > 0
      ? parsed.paragraphs.map((p) => `<p>${escapeHtmlText(p)}</p>`).join('')
      : '<p><br></p>';

  return {
    paragraphsHtml,
    detectedHonoree: honoreeLine || undefined,
    detectedHeading: headingLine,
  };
}

