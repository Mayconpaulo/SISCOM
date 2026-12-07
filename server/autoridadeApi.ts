/**
 * Lógica da API de Autoridades do SISCOM (sem dependência de Express/Vercel).
 *
 * UNIFICADA com a implementação do Maycon (decisão dele, 07/12/2026): a API
 * opera sobre AS COLEÇÕES DELE — `autoridades_config` (doc 'main') e
 * `autoridades_entries` — e a tela dele (AutoridadesDocumentView) continua
 * sendo a editora. Não existe coleção `autoridades` paralela nem
 * documento-síntese: a API é só a camada de operação remota sobre os
 * mesmos dados. O modelo, as categorias e a lista-padrão de 96 autoridades
 * vêm de src/modules/documentos/autoridadesData.ts (fonte única — sem
 * duplicar dados entre cliente e servidor).
 *
 * Fluxo (a aprovação humana acontece fora daqui, no conector):
 *   1. O conector pesquisa mudanças de autoridades em fontes oficiais
 *      (DOU Seção 2, Boletim do Exército, Noticiário do Exército).
 *   2. O conector compara os candidatos com a lista (GET
 *      /api/autoridades) usando compareAutoridades(): classifica cada
 *      candidato como new / update / unchanged / duplicate, SEM gravar
 *      nada. Não existe mais endpoint de preview no servidor (removido
 *      em 07/12/2026 para caber no limite de 12 funções do plano Hobby
 *      do Vercel).
 *   3. O usuário aprova quais itens vão para o SISCOM.
 *   4. POST /api/autoridades/apply -> applyAutoridades(): grava SOMENTE
 *      os itens aprovados, revalidando duplicados antes de criar.
 *
 * Inicialização preguiçosa (igual à do cliente — ver
 * autoridadesService.saveAutoridadeEntry): enquanto o Firestore não foi
 * inicializado, a lista de 96 autoridades existe só no código
 * (DEFAULT_AUTORIDADES_ENTRIES). Nesse estado, listAutoridades() devolve
 * os padrões (persisted: false, origem 'defaults') e o primeiro apply
 * grava a linha de base completa — padrões + correções + novos itens
 * aprovados — e marca autoridades_config/main.initialized = true. Depois
 * disso, o apply grava só os itens aprovados.
 *
 * Regras de dados (nunca inventar um nome, um cargo ou uma troca):
 * - name (nome) e role (cargo/função) são OBRIGATÓRIOS.
 * - category é o RÓTULO da seção (ex.: 'Generais de Brigada'); a entrada
 *   aceita também o slug antigo ('generais-brigada'). As seções são as 7
 *   da nominata + 'Coronéis' e 'Tenentes-Coronéis'.
 * - source (fonte) é obrigatório no fluxo de aprovação, com confidence
 *   alta/media/baixa (padrão: media). Fonte e confiança NÃO são gravadas
 *   no documento — o modelo AutoridadeEntry não tem esses campos; elas
 *   vivem no fluxo de aprovação (comparação no lado do Muse + apply) e
 *   na resposta, como trilha de auditoria do fluxo, e o registro gravado
 *   carrega updatedBy 'Muse Connector'.
 * - order (posição por antiguidade) é opcional: quando ausente num item
 *   novo, vira maxOrder + 1 (fim da seção, como na tela). A antiguidade
 *   nunca é inventada: espelhos de comandante de OM e o seed sinalizam a
 *   posição pendente para o Maycon decidir.
 *
 * Deduplicação (adaptada da de comandantes):
 * - A identidade de um registro é o CARGO (role normalizado): mesmo
 *   cargo = mesmo registro; se o titular mudar, vira 'update'.
 * - EXCEÇÃO — categorias de elenco ("roster"): veteranos e autoridades
 *   civis/judiciário/segurança pública. Neles, a identidade é
 *   (role + name).
 * - Mesmo nome em OUTRO cargo → 'duplicate': pode ser uma transferência
 *   ou um homônimo, e só um humano pode decidir. O apply NUNCA grava um
 *   item 'duplicate' — ele é ignorado (skipped) com erro.
 * - Um comandante espelhado de om_commanders (origem 'om_commanders')
 *   com o mesmo nome do candidato NÃO é duplicado: vira 'new' — criar o
 *   registro próprio dele na lista (o espelho some na próxima leitura).
 * - Dentro do mesmo lote, a segunda ocorrência da mesma identidade
 *   também é 'duplicate' (só o primeiro item do lote é considerado).
 *
 * O Admin SDK ignora as regras do Firestore; por isso a validação e a
 * deduplicação acontecem aqui, no servidor, antes de qualquer escrita. Os
 * documentos gravados seguem exatamente o modelo AutoridadeEntry (mesmas
 * chaves das regras isValidAutoridadeEntry), para a tela do Maycon ler e
 * editar sem perder nada.
 *
 * Interligação com os Comandantes de OM (coleção `om_commanders`) —
 * COBERTURA, não seção (correção do Maycon, 07/12/2026):
 * - NÃO existe categoria nem seção "Comandantes de OM" na relação de
 *   autoridades. Quando um comandante de OM entra na relação, ele é
 *   alocado NA SEÇÃO DO POSTO dele (General de Exército, General de
 *   Divisão, General de Brigada, Coronel, Tenente-Coronel — criando a
 *   seção se ela ainda não existir), posicionado conforme a antiguidade
 *   dentro da seção. A lista é organizada por posto e antiguidade; nada
 *   marca, separa ou destaca quem é comandante de OM. A centralização
 *   de "quem comanda qual OM" existe SÓ no módulo de cartões de
 *   aniversário (`om_commanders`).
 * - A fonte da verdade dos dados de aniversário continua sendo
 *   `om_commanders`; a lista de autoridades espelha nome, posto e
 *   função desses comandantes — e NÃO carrega aniversário (o modelo de
 *   autoridade não tem campos de data).
 * - listAutoridades() lê as duas coleções e devolve a união: entradas
 *   gravadas (ou padrões, se o Firestore ainda não foi inicializado) +
 *   um espelho (origem 'om_commanders', id 'om:<id do comandante>') para
 *   cada comandante de OM que ainda não está representado na lista por
 *   nome. O espelho cai na seção do posto do comandante
 *   (categoriaPorPosto), com a função "Comandante da/do <OM>", order
 *   null e antiguidadePendente: true — a posição dele dentro da seção
 *   NÃO é conhecida e nunca é inventada: fica sinalizada para o Maycon
 *   decidir. O espelho é projeção de leitura: a comparação o trata como
 *   registro existente e o apply NUNCA o grava — atualização de um
 *   comandante espelhado deve ir pela API de Comandantes
 *   (/api/commanders). Assim nenhum comandante de OM fica de fora da
 *   lista de autoridades, sem duplicar dados e sem marcar ninguém como
 *   comandante de OM.
 *
 * Política de escrita — "mostra antes de mudar" (decisão do Maycon,
 * 07/12/2026): NADA é aplicado automaticamente. O fluxo é sempre
 * detectar a mudança por fonte oficial → avisar no chat ("fulano mudou,
 * posso alterar lá?") → só aplicar depois da aprovação explícita dele.
 * O endpoint /apply existe para gravar os itens APROVADOS, nunca por
 * conta própria — ver applyAutoridades().
 */

