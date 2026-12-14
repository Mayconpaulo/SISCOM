import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
import { googleWorkspaceApiFetch } from '../agenda/googleCalendarService';
import { organizeCoursesAndInternshipsByYear } from './coursesOrganizer';
import {
  ApresentacaoChild,
  ApresentacaoMilitary,
  MilitaryGender,
  createRoteiroId,
  inferPersonGenderFromName,
} from './roteirosTypes';

export const DEFAULT_APRESENTACAO_FORM_SHORT_URL = 'https://forms.gle/MJDDZkaVWKMkKupn8';
export const DEFAULT_APRESENTACAO_RESPONDER_ID =
  '1FAIpQLSdNrsj-xs19M3VK-CXiqZK4ZYbpHhIRGvrfYY7NQCJG697xjQ';
export const DEFAULT_APRESENTACAO_FORM_TITLE_HINT =
  'Bem-vindo ao 1° Batalhão de Infantaria Mecanizado (Escola) - Regimento Sampaio';

const SOURCE_CACHE_VAULT_KEY = 'siscom_roteiro_apresentacao_forms_source_v1';

const FORMS_API_BASE = 'https://forms.googleapis.com/v1';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4';

export type ApresentacaoSourceKind = 'form' | 'sheet';

export interface ApresentacaoFormSourceConfig {
  kind: ApresentacaoSourceKind;
  resourceId: string;
  title: string;
  responderUri?: string;
  linkedSheetId?: string;
  originalUrl: string;
  resolvedForEmail?: string;
}

export interface DiscoveredGoogleForm {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface FormApresentacaoSubmission {
  responseId: string;
  submittedAt: string;
  fullName: string;
  warName: string;
  rank: string;
  branch: string;
  originOm: string;
  birthCityState: string;
  birthDate: string;
  phone: string;
  hasSpouse: boolean;
  spouseName: string;
  spouseGender: MilitaryGender;
  hasChildren: boolean;
  children: ApresentacaoChild[];
  coursesAndInternships: string;
  rawRank: string;
  rawBranch: string;
}

export interface FetchApresentacaoSubmissionsResult {
  source: ApresentacaoFormSourceConfig;
  submissions: FormApresentacaoSubmission[];
  fetchedAtIso: string;
}

export class ApresentacaoFormsNotFoundError extends Error {
  readonly availableForms: DiscoveredGoogleForm[];

  constructor(message: string, availableForms: DiscoveredGoogleForm[] = []) {
    super(message);
    this.name = 'ApresentacaoFormsNotFoundError';
    this.availableForms = availableForms;
  }
}

export class ApresentacaoFormsScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ApresentacaoFormsScopeError';
  }
}

/* ── Helpers de normalização de texto e dados militares ──────────────────── */

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeMilitaryFullNameKey(name: string): string {
  return normalizeForMatch(name);
}

const RANK_NORMALIZATION_RULES: Array<{ pattern: RegExp; normalized: string }> = [
  { pattern: /^(gen\s*ex|general\s+de\s+exercito)$/i, normalized: 'GENERAL DE EXÉRCITO' },
  { pattern: /^(gen\s*div|general\s+de\s+divisao)$/i, normalized: 'GENERAL DE DIVISÃO' },
  { pattern: /^(gen\s*bda|general\s+de\s+brigada)$/i, normalized: 'GENERAL DE BRIGADA' },
  { pattern: /^(cel|coronel)\.?$/i, normalized: 'CORONEL' },
  { pattern: /^(tc|ten\s*-?\s*cel|tenente\s*-?\s*coronel)\.?$/i, normalized: 'TENENTE-CORONEL' },
  { pattern: /^(maj|major)\.?$/i, normalized: 'MAJOR' },
  { pattern: /^(cap|capitao)\.?$/i, normalized: 'CAPITÃO' },
  { pattern: /^(1\s*[º°o]?\s*(ten|tenente))\.?$/i, normalized: '1º TENENTE' },
  { pattern: /^(2\s*[º°o]?\s*(ten|tenente))\.?$/i, normalized: '2º TENENTE' },
  {
    pattern: /^(asp|asp\s*of|aspirante|aspirante\s+a\s+oficial)\.?$/i,
    normalized: 'ASPIRANTE A OFICIAL',
  },
  { pattern: /^(st|sub\s*ten|subtenente)\.?$/i, normalized: 'SUBTENENTE' },
  { pattern: /^(1\s*[º°o]?\s*(sgt|sargento))\.?$/i, normalized: '1º SARGENTO' },
  { pattern: /^(2\s*[º°o]?\s*(sgt|sargento))\.?$/i, normalized: '2º SARGENTO' },
  { pattern: /^(3\s*[º°o]?\s*(sgt|sargento))\.?$/i, normalized: '3º SARGENTO' },
  { pattern: /^(cb|cabo)\.?$/i, normalized: 'CABO' },
  { pattern: /^(sd|soldado)(\s+ep|\s+ev)?\.?$/i, normalized: 'SOLDADO' },
];

