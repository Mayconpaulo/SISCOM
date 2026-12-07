import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  BellOff,
  BellRing,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  FileSpreadsheet,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  Tag,
  Trash2,
  Unlock,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../core/auth/AuthContext';
import { SiscomModal, SiscomSpinner } from '../../shared/ui';
import { useEfetivo } from './EfetivoContext';
import { EfetivoSheetsSyncPanel } from './EfetivoSheetsSyncPanel';
import { EfetivoStatusForm } from './EfetivoStatusForm';
import {
  EFETIVO_RANK_SUGGESTIONS,
  EFETIVO_STATUS_COLOR_KEYS,
  EFETIVO_STATUS_COLOR_PRESETS,
  EfetivoFolgaDayCell,
  EfetivoMember,
  EfetivoMemberId,
  EfetivoRecord,
  EfetivoStatusColorKey,
  addDaysToKey,
  buildDateKeysRange,
  computeMemberFolgaMap,
  doesRecordResetFolga,
  formatEfetivoMemberLabel,
  formatFullPtBrDate,
  formatRecordPeriodLabel,
  formatRecordStatusLabels,
  formatShortPtBrDate,
  formatWeekdayShortPtBr,
  getMondayOfWeekKey,
  getMonthDateKeys,
  getRecordStatuses,
  isBrazilianHolidayDate,
  isWeekendDateKey,
  parseDateKeyLocal,
  parseRankAndWarName,
  resolveMemberRecordForDate,
} from './efetivoTypes';

type RangeMode = 'week' | 'fortnight' | 'month';
type ManageTab = 'roster' | 'tags' | 'permissions';

interface CellEditorTarget {
  member: EfetivoMember;
  dateKey: string;
  existingRecord: EfetivoRecord | null;
}

interface MemberEditDraft {
  rank: string;
  name: string;
  linkedUid: string;
  folgaOffset: string;
}

