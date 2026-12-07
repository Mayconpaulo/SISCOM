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
  applyCommanders,
  isServiceAccountNotConfiguredError,
  type ApplyItemInput,
} from '../../server/commanderApi.js';

const MAX_ITEMS = 100;

/**
 * POST /api/commanders/apply
 * Grava SOMENTE os itens enviados — que devem ser os aprovados pelo usuário
 * a partir do preview. Itens 'duplicate'/'unchanged' não são aceitos aqui.
 * Autenticação: cabeçalho X-Siscom-Api-Key.
 * Corpo: { "items": [{ "candidate": CommanderResearchInput, "action": "new"|"update", "existingId"?: string }], "actorName"?: string }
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

  if (!Array.isArray(body.items) || body.items.length === 0) {
    sendJson(res, 400, { error: 'Envie uma lista não vazia em "items".' });
    return;
  }
  if (body.items.length > MAX_ITEMS) {
    sendJson(res, 400, { error: `Envie no máximo ${MAX_ITEMS} itens por vez.` });
    return;
  }

  const items = body.items as ApplyItemInput[];
  const actorName = typeof body.actorName === 'string' ? body.actorName : undefined;

  try {
    const result = await applyCommanders({ items, actorName });
    sendJson(res, 200, result);
  } catch (err) {
    if (isServiceAccountNotConfiguredError(err)) {
      sendJson(res, 503, { error: err instanceof Error ? err.message : 'Conta de serviço não configurada.' });
      return;
    }
    console.error('[Commanders Apply Error]', err instanceof Error ? err.message : err);
    sendJson(res, 500, { error: 'Não foi possível gravar os comandantes no momento.' });
  }
}
