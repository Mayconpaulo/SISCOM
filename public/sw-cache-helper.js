// Helper imported by the SISCOM PWA service worker for instant updates,
// Web Push delivery (even when the app is closed), notification clicks,
// and Periodic Background Sync daily Pronto da Seção checks.

const SW_EFETIVO_DB = 'siscom_sw_efetivo_v1';
const SW_EFETIVO_STORE = 'state';
const SW_EFETIVO_KEY = 'current';
const SW_NOTIFICATION_ICON = '/notification-icon-192x192.png';
const SW_NOTIFICATION_BADGE = '/notification-badge-96x96.png';
const SW_EFETIVO_ACTIONS = [
  { action: 'pronto', title: 'Pronto' },
  { action: 'dispensado', title: 'Dispensado' },
  { action: 'servico', title: 'Serviço' },
  { action: 'outros', title: 'Outros' },
];

function openSwEfetivoDb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(SW_EFETIVO_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SW_EFETIVO_STORE)) {
          db.createObjectStore(SW_EFETIVO_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } catch (err) {
      reject(err);
    }
  });
}

async function readSwEfetivoState() {
  try {
    const db = await openSwEfetivoDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(SW_EFETIVO_STORE, 'readonly');
      const store = tx.objectStore(SW_EFETIVO_STORE);
      const req = store.get(SW_EFETIVO_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function writeSwEfetivoState(state) {
  try {
    const db = await openSwEfetivoDb();
    await new Promise((resolve) => {
      const tx = db.transaction(SW_EFETIVO_STORE, 'readwrite');
      const store = tx.objectStore(SW_EFETIVO_STORE);
      store.put(state, SW_EFETIVO_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IndexedDB errors in restricted contexts
  }
}

function formatDateKeyLocalSw(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getEasterDateSw(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function formatUtcMonthDayOffsetSw(year, month1Based, day, offsetDays) {
  const dt = new Date(Date.UTC(year, month1Based - 1, day + offsetDays));
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${mm}-${dd}`;
}

function isEfetivoNotificationDaySw(date) {
  const dow = date.getDay();
  // Monday (1) through Friday (5) only
  if (dow < 1 || dow > 5) return false;

  const year = date.getFullYear();
  const md = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const fixed = new Set([
    '01-01',
    '04-21',
    '05-01',
    '09-07',
    '10-12',
    '11-02',
    '11-15',
    '11-20',
    '12-25',
  ]);
  if (fixed.has(md)) return false;

  const easter = getEasterDateSw(year);
  const movable = new Set([
    formatUtcMonthDayOffsetSw(year, easter.month, easter.day, -48), // Segunda de Carnaval
    formatUtcMonthDayOffsetSw(year, easter.month, easter.day, -47), // Terça de Carnaval
    formatUtcMonthDayOffsetSw(year, easter.month, easter.day, -2), // Sexta-feira Santa
    formatUtcMonthDayOffsetSw(year, easter.month, easter.day, 60), // Corpus Christi
  ]);
  return !movable.has(md);
}

async function evaluateEfetivoDailyInSw() {
  const state = await readSwEfetivoState();
  const cfg = state && state.efetivoCheckin;
  if (!cfg || !cfg.enabled) return;

  const now = new Date();
  if (!isEfetivoNotificationDaySw(now)) return;

  const nowMs = now.getTime();
  const todayKey = formatDateKeyLocalSw(now);
  const localMinutes = now.getHours() * 60 + now.getMinutes();
  const targetHour = typeof cfg.targetHour === 'number' ? cfg.targetHour : 6;
  const targetMinute = typeof cfg.targetMinute === 'number' ? cfg.targetMinute : 30;
  const targetMinutes = targetHour * 60 + targetMinute;

  if (localMinutes < targetMinutes || localMinutes >= 7 * 60) return;

  const alreadyDates = Array.isArray(cfg.alreadyUpdatedDates) ? cfg.alreadyUpdatedDates : [];
  if (alreadyDates.includes(todayKey)) return;

  const notifiedMap =
    state.notifiedMap && typeof state.notifiedMap === 'object' ? { ...state.notifiedMap } : {};
  const milestoneKey = `efetivo-daily::${todayKey}`;
  if (notifiedMap[milestoneKey]) return;

  notifiedMap[milestoneKey] = nowMs;

  const label = typeof cfg.memberLabel === 'string' ? cfg.memberLabel.trim() : '';
  try {
    await self.registration.showNotification('Situação do Dia — Pronto da Seção', {
      body: label
        ? `${label}, toque em Pronto ou Dispensado direto aqui, em Serviço para informar a escala, ou abra para Outros.`
        : 'Toque em Pronto ou Dispensado direto aqui, em Serviço para informar a escala, ou abra para Outros.',
      tag: `siscom-efetivo-daily-${todayKey}`,
      icon: SW_NOTIFICATION_ICON,
      badge: SW_NOTIFICATION_BADGE,
      requireInteraction: true,
      actions: SW_EFETIVO_ACTIONS,
      data: {
        url: '/?openEfetivoCheckin=1',
        kind: 'efetivo',
        dateKey: todayKey,
      },
    });
  } catch {
    // ignore showNotification failures when permission revoked
  }

  await writeSwEfetivoState({
    ...state,
    notifiedMap,
    updatedAt: nowMs,
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (event.data.type === 'SISCOM_SYNC_EFETIVO') {
    event.waitUntil(
      (async () => {
        const prev = (await readSwEfetivoState()) || {};
        const incomingNotified =
          event.data.notifiedMap && typeof event.data.notifiedMap === 'object'
            ? event.data.notifiedMap
            : {};
        const mergedNotified = {
          ...(prev.notifiedMap && typeof prev.notifiedMap === 'object' ? prev.notifiedMap : {}),
          ...incomingNotified,
        };
        await writeSwEfetivoState({
          ...prev,
          userId: typeof event.data.userId === 'string' ? event.data.userId : prev.userId || '',
          efetivoCheckin:
            event.data.efetivoCheckin && typeof event.data.efetivoCheckin === 'object'
              ? event.data.efetivoCheckin
              : { enabled: false },
          notifiedMap: mergedNotified,
          updatedAt: Date.now(),
        });
      })()
    );
    return;
  }

  if (event.data.type === 'SISCOM_CHECK_EFETIVO_NOW') {
    event.waitUntil(evaluateEfetivoDailyInSw());
    return;
  }

  if (event.data.type === 'SISCOM_CLEAR_ALL_CACHES') {
    const replyPort = event.ports && event.ports[0];
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
        .catch(() => undefined)
        .finally(() => {
          if (replyPort) {
            try {
              replyPort.postMessage({ ok: true });
            } catch {
              // ignore closed port
            }
          }
        })
    );
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('workbox-precache') ||
                key.startsWith('siscom-ephemeral-')
            )
            .map((key) => caches.delete(key))
        );
      } catch {
        // ignore cache cleanup failures
      }

      try {
        await self.clients.claim();
        const allClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of allClients) {
          client.postMessage({ type: 'SISCOM_SW_ACTIVATED' });
        }
      } catch {
        // ignore client notify failures
      }
    })()
  );
});

// Receive Web Push notifications even when SISCOM is completely closed
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Pronto da Seção (06:30)',
    body: 'Informe sua condição de hoje no SISCOM.',
    tag: 'siscom-efetivo-push',
    url: '/?openEfetivoCheckin=1',
    kind: 'efetivo',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : payload.title,
          body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : payload.body,
          tag: typeof parsed.tag === 'string' && parsed.tag.trim() ? parsed.tag.trim() : payload.tag,
          url: typeof parsed.url === 'string' && parsed.url.startsWith('/') ? parsed.url : payload.url,
          kind: typeof parsed.kind === 'string' ? parsed.kind : payload.kind,
        };
      }
    } catch {
      try {
        const text = event.data.text();
        if (text && text.trim()) {
          payload.body = text.trim();
        }
      } catch {
        // keep default payload
      }
    }
  }

  const isEfetivoPush = payload.kind === 'efetivo';
  const todayKey = formatDateKeyLocalSw(new Date());

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
      icon: SW_NOTIFICATION_ICON,
      badge: SW_NOTIFICATION_BADGE,
      ...(isEfetivoPush
        ? {
            requireInteraction: true,
            actions: SW_EFETIVO_ACTIONS,
          }
        : {}),
      data: {
        url: payload.url,
        kind: payload.kind,
        dateKey: todayKey,
      },
    })
  );
});

// Periodic Background Sync (Chromium / Android PWA) checks daily Pronto da Seção reminders
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'siscom-efetivo-check') {
    event.waitUntil(evaluateEfetivoDailyInSw());
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'siscom-efetivo-check') {
    event.waitUntil(evaluateEfetivoDailyInSw());
  }
});

// Clicking an OS notification (or one of its quick action buttons) routes directly
// to 1-tap background registration (Pronto / Dispensado), Service pop-up, or full check-in modal.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const action = typeof event.action === 'string' ? event.action.trim() : '';
  const dateKey =
    typeof data.dateKey === 'string' && data.dateKey
      ? data.dateKey
      : formatDateKeyLocalSw(new Date());
  const defaultUrl =
    typeof data.url === 'string' && data.url.startsWith('/')
      ? data.url
      : '/?openEfetivoCheckin=1';

  event.waitUntil(
    (async () => {
      try {
        const allClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });

        // Tapping a confirmation toast just focuses the app without reopening check-in
        if (data.kind === 'efetivo-confirm') {
          for (const client of allClients) {
            if ('focus' in client) {
              await client.focus();
              return;
            }
          }
          if (self.clients.openWindow) {
            await self.clients.openWindow('/');
          }
          return;
        }

        // Direct 1-tap actions: Pronto / Dispensado (no need to enter the app when a window is alive)
        if (action === 'pronto' || action === 'dispensado') {
          if (allClients.length > 0) {
            allClients[0].postMessage({
              type: 'SISCOM_QUICK_EFETIVO_ACTION',
              action,
              dateKey,
              background: true,
            });
            return;
          }
          if (self.clients.openWindow) {
            await self.clients.openWindow(
              `/?quickEfetivoAction=${encodeURIComponent(action)}&quickEfetivoDate=${encodeURIComponent(dateKey)}`
            );
          }
          return;
        }

        // Serviço action: open/focus directly on the fast "Qual é o serviço?" pop-up
        if (action === 'servico') {
          for (const client of allClients) {
            if ('focus' in client) {
              await client.focus();
              client.postMessage({
                type: 'SISCOM_QUICK_EFETIVO_ACTION',
                action: 'servico',
                dateKey,
                background: false,
              });
              return;
            }
          }
          if (self.clients.openWindow) {
            await self.clients.openWindow(
              `/?quickEfetivoAction=servico&quickEfetivoDate=${encodeURIComponent(dateKey)}`
            );
          }
          return;
        }

        // "Outros" button or tapping the notification body opens the check-in modal
        const openMode = action === 'outros' ? 'outros' : 'quick';
        for (const client of allClients) {
          if ('focus' in client) {
            await client.focus();
            if (openMode === 'outros') {
              client.postMessage({
                type: 'SISCOM_QUICK_EFETIVO_ACTION',
                action: 'outros',
                dateKey,
                background: false,
              });
            } else {
              client.postMessage({ type: 'SISCOM_OPEN_EFETIVO_CHECKIN' });
            }
            return;
          }
        }
        if (self.clients.openWindow) {
          await self.clients.openWindow(
            openMode === 'outros' ? '/?quickEfetivoAction=outros' : defaultUrl
          );
        }
      } catch {
        // ignore focus/open failures
      }
    })()
  );
});
