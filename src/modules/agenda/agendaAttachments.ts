import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../../core/auth/firebase';
import type { GoogleEventAttachment } from './agendaTypes';

export const SISCOM_ATTACHMENT_SCHEME = 'siscom-attachment://';

const ATTACHMENTS_COLLECTION = 'agenda_attachments';
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB (fits safely in <= 20 chunks of 520k base64 chars)
const CHUNK_BASE64_SIZE = 520_000;
const MAX_CHUNKS = 20;

export interface LoadedSiscomAttachment {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  blobUrl: string;
  blob?: Blob;
}

interface AttachmentMetaDoc {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  totalChunks: number;
  sectionScope: 'comsoc';
  uploadedByUid: string;
  uploadedByName: string;
}

interface AttachmentChunkDoc {
  index: number;
  attachmentId: string;
  dataBase64: string;
  sectionScope: 'comsoc';
  uploadedByUid: string;
}

const attachmentBlobCache = new Map<string, LoadedSiscomAttachment>();

export function isSiscomAttachmentUrl(url?: string): boolean {
  return Boolean(url && url.startsWith(SISCOM_ATTACHMENT_SCHEME));
}

export function extractSiscomAttachmentId(url?: string): string | null {
  if (!isSiscomAttachmentUrl(url) || !url) return null;
  const raw = url.slice(SISCOM_ATTACHMENT_SCHEME.length).trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(raw)) return null;
  return raw;
}

export function hasSiscomOnlyAttachments(attachmentsJson?: string): boolean {
  if (!attachmentsJson || !attachmentsJson.includes(SISCOM_ATTACHMENT_SCHEME)) {
    return false;
  }
  try {
    const parsed = JSON.parse(attachmentsJson) as Array<{ fileUrl?: string }>;
    return Array.isArray(parsed) && parsed.some((att) => isSiscomAttachmentUrl(att?.fileUrl));
  } catch {
    return false;
  }
}

export function formatAttachmentBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function generateAttachmentId(): string {
  const ts = Date.now().toString(36);
  const rnd = Math.random().toString(36).slice(2, 10);
  return `att_${ts}_${rnd}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) {
    return file.type.trim().slice(0, 120);
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.ppt') || lower.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (lower.endsWith('.txt')) return 'text/plain';
  return 'application/octet-stream';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function compressImageIfNeeded(
  file: File,
  mimeType: string
): Promise<{ blob: Blob; mimeType: string }> {
  if (
    !mimeType.startsWith('image/') ||
    mimeType === 'image/svg+xml' ||
    mimeType === 'image/gif' ||
    file.size <= 420 * 1024 ||
    typeof document === 'undefined'
  ) {
    return { blob: file, mimeType };
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Falha ao ler a imagem.'));
      el.src = objectUrl;
    });

    const maxEdge = 1800;
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (width > maxEdge || height > maxEdge) {
      if (width >= height) {
        height = Math.max(1, Math.round((height * maxEdge) / width));
        width = maxEdge;
      } else {
        width = Math.max(1, Math.round((width * maxEdge) / height));
        height = maxEdge;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { blob: file, mimeType };

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const outMime = 'image/jpeg';
    const encodeAt = (quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), outMime, quality));

    let compressed = await encodeAt(0.84);
    if (compressed && compressed.size > 1.5 * 1024 * 1024) {
      compressed = await encodeAt(0.72);
    }
    if (compressed && compressed.size < file.size) {
      return { blob: compressed, mimeType: outMime };
    }
    return { blob: file, mimeType };
  } catch {
    return { blob: file, mimeType };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function uploadAgendaAttachmentToFirestore(
  file: File,
  actor: { uid: string; username?: string; displayName?: string }
): Promise<GoogleEventAttachment> {
  if (!actor?.uid) {
    throw new Error('Faça login no SISCOM para enviar anexos.');
  }

  const rawMime = inferMimeType(file);
  const { blob, mimeType } = await compressImageIfNeeded(file, rawMime);

  if (blob.size <= 0) {
    throw new Error(`O arquivo "${file.name}" está vazio.`);
  }
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      `O arquivo "${file.name}" ultrapassa o limite de 8 MB para envio direto pelo SISCOM. Conecte o Google Drive para arquivos maiores.`
    );
  }

  const buffer = await blob.arrayBuffer();
  const fullBase64 = arrayBufferToBase64(buffer);
  const chunks: string[] = [];
  for (let offset = 0; offset < fullBase64.length; offset += CHUNK_BASE64_SIZE) {
    chunks.push(fullBase64.slice(offset, offset + CHUNK_BASE64_SIZE));
  }

  if (chunks.length === 0 || chunks.length > MAX_CHUNKS) {
    throw new Error(`O arquivo "${file.name}" é muito grande para o armazenamento direto.`);
  }

  const attachmentId = generateAttachmentId();
  const cleanFileName = (file.name || 'anexo').trim().slice(0, 180) || 'anexo';
  const actorName =
    (actor.displayName || actor.username || 'Usuário').trim().slice(0, 80) || 'Usuário';

  try {
    await setDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId), {
      id: attachmentId,
      fileName: cleanFileName,
      mimeType: mimeType.slice(0, 120),
      sizeBytes: Math.round(blob.size),
      totalChunks: chunks.length,
      sectionScope: 'comsoc',
      uploadedByUid: actor.uid,
      uploadedByName: actorName,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${ATTACHMENTS_COLLECTION}/${attachmentId}`);
  }

  try {
    const batchSize = 4;
    for (let i = 0; i < chunks.length; i += batchSize) {
      const slice = chunks.slice(i, i + batchSize);
      await Promise.all(
        slice.map((dataBase64, relIdx) => {
          const idx = i + relIdx;
          return setDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId, 'chunks', `chunk_${idx}`), {
            index: idx,
            attachmentId,
            dataBase64,
            sectionScope: 'comsoc',
            uploadedByUid: actor.uid,
            createdAt: serverTimestamp(),
          });
        })
      );
    }
  } catch (err) {
    // Best-effort rollback of parent metadata doc if chunk upload fails
    void deleteDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId)).catch(() => {});
    handleFirestoreError(
      err,
      OperationType.CREATE,
      `${ATTACHMENTS_COLLECTION}/${attachmentId}/chunks`
    );
  }

  // Prime in-memory cache so opening immediately after upload is instant
  const blobUrl = URL.createObjectURL(blob);
  attachmentBlobCache.set(attachmentId, {
    attachmentId,
    fileName: cleanFileName,
    mimeType,
    sizeBytes: blob.size,
    blobUrl,
    blob,
  });

  return {
    title: cleanFileName,
    fileUrl: `${SISCOM_ATTACHMENT_SCHEME}${attachmentId}`,
    mimeType,
    fileId: attachmentId,
  };
}

