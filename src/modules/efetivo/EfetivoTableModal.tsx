import React, { useMemo, useState } from 'react';
import {
  BellRing,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../core/auth/AuthContext';
import { SiscomModal, SiscomSpinner } from '../../shared/ui';
import { useEfetivo } from './EfetivoContext';
import { EfetivoStatusForm } from './EfetivoStatusForm';
import {
  EFETIVO_RANK_SUGGESTIONS,
  EFETIVO_STATUS_META,
  EFETIVO_STATUS_ORDER,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  addDaysToKey,
  buildDateKeysRange,
  formatEfetivoMemberLabel,
  formatFullPtBrDate,
  formatRecordPeriodLabel,
  formatShortPtBrDate,
  formatWeekdayShortPtBr,
  getMondayOfWeekKey,
  getMonthDateKeys,
  isWeekendDateKey,
  parseRankAndWarName,
  resolveMemberRecordForDate,
} from './efetivoTypes';

type RangeMode = 'week' | 'fortnight' | 'month';

interface CellEditorTarget {
  member: EfetivoMember;
  dateKey: string;
  existingRecord: EfetivoRecord | null;
}

interface MemberEditDraft {
  rank: string;
  name: string;
  linkedUid: string;
}

export const EfetivoTableModal: React.FC = () => {
  const { managedUsers } = useAuth();
  const {
    members,
    removedMembers,
    records,
    todayKey,
    isOwnerEditor,
    myMemberId,
    tableModalOpen,
    setTableModalOpen,
    canEditMember,
    saveMemberStatus,
    removeMemberRecord,
    addMemberToRoster,
    updateMemberDetails,
    removeMemberFromRoster,
    restoreMemberToRoster,
  } = useEfetivo();

  const [rangeMode, setRangeMode] = useState<RangeMode>('week');
  const [anchorKey, setAnchorKey] = useState<string>(() => todayKey);
  const [cellEditor, setCellEditor] = useState<CellEditorTarget | null>(null);

  // Owner-only roster management drawer state
  const [showManagePanel, setShowManagePanel] = useState(false);
  const [selectedAccountToAdd, setSelectedAccountToAdd] = useState('');
  const [newRank, setNewRank] = useState('');
  const [newName, setNewName] = useState('');
  const [addingMember, setAddingMember] = useState(false);

  const [draftsByMember, setDraftsByMember] = useState<Record<string, MemberEditDraft>>({});
  const [savingMemberId, setSavingMemberId] = useState<EfetivoMemberId | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<EfetivoMemberId | null>(null);
  const [manageError, setManageError] = useState<string | null>(null);
  const [manageNotice, setManageNotice] = useState<string | null>(null);

  const { dateKeys, rangeLabel } = useMemo(() => {
    if (rangeMode === 'month') {
      const m = getMonthDateKeys(anchorKey);
      return { dateKeys: m.keys, rangeLabel: m.label };
    }
    if (rangeMode === 'fortnight') {
      const monday = getMondayOfWeekKey(anchorKey);
      const keys = buildDateKeysRange(monday, 14);
      return {
        dateKeys: keys,
        rangeLabel: `${formatShortPtBrDate(keys[0])} a ${formatShortPtBrDate(keys[keys.length - 1])}`,
      };
    }
    const monday = getMondayOfWeekKey(anchorKey);
    const keys = buildDateKeysRange(monday, 7);
    return {
      dateKeys: keys,
      rangeLabel: `${formatShortPtBrDate(keys[0])} a ${formatShortPtBrDate(keys[keys.length - 1])}`,
    };
  }, [rangeMode, anchorKey]);

  const handleNavigateRange = (direction: -1 | 1) => {
    if (rangeMode === 'month') {
      const [y, m] = anchorKey.split('-').map((n) => parseInt(n, 10));
      const dt = new Date(y, m - 1 + direction, 1, 12, 0, 0);
      const nextY = dt.getFullYear();
      const nextM = String(dt.getMonth() + 1).padStart(2, '0');
      setAnchorKey(`${nextY}-${nextM}-01`);
      return;
    }
    const step = rangeMode === 'fortnight' ? 14 : 7;
    setAnchorKey((prev) => addDaysToKey(prev, direction * step));
  };

  // Active multi-day Baixado / Férias periods overlapping the visible range
  const visiblePeriods = useMemo(() => {
    if (dateKeys.length === 0) return [];
    const first = dateKeys[0];
    const last = dateKeys[dateKeys.length - 1];
    const activeIds = new Set(members.map((m) => m.id));
    return records
      .filter(
        (r) =>
          activeIds.has(r.memberId) &&
          (r.status === 'baixado' || r.status === 'ferias') &&
          r.endDate >= first &&
          r.startDate <= last
      )
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [records, dateKeys, members]);

  const activeUsersForLink = useMemo(() => {
    return managedUsers
      .filter((u) => u.active)
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'));
  }, [managedUsers]);

  const linkedUidsSet = useMemo(() => {
    return new Set(members.map((m) => m.linkedUid).filter(Boolean));
  }, [members]);

  const unlinkedAccountsToAdd = useMemo(() => {
    return activeUsersForLink.filter((u) => !linkedUidsSet.has(u.uid));
  }, [activeUsersForLink, linkedUidsSet]);

  const handleSelectAccountToAdd = (uid: string) => {
    setSelectedAccountToAdd(uid);
    setManageError(null);
    if (!uid) return;
    const user = activeUsersForLink.find((u) => u.uid === uid);
    if (!user) return;
    const parsed = parseRankAndWarName(user.displayName);
    setNewRank(parsed.rank);
    setNewName(parsed.warName || user.displayName);
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setManageError(null);
    setManageNotice(null);

    const cleanName = newName.trim();
    if (!cleanName) {
      setManageError('Informe o nome de guerra do militar.');
      return;
    }

    const pickedUser = selectedAccountToAdd
      ? activeUsersForLink.find((u) => u.uid === selectedAccountToAdd)
      : undefined;

    setAddingMember(true);
    try {
      await addMemberToRoster({
        rank: newRank.trim(),
        name: cleanName,
        linkedUid: pickedUser?.uid || '',
        linkedUsername: pickedUser?.username || '',
        linkedDisplayName: pickedUser?.displayName || '',
      });
      setSelectedAccountToAdd('');
      setNewRank('');
      setNewName('');
      setManageNotice(
        `${formatEfetivoMemberLabel({ rank: newRank.trim(), name: cleanName })} adicionado à tabela com alerta diário às 06:30.`
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao adicionar militar.');
    } finally {
      setAddingMember(false);
    }
  };

  const getDraft = (m: EfetivoMember): MemberEditDraft => {
    return (
      draftsByMember[m.id] ?? {
        rank: m.rank || '',
        name: m.name,
        linkedUid: m.linkedUid || '',
      }
    );
  };

  const updateDraft = (m: EfetivoMember, patch: Partial<MemberEditDraft>) => {
    setDraftsByMember((prev) => ({
      ...prev,
      [m.id]: {
        ...(prev[m.id] ?? {
          rank: m.rank || '',
          name: m.name,
          linkedUid: m.linkedUid || '',
        }),
        ...patch,
      },
    }));
  };

  const handleSaveMemberRow = async (m: EfetivoMember) => {
    const draft = getDraft(m);
    const cleanName = draft.name.trim();
    if (!cleanName) {
      setManageError('O nome de guerra não pode ficar vazio.');
      return;
    }

    const linkedUser = draft.linkedUid
      ? activeUsersForLink.find((u) => u.uid === draft.linkedUid)
      : undefined;

    // If user just selected an account and rank is blank, pull rank from account automatically
    let finalRank = draft.rank.trim();
    if (!finalRank && linkedUser) {
      finalRank = parseRankAndWarName(linkedUser.displayName).rank;
    }

    setSavingMemberId(m.id);
    setManageError(null);
    setManageNotice(null);
    try {
      await updateMemberDetails({
        memberId: m.id,
        rank: finalRank,
        name: cleanName,
        order: m.order,
        notifyDaily0630: true,
        linkedUid: linkedUser?.uid || '',
        linkedUsername: linkedUser?.username || '',
        linkedDisplayName: linkedUser?.displayName || '',
      });
      setDraftsByMember((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
      setManageNotice(
        `Dados de ${formatEfetivoMemberLabel({ rank: finalRank, name: cleanName })} atualizados.`
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao atualizar militar.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleRemoveMember = async (m: EfetivoMember) => {
    setSavingMemberId(m.id);
    setManageError(null);
    setManageNotice(null);
    try {
      await removeMemberFromRoster(m);
      setConfirmRemoveId(null);
      setManageNotice(
        `${formatEfetivoMemberLabel(m)} retirado da tabela (não receberá mais o pop-up nem o alerta das 06:30).`
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao retirar militar.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleRestoreMember = async (m: EfetivoMember) => {
    setSavingMemberId(m.id);
    setManageError(null);
    setManageNotice(null);
    try {
      await restoreMemberToRoster(m);
      setManageNotice(`${formatEfetivoMemberLabel(m)} reincluído na tabela de efetivo.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao reincluir militar.');
    } finally {
      setSavingMemberId(null);
    }
  };

  return (
    <SiscomModal
      open={tableModalOpen}
      onClose={() => {
        setCellEditor(null);
        setShowManagePanel(false);
        setConfirmRemoveId(null);
        setTableModalOpen(false);
      }}
      title="Pronto da Seção — Mapa de Efetivo"
      maxWidthClass="max-w-6xl"
      zIndexClass="z-50"
    >
      <div className="space-y-4">
        {/* Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Range mode switcher */}
          <div className="inline-flex items-center rounded-xl border border-white/[0.1] bg-[#0A110D] p-1 gap-1">
            {(
              [
                { id: 'week', label: 'Semana' },
                { id: 'fortnight', label: '15 dias' },
                { id: 'month', label: 'Mês' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRangeMode(opt.id)}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  rangeMode === opt.id
                    ? 'bg-[#C9A961]/22 text-[#F6E6BF] border border-[#D8B46E]/50'
                    : 'text-[#9EB0A6] hover:text-[#E8EFEA]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Date Navigation */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleNavigateRange(-1)}
              aria-label="Período anterior"
              className="siscom-btn siscom-btn-secondary !min-h-[34px] !px-2.5 text-xs"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorKey(todayKey)}
              className="siscom-btn siscom-btn-secondary !min-h-[34px] !px-3 text-xs font-medium"
            >
              Hoje
            </button>
            <button
              type="button"
              onClick={() => handleNavigateRange(1)}
              aria-label="Próximo período"
              className="siscom-btn siscom-btn-secondary !min-h-[34px] !px-2.5 text-xs"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="ml-1 text-xs font-semibold text-[#F4E6C4] tabular-nums">
              {rangeLabel}
            </span>
          </div>

          {/* Owner-only Manage Roster Button */}
          {isOwnerEditor && (
            <button
              type="button"
              onClick={() => {
                setManageError(null);
                setManageNotice(null);
                setShowManagePanel((prev) => !prev);
              }}
              className={`siscom-btn !min-h-[34px] !px-3 text-xs ${
                showManagePanel ? 'siscom-btn-primary' : 'siscom-btn-secondary'
              }`}
            >
              <UserCog className="w-3.5 h-3.5" />
              <span>Gerenciar efetivo</span>
            </button>
          )}
        </div>

        {/* Owner-only Roster Management Drawer (Add / Edit Rank & Account / Remove / Restore) */}
        {isOwnerEditor && showManagePanel && (
          <div className="rounded-xl border border-[#C9A961]/35 bg-[#111914]/95 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F4E6C4]">
                <ShieldCheck className="w-4 h-4 text-[#E5C17B] shrink-0" />
                <span>Gerenciar militares da tabela e alerta padrão às 06:30</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowManagePanel(false);
                  setConfirmRemoveId(null);
                }}
                className="text-[#98A89F] hover:text-white cursor-pointer"
                aria-label="Fechar gerenciamento de efetivo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-start gap-2 rounded-lg border border-[#83B499]/25 bg-[#122219]/70 px-3 py-2 text-[11px] text-[#BBD2C5]">
              <BellRing className="w-3.5 h-3.5 text-[#83B499] shrink-0 mt-0.5" />
              <span>
                Os militares listados abaixo recebem o pop-up automático ao entrar <strong>antes das 07:00</strong> e a notificação às <strong>06:30</strong> no celular (<strong>segunda a sexta, exceto feriados</strong>, quando permitirem notificações no aparelho).
              </span>
            </div>

            {manageError && (
              <div className="rounded-lg border border-red-400/35 bg-red-500/15 px-3 py-2 text-xs text-red-200">
                {manageError}
              </div>
            )}
            {manageNotice && (
              <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                {manageNotice}
              </div>
            )}

            {/* Add New Military Member Form */}
            <form
              onSubmit={handleAddMember}
              className="rounded-xl border border-white/[0.08] bg-[#0A110D]/90 p-3 space-y-2.5"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#DFBC75]">
                Adicionar militar à tabela
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-4 space-y-1">
                  <label className="text-[10px] font-medium text-[#9EB0A6]">
                    Conta do aplicativo (preenche automático)
                  </label>
                  <select
                    value={selectedAccountToAdd}
                    onChange={(e) => handleSelectAccountToAdd(e.target.value)}
                    className="siscom-input !min-h-[36px] !py-1 text-xs"
                  >
                    <option value="">Selecionar conta cadastrada...</option>
                    {unlinkedAccountsToAdd.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} (@{u.username})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[10px] font-medium text-[#9EB0A6]">Graduação</label>
                  <input
                    type="text"
                    list="efetivo-rank-suggestions"
                    maxLength={40}
                    value={newRank}
                    onChange={(e) => setNewRank(e.target.value)}
                    placeholder="Ex.: 3º Sgt"
                    className="siscom-input !min-h-[36px] !py-1 text-xs"
                  />
                </div>

                <div className="sm:col-span-4 space-y-1">
                  <label className="text-[10px] font-medium text-[#9EB0A6]">Nome de guerra *</label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex.: Silva"
                    className="siscom-input !min-h-[36px] !py-1 text-xs"
                  />
                </div>

                <div className="sm:col-span-2 flex items-end">
                  <button
                    type="submit"
                    disabled={addingMember}
                    className="w-full siscom-btn siscom-btn-primary !min-h-[36px] !px-3 text-xs"
                  >
                    {addingMember ? (
                      <SiscomSpinner className="w-3.5 h-3.5" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>Adicionar</span>
                  </button>
                </div>
              </div>

              <datalist id="efetivo-rank-suggestions">
                {EFETIVO_RANK_SUGGESTIONS.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </form>

            {/* Current Active Roster Cards */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#9EB0A6]">
                Militares na tabela ({members.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {members.map((m) => {
                  const draft = getDraft(m);
                  const isDirty =
                    draft.rank.trim() !== (m.rank || '').trim() ||
                    draft.name.trim() !== m.name.trim() ||
                    draft.linkedUid !== (m.linkedUid || '');
                  const isBusy = savingMemberId === m.id;
                  const confirmingRemove = confirmRemoveId === m.id;

                  return (
                    <div
                      key={m.id}
                      className="rounded-xl border border-white/[0.08] bg-[#0A110D]/85 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-[#F4E6C4] truncate">
                          {formatEfetivoMemberLabel(m)}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            title="Notificação às 06:30 (segunda a sexta, exceto feriados)"
                            className="inline-flex items-center gap-1 text-[10px] font-mono text-[#83B499] px-1.5 py-0.5 rounded bg-[#2D5A43]/25 border border-[#83B499]/25"
                          >
                            <BellRing className="w-2.5 h-2.5" />
                            06:30
                          </span>

                          {confirmingRemove ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRemoveMember(m)}
                                className="px-2 py-0.5 rounded bg-rose-500/25 border border-rose-400/50 text-[10px] font-semibold text-rose-100 hover:bg-rose-500/35 cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveId(null)}
                                className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-[#9EB0A6] hover:text-white cursor-pointer"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmRemoveId(m.id)}
                              title={`Retirar ${formatEfetivoMemberLabel(m)} da tabela`}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#98A89F] hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-12 gap-1.5">
                        <input
                          type="text"
                          list="efetivo-rank-suggestions"
                          maxLength={40}
                          value={draft.rank}
                          onChange={(e) => updateDraft(m, { rank: e.target.value })}
                          placeholder="Grad."
                          aria-label={`Graduação de ${m.name}`}
                          className="col-span-4 siscom-input !min-h-[32px] !py-1 !px-2 text-xs"
                        />
                        <input
                          type="text"
                          maxLength={80}
                          value={draft.name}
                          onChange={(e) => updateDraft(m, { name: e.target.value })}
                          placeholder="Nome de guerra"
                          aria-label={`Nome de ${m.name}`}
                          className="col-span-8 siscom-input !min-h-[32px] !py-1 !px-2 text-xs"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <select
                          disabled={isBusy}
                          value={draft.linkedUid}
                          onChange={(e) => {
                            const nextUid = e.target.value;
                            const u = activeUsersForLink.find((x) => x.uid === nextUid);
                            const autoRank =
                              !draft.rank.trim() && u
                                ? parseRankAndWarName(u.displayName).rank
                                : draft.rank;
                            updateDraft(m, { linkedUid: nextUid, rank: autoRank });
                          }}
                          aria-label={`Conta vinculada de ${m.name}`}
                          className="flex-1 siscom-input !min-h-[32px] !py-1 text-xs"
                        >
                          <option value="">Sem vínculo fixo (automático)</option>
                          {activeUsersForLink.map((u) => (
                            <option key={u.uid} value={u.uid}>
                              {u.displayName} (@{u.username})
                            </option>
                          ))}
                        </select>

                        {isDirty && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveMemberRow(m)}
                            className="siscom-btn siscom-btn-primary !min-h-[32px] !px-2.5 text-xs shrink-0"
                          >
                            {isBusy ? (
                              <SiscomSpinner className="w-3.5 h-3.5" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <span>Salvar</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Removed Members (1-click Restore) */}
            {removedMembers.length > 0 && (
              <div className="pt-1 border-t border-white/[0.08] space-y-2">
                <div className="text-[11px] font-medium text-[#8FA197]">
                  Retirados da tabela (clique para reincluir)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {removedMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={savingMemberId === m.id}
                      onClick={() => void handleRestoreMember(m)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-xs text-[#C8D4CD] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3 text-[#E5C17B]" />
                      <span>{formatEfetivoMemberLabel(m)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Legend Bar */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {EFETIVO_STATUS_ORDER.map((key) => {
            const meta = EFETIVO_STATUS_META[key];
            return (
              <span
                key={key}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border ${meta.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                <span>{meta.label}</span>
              </span>
            );
          })}
          <span className="text-[#8FA197] ml-auto">
            {isOwnerEditor
              ? 'Clique em qualquer célula para editar ou lançar período'
              : 'Clique nas células da sua linha para atualizar sua situação'}
          </span>
        </div>

        {/* Multi-Day Matrix Table */}
        <div className="rounded-xl border border-white/[0.1] bg-[#090F0C]/85 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.1] bg-white/[0.03]">
                <th className="sticky left-0 z-10 bg-[#0E1712] px-3 py-2.5 text-left font-semibold text-[#F4E6C4] border-r border-white/[0.1] min-w-[170px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#DFBC75]" />
                    <span>Militar</span>
                  </span>
                </th>
                {dateKeys.map((dk) => {
                  const isToday = dk === todayKey;
                  const isWeekend = isWeekendDateKey(dk);
                  return (
                    <th
                      key={dk}
                      className={`px-2 py-2 text-center border-r border-white/[0.06] last:border-r-0 ${
                        rangeMode === 'month' ? 'min-w-[66px]' : 'min-w-[108px]'
                      } ${
                        isToday
                          ? 'bg-[#C9A961]/18 text-[#FFF3D1]'
                          : isWeekend
                          ? 'bg-white/[0.02] text-[#7F9187]'
                          : 'text-[#BAC8C0]'
                      }`}
                    >
                      <div className="text-[10px] uppercase tracking-wider opacity-80">
                        {formatWeekdayShortPtBr(dk)}
                      </div>
                      <div className="font-mono text-[11px] font-semibold tabular-nums">
                        {formatShortPtBrDate(dk)}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07]">
              {members.length === 0 ? (
                <tr>
                  <td
                    colSpan={dateKeys.length + 1}
                    className="px-4 py-8 text-center text-xs text-[#8FA197]"
                  >
                    Nenhum militar na tabela de efetivo.
                  </td>
                </tr>
              ) : (
                members.map((member) => {
                  const editable = canEditMember(member.id);
                  const isMe = member.id === myMemberId;
                  const fullLabel = formatEfetivoMemberLabel(member);

                  return (
                    <tr key={member.id} className="hover:bg-white/[0.02]">
                      <td className="sticky left-0 z-10 bg-[#0D1511] px-3 py-2.5 border-r border-white/[0.1] whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {member.rank && (
                            <span className="text-[11px] font-semibold text-[#DFBC75]">
                              {member.rank}
                            </span>
                          )}
                          <span className="font-semibold text-[#EDF3EF]">{member.name}</span>
                          {isMe && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#2D5A43]/40 text-[#9AD0B3] border border-[#83B499]/30">
                              Você
                            </span>
                          )}
                        </div>
                      </td>

                      {dateKeys.map((dk) => {
                        const rec = resolveMemberRecordForDate(member.id, dk, records);
                        const meta = rec ? EFETIVO_STATUS_META[rec.status] : null;
                        const isToday = dk === todayKey;
                        const isWeekend = isWeekendDateKey(dk);
                        const tooltip = rec
                          ? `${fullLabel} (${formatFullPtBrDate(dk)}): ${meta?.label}${
                              rec.detail ? ` — ${rec.detail}` : ''
                            }${
                              rec.startDate !== rec.endDate
                                ? ` (${formatRecordPeriodLabel(rec)})`
                                : ''
                            }`
                          : `${fullLabel} (${formatFullPtBrDate(dk)}): Não informado`;

                        return (
                          <td
                            key={dk}
                            title={tooltip}
                            className={`p-1.5 border-r border-white/[0.06] last:border-r-0 align-top ${
                              isToday
                                ? 'bg-[#C9A961]/[0.07]'
                                : isWeekend
                                ? 'bg-black/20'
                                : ''
                            }`}
                          >
                            <button
                              type="button"
                              disabled={!editable}
                              onClick={() => {
                                if (!editable) return;
                                setCellEditor({
                                  member,
                                  dateKey: dk,
                                  existingRecord: rec,
                                });
                              }}
                              className={`w-full min-h-[42px] rounded-lg border px-1.5 py-1 text-left transition-all flex flex-col justify-center ${
                                meta
                                  ? `${meta.cellClass}`
                                  : 'border-dashed border-white/[0.08] text-[#6D7F75]'
                              } ${
                                editable
                                  ? 'hover:border-[#E5C17B]/70 hover:brightness-110 cursor-pointer'
                                  : 'cursor-default opacity-95'
                              }`}
                            >
                              {meta ? (
                                <>
                                  <div className="flex items-center gap-1">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`}
                                    />
                                    <span className="text-[11px] font-semibold truncate">
                                      {rangeMode === 'month'
                                        ? meta.shortLabel.slice(0, 6)
                                        : meta.shortLabel}
                                    </span>
                                  </div>
                                  {rec?.detail && rangeMode !== 'month' && (
                                    <span className="text-[10px] opacity-85 truncate pl-2.5">
                                      {rec.detail}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-[10px] text-center opacity-50">—</span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Active Baixado / Férias Periods in visible window */}
        {visiblePeriods.length > 0 && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0B120E]/75 p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#DFBC75]">
              <CalendarRange className="w-3.5 h-3.5" />
              <span>Períodos registrados neste intervalo (Baixado / Férias)</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {visiblePeriods.map((rec) => {
                const m = members.find((x) => x.id === rec.memberId);
                const meta = EFETIVO_STATUS_META[rec.status];
                const editable = m ? canEditMember(m.id) : false;
                return (
                  <button
                    key={rec.id}
                    type="button"
                    disabled={!editable || !m}
                    onClick={() => {
                      if (!editable || !m) return;
                      setCellEditor({
                        member: m,
                        dateKey: rec.startDate,
                        existingRecord: rec,
                      });
                    }}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs ${
                      meta.badgeClass
                    } ${editable ? 'hover:brightness-110 cursor-pointer' : 'cursor-default'}`}
                  >
                    <span className="font-semibold">
                      {m ? formatEfetivoMemberLabel(m) : rec.memberId}
                    </span>
                    <span>· {meta.label}</span>
                    <span className="font-mono text-[11px] opacity-90">
                      {formatRecordPeriodLabel(rec)}
                    </span>
                    {rec.detail && <span className="opacity-80">({rec.detail})</span>}
                    {editable && <Edit3 className="w-3 h-3 opacity-80" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Inline Cell Editor Drawer */}
        {cellEditor && (
          <div className="rounded-2xl border border-[#D8B46E]/45 bg-[#0D1612]/95 p-4 space-y-3 shadow-[0_14px_36px_rgba(0,0,0,0.55)]">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.08]">
              <div>
                <div className="text-sm font-semibold text-[#F6EAD0]">
                  {formatEfetivoMemberLabel(cellEditor.member)} —{' '}
                  {formatFullPtBrDate(cellEditor.dateKey)}
                </div>
                <div className="text-[11px] text-[#9EB0A6]">
                  Selecione a condição para este dia ou lance um período de Baixado / Férias.
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCellEditor(null)}
                aria-label="Fechar editor"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <EfetivoStatusForm
              defaultDateKey={cellEditor.dateKey}
              initialRecord={cellEditor.existingRecord}
              submitLabel="Salvar alteração"
              secondaryLabel="Cancelar"
              onSecondary={() => setCellEditor(null)}
              onDelete={
                cellEditor.existingRecord
                  ? async () => {
                      await removeMemberRecord(cellEditor.existingRecord!);
                      setCellEditor(null);
                    }
                  : undefined
              }
              onSubmit={async ({ status, detail, startDate, endDate }) => {
                const existing = cellEditor.existingRecord;
                await saveMemberStatus({
                  memberId: cellEditor.member.id,
                  status,
                  detail,
                  startDate,
                  endDate,
                  existingRecordId:
                    existing &&
                    existing.status === status &&
                    existing.startDate === startDate &&
                    existing.endDate === endDate
                      ? existing.id
                      : undefined,
                });
                setCellEditor(null);
              }}
            />
          </div>
        )}
      </div>
    </SiscomModal>
  );
};