import { FieldValue, type WriteBatch } from 'firebase-admin/firestore';
import { getFirestoreDb } from './firestoreAdmin.js';
import { listCommanders, type CommanderRecord } from './commanderApi.js';
import {
  AUTORIDADES_LIMITS,
  DEFAULT_AUTORIDADES_CATEGORIES,
  DEFAULT_AUTORIDADES_CONFIG,
  DEFAULT_AUTORIDADES_ENTRIES,
  getCategorySortIndex,
  type AutoridadeEntry,
} from '../src/modules/documentos/autoridadesData.js';

// Re-exportado para as rotas: o erro nasce em firestoreAdmin.ts, quando a
// conta de serviço não está configurada.
export { isServiceAccountNotConfiguredError } from './firestoreAdmin.js';

export const AUTORIDADES_CONFIG_COLLECTION = 'autoridades_config';
export const AUTORIDADES_CONFIG_DOC_ID = 'main';
export const AUTORIDADES_ENTRIES_COLLECTION = 'autoridades_entries';
export const CONNECTOR_UID = 'siscom-connector';
export const CONNECTOR_NAME = 'Muse Connector';

export type AutoridadeConfidence = 'alta' | 'media' | 'baixa';

export const AUTORIDADE_CONFIDENCES: AutoridadeConfidence[] = ['alta', 'media', 'baixa'];

/**
 * Rótulos das seções da Nominata de Autoridades, na ordem de exibição: as
 * 7 categorias do Maycon (autoridadesData.ts) + 'Coronéis' e
 * 'Tenentes-Coronéis'. A categoria é o POSTO/graduação (e veterano quando
 * for o caso) — não existe categoria "Comandantes de OM": um comandante
 * de OM entra na seção do posto dele (ver categoriaPorPosto).
 */
export type AutoridadeCategoryLabel =
  | 'Generais de Exército'
  | 'Generais de Exército Veteranos'
  | 'Generais de Divisão'
  | 'Generais de Divisão Veteranos'
  | 'Generais de Brigada'
  | 'Generais de Brigada Veteranos'
  | 'Autoridades Civis, Judiciário e Segurança Pública'
  | 'Coronéis'
  | 'Tenentes-Coronéis';

export const AUTORIDADE_CATEGORY_LABELS: AutoridadeCategoryLabel[] = [
  ...DEFAULT_AUTORIDADES_CATEGORIES,
  'Coronéis',
  'Tenentes-Coronéis',
];

/**
 * Categorias de elenco: várias pessoas compartilham o mesmo texto de
 * função (ex.: "Antigo e Eterno Comandante Militar do Leste"). Nelas, a
 * identidade do registro é (role + name). Nas demais categorias, cada
 * cargo tem um único titular e a identidade é só a role.
 */
export const AUTORIDADE_ROSTER_CATEGORIES: AutoridadeCategoryLabel[] = [
  'Generais de Exército Veteranos',
  'Generais de Divisão Veteranos',
  'Generais de Brigada Veteranos',
  'Autoridades Civis, Judiciário e Segurança Pública',
];

export function isRosterCategory(category: string): boolean {
  return (AUTORIDADE_ROSTER_CATEGORIES as readonly string[]).includes(category);
}

/**
 * Seção (categoria) de um comandante de OM na lista de autoridades,
 * a partir do posto dele. Correção do Maycon (07/12/2026): não há
 * seção de comandantes de OM — cada um vai para a seção do posto
 * dele. Posto desconhecido → null (o espelho não é criado; a
 * cobertura desse comandante precisa ser resolvida pelo Maycon).
 * Aceita as formas curtas do `om_commanders` ('Gen Ex', 'Gen Div',
 * 'Gen Bda', 'Cel', 'TC') e as formas por extenso.
 */
export function categoriaPorPosto(rank: string): AutoridadeCategoryLabel | null {
  const normalized = normalizeCompareKey(rank);
  if (/^(gen ex|general de exercito)\b/.test(normalized)) return 'Generais de Exército';
  if (/^(gen div|general de divisao)\b/.test(normalized)) return 'Generais de Divisão';
  if (/^(gen bda|general de brigada)\b/.test(normalized)) return 'Generais de Brigada';
  if (/^(cel|coronel)\b/.test(normalized)) return 'Coronéis';
  if (/^(tc|tenente coronel)\b/.test(normalized)) return 'Tenentes-Coronéis';
  return null;
}

/** Dados de uma autoridade pesquisada em fontes oficiais (entrada da API). */
export interface AutoridadeResearchInput {
  /** Nome completo (o padrão da lista usa MAIÚSCULAS, como os defaults). */
  name: string;
  /** Posto, graduação ou cargo (ex.: "General de Exército", "Desembargador"). */
  rank: string;
  /** Cargo/função exercido (ex.: "Comandante de Operações Terrestres"). */
  role: string;
  /** Rótulo da seção. Aceita o rótulo ou o slug antigo (ex.: 'generais-brigada'). */
  category: AutoridadeCategoryLabel;
  /**
   * Posição por antiguidade dentro da seção. Opcional: quando ausente num
   * item novo, o apply usa maxOrder + 1 (fim da seção, como na tela).
   * Numa atualização, quando ausente, a ordem existente é preservada.
   */
  order?: number;
  /** Fonte da informação — obrigatória no fluxo de aprovação (não é gravada no documento). */
  source: string;
  sourceUrl?: string;
  confidence?: AutoridadeConfidence;
  notes?: string;
}

