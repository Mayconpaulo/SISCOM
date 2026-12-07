import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Check,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  LogOut,
  Palette,
  Plus,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import { useAuth } from '../../core/auth/AuthContext';
import { SiscomSpinner } from '../../shared/ui';
import {
  CalendarUnauthorizedDomainError,
  GoogleCalendarSession,
  connectGoogleCalendar,
  disconnectGoogleCalendarSession,
  subscribeGoogleCalendarSession,
} from '../agenda/googleCalendarService';
import { useEfetivo } from './EfetivoContext';
import {
  EscalaSyncPlan,
  GoogleSheetTabInfo,
  applyPushToGoogleSheet,
  applySiscomColorsAndLegendToExistingSheet,
  buildEscalaSyncPlan,
  buildSiscomSheetLegendItems,
  createEscalaGoogleSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  getDefaultMonthYearForToday,
  parseCsvToGrid,
  parseEscalaGrid,
  readEscalaSheetValues,
} from './efetivoSheetsService';
import {
  formatEfetivoMemberLabel,
  formatShortPtBrDate,
} from './efetivoTypes';

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

type PendingConfirmation =
  | {
      kind: 'pull' | 'push' | 'two_way' | 'csv_import';
      spreadsheetId: string;
      spreadsheetTitle: string;
      tabName: string;
      plan: EscalaSyncPlan;
    }
  | {
      kind: 'create_sheet';
      title: string;
      year: number;
      month: number;
    }
  | {
      kind: 'apply_colors';
      spreadsheetId: string;
      spreadsheetTitle: string;
      tabName: string;
      year: number;
      month: number;
    };

interface EfetivoSheetsSyncPanelProps {
  onClose: () => void;
  onJumpToDate?: (dateKey: string) => void;
}

const GoogleMarkSvg: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 5.04c1.66 0 3.15.57 4.33 1.69l3.24-3.24C17.61 1.66 15.05.5 12 .5 7.36.5 3.38 3.16 1.49 7.03l3.77 2.93C6.16 7.21 8.84 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.44c-.28 1.49-1.12 2.75-2.38 3.6l3.67 2.85c2.15-1.98 3.76-4.89 3.76-8.64z"
    />
    <path
      fill="#FBBC05"
      d="M5.26 14.04A6.98 6.98 0 0 1 4.9 12c0-.71.13-1.4.36-2.04L1.49 7.03A11.49 11.49 0 0 0 .5 12c0 1.86.44 3.62 1.24 5.18l3.52-3.14z"
    />
    <path
      fill="#34A853"
      d="M12 23.5c3.24 0 5.95-1.07 7.93-2.9l-3.67-2.85c-1.07.72-2.45 1.15-4.26 1.15-3.16 0-5.84-2.17-6.74-5.1L1.74 17.18C3.62 20.95 7.51 23.5 12 23.5z"
    />
  </svg>
);