export const EfetivoTableModal: React.FC = () => {
  const { managedUsers } = useAuth();
  const {
    members,
    removedMembers,
    records,
    efetivoConfig,
    activeStatuses,
    hiddenBuiltInStatuses,
    resolveStatusMeta,
    todayKey,
    isEfetivoAdmin,
    isOwnerEditor,
    myMemberId,
    todayFolgaByMember,
    tableModalOpen,
    setTableModalOpen,
    tableManagePanelOpen,
    setTableManagePanelOpen,
    tableSheetsPanelOpen,
    setTableSheetsPanelOpen,
    hasPendingSheetSync,
    googleSheetsSession,
    sheetAutoSyncBusy,
    connectGoogleSheets,
    syncPullFromSheetNow,
    canEditMember,
    saveMemberStatus,
    removeMemberRecord,
    addMemberToRoster,
    updateMemberDetails,
    reorderMemberInRoster,
    removeMemberFromRoster,
    restoreMemberToRoster,
    toggleGlobalEditorPermission,
    addCustomStatusTag,
    removeStatusTag,
    restoreBuiltInStatusTag,
  } = useEfetivo();

  const [rangeMode, setRangeMode] = useState<RangeMode>('week');
  const [anchorKey, setAnchorKey] = useState<string>(() => todayKey);
  const [cellEditor, setCellEditor] = useState<CellEditorTarget | null>(null);

  useEffect(() => {
    if (!cellEditor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setCellEditor(null);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [cellEditor]);

  // Manager drawer state (synced with context so floating widget can open directly on it)
  const [manageTab, setManageTab] = useState<ManageTab>('roster');
  const [selectedAccountToAdd, setSelectedAccountToAdd] = useState('');
  const [newRank, setNewRank] = useState('');
  const [newName, setNewName] = useState('');
  const [newNotify0630, setNewNotify0630] = useState(true);
  const [newCanSelfEdit, setNewCanSelfEdit] = useState(true);
  const [addingMember, setAddingMember] = useState(false);

  // Admin status tags form state
  const [newTagLabel, setNewTagLabel] = useState('');
  const [newTagShortLabel, setNewTagShortLabel] = useState('');
  const [newTagColor, setNewTagColor] = useState<EfetivoStatusColorKey>('teal');
  const [newTagNeedsDetail, setNewTagNeedsDetail] = useState(false);
  const [newTagNeedsPeriod, setNewTagNeedsPeriod] = useState(false);
  const [newTagResetsFolga, setNewTagResetsFolga] = useState(false);
  const [savingTag, setSavingTag] = useState(false);
  const [busyTagKey, setBusyTagKey] = useState<string | null>(null);

  const [draftsByMember, setDraftsByMember] = useState<Record<string, MemberEditDraft>>({});
  const [savingMemberId, setSavingMemberId] = useState<EfetivoMemberId | null>(null);
  const [togglingEditorUid, setTogglingEditorUid] = useState<string | null>(null);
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

  // Active multi-day period records overlapping the visible range
  const visiblePeriods = useMemo(() => {
    if (dateKeys.length === 0) return [];
    const first = dateKeys[0];
    const last = dateKeys[dateKeys.length - 1];
    const activeIds = new Set(members.map((m) => m.id));
    return records
      .filter(
        (r) =>
          activeIds.has(r.memberId) &&
          (r.startDate !== r.endDate ||
            r.status === 'baixado' ||
            r.status === 'ferias' ||
            resolveStatusMeta(r.status).needsPeriod) &&
          r.endDate >= first &&
          r.startDate <= last
      )
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [records, dateKeys, members, resolveStatusMeta]);

  const folgaByMemberByDate = useMemo(() => {
    const out: Record<EfetivoMemberId, Record<string, EfetivoFolgaDayCell>> = {};
    for (const m of members) {
      out[m.id] = computeMemberFolgaMap(m, dateKeys, records, efetivoConfig.customStatuses);
    }
    return out;
  }, [members, dateKeys, records, efetivoConfig.customStatuses]);

  const maxTodayFolga = useMemo(() => {
    let max = 0;
    for (const m of members) {
      const c = todayFolgaByMember[m.id]?.folgaCount ?? 0;
      if (c > max) max = c;
    }
    return max;
  }, [members, todayFolgaByMember]);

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
        notifyDaily0630: newNotify0630,
        canSelfEdit: newCanSelfEdit,
      });
      setSelectedAccountToAdd('');
      setNewRank('');
      setNewName('');
      setNewNotify0630(true);
      setNewCanSelfEdit(true);
      setManageNotice(
        `${formatEfetivoMemberLabel({ rank: newRank.trim(), name: cleanName })} adicionado à tabela.`
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao adicionar militar.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleAddStatusTag = async (e: React.FormEvent) => {
    e.preventDefault();
    setManageError(null);
    setManageNotice(null);
    const cleanLabel = newTagLabel.trim();
    if (!cleanLabel) {
      setManageError('Informe o nome da nova etiqueta.');
      return;
    }
    setSavingTag(true);
    try {
      await addCustomStatusTag({
        label: cleanLabel,
        shortLabel: newTagShortLabel.trim() || undefined,
        color: newTagColor,
        needsDetail: newTagNeedsDetail,
        needsPeriod: newTagNeedsPeriod,
        resetsFolga: newTagResetsFolga,
      });
      setNewTagLabel('');
      setNewTagShortLabel('');
      setNewTagNeedsDetail(false);
      setNewTagNeedsPeriod(false);
      setNewTagResetsFolga(false);
      setManageNotice(`Etiqueta "${cleanLabel}" adicionada ao Pronto da Seção.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao adicionar etiqueta.');
    } finally {
      setSavingTag(false);
    }
  };

  const handleRemoveStatusTag = async (statusValue: string, label: string) => {
    setManageError(null);
    setManageNotice(null);
    setBusyTagKey(statusValue);
    try {
      await removeStatusTag(statusValue);
      setManageNotice(`Etiqueta "${label}" removida.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao remover etiqueta.');
    } finally {
      setBusyTagKey(null);
    }
  };

  const handleRestoreStatusTag = async (statusValue: string, label: string) => {
    setManageError(null);
    setManageNotice(null);
    setBusyTagKey(statusValue);
    try {
      await restoreBuiltInStatusTag(statusValue);
      setManageNotice(`Etiqueta "${label}" restaurada.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao restaurar etiqueta.');
    } finally {
      setBusyTagKey(null);
    }
  };

  const getDraft = (m: EfetivoMember): MemberEditDraft => {
    return (
      draftsByMember[m.id] ?? {
        rank: m.rank || '',
        name: m.name,
        linkedUid: m.linkedUid || '',
        folgaOffset: String(m.folgaOffset ?? 0),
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
          folgaOffset: String(m.folgaOffset ?? 0),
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

    const parsedFolgaOffset = Math.max(0, Math.min(365, parseInt(draft.folgaOffset, 10) || 0));
    const offsetChanged = parsedFolgaOffset !== (m.folgaOffset ?? 0);

    setSavingMemberId(m.id);
    setManageError(null);
    setManageNotice(null);
    try {
      await updateMemberDetails({
        memberId: m.id,
        rank: finalRank,
        name: cleanName,
        order: m.order,
        notifyDaily0630: m.notifyDaily0630 !== false,
        canSelfEdit: m.canSelfEdit !== false,
        folgaOffset: parsedFolgaOffset,
        folgaOffsetDate: offsetChanged ? todayKey : m.folgaOffsetDate || '',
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

  const handleToggleMemberFlag = async (
    m: EfetivoMember,
    field: 'notifyDaily0630' | 'canSelfEdit'
  ) => {
    setSavingMemberId(m.id);
    setManageError(null);
    setManageNotice(null);
    try {
      const nextNotify =
        field === 'notifyDaily0630' ? m.notifyDaily0630 === false : m.notifyDaily0630 !== false;
      const nextSelfEdit =
        field === 'canSelfEdit' ? m.canSelfEdit === false : m.canSelfEdit !== false;

      await updateMemberDetails({
        memberId: m.id,
        rank: m.rank,
        name: m.name,
        order: m.order,
        notifyDaily0630: nextNotify,
        canSelfEdit: nextSelfEdit,
        linkedUid: m.linkedUid || '',
        linkedUsername: m.linkedUsername || '',
        linkedDisplayName: m.linkedDisplayName || '',
      });
      const label = formatEfetivoMemberLabel(m);
      setManageNotice(
        field === 'notifyDaily0630'
          ? `Alerta 06:30 ${nextNotify ? 'ativado' : 'desativado'} para ${label}.`
          : `${label}: ${
              nextSelfEdit
                ? 'pode alterar o próprio pronto'
                : 'alteração restrita somente a gestores'
            }.`
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao atualizar configuração.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleReorderMember = async (m: EfetivoMember, direction: -1 | 1) => {
    setSavingMemberId(m.id);
    setManageError(null);
    try {
      await reorderMemberInRoster(m.id, direction);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao reordenar tabela.');
    } finally {
      setSavingMemberId(null);
    }
  };

  const handleQuickAddAccount = async (user: {
    uid: string;
    username: string;
    displayName: string;
  }) => {
    setTogglingEditorUid(user.uid);
    setManageError(null);
    setManageNotice(null);
    try {
      const parsed = parseRankAndWarName(user.displayName);
      await addMemberToRoster({
        rank: parsed.rank,
        name: parsed.warName || user.displayName,
        linkedUid: user.uid,
        linkedUsername: user.username,
        linkedDisplayName: user.displayName,
        notifyDaily0630: true,
        canSelfEdit: true,
      });
      setManageNotice(`${user.displayName} incluído na tabela do Pronto da Seção.`);
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao incluir militar na tabela.');
    } finally {
      setTogglingEditorUid(null);
    }
  };

  const handleToggleGlobalEditor = async (
    uid: string,
    label: string,
    currentlyAllowed: boolean
  ) => {
    setTogglingEditorUid(uid);
    setManageError(null);
    setManageNotice(null);
    try {
      await toggleGlobalEditorPermission(uid, label, !currentlyAllowed);
      setManageNotice(
        !currentlyAllowed
          ? `${label} agora pode alterar o pronto de todos os militares e gerenciar a tabela.`
          : `${label} não tem mais permissão para alterar o pronto de outros militares.`
      );
    } catch (err) {
      setManageError(err instanceof Error ? err.message : 'Erro ao atualizar permissão.');
    } finally {
      setTogglingEditorUid(null);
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
        setTableManagePanelOpen(false);
        setTableSheetsPanelOpen(false);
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

          {/* Manager Actions: Google Sheets Sync + Roster & Permissions */}
          {isOwnerEditor && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTableManagePanelOpen(false);
                  setTableSheetsPanelOpen((prev) => !prev);
                }}
                className={`relative siscom-btn !min-h-[34px] !px-3 text-xs ${
                  tableSheetsPanelOpen ? 'siscom-btn-primary' : 'siscom-btn-secondary'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#83B499]" />
                <span>{googleSheetsSession.connected ? 'Planilha ativa' : 'Google Sheets'}</span>
                {hasPendingSheetSync ? (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-300"
                    title="Há alterações recentes prontas para sincronizar"
                  />
                ) : googleSheetsSession.connected ? (
                  <span
                    className="w-2 h-2 rounded-full bg-emerald-400"
                    title="Conectado ao Google Sheets — sincronização automática ativa"
                  />
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => {
                  setManageError(null);
                  setManageNotice(null);
                  setTableSheetsPanelOpen(false);
                  setTableManagePanelOpen((prev) => !prev);
                }}
                className={`siscom-btn !min-h-[34px] !px-3 text-xs ${
                  tableManagePanelOpen ? 'siscom-btn-primary' : 'siscom-btn-secondary'
                }`}
              >
                <UserCog className="w-3.5 h-3.5" />
                <span>Gerenciar efetivo</span>
              </button>
            </div>
          )}
        </div>

        {/* Pending Google Sheets Sync Banner */}
        {efetivoConfig.sheetSpreadsheetId &&
          efetivoConfig.sheetTabName &&
          (hasPendingSheetSync || !googleSheetsSession.connected) &&
          !tableSheetsPanelOpen && (
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-100">
                <FileSpreadsheet className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  {!googleSheetsSession.connected ? (
                    <>
                      Conecte sua conta Google para puxar alterações da planilha{' '}
                      <strong>{efetivoConfig.sheetSpreadsheetTitle || 'Escala Meio Expediente'}</strong>{' '}
                      automaticamente{hasPendingSheetSync ? ' e enviar suas edições pendentes' : ''}.
                    </>
                  ) : (
                    <>
                      Há alterações recentes no SISCOM prontas para sincronizar com a planilha{' '}
                      <strong>{efetivoConfig.sheetSpreadsheetTitle || 'Google Sheets'}</strong>.
                    </>
                  )}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {!googleSheetsSession.connected ? (
                  <button
                    type="button"
                    disabled={sheetAutoSyncBusy}
                    onClick={() => {
                      void connectGoogleSheets().catch(() => {
                        if (isOwnerEditor) {
                          setTableManagePanelOpen(false);
                          setTableSheetsPanelOpen(true);
                        }
                      });
                    }}
                    className="siscom-btn siscom-btn-primary !min-h-[30px] !px-2.5 text-[11px]"
                  >
                    Conectar Google e sincronizar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={sheetAutoSyncBusy}
                    onClick={() =>
                      void syncPullFromSheetNow({ offerPushAfter: true, silentIfUnchanged: false })
                    }
                    className="siscom-btn siscom-btn-primary !min-h-[30px] !px-2.5 text-[11px]"
                  >
                    {sheetAutoSyncBusy ? 'Verificando...' : 'Sincronizar agora'}
                  </button>
                )}
              </div>
            </div>
          )}

        {/* Google Sheets Bidirectional Sync Panel */}
        {isOwnerEditor && tableSheetsPanelOpen && (
          <EfetivoSheetsSyncPanel
            onClose={() => setTableSheetsPanelOpen(false)}
            onJumpToDate={(dk) => {
              setRangeMode('month');
              setAnchorKey(dk);
            }}
          />
        )}

        {/* Manager Drawer: Participating Roster + Permissions ("Quem pode mudar") */}
        {isOwnerEditor && tableManagePanelOpen && (
          <div className="rounded-xl border border-[#C9A961]/35 bg-[#111914]/95 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F4E6C4]">
                <ShieldCheck className="w-4 h-4 text-[#E5C17B] shrink-0" />
                <span>Gerenciar Pronto da Seção</span>
              </div>

              <div className="flex items-center gap-2">
                {/* Management Sub-Tabs */}
                <div className="inline-flex items-center rounded-lg border border-white/[0.1] bg-[#0A110D] p-0.5 gap-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setManageTab('roster');
                      setManageError(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      manageTab === 'roster'
                        ? 'bg-[#C9A961]/24 text-[#F6E6BF] border border-[#D8B46E]/45'
                        : 'text-[#9EB0A6] hover:text-white'
                    }`}
                  >
                    Participantes ({members.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManageTab('tags');
                      setManageError(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      manageTab === 'tags'
                        ? 'bg-[#C9A961]/24 text-[#F6E6BF] border border-[#D8B46E]/45'
                        : 'text-[#9EB0A6] hover:text-white'
                    }`}
                  >
                    Etiquetas ({activeStatuses.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setManageTab('permissions');
                      setManageError(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      manageTab === 'permissions'
                        ? 'bg-[#C9A961]/24 text-[#F6E6BF] border border-[#D8B46E]/45'
                        : 'text-[#9EB0A6] hover:text-white'
                    }`}
                  >
                    Quem pode mudar
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setTableManagePanelOpen(false);
                    setConfirmRemoveId(null);
                  }}
                  className="text-[#98A89F] hover:text-white cursor-pointer"
                  aria-label="Fechar gerenciamento de efetivo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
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

            {manageTab === 'roster' ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2 rounded-lg border border-[#83B499]/25 bg-[#122219]/70 px-3 py-2 text-[11px] text-[#BBD2C5]">
                  <BellRing className="w-3.5 h-3.5 text-[#83B499] shrink-0 mt-0.5" />
                  <span>
                    Militares ativos recebem o pop-up ao entrar <strong>antes das 07:00</strong> e a notificação às <strong>06:30</strong> (<strong>seg a sex, exceto feriados</strong>). Você pode ligar/desligar o alerta, reordenar, editar graduação ou definir quem pode alterar o próprio pronto.
                  </span>
                </div>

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
                      <label className="text-[10px] font-medium text-[#9EB0A6]">
                        Nome de guerra *
                      </label>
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

                  <div className="flex flex-wrap items-center gap-4 pt-0.5 text-[11px] text-[#B7C8BF]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={newNotify0630}
                        onChange={(e) => setNewNotify0630(e.target.checked)}
                        className="accent-[#C9A961] rounded"
                      />
                      <span>Receber alerta 06:30 (seg–sex)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={newCanSelfEdit}
                        onChange={(e) => setNewCanSelfEdit(e.target.checked)}
                        className="accent-[#C9A961] rounded"
                      />
                      <span>Pode alterar o próprio pronto</span>
                    </label>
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
                    Militares participantes ({members.length})
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {members.map((m, idx) => {
                      const draft = getDraft(m);
                      const isDirty =
                        draft.rank.trim() !== (m.rank || '').trim() ||
                        draft.name.trim() !== m.name.trim() ||
                        draft.linkedUid !== (m.linkedUid || '') ||
                        (parseInt(draft.folgaOffset, 10) || 0) !== (m.folgaOffset ?? 0);
                      const isBusy = savingMemberId === m.id;
                      const confirmingRemove = confirmRemoveId === m.id;
                      const notifyOn = m.notifyDaily0630 !== false;
                      const selfEditOn = m.canSelfEdit !== false;

                      return (
                        <div
                          key={m.id}
                          className="rounded-xl border border-white/[0.08] bg-[#0A110D]/85 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[10px] font-mono text-[#7D9186] w-4 shrink-0">
                                {idx + 1}.
                              </span>
                              <span className="text-xs font-semibold text-[#F4E6C4] truncate">
                                {formatEfetivoMemberLabel(m)}
                              </span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy || idx === 0}
                                onClick={() => void handleReorderMember(m, -1)}
                                title="Mover para cima"
                                className="w-6 h-6 rounded-md flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy || idx === members.length - 1}
                                onClick={() => void handleReorderMember(m, 1)}
                                title="Mover para baixo"
                                className="w-6 h-6 rounded-md flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>

                              {confirmingRemove ? (
                                <div className="inline-flex items-center gap-1 ml-1">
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
                                  className="w-6 h-6 rounded-md flex items-center justify-center text-[#98A89F] hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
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
                              className="col-span-3 siscom-input !min-h-[32px] !py-1 !px-2 text-xs"
                            />
                            <input
                              type="text"
                              maxLength={80}
                              value={draft.name}
                              onChange={(e) => updateDraft(m, { name: e.target.value })}
                              placeholder="Nome de guerra"
                              aria-label={`Nome de ${m.name}`}
                              className="col-span-6 siscom-input !min-h-[32px] !py-1 !px-2 text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              max={365}
                              value={draft.folgaOffset}
                              onChange={(e) => updateDraft(m, { folgaOffset: e.target.value })}
                              placeholder="Folga"
                              title="Folga base (dias acumulados antes da data de referência)"
                              aria-label={`Folga base de ${m.name}`}
                              className="col-span-3 siscom-input !min-h-[32px] !py-1 !px-2 text-xs font-mono text-center"
                            />
                          </div>

                          <div className="flex items-center gap-1.5">
                            {activeUsersForLink.length > 0 && (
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
                            )}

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

                          {/* Instant Per-Member Controls (06:30 Alert & Self-Edit Permission) */}
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/[0.06]">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleMemberFlag(m, 'notifyDaily0630')}
                              title="Ligar ou desligar o alerta às 06:30 (seg–sex, exceto feriados)"
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                                notifyOn
                                  ? 'bg-[#2D5A43]/28 border-[#83B499]/35 text-[#A7D7BC]'
                                  : 'bg-white/[0.03] border-white/[0.1] text-[#84968C]'
                              }`}
                            >
                              {notifyOn ? (
                                <BellRing className="w-3 h-3" />
                              ) : (
                                <BellOff className="w-3 h-3" />
                              )}
                              <span>{notifyOn ? 'Alerta 06:30: ON' : 'Alerta 06:30: OFF'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleMemberFlag(m, 'canSelfEdit')}
                              title="Controla se este militar pode atualizar o próprio pronto ou se apenas gestores alteram"
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-medium transition-colors cursor-pointer ${
                                selfEditOn
                                  ? 'bg-[#C9A961]/18 border-[#D8B46E]/40 text-[#F4E3B8]'
                                  : 'bg-rose-500/14 border-rose-400/35 text-rose-200'
                              }`}
                            >
                              {selfEditOn ? (
                                <Unlock className="w-3 h-3" />
                              ) : (
                                <Lock className="w-3 h-3" />
                              )}
                              <span>
                                {selfEditOn ? 'Edita o próprio: SIM' : 'Somente gestores'}
                              </span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Removed Members (1-click Restore) */}
                {removedMembers.length > 0 && (
                  <div className="pt-2 border-t border-white/[0.08] space-y-2">
                    <div className="text-[11px] font-medium text-[#8FA197]">
                      Fora da tabela (clique para voltar a participar)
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
            ) : manageTab === 'tags' ? (
              /* Tab 2: Etiquetas do Efetivo (Admin Add / Remove / Restore) */
              <div className="space-y-4">
                {!isEfetivoAdmin ? (
                  <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2.5 text-xs text-[#A8B8AF]">
                    Apenas administradores do sistema podem adicionar ou remover etiquetas do Pronto da Seção.
                  </div>
                ) : (
                  <form
                    onSubmit={handleAddStatusTag}
                    className="rounded-xl border border-white/[0.08] bg-[#0A110D]/90 p-3.5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#DFBC75]">
                        <Tag className="w-3.5 h-3.5" />
                        <span>Adicionar nova etiqueta</span>
                      </div>
                      {newTagLabel.trim() && (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                            EFETIVO_STATUS_COLOR_PRESETS[newTagColor].badgeClass
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              EFETIVO_STATUS_COLOR_PRESETS[newTagColor].dotClass
                            }`}
                          />
                          <span>{newTagLabel.trim()}</span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="sm:col-span-5 space-y-1">
                        <label className="text-[10px] font-medium text-[#9EB0A6]">
                          Nome da etiqueta *
                        </label>
                        <input
                          type="text"
                          maxLength={40}
                          value={newTagLabel}
                          onChange={(e) => setNewTagLabel(e.target.value)}
                          placeholder="Ex.: Curso, Sobreaviso, Afastado..."
                          className="siscom-input !min-h-[36px] text-xs"
                        />
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[10px] font-medium text-[#9EB0A6]">
                          Sigla / texto curto
                        </label>
                        <input
                          type="text"
                          maxLength={16}
                          value={newTagShortLabel}
                          onChange={(e) => setNewTagShortLabel(e.target.value)}
                          placeholder="Opcional"
                          className="siscom-input !min-h-[36px] text-xs"
                        />
                      </div>

                      <div className="sm:col-span-4 space-y-1">
                        <label className="text-[10px] font-medium text-[#9EB0A6]">
                          Cor ({EFETIVO_STATUS_COLOR_PRESETS[newTagColor].name})
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5 min-h-[36px] px-2 py-1 rounded-lg border border-white/[0.08] bg-[#0D1511]">
                          {EFETIVO_STATUS_COLOR_KEYS.map((colorKey) => {
                            const preset = EFETIVO_STATUS_COLOR_PRESETS[colorKey];
                            const selected = newTagColor === colorKey;
                            return (
                              <button
                                key={colorKey}
                                type="button"
                                title={preset.name}
                                aria-label={`Cor ${preset.name}`}
                                onClick={() => setNewTagColor(colorKey)}
                                className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                                  selected
                                    ? 'ring-2 ring-white scale-110'
                                    : 'opacity-75 hover:opacity-100'
                                }`}
                              >
                                <span className={`w-3.5 h-3.5 rounded-full ${preset.dotClass}`} />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#B6C5BC]">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newTagNeedsDetail}
                            onChange={(e) => setNewTagNeedsDetail(e.target.checked)}
                            className="accent-[#C9A961]"
                          />
                          <span>Exigir descrição</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newTagNeedsPeriod}
                            onChange={(e) => setNewTagNeedsPeriod(e.target.checked)}
                            className="accent-[#C9A961]"
                          />
                          <span>Período de datas</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newTagResetsFolga}
                            onChange={(e) => setNewTagResetsFolga(e.target.checked)}
                            className="accent-[#C9A961]"
                          />
                          <span>Zera folga</span>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={savingTag || !newTagLabel.trim()}
                        className="siscom-btn siscom-btn-primary !min-h-[34px] !px-3 text-xs"
                      >
                        {savingTag ? (
                          <SiscomSpinner className="w-3.5 h-3.5" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                        <span>Adicionar etiqueta</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Active Tags List */}
                <div className="rounded-xl border border-white/[0.08] bg-[#0A110D]/90 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4E6C4]">
                      Etiquetas ativas no Pronto da Seção ({activeStatuses.length})
                    </span>
                    <span className="text-[10px] text-[#8FA197]">
                      Aplicadas imediatamente no pop-up, bolinha e tabela
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeStatuses.map((item) => {
                      const busy = busyTagKey === item.value;
                      return (
                        <div
                          key={item.value}
                          className="rounded-lg border border-white/[0.08] bg-[#0D1511]/90 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${item.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full ${item.dotClass}`} />
                                <span>{item.label}</span>
                              </span>
                              {item.isCustom && (
                                <span className="text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9EB0A6]">
                                  Personalizada
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#84968C]">
                              <span>Sigla: {item.shortLabel}</span>
                              {item.needsDetail && <span>· Exige descrição</span>}
                              {item.needsPeriod && <span>· Período</span>}
                              {item.resetsFolga && <span>· Zera folga</span>}
                            </div>
                          </div>

                          {isEfetivoAdmin && (
                            <button
                              type="button"
                              disabled={busy || activeStatuses.length <= 1}
                              onClick={() => void handleRemoveStatusTag(item.value, item.label)}
                              title={
                                activeStatuses.length <= 1
                                  ? 'Mantenha ao menos uma etiqueta ativa'
                                  : `Remover etiqueta ${item.label}`
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-400/30 bg-rose-500/12 text-rose-200 hover:bg-rose-500/22 disabled:opacity-40 text-[10px] font-medium transition-colors cursor-pointer shrink-0"
                            >
                              {busy ? (
                                <SiscomSpinner className="w-3 h-3" />
                              ) : (
                                <Trash2 className="w-3 h-3" />
                              )}
                              <span>Remover</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Hidden Built-in Tags (1-click Restore for Admin) */}
                {isEfetivoAdmin && hiddenBuiltInStatuses.length > 0 && (
                  <div className="pt-1 border-t border-white/[0.08] space-y-2">
                    <div className="text-[11px] font-medium text-[#8FA197]">
                      Etiquetas padrão removidas (clique para restaurar)
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {hiddenBuiltInStatuses.map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          disabled={busyTagKey === item.value}
                          onClick={() => void handleRestoreStatusTag(item.value, item.label)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-xs text-[#C8D4CD] transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3 text-[#E5C17B]" />
                          <span className={`w-1.5 h-1.5 rounded-full ${item.dotClass}`} />
                          <span>{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Tab 3: Quem pode mudar (Global Editors + Per-member Self-Edit) */
              <div className="space-y-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#0A110D]/90 p-3.5 space-y-3">
                  <div>
                    <div className="text-xs font-semibold text-[#F4E6C4]">
                      Gestores da tabela e sincronização
                    </div>
                    <p className="text-[11px] text-[#98A89F] mt-0.5">
                      Todos os usuários ativos já podem alterar a situação de qualquer militar (hoje, dias anteriores ou próximos). Ative abaixo quem também pode gerenciar participantes, ordem da tabela e sincronização com o Google Sheets.
                    </p>
                  </div>

                  {!isEfetivoAdmin ? (
                    <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 py-2 text-xs text-[#A8B8AF]">
                      Apenas administradores do sistema podem conceder ou remover permissão geral de edição para outras contas.
                    </div>
                  ) : activeUsersForLink.length === 0 ? (
                    <div className="text-xs text-[#8FA197]">
                      Nenhuma conta cadastrada encontrada.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#0D1511]/80 overflow-hidden max-h-[260px] overflow-y-auto">
                      {activeUsersForLink.map((u) => {
                        const isSysAdmin = u.role === 'admin';
                        const isDelegated = efetivoConfig.editorUids.includes(u.uid);
                        const participates = linkedUidsSet.has(u.uid);
                        const busy = togglingEditorUid === u.uid;

                        return (
                          <div
                            key={u.uid}
                            className="px-3 py-2.5 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-[#EDF3EF] truncate">
                                  {u.displayName}
                                </span>
                                <span className="text-[10px] font-mono text-[#84968C]">
                                  @{u.username}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#8FA197] mt-0.5">
                                {participates
                                  ? 'Participa da tabela de efetivo'
                                  : 'Não participa da tabela de efetivo'}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {!participates && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleQuickAddAccount(u)}
                                  className="px-2 py-1 rounded-md border border-white/[0.12] bg-white/[0.04] hover:bg-white/[0.09] text-[10px] font-medium text-[#D6E1DB] transition-colors cursor-pointer"
                                >
                                  + Participar
                                </button>
                              )}

                              {isSysAdmin ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#D8B46E]/45 bg-[#C9A961]/18 text-[10px] font-semibold text-[#F6E6BF]">
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>Administrador (total)</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleToggleGlobalEditor(
                                      u.uid,
                                      u.displayName,
                                      isDelegated
                                    )
                                  }
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                                    isDelegated
                                      ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100 hover:bg-emerald-500/28'
                                      : 'bg-white/[0.04] border-white/[0.12] text-[#A9B9B0] hover:bg-white/[0.09] hover:text-white'
                                  }`}
                                >
                                  {busy ? (
                                    <SiscomSpinner className="w-3 h-3" />
                                  ) : isDelegated ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <Lock className="w-3 h-3" />
                                  )}
                                  <span>
                                    {isDelegated ? 'Pode mudar de todos' : 'Somente o próprio'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Per-Participant Self-Edit Summary */}
                <div className="rounded-xl border border-white/[0.08] bg-[#0A110D]/90 p-3.5 space-y-2.5">
                  <div>
                    <div className="text-xs font-semibold text-[#F4E6C4]">
                      Edição individual de cada participante
                    </div>
                    <p className="text-[11px] text-[#98A89F] mt-0.5">
                      Escolha se cada militar da tabela pode atualizar a própria condição ou se somente gestores podem alterá-la.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {members.map((m) => {
                      const selfEditOn = m.canSelfEdit !== false;
                      const busy = savingMemberId === m.id;
                      return (
                        <div
                          key={m.id}
                          className="rounded-lg border border-white/[0.07] bg-[#0D1511]/85 px-3 py-2 flex items-center justify-between gap-2"
                        >
                          <span className="text-xs font-medium text-[#EDF3EF] truncate">
                            {formatEfetivoMemberLabel(m)}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleMemberFlag(m, 'canSelfEdit')}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-semibold transition-colors cursor-pointer shrink-0 ${
                              selfEditOn
                                ? 'bg-[#C9A961]/18 border-[#D8B46E]/45 text-[#F6E6BF]'
                                : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                            }`}
                          >
                            {selfEditOn ? (
                              <Unlock className="w-3 h-3" />
                            ) : (
                              <Lock className="w-3 h-3" />
                            )}
                            <span>{selfEditOn ? 'Edita o próprio' : 'Só gestores'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Legend Bar */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {activeStatuses.map((meta) => (
            <span
              key={meta.value}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border ${meta.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
              <span>{meta.label}</span>
            </span>
          ))}
          <span className="text-[#8FA197] ml-auto">
            Clique em qualquer célula (dias anteriores, hoje ou próximos) para editar a situação de qualquer militar
          </span>
        </div>

        {/* Multi-Day Matrix Table */}
        <div className="rounded-xl border border-white/[0.1] bg-[#090F0C]/85 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.1] bg-white/[0.03]">
                <th className="sticky left-0 z-20 bg-[#0E1712] px-3 py-2.5 text-left font-semibold text-[#F4E6C4] border-r border-white/[0.1] w-[170px] min-w-[170px] max-w-[170px]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#DFBC75]" />
                    <span>Militar</span>
                  </span>
                </th>
                <th
                  title="Dias corridos de folga desde o último Serviço (zera somente em Serviço — continua contando em Expediente, Missão, Dispensa, etc.)"
                  className="sticky left-[170px] z-20 bg-[#0E1712] px-2 py-2.5 text-center font-semibold text-[#DFBC75] border-r border-white/[0.12] w-[66px] min-w-[66px]"
                >
                  <div className="text-[10px] uppercase tracking-wider">Folga</div>
                  <div className="text-[9px] font-normal text-[#8FA197]">hoje</div>
                </th>
                {dateKeys.map((dk) => {
                  const isToday = dk === todayKey;
                  const isWeekend = isWeekendDateKey(dk);
                  const isHoliday = !isWeekend && isBrazilianHolidayDate(parseDateKeyLocal(dk));
                  return (
                    <th
                      key={dk}
                      title={isHoliday ? 'Feriado nacional (X)' : undefined}
                      className={`px-2 py-2 text-center border-r border-white/[0.06] last:border-r-0 ${
                        rangeMode === 'month' ? 'min-w-[66px]' : 'min-w-[108px]'
                      } ${
                        isToday
                          ? 'bg-[#C9A961]/18 text-[#FFF3D1]'
                          : isWeekend || isHoliday
                          ? 'bg-white/[0.02] text-[#7F9187]'
                          : 'text-[#BAC8C0]'
                      }`}
                    >
                      <div className="text-[10px] uppercase tracking-wider opacity-80">
                        {formatWeekdayShortPtBr(dk)}
                        {isHoliday ? ' · Fer.' : ''}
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
                    colSpan={dateKeys.length + 2}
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
                  const todayFolga = todayFolgaByMember[member.id]?.folgaCount ?? 0;
                  const isHighestFolga = maxTodayFolga > 0 && todayFolga === maxTodayFolga;

                  return (
                    <tr
                      key={member.id}
                      className={
                        isMe
                          ? 'bg-[#2D5A43]/[0.07] hover:bg-[#2D5A43]/[0.11]'
                          : 'hover:bg-white/[0.02]'
                      }
                    >
                      <td
                        className={`sticky left-0 z-10 px-3 py-2.5 border-r border-white/[0.1] w-[170px] min-w-[170px] max-w-[170px] ${
                          isMe ? 'bg-[#102018]' : 'bg-[#0D1511]'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {member.rank && (
                            <span className="text-[11px] font-semibold text-[#DFBC75] shrink-0">
                              {member.rank}
                            </span>
                          )}
                          <span className="font-semibold text-[#EDF3EF] truncate">
                            {member.name}
                          </span>
                          {isMe && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#2D5A43]/40 text-[#9AD0B3] border border-[#83B499]/30 shrink-0">
                              Você
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Sticky Folga Counter Column */}
                      <td
                        title={
                          todayFolga === 0
                            ? `${fullLabel}: em Serviço hoje (folga zerada)`
                            : isHighestFolga
                            ? `${fullLabel}: maior folga atual (${todayFolga} dias sem tirar serviço)`
                            : `${fullLabel}: ${todayFolga} dia(s) de folga desde o último serviço`
                        }
                        className={`sticky left-[170px] z-10 px-2 py-2.5 text-center border-r border-white/[0.12] w-[66px] min-w-[66px] ${
                          isMe ? 'bg-[#102018]' : 'bg-[#0D1511]'
                        }`}
                      >
                        <span
                          className={`inline-flex items-center justify-center min-w-[36px] px-1.5 py-0.5 rounded-md border font-mono text-[11px] font-bold tabular-nums ${
                            isHighestFolga
                              ? 'bg-[#C9A961]/26 border-[#E5C17B]/65 text-[#FFF2CE]'
                              : todayFolga === 0
                              ? 'bg-[#C9A961]/18 border-[#D8B46E]/40 text-[#F4E6C4]'
                              : 'bg-white/[0.05] border-white/[0.12] text-[#D7E3DC]'
                          }`}
                        >
                          {todayFolga}d
                        </span>
                      </td>

                      {dateKeys.map((dk) => {
                        const rec = resolveMemberRecordForDate(member.id, dk, records);
                        const recStatuses = getRecordStatuses(rec);
                        const recMetas = recStatuses.map((s) => resolveStatusMeta(s));
                        const meta = recMetas[0] ?? null;
                        const folgaCell = folgaByMemberByDate[member.id]?.[dk];
                        const isToday = dk === todayKey;
                        const isWeekend = isWeekendDateKey(dk);
                        const isOffDay = Boolean(folgaCell?.isOffDayX);

                        const resetsFolgaHere = doesRecordResetFolga(
                          rec,
                          efetivoConfig.customStatuses
                        );
                        const folgaSummary = folgaCell
                          ? resetsFolgaHere
                            ? 'Folga zerada (Serviço)'
                            : folgaCell.isOffDayX
                            ? `Fim de semana / Feriado · Folga: ${folgaCell.folgaCount} dia(s)`
                            : `Folga: ${folgaCell.folgaCount} dia(s)`
                          : '';

                        const combinedLabel = rec
                          ? formatRecordStatusLabels(rec, efetivoConfig.customStatuses, false)
                          : '';

                        const tooltip = rec
                          ? `${fullLabel} (${formatFullPtBrDate(dk)}): ${combinedLabel}${
                              rec.isAutoDerived && rec.autoSourceDate
                                ? ` (automático pelo serviço em ${formatShortPtBrDate(rec.autoSourceDate)})`
                                : ''
                            }${rec.detail ? ` — ${rec.detail}` : ''}${
                              rec.startDate !== rec.endDate
                                ? ` (${formatRecordPeriodLabel(rec)})`
                                : ''
                            }${folgaSummary ? ` · ${folgaSummary}` : ''}`
                          : `${fullLabel} (${formatFullPtBrDate(dk)}): ${
                              folgaSummary || 'Não informado'
                            }`;

                        return (
                          <td
                            key={dk}
                            title={tooltip}
                            className={`p-1.5 border-r border-white/[0.06] last:border-r-0 align-top ${
                              isToday
                                ? 'bg-[#C9A961]/[0.07]'
                                : isWeekend || isOffDay
                                ? 'bg-black/25'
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
                              className={`w-full min-h-[42px] rounded-lg border px-1.5 py-1 text-left transition-all flex flex-col justify-center gap-0.5 ${
                                meta
                                  ? `${meta.cellClass}`
                                  : isOffDay
                                  ? 'border-white/[0.06] bg-white/[0.025] text-[#6F8077]'
                                  : 'border-white/[0.08] bg-white/[0.015] text-[#BFD0C6]'
                              } ${
                                editable
                                  ? 'hover:border-[#E5C17B]/70 hover:brightness-110 cursor-pointer'
                                  : 'cursor-default opacity-95'
                              }`}
                            >
                              {meta ? (
                                <>
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${meta.dotClass}`}
                                    />
                                    <span className="text-[11px] font-semibold truncate">
                                      {rangeMode === 'month'
                                        ? meta.shortLabel.slice(0, 6)
                                        : meta.shortLabel}
                                    </span>
                                    {folgaCell && !resetsFolgaHere && (
                                      <span
                                        title={`Folga acumulada: ${folgaCell.folgaCount} dia(s)`}
                                        className="ml-auto font-mono text-[10px] font-bold text-[#F4E6C4]/90 tabular-nums shrink-0"
                                      >
                                        {folgaCell.folgaCount}
                                      </span>
                                    )}
                                    {rec?.isAutoDerived &&
                                      resetsFolgaHere &&
                                      rangeMode !== 'month' && (
                                        <span className="ml-auto text-[9px] uppercase tracking-wide opacity-75 shrink-0">
                                          auto
                                        </span>
                                      )}
                                  </div>
                                  {recMetas.length > 1 && (
                                    <div className="flex flex-wrap items-center gap-0.5 pl-2">
                                      {recMetas.slice(1).map((extraMeta) => (
                                        <span
                                          key={extraMeta.value}
                                          className={`inline-flex items-center gap-1 px-1 py-0 rounded border text-[9px] font-semibold leading-tight ${extraMeta.badgeClass}`}
                                        >
                                          +{' '}
                                          {rangeMode === 'month'
                                            ? extraMeta.shortLabel.slice(0, 5)
                                            : extraMeta.shortLabel}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                  {rec?.detail && rangeMode !== 'month' && (
                                    <span className="text-[10px] opacity-85 truncate pl-2.5">
                                      {rec.detail}
                                    </span>
                                  )}
                                </>
                              ) : isOffDay ? (
                                <div className="flex items-center justify-center gap-1 font-mono tabular-nums">
                                  <span className="text-[11px] font-semibold opacity-55">X</span>
                                  {folgaCell && (
                                    <span className="text-[10px] text-[#9EB0A6]/75">
                                      {folgaCell.folgaCount}
                                    </span>
                                  )}
                                </div>
                              ) : folgaCell ? (
                                <span className="text-xs font-mono font-semibold text-center tabular-nums text-[#CFE0D6]">
                                  {folgaCell.folgaCount}
                                </span>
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
                const meta = resolveStatusMeta(rec.status);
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

      </div>

      {/* Instant Pop-up Cell Editor Modal (no scrolling needed on mobile) */}
      {cellEditor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Editar situação de ${formatEfetivoMemberLabel(cellEditor.member)}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setCellEditor(null);
              }
            }}
            className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl border border-[#D8B46E]/50 bg-[#0D1612] p-4 space-y-3 shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
            >
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F6EAD0] truncate">
                    {formatEfetivoMemberLabel(cellEditor.member)} —{' '}
                    {formatFullPtBrDate(cellEditor.dateKey)}
                  </div>
                  <div className="text-[11px] text-[#9EB0A6]">
                    Selecione uma ou mais situações para este dia ou lance um período.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCellEditor(null)}
                  aria-label="Fechar pop-up de edição"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <EfetivoStatusForm
                allowDateChange
                defaultDateKey={cellEditor.dateKey}
                todayKey={todayKey}
                onDateChange={(nextKey) => {
                  setCellEditor((prev) =>
                    prev
                      ? {
                          ...prev,
                          dateKey: nextKey,
                          existingRecord: resolveMemberRecordForDate(prev.member.id, nextKey, records),
                        }
                      : null
                  );
                }}
                initialRecord={cellEditor.existingRecord}
                submitLabel="Salvar alteração"
                secondaryLabel="Cancelar"
                onSecondary={() => setCellEditor(null)}
                onDelete={
                  cellEditor.existingRecord && !cellEditor.existingRecord.isAutoDerived
                    ? async () => {
                        await removeMemberRecord(cellEditor.existingRecord!);
                        setCellEditor(null);
                      }
                    : undefined
                }
                onSubmit={async ({ status, secondaryStatuses, detail, startDate, endDate }) => {
                  const existing = cellEditor.existingRecord;
                  await saveMemberStatus({
                    memberId: cellEditor.member.id,
                    status,
                    secondaryStatuses,
                    detail,
                    startDate,
                    endDate,
                    existingRecordId:
                      existing &&
                      !existing.isAutoDerived &&
                      existing.startDate === startDate &&
                      existing.endDate === endDate
                        ? existing.id
                        : undefined,
                  });
                  setCellEditor(null);
                }}
              />
            </div>
          </div>,
          document.body
        )}
    </SiscomModal>
  );
};
