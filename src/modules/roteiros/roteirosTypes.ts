import { sanitizeAlteracaoHtml } from '../../shared/htmlSanitizer';

export type CeremonyKind = 'aniversariantes' | 'apresentacao' | 'despedida' | 'promocao';

export type LocalPreset =
  | 'AUDITÓRIO'
  | 'BATALHÃO'
  | 'RANCHO'
  | 'PÁTIO DE FORMATURAS'
  | 'SALÃO DE HONRA'
  | 'CUSTOM';

export interface RoteiroOpeningData {
  localPreset: LocalPreset;
  localCustom: string;
  tratamento: 'O SENHOR' | 'A SENHORA';
  authorityRank: string;
  authorityBranch: string;
  authorityFullName: string;
  authorityShortSpeaker: string;
  authorityRole: string;
  omName: string;
}

export interface AniversarianteEntry {
  id: string;
  rank: string;
  name: string;
}

export type MilitaryGender = 'M' | 'F';

export interface ApresentacaoMilitary {
  id: string;
  gender?: MilitaryGender;
  rank: string;
  branch: string;
  fullName: string;
  warName?: string;
  originOm: string;
  reasonOrRole: string;
  coursesAndInternships?: string;
  formResponseId?: string;
}

export interface DespedidaMilitary {
  id: string;
  gender?: MilitaryGender;
  rank: string;
  branch?: string;
  fullName: string;
  readerGender?: MilitaryGender;
  readerRank?: string;
  readerWarName?: string;
  readerRole?: string;
  giftPresenterOverride?: string;
  destinationOm?: string;
  reason?: string;
}

export interface PromocaoMilitary {
  id: string;
  previousRank: string;
  newRank: string;
  branch: string;
  warName?: string;
  fullName: string;
  criterionOrDate: string;
}

export interface PromocaoBulletinBlock {
  id: string;
  sourceFileName?: string;
  referenceLabel: string;
  transcriptionText: string;
}

export interface CustomRoteiroBox {
  id: string;
  label: string;
  text: string;
}

export interface SavedRoteiroTemplate {
  id: string;
  name: string;
  updatedAt: string;
  ceremonies: CeremonyKind[];
  state: Omit<RoteiroDocumentState, 'savedTemplates'>;
}

export interface RoteiroDocumentState {
  titleOverride: string;
  opening: RoteiroOpeningData;
  enabledCeremonies: CeremonyKind[];
  aniversariantesMonth: string;
  aniversariantesList: AniversarianteEntry[];
  apresentacaoList: ApresentacaoMilitary[];
  apresentacaoSeparateBoxes: boolean;
  despedidaList: DespedidaMilitary[];
  despedidaSeparateBoxes: boolean;
  despedidaIncludeTribute: boolean;
  promocaoHeaderTitle: string;
  promocaoList: PromocaoMilitary[];
  promocaoBulletins: PromocaoBulletinBlock[];
  promocaoSeparateBoxes: boolean;
  promocaoIncludeInsignia: boolean;
  promocaoIncludeReturn: boolean;
  includeSpeech: boolean;
  speechTextOverride: string;
  includeClosing: boolean;
  includeDoorGreetings: boolean;
  closingTextOverride: string;
  customBoxes: CustomRoteiroBox[];
  boxOrder?: string[];
  manualBoxOverrides: Record<string, string>;
  fontFamily: string;
  fontSizePt: string;
  lineHeight: string;
  uppercaseMode: boolean;
  borderWidthPx: number;
  savedTemplates: SavedRoteiroTemplate[];
}

export interface LogicalRoteiroBox {
  id: string;
  label: string;
  kind: 'opening' | 'purpose' | CeremonyKind | 'tribute' | 'insignia' | 'custom' | 'speech' | 'closing';
  autoHtml: string;
  html: string;
  isManualOverride: boolean;
}

export interface PaginatedBoxSlice {
  boxId: string;
  sliceKey: string;
  label: string;
  partIndex: number;
  totalParts: number;
  html: string;
  isManualOverride: boolean;
}

export interface PaginatedRoteiroPage {
  pageIndex: number;
  slices: PaginatedBoxSlice[];
}

export const ROTEIRO_STORAGE_KEY = 'siscom_roteiros_doc_v1';

export const CEREMONY_META: Record<
  CeremonyKind,
  {
    shortLabel: string;
    fullLabel: string;
    description: string;
  }
> = {
  aniversariantes: {
    shortLabel: 'Aniversariantes',
    fullLabel: 'Aniversariantes do mês',
    description: 'Lista nominal dos militares aniversariantes do mês.',
  },
  apresentacao: {
    shortLabel: 'Apresentação',
    fullLabel: 'Apresentação de militares',
    description: 'Militares recém-chegados ou apresentados à OM.',
  },
  despedida: {
    shortLabel: 'Despedida',
    fullLabel: 'Despedida de militares',
    description: 'Militares transferidos ou desligados da OM.',
  },
  promocao: {
    shortLabel: 'Promoção',
    fullLabel: 'Promoção de militares',
    description: 'Militares promovidos e imposição de insígnias.',
  },
};

export const LOCAL_PRESETS: readonly { value: LocalPreset; label: string }[] = [
  { value: 'AUDITÓRIO', label: 'Auditório' },
  { value: 'BATALHÃO', label: 'Batalhão' },
  { value: 'RANCHO', label: 'Rancho' },
  { value: 'PÁTIO DE FORMATURAS', label: 'Pátio' },
  { value: 'SALÃO DE HONRA', label: 'Salão de Honra' },
  { value: 'CUSTOM', label: 'Outro local' },
];

export const MONTHS_PT = [
  'JANEIRO',
  'FEVEREIRO',
  'MARÇO',
  'ABRIL',
  'MAIO',
  'JUNHO',
  'JULHO',
  'AGOSTO',
  'SETEMBRO',
  'OUTUBRO',
  'NOVEMBRO',
  'DEZEMBRO',
] as const;

export const RANK_SUGGESTIONS = [
  'GEN EX',
  'GEN DIV',
  'GEN BDA',
  'CORONEL',
  'TENENTE-CORONEL',
  'TEN CEL',
  'MAJOR',
  'MAJ',
  'CAPITÃO',
  'CAP',
  '1º TENENTE',
  '1º TEN',
  '2º TENENTE',
  '2º TEN',
  'ASPIRANTE A OFICIAL',
  'ASP OF',
  'SUBTENENTE',
  'ST',
  '1º SARGENTO',
  '1º SGT',
  '2º SARGENTO',
  '2º SGT',
  '3º SARGENTO',
  '3º SGT',
  'CABO',
  'CB',
  'SOLDADO',
  'SD',
] as const;

