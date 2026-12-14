import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  GoogleCalendarSession,
  connectGoogleCalendar,
  getGoogleCalendarSession,
  subscribeGoogleCalendarSession,
} from '../agenda/googleCalendarService';
import { ApresentacaoMilitary } from './roteirosTypes';
import {
  ApresentacaoFormSourceConfig,
  ApresentacaoFormsNotFoundError,
  ApresentacaoFormsScopeError,
  DEFAULT_APRESENTACAO_FORM_SHORT_URL,
  DiscoveredGoogleForm,
  FormApresentacaoSubmission,
  clearCachedFormSource,
  formatSubmissionDatePtBr,
  loadCachedFormSource,
  normalizeMilitaryFullNameKey,
  parseGoogleFormOrSheetUrl,
  saveCachedFormSource,
  submissionToApresentacaoMilitary,
  syncApresentacaoFormSubmissions,
} from './apresentacaoFormsService';

interface ApresentacaoFormsPickerProps {
  apresentacaoList: ApresentacaoMilitary[];
  onToggleSubmission: (
    submission: FormApresentacaoSubmission,
    isCurrentlySelected: boolean,
    militaryEntry: ApresentacaoMilitary
  ) => void;
  onAddMultipleSubmissions: (entries: ApresentacaoMilitary[]) => void;
  onClearFormSubmissions: (responseIds: Set<string>, fullNameKeys: Set<string>) => void;
  onNotify?: (message: string) => void;
}

const AUTO_REFRESH_INTERVAL_MS = 60_000;
const FOCUS_REFRESH_COOLDOWN_MS = 25_000;

const GoogleLogoMark: React.FC = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.96 6.72-4.96z"
    />
  </svg>
);