/**
 * Registro de autoridade como devolvido pela API. É o AutoridadeEntry do
 * Maycon (src/modules/documentos/autoridadesData.ts) + metadados de
 * leitura (persisted/origem/espelho). Os timestamps saem como ISO string
 * (ou null).
 */
export interface AutoridadeRecord {
  id: string;
  name: string;
  rank: string;
  role: string;
  /**
   * Rótulo da seção, exatamente como gravado — pode ser uma categoria
   * personalizada criada na tela (fora das 9 conhecidas).
   */
  category: string;
  /** Posição por antiguidade (null só em espelhos: posição desconhecida). */
  order: number | null;
  sectionScope: 'siscom';
  updatedByUid: string;
  updatedByName: string;
  updatedAt: string | null;
  /** true quando o documento existe em `autoridades_entries`. */
  persisted: boolean;
  /**
   * Origem do registro: 'autoridades' (documento gravado),
   * 'defaults' (padrão do código — Firestore ainda não inicializado) ou
   * 'om_commanders' (espelho de um comandante de OM). A origem é
   * metadado interno e NUNCA é exibida na lista como marca de
   * "comandante de OM".
   */
  origem: 'autoridades' | 'defaults' | 'om_commanders';
  /** Id do registro correspondente em `om_commanders` (só em espelhos). */
  omCommanderId?: string;
  /**
   * Posição do registro dentro da seção (por antiguidade) ainda não
   * conhecida — fica sinalizada para o Maycon decidir. Só existe em
   * espelhos de `om_commanders`: a antiguidade nunca é inventada.
   */
  antiguidadePendente?: boolean;
}

export interface AutoridadesConfigState {
  title: string;
  subtitle: string;
  initialized: boolean;
}

export interface AutoridadesList {
  config: AutoridadesConfigState | null;
  /** true quando há documentos em `autoridades_entries`. */
  initialized: boolean;
  entries: AutoridadeRecord[];
}

export type CompareAction = 'new' | 'update' | 'unchanged' | 'duplicate';

export interface CompareItem {
  candidate: AutoridadeResearchInput;
  action: CompareAction;
  existingId?: string;
  existing?: AutoridadeRecord;
  reason: string;
  changedFields?: string[];
  /**
   * Ordem que o item novo ocuparia (maxOrder + 1, fim da seção), quando
   * a ação é 'new' e o candidato não trouxe order. Só informativo: o
   * apply recalcula no momento da gravação.
   */
  suggestedOrder?: number;
}

export interface CompareResult {
  summary: { new: number; update: number; unchanged: number; duplicate: number };
  items: CompareItem[];
}

export interface ApplyItemInput {
  candidate: AutoridadeResearchInput;
  action: 'new' | 'update';
  existingId?: string;
}

export interface ApplyResult {
  created: number;
  updated: number;
  skipped: number;
  /** true quando o apply inicializou o Firestore (gravou a linha de base). */
  initialized: boolean;
  errors: string[];
  results: Array<{
    id: string;
    action: 'created' | 'updated';
    role: string;
    name: string;
  }>;
}

// ---------------------------------------------------------------------------
// Normalização e deduplicação
// ---------------------------------------------------------------------------

export function normalizeCompareKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Normaliza uma categoria informada (rótulo ou slug antigo) para o rótulo
 * da seção. Rótulo desconhecido (categoria personalizada da tela) → null:
 * a API só cria em seções conhecidas.
 */
export function normalizeCategory(value: string): AutoridadeCategoryLabel | null {
  const key = normalizeCompareKey(value);
  for (const label of AUTORIDADE_CATEGORY_LABELS) {
    if (normalizeCompareKey(label) === key) return label;
  }
  const legacySlugs: Record<string, AutoridadeCategoryLabel> = {
    'generais exercito': 'Generais de Exército',
    'generais exercito veteranos': 'Generais de Exército Veteranos',
    'generais divisao': 'Generais de Divisão',
    'generais divisao veteranos': 'Generais de Divisão Veteranos',
    'generais brigada': 'Generais de Brigada',
    'generais brigada veteranos': 'Generais de Brigada Veteranos',
    'coroneis': 'Coronéis',
    'tenentes coroneis': 'Tenentes-Coronéis',
    'civis judiciario seguranca': 'Autoridades Civis, Judiciário e Segurança Pública',
  };
  return legacySlugs[key] ?? null;
}

type DuplicateCandidate = {
  name: string;
  role: string;
  category: string;
};

/**
 * Encontra o registro existente que corresponde ao candidato, ou um
 * duplicado que exige decisão humana.
 *
 * Ordem das verificações (a identidade do cargo vem primeiro):
 * 1. Mesmo cargo (role normalizado) em categoria de titular único, ou
 *    mesmo (cargo + nome) em categoria de elenco → o mesmo registro.
 * 2. Nome completo exato em outro cargo → duplicate (transferência ou
 *    homônimo; só um humano decide).
 * 3. Sobreposição forte de tokens do nome + mesmo cargo → o mesmo
 *    registro (variação de grafia do titular).
 */