export const EfetivoSheetsSyncPanel: React.FC<EfetivoSheetsSyncPanelProps> = ({
  onClose,
  onJumpToDate,
}) => {
  const { account } = useAuth();
  const {
    members,
    records,
    efetivoConfig,
    todayKey,
    hasPendingSheetSync,
    clearPendingSheetSync,
    saveSheetsConfig,
    applySheetPullToSiscom,
    syncPullFromSheetNow,
    sheetAutoSyncBusy,
  } = useEfetivo();

  const defaultMonthYear = useMemo(() => getDefaultMonthYearForToday(todayKey), [todayKey]);

  const [googleSession, setGoogleSession] = useState<GoogleCalendarSession>({
    connected: false,
    email: null,
    displayName: null,
  });
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [unauthorizedDomainUrl, setUnauthorizedDomainUrl] = useState<string | null>(null);

  const [sheetInput, setSheetInput] = useState<string>(efetivoConfig.sheetSpreadsheetId || '');
  const [sheetTitle, setSheetTitle] = useState<string>(efetivoConfig.sheetSpreadsheetTitle || '');
  const [tabs, setTabs] = useState<GoogleSheetTabInfo[]>([]);
  const [selectedTab, setSelectedTab] = useState<string>(efetivoConfig.sheetTabName || '');
  const [selectedYear, setSelectedYear] = useState<number>(
    efetivoConfig.sheetYear || defaultMonthYear.year
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(
    efetivoConfig.sheetMonth || defaultMonthYear.month
  );

  const [loadingTabs, setLoadingTabs] = useState(false);
  const [savingLink, setSavingLink] = useState(false);
  const [preparingAction, setPreparingAction] = useState<
    null | 'pull' | 'push' | 'two_way' | 'csv_import'
  >(null);
  const [executingConfirm, setExecutingConfirm] = useState(false);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return subscribeGoogleCalendarSession(setGoogleSession);
  }, []);

  // Keep form synced when Firestore config arrives or updates
  useEffect(() => {
    if (efetivoConfig.sheetSpreadsheetId && !sheetInput) {
      setSheetInput(efetivoConfig.sheetSpreadsheetId);
    }
    if (efetivoConfig.sheetSpreadsheetTitle && !sheetTitle) {
      setSheetTitle(efetivoConfig.sheetSpreadsheetTitle);
    }
    if (efetivoConfig.sheetTabName && !selectedTab) {
      setSelectedTab(efetivoConfig.sheetTabName);
    }
    if (efetivoConfig.sheetYear) {
      setSelectedYear(efetivoConfig.sheetYear);
    }
    if (efetivoConfig.sheetMonth) {
      setSelectedMonth(efetivoConfig.sheetMonth);
    }
  }, [
    efetivoConfig.sheetSpreadsheetId,
    efetivoConfig.sheetSpreadsheetTitle,
    efetivoConfig.sheetTabName,
    efetivoConfig.sheetYear,
    efetivoConfig.sheetMonth,
    sheetInput,
    sheetTitle,
    selectedTab,
  ]);

  const resolvedSpreadsheetId = useMemo(() => extractSpreadsheetId(sheetInput), [sheetInput]);

  const handleConnectGoogle = async () => {
    setConnectingGoogle(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setUnauthorizedDomainUrl(null);
    try {
      const session = await connectGoogleCalendar('');
      setNoticeMsg(
        `Conta Google conectada${session.email ? ` (${session.email})` : ''}. Agora carregue as abas da planilha ou crie uma nova.`
      );
    } catch (err) {
      if (err instanceof CalendarUnauthorizedDomainError) {
        setUnauthorizedDomainUrl(err.consoleUrl);
      }
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao conectar conta Google.');
    } finally {
      setConnectingGoogle(false);
    }
  };

  const handleDisconnectGoogle = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    await disconnectGoogleCalendarSession();
    setPendingConfirmation(null);
    setTabs([]);
    setNoticeMsg('Sessão Google desconectada deste navegador.');
  };

  const handleLoadTabs = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!googleSession.connected) {
      setErrorMsg('Conecte sua conta Google primeiro para acessar a planilha.');
      return;
    }
    const cleanId = extractSpreadsheetId(sheetInput);
    if (!cleanId) {
      setErrorMsg('Cole o link completo ou o ID válido da planilha do Google Sheets.');
      return;
    }

    setLoadingTabs(true);
    try {
      const meta = await fetchSpreadsheetMetadata(cleanId);
      setSheetInput(meta.spreadsheetId);
      setSheetTitle(meta.title);
      setTabs(meta.tabs);
      if (meta.tabs.length === 0) {
        setSelectedTab('');
        setErrorMsg('Nenhuma aba encontrada nesta planilha.');
      } else {
        const keepCurrent = meta.tabs.find((t) => t.title === selectedTab);
        setSelectedTab(keepCurrent ? keepCurrent.title : meta.tabs[0].title);
        setNoticeMsg(
          `Planilha "${meta.title}" carregada (${meta.tabs.length} ${
            meta.tabs.length === 1 ? 'aba' : 'abas'
          }).`
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível ler as abas da planilha. Verifique se sua conta Google tem acesso de edição.'
      );
    } finally {
      setLoadingTabs(false);
    }
  };

  const handleSaveLink = async () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    const cleanId = extractSpreadsheetId(sheetInput);
    if (!cleanId) {
      setErrorMsg('Informe um link ou ID válido da planilha antes de salvar.');
      return;
    }
    if (!selectedTab.trim()) {
      setErrorMsg('Carregue e selecione a aba da planilha antes de salvar.');
      return;
    }
    setSavingLink(true);
    try {
      await saveSheetsConfig({
        sheetSpreadsheetId: cleanId,
        sheetSpreadsheetTitle: sheetTitle.trim() || 'Escala Meio Expediente',
        sheetTabName: selectedTab.trim(),
        sheetYear: selectedYear,
        sheetMonth: selectedMonth,
        sheetLastSyncedAt: efetivoConfig.sheetLastSyncedAt || '',
        sheetLastSyncedBy: efetivoConfig.sheetLastSyncedBy || '',
        auditSummary: `Vinculou planilha Google Sheets "${sheetTitle.trim() || cleanId}" (aba ${selectedTab.trim()}) ao Pronto da Seção`,
      });
      setNoticeMsg('Vínculo com a planilha salvo para toda a seção.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar vínculo da planilha.');
    } finally {
      setSavingLink(false);
    }
  };

  const handlePrepareSync = async (mode: 'pull' | 'push' | 'two_way') => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!googleSession.connected) {
      setErrorMsg('Conecte sua conta Google primeiro.');
      return;
    }
    const cleanId = extractSpreadsheetId(sheetInput);
    if (!cleanId || !selectedTab.trim()) {
      setErrorMsg('Informe a planilha e selecione a aba antes de sincronizar.');
      return;
    }

    setPreparingAction(mode);
    try {
      const grid = await readEscalaSheetValues(cleanId, selectedTab.trim());
      const parsed = parseEscalaGrid(
        grid,
        selectedYear,
        selectedMonth,
        efetivoConfig.customStatuses
      );
      setSelectedYear(parsed.year);
      setSelectedMonth(parsed.month);

      const plan = buildEscalaSyncPlan({
        parsed,
        tabName: selectedTab.trim(),
        members,
        records,
        includePullFromSheet: mode !== 'push',
        customStatuses: efetivoConfig.customStatuses,
      });

      setPendingConfirmation({
        kind: mode,
        spreadsheetId: cleanId,
        spreadsheetTitle: sheetTitle.trim() || 'Planilha de Escala',
        tabName: selectedTab.trim(),
        plan,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Erro ao analisar os dados da planilha no Google Sheets.'
      );
    } finally {
      setPreparingAction(null);
    }
  };

  const handleOpenCreateSheetConfirmation = () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!googleSession.connected) {
      setErrorMsg('Conecte sua conta Google primeiro para criar uma planilha.');
      return;
    }
    const monthLabel = MONTH_NAMES_PT[selectedMonth - 1] || String(selectedMonth);
    setPendingConfirmation({
      kind: 'create_sheet',
      title: `SISCOM PRONTO DA SEÇÃO - ${monthLabel.toUpperCase()} ${selectedYear}`,
      year: selectedYear,
      month: selectedMonth,
    });
  };

  const handleOpenApplyColorsConfirmation = () => {
    setErrorMsg(null);
    setNoticeMsg(null);
    if (!googleSession.connected) {
      setErrorMsg('Conecte sua conta Google primeiro.');
      return;
    }
    const cleanId = extractSpreadsheetId(sheetInput);
    if (!cleanId || !selectedTab.trim()) {
      setErrorMsg('Informe a planilha e selecione a aba primeiro.');
      return;
    }
    setPendingConfirmation({
      kind: 'apply_colors',
      spreadsheetId: cleanId,
      spreadsheetTitle: sheetTitle.trim() || 'Planilha de Escala',
      tabName: selectedTab.trim(),
      year: selectedYear,
      month: selectedMonth,
    });
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setNoticeMsg(null);
    setPreparingAction('csv_import');
    try {
      const text = await file.text();
      const grid = parseCsvToGrid(text);
      const parsed = parseEscalaGrid(
        grid,
        selectedYear,
        selectedMonth,
        efetivoConfig.customStatuses
      );
      setSelectedYear(parsed.year);
      setSelectedMonth(parsed.month);

      const plan = buildEscalaSyncPlan({
        parsed,
        tabName: file.name,
        members,
        records,
        includePullFromSheet: true,
        customStatuses: efetivoConfig.customStatuses,
      });

      setPendingConfirmation({
        kind: 'csv_import',
        spreadsheetId: '',
        spreadsheetTitle: file.name,
        tabName: file.name,
        plan,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível interpretar o arquivo CSV da escala.'
      );
    } finally {
      setPreparingAction(null);
    }
  };

  const handleExecuteConfirmation = async () => {
    if (!pendingConfirmation) return;
    setExecutingConfirm(true);
    setErrorMsg(null);
    setNoticeMsg(null);

    try {
      const actorName = account?.displayName || account?.username || 'Gestor';
      const nowIso = new Date().toISOString();

      if (pendingConfirmation.kind === 'create_sheet') {
        const created = await createEscalaGoogleSpreadsheet({
          title: pendingConfirmation.title,
          year: pendingConfirmation.year,
          month: pendingConfirmation.month,
          members,
          records,
          customStatuses: efetivoConfig.customStatuses,
        });
        setSheetInput(created.spreadsheetId);
        setSheetTitle(created.title);
        setTabs([{ sheetId: created.sheetId, title: created.tabName }]);
        setSelectedTab(created.tabName);

        await saveSheetsConfig({
          sheetSpreadsheetId: created.spreadsheetId,
          sheetSpreadsheetTitle: created.title,
          sheetTabName: created.tabName,
          sheetYear: pendingConfirmation.year,
          sheetMonth: pendingConfirmation.month,
          sheetLastSyncedAt: nowIso,
          sheetLastSyncedBy: actorName,
          auditSummary: `Criou e vinculou planilha SISCOM Google Sheets "${created.title}" com cores e legenda (${members.length} militares)`,
        });
        clearPendingSheetSync();
        setPendingConfirmation(null);
        setNoticeMsg(
          `Planilha "${created.title}" criada no Google Sheets com cores automáticas, legenda de cores e ${members.length} militares — já vinculada ao SISCOM.`
        );
        return;
      }

      if (pendingConfirmation.kind === 'apply_colors') {
        await applySiscomColorsAndLegendToExistingSheet({
          spreadsheetId: pendingConfirmation.spreadsheetId,
          tabName: pendingConfirmation.tabName,
          year: pendingConfirmation.year,
          month: pendingConfirmation.month,
          customStatuses: efetivoConfig.customStatuses,
        });
        setPendingConfirmation(null);
        setNoticeMsg(
          `Formatação de cores automáticas e Legenda de Cores aplicadas na aba "${pendingConfirmation.tabName}".`
        );
        return;
      }

      const { kind, spreadsheetId, spreadsheetTitle, tabName, plan } = pendingConfirmation;
      let pulledStats = { addedMembers: 0, updatedRecords: 0, updatedOffsets: 0 };
      let writtenCells = 0;

      if (kind === 'pull' || kind === 'two_way' || kind === 'csv_import') {
        pulledStats = await applySheetPullToSiscom(plan);
      }

      if (kind === 'push' || kind === 'two_way') {
        writtenCells = await applyPushToGoogleSheet(spreadsheetId, plan.sheetRowWrites);
        clearPendingSheetSync();
      }

      if (kind !== 'csv_import' && spreadsheetId) {
        const summaryParts: string[] = [];
        if (pulledStats.addedMembers > 0) {
          summaryParts.push(`+${pulledStats.addedMembers} militar(es) no SISCOM`);
        }
        if (pulledStats.updatedRecords > 0) {
          summaryParts.push(`${pulledStats.updatedRecords} condição(ões) importada(s)`);
        }
        if (plan.newMembersForSheet.length > 0 && (kind === 'push' || kind === 'two_way')) {
          summaryParts.push(`+${plan.newMembersForSheet.length} militar(es) na planilha`);
        }
        if (writtenCells > 0) {
          summaryParts.push(`${writtenCells} célula(s) atualizada(s) no Google Sheets`);
        }

        await saveSheetsConfig({
          sheetSpreadsheetId: spreadsheetId,
          sheetSpreadsheetTitle: spreadsheetTitle,
          sheetTabName: tabName,
          sheetYear: plan.year,
          sheetMonth: plan.month,
          sheetLastSyncedAt: nowIso,
          sheetLastSyncedBy: actorName,
          auditSummary: `Sincronizou Pronto da Seção (${kind}): ${
            summaryParts.length > 0 ? summaryParts.join(', ') : 'sem alterações pendentes'
          }`,
        });
      }

      const msgParts: string[] = [];
      if (pulledStats.addedMembers > 0) {
        msgParts.push(`${pulledStats.addedMembers} novo(s) militar(es) incluído(s) no SISCOM`);
      }
      if (pulledStats.updatedRecords > 0) {
        msgParts.push(`${pulledStats.updatedRecords} status importado(s)`);
      }
      if (pulledStats.updatedOffsets > 0) {
        msgParts.push(`${pulledStats.updatedOffsets} contagem(ns) de folga calibrada(s)`);
      }
      if (kind === 'push' || kind === 'two_way') {
        if (plan.newMembersForSheet.length > 0) {
          msgParts.push(
            `${plan.newMembersForSheet.length} militar(es) adicionado(s) na planilha (${plan.newMembersForSheet
              .map((m) => m.name)
              .join(', ')})`
          );
        }
        if (writtenCells > 0) {
          msgParts.push(`${writtenCells} célula(s) gravada(s) no Google Sheets`);
        }
      }

      const firstDay = plan.dayColumns[0]?.dateKey;
      setPendingConfirmation(null);
      setNoticeMsg(
        msgParts.length > 0
          ? `Sincronização concluída: ${msgParts.join(' · ')}.`
          : 'SISCOM e planilha já estavam 100% sincronizados.'
      );
      if (firstDay && onJumpToDate && (kind === 'pull' || kind === 'csv_import')) {
        onJumpToDate(firstDay);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao executar a sincronização.');
    } finally {
      setExecutingConfirm(false);
    }
  };

  const formattedLastSync = useMemo(() => {
    if (!efetivoConfig.sheetLastSyncedAt) return '';
    try {
      const dt = new Date(efetivoConfig.sheetLastSyncedAt);
      if (Number.isNaN(dt.getTime())) return '';
      return dt.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  }, [efetivoConfig.sheetLastSyncedAt]);

  return (
    <div className="rounded-xl border border-[#C9A961]/35 bg-[#101914]/95 p-4 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-4 h-4 text-[#83B499] shrink-0" />
          <div>
            <div className="text-xs font-semibold text-[#F4E6C4]">
              Sincronização automática com Google Sheets — Pronto da Seção
            </div>
            <div className="text-[11px] text-[#98A89F]">
              Códigos oficiais:{' '}
              <strong className="text-[#DCE5DF]">Pronto ↔ EXPD.</strong> ·{' '}
              <strong className="text-[#DCE5DF]">Dispensado ↔ DISP.</strong> ·{' '}
              <strong className="text-[#DCE5DF]">Serviço ↔ SV</strong> ·{' '}
              <strong className="text-[#DCE5DF]">Saindo de Serviço ↔ SSV</strong> ·{' '}
              <strong className="text-[#DCE5DF]">Missão ↔ MISSÃO</strong> ·{' '}
              <strong className="text-[#DCE5DF]">Baixado</strong> ·{' '}
              <strong className="text-[#DCE5DF]">Férias</strong> ·{' '}
              <strong className="text-[#DCE5DF]">Combinados com "+"</strong> (ex.: SSV + EXPD.).
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="text-[#98A89F] hover:text-white cursor-pointer"
          aria-label="Fechar painel do Google Sheets"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-400/35 bg-red-500/15 px-3 py-2 text-xs text-red-200 space-y-1 break-words overflow-hidden">
          <div className="break-words">{errorMsg}</div>
          {unauthorizedDomainUrl && (
            <a
              href={unauthorizedDomainUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline text-[#F6E6BF] hover:text-white"
            >
              <span>Abrir Domínios Autorizados no Firebase</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {noticeMsg && (
        <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
          {noticeMsg}
        </div>
      )}

      {/* Step 1: Google Account Session */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0A110D]/90 p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#EDF3EF]">
            {googleSession.connected
              ? `Conta Google ativa: ${googleSession.email || googleSession.displayName || 'Conectada'}`
              : 'Conecte sua conta Google para ler e atualizar sua planilha'}
          </div>
          <div className="text-[10px] text-[#8FA197] mt-0.5">
            {formattedLastSync
              ? `Última sincronização: ${formattedLastSync}${
                  efetivoConfig.sheetLastSyncedBy ? ` por ${efetivoConfig.sheetLastSyncedBy}` : ''
                }`
              : 'Tokens ficam apenas na memória do navegador (nunca são salvos no banco).'}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {googleSession.connected ? (
            <>
              {resolvedSpreadsheetId && selectedTab.trim() && (
                <button
                  type="button"
                  disabled={sheetAutoSyncBusy}
                  onClick={() =>
                    void syncPullFromSheetNow({ offerPushAfter: true, silentIfUnchanged: false })
                  }
                  className="siscom-btn siscom-btn-secondary !min-h-[34px] !px-2.5 text-xs disabled:opacity-50"
                >
                  {sheetAutoSyncBusy ? (
                    <SiscomSpinner className="w-3.5 h-3.5" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5 text-[#83B499]" />
                  )}
                  <span>Verificar agora</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleDisconnectGoogle()}
                className="siscom-btn siscom-btn-secondary !min-h-[34px] !px-3 text-xs"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Desconectar</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={connectingGoogle}
              onClick={() => void handleConnectGoogle()}
              className="inline-flex items-center gap-2 min-h-[36px] px-3.5 rounded-lg bg-white hover:bg-neutral-100 text-[#1F1F1F] text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {connectingGoogle ? <SiscomSpinner className="w-3.5 h-3.5" /> : <GoogleMarkSvg />}
              <span>Entrar com o Google</span>
            </button>
          )}
        </div>
      </div>

      {/* Step 2: Spreadsheet Link & Tab Picker */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0A110D]/90 p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#DFBC75]">
            Planilha vinculada
          </span>
          {resolvedSpreadsheetId && (
            <a
              href={`https://docs.google.com/spreadsheets/d/${resolvedSpreadsheetId}/edit`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#83B499] hover:text-[#B5DFC7]"
            >
              <span>Abrir no Google Sheets</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-9 space-y-1">
            <label className="text-[10px] font-medium text-[#9EB0A6]">
              Link ou ID da planilha do Google Sheets
            </label>
            <input
              type="text"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="siscom-input !min-h-[36px] !py-1 text-xs font-mono"
            />
          </div>

          <div className="sm:col-span-3 flex items-end">
            <button
              type="button"
              disabled={loadingTabs || !googleSession.connected}
              onClick={() => void handleLoadTabs()}
              className="w-full siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs disabled:opacity-50"
            >
              {loadingTabs ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Carregar abas</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-5 space-y-1">
            <label className="text-[10px] font-medium text-[#9EB0A6]">Aba da planilha</label>
            {tabs.length > 0 ? (
              <select
                value={selectedTab}
                onChange={(e) => setSelectedTab(e.target.value)}
                className="siscom-input !min-h-[36px] !py-1 text-xs"
              >
                {tabs.map((t) => (
                  <option key={t.sheetId} value={t.title}>
                    {t.title}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={selectedTab}
                onChange={(e) => setSelectedTab(e.target.value)}
                placeholder="Clique em Carregar abas..."
                className="siscom-input !min-h-[36px] !py-1 text-xs"
              />
            )}
          </div>

          <div className="sm:col-span-3 space-y-1">
            <label className="text-[10px] font-medium text-[#9EB0A6]">Mês (referência)</label>
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="siscom-input !min-h-[36px] !py-1 text-xs"
            >
              {MONTH_NAMES_PT.map((label, idx) => (
                <option key={label} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1">
            <label className="text-[10px] font-medium text-[#9EB0A6]">Ano</label>
            <input
              type="number"
              min={2020}
              max={2100}
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value) || defaultMonthYear.year)}
              className="siscom-input !min-h-[36px] !py-1 text-xs font-mono"
            />
          </div>

          <div className="sm:col-span-2 flex items-end">
            <button
              type="button"
              disabled={savingLink || !resolvedSpreadsheetId || !selectedTab.trim()}
              onClick={() => void handleSaveLink()}
              className="w-full siscom-btn siscom-btn-secondary !min-h-[36px] !px-2.5 text-xs disabled:opacity-50"
            >
              {savingLink ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>Salvar</span>
            </button>
          </div>
        </div>

        {/* Sync Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/[0.06]">
          <button
            type="button"
            disabled={
              !googleSession.connected ||
              !resolvedSpreadsheetId ||
              !selectedTab.trim() ||
              preparingAction !== null
            }
            onClick={() => void handlePrepareSync('two_way')}
            className="siscom-btn siscom-btn-primary !min-h-[36px] !px-3 text-xs disabled:opacity-50"
          >
            {preparingAction === 'two_way' ? (
              <SiscomSpinner className="w-3.5 h-3.5" />
            ) : (
              <ArrowLeftRight className="w-3.5 h-3.5" />
            )}
            <span>Sincronizar (2 vias)</span>
            {hasPendingSheetSync && (
              <span className="w-2 h-2 rounded-full bg-amber-300" title="Alterações pendentes" />
            )}
          </button>

          <button
            type="button"
            disabled={
              !googleSession.connected ||
              !resolvedSpreadsheetId ||
              !selectedTab.trim() ||
              preparingAction !== null
            }
            onClick={() => void handlePrepareSync('pull')}
            className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs disabled:opacity-50"
          >
            {preparingAction === 'pull' ? (
              <SiscomSpinner className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownToLine className="w-3.5 h-3.5" />
            )}
            <span>Planilha → SISCOM</span>
          </button>

          <button
            type="button"
            disabled={
              !googleSession.connected ||
              !resolvedSpreadsheetId ||
              !selectedTab.trim() ||
              preparingAction !== null
            }
            onClick={() => void handlePrepareSync('push')}
            className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs disabled:opacity-50"
          >
            {preparingAction === 'push' ? (
              <SiscomSpinner className="w-3.5 h-3.5" />
            ) : (
              <ArrowUpFromLine className="w-3.5 h-3.5" />
            )}
            <span>SISCOM → Planilha</span>
          </button>

          <button
            type="button"
            disabled={!googleSession.connected || preparingAction !== null}
            onClick={handleOpenCreateSheetConfirmation}
            className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs border-[#83B499]/40 text-[#C6EAD4] hover:bg-[#2D5A43]/25 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Criar planilha SISCOM (cores + legenda)</span>
          </button>

          <button
            type="button"
            disabled={
              !googleSession.connected ||
              !resolvedSpreadsheetId ||
              !selectedTab.trim() ||
              preparingAction !== null
            }
            onClick={handleOpenApplyColorsConfirmation}
            className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs disabled:opacity-50"
          >
            <Palette className="w-3.5 h-3.5 text-[#DFBC75]" />
            <span>Aplicar cores e legenda na aba</span>
          </button>

          <button
            type="button"
            disabled={preparingAction !== null}
            onClick={() => csvInputRef.current?.click()}
            className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs ml-auto"
          >
            {preparingAction === 'csv_import' ? (
              <SiscomSpinner className="w-3.5 h-3.5" />
            ) : (
              <FileUp className="w-3.5 h-3.5" />
            )}
            <span>Importar CSV</span>
          </button>
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => void handleCsvFileSelected(e)}
          />
        </div>
      </div>

      {/* Mandatory Explicit Confirmation Card before any Google Sheets write / creation / import */}
      {pendingConfirmation && (
        <div
          role="alertdialog"
          aria-label="Confirmar alteração na planilha"
          className="rounded-xl border border-amber-400/50 bg-[#1B170C]/95 p-4 space-y-3 shadow-[0_12px_28px_rgba(0,0,0,0.45)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-semibold text-[#FFF2CE]">
                {pendingConfirmation.kind === 'create_sheet'
                  ? 'Confirmar criação da nova planilha SISCOM (com cores e legenda)'
                  : pendingConfirmation.kind === 'apply_colors'
                  ? 'Confirmar aplicação de cores automáticas e Legenda de Cores'
                  : pendingConfirmation.kind === 'csv_import'
                  ? 'Confirmar importação do arquivo CSV para o SISCOM'
                  : pendingConfirmation.kind === 'pull'
                  ? 'Confirmar importação da Planilha → SISCOM'
                  : pendingConfirmation.kind === 'push'
                  ? 'Confirmar envio do SISCOM → Google Sheets'
                  : 'Confirmar sincronização nos dois sentidos (SISCOM ↔ Google Sheets)'}
              </div>

              {pendingConfirmation.kind === 'create_sheet' ? (
                <div className="text-[11px] text-[#E3D5B1] space-y-2">
                  <p>
                    Será criada uma nova planilha completa no seu Google Drive chamada{' '}
                    <strong className="text-white">{pendingConfirmation.title}</strong> com{' '}
                    <strong>{members.length} militares</strong>, formatação condicional automática por cor, cabeçalho congelado, finais de semana/feriados e a tabela{' '}
                    <strong className="text-white">LEGENDA DE CORES</strong> abaixo do efetivo.
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {buildSiscomSheetLegendItems(efetivoConfig.customStatuses).map((item) => (
                      <span
                        key={item.code}
                        style={{ backgroundColor: item.bgHex, color: item.fgHex }}
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold"
                      >
                        {item.code} — {item.label}
                      </span>
                    ))}
                  </div>
                  <p className="text-[10px] text-[#C8B996]">
                    Militares incluídos:{' '}
                    {members.map((m) => formatEfetivoMemberLabel(m)).join(', ')}.
                  </p>
                </div>
              ) : pendingConfirmation.kind === 'apply_colors' ? (
                <div className="text-[11px] text-[#E3D5B1] space-y-2">
                  <p>
                    Serão aplicadas regras de cores automáticas (formatação condicional) na aba{' '}
                    <strong className="text-white">{pendingConfirmation.tabName}</strong> da planilha{' '}
                    <strong className="text-white">{pendingConfirmation.spreadsheetTitle}</strong> e gravada a tabela{' '}
                    <strong className="text-white">LEGENDA DE CORES</strong> logo abaixo da lista de militares.
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {buildSiscomSheetLegendItems(efetivoConfig.customStatuses).map((item) => (
                      <span
                        key={item.code}
                        style={{ backgroundColor: item.bgHex, color: item.fgHex }}
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold"
                      >
                        {item.code} — {item.label}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-[#E3D5B1] space-y-1.5">
                  <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px]">
                    <span>
                      Planilha:{' '}
                      <strong className="text-white">{pendingConfirmation.spreadsheetTitle}</strong>
                    </span>
                    <span>
                      Aba: <strong className="text-white">{pendingConfirmation.tabName}</strong>
                    </span>
                    <span>
                      Competência:{' '}
                      <strong className="text-white">
                        {MONTH_NAMES_PT[pendingConfirmation.plan.month - 1]}/
                        {pendingConfirmation.plan.year}
                      </strong>
                    </span>
                  </div>

                  {/* Pull summary */}
                  {(pendingConfirmation.kind === 'pull' ||
                    pendingConfirmation.kind === 'two_way' ||
                    pendingConfirmation.kind === 'csv_import') && (
                    <div className="rounded-lg border border-white/[0.1] bg-black/25 p-2.5 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#83B499]">
                        Alterações no SISCOM (Planilha → SISCOM)
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                        <li>
                          Novos militares a incluir no SISCOM:{' '}
                          <strong>{pendingConfirmation.plan.newMembersForSiscom.length}</strong>
                          {pendingConfirmation.plan.newMembersForSiscom.length > 0 && (
                            <span>
                              {' '}
                              (
                              {pendingConfirmation.plan.newMembersForSiscom
                                .map((m) => m.cleanName)
                                .join(', ')}
                              )
                            </span>
                          )}
                        </li>
                        <li>
                          Condições diárias a importar/atualizar:{' '}
                          <strong>{pendingConfirmation.plan.recordsToPullToSiscom.length}</strong>
                        </li>
                        <li>
                          Contagens de folga base a calibrar:{' '}
                          <strong>{pendingConfirmation.plan.folgaOffsetsToPull.length}</strong>
                        </li>
                      </ul>
                    </div>
                  )}

                  {/* Push summary */}
                  {(pendingConfirmation.kind === 'push' ||
                    pendingConfirmation.kind === 'two_way') && (
                    <div className="rounded-lg border border-amber-400/25 bg-black/25 p-2.5 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                        Alterações no Google Sheets (SISCOM → Planilha)
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
                        <li>
                          Linhas a atualizar/gravar:{' '}
                          <strong>{pendingConfirmation.plan.sheetRowWrites.length}</strong> (
                          <strong>{pendingConfirmation.plan.totalSheetCellsToWrite}</strong> células
                          alteradas)
                        </li>
                        <li>
                          Novos nomes a adicionar na planilha:{' '}
                          <strong>{pendingConfirmation.plan.newMembersForSheet.length}</strong>
                          {pendingConfirmation.plan.newMembersForSheet.length > 0 && (
                            <span className="text-amber-200 font-semibold">
                              {' '}
                              (
                              {pendingConfirmation.plan.newMembersForSheet
                                .map((m) => m.name.toUpperCase())
                                .join(', ')}
                              )
                            </span>
                          )}
                        </li>
                      </ul>

                      {pendingConfirmation.plan.cellChangePreviews.length > 0 && (
                        <div className="pt-1.5 border-t border-white/[0.08] space-y-1 max-h-32 overflow-y-auto">
                          {pendingConfirmation.plan.cellChangePreviews.slice(0, 8).map((c, idx) => (
                            <div
                              key={`${c.memberId}-${c.dateKey}-${idx}`}
                              className="flex items-center justify-between gap-2 text-[10px] text-[#E3D5B1]"
                            >
                              <span>
                                <strong>{c.memberName}</strong> ({formatShortPtBrDate(c.dateKey)})
                              </span>
                              <span className="font-mono">
                                {c.prevVal} → <strong className="text-white">{c.nextVal}</strong>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={executingConfirm}
              onClick={() => setPendingConfirmation(null)}
              className="siscom-btn siscom-btn-secondary !min-h-[34px] !px-3 text-xs"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={executingConfirm}
              onClick={() => void handleExecuteConfirmation()}
              className="siscom-btn siscom-btn-primary !min-h-[34px] !px-3.5 text-xs"
            >
              {executingConfirm ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              <span>Confirmar e executar</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
