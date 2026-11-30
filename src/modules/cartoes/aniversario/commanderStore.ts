import {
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
import { OperationType, db, handleFirestoreError } from '../../../core/auth/firebase';
import { logActivity } from '../../../core/audit/activityLogger';
import type { UserAccount } from '../../../core/auth/authService';
import {
  deleteSiscomAttachment,
  uploadAgendaAttachmentToFirestore,
} from '../../agenda/agendaAttachments';
import type { AgendaEvent, GoogleEventAttachment } from '../../agenda/agendaTypes';
import { generateCommanderCardPngBlob } from './commanderCardRenderer';
import {
  type CommanderCardConfig,
  type CommanderImportDraftRow,
  type OmCommander,
  type OmCommanderInput,
  buildCommanderCardCustomizationDiff,
  buildCommanderEventId,
  formatCommanderBirthdayShort,
  formatCommanderTitleShort,
  getNextBirthdayYear,
  getNextCommanderBirthdayIso,
  parseCommanderCardCustomization,
  resolveCommanderCardConfig,
  sanitizeCommanderFilename,
} from './commanderTypes';

const COMMANDERS_COLLECTION = 'om_commanders';
const AGENDA_EVENTS_COLLECTION = 'agenda_events';

function generateCommanderId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 10);
  return `cmd_${ts}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampString(value: string, maxLen: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

function sanitizeCommanderInput(input: OmCommanderInput): OmCommanderInput {
  const fullName = clampString(input.fullName, 160);
  const omName = clampString(input.omName, 180);
  if (!fullName) {
    throw new Error('Informe o nome completo do comandante.');
  }
  if (!omName) {
    throw new Error('Informe a Organização Militar (OM) comandada.');
  }
  const birthDay = clampInt(input.birthDay, 1, 31, 0);
  const birthMonth = clampInt(input.birthMonth, 1, 12, 0);
  if (!birthDay || !birthMonth) {
    throw new Error('Informe o dia e o mês de aniversário do comandante.');
  }
  const rawYear = Math.round(Number(input.birthYear) || 0);
  const birthYear = rawYear >= 1900 && rawYear <= 2100 ? rawYear : 0;

  return {
    fullName,
    rank: clampString(input.rank || '', 60),
    branch: clampString(input.branch || '', 80),
    birthDay,
    birthMonth,
    birthYear,
    omName,
  };
}

export function subscribeOmCommanders(
  onData: (commanders: OmCommander[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, COMMANDERS_COLLECTION),
    where('sectionScope', '==', 'comsoc')
  );

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as OmCommander)
        .sort((a, b) => {
          if (a.birthMonth !== b.birthMonth) return a.birthMonth - b.birthMonth;
          if (a.birthDay !== b.birthDay) return a.birthDay - b.birthDay;
          return a.omName.localeCompare(b.omName, 'pt-BR');
        });
      onData(list);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      } else {
        try {
          handleFirestoreError(err, OperationType.LIST, COMMANDERS_COLLECTION);
        } catch {
          // Handled via error logger
        }
      }
    }
  );
}

function buildCommanderAgendaTitle(commander: OmCommanderInput): string {
  const shortTitle = formatCommanderTitleShort(commander);
  const raw = `Aniversário Cmt ${commander.omName} — ${shortTitle}`;
  return clampString(raw, 140);
}

function buildCommanderAgendaDescription(commander: OmCommanderInput): string {
  const lines = [
    'Aniversário de Comandante de Organização Militar (cadastro automático via SISCOM Cartões).',
    '',
    `• Comandante: ${formatCommanderTitleShort(commander)}`,
    commander.rank ? `• Posto/Graduação: ${commander.rank}` : '',
    commander.branch ? `• Arma/Quadro/Serviço: ${commander.branch}` : '',
    `• Organização Militar (OM): ${commander.omName}`,
    `• Data de aniversário: ${formatCommanderBirthdayShort(
      commander.birthDay,
      commander.birthMonth,
      commander.birthYear
    )}`,
    '',
    'O cartão de aniversário personalizado está anexado a este evento para visualização e download rápido.',
  ].filter(Boolean);
  return lines.join('\n').slice(0, 2000);
}

/**
 * Generates the commander's PNG birthday card, uploads it as an Agenda attachment,
 * and creates or updates the deterministic annual event `evt_cmd_<commanderId>` in Agenda.
 */
export async function syncCommanderBirthdayToAgenda(
  commander: OmCommander,
  actor: UserAccount,
  configOverride?: CommanderCardConfig
): Promise<{ agendaEventId: string; agendaCardAttachmentId: string }> {
  const actorName = clampString(actor.displayName || actor.username, 80) || 'Usuário';
  const eventId = buildCommanderEventId(commander.id);
  const nextDateIso = getNextCommanderBirthdayIso(commander.birthDay, commander.birthMonth);
  const targetYear = getNextBirthdayYear(commander.birthDay, commander.birthMonth);

  const customization = parseCommanderCardCustomization(commander.customCardConfigJson);
  const resolvedConfig =
    configOverride ?? resolveCommanderCardConfig(commander, customization, targetYear);

  // 1. Render and upload PNG birthday card attachment
  let uploadedAttachment: GoogleEventAttachment | null = null;
  let newAttachmentId = '';
  try {
    const pngBlob = await generateCommanderCardPngBlob(resolvedConfig);
    const baseName =
      sanitizeCommanderFilename(`${commander.omName}-${commander.fullName}`) || commander.id;
    const pngFile = new File([pngBlob], `cartao-aniversario-cmt-${baseName}.png`, {
      type: 'image/png',
    });
    uploadedAttachment = await uploadAgendaAttachmentToFirestore(pngFile, {
      uid: actor.uid,
      username: actor.username,
      displayName: actorName,
    });
    newAttachmentId = uploadedAttachment.fileId || '';
  } catch (err) {
    console.warn('Falha ao gerar/anexar cartão na Agenda para comandante:', err);
  }

  // 2. Upsert deterministic Agenda event (zero duplicates guaranteed by evt_cmd_<id>)
  const eventRef = doc(db, AGENDA_EVENTS_COLLECTION, eventId);
  let existingEvent: AgendaEvent | null = null;
  try {
    const snap = await getDoc(eventRef);
    if (snap.exists()) {
      existingEvent = snap.data() as AgendaEvent;
    }
  } catch {
    // Proceed with create attempt if get fails
  }

  const attachmentsList: GoogleEventAttachment[] = uploadedAttachment ? [uploadedAttachment] : [];
  const attachmentsJson = JSON.stringify(attachmentsList).slice(0, 12000);
  const remindersJson = JSON.stringify([
    { method: 'popup', minutes: 1440 },
    { method: 'popup', minutes: 0 },
  ]);

  const title = buildCommanderAgendaTitle(commander);
  const description = buildCommanderAgendaDescription(commander);
  const location = clampString(commander.omName, 180);
  const responsibles = clampString(formatCommanderTitleShort(commander), 240);

  if (existingEvent) {
    try {
      await updateDoc(eventRef, {
        title,
        category: 'data_comemorativa',
        status: existingEvent.status === 'cancelado' ? 'agendado' : existingEvent.status,
        startAt: nextDateIso,
        endAt: nextDateIso,
        allDay: true,
        location,
        responsibles,
        description,
        reminderMinutes: 1440,
        comsocScope: 'comsoc',
        recurrenceRule: 'RRULE:FREQ=YEARLY',
        attachmentsJson: uploadedAttachment
          ? attachmentsJson
          : existingEvent.attachmentsJson || '[]',
        remindersJson,
        pendingGoogleSync: Boolean(existingEvent.googleEventId),
        updatedByUid: actor.uid,
        updatedByName: actorName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${AGENDA_EVENTS_COLLECTION}/${eventId}`);
    }
  } else {
    try {
      await setDoc(eventRef, {
        id: eventId,
        title,
        category: 'data_comemorativa',
        status: 'agendado',
        startAt: nextDateIso,
        endAt: nextDateIso,
        allDay: true,
        location,
        responsibles,
        description,
        reminderMinutes: 1440,
        sectionScope: 'comsoc',
        googleEventId: '',
        googleCalendarId: '',
        googleCalendarSummary: '',
        googleHtmlLink: '',
        syncStatus: 'internal',
        lastSyncedAt: '',
        comsocScope: 'comsoc',
        colorId: '',
        recurrenceRule: 'RRULE:FREQ=YEARLY',
        visibility: 'default',
        transparency: 'transparent',
        meetLink: '',
        createMeet: false,
        attendeesJson: '[]',
        guestsCanModify: false,
        guestsCanInviteOthers: true,
        guestsCanSeeOtherGuests: true,
        sendUpdates: 'none',
        attachmentsJson,
        remindersJson,
        pendingGoogleSync: false,
        createdByUid: actor.uid,
        createdByName: actorName,
        updatedByUid: actor.uid,
        updatedByName: actorName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `${AGENDA_EVENTS_COLLECTION}/${eventId}`);
    }
  }

  // 3. Remove previous card attachment if replaced
  const previousAttachmentId = commander.agendaCardAttachmentId || '';
  if (newAttachmentId && previousAttachmentId && previousAttachmentId !== newAttachmentId) {
    void deleteSiscomAttachment(previousAttachmentId);
  }

  // 4. Persist references back to om_commanders document
  const finalAttachmentId = newAttachmentId || previousAttachmentId;
  try {
    await updateDoc(doc(db, COMMANDERS_COLLECTION, commander.id), {
      agendaEventId: eventId,
      agendaCardAttachmentId: finalAttachmentId,
      updatedByUid: actor.uid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COMMANDERS_COLLECTION}/${commander.id}`);
  }

  return {
    agendaEventId: eventId,
    agendaCardAttachmentId: finalAttachmentId,
  };
}

export async function createOmCommander(
  rawInput: OmCommanderInput,
  actor: UserAccount
): Promise<OmCommander> {
  const clean = sanitizeCommanderInput(rawInput);
  const id = generateCommanderId();
  const actorName = clampString(actor.displayName || actor.username, 80) || 'Usuário';
  const eventId = buildCommanderEventId(id);

  const docData = {
    id,
    fullName: clean.fullName,
    rank: clean.rank,
    branch: clean.branch,
    birthDay: clean.birthDay,
    birthMonth: clean.birthMonth,
    birthYear: clean.birthYear,
    omName: clean.omName,
    customCardConfigJson: '',
    agendaEventId: eventId,
    agendaCardAttachmentId: '',
    sectionScope: 'comsoc' as const,
    createdByUid: actor.uid,
    createdByName: actorName,
    updatedByUid: actor.uid,
    updatedByName: actorName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COMMANDERS_COLLECTION, id), docData);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COMMANDERS_COLLECTION}/${id}`);
  }

  const commander: OmCommander = {
    ...docData,
    createdAt: undefined,
    updatedAt: undefined,
  };

  const syncResult = await syncCommanderBirthdayToAgenda(commander, actor);
  commander.agendaEventId = syncResult.agendaEventId;
  commander.agendaCardAttachmentId = syncResult.agendaCardAttachmentId;

  void logActivity({
    module: 'cartoes',
    action: 'create_om_commander',
    summary: `Cadastrou Comandante de OM: ${formatCommanderTitleShort(clean)} (${clean.omName})`,
    actorOverride: {
      uid: actor.uid,
      username: actor.username,
      displayName: actor.displayName,
      role: actor.role,
    },
  });

  return commander;
}

