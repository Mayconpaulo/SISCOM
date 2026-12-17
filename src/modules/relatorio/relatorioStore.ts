import {
  Unsubscribe,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../../core/auth/firebase';
import { logActivity } from '../../core/audit/activityLogger';
import { getSecureVaultItem, setSecureVaultItem } from '../../core/privacy/privacyVault';
import {
  DEFAULT_COM_SOC_PROVIDENCIAS,
  type ComSocProvidenciaItem,
  type ComSocProvidenciaOption,
  createDefaultRelatorioDocument,
  type RelatorioDocument,
  type RelatorioEventEntry,
} from './relatorioExport';

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function clampRawString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.slice(0, maxLen);
}

export function sanitizeRelatorioId(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (cleaned.length >= 1) return cleaned;
  return `rel_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeEventEntry(raw: unknown): RelatorioEventEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<RelatorioEventEntry>;
  const providencias: ComSocProvidenciaOption[] = Array.isArray(obj.providencias)
    ? Array.from(
        new Set(
          obj.providencias
            .map((p) => (typeof p === 'string' ? p.trim().slice(0, 120) : ''))
            .filter(Boolean)
        )
      ).slice(0, 30)
    : [];
  return {
    id: clampString(obj.id, 80) || `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dataPeriodo: clampRawString(obj.dataPeriodo, 120),
    evento: clampRawString(obj.evento, 1500),
    providencias,
    observacao: clampRawString(obj.observacao, 600),
  };
}

export function sanitizeRelatorioForFirestore(userId: string, input: RelatorioDocument) {
  const base = createDefaultRelatorioDocument();
  const id = sanitizeRelatorioId(input.id);
  const vtr = input.vtrDisponibilidade || base.vtrDisponibilidade;

  const marcaModeloRows = (
    Array.isArray(input.marcaModeloRows) && input.marcaModeloRows.length > 0
      ? input.marcaModeloRows
      : base.marcaModeloRows
  )
    .slice(0, 40)
    .map((r, i) => ({
      marcaModelo: clampRawString(
        typeof r?.marcaModelo === 'string'
          ? r.marcaModelo
          : base.marcaModeloRows[i]?.marcaModelo || '',
        80
      ),
      disponiveis: clampRawString(typeof r?.disponiveis === 'string' ? r.disponiveis : '0', 24),
      indisponiveis: clampRawString(
        typeof r?.indisponiveis === 'string' ? r.indisponiveis : '0',
        24
      ),
      isTotal: Boolean(r?.isTotal),
    }));

  const execucaoFinanceiraRows = (
    Array.isArray(input.execucaoFinanceiraRows) && input.execucaoFinanceiraRows.length > 0
      ? input.execucaoFinanceiraRows
      : base.execucaoFinanceiraRows
  )
    .slice(0, 40)
    .map((fr) => ({
      contaContabil: clampRawString(fr?.contaContabil, 120),
      empenhado2026: clampRawString(fr?.empenhado2026, 40),
      liquidado2026: clampRawString(fr?.liquidado2026, 40),
      rp2025Inscrito: clampRawString(fr?.rp2025Inscrito, 40),
      rp2025Liquidado: clampRawString(fr?.rp2025Liquidado, 40),
      rp2024Inscrito: clampRawString(fr?.rp2024Inscrito, 40),
      rp2024Liquidado: clampRawString(fr?.rp2024Liquidado, 40),
    }));

  const diversosEventos = (Array.isArray(input.diversosEventos) ? input.diversosEventos : [])
    .slice(0, 200)
    .map(sanitizeEventEntry)
    .filter((e): e is RelatorioEventEntry => e !== null);

  const periodoCabecalho = clampRawString(input.periodoCabecalho, 120);
  const title =
    clampString(input.title, 160) ||
    clampString(`Relatório Semanal – ${periodoCabecalho || base.periodoCabecalho}`, 160);

  return {
    id,
    ownerUid: userId,
    title,
    periodoCabecalho,
    preparoEmprego: clampRawString(input.preparoEmprego, 400),
    estadoSanitario: clampRawString(input.estadoSanitario, 400),
    problemasDisciplinares: clampRawString(input.problemasDisciplinares, 400),
    generosAlimenticios: clampRawString(input.generosAlimenticios, 400),
    vtrDisponibilidade: {
      om: clampRawString(vtr.om ?? base.vtrDisponibilidade.om, 60),
      motocicletasExistente: clampRawString(
        vtr.motocicletasExistente ?? base.vtrDisponibilidade.motocicletasExistente,
        24
      ),
      motocicletasDisponivel: clampRawString(
        vtr.motocicletasDisponivel ?? base.vtrDisponibilidade.motocicletasDisponivel,
        24
      ),
      vtrOpExistente: clampRawString(
        vtr.vtrOpExistente ?? base.vtrDisponibilidade.vtrOpExistente,
        24
      ),
      vtrOpDisponivel: clampRawString(
        vtr.vtrOpDisponivel ?? base.vtrDisponibilidade.vtrOpDisponivel,
        24
      ),
      vtrAdmExistente: clampRawString(
        vtr.vtrAdmExistente ?? base.vtrDisponibilidade.vtrAdmExistente,
        24
      ),
      vtrAdmDisponivel: clampRawString(
        vtr.vtrAdmDisponivel ?? base.vtrDisponibilidade.vtrAdmDisponivel,
        24
      ),
      vtrBldExistente: clampRawString(
        vtr.vtrBldExistente ?? base.vtrDisponibilidade.vtrBldExistente,
        24
      ),
      vtrBldDisponivel: clampRawString(
        vtr.vtrBldDisponivel ?? base.vtrDisponibilidade.vtrBldDisponivel,
        24
      ),
      obusMrtExistente: clampRawString(
        vtr.obusMrtExistente ?? base.vtrDisponibilidade.obusMrtExistente,
        24
      ),
      obusMrtDisponivel: clampRawString(
        vtr.obusMrtDisponivel ?? base.vtrDisponibilidade.obusMrtDisponivel,
        24
      ),
    },
    marcaModeloRows,
    execucaoFinanceiraRows,
    diversosEventos,
    clientUpdatedAt: clampString(input.updatedAt, 40) || new Date().toISOString(),
  };
}

