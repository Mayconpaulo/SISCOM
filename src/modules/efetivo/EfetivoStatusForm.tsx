import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  HeartPulse,
  Info,
  Layers,
  LogOut,
  Palmtree,
  Shield,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  SiscomHoldConfirmButton,
  SiscomProgressButton,
} from '../../shared/ui';
import { useEfetivo } from './EfetivoContext';
import {
  EfetivoRecord,
  EfetivoStatus,
  addDaysToKey,
  formatFullPtBrDate,
  formatLocalDateKey,
  formatShortPtBrDate,
  getRecordStatuses,
  statusesToSheetCode,
} from './efetivoTypes';

interface EfetivoStatusFormProps {
  defaultDateKey: string;
  todayKey?: string;
  allowDateChange?: boolean;
  onDateChange?: (nextDateKey: string) => void;
  initialRecord?: EfetivoRecord | null;
  submitLabel?: string;
  secondaryLabel?: string;
  onSecondary?: () => void;
  onDelete?: () => Promise<void>;
  compact?: boolean;
  onSubmit: (payload: {
    status: EfetivoStatus;
    secondaryStatuses: EfetivoStatus[];
    detail: string;
    startDate: string;
    endDate: string;
  }) => Promise<void>;
}

const STATUS_ICONS: Record<string, React.ReactNode> = {
  pronto: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  expediente: <ClipboardCheck className="w-4 h-4 shrink-0" />,
  adm: <Building2 className="w-4 h-4 shrink-0" />,
  servico: <Shield className="w-4 h-4 shrink-0" />,
  saindo_servico: <LogOut className="w-4 h-4 shrink-0" />,
  dispensado: <Briefcase className="w-4 h-4 shrink-0" />,
  missao: <Compass className="w-4 h-4 shrink-0" />,
  baixado: <HeartPulse className="w-4 h-4 shrink-0" />,
  ferias: <Palmtree className="w-4 h-4 shrink-0" />,
};