export async function loadSiscomAttachmentBlob(
  attachmentId: string
): Promise<LoadedSiscomAttachment> {
  const cached = attachmentBlobCache.get(attachmentId);
  if (cached) return cached;

  const metaSnap = await getDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId));
  if (!metaSnap.exists()) {
    throw new Error('Anexo não encontrado ou removido.');
  }

  const meta = metaSnap.data() as AttachmentMetaDoc;
  const totalChunks = Math.max(1, Math.min(MAX_CHUNKS, Number(meta.totalChunks) || 1));

  const chunkSnaps = await Promise.all(
    Array.from({ length: totalChunks }, (_, idx) =>
      getDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId, 'chunks', `chunk_${idx}`))
    )
  );

  const orderedBase64: string[] = [];
  for (let i = 0; i < chunkSnaps.length; i++) {
    const snap = chunkSnaps[i];
    if (!snap.exists()) {
      throw new Error('Conteúdo do anexo incompleto.');
    }
    const chunkData = snap.data() as AttachmentChunkDoc;
    orderedBase64.push(chunkData.dataBase64 || '');
  }

  const bytes = base64ToUint8Array(orderedBase64.join(''));
  const mimeType = meta.mimeType || 'application/octet-stream';
  const blob = new Blob([bytes], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);

  const loaded: LoadedSiscomAttachment = {
    attachmentId,
    fileName: meta.fileName || 'anexo',
    mimeType,
    sizeBytes: meta.sizeBytes || bytes.byteLength,
    blobUrl,
    blob,
  };

  attachmentBlobCache.set(attachmentId, loaded);
  return loaded;
}

export async function loadSiscomAttachmentFile(attachmentId: string): Promise<File> {
  const loaded = await loadSiscomAttachmentBlob(attachmentId);
  let blob = loaded.blob;
  if (!blob) {
    const resp = await fetch(loaded.blobUrl);
    blob = await resp.blob();
  }
  return new File([blob], loaded.fileName || 'anexo', {
    type: loaded.mimeType || blob.type || 'application/octet-stream',
  });
}

export async function deleteSiscomAttachment(attachmentId: string): Promise<void> {
  try {
    const cached = attachmentBlobCache.get(attachmentId);
    if (cached) {
      URL.revokeObjectURL(cached.blobUrl);
      attachmentBlobCache.delete(attachmentId);
    }

    const metaSnap = await getDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId));
    if (!metaSnap.exists()) return;
    const meta = metaSnap.data() as AttachmentMetaDoc;
    const totalChunks = Math.max(1, Math.min(MAX_CHUNKS, Number(meta.totalChunks) || 1));

    await Promise.allSettled(
      Array.from({ length: totalChunks }, (_, idx) =>
        deleteDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId, 'chunks', `chunk_${idx}`))
      )
    );
    await deleteDoc(doc(db, ATTACHMENTS_COLLECTION, attachmentId));
  } catch {
    // Non-fatal cleanup
  }
}
