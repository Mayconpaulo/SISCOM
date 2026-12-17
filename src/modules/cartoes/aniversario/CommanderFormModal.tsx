import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, Save, ShieldCheck } from 'lucide-react';
import { MONTHS_PT } from './aniversariantesParser';
import {
  SiscomAlert,
  SiscomModal,
  SiscomPulseButton,
  nudgeRequiredField,
  useSavePulse,
} from '../../../shared/ui';
import {
  EB_BRANCH_SUGGESTIONS,
  EB_RANK_SUGGESTIONS,
  type OmCommander,
  type OmCommanderInput,
  findDuplicateCommander,
} from './commanderTypes';

interface CommanderFormModalProps {
  open: boolean;
  editingCommander: OmCommander | null;
  existingCommanders: OmCommander[];
  onClose: () => void;
  onSubmit: (
    input: OmCommanderInput,
    targetUpdateCommander?: OmCommander | null
  ) => Promise<void>;
}

export const CommanderFormModal: React.FC<CommanderFormModalProps> = ({
  open,
  editingCommander,
  existingCommanders,
  onClose,
  onSubmit,
}) => {
  const [fullName, setFullName] = useState('');
  const [rank, setRank] = useState('');
  const [branch, setBranch] = useState('');
  const [birthDay, setBirthDay] = useState('');
  const [birthMonth, setBirthMonth] = useState('1');
  const [birthYear, setBirthYear] = useState('');
  const [omName, setOmName] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const { pulsed: savedPulse, triggerPulse: triggerSavedPulse, resetPulse } = useSavePulse(1500);

  useEffect(() => {
    if (!open) return;
    resetPulse();
    setErrorMsg(null);
    if (editingCommander) {
      setFullName(editingCommander.fullName);
      setRank(editingCommander.rank);
      setBranch(editingCommander.branch);
      setBirthDay(String(editingCommander.birthDay));
      setBirthMonth(String(editingCommander.birthMonth));
      setBirthYear(editingCommander.birthYear > 0 ? String(editingCommander.birthYear) : '');
      setOmName(editingCommander.omName);
    } else {
      setFullName('');
      setRank('');
      setBranch('');
      setBirthDay('');
      setBirthMonth(String(new Date().getMonth() + 1));
      setBirthYear('');
      setOmName('');
    }
  }, [open, editingCommander, resetPulse]);

  const duplicateWarning = useMemo(() => {
    if (!open) return null;
    const others = editingCommander
      ? existingCommanders.filter((c) => c.id !== editingCommander.id)
      : existingCommanders;
    const dayNum = parseInt(birthDay, 10) || 0;
    const monthNum = parseInt(birthMonth, 10) || 0;
    return findDuplicateCommander(
      { fullName, omName, birthDay: dayNum, birthMonth: monthNum },
      others
    );
  }, [open, editingCommander, existingCommanders, fullName, omName, birthDay, birthMonth]);

  const validateAndBuildInput = (): OmCommanderInput | null => {
    const cleanName = fullName.trim();
    const cleanOm = omName.trim();
    const dayNum = parseInt(birthDay, 10);
    const monthNum = parseInt(birthMonth, 10);
    const yearNum = birthYear.trim() ? parseInt(birthYear, 10) : 0;

    if (!cleanName) {
      setErrorMsg('Informe o nome completo do comandante.');
      nudgeRequiredField('#cmd-full-name');
      return null;
    }
    if (!cleanOm) {
      setErrorMsg('Informe a Organização Militar (OM) comandada.');
      nudgeRequiredField('#cmd-om-name');
      return null;
    }
    if (!Number.isFinite(dayNum) || dayNum < 1 || dayNum > 31) {
      setErrorMsg('Informe um dia de aniversário válido (1 a 31).');
      nudgeRequiredField('#cmd-birth-day');
      return null;
    }
    if (!Number.isFinite(monthNum) || monthNum < 1 || monthNum > 12) {
      setErrorMsg('Selecione um mês de aniversário válido.');
      nudgeRequiredField('#cmd-birth-month');
      return null;
    }
    const maxDayForMonth = new Date(2024, monthNum, 0).getDate(); // leap year allows 29/02
    if (dayNum > maxDayForMonth) {
      setErrorMsg(`O mês selecionado possui no máximo ${maxDayForMonth} dias.`);
      nudgeRequiredField('#cmd-birth-day');
      return null;
    }
    if (yearNum !== 0 && (!Number.isFinite(yearNum) || yearNum < 1900 || yearNum > 2100)) {
      setErrorMsg('Informe um ano de nascimento válido (4 dígitos) ou deixe em branco.');
      nudgeRequiredField('#cmd-birth-year');
      return null;
    }

    return {
      fullName: cleanName,
      rank: rank.trim(),
      branch: branch.trim(),
      birthDay: dayNum,
      birthMonth: monthNum,
      birthYear: yearNum,
      omName: cleanOm,
    };
  };

  const handleSave = async (updateExistingTarget?: OmCommander | null) => {
    setErrorMsg(null);
    const input = validateAndBuildInput();
    if (!input) return;

    setSaving(true);
    try {
      await onSubmit(input, updateExistingTarget ?? editingCommander ?? null);
      setSaving(false);
      triggerSavedPulse();
      window.setTimeout(() => {
        onClose();
      }, 360);
    } catch (err) {
      setSaving(false);
      setErrorMsg(
        err instanceof Error ? err.message : 'Não foi possível salvar o comandante.'
      );
    }
  };

  return (
    <SiscomModal
      open={open}
      onClose={saving ? undefined : onClose}
      dismissible={!saving}
      title={editingCommander ? 'Editar Comandante de OM' : 'Novo Comandante de OM'}
      subtitle="Cadastro permanente com sincronização automática na Agenda COMSOC"
      headerIcon={
        <div className="w-9 h-9 rounded-xl bg-[#2D5A43]/30 border border-[#83B499]/35 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4 text-[#83B499]" />
        </div>
      }
      maxWidthClass="max-w-xl"
      zIndexClass="z-[110]"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSave();
        }}
        className="space-y-4"
      >
          {errorMsg && <SiscomAlert tone="error">{errorMsg}</SiscomAlert>}

          {duplicateWarning && !editingCommander && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-950/35 p-3 space-y-2">
              <p className="text-xs text-amber-200 leading-relaxed">
                <strong>Possível duplicidade detectada:</strong> {duplicateWarning.reason}.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave(duplicateWarning.commander)}
                  className="min-h-[32px] px-3 rounded-lg text-xs font-medium bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 cursor-pointer"
                >
                  Atualizar cadastro existente
                </button>
              </div>
            </div>
          )}

          {/* Posto + Arma/Quadro */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="siscom-field-label">Posto / Graduação</span>
              <input
                type="text"
                list="eb-rank-options"
                value={rank}
                onChange={(e) => setRank(e.target.value)}
                placeholder="Ex.: Cel, TC, Maj, Gen Bda"
                className="siscom-input !min-h-[40px] text-sm"
              />
              <datalist id="eb-rank-options">
                {EB_RANK_SUGGESTIONS.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </label>

            <label className="block space-y-1.5">
              <span className="siscom-field-label">Arma, Quadro ou Serviço</span>
              <input
                type="text"
                list="eb-branch-options"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="Ex.: Inf, Cav, Art, Eng, Com, Int"
                className="siscom-input !min-h-[40px] text-sm"
              />
              <datalist id="eb-branch-options">
                {EB_BRANCH_SUGGESTIONS.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </label>
          </div>

          {/* Nome completo */}
          <label className="block space-y-1.5">
            <span className="siscom-field-label">
              Nome completo <span className="text-red-400">*</span>
            </span>
            <input
              id="cmd-full-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ex.: CARLOS EDUARDO MENDES DA SILVA"
              className="siscom-input !min-h-[40px] text-sm"
            />
          </label>

          {/* OM */}
          <label className="block space-y-1.5">
            <span className="siscom-field-label">
              Organização Militar (OM) que comanda <span className="text-red-400">*</span>
            </span>
            <input
              id="cmd-om-name"
              type="text"
              required
              value={omName}
              onChange={(e) => setOmName(e.target.value)}
              placeholder="Ex.: 9ª Bda Inf Mtz, 25º BI Pqdt, 1º GAAAe"
              className="siscom-input !min-h-[40px] text-sm"
            />
          </label>

          {/* Data de nascimento / aniversário */}
          <div className="space-y-1.5">
            <span className="siscom-field-label">
              Data de nascimento / aniversário <span className="text-red-400">*</span>
            </span>
            <div className="grid grid-cols-[84px_1fr_110px] gap-2.5">
              <label className="space-y-1">
                <span className="block text-[10px] text-[#98A89F]">Dia</span>
                <input
                  id="cmd-birth-day"
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={birthDay}
                  onChange={(e) => setBirthDay(e.target.value)}
                  placeholder="DD"
                  className="siscom-input !min-h-[40px] !px-2.5 text-sm font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] text-[#98A89F]">Mês</span>
                <select
                  id="cmd-birth-month"
                  value={birthMonth}
                  onChange={(e) => setBirthMonth(e.target.value)}
                  className="siscom-input !min-h-[40px] !px-2.5 text-sm"
                >
                  {MONTHS_PT.map((monthLabel, idx) => (
                    <option key={monthLabel} value={String(idx + 1)}>
                      {String(idx + 1).padStart(2, '0')} — {monthLabel}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[10px] text-[#98A89F]">Ano (opcional)</span>
                <input
                  id="cmd-birth-year"
                  type="number"
                  min={1900}
                  max={2100}
                  value={birthYear}
                  onChange={(e) => setBirthYear(e.target.value)}
                  placeholder="AAAA"
                  className="siscom-input !min-h-[40px] !px-2.5 text-sm font-mono"
                />
              </label>
            </div>
          </div>

          <div className="rounded-xl bg-[#1D3B2C]/35 border border-[#83B499]/20 px-3.5 py-2.5 flex items-start gap-2.5">
            <CalendarCheck2 className="w-4 h-4 text-[#83B499] shrink-0 mt-0.5" />
            <p className="text-[11px] text-[#C6D4CC] leading-relaxed">
              Ao salvar, o aniversário será registrado automaticamente na{' '}
              <strong className="text-white">Agenda</strong> com recorrência anual e cartão de
              aniversário já anexado para visualização e download.
            </p>
          </div>

          {/* Actions */}
          <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-white/10">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="siscom-btn siscom-btn-secondary text-xs"
            >
              Cancelar
            </button>
            <SiscomPulseButton
              type="submit"
              loading={saving}
              confirmed={savedPulse}
              icon={<Save className="w-3.5 h-3.5" />}
              label={editingCommander ? 'Salvar alterações' : 'Cadastrar comandante'}
              loadingLabel="Salvando e sincronizando..."
              confirmedLabel="Salvo"
              className="siscom-btn siscom-btn-primary text-xs"
            />
          </div>
        </form>
    </SiscomModal>
  );
};
