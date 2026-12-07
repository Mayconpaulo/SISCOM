import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileSpreadsheet,
  Maximize2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { ActiveScreen } from '../registry';
import { SPRING_SNAPPY } from '../../shared/motion';
import { useTabletPortrait } from '../../shared/useTabletPortrait';
import { useEfetivo } from './EfetivoContext';
import { EfetivoStatusForm } from './EfetivoStatusForm';
import {
  EfetivoFolgaDayCell,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  addDaysToKey,
  computeMemberFolgaMap,
  formatEfetivoMemberLabel,
  formatFullPtBrDate,
  formatRecordPeriodLabel,
  formatShortPtBrDate,
  formatWeekdayShortPtBr,
  getRecordStatuses,
  recordHasStatus,
  resolveMemberRecordForDate,
} from './efetivoTypes';

interface EfetivoFloatingWidgetProps {
  activeScreen?: ActiveScreen;
}

export const EfetivoFloatingWidget: React.FC<EfetivoFloatingWidgetProps> = ({
  activeScreen = 'home',
}) => {
  const {
    members,
    records,
    efetivoConfig,
    resolveStatusMeta,
    todayKey,
    isOwnerEditor,
    myMember,
    myMemberId,
    myTodayRecord,
    prontoTodayCount,
    popoverOpen,
    setPopoverOpen,
    setTableModalOpen,
    openTableManager,
    openTableSheetsSync,
    hasPendingSheetSync,
    notificationPermission,
    enableDailyNotification,
    sendTestDailyNotification,
    canEditMember,
    saveMemberStatus,
    removeMemberRecord,
  } = useEfetivo();

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [editingMemberId, setEditingMemberId] = useState<EfetivoMemberId | null>(null);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const [testingNotif, setTestingNotif] = useState(false);
  const isTabletPortrait = useTabletPortrait();

  // Keep selectedDateKey synced when today rolls over while popover is closed
  useEffect(() => {
    if (!popoverOpen) {
      setSelectedDateKey(todayKey);
    }
  }, [todayKey, popoverOpen]);

  // Close popover on Escape
  useEffect(() => {
    if (!popoverOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingMemberId) {
          setEditingMemberId(null);
        } else {
          setPopoverOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [popoverOpen, editingMemberId, setPopoverOpen]);

  // Reset inline editor and date back to today when popover closes
  useEffect(() => {
    if (!popoverOpen) {
      setEditingMemberId(null);
      setNotifFeedback(null);
      setSelectedDateKey(todayKey);
    }
  }, [popoverOpen, todayKey]);

  const yesterdayKey = useMemo(() => addDaysToKey(todayKey, -1), [todayKey]);
  const tomorrowKey = useMemo(() => addDaysToKey(todayKey, 1), [todayKey]);

  const selectedStatusByMember = useMemo(() => {
    const map: Record<EfetivoMemberId, EfetivoRecord | null> = {};
    for (const m of members) {
      map[m.id] = resolveMemberRecordForDate(m.id, selectedDateKey, records);
    }
    return map;
  }, [members, records, selectedDateKey]);

  const selectedFolgaByMember = useMemo(() => {
    const map: Record<EfetivoMemberId, EfetivoFolgaDayCell> = {};
    for (const m of members) {
      const computed = computeMemberFolgaMap(
        m,
        [selectedDateKey],
        records,
        efetivoConfig.customStatuses
      );
      map[m.id] = computed[selectedDateKey] || {
        folgaCount: 0,
        isOffDayX: false,
        sheetCode: '',
      };
    }
    return map;
  }, [members, records, selectedDateKey, efetivoConfig.customStatuses]);

  const prontoSelectedCount = useMemo(() => {
    let count = 0;
    for (const m of members) {
      if (recordHasStatus(selectedStatusByMember[m.id], 'pronto')) {
        count++;
      }
    }
    return count;
  }, [members, selectedStatusByMember]);

  const selectedDateLabel = useMemo(() => {
    if (selectedDateKey === todayKey) return `Hoje, ${formatFullPtBrDate(selectedDateKey)}`;
    if (selectedDateKey === yesterdayKey) return `Ontem, ${formatFullPtBrDate(selectedDateKey)}`;
    if (selectedDateKey === tomorrowKey) return `Amanhã, ${formatFullPtBrDate(selectedDateKey)}`;
    return `${formatWeekdayShortPtBr(selectedDateKey)}, ${formatFullPtBrDate(selectedDateKey)}`;
  }, [selectedDateKey, todayKey, yesterdayKey, tomorrowKey]);

  const editingMember: EfetivoMember | null = editingMemberId
    ? members.find((m) => m.id === editingMemberId) ?? null
    : null;
  const editingRecord = editingMemberId
    ? selectedStatusByMember[editingMemberId] ?? null
    : null;

  // Only highlight pending check-in if this user is active in the table AND allowed to self-edit
  const canSelfUpdateOwn = Boolean(myMember && (isOwnerEditor || myMember.canSelfEdit !== false));
  const needsOwnCheckin = Boolean(canSelfUpdateOwn && !myTodayRecord);
  const mySelectedRecord = myMemberId ? selectedStatusByMember[myMemberId] ?? null : null;

  const handleOpenExpandedTable = () => {
    setPopoverOpen(false);
    setTableModalOpen(true);
  };

  const handleClickMemberRow = (member: EfetivoMember) => {
    if (!canEditMember(member.id)) return;
    setEditingMemberId(member.id);
  };

  const handleEnableNotif = async () => {
    setNotifFeedback(null);
    const perm = await enableDailyNotification();
    if (perm === 'granted') {
      setNotifFeedback('Alerta diário 06:30 ativado.');
    } else if (perm === 'denied') {
      setNotifFeedback('Notificações bloqueadas nas configurações do navegador.');
    }
  };

  const handleTestNotif = async () => {
    setTestingNotif(true);
    setNotifFeedback(null);
    try {
      const ok = await sendTestDailyNotification();
      setNotifFeedback(
        ok ? 'Notificação de teste enviada.' : 'Não foi possível disparar a notificação.'
      );
    } finally {
      setTestingNotif(false);
    }
  };

  return (
    <div
      style={
        isTabletPortrait
          ? {
              bottom:
                activeScreen === 'home'
                  ? '16px'
                  : 'calc(var(--siscom-tablet-bottom-bar-h, 0px) + 14px)',
            }
          : undefined
      }
      className={`no-print fixed right-[76px] sm:right-[84px] z-40 flex flex-col items-end ${
        isTabletPortrait ? '' : 'bottom-4 sm:bottom-5'
      }`}
    >
      {/* Floating Efetivo Popover */}
      <AnimatePresence>
        {popoverOpen && (
          <motion.div
            role="dialog"
            aria-label="Pronto da Seção"
            initial={{ opacity: 0, y: 14, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={SPRING_SNAPPY}
            className="mb-3 -mr-[60px] sm:-mr-[64px] w-[calc(100vw-2rem)] sm:w-[416px] metal-elevated rounded-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.1] bg-white/[0.04]">
              <div className="flex items-center gap-2 min-w-0">
                {editingMember ? (
                  <button
                    type="button"
                    onClick={() => setEditingMemberId(null)}
                    aria-label="Voltar para lista do efetivo"
                    className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#DFBC75] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <Users className="w-4 h-4 text-[#DFBC75] shrink-0" />
                )}
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-[#F4E6C4] truncate">
                    {editingMember
                      ? `Editar — ${formatEfetivoMemberLabel(editingMember)}`
                      : 'Efetivo da Seção'}
                  </div>
                  <div className="text-[11px] text-[#98A89F]">
                    {selectedDateLabel} ·{' '}
                    <span className="text-[#83B499] font-medium tabular-nums">
                      {prontoSelectedCount}/{members.length} prontos
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isOwnerEditor && (
                  <>
                    <button
                      type="button"
                      onClick={openTableSheetsSync}
                      title="Sincronizar com Google Sheets (Escala Meio Expediente)"
                      className="relative w-7 h-7 rounded-[8px] flex items-center justify-center text-[#83B499] bg-white/[0.05] hover:bg-[#2D5A43]/30 border border-white/[0.1] hover:border-[#83B499]/45 transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      {hasPendingSheetSync && (
                        <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-amber-300 border border-[#0B0E0D]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={openTableManager}
                      title="Gerenciar participantes e quem pode alterar"
                      className="w-7 h-7 rounded-[8px] flex items-center justify-center text-[#E5C17B] bg-white/[0.05] hover:bg-[#C29B56]/22 border border-white/[0.1] hover:border-[#C29B56]/40 transition-colors cursor-pointer"
                    >
                      <UserCog className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleOpenExpandedTable}
                  title="Expandir tabela completa por dias"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-[#E5C17B] bg-[#C29B56]/12 hover:bg-[#C29B56]/22 border border-[#C29B56]/30 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Tabela</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPopoverOpen(false)}
                  aria-label="Fechar efetivo"
                  className="w-7 h-7 rounded-[7px] flex items-center justify-center text-[#98A89F] hover:text-[#E4EAE6] hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Inline Editor OR Selected Day's Roster List */}
            {editingMember ? (
              <div className="p-3.5 max-h-[75vh] overflow-y-auto">
                <EfetivoStatusForm
                  compact
                  allowDateChange
                  todayKey={todayKey}
                  defaultDateKey={selectedDateKey}
                  onDateChange={(nextKey) => setSelectedDateKey(nextKey)}
                  initialRecord={editingRecord}
                  submitLabel="Salvar condição"
                  secondaryLabel="Voltar"
                  onSecondary={() => setEditingMemberId(null)}
                  onDelete={
                    editingRecord && !editingRecord.isAutoDerived
                      ? async () => {
                          await removeMemberRecord(editingRecord);
                          setEditingMemberId(null);
                        }
                      : undefined
                  }
                  onSubmit={async ({ status, secondaryStatuses, detail, startDate, endDate }) => {
                    await saveMemberStatus({
                      memberId: editingMember.id,
                      status,
                      secondaryStatuses,
                      detail,
                      startDate,
                      endDate,
                      existingRecordId:
                        editingRecord &&
                        !editingRecord.isAutoDerived &&
                        editingRecord.startDate === startDate &&
                        editingRecord.endDate === endDate
                          ? editingRecord.id
                          : undefined,
                    });
                    setEditingMemberId(null);
                  }}
                />
              </div>
            ) : (
              <div className="p-3 space-y-2.5">
                {/* Date Switcher Bar (Today / Tomorrow / Next Days) */}
                <div className="flex items-center justify-between gap-1.5 rounded-xl border border-white/[0.08] bg-[#0B120E]/85 px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDateKey((prev) => addDaysToKey(prev, -1))}
                    aria-label="Dia anterior"
                    title="Dia anterior"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#BAC8C0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex items-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(yesterdayKey)}
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        selectedDateKey === yesterdayKey
                          ? 'bg-[#C9A961]/24 text-[#FFF2CE] border border-[#D8B46E]/50'
                          : 'text-[#9EB0A6] hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      Ontem
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(todayKey)}
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        selectedDateKey === todayKey
                          ? 'bg-[#C9A961]/24 text-[#FFF2CE] border border-[#D8B46E]/50'
                          : 'text-[#9EB0A6] hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      Hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(tomorrowKey)}
                      className={`px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        selectedDateKey === tomorrowKey
                          ? 'bg-[#C9A961]/24 text-[#FFF2CE] border border-[#D8B46E]/50'
                          : 'text-[#9EB0A6] hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      Amanhã
                    </button>
                    <input
                      type="date"
                      value={selectedDateKey}
                      onChange={(e) => {
                        if (e.target.value) setSelectedDateKey(e.target.value);
                      }}
                      aria-label="Escolher data para visualizar ou editar"
                      className="w-[108px] rounded-md border border-white/[0.1] bg-[#0F1914] px-1.5 py-0.5 text-[11px] font-mono text-[#E7EFEA] tabular-nums focus:outline-none focus:border-[#D8B46E]/60"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedDateKey((prev) => addDaysToKey(prev, 1))}
                    aria-label="Próximo dia"
                    title="Próximo dia"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#BAC8C0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Banner if logged-in active member hasn't informed their own status for the selected day */}
                {myMember && canSelfUpdateOwn && !mySelectedRecord && (
                  <button
                    type="button"
                    onClick={() => setEditingMemberId(myMember.id)}
                    className="w-full rounded-xl border border-[#D8B46E]/45 bg-[#C9A961]/14 hover:bg-[#C9A961]/22 px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#F6E6BF]">
                        {selectedDateKey === todayKey
                          ? `Informar minha condição hoje (${formatEfetivoMemberLabel(myMember)})`
                          : `Agendar minha condição para ${formatShortPtBrDate(selectedDateKey)}`}
                      </div>
                      <div className="text-[11px] text-[#C8B996]">
                        Pronto, Serviço, Dispensado, Missão, Baixado ou Férias
                      </div>
                    </div>
                    <Edit3 className="w-4 h-4 text-[#E5C17B] shrink-0" />
                  </button>
                )}

                {/* Section Personnel Rows for Selected Date */}
                {members.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0A110D]/75 px-4 py-6 text-center text-xs text-[#98A89F]">
                    Nenhum militar cadastrado na tabela de efetivo.
                  </div>
                ) : (
                  <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0A110D]/75 overflow-hidden max-h-[300px] overflow-y-auto">
                    {members.map((member) => {
                      const rec = selectedStatusByMember[member.id];
                      const recStatuses = getRecordStatuses(rec);
                      const recMetas = recStatuses.map((s) => resolveStatusMeta(s));
                      const meta = recMetas[0] ?? null;
                      const folgaCell = selectedFolgaByMember[member.id];
                      const editable = canEditMember(member.id);
                      const isMe = member.id === myMemberId;
                      const isPeriod = Boolean(rec && rec.startDate !== rec.endDate);
                      const fullLabel = formatEfetivoMemberLabel(member);

                      return (
                        <li key={member.id}>
                          <div
                            onClick={editable ? () => handleClickMemberRow(member) : undefined}
                            role={editable ? 'button' : undefined}
                            tabIndex={editable ? 0 : undefined}
                            onKeyDown={
                              editable
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      handleClickMemberRow(member);
                                    }
                                  }
                                : undefined
                            }
                            className={`px-3 py-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                              editable
                                ? 'hover:bg-white/[0.05] cursor-pointer'
                                : 'cursor-default'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${
                                    meta ? meta.dotClass : 'bg-white/25'
                                  }`}
                                />
                                {member.rank && (
                                  <span className="text-[11px] font-semibold text-[#DFBC75] shrink-0">
                                    {member.rank}
                                  </span>
                                )}
                                <span className="text-xs font-semibold text-[#EDF3EF] truncate">
                                  {member.name}
                                </span>
                                {isMe && (
                                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/[0.08] text-[#B7C8BF] shrink-0">
                                    Você
                                  </span>
                                )}
                              </div>

                              {rec && (rec.detail || isPeriod) && (
                                <div className="mt-0.5 pl-3.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#9EB0A6]">
                                  {rec.detail && <span className="truncate">{rec.detail}</span>}
                                  {isPeriod && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#DFBC75] shrink-0">
                                      <CalendarRange className="w-3 h-3" />
                                      <span>{formatRecordPeriodLabel(rec)}</span>
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {folgaCell && (
                                <span
                                  title={
                                    folgaCell.isOffDayX
                                      ? 'Fim de semana / Feriado (X — não conta folga)'
                                      : `${folgaCell.folgaCount} dia(s) de folga de serviço`
                                  }
                                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-semibold tabular-nums ${
                                    folgaCell.isOffDayX && !meta
                                      ? 'border-white/[0.08] bg-white/[0.03] text-[#7D8F85]'
                                      : folgaCell.folgaCount === 0
                                      ? 'border-indigo-400/30 bg-indigo-500/15 text-indigo-200'
                                      : 'border-[#D8B46E]/30 bg-[#C9A961]/12 text-[#F2DFB4]'
                                  }`}
                                >
                                  {folgaCell.isOffDayX && !meta ? 'X' : `F:${folgaCell.folgaCount}`}
                                </span>
                              )}
                              {recMetas.length > 0 ? (
                                <div className="flex flex-wrap items-center justify-end gap-1 max-w-[175px]">
                                  {recMetas.map((stMeta, idx) => (
                                    <span
                                      key={stMeta.value}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${stMeta.badgeClass}`}
                                    >
                                      <span>{stMeta.shortLabel}</span>
                                      {idx === 0 && rec?.isAutoDerived && (
                                        <span className="text-[9px] uppercase tracking-wide opacity-80">
                                          auto
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-white/[0.1] bg-white/[0.04] text-[11px] text-[#8FA197]">
                                  Não informado
                                </span>
                              )}
                              {editable && (
                                <span
                                  title={`Alterar condição de ${fullLabel} (hoje, dias anteriores ou próximos)`}
                                  className="w-6 h-6 rounded-md flex items-center justify-center text-[#98A89F] hover:text-[#E5C17B]"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Standardized 06:30 Daily Notification Row for Active Roster Members */}
                {myMember && canSelfUpdateOwn && myMember.notifyDaily0630 !== false && (
                  <div className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-2.5 py-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 text-[11px]">
                      {notificationPermission === 'granted' ? (
                        <BellRing className="w-3.5 h-3.5 text-[#83B499] shrink-0" />
                      ) : notificationPermission === 'denied' ? (
                        <BellOff className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                      ) : (
                        <Bell className="w-3.5 h-3.5 text-[#E5C17B] shrink-0" />
                      )}
                      <span className="text-[#C7D4CD] truncate">
                        {notificationPermission === 'granted'
                          ? 'Alerta 06:30 ativo (seg–sex, sem feriados)'
                          : notificationPermission === 'denied'
                          ? 'Alerta 06:30 bloqueado no aparelho'
                          : 'Ativar alerta 06:30 (seg–sex, sem feriados)'}
                      </span>
                    </div>

                    {notificationPermission === 'granted' ? (
                      <button
                        type="button"
                        disabled={testingNotif}
                        onClick={() => void handleTestNotif()}
                        className="text-[11px] font-medium text-[#E5C17B] hover:text-[#FFF0C7] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        {testingNotif ? 'Enviando...' : 'Testar'}
                      </button>
                    ) : notificationPermission === 'default' ? (
                      <button
                        type="button"
                        onClick={() => void handleEnableNotif()}
                        className="px-2 py-0.5 rounded-md bg-[#C9A961]/20 hover:bg-[#C9A961]/30 border border-[#D8B46E]/45 text-[11px] font-semibold text-[#F6E6BF] transition-colors cursor-pointer shrink-0"
                      >
                        Ativar
                      </button>
                    ) : null}
                  </div>
                )}

                {notifFeedback && (
                  <p className="text-[11px] text-[#9AD0B3] px-1">{notifFeedback}</p>
                )}

                {/* Footer bar */}
                <div className="flex items-center justify-between gap-2 pt-0.5 px-0.5">
                  <span className="text-[11px] text-[#8FA197]">
                    Clique em qualquer militar para editar hoje, dias anteriores ou próximos
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenExpandedTable}
                    className="text-[11px] font-semibold text-[#E5C17B] hover:text-[#F6E4B7] transition-colors cursor-pointer shrink-0"
                  >
                    Expandir tabela →
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Circular Efetivo Button */}
      <button
        type="button"
        onClick={() => setPopoverOpen((prev) => !prev)}
        aria-expanded={popoverOpen}
        aria-label={popoverOpen ? 'Fechar efetivo da seção' : 'Abrir efetivo da seção'}
        title={`Efetivo da Seção (${prontoTodayCount}/${members.length} prontos hoje)`}
        className={`relative w-13 h-13 sm:w-14 sm:h-14 rounded-full flex items-center justify-center border backdrop-blur-xl transition-all duration-200 cursor-pointer shadow-[inset_0_1px_1px_rgba(255,250,236,0.34),0_12px_30px_rgba(0,0,0,0.6)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8B46E]/70 ${
          popoverOpen
            ? 'bg-[#131D18]/88 border-[#E0BE74]/75 text-[#F4E6C4]'
            : 'bg-gradient-to-br from-[#234836]/82 via-[#152B20]/82 to-[#0D1A13]/88 border-[#E0BE74]/55 hover:border-[#F2D592] text-[#F4E6C4] hover:scale-[1.04] active:scale-[0.97]'
        }`}
      >
        <Users className="w-5 h-5 sm:w-[22px] sm:h-[22px] text-[#F4E6C4]" />

        {/* Ready counter badge */}
        {!popoverOpen && (
          <span
            aria-label={
              needsOwnCheckin
                ? 'Seu pronto de hoje ainda não foi informado'
                : `${prontoTodayCount} de ${members.length} militares prontos hoje`
            }
            className={`absolute -top-1 -right-1 min-w-[24px] h-[20px] px-1 rounded-full text-[10px] font-bold font-mono tabular-nums flex items-center justify-center border-2 border-[#0B0E0D] ${
              needsOwnCheckin
                ? 'bg-[#E5C17B] text-[#0B0E0D]'
                : 'bg-[#2D5A43] text-[#F4E6C4]'
            }`}
          >
            {prontoTodayCount}/{members.length}
          </span>
        )}
      </button>
    </div>
  );
};
