import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { OperationType, auth, db, handleFirestoreError } from '../../../core/auth/firebase';
import { logActivity } from '../../../core/audit/activityLogger';
import type { UserAccount } from '../../../core/auth/authService';
import {
  type CartaoLivreConfig,
  type CustomCardTemplate,
  sanitizeCartaoLivreConfig,
} from './cartaoLivreTypes';

const COLLECTION_NAME = 'custom_card_templates';

function generateTemplateId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 10);
  return `tpl_${ts}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampSingleLine(value: string, maxLen: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function subscribeCustomCardTemplates(
  onData: (templates: CustomCardTemplate[]) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(collection(db, COLLECTION_NAME), where('sectionScope', '==', 'comsoc'));

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const data = d.data() as CustomCardTemplate;
          return {
            ...data,
            id: d.id,
            config: sanitizeCartaoLivreConfig(data.config),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      onData(list);
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error(String(err)));
      } else {
        try {
          handleFirestoreError(err, OperationType.LIST, COLLECTION_NAME);
        } catch {
          // Structured error logged via handleFirestoreError
        }
      }
    }
  );
}

export async function createCustomCardTemplate(
  rawName: string,
  rawConfig: CartaoLivreConfig,
  actor: UserAccount
): Promise<CustomCardTemplate> {
  const name = clampSingleLine(rawName, 60);
  if (!name) {
    throw new Error('Informe um nome para o modelo de cartão.');
  }

  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sua sessão expirou. Recarregue a página e faça login novamente.');
  }

  const id = generateTemplateId();
  const actorUid = currentUser.uid;
  const actorName = clampSingleLine(actor.displayName || actor.username, 80) || 'Usuário';
  const config = sanitizeCartaoLivreConfig(rawConfig);

  const payload = {
    id,
    name,
    config,
    sectionScope: 'comsoc' as const,
    createdByUid: actorUid,
    createdByName: actorName,
    updatedByUid: actorUid,
    updatedByName: actorName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLLECTION_NAME, id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COLLECTION_NAME}/${id}`);
  }

  void logActivity({
    module: 'cartoes',
    action: 'create_card_template',
    summary: `Criou modelo de cartão "${name}"`,
    actorOverride: {
      uid: actorUid,
      username: actor.username,
      displayName: actor.displayName,
      role: actor.role,
    },
  });

  return {
    ...payload,
    createdAt: undefined,
    updatedAt: undefined,
  };
}

export async function updateCustomCardTemplate(
  existing: CustomCardTemplate,
  rawName: string,
  rawConfig: CartaoLivreConfig,
  actor: UserAccount
): Promise<CustomCardTemplate> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Sua sessão expirou. Recarregue a página e faça login novamente.');
  }

  const name = clampSingleLine(rawName, 60);
  if (!name) {
    throw new Error('Informe um nome para o modelo de cartão.');
  }

  const templateId = (existing.id || '').trim();
  if (!templateId) {
    throw new Error('Identificador do modelo inválido. Recarregue a página e tente novamente.');
  }

  const actorUid = currentUser.uid;
  const actorName = clampSingleLine(actor.displayName || actor.username, 80) || 'Usuário';
  const config = sanitizeCartaoLivreConfig(rawConfig);

  try {
    await updateDoc(doc(db, COLLECTION_NAME, templateId), {
      name,
      config,
      updatedByUid: actorUid,
      updatedByName: actorName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COLLECTION_NAME}/${templateId}`);
  }

  void logActivity({
    module: 'cartoes',
    action: 'update_card_template',
    summary: `Atualizou modelo de cartão "${name}"`,
    actorOverride: {
      uid: actorUid,
      username: actor.username,
      displayName: actor.displayName,
      role: actor.role,
    },
  });

  return {
    ...existing,
    id: templateId,
    name,
    config,
    updatedByUid: actorUid,
    updatedByName: actorName,
  };
}

export async function deleteCustomCardTemplate(
  template: CustomCardTemplate,
  actor: UserAccount
): Promise<void> {
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, template.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COLLECTION_NAME}/${template.id}`);
  }

  void logActivity({
    module: 'cartoes',
    action: 'delete_card_template',
    summary: `Removeu modelo de cartão "${template.name}"`,
    actorOverride: {
      uid: actor.uid,
      username: actor.username,
      displayName: actor.displayName,
      role: actor.role,
    },
  });
}
