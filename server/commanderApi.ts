/**
 * Lógica da API de Comandantes do SISCOM (sem dependência de Express/Vercel).
 *
 * Fluxo previsto (a aprovação humana acontece fora daqui, no conector):
 *   1. O conector pesquisa informações públicas de comandantes de OM.
 *   2. O conector compara os candidatos com a lista (GET
 *      /api/commanders) usando compareCommanders(): classifica cada
 *      candidato como new / update / unchanged / duplicate, SEM gravar
 *      nada. Não existe mais endpoint de preview no servidor (removido
 *      em 07/12/2026 para caber no limite de 12 funções do plano Hobby
 *      do Vercel).
 *   3. O usuário aprova quais itens vão para o SISCOM.
 *   4. POST /api/commanders/apply -> applyCommanders(): grava SOMENTE os
 *      itens aprovados, revalidando duplicados antes de criar.
 *
 * Regras de dados (nunca inventar data de aniversário):
 * - birthDay (1-31) e birthMonth (1-12) são OBRIGATÓRIOS e válidos. Um
 *   candidato sem dia/mês confiável é rejeitado com erro — nunca é
 *   completado com 0, nunca é "adivinhado".
 * - birthYear é 0 quando desconhecido, ou entre 1900 e 2100.
 * - source (fonte) é obrigatório: toda informação gravada carrega de onde
 *   veio, com confidence alta/media/baixa (padrão: media).
 *
 * Regra de deduplicação (mesma lógica do cliente, commanderTypes.ts):
 * - A comparação usa findDuplicateCommander: nome exato, sobreposição forte
 *   de tokens do nome + mesma OM ou mesmo aniversário, ou mesma OM exata.
 * - Se o duplicado encontrado está na MESMA OM (nome normalizado igual),
 *   é o mesmo registro: 'update' quando algum campo diverge, 'unchanged'
 *   quando tudo é igual. É assim que a troca de comandante de uma OM vira
 *   atualização do registro daquela OM, e não um registro novo.
 * - Se o duplicado está em OUTRA OM (mesmo nome em OM diferente, ou nome
 *   semelhante com mesmo aniversário), a ação é 'duplicate': pode ser uma
 *   transferência ou um homônimo, e só um humano pode decidir. O apply
 *   NUNCA grava um item 'duplicate' — ele é ignorado (skipped) com erro.
 * - Dentro do mesmo lote, a segunda ocorrência da mesma OM também é
 *   'duplicate' (só o primeiro item do lote é considerado).
 *
 * O Admin SDK ignora as regras do Firestore; por isso a validação e a
 * deduplicação acontecem aqui, no servidor, antes de qualquer escrita.
 */

import { FieldValue } from 'firebase-admin/firestore';
import { getFirestoreDb } from './firestoreAdmin.js';

// Re-exportado para as rotas: o erro nasce em firestoreAdmin.ts, quando a
// conta de serviço não está configurada.
export { isServiceAccountNotConfiguredError } from './firestoreAdmin.js';

export const COMMANDERS_COLLECTION = 'om_commanders';
export const CONNECTOR_UID = 'siscom-connector';
export const CONNECTOR_NAME = 'Muse Connector';
export const COMMANDER_UPDATED_VIA = 'muse-connector';

export type CommanderConfidence = 'alta' | 'media' | 'baixa';

export const COMMANDER_CONFIDENCES: CommanderConfidence[] = ['alta', 'media', 'baixa'];

/** Dados de um comandante pesquisado em fontes públicas (entrada da API). */
export interface CommanderResearchInput {
  fullName: string;
  rank: string;
  branch: string;
  birthDay: number;
  birthMonth: number;
  birthYear: number;
  omName: string;
  source: string;
  sourceUrl?: string;
  confidence?: CommanderConfidence;
  notes?: string;
}

/**
 * Registro de comandante como devolvido pela API. Estende o OmCommander do
 * cliente (src/modules/cartoes/aniversario/commanderTypes.ts) com os campos
 * de procedência; os timestamps saem como ISO string (ou null).
 */
