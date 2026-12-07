import React, { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  CalendarRange,
  Check,
  CheckCircle2,
  Compass,
  HeartPulse,
  Palmtree,
  Shield,
  Trash2,
} from 'lucide-react';
import { SiscomSpinner } from '../../shared/ui';
import {
  EFETIVO_STATUS_META,
  EFETIVO_STATUS_ORDER,
  EfetivoRecord,
  EfetivoStatus,
  addDaysToKey,
  formatFullPtBrDate,
} from './efetivoTypes';

interface EfetivoStatusFormProps {
  defaultDateKey: string;
  initialRecord?: EfetivoRecord | null;
  submitLabel?: string;
  secondaryLabel?: string;
  onSecondary?: () => void;
  onDelete?: () => Promise<void>;
  compact?: boolean;
  onSubmit: (payload: {
    status: EfetivoStatus;
    detail: string;
    startDate: string;
    endDate: string;
  }) => Promise<void>;
}

const STATUS_ICONS: Record<EfetivoStatus, React.ReactNode> = {
  pronto: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  servico: <Shield className="w-4 h-4 shrink-0" />,
  dispensado: <Briefcase className="w-4 h-4 shrink-0" />,
  missao: <Compass className="w-4 h-4 shrink-0" />,
  baixado: <HeartPulse className="w-4 h-4 shrink-0" />,
  ferias: <Palmtree className="w-4 h-4 shrink-0" />,
};