export async function updateOmCommander(
  existing: OmCommander,
  rawInput: OmCommanderInput,
  actor: UserAccount
): Promise<OmCommander> {
  const clean = sanitizeCommanderInput(rawInput);
  const actorName = clampString(actor.displayName || actor.username, 80) || 'Usuário';

  try {
    await updateDoc(doc(db, COMMANDERS_COLLECTION, existing.id), {
      fullName: clean.fullName,
      rank: clean.rank,
      branch: clean.branch,
      birthDay: clean.birthDay,
      birthMonth: clean.birthMonth,
      birthYear: clean.birthYear,
      omName: clean.omName,
      updatedByUid: actor.uid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COMMANDERS_COLLECTION}/${existing.id}`);
  }

  const updated: OmCommander = {
    ...existing,
    ...clean,
    updatedByUid: actor.uid,
    updatedByName: actorName,
  };

  const syncResult = await syncCommanderBirthdayToAgenda(updated, actor);
  updated.agendaEventId = syncResult.agendaEventId;
  updated.agendaCardAttachmentId = syncResult.agendaCardAttachmentId;

  void logActivity({
    module: 'cartoes',
    action: 'update_om_commander',
    summary: `Atualizou Comandante de OM: ${formatCommanderTitleShort(clean)} (${clean.omName})`,
    actorOverride: {
      uid: actor.uid,
      username: actor.username,
      displayName: actor.displayName,
      role: actor.role,
    },
  });

  return updated;
}

export async function saveCommanderCardCustomization(
  commander: OmCommander,
  cardConfig: CommanderCardConfig,
  actor: UserAccount
): Promise<OmCommander> {
  const actorName = clampString(actor.displayName || actor.username, 80) || 'Usuário';
  const targetYear = getNextBirthdayYear(commander.birthDay, commander.birthMonth);
  const diff = buildCommanderCardCustomizationDiff(cardConfig, commander, targetYear);
  const customCardConfigJson = diff ? JSON.stringify(diff) : '';

  if (customCardConfigJson.length > 20000) {
    throw new Error('A personalização do cartão excede o limite de tamanho permitido.');
  }

  try {
    await updateDoc(doc(db, COMMANDERS_COLLECTION, commander.id), {
      customCardConfigJson,
      updatedByUid: actor.uid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COMMANDERS_COLLECTION}/${commander.id}`);
  }

  const updated: OmCommander = {
    ...commander,
    customCardConfigJson,
    updatedByUid: actor.uid,
    updatedByName: actorName,
  };

  const syncResult = await syncCommanderBirthdayToAgenda(updated, actor, cardConfig);
  updated.agendaEventId = syncResult.agendaEventId;
  updated.agendaCardAttachmentId = syncResult.agendaCardAttachmentId;

  void logActivity({
    module: 'cartoes',
    action: 'save_commander_card',
    summary: `Salvou cartão de aniversário de ${formatCommanderTitleShort(commander)} (${commander.omName})`,
    actorOverride: {
      uid: actor.uid,
      username: actor.username,
      displayName: actor.displayName,
      role: actor.role,
    },
  });

  return updated;
}

