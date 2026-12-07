/**
 * Autenticação da API de Comandantes por chave de API do conector.
 *
 * A API de Comandantes NÃO usa login/senha nem token Firebase: o token do
 * Firebase expira em ~1h e o conector (Muse) não faz login com credencial de
 * usuário. Em vez disso, o SISCOM valida o cabeçalho:
 *
 *   X-Siscom-Api-Key: <valor de SISCOM_API_KEY>
 *
 * Configuração (variável de ambiente na Vercel — NUNCA commitar o valor):
 * - SISCOM_API_KEY: chave longa e aleatória (ex.: gerada com
 *   `openssl rand -hex 32`). Sem ela configurada, todas as rotas de
 *   comandantes respondem 503.
 *
 * A comparação é timing-safe sobre o hash SHA-256 das chaves, para não
 * vazar informação pelo tempo de resposta nem pelo tamanho.
 */

import crypto from 'crypto';

const API_KEY_ENV = 'SISCOM_API_KEY';
const MIN_API_KEY_LENGTH = 16;

export type ApiKeyAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; error: string };

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf-8').digest();
}

/**
 * Valida o valor do cabeçalho X-Siscom-Api-Key.
 * Aceita string única ou array (usa o primeiro valor, como nos demais
 * verificadores de cabeçalho do projeto).
 */
export function verifyCommanderApiKey(
  headerValue: string | string[] | undefined
): ApiKeyAuthResult {
  const configuredKey = process.env[API_KEY_ENV]?.trim();
  if (!configuredKey || configuredKey.length < MIN_API_KEY_LENGTH) {
    return {
      ok: false,
      status: 503,
      error:
        'Chave da API de comandantes não configurada no servidor. ' +
        `Configure a variável ${API_KEY_ENV} na Vercel.`,
    };
  }

  const provided = Array.isArray(headerValue) ? headerValue[0] || '' : headerValue || '';
  const providedKey = provided.trim();
  if (!providedKey) {
    return {
      ok: false,
      status: 401,
      error: 'Chave de API ausente. Envie o cabeçalho X-Siscom-Api-Key.',
    };
  }

  // Comparação timing-safe sobre hashes de tamanho fixo (32 bytes).
  const matches = crypto.timingSafeEqual(sha256(configuredKey), sha256(providedKey));
  if (!matches) {
    return { ok: false, status: 401, error: 'Chave de API inválida.' };
  }
  return { ok: true };
}

// Rate limit leve por IP, no mesmo padrão de checkBiExtractRateLimit
// (biApiCore.ts): janela deslizante em memória. A API de comandantes é de
// uso baixo (pesquisa + aplicação após aprovação), então 60 req/min por IP
// é folgado e protege contra rajadas acidentais.
const commanderApiHits = new Map<string, number[]>();
const COMMANDER_API_WINDOW_MS = 60_000;
const COMMANDER_API_MAX_REQ = 60;

export function checkCommanderApiRateLimit(
  clientIp: string
): { ok: true } | { ok: false; status: 429; error: string } {
  const now = Date.now();
  const prev = commanderApiHits.get(clientIp) || [];
  const recent = prev.filter((ts) => now - ts < COMMANDER_API_WINDOW_MS);

  if (recent.length >= COMMANDER_API_MAX_REQ) {
    return {
      ok: false,
      status: 429,
      error: 'Muitas requisições seguidas. Tente novamente em instantes.',
    };
  }

  recent.push(now);
  commanderApiHits.set(clientIp, recent);

  if (commanderApiHits.size > 1000) {
    for (const [ip, hits] of commanderApiHits.entries()) {
      if (hits.every((ts) => now - ts >= COMMANDER_API_WINDOW_MS)) {
        commanderApiHits.delete(ip);
      }
    }
  }

  return { ok: true };
}
