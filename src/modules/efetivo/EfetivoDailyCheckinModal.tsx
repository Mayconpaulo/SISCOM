import React, { useState } from 'react';
import { Bell, BellRing, CalendarDays, CalendarRange, CheckCircle2, UserCheck } from 'lucide-react';
import { SiscomModal } from '../../shared/ui';
import { useEfetivo } from './EfetivoContext';
import { EfetivoStatusForm } from './EfetivoStatusForm';
import { formatEfetivoMemberLabel, formatFullPtBrDate } from './efetivoTypes';

export const EfetivoDailyCheckinModal: React.FC = () => {
  const {
    todayKey,
    myMember,
    myTodayRecord,
    checkinModalOpen,
    notificationPermission,
    enableDailyNotification,
    dismissDailyCheckinForToday,
    setTableModalOpen,
    saveMemberStatus,
  } = useEfetivo();

  const [activatingBell, setActivatingBell] = useState(false);

  const memberLabel = myMember ? formatEfetivoMemberLabel(myMember) : '';

  const handleEnableBell = async () => {
    setActivatingBell(true);
    try {
      await enableDailyNotification();
    } finally {
      setActivatingBell(false);
    }
  };

  return (
    <SiscomModal
      open={checkinModalOpen && Boolean(myMember)}
      onClose={dismissDailyCheckinForToday}
      title="Pronto da Seção — Hoje estou:"
      maxWidthClass="max-w-lg"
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

          {/* Standardized 06:30 Daily Notification Prompt on Phone */}
          {notificationPermission === 'default' && (
            <div className="rounded-xl border border-[#C9A961]/35 bg-[#1B1810]/65 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BellRing className="w-4 h-4 text-[#E5C17B] shrink-0" />
                <div className="text-[11px] text-[#E9DEC2] leading-snug">
                  Receba o aviso às <strong>06:30</strong> (seg a sex, exceto feriados) no celular para atualizar seu pronto.
                </div>
              </div>
              <button
                type="button"
                disabled={activatingBell}
                onClick={() => void handleEnableBell()}
                className="siscom-btn siscom-btn-secondary !min-h-[32px] !px-2.5 text-[11px] shrink-0"
              >
                <Bell className="w-3.5 h-3.5 text-[#E5C17B]" />
                <span>{activatingBell ? 'Ativando...' : 'Ativar 06:30'}</span>
              </button>
            </div>
          )}

          {notificationPermission === 'granted' && (
            <div className="flex items-center gap-1.5 px-1 text-[11px] text-[#83B499]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Lembrete às 06:30 (seg a sex, exceto feriados) ativo</span>
            </div>
          )}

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
                dismissDailyCheckinForToday();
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
    </SiscomModal>
  );
};
