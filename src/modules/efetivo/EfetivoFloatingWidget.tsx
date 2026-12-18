import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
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
import { SISCOM_EASE } from '../../shared/motion';
import { BlurSwapIcon, SiscomLoadReveal, SiscomRollingNumber } from '../../shared/ui';
import { useTabletPortrait } from '../../shared/useTabletPortrait';
import { useEfetivo } from './EfetivoContext';
import {
  EfetivoOriginPopup,
  PopupOrigin,
  computePopupOriginFromElement,
} from './EfetivoOriginPopup';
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
    loading,
    todayKey,
    isOwnerEditor,
    myMember,
    myMemberId,
    myTodayRecord,
    prontoTodayCount,
    popoverOpen,
    setPopoverOpen,
    tableModalOpen,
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
  const [editingTarget, setEditingTarget] = useState<{
    memberId: EfetivoMemberId;
    origin: PopupOrigin;
  } | null>(null);
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);
  const isTabletPortrait = useTabletPortrait();
  const prefersReducedMotion = useReducedMotion();

  // Keep selectedDateKey synced when today rolls over while popover is closed
  useEffect(() => {
    if (!popoverOpen) {
      setSelectedDateKey(todayKey);
    }
  }, [todayKey, popoverOpen]);

  // Close floating popover on Escape only when no nested modal/popup is open above it
  useEffect(() => {
    if (!popoverOpen || tableModalOpen || editingTarget) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [popoverOpen, tableModalOpen, editingTarget, setPopoverOpen]);

  // Reset editor and date back to today when popover closes
  useEffect(() => {
    if (!popoverOpen) {
      setEditingTarget(null);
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

  const editingMember: EfetivoMember | null = editingTarget
    ? members.find((m) => m.id === editingTarget.memberId) ?? null
    : null;
  const editingRecord = editingTarget
    ? selectedStatusByMember[editingTarget.memberId] ?? null
    : null;

  // Only highlight pending check-in if this user is active in the table AND allowed to self-edit
  const canSelfUpdateOwn = Boolean(myMember && (isOwnerEditor || myMember.canSelfEdit !== false));
  const needsOwnCheckin = Boolean(canSelfUpdateOwn && !myTodayRecord);
  const mySelectedRecord = myMemberId ? selectedStatusByMember[myMemberId] ?? null : null;

  const handleOpenExpandedTable = () => {
    setTableModalOpen(true);
  };

  const handleClickMemberRow = (member: EfetivoMember, el?: HTMLElement | null) => {
    if (!canEditMember(member.id)) return;
    setEditingTarget({
      memberId: member.id,
      origin: computePopupOriginFromElement(el),
    });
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
    setNotifFeedback(null);
    const sent = await sendTestDailyNotification();
    setNotifFeedback(
      sent
        ? 'Notificação interativa enviada (Pronto, Dispensado, Serviço, Outros).'
        : 'Não foi possível enviar a notificação neste navegador.'
    );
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
      className={`no-print fixed right-4 sm:right-5 z-40 flex flex-col items-end ${
        isTabletPortrait ? '' : 'bottom-4 sm:bottom-5'
      }`}
    >
      {/* Floating Efetivo Popover ("Menu que nasce do botão") */}
      <AnimatePresence>
        {popoverOpen && (
          <motion.div
            role="dialog"
            aria-label="Pronto da Seção"
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.82, y: 6 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.88, y: 4, transition: { duration: 0.14, ease: SISCOM_EASE } }
            }
            transition={
              prefersReducedMotion
                ? { duration: 0.01 }
                : { type: 'spring', stiffness: 420, damping: 30, mass: 0.72 }
            }
            style={{ transformOrigin: 'bottom right' }}
            className="mb-3 w-[calc(100vw-2rem)] sm:w-[416px] max-h-[82dvh] flex flex-col metal-elevated rounded-2xl overflow-hidden will-change-transform"
          >
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-white/[0.1] bg-white/[0.04]">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-[#DFBC75] shrink-0" />
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-[#F4E6C4] truncate">
                    Efetivo da Seção
                  </div>
                  <div className="text-[11px] text-[#98A89F]">
                    {selectedDateLabel} ·{' '}
                    <span className="text-[#83B499] font-medium tabular-nums inline-flex items-baseline">
                      <SiscomRollingNumber value={prontoSelectedCount} />
                      <span>/</span>
                      <SiscomRollingNumber value={members.length} />
                      <span className="ml-1">prontos</span>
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
                      className="relative w-9 h-9 sm:w-7 sm:h-7 rounded-[8px] flex items-center justify-center text-[#83B499] bg-white/[0.05] hover:bg-[#2D5A43]/30 border border-white/[0.1] hover:border-[#83B499]/45 transition-colors cursor-pointer"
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
                      className="w-9 h-9 sm:w-7 sm:h-7 rounded-[8px] flex items-center justify-center text-[#E5C17B] bg-white/[0.05] hover:bg-[#C29B56]/22 border border-white/[0.1] hover:border-[#C29B56]/40 transition-colors cursor-pointer"
                    >
                      <UserCog className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={handleOpenExpandedTable}
                  title="Expandir tabela completa por dias"
                  className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 px-2.5 py-1.5 rounded-[8px] text-[11px] font-medium text-[#E5C17B] bg-[#C29B56]/12 hover:bg-[#C29B56]/22 border border-[#C29B56]/30 transition-colors cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Tabela</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPopoverOpen(false)}
                  aria-label="Fechar efetivo"
                  className="w-9 h-9 sm:w-7 sm:h-7 rounded-[7px] flex items-center justify-center text-[#98A89F] hover:text-[#E4EAE6] hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body: Selected Day's Roster List (stays open underneath the centered editor pop-up) */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
                {/* Date Switcher Bar (Today / Tomorrow / Next Days) */}
                <div className="flex items-center justify-between gap-1 rounded-xl border border-white/[0.1] bg-black/25 backdrop-blur-md px-1.5 sm:px-2 py-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDateKey((prev) => addDaysToKey(prev, -1))}
                    aria-label="Dia anterior"
                    title="Dia anterior"
                    className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[#BAC8C0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <div className="flex flex-wrap items-center justify-center gap-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(yesterdayKey)}
                      className={`min-h-[28px] sm:min-h-0 px-2 sm:px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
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
                      className={`min-h-[28px] sm:min-h-0 px-2 sm:px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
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
                      className={`min-h-[28px] sm:min-h-0 px-2 sm:px-1.5 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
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
                      className="w-[106px] min-h-[28px] sm:min-h-0 rounded-md border border-white/[0.12] bg-black/35 px-1.5 py-0.5 text-[11px] font-mono text-[#E7EFEA] tabular-nums focus:outline-none focus:border-[#D8B46E]/60"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedDateKey((prev) => addDaysToKey(prev, 1))}
                    aria-label="Próximo dia"
                    title="Próximo dia"
                    className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center text-[#BAC8C0] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                {/* Banner if logged-in active member hasn't informed their own status for the selected day */}
                {myMember && canSelfUpdateOwn && !mySelectedRecord && (
                  <button
                    type="button"
                    onClick={(e) => handleClickMemberRow(myMember, e.currentTarget)}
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
                <SiscomLoadReveal loading={loading} rows={5} variant="compact">
                  {members.length === 0 ? (
                    <div className="rounded-xl border border-white/[0.1] bg-black/25 px-4 py-6 text-center text-xs text-[#98A89F]">
                      Nenhum militar cadastrado na tabela de efetivo.
                    </div>
                  ) : (
                    <ul className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.1] bg-black/25 overflow-x-hidden max-h-[300px] overflow-y-auto">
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
                              onClick={
                                editable ? (e) => handleClickMemberRow(member, e.currentTarget) : undefined
                              }
                              role={editable ? 'button' : undefined}
                              tabIndex={editable ? 0 : undefined}
                              onKeyDown={
                                editable
                                  ? (e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        handleClickMemberRow(member, e.currentTarget);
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
                                      folgaCell.folgaCount === 0
                                        ? 'Em Serviço neste dia (folga zerada)'
                                        : `${folgaCell.folgaCount} dia(s) de folga de serviço`
                                    }
                                    className={`inline-flex items-center px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-semibold tabular-nums ${
                                      folgaCell.folgaCount === 0
                                        ? 'border-[#D8B46E]/45 bg-[#C9A961]/22 text-[#FFF2CE]'
                                        : 'border-[#D8B46E]/30 bg-[#C9A961]/12 text-[#F2DFB4]'
                                    }`}
                                  >
                                    F:{folgaCell.folgaCount}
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
                </SiscomLoadReveal>

                {/* Daily 06:30–07:00 Notification Row strictly for Active Efetivo Roster Members */}
                {myMember && myMember.notifyDaily0630 !== false && (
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
                          ? 'Alerta diário 06:30–07:00 ativo (todos os dias)'
                          : notificationPermission === 'denied'
                          ? 'Aviso na barra bloqueado · prompt interno 06:30–07:00 ativo'
                          : 'Ativar alerta na barra (06:30–07:00, todos os dias)'}
                      </span>
                    </div>

                    {notificationPermission === 'default' && (
                      <button
                        type="button"
                        onClick={() => void handleEnableNotif()}
                        className="px-2 py-0.5 rounded-md bg-[#C9A961]/20 hover:bg-[#C9A961]/30 border border-[#D8B46E]/45 text-[11px] font-semibold text-[#F6E6BF] transition-colors cursor-pointer shrink-0"
                      >
                        Ativar
                      </button>
                    )}

                    {notificationPermission === 'granted' && (
                      <button
                        type="button"
                        onClick={() => void handleTestNotif()}
                        title="Enviar notificação interativa de teste agora"
                        className="px-2 py-0.5 rounded-md bg-[#2D5A43]/28 hover:bg-[#2D5A43]/45 border border-[#83B499]/40 text-[11px] font-semibold text-[#D6EEE1] transition-colors cursor-pointer shrink-0"
                      >
                        Testar
                      </button>
                    )}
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Status Editor Pop-up emerging from the clicked member row (keeps floating list open behind) */}
      <EfetivoOriginPopup
        open={Boolean(editingTarget && editingMember)}
        origin={editingTarget?.origin}
        title={
          editingMember
            ? `${formatEfetivoMemberLabel(editingMember)} — ${formatFullPtBrDate(selectedDateKey)}`
            : ''
        }
        subtitle="Selecione uma ou mais situações para este dia ou lance um período."
        ariaLabel={
          editingMember
            ? `Editar situação de ${formatEfetivoMemberLabel(editingMember)}`
            : 'Editar situação'
        }
        zIndexClass="z-[140]"
        onClose={() => setEditingTarget(null)}
      >
        {editingMember && (
          <EfetivoStatusForm
            compact
            allowDateChange
            todayKey={todayKey}
            defaultDateKey={selectedDateKey}
            onDateChange={(nextKey) => setSelectedDateKey(nextKey)}
            initialRecord={editingRecord}
            submitLabel="Salvar condição"
            secondaryLabel="Voltar"
            onSecondary={() => setEditingTarget(null)}
            onDelete={
              editingRecord && !editingRecord.isAutoDerived
                ? async () => {
                    await removeMemberRecord(editingRecord);
                    setEditingTarget(null);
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
              setEditingTarget(null);
            }}
          />
        )}
      </EfetivoOriginPopup>

      {/* Floating Circular Efetivo Button (Living Liquid Glass Orb) */}
      <button
        type="button"
        data-open={popoverOpen ? 'true' : undefined}
        onClick={() => setPopoverOpen((prev) => !prev)}
        aria-expanded={popoverOpen}
        aria-label={popoverOpen ? 'Fechar efetivo da seção' : 'Abrir efetivo da seção'}
        title={`Efetivo da Seção (${prontoTodayCount}/${members.length} prontos hoje)`}
        className={`siscom-liquid-orb w-13 h-13 sm:w-14 sm:h-14 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer text-[#F4E6C4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D8B46E]/70 ${
          popoverOpen
            ? ''
            : 'hover:border-[#F2D592] hover:scale-[1.04] active:scale-[0.97]'
        }`}
      >
        {/* Calm breathing gold ring ONLY when own daily check-in is pending */}
        {needsOwnCheckin && !popoverOpen && (
          <span aria-hidden="true" className="siscom-orb-pending-ring" />
        )}

        <BlurSwapIcon iconKey={popoverOpen ? 'open' : 'closed'}>
          {popoverOpen ? (
            <X className="w-5 h-5 sm:w-[22px] sm:h-[22px] text-[#F4E6C4]" />
          ) : (
            <Users className="w-5 h-5 sm:w-[22px] sm:h-[22px] text-[#F4E6C4]" />
          )}
        </BlurSwapIcon>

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
            <SiscomRollingNumber value={prontoTodayCount} />
            <span>/</span>
            <SiscomRollingNumber value={members.length} />
          </span>
        )}
      </button>
    </div>
  );
};