export const EfetivoStatusForm: React.FC<EfetivoStatusFormProps> = ({
  defaultDateKey,
  initialRecord,
  submitLabel = 'Confirmar',
  secondaryLabel,
  onSecondary,
  onDelete,
  compact = false,
  onSubmit,
}) => {
  const [status, setStatus] = useState<EfetivoStatus>(initialRecord?.status ?? 'pronto');
  const [detail, setDetail] = useState<string>(initialRecord?.detail ?? '');
  const [startDate, setStartDate] = useState<string>(
    initialRecord?.startDate ?? defaultDateKey
  );
  const [endDate, setEndDate] = useState<string>(
    initialRecord?.endDate ?? defaultDateKey
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStatus(initialRecord?.status ?? 'pronto');
    setDetail(initialRecord?.detail ?? '');
    setStartDate(initialRecord?.startDate ?? defaultDateKey);
    setEndDate(initialRecord?.endDate ?? defaultDateKey);
    setErrorMsg(null);
  }, [initialRecord?.id, initialRecord?.status, initialRecord?.detail, initialRecord?.startDate, initialRecord?.endDate, defaultDateKey]);

  const meta = EFETIVO_STATUS_META[status];

  const handleSelectStatus = (next: EfetivoStatus) => {
    setStatus(next);
    setErrorMsg(null);
    const nextMeta = EFETIVO_STATUS_META[next];
    if (nextMeta.needsPeriod) {
      if (!startDate) setStartDate(defaultDateKey);
      if (!endDate || endDate < (startDate || defaultDateKey)) {
        setEndDate(addDaysToKey(startDate || defaultDateKey, next === 'ferias' ? 14 : 2));
      }
    } else {
      setStartDate(defaultDateKey);
      setEndDate(defaultDateKey);
    }
    if (nextMeta.needsDetail) {
      window.setTimeout(() => detailInputRef.current?.focus(), 40);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDetail = detail.trim();

    if (meta.needsDetail && !cleanDetail) {
      setErrorMsg(
        status === 'servico'
          ? 'Digite qual serviço antes de salvar.'
          : 'Digite qual missão antes de salvar.'
      );
      detailInputRef.current?.focus();
      return;
    }

    const effectiveStart = meta.needsPeriod ? startDate || defaultDateKey : defaultDateKey;
    const effectiveEnd = meta.needsPeriod ? endDate || effectiveStart : effectiveStart;

    if (effectiveEnd < effectiveStart) {
      setErrorMsg('A data final não pode ser anterior à data inicial.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await onSubmit({
        status,
        detail: cleanDetail,
        startDate: effectiveStart,
        endDate: effectiveEnd,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!onDelete) return;
    setDeleting(true);
    setErrorMsg(null);
    try {
      await onDelete();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao remover registro.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* 6 Status Options Grid */}
      <div className={`grid ${compact ? 'grid-cols-2 gap-1.5' : 'grid-cols-2 sm:grid-cols-3 gap-2'}`}>
        {EFETIVO_STATUS_ORDER.map((key) => {
          const item = EFETIVO_STATUS_META[key];
          const active = status === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectStatus(key)}
              className={`min-h-[42px] px-3 py-2 rounded-xl border text-left flex items-center gap-2 transition-all cursor-pointer ${
                active
                  ? `${item.buttonActiveClass} shadow-[0_6px_18px_rgba(0,0,0,0.35)]`
                  : 'bg-[#0B120E]/80 border-white/[0.09] text-[#BAC8C0] hover:border-white/[0.22] hover:text-[#F0F5F2]'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`} />
              <span className="opacity-90">{STATUS_ICONS[key]}</span>
              <span className="text-xs font-semibold truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Text input for Serviço / Missão */}
      {meta.needsDetail && (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium uppercase tracking-wider text-[#DFBC75]">
            {meta.detailLabel}
          </label>
          <input
            ref={detailInputRef}
            type="text"
            maxLength={160}
            value={detail}
            onChange={(e) => {
              setDetail(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder={meta.detailPlaceholder}
            className="siscom-input !min-h-[42px] text-sm"
          />
        </div>
      )}

      {/* Period date range for Baixado / Férias */}
      {meta.needsPeriod && (
        <div className="rounded-xl border border-white/[0.1] bg-[#0A110D]/75 p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#E5C17B]">
            <CalendarRange className="w-4 h-4 shrink-0" />
            <span>
              Período de {meta.label.toLowerCase()} (dispensa informar novamente durante esses dias)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                Data inicial
              </span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setStartDate(val);
                  if (val && endDate && endDate < val) {
                    setEndDate(val);
                  }
                  if (errorMsg) setErrorMsg(null);
                }}
                className="siscom-input !min-h-[38px] text-xs tabular-nums"
              />
            </label>

            <label className="space-y-1">
              <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                Data final
              </span>
              <input
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="siscom-input !min-h-[38px] text-xs tabular-nums"
              />
            </label>
          </div>

          {startDate && endDate && endDate >= startDate && (
            <p className="text-[11px] text-[#9EB0A6]">
              Registrado de <strong className="text-[#E7EFEA]">{formatFullPtBrDate(startDate)}</strong>{' '}
              até <strong className="text-[#E7EFEA]">{formatFullPtBrDate(endDate)}</strong>.
            </p>
          )}

          <div className="space-y-1 pt-0.5">
            <label className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
              {meta.detailLabel}
            </label>
            <input
              type="text"
              maxLength={160}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder={meta.detailPlaceholder}
              className="siscom-input !min-h-[38px] text-xs"
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <p className="text-xs text-red-300 bg-red-500/12 border border-red-400/30 rounded-lg px-3 py-2">
          {errorMsg}
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          {onDelete && initialRecord && (
            <button
              type="button"
              disabled={deleting || saving}
              onClick={() => void handleDeleteClick()}
              className="siscom-btn siscom-btn-secondary !min-h-[38px] !px-3 text-xs text-red-300 hover:border-red-400/50"
            >
              {deleting ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
              <span>Remover</span>
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button
              type="button"
              disabled={saving || deleting}
              onClick={onSecondary}
              className="siscom-btn siscom-btn-secondary !min-h-[38px] !px-3.5 text-xs"
            >
              {secondaryLabel}
            </button>
          )}
        </div>

        <button
          type="submit"
          disabled={saving || deleting}
          className="siscom-btn siscom-btn-primary !min-h-[38px] !px-4 text-xs ml-auto"
        >
          {saving ? <SiscomSpinner className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
          <span>{submitLabel}</span>
        </button>
      </div>
    </form>
  );
};