export function normalizeMilitaryRank(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  const ascii = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/°/g, 'º');

  for (const rule of RANK_NORMALIZATION_RULES) {
    if (rule.pattern.test(ascii)) {
      return rule.normalized;
    }
  }

  return clean
    .replace(/(\d)\s*[°o]\s*/gi, '$1º ')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

const BRANCH_WITH_DE_PREFIX = new Set([
  'infantaria',
  'cavalaria',
  'artilharia',
  'engenharia',
  'comunicacoes',
  'intendencia',
  'material belico',
  'saude',
  'musica',
  'aviacao',
  'manutencao de comunicacoes',
  'manutencao de viatura auto',
  'manutencao de viatura blindada',
  'manutencao de armamento',
  'mecanico operador',
  'topografia',
  'enfermagem',
  'medicina',
  'farmacia',
  'odontologia',
  'veterinaria',
  'administracao',
  'informatica',
  'tecnologia da informacao',
  'comunicacao social',
]);

const BRANCH_ACRONYM_EXPANSIONS: Record<string, string> = {
  inf: 'DE INFANTARIA',
  cav: 'DE CAVALARIA',
  art: 'DE ARTILHARIA',
  eng: 'DE ENGENHARIA',
  com: 'DE COMUNICAÇÕES',
  int: 'DE INTENDÊNCIA',
  'sv int': 'DE INTENDÊNCIA',
  mb: 'DE MATERIAL BÉLICO',
  'mat bel': 'DE MATERIAL BÉLICO',
  sau: 'DE SAÚDE',
  mus: 'DE MÚSICA',
  av: 'DE AVIAÇÃO',
};

export function normalizeMilitaryBranch(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, ' ');
  if (!clean) return '';

  const upper = clean.toUpperCase();
  if (/^(DE|DA|DO|DOS|DAS)\s+/.test(upper)) {
    return upper;
  }

  const key = normalizeForMatch(clean);
  if (BRANCH_ACRONYM_EXPANSIONS[key]) {
    return BRANCH_ACRONYM_EXPANSIONS[key];
  }
  if (BRANCH_WITH_DE_PREFIX.has(key)) {
    return `DE ${upper}`;
  }
  return upper;
}

export function inferMilitaryGender(fullName: string): MilitaryGender {
  return inferPersonGenderFromName(fullName);
}

export function submissionToApresentacaoMilitary(
  submission: FormApresentacaoSubmission
): ApresentacaoMilitary {
  return {
    id: createRoteiroId('apres'),
    gender: inferMilitaryGender(submission.fullName),
    rank: submission.rank || submission.rawRank.toUpperCase(),
    branch: submission.branch || submission.rawBranch.toUpperCase(),
    fullName: submission.fullName.toUpperCase(),
    warName: submission.warName.toUpperCase(),
    originOm: submission.originOm.toUpperCase(),
    reasonOrRole: '',
    birthDate: submission.birthDate || '',
    birthCityState: submission.birthCityState.toUpperCase(),
    hasSpouse: submission.hasSpouse,
    spouseGender: submission.spouseGender,
    spouseName: submission.spouseName.toUpperCase(),
    hasChildren: submission.hasChildren,
    children: submission.children.map((c) => ({
      id: createRoteiroId('filho'),
      name: c.name.toUpperCase(),
      gender: c.gender,
    })),
    coursesAndInternships: submission.coursesAndInternships || '',
    formResponseId: submission.responseId,
  };
}