export const ApresentacaoFormsPicker: React.FC<ApresentacaoFormsPickerProps> = ({
  apresentacaoList,
  onToggleSubmission,
  onAddMultipleSubmissions,
  onClearFormSubmissions,
  onNotify,
}) => {
  const [googleSession, setGoogleSession] = useState<GoogleCalendarSession>(() =>
    getGoogleCalendarSession()
  );
  const [connecting, setConnecting] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submissions, setSubmissions] = useState<FormApresentacaoSubmission[]>([]);
  const [sourceInfo, setSourceInfo] = useState<ApresentacaoFormSourceConfig | null>(() =>
    loadCachedFormSource()
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [needsScopeReauth, setNeedsScopeReauth] = useState(false);
  const [availableForms, setAvailableForms] = useState<DiscoveredGoogleForm[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [showLinkConfig, setShowLinkConfig] = useState(false);
  const [customLinkInput, setCustomLinkInput] = useState('');

  const lastFetchMsRef = useRef<number>(0);
  const isFetchingRef = useRef<boolean>(false);

  useEffect(() => {
    return subscribeGoogleCalendarSession(setGoogleSession);
  }, []);

  const runSync = useCallback(
    async (opts?: {
      silent?: boolean;
      explicitSource?: ApresentacaoFormSourceConfig | null;
      forceRediscover?: boolean;
    }) => {
      if (!getGoogleCalendarSession().connected) return;
      if (isFetchingRef.current) return;

      isFetchingRef.current = true;
      if (!opts?.silent) {
        setLoading(true);
      }
      setErrorMessage(null);
      setNeedsScopeReauth(false);

      try {
        const currentSession = getGoogleCalendarSession();
        const result = await syncApresentacaoFormSubmissions({
          explicitSource: opts?.explicitSource,
          connectedEmail: currentSession.email,
          forceRediscover: opts?.forceRediscover,
        });
        setSourceInfo(result.source);
        setSubmissions(result.submissions);
        setAvailableForms([]);
        setLastSyncedAt(result.fetchedAtIso);
        lastFetchMsRef.current = Date.now();
      } catch (err) {
        if (err instanceof ApresentacaoFormsScopeError) {
          setNeedsScopeReauth(true);
          setErrorMessage(err.message);
        } else if (err instanceof ApresentacaoFormsNotFoundError) {
          setAvailableForms(err.availableForms);
          setErrorMessage(err.message);
          setShowLinkConfig(true);
        } else {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : 'Não foi possível buscar os inscritos do formulário.'
          );
        }
      } finally {
        isFetchingRef.current = false;
        setLoading(false);
      }
    },
    []
  );

  // Sync automatically as soon as Google is connected
  useEffect(() => {
    if (!googleSession.connected) {
      return;
    }
    void runSync();
  }, [googleSession.connected, googleSession.email, runSync]);

  // Keep always up-to-date: auto-refresh every 60s & when window regains focus
  useEffect(() => {
    if (!googleSession.connected) return;

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runSync({ silent: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFetchMsRef.current >= FOCUS_REFRESH_COOLDOWN_MS) {
        void runSync({ silent: true });
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [googleSession.connected, runSync]);

  const handleConnectGoogle = async (forceConsent = true, switchAccount = false) => {
    setConnecting(true);
    setErrorMessage(null);
    setNeedsScopeReauth(false);
    try {
      await connectGoogleCalendar('', { forceConsent });
      onNotify?.('Conta Google conectada. Carregando inscritos do formulário...');
      await runSync({ forceRediscover: switchAccount });
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Falha ao conectar com a conta Google.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleApplyCustomLink = async () => {
    const parsed = parseGoogleFormOrSheetUrl(customLinkInput);
    if (parsed.kind === 'invalid') {
      setErrorMessage(parsed.message);
      return;
    }

    if (parsed.kind === 'responder') {
      clearCachedFormSource();
      setCustomLinkInput('');
      setShowLinkConfig(false);
      await runSync({ forceRediscover: true });
      return;
    }

    const explicit: ApresentacaoFormSourceConfig = {
      kind: parsed.kind,
      resourceId: parsed.resourceId,
      title:
        parsed.kind === 'sheet'
          ? 'Planilha de respostas do formulário'
          : 'Formulário de Apresentação',
      originalUrl: parsed.originalUrl,
      resolvedForEmail: googleSession.email || undefined,
    };
    saveCachedFormSource(explicit);
    setCustomLinkInput('');
    setShowLinkConfig(false);
    await runSync({ explicitSource: explicit });
    onNotify?.('Origem do formulário atualizada.');
  };

  const handlePickDiscoveredForm = async (form: DiscoveredGoogleForm) => {
    const explicit: ApresentacaoFormSourceConfig = {
      kind: 'form',
      resourceId: form.id,
      title: form.name,
      originalUrl: DEFAULT_APRESENTACAO_FORM_SHORT_URL,
      resolvedForEmail: googleSession.email || undefined,
    };
    saveCachedFormSource(explicit);
    setShowLinkConfig(false);
    await runSync({ explicitSource: explicit });
    onNotify?.(`Formulário "${form.name}" vinculado.`);
  };

  const selectedResponseIds = useMemo(() => {
    const ids = new Set<string>();
    apresentacaoList.forEach((m) => {
      if (m.formResponseId) ids.add(m.formResponseId);
    });
    return ids;
  }, [apresentacaoList]);

  const selectedNameKeys = useMemo(() => {
    const keys = new Set<string>();
    apresentacaoList.forEach((m) => {
      const k = normalizeMilitaryFullNameKey(m.fullName);
      if (k) keys.add(k);
    });
    return keys;
  }, [apresentacaoList]);

  const isSubmissionInScript = useCallback(
    (sub: FormApresentacaoSubmission) => {
      if (selectedResponseIds.has(sub.responseId)) return true;
      const key = normalizeMilitaryFullNameKey(sub.fullName);
      return Boolean(key && selectedNameKeys.has(key));
    },
    [selectedNameKeys, selectedResponseIds]
  );

  const filteredSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return submissions;
    return submissions.filter((sub) => {
      const haystack = `${sub.rank} ${sub.branch} ${sub.warName} ${sub.fullName} ${sub.originOm}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [searchQuery, submissions]);

  const selectedFromFormCount = useMemo(
    () => submissions.filter((sub) => isSubmissionInScript(sub)).length,
    [isSubmissionInScript, submissions]
  );

  const handleAddAllFiltered = () => {
    const toAdd = filteredSubmissions
      .filter((sub) => !isSubmissionInScript(sub))
      .map((sub) => submissionToApresentacaoMilitary(sub));

    if (toAdd.length === 0) {
      onNotify?.('Todos os militares visíveis já estão no roteiro.');
      return;
    }
    onAddMultipleSubmissions(toAdd);
  };

  const handleClearAllFromForm = () => {
    const respIds = new Set(submissions.map((s) => s.responseId));
    const nameKeys = new Set(
      submissions.map((s) => normalizeMilitaryFullNameKey(s.fullName)).filter(Boolean)
    );
    onClearFormSubmissions(respIds, nameKeys);
  };

  const formattedLastSync = useMemo(() => {
    if (!lastSyncedAt) return null;
    const dt = new Date(lastSyncedAt);
    if (Number.isNaN(dt.getTime())) return null;
    return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }, [lastSyncedAt]);

  return (
    <div className="rounded-lg bg-[#0F1C16]/85 border border-[#7CB698]/30 p-2.5 space-y-2.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#8AC0A3] shrink-0" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#CFE7D9] truncate">
              Inscritos do Formulário
            </span>
          </div>
          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-[#98A89F]">
            <a
              href={DEFAULT_APRESENTACAO_FORM_SHORT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#D8B870] transition-colors truncate"
              title="Abrir formulário de inscrição"
            >
              <span className="truncate">forms.gle/MJDDZkaVWKMkKupn8</span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
            </a>
          </div>
        </div>

        {googleSession.connected && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void runSync()}
              disabled={loading}
              title="Atualizar lista de inscritos agora"
              className="px-2 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10.5px] text-[#D8E5DD] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
            <button
              type="button"
              onClick={() => setShowLinkConfig((prev) => !prev)}
              title="Configurar link ou trocar conta Google"
              className={`p-1 rounded-md border transition-colors cursor-pointer ${
                showLinkConfig
                  ? 'bg-[#2C5540]/70 border-[#8AC0A3]/50 text-white'
                  : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/10 text-[#9EB0A6]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Not connected: Official-styled Sign in with Google button */}
      {!googleSession.connected ? (
        <div className="space-y-2.5 pt-0.5">
          <p className="text-[11px] text-[#AFC0B6] leading-snug">
            Conecte a conta Google com acesso ao formulário para listar os militares inscritos em
            tempo real e selecionar quem entra no roteiro.
          </p>
          <button
            type="button"
            disabled={connecting}
            onClick={() => void handleConnectGoogle(true, false)}
            className="w-full py-2 px-3 rounded-lg bg-white hover:bg-[#F8F9FA] active:bg-[#EFEFEF] text-[#1F1F1F] border border-[#DADCE0] shadow-sm text-[12px] font-medium inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            {connecting ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
            ) : (
              <GoogleLogoMark />
            )}
            <span>{connecting ? 'Conectando...' : 'Entrar com o Google'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Synced metadata row */}
          <div className="flex items-center justify-between gap-2 text-[10px] text-[#98A89F]">
            <span className="truncate" title={googleSession.email || undefined}>
              {googleSession.email || 'Google conectado'}
            </span>
            {formattedLastSync && (
              <span className="shrink-0 text-[#8AC0A3]">Atualizado às {formattedLastSync}</span>
            )}
          </div>

          {/* Optional config / account switcher / link override */}
          {showLinkConfig && (
            <div className="rounded-md bg-black/35 border border-white/10 p-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-medium text-[#D8B870]">
                  Origem das inscrições
                </span>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => void handleConnectGoogle(true, true)}
                  className="text-[10.5px] text-[#9BC9AE] hover:underline cursor-pointer"
                >
                  Trocar conta Google
                </button>
              </div>

              {sourceInfo && (
                <div className="text-[10px] text-[#B8C7BE] truncate" title={sourceInfo.title}>
                  Vinculado: <strong className="text-white">{sourceInfo.title}</strong>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-[10px] text-[#9EB0A6] block">
                  Link de edição do Forms ou Planilha de respostas (opcional)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customLinkInput}
                    onChange={(e) => setCustomLinkInput(e.target.value)}
                    placeholder="docs.google.com/forms/d/.../edit ou .../spreadsheets/d/..."
                    className="siscom-input flex-1 text-[11px] !py-1"
                  />
                  <button
                    type="button"
                    onClick={() => void handleApplyCustomLink()}
                    className="siscom-btn-primary text-[10.5px] px-2.5 py-1 shrink-0"
                  >
                    Usar
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Error banner */}
          {errorMessage && (
            <div className="rounded-lg bg-amber-950/50 border border-amber-400/35 p-2.5 space-y-2 text-[11px] text-amber-100">
              <div className="flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-300" />
                <span className="leading-snug">{errorMessage}</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {needsScopeReauth ? (
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => void handleConnectGoogle(true, false)}
                    className="px-2.5 py-1 rounded bg-white text-[#1F1F1F] hover:bg-gray-100 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <GoogleLogoMark />
                    Autorizar Google Forms
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={connecting}
                      onClick={() => void handleConnectGoogle(true, true)}
                      className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[10.5px] font-medium cursor-pointer"
                    >
                      Trocar conta Google
                    </button>
                    <button
                      type="button"
                      onClick={() => void runSync({ forceRediscover: true })}
                      className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[10.5px] font-medium cursor-pointer"
                    >
                      Tentar novamente
                    </button>
                  </>
                )}
              </div>

              {availableForms.length > 0 && (
                <div className="pt-1.5 border-t border-amber-300/20 space-y-1">
                  <div className="text-[10px] text-amber-200/90 font-medium">
                    Formulários encontrados nesta conta ({availableForms.length}):
                  </div>
                  <div className="max-h-[120px] overflow-y-auto space-y-1 pr-0.5">
                    {availableForms.slice(0, 15).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => void handlePickDiscoveredForm(f)}
                        className="w-full text-left px-2 py-1 rounded bg-black/35 hover:bg-black/55 border border-white/10 text-[10.5px] text-white truncate cursor-pointer"
                      >
                        {f.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Loading initial state */}
          {loading && submissions.length === 0 && !errorMessage && (
            <div className="py-5 flex flex-col items-center justify-center gap-1.5 text-[11px] text-[#AFC0B6]">
              <Loader2 className="w-4 h-4 animate-spin text-[#8AC0A3]" />
              <span>Buscando inscritos atualizados do formulário...</span>
            </div>
          )}

          {/* Loaded submissions picker */}
          {!loading && submissions.length === 0 && !errorMessage && (
            <div className="py-4 text-center text-[11px] text-[#98A89F]">
              Nenhuma inscrição registrada no formulário até o momento.
            </div>
          )}

          {submissions.length > 0 && (
            <div className="space-y-2">
              {/* Search & summary */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8A9D93] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por nome, guerra, posto ou OM..."
                  className="siscom-input w-full text-[11.5px] !pl-8 !py-1.5"
                />
              </div>

              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="text-[#A8B9B0]">
                  <strong className="text-white">{submissions.length}</strong> inscrito(s) •{' '}
                  <strong className="text-[#8AC0A3]">{selectedFromFormCount}</strong> no roteiro
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddAllFiltered}
                    className="text-[#9BC9AE] hover:text-white cursor-pointer"
                    title="Incluir todos os militares exibidos no roteiro"
                  >
                    Marcar visíveis
                  </button>
                  {selectedFromFormCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllFromForm}
                      className="text-red-300/80 hover:text-red-200 cursor-pointer"
                      title="Remover do roteiro os militares vindos do formulário"
                    >
                      Desmarcar
                    </button>
                  )}
                </div>
              </div>

              {/* Scrollable military submissions checklist */}
              <div className="max-h-[280px] overflow-y-auto space-y-1.5 pr-0.5">
                {filteredSubmissions.length === 0 ? (
                  <div className="py-3 text-center text-[11px] text-[#98A89F]">
                    Nenhum inscrito encontrado para &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  filteredSubmissions.map((sub) => {
                    const selected = isSubmissionInScript(sub);
                    const dateLabel = formatSubmissionDatePtBr(sub.submittedAt);

                    return (
                      <button
                        key={sub.responseId}
                        type="button"
                        onClick={() =>
                          onToggleSubmission(sub, selected, submissionToApresentacaoMilitary(sub))
                        }
                        className={`w-full text-left rounded-lg border px-2.5 py-2 transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#1D3E2D]/70 border-[#7CB698]/60 text-white'
                            : 'bg-black/30 border-white/[0.09] text-[#CFDAD3] hover:border-white/25 hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <span
                            className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                              selected
                                ? 'bg-[#3A7456] border-[#8AC0A3] text-white'
                                : 'border-white/30 bg-black/40'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" />}
                          </span>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11.5px] font-semibold leading-tight truncate">
                                <span className="text-[#E5C17B]">
                                  {sub.rank || sub.rawRank || 'Militar'}
                                </span>{' '}
                                <span className="text-white">
                                  {sub.warName ? sub.warName.toUpperCase() : sub.fullName.toUpperCase()}
                                </span>
                              </span>

                              {selected ? (
                                <span className="shrink-0 inline-flex items-center gap-0.5 text-[9.5px] font-semibold text-[#9FE0BC]">
                                  <UserCheck className="w-3 h-3" />
                                  No roteiro
                                </span>
                              ) : (
                                dateLabel && (
                                  <span className="shrink-0 text-[9.5px] text-[#8E9F96]">
                                    {dateLabel}
                                  </span>
                                )
                              )}
                            </div>

                            <div className="text-[10.5px] text-[#C8D6CE] truncate">
                              {sub.fullName.toUpperCase()}
                            </div>

                            <div className="text-[10px] text-[#95A79E] truncate">
                              {[sub.branch || sub.rawBranch, sub.originOm]
                                .filter(Boolean)
                                .join(' • ') || 'OM de origem não informada'}
                            </div>

                            {(sub.birthDate ||
                              sub.birthCityState ||
                              sub.hasSpouse ||
                              sub.hasChildren ||
                              sub.coursesAndInternships) && (
                              <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[9.5px] text-[#A8C4B4]">
                                {(sub.birthDate || sub.birthCityState) && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 truncate max-w-full">
                                    Nasc.: {[sub.birthDate, sub.birthCityState].filter(Boolean).join(' • ')}
                                  </span>
                                )}
                                {sub.hasSpouse && sub.spouseName && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10">
                                    Cônjuge
                                  </span>
                                )}
                                {sub.hasChildren && sub.children.length > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10">
                                    {sub.children.length}{' '}
                                    {sub.children.length === 1 ? 'filho(a)' : 'filhos'}
                                  </span>
                                )}
                                {sub.coursesAndInternships && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#2A5740]/50 border border-[#7CB698]/30 text-[#C8EDD7]">
                                    Cursos
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
