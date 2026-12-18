import fs from 'fs';
import os from 'os';
import path from 'path';
import * as webpush from 'web-push';

export interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface SyncedEfetivoCheckinConfig {
  enabled: boolean;
  memberId: string;
  memberLabel: string;
  targetHour: number; // default 6
  targetMinute: number; // default 30
  alreadyUpdatedDates: string[]; // YYYY-MM-DD dates already updated or covered by Baixado/Férias
}

interface StoredUserPushRecord {
  uid: string;
  subscriptions: PushSubscriptionPayload[];
  efetivoCheckin?: SyncedEfetivoCheckinConfig;
  notifiedMap: Record<string, number>;
  tzOffsetMinutes: number; // JS getTimezoneOffset() value (e.g., 180 for America/Sao_Paulo UTC-3)
  updatedAt: number;
}

interface PushStateSnapshot {
  users: Record<string, StoredUserPushRecord>;
}

const MAX_SUBSCRIPTIONS_PER_USER = 20;
const MAX_NOTIFIED_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const REDIS_STATE_KEY = 'siscom:push:state:v1';
const LOCAL_STATE_FILE = path.join(os.tmpdir(), 'siscom-push-state-v1.json');

let vapidConfiguredForKeys = '';
let inMemoryState: PushStateSnapshot | null = null;

function getVapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:siscom@exercito.local').trim();
  if (!publicKey || !privateKey) {
    return null;
  }
  return { publicKey, privateKey, subject };
}

function ensureWebPushConfigured(): boolean {
  const cfg = getVapidConfig();
  if (!cfg) return false;
  const sig = `${cfg.publicKey}:${cfg.subject}`;
  if (vapidConfiguredForKeys !== sig) {
    try {
      webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);
      vapidConfiguredForKeys = sig;
    } catch (err) {
      console.error('[Push] Invalid VAPID configuration:', err instanceof Error ? err.message : err);
      return false;
    }
  }
  return true;
}

export function getPublicPushConfig(): { pushConfigured: boolean; publicKey: string } {
  const cfg = getVapidConfig();
  if (!cfg || !ensureWebPushConfigured()) {
    return { pushConfigured: false, publicKey: '' };
  }
  return { pushConfigured: true, publicKey: cfg.publicKey };
}

function getRedisRestConfig(): { url: string; token: string } | null {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ''
  ).trim();
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ''
  ).trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

async function loadPushState(): Promise<PushStateSnapshot> {
  const redis = getRedisRestConfig();
  if (redis) {
    try {
      const resp = await fetch(`${redis.url}/get/${encodeURIComponent(REDIS_STATE_KEY)}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
      });
      if (resp.ok) {
        const json = (await resp.json()) as { result?: string | null };
        if (typeof json.result === 'string' && json.result) {
          const parsed = JSON.parse(json.result) as PushStateSnapshot;
          if (parsed && parsed.users && typeof parsed.users === 'object') {
            inMemoryState = parsed;
            return parsed;
          }
        }
        return { users: {} };
      }
    } catch (err) {
      console.error('[Push] Redis read failed, using fallback:', err instanceof Error ? err.message : err);
    }
  }

  if (inMemoryState) return inMemoryState;

  try {
    if (fs.existsSync(LOCAL_STATE_FILE)) {
      const raw = fs.readFileSync(LOCAL_STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PushStateSnapshot;
      if (parsed && parsed.users && typeof parsed.users === 'object') {
        inMemoryState = parsed;
        return parsed;
      }
    }
  } catch {
    // Ignore corrupt local state
  }

  inMemoryState = { users: {} };
  return inMemoryState;
}

async function savePushState(state: PushStateSnapshot): Promise<void> {
  inMemoryState = state;

  const redis = getRedisRestConfig();
  if (redis) {
    try {
      await fetch(`${redis.url}/set/${encodeURIComponent(REDIS_STATE_KEY)}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(JSON.stringify(state)),
      });
      return;
    } catch (err) {
      console.error('[Push] Redis write failed:', err instanceof Error ? err.message : err);
    }
  }

  try {
    fs.writeFileSync(LOCAL_STATE_FILE, JSON.stringify(state), { mode: 0o600 });
  } catch {
    // Ephemeral filesystem or read-only environment
  }
}

/**
 * Strictly validates that a Web Push subscription endpoint is a safe public HTTPS push service URL.
 * Blocks non-HTTPS protocols, credentials in URL, loopback, and private/link-local IP ranges.
 */