export async function resetCommanderCardCustomization(
  commander: OmCommander,
  actor: UserAccount
): Promise<OmCommander> {
  const actorName = clampString(actor.displayName || actor.username, 80) || 'Usuário';

  try {
    await updateDoc(doc(db, COMMANDERS_COLLECTION, commander.id), {
      customCardConfigJson: '',
      updatedByUid: actor.uid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COMMANDERS_COLLECTION}/${commander.id}`);
  }

  const updated: OmCommander = {
    ...commander,
    customCardConfigJson: '',
    updatedByUid: actor.uid,
    updatedByName: actorName,
  };

  const syncResult = await syncCommanderBirthdayToAgenda(updated, actor);
  updated.agendaEventId = syncResult.agendaEventId;
  updated.agendaCardAttachmentId = syncResult.agendaCardAttachmentId;

  return updated;
}

export async function deleteOmCommander(
  commander: OmCommander,
  actor: UserAccount
): Promise<void> {
  const eventId = commander.agendaEventId || buildCommanderEventId(commander.id);

  try {
    await deleteDoc(doc(db, COMMANDERS_COLLECTION, commander.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COMMANDERS_COLLECTION}/${commander.id}`);
  }

  // Delete linked Agenda event and card attachment
  try {
    await deleteDoc(doc(db, AGENDA_EVENTS_COLLECTION, eventId));
  } catch {
    // Non-fatal if event was already deleted manually in Agenda
  }

  if (commander.agendaCardAttachmentId) {
    void deleteSiscomAttachment(commander.agendaCardAttachmentId);
  }

  void logActivity({
    module: 'cartoes',
    action: 'delete_om_commander',
    summary: `Removeu Comandante de OM: ${formatCommanderTitleShort(commander)} (${commander.omName})`,
    actorOverride: {
      uid: actor.uid,
      username: actor.username,
      displayName: actor.displayName,
      role: actor.role,
    },
  });
}