export function createRoteiroId(prefix = 'rot'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCurrentMonthUpper(): string {
  const idx = new Date().getMonth();
  return MONTHS_PT[idx] ?? 'JANEIRO';
}

export function createDefaultRoteiroState(): RoteiroDocumentState {
  return {
    titleOverride: '',
    opening: {
      localPreset: 'AUDITÓRIO',
      localCustom: '',
      tratamento: 'O SENHOR',
      authorityRank: 'TENENTE-CORONEL',
      authorityBranch: 'DE INFANTARIA',
      authorityFullName: 'ALEX FERREIRA GOMES JÚNIOR',
      authorityShortSpeaker: 'O TENENTE-CORONEL FERREIRA GOMES',
      authorityRole: 'COMANDANTE DO 1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA)',
      omName: '1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA) – REGIMENTO SAMPAIO',
    },
    enabledCeremonies: ['aniversariantes'],
    aniversariantesMonth: getCurrentMonthUpper(),
    aniversariantesList: [
      { id: createRoteiroId('aniv'), rank: 'CAP', name: 'SILVA JUNIOR' },
      { id: createRoteiroId('aniv'), rank: '1º SGT', name: 'PEREIRA' },
      { id: createRoteiroId('aniv'), rank: '2º SGT', name: 'COSTA' },
      { id: createRoteiroId('aniv'), rank: 'CB', name: 'ALMEIDA' },
      { id: createRoteiroId('aniv'), rank: 'SD', name: 'OLIVEIRA' },
    ],
    apresentacaoList: [
      {
        id: createRoteiroId('apres'),
        gender: 'M',
        rank: '1º TENENTE',
        branch: 'DE INFANTARIA',
        fullName: 'JOÃO CARLOS MENDES',
        originOm: '2º BATALHÃO DE INFANTARIA MOTORIZADO (ESCOLA)',
        reasonOrRole: '',
        coursesAndInternships: '',
      },
    ],
    apresentacaoSeparateBoxes: false,
    despedidaList: [
      {
        id: createRoteiroId('desp'),
        gender: 'M',
        rank: '3º SARGENTO',
        branch: '',
        fullName: 'PAULO SILVA',
        readerGender: 'M',
        readerRank: 'TENENTE-CORONEL',
        readerWarName: 'FERREIRA GOMES',
        readerRole: 'COMANDANTE DO BATALHÃO',
        giftPresenterOverride: '',
        destinationOm: '',
        reason: '',
      },
    ],
    despedidaSeparateBoxes: true,
    despedidaIncludeTribute: true,
    promocaoHeaderTitle: 'PROMOÇÃO DE MILITAR',
    promocaoList: [
      {
        id: createRoteiroId('prom'),
        previousRank: '2º SGT',
        newRank: '1º SGT',
        branch: '',
        warName: 'LUIS CLAUDIO',
        fullName: 'LUIS CLAUDIO',
        criterionOrDate: 'POR MERECIMENTO, EM 1º DE DEZEMBRO DE 2026',
      },
      {
        id: createRoteiroId('prom'),
        previousRank: '2º SGT',
        newRank: '1º SGT',
        branch: '',
        warName: 'PACIFICO',
        fullName: 'PACIFICO',
        criterionOrDate: 'POR MERECIMENTO, EM 1º DE DEZEMBRO DE 2026',
      },
    ],
    promocaoBulletins: [
      {
        id: createRoteiroId('bol'),
        referenceLabel: 'Modelo de transcrição — Boletim / Portaria',
        transcriptionText:
          'CONFORME PUBLICADO NO BOLETIM DO EXÉRCITO, PORTARIA - DGP/C Ex Nº 164, DE 23 DE NOVEMBRO DE 2026. O CHEFE DO DEPARTAMENTO GERAL DO PESSOAL, NO USO DA COMPETÊNCIA, RESOLVE PROMOVER POR MERECIMENTO, AO POSTO IMEDIATO, EM 1º DE DEZEMBRO DE 2026, O 2º SGT LUIS CLAUDIO E 2º SGT PACIFICO AO POSTO DE PRIMEIRO SARGENTO.',
      },
    ],
    promocaoSeparateBoxes: false,
    promocaoIncludeInsignia: true,
    promocaoIncludeReturn: true,
    includeSpeech: true,
    speechTextOverride: '',
    includeClosing: true,
    includeDoorGreetings: true,
    closingTextOverride: '',
    customBoxes: [],
    boxOrder: [],
    manualBoxOverrides: {},
    fontFamily: 'Arial',
    fontSizePt: '12pt',
    lineHeight: '1.8',
    uppercaseMode: true,
    borderWidthPx: 1,
    savedTemplates: [],
  };
}

export function getResolvedLocal(opening: RoteiroOpeningData): string {
  if (opening.localPreset === 'CUSTOM') {
    return opening.localCustom.trim() || 'AUDITÓRIO';
  }
  return opening.localPreset;
}

function joinPortugueseList(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} E ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} E ${items[items.length - 1]}`;
}

export function buildDefaultRoteiroTitle(state: RoteiroDocumentState): string {
  const list = state.enabledCeremonies;
  if (list.length === 0) return 'ROTEIRO DE SOLENIDADE';
  const labels: Record<CeremonyKind, string> = {
    aniversariantes: 'ANIVERSARIANTES DO MÊS',
    apresentacao: 'APRESENTAÇÃO DE MILITARES',
    despedida: 'DESPEDIDA DE MILITARES',
    promocao: 'PROMOÇÃO DE MILITARES',
  };
  if (list.length === 1) {
    return labels[list[0]];
  }
  return joinPortugueseList(list.map((c) => labels[c]));
}

export function isStandalonePromocaoMode(state: RoteiroDocumentState): boolean {
  return state.enabledCeremonies.length === 1 && state.enabledCeremonies[0] === 'promocao';
}

export function shouldShowExternalPage1Title(state: RoteiroDocumentState): boolean {
  if (state.titleOverride.trim()) return true;
  if (isStandalonePromocaoMode(state)) return false;
  return true;
}

export function getEffectiveRoteiroTitle(state: RoteiroDocumentState): string {
  const trimmed = state.titleOverride.trim();
  return trimmed || buildDefaultRoteiroTitle(state);
}

function linesToBoxHtml(lines: string[]): string {
  return lines
    .map((line) => {
      const cleaned = line.trim();
      if (!cleaned) return '<p><br></p>';
      return `<p>${escapeHtml(cleaned)}</p>`;
    })
    .join('');
}

function getShortRegimentLabel(omName: string): string {
  const clean = omName.trim();
  if (/REGIMENTO\s+SAMPAIO/i.test(clean)) return 'REGIMENTO SAMPAIO';
  return clean || 'REGIMENTO SAMPAIO';
}

function buildOpeningBoxHtml(opening: RoteiroOpeningData, promocaoStyle = false): string {
  const local = getResolvedLocal(opening);
  const authorityParts = [
    opening.tratamento.trim() || 'O SENHOR',
    opening.authorityRank.trim(),
    opening.authorityBranch.trim(),
    opening.authorityFullName.trim(),
  ].filter(Boolean);

  const authorityLine = `${authorityParts.join(' ')},`;
  const roleTrimmed = opening.authorityRole.trim();
  const roleLine = roleTrimmed
    ? roleTrimmed.endsWith('.')
      ? roleTrimmed
      : `${roleTrimmed}.`
    : '';

  if (promocaoStyle) {
    const shortOm = getShortRegimentLabel(opening.omName);
    const locationPhrase =
      opening.localPreset === 'AUDITÓRIO'
        ? `NO AUDITÓRIO DO ${shortOm}`
        : `${getReturnLocationPhrase(opening)} DO ${shortOm}`;
    const presenceSentence = [
      `ENCONTRA-SE PRESENTE, ${locationPhrase},`,
      authorityLine,
      roleLine,
    ]
      .filter(Boolean)
      .join(' ');
    return linesToBoxHtml([`${local}, ATENÇÃO!`, '', presenceSentence]);
  }

  const lines = [
    `${local}, ATENÇÃO!`,
    'ENCONTRA-SE PRESENTE, NO RECINTO',
    authorityLine,
  ];
  if (roleLine) lines.push(roleLine);
  return linesToBoxHtml(lines);
}

function getGenderArticles(gender?: MilitaryGender): {
  art: 'O' | 'A';
  prepDo: 'DO' | 'DA';
  prepAo: 'AO' | 'À';
} {
  if (gender === 'F') {
    return { art: 'A', prepDo: 'DA', prepAo: 'À' };
  }
  return { art: 'O', prepDo: 'DO', prepAo: 'AO' };
}

function formatShortMilitaryCall(rank: string, name: string): string {
  return [rank.trim(), name.trim()].filter(Boolean).join(' ');
}

function getReturnLocationPhrase(opening: RoteiroOpeningData): string {
  switch (opening.localPreset) {
    case 'AUDITÓRIO':
      return 'NO AUDITÓRIO';
    case 'RANCHO':
      return 'NO RANCHO';
    case 'PÁTIO DE FORMATURAS':
      return 'NO PÁTIO DE FORMATURAS';
    case 'SALÃO DE HONRA':
      return 'NO SALÃO DE HONRA';
    case 'BATALHÃO':
      return 'NO RECINTO';
    case 'CUSTOM': {
      const custom = opening.localCustom.trim();
      if (!custom) return 'NO AUDITÓRIO';
      if (/^(NO|NA|NOS|NAS|EM)\s+/i.test(custom)) return custom;
      if (/^(QUADRA|SALA|PRAÇA|ESPLANADA|GARAGEM|COMPANHIA|CIA|SEÇÃO|SECAO)\b/i.test(custom)) {
        return `NA ${custom}`;
      }
      return `NO ${custom}`;
    }
    default:
      return 'NO AUDITÓRIO';
  }
}

function buildPurposeBoxHtml(state: RoteiroDocumentState): string {
  const month = state.aniversariantesMonth.trim() || getCurrentMonthUpper();
  const ceremonies = state.enabledCeremonies;
  const omShort = state.opening.omName.trim() || '1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA)';

  if (ceremonies.length === 0) {
    return linesToBoxHtml([
      `ESTA CERIMÔNIA DESTINA-SE A REALIZAR SOLENIDADE MILITAR NO ${omShort}.`,
    ]);
  }

  if (ceremonies.length === 1 && ceremonies[0] === 'aniversariantes') {
    return linesToBoxHtml([
      `ESTA CERIMÔNIA DESTINA-SE A REALIZAR COMEMORAÇÃO DOS ANIVERSARIANTES MILITARES REFERENTE AO MÊS DE ${month}.`,
    ]);
  }

  if (ceremonies.length === 1 && ceremonies[0] === 'promocao') {
    const shortOm = getShortRegimentLabel(state.opening.omName);
    return linesToBoxHtml([
      `ESTA CERIMÔNIA DESTINA-SE A REALIZAR A PROMOÇÃO DE MILITARES DO ${shortOm}.`,
    ]);
  }

  const validApresentacao = state.apresentacaoList.filter(
    (m) => m.rank.trim() || m.fullName.trim()
  );
  const apresentacaoPhrase =
    validApresentacao.length >= 1 && validApresentacao.length <= 3
      ? `A APRESENTAÇÃO ${joinPortugueseList(
          validApresentacao.map(
            (m) => `${getGenderArticles(m.gender).prepDo} ${formatShortMilitaryCall(m.rank, m.fullName)}`
          )
        )}`
      : 'A APRESENTAÇÃO DE MILITARES RECÉM-CHEGADOS À ORGANIZAÇÃO MILITAR';

  const validDespedida = state.despedidaList.filter(
    (m) => m.rank.trim() || m.fullName.trim()
  );
  const despedidaPhrase =
    validDespedida.length >= 1 && validDespedida.length <= 3
      ? `A DESPEDIDA ${joinPortugueseList(
          validDespedida.map(
            (m) => `${getGenderArticles(m.gender).prepDo} ${formatShortMilitaryCall(m.rank, m.fullName)}`
          )
        )}`
      : 'A DESPEDIDA DE MILITARES QUE SE DESLIGAM DESTA ORGANIZAÇÃO MILITAR';

  const shortOm = getShortRegimentLabel(state.opening.omName);
  const phrases: Record<CeremonyKind, string> = {
    aniversariantes: `A COMEMORAÇÃO DOS ANIVERSARIANTES MILITARES REFERENTE AO MÊS DE ${month}`,
    apresentacao: apresentacaoPhrase,
    despedida: despedidaPhrase,
    promocao: `A PROMOÇÃO DE MILITARES DO ${shortOm}`,
  };

  return linesToBoxHtml([
    `ESTA CERIMÔNIA DESTINA-SE A REALIZAR ${joinPortugueseList(ceremonies.map((c) => phrases[c]))}.`,
  ]);
}

function formatMilitaryIdentity(rank: string, branch: string, fullName: string): string {
  return [rank.trim(), branch.trim(), fullName.trim()].filter(Boolean).join(' ');
}

function buildAniversariantesBoxHtml(state: RoteiroDocumentState): string {
  const validRows = state.aniversariantesList.filter(
    (item) => item.rank.trim() || item.name.trim()
  );
  const heading =
    state.enabledCeremonies.length > 1
      ? `SENDO OS ANIVERSARIANTES DO MÊS DE ${state.aniversariantesMonth.trim() || getCurrentMonthUpper()}:`
      : 'SENDO OS ANIVERSARIANTES';

  if (validRows.length === 0) {
    return linesToBoxHtml([heading, '(ADICIONE OS ANIVERSARIANTES NO PAINEL LATERAL)']);
  }

  const lines = [
    heading,
    ...validRows.map((row) => [row.rank.trim(), row.name.trim()].filter(Boolean).join(' ')),
  ];
  return linesToBoxHtml(lines);
}

function formatApresentacaoSentence(m: ApresentacaoMilitary): string {
  const identity = formatMilitaryIdentity(m.rank, m.branch, m.fullName);
  const parts: string[] = [];
  if (identity) parts.push(identity);
  if (m.originOm.trim()) parts.push(`ORIUNDO DO(A) ${m.originOm.trim()}`);
  if (m.reasonOrRole.trim()) parts.push(m.reasonOrRole.trim());
  const text = parts.join(', ');
  if (!text) return '';
  return text.endsWith('.') ? text : `${text}.`;
}

function buildApresentacaoMilitaryLines(m: ApresentacaoMilitary): string[] {
  const lines: string[] = [];
  const sentence = formatApresentacaoSentence(m);
  if (sentence) lines.push(sentence);

  const coursesRaw = (m.coursesAndInternships || '').trim();
  if (coursesRaw) {
    const courseLines = coursesRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l, idx, arr) => l.length > 0 || (idx > 0 && arr[idx - 1].trim().length > 0));
    const startsWithHeading =
      courseLines.length > 0 && /^CURSOS\s+E\s+EST[ÁA]GIOS\b/i.test(courseLines[0]);
    if (!startsWithHeading) {
      lines.push('CURSOS E ESTÁGIOS:');
    }
    lines.push(...courseLines);
  }
  return lines;
}

function buildApresentacaoBoxes(state: RoteiroDocumentState): LogicalRoteiroBox[] {
  const valid = state.apresentacaoList.filter(
    (m) => m.fullName.trim() || m.rank.trim() || m.originOm.trim()
  );

  if (state.apresentacaoSeparateBoxes && valid.length > 0) {
    return valid.map((m, idx) => {
      const id = `ceremony_apresentacao_${m.id}`;
      const prefix =
        idx === 0
          ? valid.length === 1
            ? 'APRESENTA-SE A ESTA ORGANIZAÇÃO MILITAR O SEGUINTE MILITAR:'
            : 'APRESENTAM-SE A ESTA ORGANIZAÇÃO MILITAR OS SEGUINTES MILITARES:'
          : '';
      const milLines = buildApresentacaoMilitaryLines(m);
      const lines = prefix ? [prefix, ...milLines] : milLines;
      const autoHtml = linesToBoxHtml(lines);
      const override = state.manualBoxOverrides[id];
      return {
        id,
        label: `Apresentação (${idx + 1}/${valid.length})`,
        kind: 'apresentacao',
        autoHtml,
        html: override !== undefined ? sanitizeAlteracaoHtml(override) : autoHtml,
        isManualOverride: override !== undefined,
      };
    });
  }

  const id = 'ceremony_apresentacao';
  const heading =
    valid.length === 1
      ? 'APRESENTA-SE A ESTA ORGANIZAÇÃO MILITAR O SEGUINTE MILITAR:'
      : 'APRESENTAM-SE A ESTA ORGANIZAÇÃO MILITAR OS SEGUINTES MILITARES:';
  const lines: string[] = [heading];
  if (valid.length === 0) {
    lines.push('(ADICIONE OS MILITARES QUE SE APRESENTAM NO PAINEL LATERAL)');
  } else {
    valid.forEach((m, idx) => {
      const milLines = buildApresentacaoMilitaryLines(m);
      if (milLines.length === 0) return;
      if (idx > 0 && valid.some((item) => (item.coursesAndInternships || '').trim().length > 0)) {
        lines.push('');
      }
      lines.push(...milLines);
    });
  }
  const autoHtml = linesToBoxHtml(lines);
  const override = state.manualBoxOverrides[id];

  return [
    {
      id,
      label: 'Apresentação de militares',
      kind: 'apresentacao',
      autoHtml,
      html: override !== undefined ? sanitizeAlteracaoHtml(override) : autoHtml,
      isManualOverride: override !== undefined,
    },
  ];
}

function getDefaultAuthoritySpeaker(opening: RoteiroOpeningData): string {
  const shortSpeaker = opening.authorityShortSpeaker.trim();
  if (shortSpeaker) return shortSpeaker;
  const art = opening.tratamento === 'A SENHORA' ? 'A' : 'O';
  const identity = [opening.authorityRank.trim(), opening.authorityFullName.trim()]
    .filter(Boolean)
    .join(' ');
  return identity ? `${art} ${identity}` : 'O COMANDANTE DO BATALHÃO';
}

function buildDespedidaBoxes(state: RoteiroDocumentState): LogicalRoteiroBox[] {
  const valid = state.despedidaList.filter(
    (m) => m.fullName.trim() || m.rank.trim()
  );
  const boxes: LogicalRoteiroBox[] = [];

  if (valid.length === 0) {
    const id = 'ceremony_despedida_empty';
    const autoHtml = linesToBoxHtml([
      'DESPEDIDA DE MILITARES',
      '(ADICIONE OS MILITARES QUE SE DESPEDEM NO PAINEL LATERAL)',
    ]);
    const override = state.manualBoxOverrides[id];
    boxes.push({
      id,
      label: 'Despedida de militares',
      kind: 'despedida',
      autoHtml,
      html: override !== undefined ? sanitizeAlteracaoHtml(override) : autoHtml,
      isManualOverride: override !== undefined,
    });
    return boxes;
  }

  const returnLocation = getReturnLocationPhrase(state.opening);
  const defaultPresenter = getDefaultAuthoritySpeaker(state.opening);

  valid.forEach((m, idx) => {
    const milLabel = formatShortMilitaryCall(m.rank, m.fullName);
    const milArt = getGenderArticles(m.gender);
    const prefixLabel = valid.length > 1 ? `Despedida ${idx + 1}/${valid.length}` : 'Despedida';

    // 1. Posição de destaque
    const destaqueId = `despedida_${m.id}_destaque`;
    const destaqueAuto = linesToBoxHtml([
      `CONVIDAMOS ${milArt.art} ${milLabel} A OCUPAR POSIÇÃO DE DESTAQUE.`,
    ]);
    const destaqueOverride = state.manualBoxOverrides[destaqueId];
    boxes.push({
      id: destaqueId,
      label: `${prefixLabel} — Posição de destaque`,
      kind: 'despedida',
      autoHtml: destaqueAuto,
      html:
        destaqueOverride !== undefined ? sanitizeAlteracaoHtml(destaqueOverride) : destaqueAuto,
      isManualOverride: destaqueOverride !== undefined,
    });

    // 2. Leitura da Referência Elogiosa (posto/graduação, nome de guerra e função em aberto)
    const readerArt = getGenderArticles(m.readerGender);
    const readerIdentity = [m.readerRank?.trim() || '', m.readerWarName?.trim() || '']
      .filter(Boolean)
      .join(' ');
    const readerRole = (m.readerRole || '').trim();
    const readerSubject = readerIdentity
      ? `${readerArt.art} ${readerIdentity}`
      : defaultPresenter;
    const leituraSentence = readerRole
      ? `${readerSubject}, ${readerRole}, FARÁ A LEITURA DA REFERÊNCIA ELOGIOSA.`
      : `${readerSubject} FARÁ A LEITURA DA REFERÊNCIA ELOGIOSA.`;

    const leituraId = `despedida_${m.id}_leitura`;
    const leituraAuto = linesToBoxHtml([leituraSentence]);
    const leituraOverride = state.manualBoxOverrides[leituraId];
    boxes.push({
      id: leituraId,
      label: `${prefixLabel} — Leitura da Ref. Elogiosa`,
      kind: 'tribute',
      autoHtml: leituraAuto,
      html: leituraOverride !== undefined ? sanitizeAlteracaoHtml(leituraOverride) : leituraAuto,
      isManualOverride: leituraOverride !== undefined,
    });

    // 3. Uso da palavra pelo militar que se despede
    const palavraId = `despedida_${m.id}_palavra`;
    const palavraAuto = linesToBoxHtml([`${milArt.art} ${milLabel} FARÁ USO DA PALAVRA.`]);
    const palavraOverride = state.manualBoxOverrides[palavraId];
    boxes.push({
      id: palavraId,
      label: `${prefixLabel} — Uso da palavra`,
      kind: 'despedida',
      autoHtml: palavraAuto,
      html: palavraOverride !== undefined ? sanitizeAlteracaoHtml(palavraOverride) : palavraAuto,
      isManualOverride: palavraOverride !== undefined,
    });

    // 4. Entrega da Referência Elogiosa juntamente com uma lembrança
    const presenter = (m.giftPresenterOverride || '').trim() || defaultPresenter;
    const entregaId = `despedida_${m.id}_entrega`;
    const entregaAuto = linesToBoxHtml([
      `${presenter} FARÁ A ENTREGA DA REFERÊNCIA ELOGIOSA JUNTAMENTE COM UMA LEMBRANÇA ${milArt.prepAo} ${milLabel}.`,
    ]);
    const entregaOverride = state.manualBoxOverrides[entregaId];
    boxes.push({
      id: entregaId,
      label: `${prefixLabel} — Entrega da Ref. e Lembrança`,
      kind: 'tribute',
      autoHtml: entregaAuto,
      html: entregaOverride !== undefined ? sanitizeAlteracaoHtml(entregaOverride) : entregaAuto,
      isManualOverride: entregaOverride !== undefined,
    });

    // 5. Retorno ao lugar no recinto/auditório
    const retornoId = `despedida_${m.id}_retorno`;
    const retornoAuto = linesToBoxHtml([
      `CONVIDAMOS ${milArt.art} ${milLabel} A RETORNAR AO SEU LUGAR ${returnLocation}.`,
    ]);
    const retornoOverride = state.manualBoxOverrides[retornoId];
    boxes.push({
      id: retornoId,
      label: `${prefixLabel} — Retorno ao lugar`,
      kind: 'despedida',
      autoHtml: retornoAuto,
      html: retornoOverride !== undefined ? sanitizeAlteracaoHtml(retornoOverride) : retornoAuto,
      isManualOverride: retornoOverride !== undefined,
    });
  });

  return boxes;
}

function getPromocaoDisplayName(m: PromocaoMilitary): string {
  return (m.warName?.trim() || m.fullName.trim()).trim();
}

function formatPromocaoDestaqueLine(m: PromocaoMilitary): string {
  const rank = m.newRank.trim() || m.previousRank.trim();
  const name = getPromocaoDisplayName(m);
  return [rank, name].filter(Boolean).join(' ');
}

function expandRankToFullPortuguese(rank: string): string {
  const clean = rank.trim().toUpperCase().replace(/\s+/g, ' ');
  const map: Record<string, string> = {
    '1º SGT': 'PRIMEIRO SARGENTO',
    '1° SGT': 'PRIMEIRO SARGENTO',
    '1º SARGENTO': 'PRIMEIRO SARGENTO',
    '2º SGT': 'SEGUNDO SARGENTO',
    '2° SGT': 'SEGUNDO SARGENTO',
    '2º SARGENTO': 'SEGUNDO SARGENTO',
    '3º SGT': 'TERCEIRO SARGENTO',
    '3° SGT': 'TERCEIRO SARGENTO',
    '3º SARGENTO': 'TERCEIRO SARGENTO',
    ST: 'SUBTENENTE',
    'SUB TEN': 'SUBTENENTE',
    CB: 'CABO',
    '2º TEN': 'SEGUNDO TENENTE',
    '2° TEN': 'SEGUNDO TENENTE',
    '1º TEN': 'PRIMEIRO TENENTE',
    '1° TEN': 'PRIMEIRO TENENTE',
    CAP: 'CAPITÃO',
    MAJ: 'MAJOR',
    'TEN CEL': 'TENENTE-CORONEL',
    TC: 'TENENTE-CORONEL',
    CEL: 'CORONEL',
  };
  return map[clean] || clean;
}

export function buildAutoPromocaoBulletinText(list: PromocaoMilitary[]): string {
  const valid = list.filter(
    (m) => (m.warName || '').trim() || m.fullName.trim() || m.newRank.trim() || m.previousRank.trim()
  );
  if (valid.length === 0) return '';

  // Group soldiers by their destination rank so each group gets a clean sentence
  const groups = new Map<string, PromocaoMilitary[]>();
  for (const m of valid) {
    const key = (m.newRank.trim() || 'POSTO/GRADUAÇÃO IMEDIATO').toUpperCase();
    const arr = groups.get(key) || [];
    arr.push(m);
    groups.set(key, arr);
  }

  const paragraphs: string[] = [];
  for (const [targetRankKey, members] of groups.entries()) {
    const namesFormatted = members.map((m) =>
      [m.previousRank.trim() || m.newRank.trim(), getPromocaoDisplayName(m)]
        .filter(Boolean)
        .join(' ')
    );
    const article = members.length === 1 ? 'O' : 'OS';
    const targetFull = expandRankToFullPortuguese(targetRankKey);
    const criterion = members.find((m) => m.criterionOrDate.trim())?.criterionOrDate.trim() || '';
    const criterionPart = criterion ? ` ${criterion},` : '';

    paragraphs.push(
      `CONFORME PUBLICADO EM BOLETIM, RESOLVE PROMOVER,${criterionPart} AO POSTO/GRADUAÇÃO IMEDIATO, ${article} ${joinPortugueseList(
        namesFormatted
      )} AO POSTO/GRADUAÇÃO DE ${targetFull}.`
    );
  }

  return paragraphs.join('\n');
}

function buildPromocaoBoxes(
  state: RoteiroDocumentState,
  foldSpeechAndClosing: boolean
): LogicalRoteiroBox[] {
  const valid = state.promocaoList.filter(
    (m) => (m.warName || '').trim() || m.fullName.trim() || m.newRank.trim() || m.previousRank.trim()
  );
  const singular = valid.length === 1;
  const speaker = getDefaultAuthoritySpeaker(state.opening);
  const omName =
    state.opening.omName.trim() ||
    '1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA) - REGIMENTO SAMPAIO';

  const htmlBlocks: string[] = [];

  // 1. Centered bold title inside the Promoção box (matching official Regimento Sampaio script)
  const headerTitle = (state.promocaoHeaderTitle ?? 'PROMOÇÃO DE MILITAR').trim();
  if (headerTitle) {
    htmlBlocks.push(`<p style="text-align:center;"><strong>${escapeHtml(headerTitle)}</strong></p>`);
  }

  // 2. Call to place of honor + nominal list
  htmlBlocks.push(
    `<p>${escapeHtml(
      singular
        ? 'CONVIDAMOS O SEGUINTE MILITAR A OCUPAR LOCAL DE DESTAQUE'
        : 'CONVIDAMOS OS SEGUINTES MILITARES A OCUPAREM LOCAL DE DESTAQUE'
    )}</p>`
  );

  if (valid.length === 0) {
    htmlBlocks.push(
      '<p>(IMPORTE UM BOLETIM OU ADICIONE OS MILITARES PROMOVIDOS NO PAINEL LATERAL)</p>'
    );
  } else {
    valid.forEach((m) => {
      const line = formatPromocaoDestaqueLine(m);
      if (line) htmlBlocks.push(`<p>${escapeHtml(line)}</p>`);
    });
  }

  // 3. Bulletin / Portaria transcriptions (supports multiple portarias)
  const activeBulletins = (state.promocaoBulletins || [])
    .map((b) => b.transcriptionText.trim())
    .filter(Boolean);

  if (activeBulletins.length > 0) {
    activeBulletins.forEach((text) => {
      text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .forEach((line) => {
          htmlBlocks.push(`<p>${escapeHtml(line)}</p>`);
        });
    });
  } else if (valid.length > 0) {
    const autoBulletin = buildAutoPromocaoBulletinText(valid);
    autoBulletin
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line) => {
        htmlBlocks.push(`<p>${escapeHtml(line)}</p>`);
      });
  }

  // 4. Delivery of divisas + Commander's speech
  const hasDelivery = state.promocaoIncludeInsignia;
  const hasFoldedSpeech = foldSpeechAndClosing && state.includeSpeech;
  const customSpeech = state.speechTextOverride.trim();

  if (hasDelivery || hasFoldedSpeech) {
    htmlBlocks.push('<p><br></p>');
    if (hasDelivery && hasFoldedSpeech && !customSpeech) {
      htmlBlocks.push(
        `<p>${escapeHtml(
          singular
            ? `${speaker} REALIZARÁ A ENTREGA DAS DIVISAS AO RECÉM-PROMOVIDO E FARÁ O USO DA PALAVRA.`
            : `${speaker} REALIZARÁ A ENTREGA DAS DIVISAS AOS RECÉM-PROMOVIDOS E FARÁ O USO DA PALAVRA.`
        )}</p>`
      );
    } else {
      if (hasDelivery) {
        htmlBlocks.push(
          `<p>${escapeHtml(
            singular
              ? `${speaker} REALIZARÁ A ENTREGA DAS DIVISAS AO RECÉM-PROMOVIDO.`
              : `${speaker} REALIZARÁ A ENTREGA DAS DIVISAS AOS RECÉM-PROMOVIDOS.`
          )}</p>`
        );
      }
      if (hasFoldedSpeech) {
        if (customSpeech) {
          customSpeech
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .forEach((line) => htmlBlocks.push(`<p>${escapeHtml(line)}</p>`));
        } else {
          htmlBlocks.push(`<p>${escapeHtml(`${speaker} FARÁ O USO DA PALAVRA.`)}</p>`);
        }
      }
    }
  }

  // 5. Return to seats
  if (state.promocaoIncludeReturn !== false) {
    htmlBlocks.push(
      `<p>${escapeHtml(
        singular
          ? 'CONVIDAMOS O MILITAR PROMOVIDO A RETORNAR AO SEU LUGAR.'
          : 'CONVIDAMOS OS MILITARES PROMOVIDOS A RETORNAREM AOS SEUS LUGARES.'
      )}</p>`
    );
  }

  // 6. Folded closing & door greetings when standalone Promoção without extra custom boxes
  if (foldSpeechAndClosing && state.includeClosing && state.customBoxes.length === 0) {
    if (state.closingTextOverride.trim()) {
      state.closingTextOverride
        .split(/\r?\n/)
        .forEach((line) => {
          const cleaned = line.trim();
          htmlBlocks.push(cleaned ? `<p>${escapeHtml(cleaned)}</p>` : '<p><br></p>');
        });
    } else {
      htmlBlocks.push('<p>ESTÁ ENCERRADA A PRESENTE SOLENIDADE.</p>');
      if (state.includeDoorGreetings) {
        htmlBlocks.push('<p><br></p>');
        htmlBlocks.push(
          `<p>${escapeHtml(
            singular
              ? `O MILITAR PROMOVIDO ESTARÁ À PORTA DO RECINTO PARA RECEBER OS CUMPRIMENTOS DOS INTEGRANTES DO ${omName}.`
              : `OS MILITARES PROMOVIDOS ESTARÃO À PORTA DO RECINTO PARA RECEBER OS CUMPRIMENTOS DOS INTEGRANTES DO ${omName}.`
          )}</p>`
        );
      }
    }
  }

  const id = 'ceremony_promocao';
  const autoHtml = htmlBlocks.join('');
  const override = state.manualBoxOverrides[id];

  return [
    {
      id,
      label: 'Promoção de militar',
      kind: 'promocao',
      autoHtml,
      html: override !== undefined ? sanitizeAlteracaoHtml(override) : autoHtml,
      isManualOverride: override !== undefined,
    },
  ];
}

function buildSpeechBoxHtml(state: RoteiroDocumentState): string {
  if (state.speechTextOverride.trim()) {
    return linesToBoxHtml(state.speechTextOverride.split(/\r?\n/));
  }
  const speaker =
    state.opening.authorityShortSpeaker.trim() ||
    [
      state.opening.tratamento.trim() || 'O SENHOR',
      state.opening.authorityRank.trim(),
      state.opening.authorityFullName.trim(),
    ]
      .filter(Boolean)
      .join(' ');
  return linesToBoxHtml([`${speaker} FARÁ USO DA PALAVRA.`]);
}

function buildClosingBoxHtml(state: RoteiroDocumentState): string {
  if (state.closingTextOverride.trim()) {
    return linesToBoxHtml(state.closingTextOverride.split(/\r?\n/));
  }

  const lines = ['ESTÁ ENCERRADA A PRESENTE SOLENIDADE.'];
  if (state.includeDoorGreetings) {
    const omName =
      state.opening.omName.trim() ||
      '1º BATALHÃO DE INFANTARIA MECANIZADO (ESCOLA) – REGIMENTO SAMPAIO';
    const ceremonies = state.enabledCeremonies;
    let subject = 'OS MILITARES HOMENAGEADOS';
    let verb = 'ESTARÃO';
    if (ceremonies.length === 1) {
      if (ceremonies[0] === 'apresentacao') {
        const validA = state.apresentacaoList.filter((m) => m.rank.trim() || m.fullName.trim());
        if (validA.length === 1) {
          subject = `${getGenderArticles(validA[0].gender).art} MILITAR QUE SE APRESENTA`;
          verb = 'ESTARÁ';
        } else {
          subject = 'OS MILITARES QUE SE APRESENTAM';
        }
      } else if (ceremonies[0] === 'despedida') {
        const validD = state.despedidaList.filter((m) => m.rank.trim() || m.fullName.trim());
        if (validD.length === 1) {
          subject = `${getGenderArticles(validD[0].gender).art} MILITAR QUE SE DESPEDE`;
          verb = 'ESTARÁ';
        } else {
          subject = 'OS MILITARES QUE SE DESPEDEM';
        }
      } else if (ceremonies[0] === 'promocao') {
        subject = 'OS MILITARES RECÉM-PROMOVIDOS';
      } else if (ceremonies[0] === 'aniversariantes') {
        subject = 'OS ANIVERSARIANTES DO MÊS';
      }
    }
    lines.push(
      `${subject}, ${verb} À PORTA DO RECINTO PARA RECEBER OS CUMPRIMENTOS DOS INTEGRANTES DO ${omName}.`
    );
  }
  return linesToBoxHtml(lines);
}

export function buildLogicalRoteiroBoxes(state: RoteiroDocumentState): LogicalRoteiroBox[] {
  const boxes: LogicalRoteiroBox[] = [];
  const standalonePromocao = isStandalonePromocaoMode(state);

  // 1. Opening box (always first)
  const openingAuto = buildOpeningBoxHtml(state.opening, standalonePromocao);
  const openingOverride = state.manualBoxOverrides.opening;
  boxes.push({
    id: 'opening',
    label: 'Abertura / Autoridade',
    kind: 'opening',
    autoHtml: openingAuto,
    html: openingOverride !== undefined ? sanitizeAlteracaoHtml(openingOverride) : openingAuto,
    isManualOverride: openingOverride !== undefined,
  });

  // 2. Purpose box
  const purposeAuto = buildPurposeBoxHtml(state);
  const purposeOverride = state.manualBoxOverrides.purpose;
  boxes.push({
    id: 'purpose',
    label: 'Finalidade da cerimônia',
    kind: 'purpose',
    autoHtml: purposeAuto,
    html: purposeOverride !== undefined ? sanitizeAlteracaoHtml(purposeOverride) : purposeAuto,
    isManualOverride: purposeOverride !== undefined,
  });

  // 3. Enabled ceremonies in selected order
  for (const kind of state.enabledCeremonies) {
    if (kind === 'aniversariantes') {
      const id = 'ceremony_aniversariantes';
      const autoHtml = buildAniversariantesBoxHtml(state);
      const override = state.manualBoxOverrides[id];
      boxes.push({
        id,
        label: 'Aniversariantes do mês',
        kind: 'aniversariantes',
        autoHtml,
        html: override !== undefined ? sanitizeAlteracaoHtml(override) : autoHtml,
        isManualOverride: override !== undefined,
      });
    } else if (kind === 'apresentacao') {
      boxes.push(...buildApresentacaoBoxes(state));
    } else if (kind === 'despedida') {
      boxes.push(...buildDespedidaBoxes(state));
    } else if (kind === 'promocao') {
      boxes.push(...buildPromocaoBoxes(state, standalonePromocao));
    }
  }

  // 4. Custom extra boxes
  state.customBoxes.forEach((custom, idx) => {
    const id = `custom_${custom.id}`;
    const autoHtml = linesToBoxHtml((custom.text || '').split(/\r?\n/));
    const override = state.manualBoxOverrides[id];
    boxes.push({
      id,
      label: custom.label.trim() || `Quadrado extra ${idx + 1}`,
      kind: 'custom',
      autoHtml,
      html: override !== undefined ? sanitizeAlteracaoHtml(override) : autoHtml,
      isManualOverride: override !== undefined,
    });
  });

  // 5. Speech box (already folded into the unified Promoção box when standalone Promoção)
  if (state.includeSpeech && !standalonePromocao) {
    const speechAuto = buildSpeechBoxHtml(state);
    const speechOverride = state.manualBoxOverrides.speech;
    boxes.push({
      id: 'speech',
      label: 'Uso da palavra',
      kind: 'speech',
      autoHtml: speechAuto,
      html: speechOverride !== undefined ? sanitizeAlteracaoHtml(speechOverride) : speechAuto,
      isManualOverride: speechOverride !== undefined,
    });
  }

  // 6. Closing box (already folded into the unified Promoção box when standalone Promoção without custom boxes)
  const closingAlreadyFolded = standalonePromocao && state.customBoxes.length === 0;
  if (state.includeClosing && !closingAlreadyFolded) {
    const closingAuto = buildClosingBoxHtml(state);
    const closingOverride = state.manualBoxOverrides.closing;
    boxes.push({
      id: 'closing',
      label: 'Encerramento',
      kind: 'closing',
      autoHtml: closingAuto,
      html: closingOverride !== undefined ? sanitizeAlteracaoHtml(closingOverride) : closingAuto,
      isManualOverride: closingOverride !== undefined,
    });
  }

  if (!Array.isArray(state.boxOrder) || state.boxOrder.length === 0) {
    return boxes;
  }

  const byId = new Map(boxes.map((b) => [b.id, b]));
  const ordered: LogicalRoteiroBox[] = [];
  const placed = new Set<string>();

  for (const id of state.boxOrder) {
    const found = byId.get(id);
    if (found && !placed.has(id)) {
      ordered.push(found);
      placed.add(id);
    }
  }

  // Insert any newly created boxes near their natural neighbor (or right before closing)
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i];
    if (placed.has(box.id)) continue;

    let inserted = false;
    for (let prevIdx = i - 1; prevIdx >= 0; prevIdx -= 1) {
      const prevPlacedIdx = ordered.findIndex((b) => b.id === boxes[prevIdx].id);
      if (prevPlacedIdx !== -1) {
        ordered.splice(prevPlacedIdx + 1, 0, box);
        inserted = true;
        break;
      }
    }
    if (!inserted) {
      const closingIdx = ordered.findIndex((b) => b.id === 'closing');
      if (closingIdx !== -1 && box.id !== 'closing') {
        ordered.splice(closingIdx, 0, box);
      } else {
        ordered.push(box);
      }
    }
    placed.add(box.id);
  }

  return ordered;
}

/**
 * Splits a box's HTML into discrete paragraph/line HTML blocks so long lists
 * (such as 50+ celebrants) paginate cleanly across A4 sheets with each sheet
 * enclosed in its own solid black rectangular box.
 */
function splitHtmlIntoBlocks(html: string): string[] {
  const clean = sanitizeAlteracaoHtml(html).trim();
  if (!clean) return ['<p><br></p>'];

  if (typeof document !== 'undefined') {
    const container = document.createElement('div');
    container.innerHTML = clean;
    const blocks: string[] = [];
    Array.from(container.childNodes).forEach((node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node.textContent || '').trim();
        if (text) blocks.push(`<p>${escapeHtml(text)}</p>`);
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();
        if (tag === 'p' || tag === 'div' || tag === 'li') {
          blocks.push(el.outerHTML);
        } else if (tag === 'ul' || tag === 'ol') {
          blocks.push(el.outerHTML);
        } else if (tag === 'br') {
          blocks.push('<p><br></p>');
        } else {
          blocks.push(`<p>${el.outerHTML}</p>`);
        }
      }
    });
    if (blocks.length > 0) return blocks;
  }

  const regexBlocks = clean.match(/<(p|div|ul|ol)[^>]*>[\s\S]*?<\/\1>/gi);
  if (regexBlocks && regexBlocks.length > 0) return regexBlocks;
  return [`<p>${clean}</p>`];
}

function stripTagsToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function estimateBlockHeightPx(blockHtml: string, fontSizePtNum: number, lineHeightNum: number): number {
  const fontSizePx = fontSizePtNum * 1.333;
  const linePx = fontSizePx * lineHeightNum;
  // Usable box inner width inside A4 (794px - 2*80px margin - 2*16px padding = ~602px)
  const avgCharPx = fontSizePx * 0.62;
  const charsPerLine = Math.max(24, Math.floor(595 / avgCharPx));

  const plain = stripTagsToText(blockHtml).trim();
  if (!plain) return linePx;

  const explicitLines = plain.split(/\r?\n/);
  let totalVisualLines = 0;
  for (const line of explicitLines) {
    totalVisualLines += Math.max(1, Math.ceil(line.length / charsPerLine));
  }
  return totalVisualLines * linePx;
}

export function paginateRoteiroBoxesToA4Pages(
  boxes: LogicalRoteiroBox[],
  fontSizePt: string,
  lineHeight: string,
  hasPage1Title = true
): PaginatedRoteiroPage[] {
  const fontSizePtNum = Number.parseFloat(fontSizePt) || 12;
  const lineHeightNum = Number.parseFloat(lineHeight) || 1.8;

  // A4 is 1123px tall; top/bottom margin = 84px each => ~955px content height.
  // Page 1 reserves ~68px only when the external centered title is shown above Box 1.
  const PAGE_USABLE_HEIGHT = 935;
  const PAGE_1_TITLE_RESERVE = hasPage1Title ? 68 : 0;
  const BOX_CHROME_HEIGHT = 28; // top+bottom padding + border
  const BOX_GAP_HEIGHT = 22;

  const pages: PaginatedRoteiroPage[] = [{ pageIndex: 0, slices: [] }];
  let currentY = PAGE_1_TITLE_RESERVE;

  const startNewPage = () => {
    pages.push({ pageIndex: pages.length, slices: [] });
    currentY = 0;
  };

  for (const box of boxes) {
    const blocks = splitHtmlIntoBlocks(box.html);
    const blockHeights = blocks.map((b) => estimateBlockHeightPx(b, fontSizePtNum, lineHeightNum));
    const totalBoxHeight = BOX_CHROME_HEIGHT + blockHeights.reduce((sum, h) => sum + h, 0);

    const activePage = pages[pages.length - 1];
    const gapBefore = activePage.slices.length > 0 ? BOX_GAP_HEIGHT : 0;

    // Case 1: entire box fits on current page
    if (currentY + gapBefore + totalBoxHeight <= PAGE_USABLE_HEIGHT) {
      activePage.slices.push({
        boxId: box.id,
        sliceKey: `${box.id}__0`,
        label: box.label,
        partIndex: 0,
        totalParts: 1,
        html: blocks.join(''),
        isManualOverride: box.isManualOverride,
      });
      currentY += gapBefore + totalBoxHeight;
      continue;
    }

    // Case 2: short box fits cleanly on a fresh page (never push a long Promoção box off Page 1)
    if (
      box.kind !== 'promocao' &&
      totalBoxHeight <= PAGE_USABLE_HEIGHT &&
      activePage.slices.length > 0 &&
      blocks.length <= 10
    ) {
      startNewPage();
      pages[pages.length - 1].slices.push({
        boxId: box.id,
        sliceKey: `${box.id}__0`,
        label: box.label,
        partIndex: 0,
        totalParts: 1,
        html: blocks.join(''),
        isManualOverride: box.isManualOverride,
      });
      currentY = totalBoxHeight;
      continue;
    }

    // Case 3: long multi-block box (like celebrant list) -> split across pages, each page in its own black box!
    const parts: string[][] = [];
    let currentPart: string[] = [];
    let partContentH = 0;

    const getAvailableOnActivePage = () => {
      const p = pages[pages.length - 1];
      const gap = p.slices.length > 0 ? BOX_GAP_HEIGHT : 0;
      return PAGE_USABLE_HEIGHT - currentY - gap - BOX_CHROME_HEIGHT;
    };

    let availableH = getAvailableOnActivePage();
    // If remaining space on current page can't fit even 2 lines nicely, start fresh page first
    const minFirstChunk = (blockHeights[0] || 28) + (blockHeights[1] || 0);
    if (availableH < minFirstChunk && pages[pages.length - 1].slices.length > 0) {
      startNewPage();
      availableH = PAGE_USABLE_HEIGHT - BOX_CHROME_HEIGHT;
    }

    for (let i = 0; i < blocks.length; i++) {
      const h = blockHeights[i];
      if (currentPart.length > 0 && partContentH + h > availableH) {
        parts.push(currentPart);
        currentPart = [blocks[i]];
        partContentH = h;
        availableH = PAGE_USABLE_HEIGHT - BOX_CHROME_HEIGHT;
      } else {
        currentPart.push(blocks[i]);
        partContentH += h;
      }
    }
    if (currentPart.length > 0) {
      parts.push(currentPart);
    }

    parts.forEach((partBlocks, partIdx) => {
      if (partIdx > 0) {
        startNewPage();
      }
      const p = pages[pages.length - 1];
      const gap = p.slices.length > 0 ? BOX_GAP_HEIGHT : 0;
      const sliceH =
        BOX_CHROME_HEIGHT +
        partBlocks.reduce(
          (sum, b) => sum + estimateBlockHeightPx(b, fontSizePtNum, lineHeightNum),
          0
        );
      p.slices.push({
        boxId: box.id,
        sliceKey: `${box.id}__${partIdx}`,
        label: parts.length > 1 ? `${box.label} (Parte ${partIdx + 1}/${parts.length})` : box.label,
        partIndex: partIdx,
        totalParts: parts.length,
        html: partBlocks.join(''),
        isManualOverride: box.isManualOverride,
      });
      currentY += gap + sliceH;
    });
  }

  return pages;
}

/**
 * Parses a bulk pasted celebrants list (one per line, e.g. "1º SGT ROBSON SANTOS" or "CB SÉRIO")
 * into structured { rank, name } entries without inventing data.
 */
export function parseBulkAniversariantesText(raw: string): AniversarianteEntry[] {
  const rankPattern =
    /^(GEN\s+EX|GEN\s+DIV|GEN\s+BDA|CORONEL|TENENTE[\s-]CORONEL|TEN\s+CEL|TC|CEL|MAJOR|MAJ|CAPIT[ÃA]O|CAP|1[º°]?\s*TENENTE|2[º°]?\s*TENENTE|1[º°]?\s*TEN|2[º°]?\s*TEN|ASPIRANTE(?:\s+A\s+OFICIAL)?|ASP(?:\s+OF)?|SUBTENENTE|SUB\s+TEN|ST|1[º°]?\s*SARGENTO|2[º°]?\s*SARGENTO|3[º°]?\s*SARGENTO|1[º°]?\s*SGT|2[º°]?\s*SGT|3[º°]?\s*SGT|CABO|CB|SOLDADO|SD\s+EP|SD\s+EV|SD\s+RCR|SD\s+NB|SD)\b[\s\-–:]*(.*)$/i;

  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-*–\d.)]+/, '').trim())
    .filter(Boolean);

  return lines.map((line) => {
    const match = line.match(rankPattern);
    if (match) {
      return {
        id: createRoteiroId('aniv'),
        rank: match[1].trim().toUpperCase(),
        name: (match[2] || '').trim().toUpperCase(),
      };
    }
    return {
      id: createRoteiroId('aniv'),
      rank: '',
      name: line.toUpperCase(),
    };
  });
}
