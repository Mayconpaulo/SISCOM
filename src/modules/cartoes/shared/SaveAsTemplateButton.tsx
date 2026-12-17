import React, { useState } from 'react';
import { BookmarkPlus, CheckCircle2, Sparkles } from 'lucide-react';
import { useAuth } from '../../../core/auth/AuthContext';
import {
  SiscomAlert,
  SiscomElasticSwitch,
  SiscomModal,
  SiscomProgressButton,
  nudgeRequiredField,
} from '../../../shared/ui';
import { useSiscomToast } from '../../../shared/UndoToastContext';
import { createCustomCardTemplate } from '../livre/cartaoLivreStore';
import type { CartaoLivreConfig } from '../livre/cartaoLivreTypes';
import { useCartaoModels } from './CartaoModelsContext';

export interface SaveAsTemplateButtonProps {
  isModified: boolean;
  suggestedName: string;
  buildConfig: () => CartaoLivreConfig;
  compact?: boolean;
}

export const SaveAsTemplateButton: React.FC<SaveAsTemplateButtonProps> = ({
  isModified,
  suggestedName,
  buildConfig,
  compact = false,
}) => {
  const { account } = useAuth();
  const { registerAndSelectTemplate } = useCartaoModels();
  const { showToast } = useSiscomToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [openAfterSave, setOpenAfterSave] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedSuccessName, setSavedSuccessName] = useState<string | null>(null);

  const handleOpenModal = () => {
    setTemplateName(suggestedName.slice(0, 60));
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleConfirmSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) {
      setErrorMsg('Faça login para salvar novos modelos de cartão.');
      return;
    }
    const trimmed = templateName.trim();
    if (!trimmed) {
      setErrorMsg('Informe um nome para o novo modelo.');
      nudgeRequiredField('#cartao-new-template-name');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const config = buildConfig();
      const created = await createCustomCardTemplate(trimmed, config, account);
      setModalOpen(false);
      registerAndSelectTemplate(created, openAfterSave);
      showToast({
        message: `Modelo "${created.name}" salvo na biblioteca.`,
        tone: 'success',
      });
      if (!openAfterSave) {
        setSavedSuccessName(created.name);
        window.setTimeout(() => setSavedSuccessName(null), 4000);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar novo modelo.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={handleOpenModal}
          className={`min-h-[36px] px-3 rounded-lg inline-flex items-center gap-1.5 text-xs font-medium border transition-all cursor-pointer whitespace-nowrap ${
            isModified
              ? 'bg-[#C9A961]/20 border-[#E5C17B]/55 text-[#F6E2B0] hover:bg-[#C9A961]/30'
              : 'bg-white/[0.05] border-white/15 text-[#D8E2DC] hover:bg-white/[0.1] hover:border-white/25'
          }`}
        >
          <BookmarkPlus className="w-3.5 h-3.5 text-[#E5C17B]" />
          <span>Criar novo modelo</span>
        </button>
      ) : (
        <div className="space-y-2">
          {isModified ? (
            <div className="rounded-xl border border-[#C9A961]/45 bg-[#2A2213]/60 px-3 py-2.5 space-y-2 shadow-[inset_0_1px_0_rgba(255,244,214,0.12)]">
              <div className="flex items-start gap-2">
                <Sparkles className="w-3.5 h-3.5 text-[#E5C17B] shrink-0 mt-0.5" />
                <p className="text-[11px] leading-snug text-[#F4E3B8]">
                  Você alterou este cartão. Salve como um novo modelo reutilizável para usar depois.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenModal}
                className="siscom-btn w-full !min-h-[38px] text-xs font-semibold bg-[#C9A961]/25 hover:bg-[#C9A961]/35 border border-[#E5C17B]/55 text-[#FFF2D1] cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-[#E5C17B]" />
                <span>Criar novo modelo a partir deste</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleOpenModal}
              className="siscom-btn siscom-btn-secondary w-full !min-h-[38px] text-xs cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[#E5C17B]" />
              <span>Criar novo modelo a partir deste</span>
            </button>
          )}

          {savedSuccessName && (
            <div className="flex items-center gap-1.5 text-[11px] text-[#83B499] px-1">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Modelo &ldquo;{savedSuccessName}&rdquo; salvo!</span>
            </div>
          )}
        </div>
      )}

      <SiscomModal
        open={modalOpen}
        onClose={() => {
          if (!isSaving) setModalOpen(false);
        }}
        title="Criar novo modelo de cartão"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleConfirmSave} className="space-y-4">
          <p className="text-xs leading-relaxed text-[#B8C4BD]">
            O cartão atual será salvo na biblioteca de <strong>Modelos salvos</strong> (Cartão Livre)
            com todos os textos, assinatura e configurações para reutilização e edição livre.
          </p>

          <label className="block space-y-1.5">
            <span className="siscom-field-label">Nome do novo modelo</span>
            <input
              id="cartao-new-template-name"
              type="text"
              maxLength={60}
              autoFocus
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Ex.: Boas-Vindas Visitantes, Promoção Oficiais..."
              className="siscom-input text-sm"
            />
          </label>

          <div className="flex items-center justify-between gap-2.5 text-xs text-[#D5E0D9] select-none">
            <span>Abrir o novo modelo imediatamente após salvar</span>
            <SiscomElasticSwitch
              checked={openAfterSave}
              onChange={setOpenAfterSave}
              size="sm"
              ariaLabel="Abrir o novo modelo imediatamente após salvar"
            />
          </div>

          {errorMsg && <SiscomAlert tone="error">{errorMsg}</SiscomAlert>}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={isSaving}
              className="siscom-btn siscom-btn-secondary !min-h-[38px] px-4 text-xs cursor-pointer"
            >
              Cancelar
            </button>
            <SiscomProgressButton
              type="submit"
              actionKind="save"
              loading={isSaving}
              disabled={!templateName.trim()}
              icon={<BookmarkPlus className="w-3.5 h-3.5" />}
              label="Salvar modelo"
              loadingLabel="Salvando..."
              doneLabel="Salvo"
              className="siscom-btn siscom-btn-primary !min-h-[38px] px-4 text-xs cursor-pointer"
            />
          </div>
        </form>
      </SiscomModal>
    </>
  );
};