export function formatSubmissionDatePtBr(isoOrRaw: string): string {
  if (!isoOrRaw) return '';
  const dt = new Date(isoOrRaw);
  if (Number.isNaN(dt.getTime())) return isoOrRaw;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* ── Cache local da origem resolvida ────────────────────────────────────── */

export function loadCachedFormSource(): ApresentacaoFormSourceConfig | null {
  try {
    const raw = getSecureVaultItem(SOURCE_CACHE_VAULT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApresentacaoFormSourceConfig>;
    if (
      (parsed.kind === 'form' || parsed.kind === 'sheet') &&
      typeof parsed.resourceId === 'string' &&
      parsed.resourceId.trim()
    ) {
      return {
        kind: parsed.kind,
        resourceId: parsed.resourceId.trim(),
        title: parsed.title?.trim() || DEFAULT_APRESENTACAO_FORM_TITLE_HINT,
        responderUri: parsed.responderUri,
        linkedSheetId: parsed.linkedSheetId,
        originalUrl: parsed.originalUrl || DEFAULT_APRESENTACAO_FORM_SHORT_URL,
        resolvedForEmail: parsed.resolvedForEmail,
      };
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

export function saveCachedFormSource(config: ApresentacaoFormSourceConfig): void {
  try {
    setSecureVaultItem(SOURCE_CACHE_VAULT_KEY, JSON.stringify(config));
  } catch {
    // Non-fatal
  }
}

export function clearCachedFormSource(): void {
  try {
    setSecureVaultItem(SOURCE_CACHE_VAULT_KEY, '');
  } catch {
    // Non-fatal
  }
}

/* ── Parsing de URLs do Google Forms / Google Sheets ────────────────────── */

export type ParsedSourceInput =
  | { kind: 'form'; resourceId: string; originalUrl: string }
  | { kind: 'sheet'; resourceId: string; originalUrl: string }
  | { kind: 'responder'; responderId?: string; originalUrl: string }
  | { kind: 'invalid'; message: string };

export function parseGoogleFormOrSheetUrl(rawInput: string): ParsedSourceInput {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      kind: 'responder',
      responderId: DEFAULT_APRESENTACAO_RESPONDER_ID,
      originalUrl: DEFAULT_APRESENTACAO_FORM_SHORT_URL,
    };
  }

  // Google Sheets URL: https://docs.google.com/spreadsheets/d/{SHEET_ID}/...
  const sheetMatch = trimmed.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  if (sheetMatch?.[1]) {
    return { kind: 'sheet', resourceId: sheetMatch[1], originalUrl: trimmed };
  }

  // Public Google Forms responder URL: https://docs.google.com/forms/d/e/{RESPONDER_ID}/viewform
  const responderMatch = trimmed.match(/docs\.google\.com\/forms\/d\/e\/([a-zA-Z0-9_-]+)/i);
  if (responderMatch?.[1]) {
    return { kind: 'responder', responderId: responderMatch[1], originalUrl: trimmed };
  }

  // Edit Google Forms URL: https://docs.google.com/forms/d/{FORM_ID}/edit
  const editFormMatch = trimmed.match(/docs\.google\.com\/forms\/d\/([a-zA-Z0-9_-]+)/i);
  if (editFormMatch?.[1] && editFormMatch[1].toLowerCase() !== 'e') {
    return { kind: 'form', resourceId: editFormMatch[1], originalUrl: trimmed };
  }

  // Short forms.gle link
  if (/forms\.gle\/[a-zA-Z0-9_-]+/i.test(trimmed)) {
    const isDefault = trimmed.includes('MJDDZkaVWKMkKupn8');
    return {
      kind: 'responder',
      responderId: isDefault ? DEFAULT_APRESENTACAO_RESPONDER_ID : undefined,
      originalUrl: trimmed,
    };
  }

  // Raw Drive/Form ID pasted directly (not starting with 1FAIpQL)
  if (/^[a-zA-Z0-9_-]{20,100}$/.test(trimmed)) {
    if (trimmed.startsWith('1FAIpQL')) {
      return { kind: 'responder', responderId: trimmed, originalUrl: trimmed };
    }
    return { kind: 'form', resourceId: trimmed, originalUrl: trimmed };
  }

  return {
    kind: 'invalid',
    message:
      'Link não reconhecido. Cole o link do Google Forms (edição ou forms.gle) ou da planilha de respostas do Google Sheets.',
  };
}

/* ── API Google Drive + Forms + Sheets ──────────────────────────────────── */

interface RawDriveFilesList {
  files?: Array<{
    id?: string;
    name?: string;
    modifiedTime?: string;
  }>;
}

interface RawFormItem {
  title?: string;
  questionItem?: {
    question?: {
      questionId?: string;
    };
  };
  questionGroupItem?: {
    questions?: Array<{
      questionId?: string;
      rowQuestion?: { title?: string };
    }>;
  };
}

interface RawGoogleForm {
  formId?: string;
  info?: {
    title?: string;
    documentTitle?: string;
  };
  responderUri?: string;
  linkedSheetId?: string;
  items?: RawFormItem[];
}

interface RawFormAnswer {
  questionId?: string;
  textAnswers?: {
    answers?: Array<{ value?: string }>;
  };
}

interface RawFormResponse {
  responseId?: string;
  createTime?: string;
  lastSubmittedTime?: string;
  answers?: Record<string, RawFormAnswer>;
}

interface RawFormResponsesList {
  responses?: RawFormResponse[];
  nextPageToken?: string;
}

interface RawSpreadsheetMeta {
  properties?: { title?: string };
  sheets?: Array<{ properties?: { title?: string } }>;
}

interface RawSheetValuesResponse {
  values?: string[][];
}

function isScopeInsufficientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    /insufficient|permiss[aã]o insuficiente|scope|access_token_scope_insufficient/i.test(msg)
  );
}

function scoreFormCandidateName(name: string): number {
  const norm = normalizeForMatch(name);
  let score = 0;
  if (norm.includes('bem vindo')) score += 45;
  if (norm.includes('regimento sampaio')) score += 40;
  if (norm.includes('1 batalhao de infantaria mecanizado') || norm.includes('1 bi mec')) {
    score += 40;
  }
  if (norm.includes('apresentacao')) score += 25;
  if (norm.includes('boas vindas')) score += 20;
  if (norm.includes('sampaio')) score += 15;
  if (norm.includes('militar')) score += 10;
  return score;
}

export async function listUserGoogleForms(): Promise<DiscoveredGoogleForm[]> {
  const params = new URLSearchParams({
    q: "mimeType='application/vnd.google-apps.form' and trashed=false",
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
    orderBy: 'modifiedTime desc',
    pageSize: '100',
    fields: 'files(id,name,modifiedTime)',
  });

  try {
    const data = await googleWorkspaceApiFetch<RawDriveFilesList>(
      `${DRIVE_API_BASE}/files?${params.toString()}`
    );
    return (data.files || [])
      .filter((f): f is { id: string; name?: string; modifiedTime?: string } => Boolean(f.id))
      .map((f) => ({
        id: f.id,
        name: f.name?.trim() || 'Formulário sem título',
        modifiedTime: f.modifiedTime,
      }));
  } catch (err) {
    if (isScopeInsufficientError(err)) {
      throw new ApresentacaoFormsScopeError(
        'A sessão atual do Google ainda não tem permissão para consultar o Google Forms e o Google Drive. Clique em "Autorizar Google Forms" para conceder acesso.'
      );
    }
    throw err;
  }
}

async function fetchFormDefinition(formId: string): Promise<RawGoogleForm> {
  const safeId = encodeURIComponent(formId.trim());
  try {
    return await googleWorkspaceApiFetch<RawGoogleForm>(`${FORMS_API_BASE}/forms/${safeId}`);
  } catch (err) {
    if (isScopeInsufficientError(err)) {
      throw new ApresentacaoFormsScopeError(
        'A sessão atual do Google ainda não tem permissão para ler formulários no Google Forms. Clique em "Autorizar Google Forms" para renovar a autorização.'
      );
    }
    throw err;
  }
}

function buildQuestionTitleMap(form: RawGoogleForm): Map<string, string> {
  const map = new Map<string, string>();
  for (const item of form.items || []) {
    const title = item.title?.trim() || '';
    const qId = item.questionItem?.question?.questionId;
    if (qId && title) {
      map.set(qId, title);
    }
    for (const rowQ of item.questionGroupItem?.questions || []) {
      if (rowQ.questionId) {
        map.set(rowQ.questionId, rowQ.rowQuestion?.title?.trim() || title);
      }
    }
  }
  return map;
}

function isWelcomePresentationForm(form: RawGoogleForm, targetResponderId?: string): boolean {
  if (targetResponderId && form.responderUri && form.responderUri.includes(targetResponderId)) {
    return true;
  }
  const titleNorm = normalizeForMatch(
    `${form.info?.title || ''} ${form.info?.documentTitle || ''}`
  );
  if (
    titleNorm.includes('bem vindo ao 1 batalhao de infantaria mecanizado') ||
    (titleNorm.includes('regimento sampaio') && titleNorm.includes('bem vindo'))
  ) {
    return true;
  }
  return false;
}

export async function discoverPresentationFormInDrive(
  targetResponderId = DEFAULT_APRESENTACAO_RESPONDER_ID,
  connectedEmail?: string | null
): Promise<{ config: ApresentacaoFormSourceConfig; form: RawGoogleForm }> {
  const driveForms = await listUserGoogleForms();
  if (driveForms.length === 0) {
    throw new ApresentacaoFormsNotFoundError(
      'Nenhum Google Form foi encontrado na conta Google conectada. Conecte a conta que administra o formulário de apresentação ou cole o link de edição / planilha de respostas.',
      []
    );
  }

  // Sort most likely forms first so discovery usually hits on the very first request
  const ranked = [...driveForms].sort((a, b) => {
    const diff = scoreFormCandidateName(b.name) - scoreFormCandidateName(a.name);
    if (diff !== 0) return diff;
    return (b.modifiedTime || '').localeCompare(a.modifiedTime || '');
  });

  // Inspect up to 25 top candidates in small parallel batches of 5
  const maxInspect = Math.min(ranked.length, 25);
  let titleFallbackMatch: { file: DiscoveredGoogleForm; form: RawGoogleForm } | null = null;

  for (let i = 0; i < maxInspect; i += 5) {
    const batch = ranked.slice(i, i + 5);
    const results = await Promise.allSettled(
      batch.map(async (file) => ({
        file,
        form: await fetchFormDefinition(file.id),
      }))
    );

    for (const res of results) {
      if (res.status === 'rejected') {
        if (res.reason instanceof ApresentacaoFormsScopeError) {
          throw res.reason;
        }
        continue;
      }
      const { file, form } = res.value;
      if (targetResponderId && form.responderUri?.includes(targetResponderId)) {
        const config: ApresentacaoFormSourceConfig = {
          kind: 'form',
          resourceId: form.formId || file.id,
          title: form.info?.title?.trim() || file.name,
          responderUri: form.responderUri,
          linkedSheetId: form.linkedSheetId,
          originalUrl: DEFAULT_APRESENTACAO_FORM_SHORT_URL,
          resolvedForEmail: connectedEmail || undefined,
        };
        return { config, form };
      }

      if (!titleFallbackMatch && isWelcomePresentationForm(form, targetResponderId)) {
        titleFallbackMatch = { file, form };
      }
    }
  }

  if (titleFallbackMatch) {
    const { file, form } = titleFallbackMatch;
    const config: ApresentacaoFormSourceConfig = {
      kind: 'form',
      resourceId: form.formId || file.id,
      title: form.info?.title?.trim() || file.name,
      responderUri: form.responderUri,
      linkedSheetId: form.linkedSheetId,
      originalUrl: DEFAULT_APRESENTACAO_FORM_SHORT_URL,
      resolvedForEmail: connectedEmail || undefined,
    };
    return { config, form };
  }

  throw new ApresentacaoFormsNotFoundError(
    `O formulário "${DEFAULT_APRESENTACAO_FORM_TITLE_HINT}" não foi encontrado na conta Google conectada. Selecione o formulário na lista abaixo, troque de conta Google ou cole o link de edição / planilha de respostas.`,
    ranked
  );
}

/* ── Mapeamento de respostas (Forms & Sheets) ───────────────────────────── */

type FieldKey =
  | 'fullName'
  | 'warName'
  | 'rank'
  | 'branch'
  | 'originOm'
  | 'birthCityState'
  | 'birthState'
  | 'birthDate'
  | 'phone'
  | 'maritalStatus'
  | 'spouseName'
  | 'hasChildren'
  | 'childrenNames'
  | 'coursesAndInternships'
  | 'timestamp';

function classifyQuestionTitle(rawTitle: string): FieldKey | null {
  const norm = normalizeForMatch(rawTitle);
  if (!norm) return null;

  if (norm.includes('carimbo de data') || norm === 'timestamp' || norm === 'data hora') {
    return 'timestamp';
  }

  // Spouse / marital status questions (checked BEFORE fullName so spouse name never overwrites military name)
  if (
    norm.includes('conjuge') ||
    norm.includes('esposa') ||
    norm.includes('esposo') ||
    norm.includes('marido') ||
    norm.includes('companheir')
  ) {
    if (
      norm.includes('nome') ||
      (!norm.includes('possui') && !norm.includes('tem') && !norm.includes('estado civil'))
    ) {
      return 'spouseName';
    }
    return 'maritalStatus';
  }

  if (
    norm.includes('estado civil') ||
    norm.includes('e casado') ||
    norm.includes('e casada') ||
    norm.includes('casado') ||
    norm.includes('casada') ||
    norm.includes('uniao estavel')
  ) {
    if (norm.includes('nome')) {
      return 'spouseName';
    }
    return 'maritalStatus';
  }

  // Children questions (checked BEFORE fullName so children names never overwrite military name)
  if (norm.includes('filho') || norm.includes('filha') || norm.includes('dependente')) {
    if (
      norm.includes('nome') ||
      norm.includes('quais') ||
      norm.includes('informe') ||
      norm.includes('liste') ||
      norm === 'filhos' ||
      norm === 'filhas'
    ) {
      return 'childrenNames';
    }
    if (
      norm.includes('possui') ||
      norm.includes('tem') ||
      norm.includes('quantos') ||
      norm.includes('quantidade')
    ) {
      return 'hasChildren';
    }
    return 'childrenNames';
  }

  if (norm.includes('nome de guerra') || norm === 'guerra') {
    return 'warName';
  }
  if (norm.includes('nome completo') || norm === 'nome' || norm === 'nome do militar') {
    return 'fullName';
  }
  if (norm.includes('posto') || norm.includes('graduacao') || norm === 'p g' || norm === 'pg') {
    return 'rank';
  }
  if (
    norm.includes('arma') ||
    norm.includes('quadro') ||
    norm.includes('servico') ||
    norm.includes('qas') ||
    norm.includes('qms')
  ) {
    return 'branch';
  }
  if (
    norm.includes('om de origem') ||
    norm.includes('organizacao militar de origem') ||
    norm === 'origem' ||
    norm.includes('oriundo')
  ) {
    return 'originOm';
  }
  if (
    (norm.includes('cidade') &&
      (norm.includes('nascimento') ||
        norm.includes('nasceu') ||
        norm.includes('estado') ||
        norm.includes('uf') ||
        norm.includes('natal'))) ||
    norm.includes('naturalidade') ||
    norm.includes('local de nascimento') ||
    norm.includes('municipio de nascimento') ||
    norm.includes('onde nasceu')
  ) {
    return 'birthCityState';
  }
  if (
    (norm.includes('estado') || norm === 'uf') &&
    (norm.includes('nascimento') || norm.includes('nasceu') || norm.includes('naturalidade'))
  ) {
    return 'birthState';
  }
  if (
    norm.includes('data de nascimento') ||
    norm.includes('data nascimento') ||
    norm === 'nascimento'
  ) {
    return 'birthDate';
  }
  if (norm.includes('telefone') || norm.includes('celular') || norm.includes('whatsapp')) {
    return 'phone';
  }
  if (
    norm.includes('curso') ||
    norm.includes('estagio') ||
    norm.includes('especializacao') ||
    norm.includes('capacitacao')
  ) {
    return 'coursesAndInternships';
  }
  return null;
}

function isNegativeOrPlaceholderAnswer(raw: string): boolean {
  const norm = normalizeForMatch(raw);
  if (!norm) return true;
  if (/^(nao|n|na|n a|nenhum|nenhuma|nada|zero|0|sem|solteiro|solteira|negativo|nao se aplica|nao aplicavel|nao tenho|nao possuo|sem filhos|sem conjuge|sem esposa|sem marido|nao ha|x)$/.test(norm)) {
    return true;
  }
  if (norm.length <= 2 && !/^[a-z]{2}$/.test(norm)) {
    return true;
  }
  return false;
}

function cleanSpouseNameAnswer(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (isNegativeOrPlaceholderAnswer(trimmed)) return '';
  const stripped = trimmed
    .replace(/^(?:sim\s*[,.\-–:]\s*)/i, '')
    .replace(/^(?:esposa|marido|esposo|c[ôo]njuge|sra\.?|sr\.?|senhora|senhor)\s*[:\-–]?\s*/i, '')
    .trim();
  return isNegativeOrPlaceholderAnswer(stripped) ? '' : stripped;
}

export function parseChildrenNamesFromText(raw: string): ApresentacaoChild[] {
  const trimmed = raw.trim();
  if (!trimmed || isNegativeOrPlaceholderAnswer(trimmed)) return [];

  const cleanedTop = trimmed.replace(/^(?:sim\s*[,.\-–:]\s*)/i, '').trim();
  if (!cleanedTop || isNegativeOrPlaceholderAnswer(cleanedTop)) return [];

  // Split by newlines, semicolons, commas, or slashes first
  const primaryParts = cleanedTop
    .split(/[\r\n;,/]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const finalNames: string[] = [];
  for (const part of primaryParts) {
    // Also split "Maria Clara Silva e João Pedro Silva" (where right-hand side looks like a full person name, 2+ words)
    const eSplit = part.split(/\s+e\s+/i);
    if (
      eSplit.length === 2 &&
      eSplit[0].trim().split(/\s+/).length >= 1 &&
      eSplit[1].trim().split(/\s+/).length >= 2
    ) {
      finalNames.push(eSplit[0].trim(), eSplit[1].trim());
    } else if (eSplit.length > 2) {
      finalNames.push(...eSplit.map((s) => s.trim()).filter(Boolean));
    } else {
      finalNames.push(part);
    }
  }

  const seen = new Set<string>();
  const children: ApresentacaoChild[] = [];
  for (const candidate of finalNames) {
    const clean = candidate
      .replace(/^[\s•●\-–—*]+/, '')
      .replace(/^\d+\s*[º°.)\-–:]+\s*/, '')
      .replace(/^(?:filh[oa]\s*\d*\s*[:\-–]?\s*)/i, '')
      .replace(/\s*\([^)]*\)\s*/g, ' ') // strip optional age/DOB in parens like "(5 anos)"
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || isNegativeOrPlaceholderAnswer(clean)) continue;
    // Ignore pure numbers (e.g. "2")
    if (/^\d+$/.test(clean)) continue;
    const key = normalizeForMatch(clean);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    children.push({
      id: createRoteiroId('filho'),
      name: clean,
      gender: inferPersonGenderFromName(clean),
    });
  }

  return children;
}

