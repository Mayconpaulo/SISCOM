/**
 * Acesso server-side ao Firestore via Firebase Admin SDK.
 *
 * Usado apenas pelas rotas da API de Comandantes (/api/commanders/*), que são
 * autenticadas por chave de API própria do conector (ver commanderApiAuth.ts)
 * e não por sessão de usuário do Firebase. O Admin SDK ignora as regras do
 * Firestore, por isso o acesso fica restrito a essas rotas e a coleção
 * `om_commanders`.
 *
 * Configuração (variáveis de ambiente na Vercel — NUNCA commitar valores):
 * - FIREBASE_SERVICE_ACCOUNT_JSON: conteúdo do JSON da conta de serviço do
 *   Firebase (JSON puro ou base64 do JSON). A conta deve ter o papel mínimo
 *   necessário no projeto (ex.: Cloud Datastore User) e acesso apenas ao
 *   Firestore do projeto do SISCOM.
 * - O projeto e o banco de dados são fixos (mesmos do firebase-applet-config.json):
 *   projectId "controle-financeiro-a58e5" e databaseId
 *   "ai-studio-siscom-5312115e-5252-403b-89e6-5477432be333" (banco NÃO-padrão).
 *   O Admin SDK precisa receber esse databaseId explicitamente, senão ele
 *   aponta para o banco "(default)" e não encontra os dados.
 *
 * O conteúdo da credencial nunca é logado.
 */

import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

export const FIREBASE_PROJECT_ID = 'controle-financeiro-a58e5';
export const FIRESTORE_DATABASE_ID =
  'ai-studio-siscom-5312115e-5252-403b-89e6-5477432be333';

const SERVICE_ACCOUNT_ENV = 'FIREBASE_SERVICE_ACCOUNT_JSON';

export class ServiceAccountNotConfiguredError extends Error {
  constructor() {
    super(
      'Conta de serviço do Firebase não configurada no servidor. ' +
        `Configure a variável ${SERVICE_ACCOUNT_ENV} na Vercel com o JSON da conta de serviço.`
    );
    this.name = 'ServiceAccountNotConfiguredError';
  }
}

export function isServiceAccountNotConfiguredError(err: unknown): boolean {
  return err instanceof ServiceAccountNotConfiguredError;
}

interface ServiceAccountJson {
  project_id?: unknown;
  private_key?: unknown;
  client_email?: unknown;
}

function parseServiceAccountJson(raw: string): ServiceAccountJson {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ServiceAccountNotConfiguredError();
  }
  // Aceita JSON puro ou o mesmo JSON codificado em base64 (útil para
  // variáveis de ambiente que não aceitam quebras de linha literais).
  const jsonText = trimmed.startsWith('{')
    ? trimmed
    : Buffer.from(trimmed, 'base64').toString('utf-8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText) as unknown;
  } catch {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT_JSON inválida: o conteúdo não é um JSON válido.'
    );
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT_JSON inválida: o conteúdo não é um objeto JSON.'
    );
  }
  const account = parsed as ServiceAccountJson;
  if (
    typeof account.project_id !== 'string' ||
    typeof account.private_key !== 'string' ||
    typeof account.client_email !== 'string' ||
    !account.project_id.trim() ||
    !account.private_key.trim() ||
    !account.client_email.trim()
  ) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT_JSON inválida: faltam project_id, private_key ou client_email.'
    );
  }
  return account;
}

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;

export function getFirestoreDb(): Firestore {
  if (cachedDb) return cachedDb;

  const raw = process.env[SERVICE_ACCOUNT_ENV]?.trim();
  if (!raw) {
    throw new ServiceAccountNotConfiguredError();
  }
  const account = parseServiceAccountJson(raw);

  if (account.project_id !== FIREBASE_PROJECT_ID) {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT_JSON inválida: project_id diferente do projeto do SISCOM.'
    );
  }

  if (!cachedApp) {
    const existing = getApps().find((app) => app.name === 'siscom-commanders');
    cachedApp =
      existing ||
      initializeApp(
        {
          credential: cert({
            projectId: account.project_id as string,
            privateKey: (account.private_key as string).replace(/\\n/g, '\n'),
            clientEmail: account.client_email as string,
          }),
          projectId: FIREBASE_PROJECT_ID,
        },
        'siscom-commanders'
      );
  }

  // O segundo argumento é o databaseId. Sem ele, o Admin SDK usaria o banco
  // "(default)" e não encontraria a coleção om_commanders.
  cachedDb = getFirestore(cachedApp, FIRESTORE_DATABASE_ID);
  return cachedDb;
}
