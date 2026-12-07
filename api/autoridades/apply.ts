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
  applyAutoridades,
  isServiceAccountNotConfiguredError,
  type ApplyItemInput,
} from '../../server/autoridadeApi.js';

const MAX_ITEMS = 100;

/**
 * POST /api/autoridades/apply
 * Grava SOMENTE os itens enviados — que devem ser os aprovados pelo usuário
 * a partir do preview. Itens 'duplicate'/'unchanged' não são aceitos aqui.
 * Se o Firestore ainda não foi inicializado, o apply grava a linha de base
 * completa (96 padrões do Maycon + itens aprovados) e marca
 * autoridades_config/main.initialized = true; depois disso, grava só os
 * itens aprovados.
 *
 * POLÍTICA DE ESCRITA — "mostra antes de mudar" (decisão do Maycon,
 * 07/12/2026): este endpoint NUNCA é chamado por conta própria. O fluxo é
 * sempre detectar a mudança por fonte oficial → avisar no chat ("fulano
 * mudou, posso alterar lá?") → só aplicar depois da aprovação explícita
 * dele. O endpoint existe para gravar os itens APROVADOS, e só eles.
 *
 * Autenticação: cabeçalho X-Siscom-Api-Key (a mesma chave da API de
 * Comandantes — ver server/commanderApiAuth.ts).
 * Corpo: { "items": [{ "candidate": AutoridadeResearchInput, "action": "new"|"update", "existingId"?: string }], "actorName"?: string }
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
    const result = await applyAutoridades({ items, actorName });
    sendJson(res, 200, result);
  } catch (err) {
    if (isServiceAccountNotConfiguredError(err)) {
      sendJson(res, 503, { error: err instanceof Error ? err.message : 'Conta de serviço não configurada.' });
      return;
    }
    console.error('[Autoridades Apply Error]', err instanceof Error ? err.message : err);
    sendJson(res, 500, { error: 'Não foi possível gravar as autoridades no momento.' });
  }
}