function buildSubmissionFromFields(
  responseId: string,
  submittedAt: string,
  fields: Partial<Record<FieldKey, string>>
): FormApresentacaoSubmission | null {
  const fullName = (fields.fullName || '').trim().replace(/\s+/g, ' ');
  const warName = (fields.warName || '').trim().replace(/\s+/g, ' ');
  const rawRank = (fields.rank || '').trim().replace(/\s+/g, ' ');
  const rawBranch = (fields.branch || '').trim().replace(/\s+/g, ' ');
  const originOm = (fields.originOm || '').trim().replace(/\s+/g, ' ');

  if (!fullName && !warName) return null;

  const birthCityRaw = (fields.birthCityState || '').trim().replace(/\s+/g, ' ');
  const birthStateRaw = (fields.birthState || '').trim().replace(/\s+/g, ' ');
  const birthCityState =
    birthCityRaw &&
    birthStateRaw &&
    !normalizeForMatch(birthCityRaw).includes(normalizeForMatch(birthStateRaw))
      ? `${birthCityRaw}, ${birthStateRaw}`
      : birthCityRaw || birthStateRaw;

  const spouseName = cleanSpouseNameAnswer(fields.spouseName || '');
  const hasSpouse = Boolean(spouseName);
  const spouseGender: MilitaryGender = spouseName
    ? inferPersonGenderFromName(spouseName)
    : inferPersonGenderFromName(fullName || warName) === 'F'
      ? 'M'
      : 'F';

  // Parse children from childrenNames (and also fallback to hasChildren if user typed names there)
  const rawChildrenCombined = [fields.childrenNames || '', fields.hasChildren || '']
    .filter((v) => v && !/^(sim|nao|não|\d+)$/i.test(v.trim()))
    .join('\n');
  const children = parseChildrenNamesFromText(rawChildrenCombined);
  const hasChildren = children.length > 0;

  return {
    responseId,
    submittedAt: submittedAt || fields.timestamp || '',
    fullName: fullName || warName,
    warName: warName || fullName.split(' ')[0] || '',
    rank: normalizeMilitaryRank(rawRank),
    branch: normalizeMilitaryBranch(rawBranch),
    originOm,
    birthCityState,
    birthDate: (fields.birthDate || '').trim(),
    phone: (fields.phone || '').trim(),
    hasSpouse,
    spouseName,
    spouseGender,
    hasChildren,
    children,
    coursesAndInternships: fields.coursesAndInternships
      ? organizeCoursesAndInternshipsByYear(fields.coursesAndInternships)
      : '',
    rawRank,
    rawBranch,
  };
}

