import { EFETIVO_DAILY_NOTIFY_HOUR, EFETIVO_DAILY_NOTIFY_MINUTE } from './efetivoTypes';

const EFETIVO_LOCAL_NOTIFIED_PREFIX = 'siscom_efetivo_notified_0630_v1_';

export const SISCOM_NOTIFICATION_ICON = '/notification-icon-192x192.png';
export const SISCOM_NOTIFICATION_BADGE = '/notification-badge-96x96.png';

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';
export type BackgroundPushStatus = 'active' | 'sw-only' | 'inactive' | 'unsupported';
export type EfetivoQuickAction = 'pronto' | 'dispensado' | 'servico' | 'outros';

export interface NotificationActionButton {
  action: EfetivoQuickAction;
  title: string;
}

export const EFETIVO_NOTIFICATION_ACTIONS: ReadonlyArray<NotificationActionButton> = [
  { action: 'pronto', title: 'Pronto' },
  { action: 'dispensado', title: 'Dispensado' },
  { action: 'servico', title: 'Serviço' },
  { action: 'outros', title: 'Outros' },
];

type InteractiveNotificationOptions = NotificationOptions & {
  actions?: NotificationActionButton[];
  renotify?: boolean;
};

export interface EfetivoPushSchedulePayload {
  enabled: boolean;
  memberId: string;
  memberLabel: string;
  targetHour: number;
  targetMinute: number;
  alreadyUpdatedDates: string[];
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

let cachedPushConfigPromise: Promise<{ pushConfigured: boolean; publicKey: string }> | null = null;

async function fetchServerPushConfig(): Promise<{ pushConfigured: boolean; publicKey: string }> {
  if (!cachedPushConfigPromise) {
    cachedPushConfigPromise = fetch('/api/push/config', { cache: 'no-store' })
      .then(async (resp) => {
        if (!resp.ok) return { pushConfigured: false, publicKey: '' };
        const data = (await resp.json()) as { pushConfigured?: boolean; publicKey?: string };
        return {
          pushConfigured: Boolean(data.pushConfigured && data.publicKey),
          publicKey: typeof data.publicKey === 'string' ? data.publicKey : '',
        };
      })
      .catch(() => ({ pushConfigured: false, publicKey: '' }));
  }
  return cachedPushConfigPromise;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export function hasEfetivoNotifiedLocallyToday(uid: string, todayKey: string): boolean {
  try {
    return localStorage.getItem(`${EFETIVO_LOCAL_NOTIFIED_PREFIX}${uid}_${todayKey}`) === '1';
  } catch {
    return false;
  }
}

export function markEfetivoNotifiedLocallyToday(uid: string, todayKey: string): void {
  try {
    localStorage.setItem(`${EFETIVO_LOCAL_NOTIFIED_PREFIX}${uid}_${todayKey}`, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export async function syncEfetivoToServiceWorker(
  userId: string,
  payload: EfetivoPushSchedulePayload
): Promise<void> {
  const reg = await getReadyServiceWorkerRegistration();
  const target = reg?.active || navigator.serviceWorker?.controller;
  if (!target) return;

  try {
    target.postMessage({
      type: 'SISCOM_SYNC_EFETIVO',
      userId,
      efetivoCheckin: payload,
    });
  } catch {
    // ignore postMessage failures
  }
}

async function registerPeriodicEfetivoSync(reg: ServiceWorkerRegistration): Promise<void> {
  try {
    const periodicSync = (
      reg as ServiceWorkerRegistration & {
        periodicSync?: {
          register: (tag: string, options: { minInterval: number }) => Promise<void>;
        };
      }
    ).periodicSync;
    if (periodicSync && typeof periodicSync.register === 'function') {
      await periodicSync.register('siscom-efetivo-check', {
        minInterval: 60 * 60 * 1000,
      });
    }
  } catch {
    // Optional on installed Chromium PWAs
  }
}

export async function syncEfetivoDailyPush(params: {
  idToken: string;
  userId: string;
  payload: EfetivoPushSchedulePayload;
}): Promise<BackgroundPushStatus> {
  await syncEfetivoToServiceWorker(params.userId, params.payload);

  const perm = getBrowserNotificationPermission();
  if (perm !== 'granted') {
    return perm === 'unsupported' ? 'unsupported' : 'inactive';
  }

  const reg = await getReadyServiceWorkerRegistration();
  if (!reg) {
    return 'sw-only';
  }

  await registerPeriodicEfetivoSync(reg);

  const pushConfig = await fetchServerPushConfig();
  let subscriptionJson: PushSubscriptionJSON | null = null;

  if (pushConfig.pushConfigured && pushConfig.publicKey && 'pushManager' in reg) {
    try {
      let subscription = await reg.pushManager.getSubscription();
      if (!subscription) {
        subscription = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(pushConfig.publicKey),
        });
      }
      subscriptionJson = subscription.toJSON();
    } catch {
      subscriptionJson = null;
    }
  }

  try {
    const resp = await fetch('/api/push/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.idToken}`,
      },
      body: JSON.stringify({
        ...(subscriptionJson ? { subscription: subscriptionJson } : {}),
        efetivoCheckin: params.payload,
        tzOffsetMinutes: new Date().getTimezoneOffset(),
      }),
    });
    if (resp.ok && subscriptionJson) {
      return 'sw-only';
    }
  } catch {
    // Fallback to SW-only status
  }

  return 'sw-only';
}

export async function dispatchLocalEfetivoNotification(
  memberLabel: string,
  todayKey: string,
  opts?: { isTest?: boolean }
): Promise<boolean> {
  if (getBrowserNotificationPermission() !== 'granted') {
    return false;
  }

  const timeLabel = `${String(EFETIVO_DAILY_NOTIFY_HOUR).padStart(2, '0')}:${String(
    EFETIVO_DAILY_NOTIFY_MINUTE
  ).padStart(2, '0')}`;
  const title = opts?.isTest
    ? 'Situação do Dia — Pronto da Seção'
    : `Situação do Dia (${timeLabel})`;
  const body = memberLabel
    ? `${memberLabel}, marque Pronto ou Dispensado direto aqui, Serviço para informar a escala, ou abra para Outros.`
    : 'Marque Pronto ou Dispensado direto aqui, Serviço para informar a escala, ou abra para Outros.';

  const swOptions: InteractiveNotificationOptions = {
    body,
    tag: opts?.isTest ? `siscom-efetivo-test-${Date.now()}` : `siscom-efetivo-daily-${todayKey}`,
    icon: SISCOM_NOTIFICATION_ICON,
    badge: SISCOM_NOTIFICATION_BADGE,
    requireInteraction: true,
    renotify: Boolean(opts?.isTest),
    actions: [...EFETIVO_NOTIFICATION_ACTIONS],
    data: {
      url: '/?openEfetivoCheckin=1',
      kind: 'efetivo',
      dateKey: todayKey,
    },
  };

  try {
    const reg = await getReadyServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, swOptions);
      return true;
    }
  } catch {
    // Fallback to window Notification below
  }

  // Fallback window.Notification does not accept `actions` — omit it to avoid TypeError
  const fallbackOptions: NotificationOptions = {
    body,
    tag: swOptions.tag,
    icon: SISCOM_NOTIFICATION_ICON,
    badge: SISCOM_NOTIFICATION_BADGE,
    requireInteraction: true,
    data: swOptions.data,
  };

  try {
    const notif = new window.Notification(title, fallbackOptions);
    notif.onclick = () => {
      window.focus();
      window.dispatchEvent(new CustomEvent('siscom-open-efetivo-checkin'));
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

export async function dispatchTestInteractiveEfetivoNotification(
  memberLabel: string,
  todayKey: string
): Promise<boolean> {
  return dispatchLocalEfetivoNotification(memberLabel, todayKey, { isTest: true });
}

export async function dispatchEfetivoQuickConfirmNotification(
  statusLabel: string,
  memberLabel: string,
  dateKey: string
): Promise<void> {
  if (getBrowserNotificationPermission() !== 'granted') return;
  const title = 'Situação do Dia registrada';
  const body = memberLabel
    ? `${memberLabel}: ${statusLabel} confirmado no SISCOM.`
    : `${statusLabel} confirmado hoje no SISCOM.`;

  const options: NotificationOptions = {
    body,
    tag: `siscom-efetivo-confirm-${dateKey}`,
    icon: SISCOM_NOTIFICATION_ICON,
    badge: SISCOM_NOTIFICATION_BADGE,
    silent: true,
    data: { url: '/', kind: 'efetivo-confirm', dateKey },
  };

  try {
    const reg = await getReadyServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, options);
    }
  } catch {
    // Ignore optional confirmation notification errors
  }
}
