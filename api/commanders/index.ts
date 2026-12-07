import {
  checkCommanderApiRateLimit,
  verifyCommanderApiKey,
} from '../../server/commanderApiAuth.js';
import {
  getClientIpFromRequest,
  sendJson,
  type ServerlessRequest,
  type ServerlessResponse,
} from '../../server/biApiCore.js';
import { isServiceAccountNotConfiguredError, listCommanders } from '../../server/commanderApi.js';

/**
 * GET /api/commanders?month=1-12
 * Lista os comandantes de OM cadastrados no SISCOM (sectionScope comsoc),
 * ordenados por mês/dia de aniversário e OM.
 * Autenticação: cabeçalho X-Siscom-Api-Key.
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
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

  let month: number | undefined;
  const rawMonth =
    req.query?.month ??
    (req.url ? new URL(req.url, 'http://localhost').searchParams.get('month') : null);
  if (rawMonth !== undefined && rawMonth !== null && rawMonth !== '') {
    const parsed = Number(Array.isArray(rawMonth) ? rawMonth[0] : rawMonth);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) {
      sendJson(res, 400, { error: 'Parâmetro month inválido: use um mês de 1 a 12.' });
      return;
    }
    month = parsed;
  }

  try {
    const commanders = await listCommanders(month !== undefined ? { month } : undefined);
    sendJson(res, 200, { commanders, total: commanders.length });
  } catch (err) {
    if (isServiceAccountNotConfiguredError(err)) {
      sendJson(res, 503, { error: err instanceof Error ? err.message : 'Conta de serviço não configurada.' });
      return;
    }
    console.error('[Commanders List Error]', err instanceof Error ? err.message : err);
    sendJson(res, 500, { error: 'Não foi possível listar os comandantes no momento.' });
  }
}