function parseTimestampForSort(raw: string): number {
  if (!raw) return 0;
  const isoMs = Date.parse(raw);
  if (!Number.isNaN(isoMs)) return isoMs;
  // Support Brazilian DD/MM/YYYY HH:mm:ss from Google Sheets Form Responses
  const brMatch = raw.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month = Number(brMatch[2]) - 1;
    const yearRaw = Number(brMatch[3]);
    const year = yearRaw < 100 ? 2000 + yearRaw : yearRaw;
    const hour = Number(brMatch[4] || 0);
    const min = Number(brMatch[5] || 0);
    const sec = Number(brMatch[6] || 0);
    return new Date(year, month, day, hour, min, sec).getTime();
  }
  return 0;
}

async function fetchResponsesFromGoogleForm(
  formId: string,
  prefetchedForm?: RawGoogleForm
): Promise<{ form: RawGoogleForm; submissions: FormApresentacaoSubmission[] }> {
  const safeId = encodeURIComponent(formId.trim());
  const form = prefetchedForm || (await fetchFormDefinition(formId));
  const questionMap = buildQuestionTitleMap(form);

  const allRawResponses: RawFormResponse[] = [];
  let pageToken: string | undefined;
  let guard = 0;

  while (guard < 25) {
    guard += 1;
    const params = new URLSearchParams({ pageSize: '250' });
    if (pageToken) params.set('pageToken', pageToken);

    let page: RawFormResponsesList;
    try {
      page = await googleWorkspaceApiFetch<RawFormResponsesList>(
        `${FORMS_API_BASE}/forms/${safeId}/responses?${params.toString()}`
      );
    } catch (err) {
      if (isScopeInsufficientError(err)) {
        throw new ApresentacaoFormsScopeError(
          'A sessão atual do Google não tem permissão para ler as respostas do Google Forms. Clique em "Autorizar Google Forms" para conceder acesso.'
        );
      }
      throw err;
    }

    if (Array.isArray(page.responses)) {
      allRawResponses.push(...page.responses);
    }
    if (!page.nextPageToken) break;
    pageToken = page.nextPageToken;
  }

  const submissions: FormApresentacaoSubmission[] = [];

  for (const resp of allRawResponses) {
    const fields: Partial<Record<FieldKey, string>> = {};
    const answers = resp.answers || {};

    for (const [qId, ans] of Object.entries(answers)) {
      const title = questionMap.get(qId) || '';
      const fieldKey = classifyQuestionTitle(title);
      if (!fieldKey) continue;
      const joined = (ans.textAnswers?.answers || [])
        .map((a) => a.value?.trim() || '')
        .filter(Boolean)
        .join(fieldKey === 'coursesAndInternships' || fieldKey === 'childrenNames' ? '\n' : ', ');
      if (joined) {
        if (fieldKey === 'childrenNames' || fieldKey === 'coursesAndInternships') {
          fields[fieldKey] = fields[fieldKey] ? `${fields[fieldKey]}\n${joined}` : joined;
        } else if (!fields[fieldKey]) {
          fields[fieldKey] = joined;
        }
      }
    }

    const sub = buildSubmissionFromFields(
      resp.responseId || createRoteiroId('resp'),
      resp.lastSubmittedTime || resp.createTime || '',
      fields
    );
    if (sub) {
      submissions.push(sub);
    }
  }

  submissions.sort(
    (a, b) => parseTimestampForSort(b.submittedAt) - parseTimestampForSort(a.submittedAt)
  );

  return { form, submissions };
}