export function validatePushSubscription(raw: unknown): PushSubscriptionPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.endpoint !== 'string') return null;
  const endpoint = obj.endpoint.trim();
  if (endpoint.length < 16 || endpoint.length > 2048) return null;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(endpoint);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'https:') return null;
  if (parsedUrl.username || parsedUrl.password) return null;

  const host = parsedUrl.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '::1' ||
    host.startsWith('[') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
    /^0\./.test(host)
  ) {
    return null;
  }

  const keys = obj.keys as Record<string, unknown> | undefined;
  if (!keys || typeof keys !== 'object') return null;
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : '';
  if (p256dh.length < 20 || p256dh.length > 512 || auth.length < 8 || auth.length > 256) {
    return null;
  }

  return {
    endpoint,
    expirationTime: typeof obj.expirationTime === 'number' ? obj.expirationTime : null,
    keys: { p256dh, auth },
  };
}

function sanitizeEfetivoCheckin(raw: unknown): SyncedEfetivoCheckinConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const enabled = Boolean(obj.enabled);
  const memberId = typeof obj.memberId === 'string' ? obj.memberId.trim().slice(0, 64) : '';
  const memberLabel = typeof obj.memberLabel === 'string' ? obj.memberLabel.trim().slice(0, 120) : '';
  const targetHour =
    typeof obj.targetHour === 'number' && Number.isFinite(obj.targetHour)
      ? Math.min(23, Math.max(0, Math.round(obj.targetHour)))
      : 6;
  const targetMinute =
    typeof obj.targetMinute === 'number' && Number.isFinite(obj.targetMinute)
      ? Math.min(59, Math.max(0, Math.round(obj.targetMinute)))
      : 30;
  const alreadyUpdatedDates: string[] = [];
  if (Array.isArray(obj.alreadyUpdatedDates)) {
    for (const d of obj.alreadyUpdatedDates.slice(0, 65)) {
      if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) {
        alreadyUpdatedDates.push(d.trim());
      }
    }
  }
  return {
    enabled: enabled && Boolean(memberId),
    memberId,
    memberLabel,
    targetHour,
    targetMinute,
    alreadyUpdatedDates,
  };
}

export async function syncUserPushState(params: {
  uid: string;
  subscription?: unknown;
  removeEndpoint?: string;
  efetivoCheckin?: unknown;
  tzOffsetMinutes?: unknown;
  notifiedKeys?: unknown;
}): Promise<{ ok: true; subscriptionCount: number; efetivoEnabled: boolean; pushConfigured: boolean }> {
  const state = await loadPushState();
  const existing: StoredUserPushRecord = state.users[params.uid] || {
    uid: params.uid,
    subscriptions: [],
    notifiedMap: {},
    tzOffsetMinutes: 180, // Default America/Sao_Paulo (UTC-3)
    updatedAt: Date.now(),
  };

  let subs = [...existing.subscriptions];

  if (typeof params.removeEndpoint === 'string' && params.removeEndpoint.trim()) {
    const target = params.removeEndpoint.trim();
    subs = subs.filter((s) => s.endpoint !== target);
  }

  if (params.subscription !== undefined && params.subscription !== null) {
    const validSub = validatePushSubscription(params.subscription);
    if (validSub) {
      subs = [validSub, ...subs.filter((s) => s.endpoint !== validSub.endpoint)].slice(
        0,
        MAX_SUBSCRIPTIONS_PER_USER
      );
    }
  }

  const efetivoCheckin =
    params.efetivoCheckin !== undefined
      ? sanitizeEfetivoCheckin(params.efetivoCheckin)
      : existing.efetivoCheckin;

  const tzOffsetMinutes =
    typeof params.tzOffsetMinutes === 'number' &&
    Number.isFinite(params.tzOffsetMinutes) &&
    params.tzOffsetMinutes >= -840 &&
    params.tzOffsetMinutes <= 840
      ? Math.round(params.tzOffsetMinutes)
      : existing.tzOffsetMinutes;

  const nowMs = Date.now();
  const notifiedMap: Record<string, number> = {};
  for (const [k, ts] of Object.entries(existing.notifiedMap || {})) {
    if (typeof ts === 'number' && nowMs - ts < MAX_NOTIFIED_AGE_MS) {
      notifiedMap[k] = ts;
    }
  }
  if (Array.isArray(params.notifiedKeys)) {
    for (const rawKey of params.notifiedKeys.slice(0, 300)) {
      if (typeof rawKey === 'string' && rawKey.trim().length > 0 && rawKey.length <= 200) {
        notifiedMap[rawKey.trim()] = nowMs;
      }
    }
  }

  state.users[params.uid] = {
    uid: params.uid,
    subscriptions: subs,
    ...(efetivoCheckin ? { efetivoCheckin } : {}),
    notifiedMap,
    tzOffsetMinutes,
    updatedAt: nowMs,
  };

  await savePushState(state);

  return {
    ok: true,
    subscriptionCount: subs.length,
    efetivoEnabled: Boolean(efetivoCheckin?.enabled),
    pushConfigured: getPublicPushConfig().pushConfigured,
  };
}