export const EfetivoStatusForm: React.FC<EfetivoStatusFormProps> = ({
  defaultDateKey,
  todayKey,
  allowDateChange = false,
  onDateChange,
  initialRecord,
  submitLabel = 'Confirmar',
  secondaryLabel,
  onSecondary,
  onDelete,
  compact = false,
  onSubmit,
}) => {
  const { activeStatuses, efetivoConfig, resolveStatusMeta } = useEfetivo();
  const defaultStatusValue: EfetivoStatus = activeStatuses[0]?.value ?? 'pronto';
  const effectiveTodayKey = todayKey || formatLocalDateKey(new Date());

  const initialStatusesKey = useMemo(() => {
    const list = getRecordStatuses(initialRecord);
    return list.length > 0 ? list.join('|') : defaultStatusValue;
  }, [initialRecord, defaultStatusValue]);

  const [selectedStatuses, setSelectedStatuses] = useState<EfetivoStatus[]>(() => {
    const list = getRecordStatuses(initialRecord);
    return list.length > 0 ? list : [defaultStatusValue];
  });
  const [detail, setDetail] = useState<string>(initialRecord?.detail ?? '');
  const [startDate, setStartDate] = useState<string>(
    initialRecord && !initialRecord.isAutoDerived ? initialRecord.startDate : defaultDateKey
  );
  const [endDate, setEndDate] = useState<string>(
    initialRecord && !initialRecord.isAutoDerived ? initialRecord.endDate : defaultDateKey
  );
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const detailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const list = getRecordStatuses(initialRecord);
    setSelectedStatuses(list.length > 0 ? list : [defaultStatusValue]);
    setDetail(initialRecord?.detail ?? '');
    setStartDate(
      initialRecord && !initialRecord.isAutoDerived ? initialRecord.startDate : defaultDateKey
    );
    setEndDate(
      initialRecord && !initialRecord.isAutoDerived ? initialRecord.endDate : defaultDateKey
    );
    setErrorMsg(null);
  }, [
    initialRecord?.id,
    initialStatusesKey,
    initialRecord?.detail,
    initialRecord?.startDate,
    initialRecord?.endDate,
    initialRecord?.isAutoDerived,
    defaultDateKey,
    defaultStatusValue,
  ]);

  const selectedMetas = useMemo(
    () => selectedStatuses.map((s) => resolveStatusMeta(s)),
    [selectedStatuses, resolveStatusMeta]
  );
  const detailMeta = useMemo(
    () => selectedMetas.find((m) => m.needsDetail) ?? null,
    [selectedMetas]
  );
  const periodMeta = useMemo(
    () => selectedMetas.find((m) => m.needsPeriod) ?? null,
    [selectedMetas]
  );
  const resetFolgaMeta = useMemo(
    () => selectedMetas.find((m) => m.resetsFolga) ?? null,
    [selectedMetas]
  );
  const hasServico = selectedStatuses.includes('servico');
  const isAutoRecord = Boolean(initialRecord?.isAutoDerived);
  const activeSingleDate = startDate || defaultDateKey;
  const nextDayAfterServico = addDaysToKey(activeSingleDate, 1);

  const handleChangeSingleDate = (nextKey: string) => {
    if (!nextKey) return;
    setStartDate(nextKey);
    setEndDate(nextKey);
    setErrorMsg(null);
    onDateChange?.(nextKey);
  };

  const handleToggleStatus = (clicked: EfetivoStatus) => {
    setErrorMsg(null);
    const alreadySelected = selectedStatuses.includes(clicked);
    const clickedMeta = resolveStatusMeta(clicked);

    let nextList: EfetivoStatus[];
    if (alreadySelected) {
      // Always keep at least 1 status selected
      if (selectedStatuses.length <= 1) return;
      nextList = selectedStatuses.filter((s) => s !== clicked);
    } else {
      if (selectedStatuses.length >= 5) {
        setErrorMsg('Selecione no máximo 5 situações simultâneas no mesmo dia.');
        return;
      }
      nextList = [...selectedStatuses, clicked];
    }

    // Order SSV first if combined, and if a status needs detail (servico/missao) put it first unless SSV is present
    // Wait: Firestore rule checks `!(data.status in ['servico', 'missao']) || data.detail.size() >= 1`,
    // and our client validates detail whenever ANY selected status needs detail, so keeping insertion order with SSV first is super clean!
    nextList = [...nextList].sort((a, b) => {
      if (a === 'saindo_servico' && b !== 'saindo_servico') return -1;
      if (b === 'saindo_servico' && a !== 'saindo_servico') return 1;
      return 0;
    });

    setSelectedStatuses(nextList);

    if (
      isAutoRecord &&
      !nextList.includes('saindo_servico') &&
      detail.startsWith('Pós:')
    ) {
      setDetail('');
    }

    const nextNeedsPeriod = nextList.some((s) => resolveStatusMeta(s).needsPeriod);
    if (nextNeedsPeriod) {
      const baseDate = startDate || defaultDateKey;
      setStartDate(baseDate);
      if (!endDate || endDate <= baseDate) {
        setEndDate(addDaysToKey(baseDate, nextList.includes('ferias') ? 14 : 2));
      }
    } else {
      const baseDate = allowDateChange ? startDate || defaultDateKey : defaultDateKey;
      setStartDate(baseDate);
      setEndDate(baseDate);
    }

    if (!alreadySelected && clickedMeta.needsDetail) {
      window.requestAnimationFrame(() => {
        detailInputRef.current?.focus();
        detailInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedStatuses.length === 0) return;
    const cleanDetail = detail.trim();

    if (detailMeta && !cleanDetail) {
      setErrorMsg(
        detailMeta.value === 'servico'
          ? 'Digite qual serviço antes de salvar.'
          : detailMeta.value === 'missao'
          ? 'Digite qual missão antes de salvar.'
          : `Digite o detalhe para ${detailMeta.label} antes de salvar.`
      );
      detailInputRef.current?.focus();
      return;
    }

    const needsPeriod = Boolean(periodMeta);
    const effectiveStart =
      needsPeriod || allowDateChange ? startDate || defaultDateKey : defaultDateKey;
    const effectiveEnd = needsPeriod ? endDate || effectiveStart : effectiveStart;

    if (effectiveEnd < effectiveStart) {
      setErrorMsg('A data final não pode ser anterior à data inicial.');
      return;
    }

    const primaryStatus = selectedStatuses[0];
    const secondaryStatuses = selectedStatuses.slice(1);

    setSaving(true);
    setErrorMsg(null);
    detailInputRef.current?.blur();
    try {
      await onSubmit({
        status: primaryStatus,
        secondaryStatuses,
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
    if (!onDelete || isAutoRecord) return;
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

  const yesterdayKey = addDaysToKey(effectiveTodayKey, -1);
  const tomorrowKey = addDaysToKey(effectiveTodayKey, 1);
  const combinedSheetPreview = statusesToSheetCode(selectedStatuses, efetivoConfig.customStatuses);

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* Single-day date picker when editing availability for previous, current, or upcoming days */}
      {allowDateChange && !periodMeta && (
        <div className="rounded-xl border border-white/[0.09] bg-[#0A110D]/80 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E5C17B]">
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span>Data da situação</span>
            </span>
            <div className="flex items-center gap-1">
              {[
                { key: yesterdayKey, label: 'Ontem' },
                { key: effectiveTodayKey, label: 'Hoje' },
                { key: tomorrowKey, label: 'Amanhã' },
              ].map((chip) => {
                const isSelected = activeSingleDate === chip.key;
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => handleChangeSingleDate(chip.key)}
                    className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#C9A961]/24 border-[#D8B46E]/55 text-[#FFF2CE]'
                        : 'bg-white/[0.04] border-white/[0.1] text-[#9EB0A6] hover:text-white'
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="date"
            value={activeSingleDate}
            onChange={(e) => handleChangeSingleDate(e.target.value)}
            aria-label="Selecionar data da condição"
            className="siscom-input !min-h-[34px] !py-1 text-xs tabular-nums"
          />
        </div>
      )}

      {/* Auto-derived Saindo de Serviço explanation banner */}
      {isAutoRecord && (
        <div className="rounded-xl border border-orange-400/35 bg-orange-500/12 px-3 py-2 flex items-start gap-2 text-[11px] text-orange-100 leading-snug">
          <Info className="w-3.5 h-3.5 text-orange-300 shrink-0 mt-0.5" />
          <span>
            Etiqueta <strong>Saindo de Serviço (SSV)</strong> gerada automaticamente por causa do serviço em{' '}
            <strong>
              {formatShortPtBrDate(
                initialRecord?.autoSourceDate || addDaysToKey(activeSingleDate, -1)
              )}
            </strong>
            . Clique em <strong>Pronto</strong> ou <strong>Missão</strong> para combinar com Saindo de Serviço, ou desmarque SSV para substituir.
          </span>
        </div>
      )}

      {/* Multi-select helper header */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-[#9EB0A6] px-0.5">
        <span className="inline-flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-[#DFBC75] shrink-0" />
          <span>Pode marcar mais de uma situação (ex.: Saindo de Sv + Pronto ou Missão)</span>
        </span>
      </div>

      {/* Dynamic Active Status Options Grid (Multi-Select Toggles) */}
      <div className={`grid ${compact ? 'grid-cols-2 gap-1.5' : 'grid-cols-2 sm:grid-cols-3 gap-2'}`}>
        {activeStatuses.map((item) => {
          const active = selectedStatuses.includes(item.value);
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={active}
              onClick={() => handleToggleStatus(item.value)}
              className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-left flex items-center gap-1.5 transition-all cursor-pointer ${
                active
                  ? `${item.buttonActiveClass} shadow-[0_6px_18px_rgba(0,0,0,0.35)]`
                  : 'bg-[#0B120E]/80 border-white/[0.09] text-[#BAC8C0] hover:border-white/[0.22] hover:text-[#F0F5F2]'
              }`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`} />
              <span className="opacity-90 shrink-0">
                {STATUS_ICONS[item.value] || <Tag className="w-4 h-4 shrink-0" />}
              </span>
              <span className="text-xs font-semibold truncate flex-1">{item.label}</span>
              {active && <Check className="w-3.5 h-3.5 shrink-0 opacity-90" />}
            </button>
          );
        })}
      </div>

      {/* Live preview when multiple statuses are combined */}
      {selectedMetas.length > 1 && (
        <div className="rounded-xl border border-indigo-400/35 bg-indigo-500/12 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-indigo-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-indigo-200/90 font-medium">Combinado:</span>
            {selectedMetas.map((m) => (
              <span
                key={m.value}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${m.badgeClass}`}
              >
                {m.shortLabel}
              </span>
            ))}
          </div>
          <span className="font-mono text-[10px] text-indigo-200">
            Planilha: <strong className="text-white">{combinedSheetPreview}</strong>
          </span>
        </div>
      )}

      {/* Folga reset hint */}
      {resetFolgaMeta && (
        <div className="rounded-xl border border-[#C9A961]/35 bg-[#C9A961]/10 px-3 py-2 flex items-start gap-2 text-[11px] text-[#F4E6C4] leading-snug">
          <Info className="w-3.5 h-3.5 text-[#DFBC75] shrink-0 mt-0.5" />
          <span>
            Marcar <strong>{resetFolgaMeta.shortLabel}</strong> zera a contagem de folga de serviço neste dia — a partir do dia seguinte a folga volta a contar de <strong>1</strong> continuamente até o próximo serviço.
          </span>
        </div>
      )}

      {/* Text input for Serviço / Missão / custom detail tags */}
      {detailMeta && (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium uppercase tracking-wider text-[#DFBC75]">
            {detailMeta.detailLabel}
          </label>
          <input
            ref={detailInputRef}
            type="text"
            inputMode="text"
            enterKeyHint="send"
            autoComplete="off"
            autoFocus
            maxLength={160}
            value={detail}
            onClick={(e) => e.currentTarget.focus()}
            onFocus={(e) => {
              const target = e.currentTarget;
              window.setTimeout(() => {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }, 160);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.keyCode === 13) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            onChange={(e) => {
              setDetail(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder={detailMeta.detailPlaceholder}
            className="siscom-input !min-h-[42px] text-base sm:text-sm"
          />
          {hasServico && (
            <p className="text-[11px] text-orange-200/90 flex items-center gap-1.5 pt-0.5">
              <LogOut className="w-3.5 h-3.5 text-orange-300 shrink-0" />
              <span>
                Em <strong>{formatShortPtBrDate(nextDayAfterServico)}</strong> (dia seguinte), a etiqueta{' '}
                <strong>Saindo de Serviço (SSV)</strong> aparecerá automaticamente no SISCOM e na planilha.
              </span>
            </p>
          )}
        </div>
      )}

      {/* Period date range for Baixado / Férias */}
      {periodMeta && (
        <div className="rounded-xl border border-white/[0.1] bg-[#0A110D]/75 p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#E5C17B]">
            <CalendarRange className="w-4 h-4 shrink-0" />
            <span>
              Período de {periodMeta.label.toLowerCase()} (dispensa informar novamente durante esses dias)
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

          {!detailMeta && (
            <div className="space-y-1 pt-0.5">
              <label className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                {periodMeta.detailLabel}
              </label>
              <input
                type="text"
                inputMode="text"
                enterKeyHint="send"
                autoComplete="off"
                maxLength={160}
                value={detail}
                onClick={(e) => e.currentTarget.focus()}
                onFocus={(e) => {
                  const target = e.currentTarget;
                  window.setTimeout(() => {
                    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }, 160);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.keyCode === 13) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                onChange={(e) => setDetail(e.target.value)}
                placeholder={periodMeta.detailPlaceholder}
                className="siscom-input !min-h-[38px] text-base sm:text-xs"
              />
            </div>
          )}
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
          {onDelete && initialRecord && !isAutoRecord && (
            <SiscomHoldConfirmButton
              disabled={saving}
              loading={deleting}
              onConfirm={() => void handleDeleteClick()}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              label="Remover"
              holdingLabel="Removendo..."
              className="siscom-btn siscom-btn-secondary !min-h-[38px] !px-3 text-xs text-red-300 hover:border-red-400/50"
            />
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

        <SiscomProgressButton
          type="submit"
          actionKind="save"
          loading={saving}
          disabled={deleting}
          icon={<Check className="w-3.5 h-3.5" />}
          label={submitLabel}
          loadingLabel="Salvando..."
          confirmedLabel="Salvo"
          className="siscom-btn siscom-btn-primary !min-h-[38px] !px-4 text-xs ml-auto"
        />
      </div>
    </form>
  );
};
