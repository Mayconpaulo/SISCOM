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
  compareCommanders,
  isServiceAccountNotConfiguredError,
  listCommanders,
  validateCommanderInput,
  type CompareItem,
} from '../../server/commanderApi.js';

const MAX_CANDIDATES = 100;

/**
 * POST /api/commanders/preview
 * Compara candidatos pesquisados em fontes públicas com os registros atuais
 * do SISCOM e devolve a classificação (new/update/unchanged/duplicate).
 * NÃO grava nada — a gravação só acontece no /apply, com os itens aprovados.
 * Autenticação: cabeçalho X-Siscom-Api-Key.
 * Corpo: { "commanders": [CommanderResearchInput, ...] } (máx. 100).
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

  if (!Array.isArray(body.commanders) || body.commanders.length === 0) {
    sendJson(res, 400, { error: 'Envie uma lista não vazia em "commanders".' });
    return;
  }
  if (body.commanders.length > MAX_CANDIDATES) {
    sendJson(res, 400, { error: `Envie no máximo ${MAX_CANDIDATES} comandantes por vez.` });
    return;
  }

  const errors: Array<{ index: number; error: string }> = [];
  const valid: Parameters<typeof compareCommanders>[1] = [];
  body.commanders.forEach((raw: unknown, index: number) => {
    const validation = validateCommanderInput(raw);
    if (!validation.ok) {
      errors.push({ index, error: validation.error });
      return;
    }
    valid.push(validation.input);
  });

  try {
    const existing = await listCommanders();
    const compared = compareCommanders(existing, valid);
    const items: CompareItem[] = compared.items;
    sendJson(res, 200, { summary: compared.summary, items, errors });
  } catch (err) {
    if (isServiceAccountNotConfiguredError(err)) {
      sendJson(res, 503, { error: err instanceof Error ? err.message : 'Conta de serviço não configurada.' });
      return;
    }
    console.error('[Commanders Preview Error]', err instanceof Error ? err.message : err);
    sendJson(res, 500, { error: 'Não foi possível comparar os comandantes no momento.' });
  }
}
