import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BellRing,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  Coffee,
  Loader2,
  Send,
  Shield,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react';
import { SiscomModal } from '../../shared/ui';
import { useSiscomToast } from '../../shared/UndoToastContext';
import { useEfetivo } from './EfetivoContext';
import { EfetivoStatusForm } from './EfetivoStatusForm';
import { formatEfetivoMemberLabel, formatFullPtBrDate } from './efetivoTypes';

const QUICK_SERVICE_PRESETS = [
  'Oficial de Dia',
  'Adjunto',
  'Cmt da Guarda',
  'Guarda ao Quartel',
  'Permanência',
  'Dia ao Rancho',
] as const;

export const EfetivoDailyCheckinModal: React.FC = () => {
  const {
    todayKey,
    myMember,
    myTodayRecord,
    checkinModalOpen,
    checkinMode,
    setCheckinMode,
    quickActionBusy,
    executeQuickEfetivoAction,
    sendTestDailyNotification,
    notificationPermission,
    enableDailyNotification,
    dismissDailyCheckinForToday,
    setTableModalOpen,
    saveMemberStatus,
  } = useEfetivo();

  const { showToast } = useSiscomToast();

  const [activatingBell, setActivatingBell] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);
  const [serviceDetail, setServiceDetail] = useState('');
  const [savingService, setSavingService] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const serviceInputRef = useRef<HTMLInputElement | null>(null);

  const memberLabel = myMember ? formatEfetivoMemberLabel(myMember) : '';

  useEffect(() => {
    if (!checkinModalOpen) {
      setServiceError(null);
      return;
    }
    if (checkinMode === 'servico') {
      setServiceDetail(myTodayRecord?.status === 'servico' ? myTodayRecord.detail || '' : '');
      setServiceError(null);
      window.setTimeout(() => {
        serviceInputRef.current?.focus();
      }, 60);
    }
  }, [checkinModalOpen, checkinMode, myTodayRecord]);

  const handleEnableBell = async () => {
    setActivatingBell(true);
    try {
      await enableDailyNotification();
    } finally {
      setActivatingBell(false);
    }
  };

  const handleTestNotification = async () => {
    setTestingNotif(true);
    try {
      const sent = await sendTestDailyNotification();
      showToast({
        message: sent
          ? 'Notificação interativa enviada. Verifique a barra de notificações.'
          : 'Permita notificações no navegador para testar o aviso interativo.',
        tone: sent ? 'success' : 'info',
        durationMs: 3600,
      });
    } finally {
      setTestingNotif(false);
    }
  };

  const handleSubmitQuickService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myMember) return;
    const clean = serviceDetail.replace(/\s+/g, ' ').trim();
    if (!clean) {
      setServiceError('Informe qual é o serviço de hoje.');
      serviceInputRef.current?.focus();
      return;
    }
    setSavingService(true);
    setServiceError(null);
    try {
      await saveMemberStatus({
        memberId: myMember.id,
        status: 'servico',
        secondaryStatuses: [],
        detail: clean,
        startDate: todayKey,
        endDate: todayKey,
      });
      dismissDailyCheckinForToday();
      showToast({
        message: `Serviço registrado para hoje: ${clean}.`,
        tone: 'success',
        durationMs: 3600,
      });
    } catch (err) {
      setServiceError(
        err instanceof Error ? err.message : 'Não foi possível registrar o serviço.'
      );
    } finally {
      setSavingService(false);
    }
  };

  const modalTitle =
    checkinMode === 'servico'
      ? 'Serviço de Hoje — Qual é a escala?'
      : 'Situação do Dia — Hoje estou:';

  return (
    <SiscomModal
      open={checkinModalOpen && Boolean(myMember)}
      onClose={dismissDailyCheckinForToday}
      title={modalTitle}
      maxWidthClass={checkinMode === 'servico' ? 'max-w-md' : 'max-w-lg'}
      zIndexClass="z-50"
    >
      {myMember && (
        <div className="space-y-4">
          {/* Date + Personalized Military Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0B120E]/75 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-[#E5C17B]">
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span className="font-medium">Hoje, {formatFullPtBrDate(todayKey)}</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[#EDF3EF] font-semibold">
              <UserCheck className="w-3.5 h-3.5 text-[#83B499]" />
              <span>{memberLabel}</span>
            </span>
          </div>

          {/* MODE 1: Focused Fast Service Input Pop-up */}
          {checkinMode === 'servico' && (
            <form onSubmit={(e) => void handleSubmitQuickService(e)} className="space-y-3.5">
              <div className="space-y-2">
                <label
                  htmlFor="siscom-quick-service-input"
                  className="block text-xs font-medium text-[#D6E0DA]"
                >
                  Qual é o serviço de hoje?
                </label>
                <input
                  id="siscom-quick-service-input"
                  ref={serviceInputRef}
                  type="text"
                  value={serviceDetail}
                  onChange={(e) => {
                    setServiceDetail(e.target.value);
                    if (serviceError) setServiceError(null);
                  }}
                  placeholder="Ex: Oficial de Dia, Guarda ao Quartel, Permanência..."
                  maxLength={90}
                  className="siscom-input w-full text-sm"
                />

                {/* Quick military duty presets */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {QUICK_SERVICE_PRESETS.map((preset) => {
                    const selected =
                      serviceDetail.trim().toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setServiceDetail(preset);
                          setServiceError(null);
                          serviceInputRef.current?.focus();
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#DFBC75]/65 bg-[#C9A961]/22 text-[#FFF2CE]'
                            : 'border-white/[0.1] bg-white/[0.04] text-[#C5D2CB] hover:bg-white/[0.09] hover:text-white'
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>

                {serviceError && (
                  <p className="text-xs text-rose-300">{serviceError}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCheckinMode('quick')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9EB0A6] hover:text-[#EDF3EF] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCheckinMode('full')}
                    className="siscom-btn siscom-btn-secondary !min-h-[38px] !px-3 text-xs"
                  >
                    Mais opções
                  </button>
                  <button
                    type="submit"
                    disabled={savingService}
                    className="siscom-btn siscom-btn-gold !min-h-[38px] !px-4 text-xs"
                  >
                    {savingService ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Salvando...</span>
                      </>
                    ) : (
                      <>
                        <Shield className="w-3.5 h-3.5" />
                        <span>Confirmar serviço</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* MODE 2: 1-Tap Quick Situation Picker (matches Notification Buttons) */}
          {checkinMode === 'quick' && (
            <div className="space-y-3.5">
              {/* Standardized 06:30–07:00 Daily Notification Prompt on Device */}
              {notificationPermission === 'default' && (
                <div className="rounded-xl border border-[#C9A961]/35 bg-[#1B1810]/65 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <BellRing className="w-4 h-4 text-[#E5C17B] shrink-0" />
                    <div className="text-[11px] text-[#E9DEC2] leading-snug">
                      Ative também na barra do aparelho para receber todos os dias entre <strong>06:30 e 07:00</strong>.
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={activatingBell}
                    onClick={() => void handleEnableBell()}
                    className="siscom-btn siscom-btn-secondary !min-h-[32px] !px-2.5 text-[11px] shrink-0"
                  >
                    <Bell className="w-3.5 h-3.5 text-[#E5C17B]" />
                    <span>{activatingBell ? 'Ativando...' : 'Ativar'}</span>
                  </button>
                </div>
              )}

              {notificationPermission === 'granted' && (
                <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-[#83B499]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      Notificação interativa ativa todos os dias (06:30–07:00)
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={testingNotif}
                    onClick={() => void handleTestNotification()}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#83B499]/35 bg-[#2D5A43]/25 hover:bg-[#2D5A43]/40 text-[#CFE9DA] font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="w-3 h-3" />
                    <span>{testingNotif ? 'Enviando...' : 'Testar aviso'}</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={quickActionBusy !== null}
                  onClick={() => void executeQuickEfetivoAction('pronto')}
                  className="group rounded-xl border border-emerald-400/35 bg-emerald-500/14 hover:bg-emerald-500/24 hover:border-emerald-300/55 px-3.5 py-3 text-left transition-all cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-emerald-100">
                      Pronto
                    </span>
                    {quickActionBusy === 'pronto' ? (
                      <Loader2 className="w-4 h-4 text-emerald-200 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-emerald-200/80">
                    Confirma com 1 toque
                  </p>
                </button>

                <button
                  type="button"
                  disabled={quickActionBusy !== null}
                  onClick={() => void executeQuickEfetivoAction('dispensado')}
                  className="group rounded-xl border border-sky-400/35 bg-sky-500/14 hover:bg-sky-500/24 hover:border-sky-300/55 px-3.5 py-3 text-left transition-all cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-sky-100">
                      Dispensado
                    </span>
                    {quickActionBusy === 'dispensado' ? (
                      <Loader2 className="w-4 h-4 text-sky-200 animate-spin" />
                    ) : (
                      <Coffee className="w-4 h-4 text-sky-300" />
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-sky-200/80">
                    Confirma com 1 toque
                  </p>
                </button>

                <button
                  type="button"
                  disabled={quickActionBusy !== null}
                  onClick={() => void executeQuickEfetivoAction('servico')}
                  className="group rounded-xl border border-[#DFBC75]/40 bg-[#C9A961]/14 hover:bg-[#C9A961]/24 hover:border-[#F0D391]/60 px-3.5 py-3 text-left transition-all cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#FFF2CE]">
                      Serviço
                    </span>
                    <Shield className="w-4 h-4 text-[#E5C17B]" />
                  </div>
                  <p className="mt-1 text-[11px] text-[#E4CFA0]/85">
                    Informar qual serviço
                  </p>
                </button>

                <button
                  type="button"
                  disabled={quickActionBusy !== null}
                  onClick={() => void executeQuickEfetivoAction('outros')}
                  className="group rounded-xl border border-white/[0.14] bg-white/[0.05] hover:bg-white/[0.1] hover:border-white/[0.24] px-3.5 py-3 text-left transition-all cursor-pointer disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#EDF3EF]">
                      Outros
                    </span>
                    <SlidersHorizontal className="w-4 h-4 text-[#B6C6BD]" />
                  </div>
                  <p className="mt-1 text-[11px] text-[#9FB0A6]">
                    Missão, férias, período...
                  </p>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-[#8FA197]">
                <button
                  type="button"
                  onClick={dismissDailyCheckinForToday}
                  className="font-medium text-[#A8B9AF] hover:text-white transition-colors cursor-pointer"
                >
                  Responder depois
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTableModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-[#E5C17B] hover:text-[#FFF0C7] transition-colors cursor-pointer shrink-0"
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>Agendar próximos dias →</span>
                </button>
              </div>
            </div>
          )}

          {/* MODE 3: Full Check-in Form ("Outros") */}
          {checkinMode === 'full' && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setCheckinMode('quick')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A9BAB0] hover:text-[#F3F7F4] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Voltar para marcação rápida</span>
              </button>

              <EfetivoStatusForm
                defaultDateKey={todayKey}
                todayKey={todayKey}
                initialRecord={myTodayRecord}
                submitLabel="Confirmar pronto"
                secondaryLabel="Responder depois"
                onSecondary={dismissDailyCheckinForToday}
                onSubmit={async ({ status, secondaryStatuses, detail, startDate, endDate }) => {
                  await saveMemberStatus({
                    memberId: myMember.id,
                    status,
                    secondaryStatuses,
                    detail,
                    startDate,
                    endDate,
                  });
                  dismissDailyCheckinForToday();
                }}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.06] text-[11px] text-[#8FA197]">
                <span className="leading-relaxed">
                  Você também pode editar hoje ou programar os próximos dias na bolinha de Efetivo.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTableModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-[#E5C17B] hover:text-[#FFF0C7] transition-colors cursor-pointer shrink-0"
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>Agendar próximos dias →</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </SiscomModal>
  );
};