export interface CommanderRecord {
  id: string;
  fullName: string;
  rank: string;
  branch: string;
  birthDay: number;
  birthMonth: number;
  birthYear: number;
  omName: string;
  customCardConfigJson: string;
  agendaEventId: string;
  agendaCardAttachmentId: string;
  sectionScope: 'comsoc';
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  updatedByName: string;
  createdAt: string | null;
  updatedAt: string | null;
  source?: string;
  sourceUrl?: string;
  confidence?: CommanderConfidence;
  verifiedAt: string | null;
  updatedVia?: string;
}

export type CompareAction = 'new' | 'update' | 'unchanged' | 'duplicate';

export interface CompareItem {
  candidate: CommanderResearchInput;
  action: CompareAction;
  existingId?: string;
  existing?: CommanderRecord;
  reason: string;
  changedFields?: string[];
}

export interface CompareResult {
  summary: { new: number; update: number; unchanged: number; duplicate: number };
  items: CompareItem[];
}

export interface ApplyItemInput {
  candidate: CommanderResearchInput;
  action: 'new' | 'update';
  existingId?: string;
}

export interface ApplyResult {
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
  results: Array<{
    id: string;
    action: 'created' | 'updated';
    omName: string;
    fullName: string;
  }>;
}

// ---------------------------------------------------------------------------
// Normalização e deduplicação — cópia fiel da lógica do cliente
// (src/modules/cartoes/aniversario/commanderTypes.ts: normalizeCompareKey e
// findDuplicateCommander). Mantida duplicada aqui de propósito: o servidor
// não deve importar código de src/ (módulos React/cliente).
// ---------------------------------------------------------------------------

export function normalizeCompareKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

type DuplicateCandidate = {
  fullName: string;
  omName: string;
  birthDay?: number;
  birthMonth?: number;
};