function getLocalDatePartsForOffset(nowMs: number, tzOffsetMinutes: number): {
  dateKey: string;
  localMinutes: number;
} {
  // JS getTimezoneOffset() is positive west of UTC (e.g., 180 for UTC-3)
  const localMs = nowMs - tzOffsetMinutes * 60 * 1000;
  const local = new Date(localMs);
  const y = local.getUTCFullYear();
  const m = String(local.getUTCMonth() + 1).padStart(2, '0');
  const d = String(local.getUTCDate()).padStart(2, '0');
  return {
    dateKey: `${y}-${m}-${d}`,
    localMinutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  };
}

/**
 * Dispatches daily 06:30–07:00 Situação do Dia Web Push notifications to ALL logged-in
 * devices registered in the push store, every day, regardless of SISCOM role/permissions.
 */
export async function dispatchScheduledEfetivoPushes(): Promise<{
  checked: number;
  sent: number;
}> {
  if (!ensureWebPushConfigured()) {
    return { checked: 0, sent: 0 };
  }

  const state = await loadPushState();
  const users = Object.values(state.users);
  if (users.length === 0) {
    return { checked: 0, sent: 0 };
  }

  const nowMs = Date.now();
  let checked = 0;
  let sent = 0;
  let dirty = false;

  for (const user of users) {
    if (!Array.isArray(user.subscriptions) || user.subscriptions.length === 0) continue;
    const cfg = user.efetivoCheckin;
    if (!cfg || !cfg.enabled || !cfg.memberId) continue;

    checked++;
    const tzOffset = typeof user.tzOffsetMinutes === 'number' ? user.tzOffsetMinutes : 180;
    const { dateKey, localMinutes } = getLocalDatePartsForOffset(nowMs, tzOffset);
    const targetHour = typeof cfg?.targetHour === 'number' ? cfg.targetHour : 6;
    const targetMinute = typeof cfg?.targetMinute === 'number' ? cfg.targetMinute : 30;
    const targetMinutes = targetHour * 60 + targetMinute;

    // Daily window: every day between 06:30 (inclusive) and 07:00 (exclusive)
    if (localMinutes < targetMinutes || localMinutes >= 7 * 60) continue;

    const alreadyDates = Array.isArray(cfg?.alreadyUpdatedDates) ? cfg.alreadyUpdatedDates : [];
    if (alreadyDates.includes(dateKey)) continue;

    const milestoneKey = `efetivo-daily::${dateKey}`;
    if (user.notifiedMap && user.notifiedMap[milestoneKey]) continue;

    const label = typeof cfg?.memberLabel === 'string' ? cfg.memberLabel.trim() : '';
    const payload = JSON.stringify({
      title: 'Situação do Dia (06:30)',
      body: label
        ? `${label}, marque Pronto ou Dispensado direto aqui, Serviço para informar a escala, ou abra para Outros.`
        : 'Marque Pronto ou Dispensado direto aqui, Serviço para informar a escala, ou abra para Outros.',
      tag: `siscom-efetivo-daily-${dateKey}`,
      url: '/?openEfetivoCheckin=1',
      kind: 'efetivo',
    });

    const survivingSubs: PushSubscriptionPayload[] = [];
    let deliveredAny = false;

    for (const sub of user.subscriptions) {
      try {
        await webpush.sendNotification(sub, payload);
        survivingSubs.push(sub);
        deliveredAny = true;
        sent++;
      } catch (err) {
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        // Drop permanently expired/unsubscribed endpoints (404/410); keep transient failures
        if (statusCode !== 404 && statusCode !== 410) {
          survivingSubs.push(sub);
        } else {
          dirty = true;
        }
      }
    }

    if (survivingSubs.length !== user.subscriptions.length) {
      user.subscriptions = survivingSubs;
      dirty = true;
    }

    if (deliveredAny) {
      user.notifiedMap = { ...(user.notifiedMap || {}), [milestoneKey]: nowMs };
      user.updatedAt = nowMs;
      dirty = true;
    }
  }

  if (dirty) {
    await savePushState(state);
  }

  return { checked, sent };
}