async function fetchResponsesFromGoogleSheet(
  sheetId: string
): Promise<{ title: string; submissions: FormApresentacaoSubmission[] }> {
  const safeId = encodeURIComponent(sheetId.trim());
  let meta: RawSpreadsheetMeta;
  try {
    meta = await googleWorkspaceApiFetch<RawSpreadsheetMeta>(
      `${SHEETS_API_BASE}/spreadsheets/${safeId}?fields=properties.title,sheets.properties.title`
    );
  } catch (err) {
    if (isScopeInsufficientError(err)) {
      throw new ApresentacaoFormsScopeError(
        'A sessão atual do Google não tem permissão para ler esta planilha no Google Sheets. Reconecte com o Google para autorizar.'
      );
    }
    throw err;
  }

  const firstSheetTitle = meta.sheets?.[0]?.properties?.title || 'Respostas ao formulário 1';
  const range = encodeURIComponent(`'${firstSheetTitle.replace(/'/g, "''")}'!A1:AZ2000`);
  const valuesRes = await googleWorkspaceApiFetch<RawSheetValuesResponse>(
    `${SHEETS_API_BASE}/spreadsheets/${safeId}/values/${range}`
  );

  const rows = valuesRes.values || [];
  if (rows.length < 2) {
    return {
      title: meta.properties?.title || 'Planilha de Apresentação',
      submissions: [],
    };
  }

  const headers = rows[0].map((h) => classifyQuestionTitle(String(h || '')));
  const submissions: FormApresentacaoSubmission[] = [];

  for (let rowIdx = 1; rowIdx < rows.length; rowIdx += 1) {
    const row = rows[rowIdx];
    const fields: Partial<Record<FieldKey, string>> = {};
    headers.forEach((fieldKey, colIdx) => {
      if (!fieldKey) return;
      const val = String(row[colIdx] ?? '').trim();
      if (!val) return;
      if (fieldKey === 'childrenNames' || fieldKey === 'coursesAndInternships') {
        fields[fieldKey] = fields[fieldKey] ? `${fields[fieldKey]}\n${val}` : val;
      } else if (!fields[fieldKey]) {
        fields[fieldKey] = val;
      }
    });

    const responseId = `sheet_${sheetId.slice(0, 8)}_r${rowIdx + 1}_${normalizeForMatch(fields.fullName || fields.warName || String(rowIdx)).slice(0, 24)}`;
    const sub = buildSubmissionFromFields(responseId, fields.timestamp || '', fields);
    if (sub) {
      submissions.push(sub);
    }
  }

  submissions.sort(
    (a, b) => parseTimestampForSort(b.submittedAt) - parseTimestampForSort(a.submittedAt)
  );

  return {
    title: meta.properties?.title || 'Planilha de Apresentação',
    submissions,
  };
}