function hydrateRelatorioDoc(docId: string, raw: Record<string, unknown>): RelatorioDocument {
  const base = createDefaultRelatorioDocument({ id: docId });
  const vtrRaw =
    raw.vtrDisponibilidade && typeof raw.vtrDisponibilidade === 'object'
      ? (raw.vtrDisponibilidade as Partial<RelatorioDocument['vtrDisponibilidade']>)
      : null;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : docId,
    title: typeof raw.title === 'string' && raw.title ? raw.title : base.title,
    periodoCabecalho:
      typeof raw.periodoCabecalho === 'string' ? raw.periodoCabecalho : base.periodoCabecalho,
    preparoEmprego:
      typeof raw.preparoEmprego === 'string' ? raw.preparoEmprego : base.preparoEmprego,
    estadoSanitario:
      typeof raw.estadoSanitario === 'string' ? raw.estadoSanitario : base.estadoSanitario,
    problemasDisciplinares:
      typeof raw.problemasDisciplinares === 'string'
        ? raw.problemasDisciplinares
        : base.problemasDisciplinares,
    generosAlimenticios:
      typeof raw.generosAlimenticios === 'string'
        ? raw.generosAlimenticios
        : base.generosAlimenticios,
    vtrDisponibilidade: vtrRaw
      ? {
          om: typeof vtrRaw.om === 'string' ? vtrRaw.om : base.vtrDisponibilidade.om,
          motocicletasExistente:
            typeof vtrRaw.motocicletasExistente === 'string'
              ? vtrRaw.motocicletasExistente
              : base.vtrDisponibilidade.motocicletasExistente,
          motocicletasDisponivel:
            typeof vtrRaw.motocicletasDisponivel === 'string'
              ? vtrRaw.motocicletasDisponivel
              : base.vtrDisponibilidade.motocicletasDisponivel,
          vtrOpExistente:
            typeof vtrRaw.vtrOpExistente === 'string'
              ? vtrRaw.vtrOpExistente
              : base.vtrDisponibilidade.vtrOpExistente,
          vtrOpDisponivel:
            typeof vtrRaw.vtrOpDisponivel === 'string'
              ? vtrRaw.vtrOpDisponivel
              : base.vtrDisponibilidade.vtrOpDisponivel,
          vtrAdmExistente:
            typeof vtrRaw.vtrAdmExistente === 'string'
              ? vtrRaw.vtrAdmExistente
              : base.vtrDisponibilidade.vtrAdmExistente,
          vtrAdmDisponivel:
            typeof vtrRaw.vtrAdmDisponivel === 'string'
              ? vtrRaw.vtrAdmDisponivel
              : base.vtrDisponibilidade.vtrAdmDisponivel,
          vtrBldExistente:
            typeof vtrRaw.vtrBldExistente === 'string'
              ? vtrRaw.vtrBldExistente
              : base.vtrDisponibilidade.vtrBldExistente,
          vtrBldDisponivel:
            typeof vtrRaw.vtrBldDisponivel === 'string'
              ? vtrRaw.vtrBldDisponivel
              : base.vtrDisponibilidade.vtrBldDisponivel,
          obusMrtExistente:
            typeof vtrRaw.obusMrtExistente === 'string'
              ? vtrRaw.obusMrtExistente
              : base.vtrDisponibilidade.obusMrtExistente,
          obusMrtDisponivel:
            typeof vtrRaw.obusMrtDisponivel === 'string'
              ? vtrRaw.obusMrtDisponivel
              : base.vtrDisponibilidade.obusMrtDisponivel,
        }
      : base.vtrDisponibilidade,
    marcaModeloRows:
      Array.isArray(raw.marcaModeloRows) && raw.marcaModeloRows.length > 0
        ? (raw.marcaModeloRows as RelatorioDocument['marcaModeloRows'])
        : base.marcaModeloRows,
    execucaoFinanceiraRows:
      Array.isArray(raw.execucaoFinanceiraRows) && raw.execucaoFinanceiraRows.length > 0
        ? (raw.execucaoFinanceiraRows as RelatorioDocument['execucaoFinanceiraRows'])
        : base.execucaoFinanceiraRows,
    diversosEventos: Array.isArray(raw.diversosEventos)
      ? raw.diversosEventos
          .map(sanitizeEventEntry)
          .filter((e): e is RelatorioEventEntry => e !== null)
      : [],
    updatedAt:
      typeof raw.clientUpdatedAt === 'string' && raw.clientUpdatedAt
        ? raw.clientUpdatedAt
        : new Date().toISOString(),
  };
}

