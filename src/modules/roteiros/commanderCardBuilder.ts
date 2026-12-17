import {
  ApresentacaoMilitary,
  DespedidaMilitary,
  PromocaoBulletinBlock,
  PromocaoMilitary,
  RoteiroDocumentState,
  RoteiroOpeningData,
  escapeHtml,
  formatBirthDateFullPtBr,
  getResolvedLocal,
} from './roteirosTypes';

export type CommanderCeremonyKind = 'apresentacao' | 'despedida' | 'promocao';
export type CommanderFontSizePreset = 'normal' | 'large' | 'xlarge';

export interface CommanderFactLine {
  label: string;
  value?: string;
  subLines?: string[];
  emphasis?: boolean;
}

export interface CommanderMilitaryBlock {
  id: string;
  index: number;
  headingPrimary: string;
  headingSecondary?: string;
  facts: CommanderFactLine[];
}

export interface CommanderSection {
  kind: CommanderCeremonyKind;
  title: string;
  blocks: CommanderMilitaryBlock[];
  footerNote?: string;
  emptyHint: string;
}

export interface CommanderCardDocument {
  kinds: CommanderCeremonyKind[];
  title: string;
  local: string;
  omName: string;
  sections: CommanderSection[];
  totalMilitaryCount: number;
}

export interface CommanderPageItem {
  key: string;
  sectionKind: CommanderCeremonyKind;
  sectionHeader?: {
    orderNumber: number;
    title: string;
    count: number;
  };
  block?: CommanderMilitaryBlock;
  emptyHint?: string;
  footerNote?: string;
}

export interface PaginatedCommanderPage {
  pageIndex: number;
  items: CommanderPageItem[];
}

export const COMMANDER_CEREMONY_META: Record<
  CommanderCeremonyKind,
  {
    shortLabel: string;
    combinedNoun: string;
    cardTitle: string;
    description: string;
  }
> = {
  apresentacao: {
    shortLabel: 'Apresentação',
    combinedNoun: 'APRESENTAÇÃO',
    cardTitle: 'APRESENTAÇÃO DE MILITARES',
    description: 'Ficha objetiva com dados completos dos militares que se apresentam.',
  },
  despedida: {
    shortLabel: 'Despedida',
    combinedNoun: 'DESPEDIDA',
    cardTitle: 'DESPEDIDA DE MILITARES',
    description: 'Relação direta somente com os nomes dos militares que se despedem.',
  },
  promocao: {
    shortLabel: 'Promoção',
    combinedNoun: 'PROMOÇÃO',
    cardTitle: 'PROMOÇÃO DE MILITARES',
    description: 'Ficha objetiva com posto/graduação, critério/data e base do boletim.',
  },
};

export const COMMANDER_FONT_SIZE_CONFIG: Record<
  CommanderFontSizePreset,
  {
    label: string;
    titlePt: number;
    sectionPt: number;
    metaPt: number;
    headingPt: number;
    secondaryPt: number;
    bodyPt: number;
    lineHeight: number;
  }
> = {
  normal: {
    label: 'Normal (13pt)',
    titlePt: 20,
    sectionPt: 14,
    metaPt: 12.5,
    headingPt: 15,
    secondaryPt: 12,
    bodyPt: 13,
    lineHeight: 1.45,
  },
  large: {
    label: 'Grande (15pt)',
    titlePt: 22,
    sectionPt: 15,
    metaPt: 13.5,
    headingPt: 16.5,
    secondaryPt: 13,
    bodyPt: 14.5,
    lineHeight: 1.48,
  },
  xlarge: {
    label: 'Extra grande (17pt)',
    titlePt: 24,
    sectionPt: 16.5,
    metaPt: 14.5,
    headingPt: 18,
    secondaryPt: 14,
    bodyPt: 16.5,
    lineHeight: 1.5,
  },
};

function stripLeadingArticle(raw: string): string {
  return raw.trim().replace(/^(?:O\s+SENHOR|A\s+SENHORA|O|A)\s+/i, '').trim();
}

function normalizeMatchKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function joinPortugueseUpper(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} E ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} E ${items[items.length - 1]}`;
}

function buildCombinedCommanderTitle(kinds: CommanderCeremonyKind[]): string {
  if (kinds.length === 0) return 'ROTEIRO DO COMANDANTE';
  if (kinds.length === 1) return COMMANDER_CEREMONY_META[kinds[0]].cardTitle;
  const nouns = kinds.map((k) => COMMANDER_CEREMONY_META[k].combinedNoun);
  return `${joinPortugueseUpper(nouns)} DE MILITARES`;
}

function getCommanderAuthorityName(opening: RoteiroOpeningData): string {
  const shortSpeaker = stripLeadingArticle(opening.authorityShortSpeaker || '');
  if (shortSpeaker) return shortSpeaker;
  const fallback = [opening.authorityRank.trim(), opening.authorityFullName.trim()]
    .filter(Boolean)
    .join(' ');
  return fallback || 'COMANDANTE DO BATALHÃO';
}

function formatReadableBirthDate(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const fullUpper = formatBirthDateFullPtBr(trimmed);
  if (!fullUpper) return trimmed;
  return fullUpper
    .toLowerCase()
    .replace(/^0(\d)\b/, '$1')
    .replace(/\bde\b/g, 'de');
}

function formatCleanOriginOm(originOm: string): string {
  return originOm
    .trim()
    .replace(/^(?:ORIUND[OA]\s+)?(?:DO\(A\)|DOS|DAS|DO|DA)\s+/i, '')
    .trim();
}

function extractConciseBulletinReference(bulletin: PromocaoBulletinBlock): string {
  const refLabel = (bulletin.referenceLabel || '').trim();
  const text = (bulletin.transcriptionText || '').trim();

  const isGenericLabel =
    !refLabel ||
    /^(modelo de transcri[çc][ãa]o|transcri[çc][ãa]o autom[áa]tica|boletim\s+\d+)$/i.test(
      refLabel
    );

  if (text) {
    const conformeMatch = text.match(
      /^CONFORME\s+PUBLICAD[OA]\s+(?:NO|NA|EM)\s+([^.\n]{8,220})/i
    );
    if (conformeMatch && conformeMatch[1]) {
      const cleaned = conformeMatch[1].trim().replace(/[,;:\s]+$/, '');
      if (cleaned.length >= 6) return cleaned;
    }

    const portariaMatch = text.match(
      /((?:BOLETIM(?:\s+(?:DO\s+EX[ÉE]RCITO|INTERNO|RESERVADO))?[^.\n]{0,140}?(?:PORTARIA|ADITAMENTO|N[º°o])[^.\n]{0,120})|(?:PORTARIA\s*[-–]?\s*[^.\n]{6,160})|(?:BI\s*N[º°o]\s*[^.\n]{4,120})|(?:DECRETO\s*N[º°o]?\s*[^.\n]{4,140}))/i
    );
    if (portariaMatch && portariaMatch[1]) {
      const cleaned = portariaMatch[1].trim().replace(/[,;:\s]+$/, '');
      if (cleaned.length >= 6) return cleaned;
    }
  }

  if (!isGenericLabel) {
    return refLabel;
  }

  if (text) {
    const firstSentence = text.split(/[.\n]/)[0]?.trim() || '';
    if (firstSentence) {
      return firstSentence.length > 180 ? `${firstSentence.slice(0, 177).trim()}...` : firstSentence;
    }
  }

  return refLabel;
}

function resolveBulletinBaseForMilitary(
  military: PromocaoMilitary,
  bulletins: PromocaoBulletinBlock[]
): string {
  const activeBulletins = (bulletins || []).filter(
    (b) => (b.transcriptionText || '').trim() || (b.referenceLabel || '').trim()
  );
  if (activeBulletins.length === 0) return '';

  const fullKey = normalizeMatchKey(military.fullName || '');
  const warKey = normalizeMatchKey(military.warName || '');

  if (activeBulletins.length > 1 && (fullKey || warKey)) {
    const matching = activeBulletins.filter((b) => {
      const textKey = normalizeMatchKey(`${b.referenceLabel || ''} ${b.transcriptionText || ''}`);
      if (fullKey && fullKey.length >= 4 && textKey.includes(fullKey)) return true;
      if (warKey && warKey.length >= 3 && textKey.includes(warKey)) return true;
      return false;
    });
    if (matching.length > 0) {
      const refs = Array.from(
        new Set(matching.map(extractConciseBulletinReference).filter(Boolean))
      );
      if (refs.length > 0) return refs.join(' ; ');
    }
  }

  const allRefs = Array.from(
    new Set(activeBulletins.map(extractConciseBulletinReference).filter(Boolean))
  );
  return allRefs.join(' ; ');
}

function buildApresentacaoBlock(
  m: ApresentacaoMilitary,
  index: number
): CommanderMilitaryBlock {
  const baseIdentity = [m.rank.trim(), m.branch.trim(), m.fullName.trim()]
    .filter(Boolean)
    .join(' ');
  const warClean = (m.warName || '').trim();
  const headingPrimary = warClean
    ? baseIdentity
      ? `${baseIdentity} (${warClean})`
      : `(${warClean})`
    : baseIdentity || `Militar ${index + 1}`;

  const facts: CommanderFactLine[] = [];

  const originClean = formatCleanOriginOm(m.originOm || '');
  if (originClean) {
    facts.push({ label: 'Origem', value: originClean });
  }

  const roleClean = (m.reasonOrRole || '').trim();
  if (roleClean) {
    facts.push({ label: 'Função / motivo', value: roleClean });
  }

  const birthDateFormatted = m.birthDate ? formatReadableBirthDate(m.birthDate) : '';
  const birthPlaceClean = (m.birthCityState || '').trim();
  const birthParts = [birthDateFormatted, birthPlaceClean].filter(Boolean);
  if (birthParts.length > 0) {
    facts.push({ label: 'Nascimento', value: birthParts.join(' — ') });
  }

  const spouseClean = (m.spouseName || '').trim();
  const includeSpouse =
    m.hasSpouse !== undefined ? m.hasSpouse && Boolean(spouseClean) : Boolean(spouseClean);
  const validChildren = (Array.isArray(m.children) ? m.children : []).filter((c) =>
    c.name.trim()
  );
  const includeChildren =
    m.hasChildren !== undefined
      ? m.hasChildren && validChildren.length > 0
      : validChildren.length > 0;

  if (includeSpouse || includeChildren) {
    const familySubLines: string[] = [];
    if (includeSpouse && spouseClean) {
      const spouseTitle = m.spouseGender === 'M' ? 'Marido' : 'Esposa';
      familySubLines.push(`${spouseTitle}: ${spouseClean}`);
    }
    if (includeChildren && validChildren.length > 0) {
      if (validChildren.length === 1) {
        const onlyChild = validChildren[0];
        const childLabel = onlyChild.gender === 'F' ? 'Filha' : 'Filho';
        familySubLines.push(`${childLabel}: ${onlyChild.name.trim()}`);
      } else {
        familySubLines.push(`Filhos: ${validChildren.map((c) => c.name.trim()).join(', ')}`);
      }
    }
    if (familySubLines.length === 1) {
      facts.push({ label: 'Família', value: familySubLines[0] });
    } else {
      facts.push({ label: 'Família', subLines: familySubLines });
    }
  }

  const coursesRaw = (m.coursesAndInternships || '').trim();
  if (coursesRaw) {
    const parsedLines = coursesRaw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line, idx) => {
        if (!line) return false;
        if (idx === 0 && /^CURSOS\s+E\s+EST[ÁA]GIOS\s*:?$/i.test(line)) return false;
        return true;
      });

    if (parsedLines.length === 1) {
      facts.push({ label: 'Cursos e estágios', value: parsedLines[0] });
    } else if (parsedLines.length > 1) {
      facts.push({ label: 'Cursos e estágios', subLines: parsedLines });
    }
  }

  return {
    id: m.id,
    index,
    headingPrimary,
    facts,
  };
}

/**
 * Despedida (Modo Comandante): somente os nomes dos militares que estão se despedindo.
 */
function buildDespedidaBlock(m: DespedidaMilitary, index: number): CommanderMilitaryBlock {
  const headingPrimary =
    [m.rank.trim(), (m.branch || '').trim(), m.fullName.trim()].filter(Boolean).join(' ') ||
    `Militar ${index + 1}`;

  return {
    id: m.id,
    index,
    headingPrimary,
    facts: [],
  };
}

function buildPromocaoBlock(
  m: PromocaoMilitary,
  index: number,
  bulletins: PromocaoBulletinBlock[]
): CommanderMilitaryBlock {
  const warClean = (m.warName || '').trim();
  const fullClean = (m.fullName || '').trim();
  const sameName =
    warClean &&
    fullClean &&
    normalizeMatchKey(warClean) === normalizeMatchKey(fullClean);

  const headingPrimary = warClean || fullClean || `Promovido ${index + 1}`;
  const headingSecondary = warClean && fullClean && !sameName ? fullClean : undefined;

  const facts: CommanderFactLine[] = [];

  const prevRank = (m.previousRank || '').trim();
  const newRank = (m.newRank || '').trim();
  const branch = (m.branch || '').trim();

  let promoLine = '';
  if (prevRank && newRank) {
    promoLine = `${prevRank} → ${newRank}`;
  } else {
    promoLine = newRank || prevRank;
  }
  if (branch) {
    promoLine = promoLine ? `${promoLine} — ${branch}` : branch;
  }
  if (promoLine) {
    facts.push({ label: 'Promoção', value: promoLine, emphasis: true });
  }

  const criterionClean = (m.criterionOrDate || '').trim();
  if (criterionClean) {
    facts.push({ label: 'Critério / data', value: criterionClean });
  }

  const baseRef = resolveBulletinBaseForMilitary(m, bulletins);
  if (baseRef) {
    facts.push({ label: 'Base', value: baseRef });
  }

  return {
    id: m.id,
    index,
    headingPrimary,
    headingSecondary,
    facts,
  };
}

function buildSingleCommanderSection(
  state: RoteiroDocumentState,
  kind: CommanderCeremonyKind
): CommanderSection {
  const meta = COMMANDER_CEREMONY_META[kind];

  if (kind === 'apresentacao') {
    const valid = state.apresentacaoList.filter(
      (m) =>
        m.fullName.trim() ||
        (m.warName || '').trim() ||
        m.rank.trim() ||
        m.originOm.trim()
    );
    return {
      kind,
      title: meta.cardTitle,
      blocks: valid.map((m, idx) => buildApresentacaoBlock(m, idx)),
      emptyHint:
        'Nenhum militar cadastrado em Apresentação. Preencha ou importe os militares no painel lateral.',
    };
  }

  if (kind === 'despedida') {
    const valid = state.despedidaList.filter((m) => m.fullName.trim() || m.rank.trim());
    return {
      kind,
      title: meta.cardTitle,
      blocks: valid.map((m, idx) => buildDespedidaBlock(m, idx)),
      emptyHint:
        'Nenhum militar cadastrado em Despedida. Preencha os militares no painel lateral.',
    };
  }

  const valid = state.promocaoList.filter(
    (m) =>
      (m.warName || '').trim() ||
      m.fullName.trim() ||
      m.newRank.trim() ||
      m.previousRank.trim()
  );

  const authority = getCommanderAuthorityName(state.opening);
  const includeInsignia = state.promocaoIncludeInsignia;
  const includeSpeech = state.includeSpeech;

  let footerNote: string | undefined;
  if (includeInsignia && includeSpeech) {
    footerNote = `Entrega das divisas e uso da palavra — ${authority}.`;
  } else if (includeInsignia) {
    footerNote = `Entrega das divisas — ${authority}.`;
  } else if (includeSpeech) {
    footerNote = `Uso da palavra — ${authority}.`;
  } else {
    footerNote = `Entrega das divisas e uso da palavra — ${authority}.`;
  }

  return {
    kind,
    title: meta.cardTitle,
    blocks: valid.map((m, idx) => buildPromocaoBlock(m, idx, state.promocaoBulletins)),
    footerNote,
    emptyHint:
      'Nenhum militar promovido cadastrado. Importe o boletim ou adicione os promovidos no painel lateral.',
  };
}

export function buildCommanderCardDocument(
  state: RoteiroDocumentState,
  kinds: readonly CommanderCeremonyKind[]
): CommanderCardDocument {
  const uniqueKinds: CommanderCeremonyKind[] = [];
  for (const k of kinds) {
    if (!uniqueKinds.includes(k)) uniqueKinds.push(k);
  }
  const activeKinds: CommanderCeremonyKind[] =
    uniqueKinds.length > 0 ? uniqueKinds : ['apresentacao'];

  const sections = activeKinds.map((kind) => buildSingleCommanderSection(state, kind));
  const totalMilitaryCount = sections.reduce((sum, sec) => sum + sec.blocks.length, 0);

  return {
    kinds: activeKinds,
    title: buildCombinedCommanderTitle(activeKinds),
    local: getResolvedLocal(state.opening),
    omName: state.opening.omName.trim(),
    sections,
    totalMilitaryCount,
  };
}

function estimateLines(text: string, charsPerLine: number): number {
  if (!text.trim()) return 1;
  return text
    .split(/\r?\n/)
    .reduce((sum, part) => sum + Math.max(1, Math.ceil(part.trim().length / charsPerLine)), 0);
}

function estimateBlockHeightPx(
  block: CommanderMilitaryBlock,
  fontPreset: CommanderFontSizePreset
): number {
  const cfg = COMMANDER_FONT_SIZE_CONFIG[fontPreset];
  const bodyPx = cfg.bodyPt * 1.333;
  const headingPx = cfg.headingPt * 1.333;
  const linePx = bodyPx * cfg.lineHeight;
  const charsPerBodyLine = Math.max(24, Math.floor(620 / (bodyPx * 0.56)));
  const charsPerHeadingLine = Math.max(18, Math.floor(620 / (headingPx * 0.6)));

  const hasFacts = block.facts.length > 0;
  let height = hasFacts ? 34 : 28;
  height += estimateLines(block.headingPrimary, charsPerHeadingLine) * (headingPx * 1.25);
  if (block.headingSecondary) {
    height += estimateLines(block.headingSecondary, charsPerBodyLine) * (bodyPx * 1.25) + 4;
  }

  if (hasFacts) {
    height += 12;
    for (const fact of block.facts) {
      if (fact.subLines && fact.subLines.length > 0) {
        height += linePx;
        for (const sub of fact.subLines) {
          height += estimateLines(sub, Math.max(20, charsPerBodyLine - 4)) * linePx + 2;
        }
        height += 6;
      } else if (fact.value) {
        const combined = `${fact.label}: ${fact.value}`;
        height += estimateLines(combined, charsPerBodyLine) * linePx + 6;
      }
    }
  }

  return height;
}

export function paginateCommanderCardToA4Pages(
  doc: CommanderCardDocument,
  fontPreset: CommanderFontSizePreset
): PaginatedCommanderPage[] {
  const PAGE_USABLE_H = 975;
  const FIRST_PAGE_HEADER_H = 114;
  const CONT_PAGE_HEADER_H = 66;
  const ITEM_GAP = 16;
  const SECTION_HEADER_H = 44;
  const EMPTY_HINT_H = 100;
  const FOOTER_H = 56;

  const isCombined = doc.sections.length > 1;
  const allItems: Array<{ item: CommanderPageItem; height: number }> = [];

  doc.sections.forEach((section, secIdx) => {
    const headerPayload = isCombined
      ? {
          orderNumber: secIdx + 1,
          title: section.title,
          count: section.blocks.length,
        }
      : undefined;

    if (section.blocks.length === 0) {
      allItems.push({
        item: {
          key: `${section.kind}_empty`,
          sectionKind: section.kind,
          sectionHeader: headerPayload,
          emptyHint: section.emptyHint,
        },
        height: (headerPayload ? SECTION_HEADER_H : 0) + EMPTY_HINT_H,
      });
    } else {
      section.blocks.forEach((block, blockIdx) => {
        const attachHeader = blockIdx === 0 ? headerPayload : undefined;
        allItems.push({
          item: {
            key: `${section.kind}_${block.id}`,
            sectionKind: section.kind,
            sectionHeader: attachHeader,
            block,
          },
          height:
            (attachHeader ? SECTION_HEADER_H : 0) + estimateBlockHeightPx(block, fontPreset),
        });
      });
    }

    if (section.footerNote) {
      allItems.push({
        item: {
          key: `${section.kind}_footer`,
          sectionKind: section.kind,
          footerNote: section.footerNote,
        },
        height: FOOTER_H,
      });
    }
  });

  if (allItems.length === 0) {
    return [{ pageIndex: 0, items: [] }];
  }

  const pages: PaginatedCommanderPage[] = [{ pageIndex: 0, items: [] }];
  let currentY = FIRST_PAGE_HEADER_H;

  for (const entry of allItems) {
    const activePage = pages[pages.length - 1];
    const gapBefore = activePage.items.length > 0 ? ITEM_GAP : 0;

    if (activePage.items.length > 0 && currentY + gapBefore + entry.height > PAGE_USABLE_H) {
      pages.push({ pageIndex: pages.length, items: [entry.item] });
      currentY = CONT_PAGE_HEADER_H + entry.height;
    } else {
      activePage.items.push(entry.item);
      currentY += gapBefore + entry.height;
    }
  }

  return pages;
}

function buildCommanderWordFilename(title: string): string {
  const normalized = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 56);
  return `COMANDANTE_${normalized || 'ROTEIRO'}.doc`;
}

export function exportCommanderCardToWordDoc(
  doc: CommanderCardDocument,
  pages: PaginatedCommanderPage[],
  fontPreset: CommanderFontSizePreset
): void {
  const cfg = COMMANDER_FONT_SIZE_CONFIG[fontPreset];

  const pagesHtml = pages
    .map((page, pageIdx) => {
      const headerHtml =
        pageIdx === 0
          ? `
            <div style="border-bottom:2pt solid #000000; padding-bottom:8pt; margin-bottom:16pt;">
              <div style="font-size:${cfg.titlePt}pt; font-weight:700; color:#000000; letter-spacing:0.4pt; line-height:1.15;">
                ${escapeHtml(doc.title)}
              </div>
              <div style="font-size:${cfg.metaPt}pt; font-weight:700; color:#111111; margin-top:5pt;">
                LOCAL: ${escapeHtml(doc.local)}
              </div>
            </div>
          `
          : `
            <div style="border-bottom:1.5pt solid #000000; padding-bottom:6pt; margin-bottom:14pt;">
              <span style="font-size:12pt; font-weight:700; color:#000000;">${escapeHtml(doc.title)} (continuação)</span>
              <span style="font-size:11pt; color:#222222;"> &nbsp;·&nbsp; LOCAL: ${escapeHtml(doc.local)}</span>
            </div>
          `;

      const itemsHtml = page.items
        .map((item) => {
          const sectionTitleHtml = item.sectionHeader
            ? `
              <div style="margin:10pt 0 8pt 0; padding-bottom:4pt; border-bottom:1.5pt solid #000000; font-size:${cfg.sectionPt}pt; font-weight:700; color:#000000;">
                ${item.sectionHeader.orderNumber}. ${escapeHtml(item.sectionHeader.title)}
              </div>
            `
            : '';

          if (item.emptyHint) {
            return `${sectionTitleHtml}
              <div style="border:1pt dashed #000000; padding:14pt; text-align:center; font-size:${cfg.bodyPt}pt; color:#000000; margin-bottom:12pt;">
                ${escapeHtml(item.emptyHint)}
              </div>`;
          }

          if (item.footerNote) {
            return `
              <div style="margin-top:10pt; margin-bottom:12pt; padding-top:8pt; border-top:1.5pt solid #000000; font-size:${cfg.bodyPt}pt; font-weight:700; color:#000000; line-height:1.4;">
                ${escapeHtml(item.footerNote)}
              </div>
            `;
          }

          const block = item.block;
          if (!block) return sectionTitleHtml;

          const hasFacts = block.facts.length > 0;
          const secondaryHtml = block.headingSecondary
            ? `<div style="font-size:${cfg.secondaryPt}pt; font-weight:600; color:#222222; margin-top:2pt;">${escapeHtml(
                block.headingSecondary
              )}</div>`
            : '';

          const factsHtml = hasFacts
            ? block.facts
                .map((fact) => {
                  if (fact.subLines && fact.subLines.length > 0) {
                    const subItems = fact.subLines
                      .map(
                        (line) =>
                          `<div style="margin:2pt 0 0 12pt; font-size:${cfg.bodyPt}pt; line-height:${cfg.lineHeight}; color:#000000;">• ${escapeHtml(
                            line
                          )}</div>`
                      )
                      .join('');
                    return `
                      <div style="margin-top:6pt;">
                        <div style="font-size:${cfg.bodyPt}pt; font-weight:700; line-height:${cfg.lineHeight}; color:#000000;">${escapeHtml(
                          fact.label
                        )}:</div>
                        ${subItems}
                      </div>
                    `;
                  }
                  return `
                    <div style="margin-top:6pt; font-size:${cfg.bodyPt}pt; line-height:${cfg.lineHeight}; color:#000000;">
                      <strong>${escapeHtml(fact.label)}:</strong> ${
                        fact.emphasis
                          ? `<strong>${escapeHtml(fact.value || '')}</strong>`
                          : escapeHtml(fact.value || '')
                      }
                    </div>
                  `;
                })
                .join('')
            : '';

          const headerStyle = hasFacts
            ? 'border-bottom:1pt solid #000000; padding-bottom:6pt; margin-bottom:6pt;'
            : '';

          return `${sectionTitleHtml}
            <table cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse; border:1.5pt solid #000000; margin:0 0 12pt 0; mso-table-lspace:0pt; mso-table-rspace:0pt;">
              <tr>
                <td style="border:1.5pt solid #000000; padding:10pt 14pt; background:#ffffff; color:#000000; vertical-align:top;">
                  <div style="${headerStyle}">
                    <div style="font-size:${cfg.headingPt}pt; font-weight:700; color:#000000; line-height:1.25;">
                      ${escapeHtml(block.headingPrimary)}
                    </div>
                    ${secondaryHtml}
                  </div>
                  ${factsHtml}
                </td>
              </tr>
            </table>
          `;
        })
        .join('\n');

      const pageBreak =
        pageIdx < pages.length - 1
          ? '<br clear="all" style="page-break-before:always; mso-break-type:page-break;" />'
          : '';

      return `<div>${headerHtml}${itemsHtml}</div>${pageBreak}`;
    })
    .join('\n');

  const docHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>Comandante — ${escapeHtml(doc.title)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page WordSection1 {
      size: 210mm 297mm;
      margin: 16mm 16mm 16mm 16mm;
    }
    div.WordSection1 { page: WordSection1; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: Arial, Helvetica, sans-serif;
    }
  </style>
</head>
<body>
  <div class="WordSection1">
    ${pagesHtml}
  </div>
</body>
</html>`;

  const blob = new Blob(['\ufeff', docHtml], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = buildCommanderWordFilename(doc.title);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
