import React, { useEffect, useState } from 'react';
import { Download, FileText, Image as ImageIcon } from 'lucide-react';
import { MaskReveal, SiscomAlert, SiscomModal, SiscomSpinner } from '../../shared/ui';
import type { GoogleEventAttachment } from './agendaTypes';
import {
  LoadedSiscomAttachment,
  extractSiscomAttachmentId,
  formatAttachmentBytes,
  loadSiscomAttachmentBlob,
} from './agendaAttachments';

interface AgendaAttachmentPreviewModalProps {
  attachment: GoogleEventAttachment | null;
  onClose: () => void;
}

export const AgendaAttachmentPreviewModal: React.FC<AgendaAttachmentPreviewModalProps> = ({
  attachment,
  onClose,
}) => {
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState<LoadedSiscomAttachment | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment) {
      setLoaded(null);
      setError(null);
      setLoading(false);
      return;
    }

    const attId = extractSiscomAttachmentId(attachment.fileUrl);
    if (!attId) {
      setError('Identificador de anexo inválido.');
      setLoaded(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setLoaded(null);

    loadSiscomAttachmentBlob(attId)
      .then((res) => {
        if (!cancelled) {
          setLoaded(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Não foi possível carregar o anexo.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [attachment]);

  const mime = loaded?.mimeType || attachment?.mimeType || '';
  const isImage = mime.startsWith('image/');
  const isPdf = mime === 'application/pdf' || (loaded?.fileName || attachment?.title || '').toLowerCase().endsWith('.pdf');

  return (
    <SiscomModal
      open={Boolean(attachment)}
      onClose={onClose}
      title={attachment?.title || 'Anexo'}
      maxWidthClass="max-w-3xl"
      zIndexClass="z-[70]"
    >
      <div className="space-y-4">
        {loading && (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-[#B7C2BC]">
            <SiscomSpinner className="w-6 h-6" tone="gold" />
            <span>Carregando anexo...</span>
          </div>
        )}

        {error && !loading && (
          <SiscomAlert tone="error">{error}</SiscomAlert>
        )}

        {loaded && !loading && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#B7C2BC] border-b border-white/10 pb-2.5">
              <div className="inline-flex items-center gap-2 min-w-0">
                {isImage ? (
                  <ImageIcon className="w-4 h-4 text-[#E5C17B] shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-[#83B499] shrink-0" />
                )}
                <span className="truncate font-medium text-[#E8EEEA]">{loaded.fileName}</span>
                <span className="font-mono text-[11px] text-[#8FA097] shrink-0">
                  ({formatAttachmentBytes(loaded.sizeBytes)})
                </span>
              </div>
              <a
                href={loaded.blobUrl}
                download={loaded.fileName}
                className="siscom-btn siscom-btn-gold !min-h-[34px] !px-3 text-xs shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar</span>
              </a>
            </div>

            {isImage ? (
              <div className="rounded-xl bg-black/40 border border-white/10 p-2 flex items-center justify-center overflow-hidden">
                <MaskReveal revealKey={loaded.blobUrl} className="flex items-center justify-center">
                  <img
                    src={loaded.blobUrl}
                    alt={loaded.fileName}
                    className="max-h-[68vh] w-auto max-w-full object-contain rounded-lg"
                  />
                </MaskReveal>
              </div>
            ) : isPdf ? (
              <div className="rounded-xl overflow-hidden border border-white/12 bg-white">
                <iframe
                  src={loaded.blobUrl}
                  title={loaded.fileName}
                  className="w-full h-[68vh] border-0"
                />
              </div>
            ) : (
              <div className="rounded-xl siscom-liquid-subcard py-10 px-4 text-center space-y-3">
                <FileText className="w-10 h-10 text-[#E5C17B] mx-auto" />
                <p className="text-xs text-[#D6E1DB]">
                  Clique em <strong>Baixar</strong> para abrir este arquivo no seu dispositivo.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </SiscomModal>
  );
};