export function subscribeUserRelatorios(
  userId: string,
  onData: (reports: RelatorioDocument[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colRef = collection(db, 'users', userId, 'relatorios');
  const q = query(colRef, where('ownerUid', '==', userId));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => hydrateRelatorioDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `users/${userId}/relatorios`);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

const docWriteQueues = new Map<string, Promise<void>>();

export async function saveUserRelatorioDoc(
  userId: string,
  report: RelatorioDocument
): Promise<void> {
  const payload = sanitizeRelatorioForFirestore(userId, report);
  const path = `users/${userId}/relatorios/${payload.id}`;
  const ref = doc(db, 'users', userId, 'relatorios', payload.id);

  const prev = docWriteQueues.get(path) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      try {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            title: payload.title,
            periodoCabecalho: payload.periodoCabecalho,
            preparoEmprego: payload.preparoEmprego,
            estadoSanitario: payload.estadoSanitario,
            problemasDisciplinares: payload.problemasDisciplinares,
            generosAlimenticios: payload.generosAlimenticios,
            vtrDisponibilidade: payload.vtrDisponibilidade,
            marcaModeloRows: payload.marcaModeloRows,
            execucaoFinanceiraRows: payload.execucaoFinanceiraRows,
            diversosEventos: payload.diversosEventos,
            clientUpdatedAt: payload.clientUpdatedAt,
            updatedAt: serverTimestamp(),
          });
          void logActivity(
            {
              module: 'relatorio',
              action: 'update_relatorio',
              summary: `Atualizou relatório: ${payload.title}`,
              detail: `${payload.diversosEventos.length} atividade(s)`,
            },
            { dedupeKey: `relatorio:save:${payload.id}`, cooldownMs: 45_000 }
          );
        } else {
          await setDoc(ref, {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          void logActivity({
            module: 'relatorio',
            action: 'create_relatorio',
            summary: `Criou relatório: ${payload.title}`,
            detail: `${payload.diversosEventos.length} atividade(s)`,
          });
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    });

  docWriteQueues.set(path, next);
  return next;
}

export async function deleteUserRelatorioDoc(
  userId: string,
  relatorioId: string
): Promise<void> {
  const safeId = sanitizeRelatorioId(relatorioId);
  const path = `users/${userId}/relatorios/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'relatorios', safeId));
    void logActivity({
      module: 'relatorio',
      action: 'delete_relatorio',
      summary: 'Excluiu um relatório semanal',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

const PROVIDENCIAS_DOC_ID = 'providencias';
const MAX_PROVIDENCIAS_CATALOG = 40;

function getProvidenciasVaultKey(userId: string | null | undefined): string {
  return `siscom_relatorio_providencias_v1_${(userId || '').trim() || 'local'}`;
}

export function sanitizeProvidenciaId(rawId: unknown, index = 0): string {
  if (typeof rawId === 'string') {
    const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    if (cleaned.length >= 1) return cleaned;
  }
  return `prov_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

export function sanitizeProvidenciasCatalog(raw: unknown): ComSocProvidenciaItem[] {
  if (!Array.isArray(raw)) return [];
  const seenLabels = new Set<string>();
  const seenIds = new Set<string>();
  const result: ComSocProvidenciaItem[] = [];

  for (let i = 0; i < raw.length && result.length < MAX_PROVIDENCIAS_CATALOG; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Partial<ComSocProvidenciaItem>;
    const label = clampString(obj.label, 80);
    if (!label) continue;
    const labelKey = label.toLowerCase();
    if (seenLabels.has(labelKey)) continue;
    seenLabels.add(labelKey);

    let id = sanitizeProvidenciaId(obj.id, i);
    while (seenIds.has(id)) {
      id = sanitizeProvidenciaId(`${id}_${i}`, i);
    }
    seenIds.add(id);

    const reportText = clampString(obj.reportText, 200);
    result.push({ id, label, reportText });
  }

  return result;
}

export function getDefaultProvidenciasCatalog(): ComSocProvidenciaItem[] {
  return DEFAULT_COM_SOC_PROVIDENCIAS.map((item) => ({
    id: item.id,
    label: item.label,
    reportText: item.reportText || '',
  }));
}

export function loadLocalProvidenciasCatalog(
  userId: string | null | undefined
): { items: ComSocProvidenciaItem[]; customized: boolean } {
  try {
    const raw = getSecureVaultItem(getProvidenciasVaultKey(userId));
    if (!raw) {
      return { items: getDefaultProvidenciasCatalog(), customized: false };
    }
    const parsed = JSON.parse(raw) as { customized?: boolean; items?: unknown };
    if (parsed && parsed.customized === true && Array.isArray(parsed.items)) {
      return {
        items: sanitizeProvidenciasCatalog(parsed.items),
        customized: true,
      };
    }
    return { items: getDefaultProvidenciasCatalog(), customized: false };
  } catch {
    return { items: getDefaultProvidenciasCatalog(), customized: false };
  }
}

export function saveLocalProvidenciasCatalog(
  userId: string | null | undefined,
  items: ComSocProvidenciaItem[]
): ComSocProvidenciaItem[] {
  const sanitized = sanitizeProvidenciasCatalog(items);
  try {
    setSecureVaultItem(
      getProvidenciasVaultKey(userId),
      JSON.stringify({ customized: true, items: sanitized })
    );
  } catch {
    // Ignore local storage quota errors
  }
  return sanitized;
}

export function subscribeUserRelatorioProvidencias(
  userId: string,
  onData: (result: { items: ComSocProvidenciaItem[]; existsInCloud: boolean }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/relatorio_config/${PROVIDENCIAS_DOC_ID}`;
  const ref = doc(db, 'users', userId, 'relatorio_config', PROVIDENCIAS_DOC_ID);

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData({ items: getDefaultProvidenciasCatalog(), existsInCloud: false });
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      const items = sanitizeProvidenciasCatalog(data.items);
      saveLocalProvidenciasCatalog(userId, items);
      onData({ items, existsInCloud: true });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        if (onError) onError(wrapped as Error);
      }
    }
  );
}

export async function saveUserRelatorioProvidencias(
  userId: string,
  items: ComSocProvidenciaItem[]
): Promise<ComSocProvidenciaItem[]> {
  const sanitized = saveLocalProvidenciasCatalog(userId, items);
  const path = `users/${userId}/relatorio_config/${PROVIDENCIAS_DOC_ID}`;
  const ref = doc(db, 'users', userId, 'relatorio_config', PROVIDENCIAS_DOC_ID);

  const firestoreItems = sanitized.map((item) => ({
    id: item.id,
    label: item.label,
    reportText: (item.reportText || '').trim().slice(0, 200),
  }));

  const prev = docWriteQueues.get(path) ?? Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      try {
        const existingSnap = await getDoc(ref);
        if (existingSnap.exists()) {
          await updateDoc(ref, {
            items: firestoreItems,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            id: PROVIDENCIAS_DOC_ID,
            ownerUid: userId,
            items: firestoreItems,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        void logActivity(
          {
            module: 'relatorio',
            action: 'update_relatorio_providencias',
            summary: 'Atualizou a lista salva de providências da COMSOC',
            detail: `${firestoreItems.length} providência(s) cadastrada(s)`,
          },
          { dedupeKey: `relatorio:providencias:${userId}`, cooldownMs: 15_000 }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    });

  docWriteQueues.set(path, next);
  await next;
  return sanitized;
}