export interface BatchUpsertCommandersResult {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  errors: string[];
  lastSavedId: string | null;
}

export async function batchUpsertCommanders(
  rows: CommanderImportDraftRow[],
  existingCommanders: OmCommander[],
  actor: UserAccount,
  onProgress?: (current: number, total: number, label: string) => void
): Promise<BatchUpsertCommandersResult> {
  const activeRows = rows.filter((r) => r.selected);
  const existingById = new Map(existingCommanders.map((c) => [c.id, c]));

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const errors: string[] = [];
  let lastSavedId: string | null = null;

  for (let i = 0; i < activeRows.length; i++) {
    const row = activeRows[i];
    const label = `${row.omName || row.fullName || `Registro ${i + 1}`}`;
    onProgress?.(i + 1, activeRows.length, `Salvando e sincronizando na Agenda: ${label}`);

    if (row.duplicateMatchId && row.duplicateAction === 'skip') {
      skippedCount++;
      continue;
    }

    const input: OmCommanderInput = {
      fullName: row.fullName,
      rank: row.rank,
      branch: row.branch,
      birthDay: parseInt(row.birthDay, 10) || 0,
      birthMonth: parseInt(row.birthMonth, 10) || 0,
      birthYear: parseInt(row.birthYear, 10) || 0,
      omName: row.omName,
    };

    try {
      if (row.duplicateMatchId && row.duplicateAction === 'update') {
        const target = existingById.get(row.duplicateMatchId);
        if (target) {
          const saved = await updateOmCommander(target, input, actor);
          existingById.set(saved.id, saved);
          lastSavedId = saved.id;
          updatedCount++;
          continue;
        }
      }

      const created = await createOmCommander(input, actor);
      existingById.set(created.id, created);
      lastSavedId = created.id;
      createdCount++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      errors.push(`${label}: ${msg}`);
    }
  }

  return {
    createdCount,
    updatedCount,
    skippedCount,
    errors,
    lastSavedId,
  };
}
