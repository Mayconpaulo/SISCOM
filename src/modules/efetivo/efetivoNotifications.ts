import {
  type BackgroundPushStatus,
  type BrowserNotificationPermission,
  SISCOM_NOTIFICATION_BADGE,
  SISCOM_NOTIFICATION_ICON,
  fetchServerPushConfig,
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
} from '../demandas/demandaNotifications';
import { EFETIVO_DAILY_NOTIFY_HOUR, EFETIVO_DAILY_NOTIFY_MINUTE } from './efetivoTypes';

const EFETIVO_LOCAL_NOTIFIED_PREFIX = 'siscom_efetivo_notified_0630_v1_';

export interface EfetivoPushSchedulePayload {
  enabled: boolean;
  memberId: string;
  memberLabel: string;
  targetHour: number;
  targetMinute: number;
  alreadyUpdatedDates: string[];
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
      // Sem remetente no servidor desde 07/12/2026 (varredura automática
      // de lembretes removida): os alertas são só locais (service worker
      // + verificação em primeiro plano). A inscrição continua
      // sincronizada para um eventual remetente futuro.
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
  isTest = false
): Promise<boolean> {
  if (getBrowserNotificationPermission() !== 'granted') {
    return false;
  }

  const title = `Pronto da Seção (${String(EFETIVO_DAILY_NOTIFY_HOUR).padStart(2, '0')}:${String(
    EFETIVO_DAILY_NOTIFY_MINUTE
  ).padStart(2, '0')})`;
  const body = memberLabel
    ? `${memberLabel}, ${
        isTest ? 'lembrete diário de teste: ' : ''
      }informe sua condição de hoje no SISCOM.`
    : 'Informe sua condição de hoje no SISCOM.';

  const options: NotificationOptions = {
    body,
    tag: isTest ? 'siscom-efetivo-push-test' : `siscom-efetivo-daily-${todayKey}`,
    icon: SISCOM_NOTIFICATION_ICON,
    badge: SISCOM_NOTIFICATION_BADGE,
    data: { url: '/?openEfetivoCheckin=1', kind: 'efetivo' },
  };

  try {
    const reg = await getReadyServiceWorkerRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, options);
      return true;
    }
  } catch {
    // Fallback to window Notification below
  }

  try {
    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export async function sendTestEfetivoNotification(params: {
  // idToken mantido na assinatura por compatibilidade com os chamadores.
  // O teste é local apenas desde 07/12/2026: o endpoint de teste push do
  // servidor (POST /api/push/test) foi removido junto com a varredura
  // automática de lembretes. O botão "Testar" continua mostrando um aviso
  // de teste neste aparelho, sem passar pelo servidor.
  idToken?: string | null;
  memberLabel: string;
  todayKey: string;
}): Promise<boolean> {
  return dispatchLocalEfetivoNotification(params.memberLabel, params.todayKey, true);
}

export {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  type BackgroundPushStatus,
  type BrowserNotificationPermission,
};
