import {
  checkCommanderApiRateLimit,
  verifyCommanderApiKey,
} from '../../server/commanderApiAuth.js';
import {
  getClientIpFromRequest,
  readJsonBody,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../../server/biApiCore.js';
import {
  compareAutoridades,
  isServiceAccountNotConfiguredError,
  listAutoridades,
  validateAutoridadeInput,
  type CompareItem,
} from '../../server/autoridadeApi.js';

const MAX_CANDIDATES = 100;

/**
 * POST /api/autoridades/preview
 * Compara candidatos pesquisados em fontes oficiais com os registros atuais
 * do SISCOM e devolve a classificação (new/update/unchanged/duplicate).
 * NÃO grava nada — a gravação só acontece no /apply, com os itens aprovados.
 * Autenticação: cabeçalho X-Siscom-Api-Key (a mesma chave da API de
 * Comandantes — ver server/commanderApiAuth.ts).
 * Corpo: { "autoridades": [AutoridadeResearchInput, ...] } (máx. 100).
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, { error: 'Método não permitido.' });
    return;
  }

  const authResult = verifyCommanderApiKey(req.headers['x-siscom-api-key']);
  if (!authResult.ok) {
    sendJson(res, authResult.status, { error: authResult.error });
    return;
  }

  const rateResult = checkCommanderApiRateLimit(getClientIpFromRequest(req));
  if (!rateResult.ok) {
    sendJson(res, rateResult.status, { error: rateResult.error });
    return;
  }

  const bodyResult = await readJsonBody(req, 512_000);
  if (!bodyResult.ok) {
    sendJson(res, bodyResult.status, { error: bodyResult.error });
    return;
  }

  const body = (bodyResult.body && typeof bodyResult.body === 'object'
    ? bodyResult.body
    : {}) as Record<string, unknown>;

  if (!Array.isArray(body.autoridades) || body.autoridades.length === 0) {
    sendJson(res, 400, { error: 'Envie uma lista não vazia em "autoridades".' });
    return;
  }
  if (body.autoridades.length > MAX_CANDIDATES) {
    sendJson(res, 400, { error: `Envie no máximo ${MAX_CANDIDATES} autoridades por vez.` });
    return;
  }

  const errors: Array<{ index: number; error: string }> = [];
  const valid: Parameters<typeof compareAutoridades>[1] = [];
  body.autoridades.forEach((raw: unknown, index: number) => {
    const validation = validateAutoridadeInput(raw);
    if (!validation.ok) {
      errors.push({ index, error: validation.error });
      return;
    }
    valid.push(validation.input);
  });

  try {
    const existing = await listAutoridades();
    const compared = compareAutoridades(existing.entries, valid);
    const items: CompareItem[] = compared.items;
    sendJson(res, 200, { summary: compared.summary, items, errors });
  } catch (err) {
    if (isServiceAccountNotConfiguredError(err)) {
      sendJson(res, 503, { error: err instanceof Error ? err.message : 'Conta de serviço não configurada.' });
      return;
    }
    console.error('[Autoridades Preview Error]', err instanceof Error ? err.message : err);
    sendJson(res, 500, { error: 'Não foi possível comparar as autoridades no momento.' });
  }
}
