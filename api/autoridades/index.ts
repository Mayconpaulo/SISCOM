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
import {
  AUTORIDADE_CATEGORY_LABELS,
  isServiceAccountNotConfiguredError,
  listAutoridades,
  normalizeCategory,
} from '../../server/autoridadeApi.js';

/**
 * GET /api/autoridades[?category=...]
 * Lista as autoridades do SISCOM (coleções do Maycon:
 * `autoridades_config` + `autoridades_entries`), ordenadas por
 * categoria, order e nome — igual à tela. Enquanto o Firestore não foi
 * inicializado, devolve os 96 padrões do código (origem 'defaults').
 * Inclui os espelhos de comandantes de OM (cobertura por posto).
 * O parâmetro category aceita o rótulo da seção ou o slug antigo.
 * Autenticação: cabeçalho X-Siscom-Api-Key (a mesma chave da API de
 * Comandantes — ver server/commanderApiAuth.ts).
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

  let category: string | undefined;
  const rawCategory =
    req.query?.category ??
    (req.url ? new URL(req.url, 'http://localhost').searchParams.get('category') : null);
  if (rawCategory !== undefined && rawCategory !== null && rawCategory !== '') {
    const value = Array.isArray(rawCategory) ? rawCategory[0] : rawCategory;
    const normalized = normalizeCategory(value);
    if (normalized === null) {
      sendJson(res, 400, {
        error: `Parâmetro category inválido: use uma das seções (${AUTORIDADE_CATEGORY_LABELS.join(', ')}) ou o slug correspondente.`,
      });
      return;
    }
    category = normalized;
  }

  try {
    const list = await listAutoridades(
      category !== undefined ? { category } : undefined
    );
    sendJson(res, 200, {
      config: list.config,
      initialized: list.initialized,
      autoridades: list.entries,
      total: list.entries.length,
    });
  } catch (err) {
    if (isServiceAccountNotConfiguredError(err)) {
      sendJson(res, 503, { error: err instanceof Error ? err.message : 'Conta de serviço não configurada.' });
      return;
    }
    console.error('[Autoridades List Error]', err instanceof Error ? err.message : err);
    sendJson(res, 500, { error: 'Não foi possível listar as autoridades no momento.' });
  }
}