export function findDuplicateCommander(
  candidate: DuplicateCandidate,
  existing: CommanderRecord[]
): { commander: CommanderRecord; reason: string } | null {
  const candName = normalizeCompareKey(candidate.fullName);
  const candOm = normalizeCompareKey(candidate.omName);

  if (!candName && !candOm) return null;

  // 1. Nome completo exato
  if (candName) {
    const exactName = existing.find((c) => normalizeCompareKey(c.fullName) === candName);
    if (exactName) {
      return {
        commander: exactName,
        reason: `Mesmo nome já cadastrado (${exactName.omName})`,
      };
    }
  }

  // 2. Sobreposição forte de tokens do nome + mesma OM ou mesmo aniversário
  if (candName) {
    const candTokens = candName.split(' ').filter((t) => t.length >= 3);
    if (candTokens.length >= 2) {
      for (const ex of existing) {
        const exName = normalizeCompareKey(ex.fullName);
        const exTokens = exName.split(' ').filter((t) => t.length >= 3);
        const shared = candTokens.filter((t) => exTokens.includes(t));
        const sameOm = candOm !== '' && normalizeCompareKey(ex.omName) === candOm;
        const sameBday =
          candidate.birthDay != null &&
          candidate.birthMonth != null &&
          ex.birthDay === candidate.birthDay &&
          ex.birthMonth === candidate.birthMonth;

        if (
          shared.length >= Math.min(candTokens.length, exTokens.length) &&
          shared.length >= 2
        ) {
          return {
            commander: ex,
            reason: `Nome equivalente já cadastrado (${ex.fullName})`,
          };
        }
        if (shared.length >= 2 && (sameOm || sameBday)) {
          return {
            commander: ex,
            reason: sameOm
              ? `Mesmo comandante na OM ${ex.omName}`
              : `Nome semelhante com mesma data de aniversário`,
          };
        }
      }
    }
  }

  // 3. Mesma OM exata (provável troca de comandante ou variação de grafia)
  if (candOm && candOm.length >= 3) {
    const sameOmCmd = existing.find((c) => normalizeCompareKey(c.omName) === candOm);
    if (sameOmCmd) {
      return {
        commander: sameOmCmd,
        reason: `OM já cadastrada (${sameOmCmd.omName} — ${sameOmCmd.fullName})`,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Validação
// ---------------------------------------------------------------------------

const MAX_FULL_NAME = 160;
const MAX_OM_NAME = 180;
const MAX_RANK = 60;
const MAX_BRANCH = 80;
const MAX_SOURCE = 200;
const MAX_SOURCE_URL = 500;
const MAX_NOTES = 500;

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function daysInMonth(month: number, year: number): number {
  // Ano desconhecido (0): usa 2024 (bissexto) para não rejeitar 29/02.
  const y = year > 0 ? year : 2024;
  return new Date(y, month, 0).getDate();
}

export function validateCommanderInput(
  raw: unknown
): { ok: true; input: CommanderResearchInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Comandante inválido: esperado um objeto.' };
  }
  const body = raw as Record<string, unknown>;

  const fullName = asTrimmedString(body.fullName);
  if (!fullName || fullName.length > MAX_FULL_NAME) {
    return {
      ok: false,
      error: `Nome completo obrigatório (1-${MAX_FULL_NAME} caracteres).`,
    };
  }

  const omName = asTrimmedString(body.omName);
  if (!omName || omName.length > MAX_OM_NAME) {
    return {
      ok: false,
      error: `OM obrigatória (1-${MAX_OM_NAME} caracteres).`,
    };
  }

  const rank = asTrimmedString(body.rank);
  if (rank.length > MAX_RANK) {
    return { ok: false, error: `Posto inválido (máximo ${MAX_RANK} caracteres).` };
  }

  const branch = asTrimmedString(body.branch);
  if (branch.length > MAX_BRANCH) {
    return { ok: false, error: `Arma/quadro inválido (máximo ${MAX_BRANCH} caracteres).` };
  }

  // Dia e mês são obrigatórios e válidos: sem data confiável, o item é
  // rejeitado. Nunca completar com 0, nunca "adivinhar" a data.
  const birthDay = Number(body.birthDay);
  const birthMonth = Number(body.birthMonth);
  if (!Number.isInteger(birthDay) || birthDay < 1 || birthDay > 31) {
    return {
      ok: false,
      error: `Data de aniversário incompleta para ${fullName} (${omName}): dia inválido. Sem dia confiável, o registro não é gravado.`,
    };
  }
  if (!Number.isInteger(birthMonth) || birthMonth < 1 || birthMonth > 12) {
    return {
      ok: false,
      error: `Data de aniversário incompleta para ${fullName} (${omName}): mês inválido. Sem mês confiável, o registro não é gravado.`,
    };
  }

  const birthYear = body.birthYear === undefined || body.birthYear === null ? 0 : Number(body.birthYear);
  if (!Number.isInteger(birthYear) || (birthYear !== 0 && (birthYear < 1900 || birthYear > 2100))) {
    return {
      ok: false,
      error: `Ano de nascimento inválido para ${fullName}: use 0 quando desconhecido.`,
    };
  }

  if (birthDay > daysInMonth(birthMonth, birthYear)) {
    return {
      ok: false,
      error: `Data de aniversário inválida para ${fullName}: ${birthDay}/${birthMonth} não existe.`,
    };
  }

  const source = asTrimmedString(body.source);
  if (!source || source.length > MAX_SOURCE) {
    return {
      ok: false,
      error: `Fonte obrigatória para ${fullName} (1-${MAX_SOURCE} caracteres).`,
    };
  }

  let sourceUrl: string | undefined;
  if (body.sourceUrl !== undefined && body.sourceUrl !== null && body.sourceUrl !== '') {
    const url = asTrimmedString(body.sourceUrl);
    if (!url.startsWith('https://') || url.length > MAX_SOURCE_URL) {
      return {
        ok: false,
        error: `URL da fonte inválida para ${fullName}: use https com no máximo ${MAX_SOURCE_URL} caracteres.`,
      };
    }
    sourceUrl = url;
  }

  let confidence: CommanderConfidence = 'media';
  if (body.confidence !== undefined && body.confidence !== null && body.confidence !== '') {
    if (
      typeof body.confidence !== 'string' ||
      !COMMANDER_CONFIDENCES.includes(body.confidence as CommanderConfidence)
    ) {
      return {
        ok: false,
        error: `Confiança inválida para ${fullName}: use alta, media ou baixa.`,
      };
    }
    confidence = body.confidence as CommanderConfidence;
  }

  let notes: string | undefined;
  if (body.notes !== undefined && body.notes !== null && body.notes !== '') {
    const n = asTrimmedString(body.notes);
    if (n.length > MAX_NOTES) {
      return { ok: false, error: `Observação inválida para ${fullName} (máximo ${MAX_NOTES} caracteres).` };
    }
    notes = n;
  }

  return {
    ok: true,
    input: {
      fullName,
      rank,
      branch,
      birthDay,
      birthMonth,
      birthYear,
      omName,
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

const COMPARED_FIELDS = [
  'fullName',
  'rank',
  'branch',
  'birthDay',
  'birthMonth',
  'birthYear',
  'omName',
  'source',
  'sourceUrl',
  'confidence',
] as const;

function diffCommanderFields(
  candidate: CommanderResearchInput,
  existing: CommanderRecord
): string[] {
  const changed: string[] = [];
  for (const field of COMPARED_FIELDS) {
    if (field === 'fullName' || field === 'omName') {
      if (normalizeCompareKey(candidate[field]) !== normalizeCompareKey(existing[field])) {
        changed.push(field);
      }
    } else if (field === 'source' || field === 'sourceUrl' || field === 'confidence') {
      const cand = normalizeOptionalText(
        field === 'confidence' ? candidate.confidence || 'media' : candidate[field]
      );
      const ex = normalizeOptionalText(
        field === 'confidence' ? existing.confidence || '' : existing[field]
      );
      // Registro antigo sem fonte/confiança sempre diverge quando o
      // candidato traz a informação: é uma atualização válida.
      if (field === 'confidence' && !existing.confidence) {
        if (cand) changed.push(field);
      } else if (cand !== ex) {
        changed.push(field);
      }
    } else if (candidate[field] !== existing[field]) {
      changed.push(field);
    }
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Comparação (não grava nada — roda no lado do Muse)
// ---------------------------------------------------------------------------

export function compareCommanders(
  existing: CommanderRecord[],
  candidates: CommanderResearchInput[]
): CompareResult {
  const items: CompareItem[] = [];
  const summary = { new: 0, update: 0, unchanged: 0, duplicate: 0 };
  const seenOmInBatch = new Set<string>();

  for (const candidate of candidates) {
    const candOmKey = normalizeCompareKey(candidate.omName);

    if (candOmKey && seenOmInBatch.has(candOmKey)) {
      items.push({
        candidate,
        action: 'duplicate',
        reason: `OM ${candidate.omName} repetida neste lote: apenas o primeiro item será considerado.`,
      });
      summary.duplicate++;
      continue;
    }
    if (candOmKey) seenOmInBatch.add(candOmKey);

    const dup = findDuplicateCommander(candidate, existing);
    if (!dup) {
      items.push({
        candidate,
        action: 'new',
        reason: 'Comandante e OM ainda não cadastrados.',
      });
      summary.new++;
      continue;
    }

    const sameOm =
      normalizeCompareKey(dup.commander.omName) === candOmKey;

    if (!sameOm) {
      // Mesmo nome (ou nome semelhante) em OUTRA OM: transferência ou
      // homônimo. Só um humano decide — nunca vira criação automática.
      items.push({
        candidate,
        action: 'duplicate',
        existingId: dup.commander.id,
        existing: dup.commander,
        reason: `${dup.reason}. OM diferente da cadastrada — revisar manualmente antes de decidir.`,
      });
      summary.duplicate++;
      continue;
    }

    const changedFields = diffCommanderFields(candidate, dup.commander);
    if (changedFields.length === 0) {
      items.push({
        candidate,
        action: 'unchanged',
        existingId: dup.commander.id,
        existing: dup.commander,
        reason: 'Registro idêntico ao existente.',
      });
      summary.unchanged++;
    } else {
      items.push({
        candidate,
        action: 'update',
        existingId: dup.commander.id,
        existing: dup.commander,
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

function toCommanderRecord(id: string, data: Record<string, unknown>): CommanderRecord {
  const confidence =
    typeof data.confidence === 'string' &&
    COMMANDER_CONFIDENCES.includes(data.confidence as CommanderConfidence)
      ? (data.confidence as CommanderConfidence)
      : undefined;
  return {
    id,
    fullName: typeof data.fullName === 'string' ? data.fullName : '',
    rank: typeof data.rank === 'string' ? data.rank : '',
    branch: typeof data.branch === 'string' ? data.branch : '',
    birthDay: typeof data.birthDay === 'number' ? data.birthDay : 0,
    birthMonth: typeof data.birthMonth === 'number' ? data.birthMonth : 0,
    birthYear: typeof data.birthYear === 'number' ? data.birthYear : 0,
    omName: typeof data.omName === 'string' ? data.omName : '',
    customCardConfigJson: typeof data.customCardConfigJson === 'string' ? data.customCardConfigJson : '',
    agendaEventId: typeof data.agendaEventId === 'string' ? data.agendaEventId : '',
    agendaCardAttachmentId:
      typeof data.agendaCardAttachmentId === 'string' ? data.agendaCardAttachmentId : '',
    sectionScope: 'comsoc',
    createdByUid: typeof data.createdByUid === 'string' ? data.createdByUid : '',
    createdByName: typeof data.createdByName === 'string' ? data.createdByName : '',
    updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : '',
    updatedByName: typeof data.updatedByName === 'string' ? data.updatedByName : '',
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    ...(typeof data.source === 'string' && data.source ? { source: data.source } : {}),
    ...(typeof data.sourceUrl === 'string' && data.sourceUrl ? { sourceUrl: data.sourceUrl } : {}),
    ...(confidence ? { confidence } : {}),
    verifiedAt: timestampToIso(data.verifiedAt),
    ...(typeof data.updatedVia === 'string' && data.updatedVia ? { updatedVia: data.updatedVia } : {}),
  };
}

export async function listCommanders(options?: { month?: number }): Promise<CommanderRecord[]> {
  const db = getFirestoreDb();
  const snapshot = await db
    .collection(COMMANDERS_COLLECTION)
    .where('sectionScope', '==', 'comsoc')
    .get();

  let records = snapshot.docs.map((doc) => toCommanderRecord(doc.id, doc.data()));

  if (options?.month !== undefined) {
    records = records.filter((r) => r.birthMonth === options.month);
  }

  records.sort(
    (a, b) =>
      a.birthMonth - b.birthMonth ||
      a.birthDay - b.birthDay ||
      a.omName.localeCompare(b.omName, 'pt-BR')
  );
  return records;
}

// ---------------------------------------------------------------------------
// Aplicação (grava SOMENTE os itens enviados — a aprovação é externa)
// ---------------------------------------------------------------------------

function generateCommanderId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 10);
  return `cmd_${ts}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function applyCommanders(options: {
  items: ApplyItemInput[];
  actorName?: string;
}): Promise<ApplyResult> {
  const db = getFirestoreDb();
  const actorName = (options.actorName || '').trim() || CONNECTOR_NAME;
  const result: ApplyResult = { created: 0, updated: 0, skipped: 0, errors: [], results: [] };

  // Foto atual da coleção para revalidar duplicados antes de criar.
  const current = await listCommanders();
  const knownById = new Map(current.map((c) => [c.id, c]));

  for (const item of options.items) {
    const label = `${item?.candidate?.omName || item?.candidate?.fullName || 'item'}`;
    const validation = validateCommanderInput(item?.candidate);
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
        // estava desatualizada ou outro item deste lote já criou a OM.
        const dup = findDuplicateCommander(candidate, [
          ...current,
          ...result.results
            .map((r) => knownById.get(r.id))
            .filter((c): c is CommanderRecord => Boolean(c)),
        ]);
        if (dup) {
          result.skipped++;
          result.errors.push(
            `${label}: duplicado detectado na revalidação (${dup.reason}). Nada foi criado.`
          );
          continue;
        }

        let id = generateCommanderId();
        // Colisão de id é improvável, mas nunca sobrescrever um documento.
        while ((await db.collection(COMMANDERS_COLLECTION).doc(id).get()).exists) {
          id = generateCommanderId();
        }

        const docData = {
          id,
          fullName: candidate.fullName,
          rank: candidate.rank,
          branch: candidate.branch,
          birthDay: candidate.birthDay,
          birthMonth: candidate.birthMonth,
          birthYear: candidate.birthYear,
          omName: candidate.omName,
          customCardConfigJson: '',
          agendaEventId: '',
          agendaCardAttachmentId: '',
          sectionScope: 'comsoc' as const,
          createdByUid: CONNECTOR_UID,
          createdByName: CONNECTOR_NAME,
          updatedByUid: CONNECTOR_UID,
          updatedByName: CONNECTOR_NAME,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          source: candidate.source,
          ...(candidate.sourceUrl ? { sourceUrl: candidate.sourceUrl } : {}),
          confidence: candidate.confidence || 'media',
          verifiedAt: FieldValue.serverTimestamp(),
          updatedVia: COMMANDER_UPDATED_VIA,
        };
        await db.collection(COMMANDERS_COLLECTION).doc(id).set(docData);
        const saved = await db.collection(COMMANDERS_COLLECTION).doc(id).get();
        const record = toCommanderRecord(id, saved.data() || {});
        knownById.set(id, record);
        current.push(record);
        result.created++;
        result.results.push({ id, action: 'created', omName: candidate.omName, fullName: candidate.fullName });
      } else {
        // update
        if (!item.existingId) {
          result.skipped++;
          result.errors.push(`${label}: atualização sem existingId.`);
          continue;
        }
        const docRef = db.collection(COMMANDERS_COLLECTION).doc(item.existingId);
        const existingDoc = await docRef.get();
        if (!existingDoc.exists) {
          result.skipped++;
          result.errors.push(`${label}: registro ${item.existingId} não encontrado.`);
          continue;
        }
        // Preserva id, sectionScope, createdBy*, createdAt,
        // customCardConfigJson, agendaEventId e agendaCardAttachmentId.
        await docRef.update({
          fullName: candidate.fullName,
          rank: candidate.rank,
          branch: candidate.branch,
          birthDay: candidate.birthDay,
          birthMonth: candidate.birthMonth,
          birthYear: candidate.birthYear,
          omName: candidate.omName,
          updatedByUid: CONNECTOR_UID,
          updatedByName: actorName,
          updatedAt: FieldValue.serverTimestamp(),
          source: candidate.source,
          ...(candidate.sourceUrl ? { sourceUrl: candidate.sourceUrl } : {}),
          confidence: candidate.confidence || 'media',
          verifiedAt: FieldValue.serverTimestamp(),
          updatedVia: COMMANDER_UPDATED_VIA,
        });
        const saved = await docRef.get();
        const record = toCommanderRecord(item.existingId, saved.data() || {});
        knownById.set(record.id, record);
        result.updated++;
        result.results.push({ id: record.id, action: 'updated', omName: candidate.omName, fullName: candidate.fullName });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro desconhecido';
      result.skipped++;
      result.errors.push(`${label}: falha ao gravar — ${message}`);
    }
  }

  return result;
}