/* ── Ponto de entrada principal: sincronização ao vivo ──────────────────── */

export async function syncApresentacaoFormSubmissions(options?: {
  explicitSource?: ApresentacaoFormSourceConfig | null;
  connectedEmail?: string | null;
  forceRediscover?: boolean;
}): Promise<FetchApresentacaoSubmissionsResult> {
  const connectedEmail = options?.connectedEmail || undefined;
  let source = options?.forceRediscover
    ? null
    : options?.explicitSource || loadCachedFormSource();

  // If cached source was resolved for a different Google account, rediscover cleanly
  if (
    source &&
    connectedEmail &&
    source.resolvedForEmail &&
    source.resolvedForEmail.toLowerCase() !== connectedEmail.toLowerCase() &&
    source.originalUrl === DEFAULT_APRESENTACAO_FORM_SHORT_URL
  ) {
    source = null;
  }

  let prefetchedForm: RawGoogleForm | undefined;

  if (!source) {
    const discovered = await discoverPresentationFormInDrive(
      DEFAULT_APRESENTACAO_RESPONDER_ID,
      connectedEmail
    );
    source = discovered.config;
    prefetchedForm = discovered.form;
    saveCachedFormSource(source);
  }

  if (source.kind === 'sheet') {
    const { title, submissions } = await fetchResponsesFromGoogleSheet(source.resourceId);
    const updatedSource: ApresentacaoFormSourceConfig = {
      ...source,
      title,
      resolvedForEmail: connectedEmail || source.resolvedForEmail,
    };
    saveCachedFormSource(updatedSource);
    return {
      source: updatedSource,
      submissions,
      fetchedAtIso: new Date().toISOString(),
    };
  }

  try {
    const { form, submissions } = await fetchResponsesFromGoogleForm(
      source.resourceId,
      prefetchedForm
    );
    const updatedSource: ApresentacaoFormSourceConfig = {
      ...source,
      title: form.info?.title?.trim() || source.title,
      responderUri: form.responderUri || source.responderUri,
      linkedSheetId: form.linkedSheetId || source.linkedSheetId,
      resolvedForEmail: connectedEmail || source.resolvedForEmail,
    };
    saveCachedFormSource(updatedSource);
    return {
      source: updatedSource,
      submissions,
      fetchedAtIso: new Date().toISOString(),
    };
  } catch (err) {
    // If cached formId became inaccessible (e.g., user switched account or form moved), retry auto-discovery once
    if (!options?.explicitSource && !options?.forceRediscover && !(err instanceof ApresentacaoFormsScopeError)) {
      if (source.linkedSheetId) {
        try {
          const sheetFallback = await fetchResponsesFromGoogleSheet(source.linkedSheetId);
          return {
            source,
            submissions: sheetFallback.submissions,
            fetchedAtIso: new Date().toISOString(),
          };
        } catch {
          // Continue to rediscover
        }
      }
      clearCachedFormSource();
      const discovered = await discoverPresentationFormInDrive(
        DEFAULT_APRESENTACAO_RESPONDER_ID,
        connectedEmail
      );
      const { form, submissions } = await fetchResponsesFromGoogleForm(
        discovered.config.resourceId,
        discovered.form
      );
      const updatedSource: ApresentacaoFormSourceConfig = {
        ...discovered.config,
        title: form.info?.title?.trim() || discovered.config.title,
        linkedSheetId: form.linkedSheetId || discovered.config.linkedSheetId,
        resolvedForEmail: connectedEmail || discovered.config.resolvedForEmail,
      };
      saveCachedFormSource(updatedSource);
      return {
        source: updatedSource,
        submissions,
        fetchedAtIso: new Date().toISOString(),
      };
    }
    throw err;
  }
}