export function findDuplicateAutoridade(
  candidate: DuplicateCandidate,
  existing: AutoridadeRecord[]
): { autoridade: AutoridadeRecord; reason: string } | null {
  const candName = normalizeCompareKey(candidate.name);
  const candRole = normalizeCompareKey(candidate.role);
  const roster = isRosterCategory(candidate.category);

  if (!candName && !candRole) return null;

  // 1. Identidade do cargo.
  if (candRole && candRole.length >= 3) {
    const sameRole = existing.filter(
      (a) => normalizeCompareKey(a.role) === candRole
    );
    if (roster) {
      const sameRoleAndName = sameRole.find(
        (a) => normalizeCompareKey(a.name) === candName
      );
      if (sameRoleAndName) {
        return {
          autoridade: sameRoleAndName,
          reason: `Mesma autoridade já cadastrada (${sameRoleAndName.role} — ${sameRoleAndName.name})`,
        };
      }
      // Mesmo texto de função com outro nome, em elenco: é outra pessoa
      // do mesmo elenco, não um duplicado — continua para a verificação
      // de nome exato abaixo.
    } else if (sameRole.length > 0) {
      const first = sameRole[0];
      return {
        autoridade: first,
        reason: `Cargo já cadastrado (${first.role} — ${first.name})`,
      };
    }
  }

  // 2. Nome completo exato em outro cargo.
  if (candName) {
    const exactName = existing.find((a) => normalizeCompareKey(a.name) === candName);
    if (exactName) {
      return {
        autoridade: exactName,
        reason: `Mesmo nome já cadastrado (${exactName.role})`,
      };
    }
  }

  // 3. Sobreposição forte de tokens do nome + mesmo cargo.
  if (candName && candRole) {
    const candTokens = candName.split(' ').filter((t) => t.length >= 3);
    if (candTokens.length >= 2) {
      for (const ex of existing) {
        const exName = normalizeCompareKey(ex.name);
        const exTokens = exName.split(' ').filter((t) => t.length >= 3);
        const shared = candTokens.filter((t) => exTokens.includes(t));
        const sameRole = normalizeCompareKey(ex.role) === candRole;
        if (shared.length >= 2 && sameRole) {
          return {
            autoridade: ex,
            reason: `Nome equivalente já cadastrado no cargo (${ex.name})`,
          };
        }
      }
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

const MAX_NAME = AUTORIDADES_LIMITS.NAME_MAX;
const MAX_ROLE = AUTORIDADES_LIMITS.ROLE_MAX;
const MAX_RANK = AUTORIDADES_LIMITS.RANK_MAX;
const MAX_SOURCE = 200;
const MAX_SOURCE_URL = 500;
const MAX_NOTES = 500;

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

export function validateAutoridadeInput(
  raw: unknown
): { ok: true; input: AutoridadeResearchInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Autoridade inválida: esperado um objeto.' };
  }
  const body = raw as Record<string, unknown>;

  const name = asTrimmedString(body.name ?? body.fullName);
  if (!name || name.length > MAX_NAME) {
    return {
      ok: false,
      error: `Nome completo obrigatório (1-${MAX_NAME} caracteres).`,
    };
  }

  const role = asTrimmedString(body.role ?? body.funcao);
  if (!role || role.length > MAX_ROLE) {
    return {
      ok: false,
      error: `Cargo/função obrigatório (1-${MAX_ROLE} caracteres).`,
    };
  }

  const category = normalizeCategory(asTrimmedString(body.category));
  if (!category) {
    return {
      ok: false,
      error: `Categoria inválida para ${name}: use uma das seções da nominata (${AUTORIDADE_CATEGORY_LABELS.join(', ')}) ou o slug correspondente.`,
    };
  }

  const rank = asTrimmedString(body.rank);
  if (rank.length > MAX_RANK) {
    return { ok: false, error: `Posto/cargo inválido (máximo ${MAX_RANK} caracteres).` };
  }

  let order: number | undefined;
  if (body.order !== undefined && body.order !== null && body.order !== '') {
    const n = typeof body.order === 'number' ? body.order : Number(asTrimmedString(body.order));
    if (
      !Number.isFinite(n) ||
      n < AUTORIDADES_LIMITS.MIN_ORDER ||
      n > AUTORIDADES_LIMITS.MAX_ORDER
    ) {
      return {
        ok: false,
        error: `Ordem inválida para ${name}: use ${AUTORIDADES_LIMITS.MIN_ORDER}-${AUTORIDADES_LIMITS.MAX_ORDER}.`,
      };
    }
    order = Math.round(n);
  }

  const source = asTrimmedString(body.source);
  if (!source || source.length > MAX_SOURCE) {
    return {
      ok: false,
      error: `Fonte obrigatória para ${name} (1-${MAX_SOURCE} caracteres).`,
    };
  }

  let sourceUrl: string | undefined;
  if (body.sourceUrl !== undefined && body.sourceUrl !== null && body.sourceUrl !== '') {
    const url = asTrimmedString(body.sourceUrl);
    if (!url.startsWith('https://') || url.length > MAX_SOURCE_URL) {
      return {
        ok: false,
        error: `URL da fonte inválida para ${name}: use https com no máximo ${MAX_SOURCE_URL} caracteres.`,
      };
    }
    sourceUrl = url;
  }

  let confidence: AutoridadeConfidence = 'media';
  if (body.confidence !== undefined && body.confidence !== null && body.confidence !== '') {
    if (
      typeof body.confidence !== 'string' ||
      !AUTORIDADE_CONFIDENCES.includes(body.confidence as AutoridadeConfidence)
    ) {
      return {
        ok: false,
        error: `Confiança inválida para ${name}: use alta, media ou baixa.`,
      };
    }
    confidence = body.confidence as AutoridadeConfidence;
  }

  let notes: string | undefined;
  if (body.notes !== undefined && body.notes !== null && body.notes !== '') {
    const n = asTrimmedString(body.notes);
    if (n.length > MAX_NOTES) {
      return { ok: false, error: `Observação inválida para ${name} (máximo ${MAX_NOTES} caracteres).` };
    }
    notes = n;
  }

  return {
    ok: true,
    input: {
      name,
      rank,
      role,
      category,
      ...(order !== undefined ? { order } : {}),
      source,
      ...(sourceUrl ? { sourceUrl } : {}),
      confidence,
      ...(notes ? { notes } : {}),
    },
  };
}

function normalizeOptionalText(value: string | undefined): string {
  return (value || '').trim();
}

const COMPARED_FIELDS = ['name', 'rank', 'role', 'category', 'order'] as const;

function diffAutoridadeFields(
  candidate: AutoridadeResearchInput,
  existing: AutoridadeRecord
): string[] {
  const changed: string[] = [];
  for (const field of COMPARED_FIELDS) {
    if (field === 'name' || field === 'role') {
      if (normalizeCompareKey(candidate[field]) !== normalizeCompareKey(existing[field])) {
        changed.push(field);
      }
    } else if (field === 'category') {
      if (normalizeCompareKey(candidate.category) !== normalizeCompareKey(existing.category)) {
        changed.push(field);
      }
    } else if (field === 'order') {
      // Ordem ausente no candidato = "manter a existente", não é mudança.
      if (candidate.order !== undefined && candidate.order !== existing.order) {
        changed.push(field);
      }
    } else if (candidate[field] !== existing[field]) {
      changed.push(field);
    }
  }
  return changed;
}

/** Ordem de exibição: igual à da tela (categoria, depois order, depois nome). */
export function compareAutoridadesForDisplay(a: AutoridadeRecord, b: AutoridadeRecord): number {
  const catDiff = getCategorySortIndex(a.category) - getCategorySortIndex(b.category);
  if (catDiff !== 0) return catDiff;
  if (a.category !== b.category) return a.category.localeCompare(b.category, 'pt-BR');
  const orderA = a.order ?? Number.POSITIVE_INFINITY;
  const orderB = b.order ?? Number.POSITIVE_INFINITY;
  if (orderA !== orderB) return orderA - orderB;
  return a.name.localeCompare(b.name, 'pt-BR');
}

// ---------------------------------------------------------------------------
// Comparação (não grava nada — roda no lado do Muse)
// ---------------------------------------------------------------------------

export function compareAutoridades(
  existing: AutoridadeRecord[],
  candidates: AutoridadeResearchInput[]
): CompareResult {
  const items: CompareItem[] = [];
  const summary = { new: 0, update: 0, unchanged: 0, duplicate: 0 };
  const seenIdentityInBatch = new Set<string>();
  let maxOrder = existing.reduce((acc, e) => Math.max(acc, e.order ?? 0), 0);

  for (const candidate of candidates) {
    // Identidade dentro do lote: cargo em categoria de titular único,
    // (cargo + nome) em categoria de elenco.
    const identityKey = isRosterCategory(candidate.category)
      ? `${normalizeCompareKey(candidate.role)}|${normalizeCompareKey(candidate.name)}`
      : normalizeCompareKey(candidate.role);

    if (identityKey && seenIdentityInBatch.has(identityKey)) {
      items.push({
        candidate,
        action: 'duplicate',
        reason: `Cargo ${candidate.role} repetido neste lote: apenas o primeiro item será considerado.`,
      });
      summary.duplicate++;
      continue;
    }
    if (identityKey) seenIdentityInBatch.add(identityKey);

    const dup = findDuplicateAutoridade(candidate, existing);
    if (!dup) {
      const suggestedOrder = candidate.order ?? (maxOrder += 1);
      maxOrder = Math.max(maxOrder, suggestedOrder);
      items.push({
        candidate,
        action: 'new',
        reason: 'Autoridade e cargo ainda não cadastrados.',
        suggestedOrder,
      });
      summary.new++;
      continue;
    }

    // Um espelho de om_commanders com o MESMO NOME do candidato não é
    // duplicado: é 'new' — criar o registro próprio dele na lista (o
    // espelho some na próxima leitura, porque o comandante passa a estar
    // representado pelo nome). Se o nome diverge, é troca de titular da
    // OM — vai pela API de Comandantes, não por aqui.
    if (dup.autoridade.origem === 'om_commanders') {
      if (normalizeCompareKey(dup.autoridade.name) === normalizeCompareKey(candidate.name)) {
        const suggestedOrder = candidate.order ?? (maxOrder += 1);
        maxOrder = Math.max(maxOrder, suggestedOrder);
        items.push({
          candidate,
          action: 'new',
          existingId: dup.autoridade.id,
          existing: dup.autoridade,
          reason: 'Comandante espelhado de om_commanders — criar o registro próprio na lista de autoridades.',
          suggestedOrder,
        });
        summary.new++;
        continue;
      }
      items.push({
        candidate,
        action: 'duplicate',
        existingId: dup.autoridade.id,
        existing: dup.autoridade,
        reason: `${dup.reason}. Troca de titular de OM — atualizar o comandante pela API de Comandantes (/api/commanders), não por aqui.`,
      });
      summary.duplicate++;
      continue;
    }

    // Mesma identidade (cargo, ou cargo + nome em elenco): o candidato é
    // o registro encontrado — 'update' se algum campo divergir,
    // 'unchanged' se for idêntico.
    const sameIdentity =
      isRosterCategory(candidate.category)
        ? normalizeCompareKey(dup.autoridade.role) === normalizeCompareKey(candidate.role) &&
          normalizeCompareKey(dup.autoridade.name) === normalizeCompareKey(candidate.name)
        : normalizeCompareKey(dup.autoridade.role) === normalizeCompareKey(candidate.role);

    if (!sameIdentity) {
      // Mesmo nome (ou nome semelhante) em OUTRO cargo: transferência ou
      // homônimo. Só um humano decide — nunca vira criação automática.
      items.push({
        candidate,
        action: 'duplicate',
        existingId: dup.autoridade.id,
        existing: dup.autoridade,
        reason: `${dup.reason}. Cargo diferente do cadastrado — revisar manualmente antes de decidir.`,
      });
      summary.duplicate++;
      continue;
    }

    const changedFields = diffAutoridadeFields(candidate, dup.autoridade);
    if (changedFields.length === 0) {
      items.push({
        candidate,
        action: 'unchanged',
        existingId: dup.autoridade.id,
        existing: dup.autoridade,
        reason: 'Registro idêntico ao existente.',
      });
      summary.unchanged++;
    } else {
      items.push({
        candidate,
        action: 'update',
        existingId: dup.autoridade.id,
        existing: dup.autoridade,
        reason: `${dup.reason}. Dados divergentes.`,
        changedFields,
      });
      summary.update++;
    }
  }

  return { summary, items };
}

// ---------------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------------

function timestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      const d = (value as { toDate: () => Date }).toDate();
      return d.toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

function toAutoridadeRecord(
  id: string,
  data: Record<string, unknown>,
  persisted: boolean,
  origem: AutoridadeRecord['origem']
): AutoridadeRecord {
  const order =
    typeof data.order === 'number' && Number.isFinite(data.order)
      ? Math.round(data.order)
      : null;
  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    rank: typeof data.rank === 'string' ? data.rank : '',
    role: typeof data.role === 'string' ? data.role : '',
    category: typeof data.category === 'string' ? data.category : '',
    order,
    sectionScope: 'siscom',
    updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : '',
    updatedAt: timestampToIso(data.updatedAt),
    persisted,
    origem,
  };
}

export function toRecordFromDefault(entry: AutoridadeEntry): AutoridadeRecord {
  return {
    id: entry.id,
    name: entry.name,
    rank: entry.rank,
    role: entry.role,
    category: entry.category,
    order: entry.order,
    sectionScope: 'siscom',
    updatedByUid: '',
    updatedByName: '',
    updatedAt: null,
    persisted: false,
    origem: 'defaults',
  };
}

function toConfigState(data: Record<string, unknown>): AutoridadesConfigState {
  return {
    title:
      typeof data.title === 'string' && data.title
        ? data.title
        : DEFAULT_AUTORIDADES_CONFIG.title,
    subtitle: typeof data.subtitle === 'string' ? data.subtitle : '',
    initialized: data.initialized === true,
  };
}

export async function listAutoridades(options?: {
  category?: string;
}): Promise<AutoridadesList> {
  const db = getFirestoreDb();
  const configSnap = await db
    .collection(AUTORIDADES_CONFIG_COLLECTION)
    .doc(AUTORIDADES_CONFIG_DOC_ID)
    .get();
  const config = configSnap.exists ? toConfigState(configSnap.data() || {}) : null;

  const snapshot = await db
    .collection(AUTORIDADES_ENTRIES_COLLECTION)
    .where('sectionScope', '==', 'siscom')
    .get();
  const stored = snapshot.docs.map((doc) =>
    toAutoridadeRecord(doc.id, doc.data(), true, 'autoridades')
  );

  // Firestore ainda não inicializado: a lista de 96 vive só no código
  // (defaults do Maycon). A comparação usa ela como base e o primeiro
  // apply a grava. Depois que há documentos gravados, só eles valem.
  const initialized = stored.length > 0 || config?.initialized === true;
  const base =
    stored.length > 0 ? stored : DEFAULT_AUTORIDADES_ENTRIES.map(toRecordFromDefault);

  // União com os Comandantes de OM (cobertura, não seção): todo
  // comandante em `om_commanders` aparece na lista de autoridades, na
  // seção do posto dele, mesmo sem documento próprio aqui.
  const commanders = await listCommanders();
  let records = mergeOmCommandersIntoAutoridades(base, commanders);

  if (options?.category !== undefined) {
    const filterCategory = options.category;
    const wanted = normalizeCategory(filterCategory);
    records = records.filter((r) =>
      wanted !== null
        ? r.category === wanted
        : normalizeCompareKey(r.category) === normalizeCompareKey(filterCategory)
    );
  }

  records.sort(compareAutoridadesForDisplay);
  return { config, initialized, entries: records };
}

/**
 * Artigo ("do"/"da") do nome de uma OM — mesma regra do cliente
 * (inferOmArticle em src/modules/cartoes/aniversario/commanderTypes.ts),
 * duplicada aqui porque o servidor não deve importar código de `src/`
 * além dos dados puros (ver server/commanderApi.ts). Serve para montar
 * a função do espelho ("Comandante da/do <OM>").
 */
function inferOmArticle(omName: string): 'do' | 'da' {
  const clean = omName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
  if (!clean) return 'do';
  const femininePatterns = [
    /^\d+[ªa]\s*(bda|de|rm|cia|bia|ba|csm|dl|df|dc|d\s*gp)/i,
    /^(bda|brigada|cia|companhia|bia|bateria|divisao|regiao|escola|academia|diretoria|policlinica|base|estacao|comissao|guarnicao|inspetoria|secretaria|chefia|subchefia|auditoria|procuradoria|secao)\b/i,
    /^(aman|esao|eceme|espcex|essa|esslog|esie|esefex|esfc|escom|escomex|esimex|ime|dgp|dec|decex|dct|dmat|dsm|dsau|d\s*abast|om\b|c\s*cia|cia\s*c)/i,
  ];
  if (femininePatterns.some((rx) => rx.test(clean))) return 'da';
  return 'do';
}

function funcaoComandanteOm(omName: string): string {
  const clean = omName.trim();
  if (!clean) return 'Comandante de Organização Militar';
  if (/^comandante\b/i.test(clean)) return clean;
  return `Comandante ${inferOmArticle(clean)} ${clean}`;
}

/**
 * Projeção de um comandante de OM como registro de autoridade (espelho).
 * A categoria é a seção do POSTO dele (categoriaPorPosto) e a função é
 * "Comandante da/do <OM>". A antiguidade dentro da seção não é conhecida
 * — order null e antiguidadePendente: true sinalizam para o Maycon
 * decidir a posição, sem inventar nada. A origem marca que o registro
 * não existe em `autoridades_entries` — ele é derivado de
 * `om_commanders` em tempo de leitura e nunca é gravado por esta API.
 * Posto sem seção conhecida → null (sem espelho; a cobertura precisa
 * ser resolvida pelo Maycon).
 */
export function toMirroredAutoridadeRecord(
  commander: CommanderRecord
): AutoridadeRecord | null {
  const category = categoriaPorPosto(commander.rank);
  if (!category) return null;
  return {
    id: `om:${commander.id}`,
    name: commander.fullName,
    rank: commander.rank,
    role: funcaoComandanteOm(commander.omName),
    category,
    order: null,
    sectionScope: 'siscom',
    updatedByUid: commander.updatedByUid,
    updatedByName: commander.updatedByName,
    updatedAt: commander.updatedAt,
    persisted: false,
    origem: 'om_commanders',
    omCommanderId: commander.id,
    antiguidadePendente: true,
  };
}

/**
 * Une as entradas da lista com os comandantes de OM. Um comandante já
 * representado na lista pelo nome (em qualquer categoria — ex.: Giovani
 * Moretto já está como Comandante da 1ª RM, Montenegro como Comandante
 * Militar do Leste) NÃO gera espelho: o documento próprio dele vale. Os
 * demais ganham um espelho na seção do posto deles, com a antiguidade
 * pendente de decisão do Maycon. Função pura (testável sem Firestore).
 */
export function mergeOmCommandersIntoAutoridades(
  autoridades: AutoridadeRecord[],
  commanders: CommanderRecord[]
): AutoridadeRecord[] {
  const representedNames = new Set(
    autoridades.map((a) => normalizeCompareKey(a.name))
  );
  const mirrors = commanders
    .filter((c) => !representedNames.has(normalizeCompareKey(c.fullName)))
    .map(toMirroredAutoridadeRecord)
    .filter((m): m is AutoridadeRecord => m !== null);
  return [...autoridades, ...mirrors];
}

// ---------------------------------------------------------------------------
// Aplicação (grava SOMENTE os itens enviados — a aprovação é externa)
//
// POLÍTICA DE ESCRITA — "mostra antes de mudar" (decisão do Maycon,
// 07/12/2026): esta função NUNCA é chamada por conta própria. O fluxo é
// sempre detectar a mudança por fonte oficial → avisar no chat ("fulano
// mudou, posso alterar lá?") → só aplicar depois da aprovação explícita
// dele. O /apply existe para gravar os itens APROVADOS, e só eles.
// ---------------------------------------------------------------------------

function generateAutoridadeId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 10);
  return `aut_${ts}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampOrder(value: number | null | undefined, fallback: number): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(
    AUTORIDADES_LIMITS.MIN_ORDER,
    Math.min(AUTORIDADES_LIMITS.MAX_ORDER, Math.round(value))
  );
}

type EntryPayloadInput = {
  id: string;
  category: string;
  rank: string;
  name: string;
  role: string;
  order: number;
};

/**
 * Payload exatamente no modelo AutoridadeEntry (mesmas chaves da regra
 * isValidAutoridadeEntry), para a tela do Maycon ler e editar sem
 * perder nada. Fonte/confiança NÃO vão para o documento (ver o
 * cabeçalho); o registro gravado carrega updatedBy 'Muse Connector'.
 */
function buildEntryPayload(entry: EntryPayloadInput, actorName: string): Record<string, unknown> {
  return {
    id: entry.id,
    category: entry.category.slice(0, AUTORIDADES_LIMITS.CATEGORY_MAX),
    rank: entry.rank.slice(0, AUTORIDADES_LIMITS.RANK_MAX),
    name: entry.name.slice(0, AUTORIDADES_LIMITS.NAME_MAX),
    role: entry.role.slice(0, AUTORIDADES_LIMITS.ROLE_MAX),
    order: clampOrder(entry.order, 1),
    sectionScope: 'siscom' as const,
    updatedByUid: CONNECTOR_UID,
    updatedByName: actorName.slice(0, 80) || CONNECTOR_NAME,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

function buildConfigPayload(actorName: string): Record<string, unknown> {
  return {
    id: AUTORIDADES_CONFIG_DOC_ID,
    title: DEFAULT_AUTORIDADES_CONFIG.title,
    subtitle: DEFAULT_AUTORIDADES_CONFIG.subtitle,
    initialized: true,
    sectionScope: 'siscom' as const,
    updatedByUid: CONNECTOR_UID,
    updatedByName: actorName.slice(0, 80) || CONNECTOR_NAME,
    updatedAt: FieldValue.serverTimestamp(),
  };
}

async function commitChunkedOperations(
  db: ReturnType<typeof getFirestoreDb>,
  ops: Array<(batch: WriteBatch) => void>
): Promise<void> {
  const MAX_BATCH_OPS = 420;
  for (let i = 0; i < ops.length; i += MAX_BATCH_OPS) {
    const batch = db.batch();
    for (const applyOp of ops.slice(i, i + MAX_BATCH_OPS)) {
      applyOp(batch);
    }
    await batch.commit();
  }
}

export async function applyAutoridades(options: {
  items: ApplyItemInput[];
  actorName?: string;
}): Promise<ApplyResult> {
  const db = getFirestoreDb();
  const actorName = (options.actorName || '').trim() || CONNECTOR_NAME;
  const result: ApplyResult = {
    created: 0,
    updated: 0,
    skipped: 0,
    initialized: false,
    errors: [],
    results: [],
  };

  // Foto atual da lista para revalidar duplicados antes de criar.
  const current = await listAutoridades();
  const knownById = new Map(current.entries.map((a) => [a.id, a]));
  let maxOrder = current.entries.reduce((acc, e) => Math.max(acc, e.order ?? 0), 0);

  // Linha de base em memória (só usada se o Firestore ainda não foi
  // inicializado): começa como os 96 padrões e recebe as atualizações
  // e criações aprovadas; no fim, é gravada inteira + config.
  const baseline = new Map<string, EntryPayloadInput>();
  let baselineReady = false;
  function ensureBaseline(): void {
    if (baselineReady) return;
    for (const e of DEFAULT_AUTORIDADES_ENTRIES) {
      baseline.set(e.id, {
        id: e.id,
        category: e.category,
        rank: e.rank,
        name: e.name,
        role: e.role,
        order: e.order,
      });
    }
    baselineReady = true;
  }

  for (const item of options.items) {
    const label = `${item?.candidate?.role || item?.candidate?.name || 'item'}`;
    const validation = validateAutoridadeInput(item?.candidate);
    if (!validation.ok) {
      result.skipped++;
      result.errors.push(`${label}: ${validation.error}`);
      continue;
    }
    const candidate = validation.input;

    if (item.action !== 'new' && item.action !== 'update') {
      result.skipped++;
      result.errors.push(`${label}: ação inválida — use 'new' ou 'update'.`);
      continue;
    }

    try {
      if (item.action === 'new') {
        // Revalidação: nunca criar duplicado, nem mesmo se a comparação
        // estava desatualizada ou outro item deste lote já criou o cargo.
        // Espelhos não contam: criar o registro próprio de um comandante
        // espelhado é exatamente o objetivo.
        const alreadyCreated = result.results
          .filter((r) => r.action === 'created')
          .map((r) => knownById.get(r.id))
          .filter((c): c is AutoridadeRecord => Boolean(c));
        const dup = findDuplicateAutoridade(candidate, [
          ...current.entries.filter((e) => e.origem !== 'om_commanders'),
          ...alreadyCreated,
        ]);
        if (dup) {
          result.skipped++;
          result.errors.push(
            `${label}: duplicado detectado na revalidação (${dup.reason}). Nada foi criado.`
          );
          continue;
        }

        const order = candidate.order ?? (maxOrder += 1);
        if (candidate.order !== undefined) {
          maxOrder = Math.max(maxOrder, candidate.order);
        }
        const id = generateAutoridadeId();
        const payloadInput: EntryPayloadInput = {
          id,
          category: candidate.category,
          rank: candidate.rank,
          name: candidate.name,
          role: candidate.role,
          order,
        };

        if (current.initialized) {
          // Colisão de id é improvável, mas nunca sobrescrever um documento.
          let finalId = id;
          while (
            (await db.collection(AUTORIDADES_ENTRIES_COLLECTION).doc(finalId).get()).exists
          ) {
            finalId = generateAutoridadeId();
          }
          const finalPayload = { ...payloadInput, id: finalId };
          await db
            .collection(AUTORIDADES_ENTRIES_COLLECTION)
            .doc(finalId)
            .set(buildEntryPayload(finalPayload, actorName));
          const saved = await db
            .collection(AUTORIDADES_ENTRIES_COLLECTION)
            .doc(finalId)
            .get();
          const record = toAutoridadeRecord(finalId, saved.data() || {}, true, 'autoridades');
          knownById.set(finalId, record);
          result.created++;
          result.results.push({ id: finalId, action: 'created', role: candidate.role, name: candidate.name });
        } else {
          ensureBaseline();
          baseline.set(id, payloadInput);
          const record: AutoridadeRecord = {
            id,
            name: candidate.name,
            rank: candidate.rank,
            role: candidate.role,
            category: candidate.category,
            order,
            sectionScope: 'siscom',
            updatedByUid: CONNECTOR_UID,
            updatedByName: actorName,
            updatedAt: null,
            persisted: false,
            origem: 'autoridades',
          };
          knownById.set(id, record);
          result.created++;
          result.results.push({ id, action: 'created', role: candidate.role, name: candidate.name });
        }
      } else {
        // update
        if (!item.existingId) {
          result.skipped++;
          result.errors.push(`${label}: atualização sem existingId.`);
          continue;
        }
        // Espelho de om_commanders (id 'om:...'): não existe em
        // `autoridades_entries`. A atualização do comandante — inclusive
        // a troca de titular da OM — deve ir pela API de Comandantes
        // (/api/commanders), onde vive a fonte da verdade dos comandantes
        // de OM. A lista de autoridades passa a refletir a mudança na
        // próxima leitura, pelo espelho.
        if (item.existingId.startsWith('om:')) {
          result.skipped++;
          result.errors.push(
            `${label}: registro espelhado de om_commanders — atualize o comandante pela API de Comandantes (/api/commanders), não por aqui.`
          );
          continue;
        }
        const target = knownById.get(item.existingId);
        if (!target) {
          result.skipped++;
          result.errors.push(`${label}: registro ${item.existingId} não encontrado.`);
          continue;
        }
        const order = clampOrder(candidate.order ?? target.order ?? 1, 1);
        const payloadInput: EntryPayloadInput = {
          id: target.id,
          category: candidate.category,
          rank: candidate.rank,
          name: candidate.name,
          role: candidate.role,
          order,
        };

        if (target.persisted) {
          // Preserva id e sectionScope; atualiza os demais campos.
          const docRef = db.collection(AUTORIDADES_ENTRIES_COLLECTION).doc(target.id);
          const existingDoc = await docRef.get();
          if (!existingDoc.exists) {
            result.skipped++;
            result.errors.push(`${label}: registro ${target.id} não encontrado.`);
            continue;
          }
          const payload = buildEntryPayload(payloadInput, actorName);
          await docRef.update({
            category: payload.category,
            rank: payload.rank,
            name: payload.name,
            role: payload.role,
            order: payload.order,
            updatedByUid: payload.updatedByUid,
            updatedByName: payload.updatedByName,
            updatedAt: payload.updatedAt,
          });
          const saved = await docRef.get();
          const record = toAutoridadeRecord(target.id, saved.data() || {}, true, 'autoridades');
          knownById.set(record.id, record);
          result.updated++;
          result.results.push({ id: record.id, action: 'updated', role: candidate.role, name: candidate.name });
        } else {
          // Padrão ainda não persistido: dobra a atualização na
          // inicialização da linha de base (nada é gravado agora).
          ensureBaseline();
          baseline.set(target.id, payloadInput);
          const record: AutoridadeRecord = {
            ...target,
            name: candidate.name,
            rank: candidate.rank,
            role: candidate.role,
            category: candidate.category,
            order,
          };
          knownById.set(target.id, record);
          result.updated++;
          result.results.push({ id: target.id, action: 'updated', role: candidate.role, name: candidate.name });
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido';
      result.skipped++;
      result.errors.push(`${label}: falha ao gravar — ${message}`);
    }
  }

  // Primeira gravação: persiste a linha de base completa (96 padrões com
  // as correções aprovadas + novos itens) e marca initialized = true.
  if (baselineReady) {
    const ops: Array<(batch: WriteBatch) => void> = [
      (batch) =>
        batch.set(
          db.collection(AUTORIDADES_CONFIG_COLLECTION).doc(AUTORIDADES_CONFIG_DOC_ID),
          buildConfigPayload(actorName)
        ),
    ];
    for (const entry of baseline.values()) {
      ops.push((batch) =>
        batch.set(
          db.collection(AUTORIDADES_ENTRIES_COLLECTION).doc(entry.id),
          buildEntryPayload(entry, actorName)
        )
      );
    }
    await commitChunkedOperations(db, ops);
    result.initialized = true;
  }

  return result;
}
