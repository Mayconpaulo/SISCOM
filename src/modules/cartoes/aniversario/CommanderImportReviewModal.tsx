import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  FileSpreadsheet,
  FileUp,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { MONTHS_PT } from './aniversariantesParser';
import {
  SISCOM_MODAL_SCRIM_CLASS,
  modalBackdropVariants,
  modalPanelVariants,
} from '../../../shared/motion';
import {
  SiscomAlert,
  SiscomPulseButton,
  SiscomSpinner,
  useSavePulse,
} from '../../../shared/ui';
import {
  COMMANDER_IMPORT_ACCEPT,
  extractCommandersFromFile,
} from './commanderFileImporter';
import {
  type CommanderImportDraftRow,
  type DuplicateResolutionAction,
  type OmCommander,
  findDuplicateCommander,
} from './commanderTypes';

interface CommanderImportReviewModalProps {
  open: boolean;
  initialFile?: File | null;
  existingCommanders: OmCommander[];
  onClose: () => void;
  onConfirmImport: (
    rows: CommanderImportDraftRow[],
    onProgress: (current: number, total: number, label: string) => void
  ) => Promise<{
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
    errors: string[];
  }>;
}

export const CommanderImportReviewModal: React.FC<CommanderImportReviewModalProps> = ({
  open,
  initialFile = null,
  existingCommanders,
  onClose,
  onConfirmImport,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastInitialFileRef = useRef<File | null>(null);

  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [usedVisionOcr, setUsedVisionOcr] = useState(false);
  const [rows, setRows] = useState<CommanderImportDraftRow[]>([]);
  const [extractProgress, setExtractProgress] = useState<{ pct: number; label: string } | null>(
    null
  );
  const [saveProgress, setSaveProgress] = useState<{
    current: number;
    total: number;
    label: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDragOverDropzone, setIsDragOverDropzone] = useState(false);
  const { pulsed: importSavedPulse, triggerPulse: triggerImportPulse } = useSavePulse(1500);

  const processFile = async (file: File) => {
    setErrorMsg(null);
    setSourceFileName(file.name);
    setExtractProgress({ pct: 5, label: `Iniciando leitura de "${file.name}"...` });

    try {
      const result = await extractCommandersFromFile(
        file,
        existingCommanders,
        (pct, label) => {
          setExtractProgress({ pct, label });
        }
      );
      setSourceFileName(result.fileName);
      setUsedVisionOcr(result.usedVisionOcr);
      setRows(result.rows);
      if (result.rows.length === 0) {
        setErrorMsg(
          'Nenhum comandante de OM foi identificado neste documento. Verifique o arquivo ou adicione registros manualmente abaixo.'
        );
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível extrair os comandantes deste arquivo.'
      );
    } finally {
      setExtractProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!open) {
      lastInitialFileRef.current = null;
      return;
    }
    if (initialFile && initialFile !== lastInitialFileRef.current) {
      lastInitialFileRef.current = initialFile;
      void processFile(initialFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialFile]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !extractProgress && !saveProgress) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, extractProgress, saveProgress, onClose]);

  const stats = useMemo(() => {
    const total = rows.length;
    const selected = rows.filter((r) => r.selected);
    const duplicates = selected.filter((r) => Boolean(r.duplicateMatchId)).length;
    const invalidSelected = selected.filter((r) => {
      if (r.duplicateMatchId && r.duplicateAction === 'skip') return false;
      const d = parseInt(r.birthDay, 10);
      const m = parseInt(r.birthMonth, 10);
      return (
        !r.fullName.trim() ||
        !r.omName.trim() ||
        !Number.isFinite(d) ||
        d < 1 ||
        d > 31 ||
        !Number.isFinite(m) ||
        m < 1 ||
        m > 12
      );
    }).length;
    const doubtfulCount = rows.filter((r) => r.doubtfulFields.length > 0).length;
    return {
      total,
      selectedCount: selected.length,
      duplicates,
      invalidSelected,
      doubtfulCount,
    };
  }, [rows]);

  if (!open) return null;

  const isBusy = Boolean(extractProgress || saveProgress);

  const updateRow = (
    rowId: string,
    patch: Partial<CommanderImportDraftRow>,
    recheckDuplicate = false
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.rowId !== rowId) return row;
        const next: CommanderImportDraftRow = { ...row, ...patch };
        // Recompute missing-field flags cleanly without inventing data
        const doubts = new Set(
          next.doubtfulFields.filter((f) => {
            if (f === 'fullName' && next.fullName.trim()) return false;
            if (f === 'omName' && next.omName.trim()) return false;
            if (f === 'rank' && next.rank.trim()) return false;
            if (f === 'branch' && next.branch.trim()) return false;
            if (f === 'birthDay' && parseInt(next.birthDay, 10) >= 1) return false;
            if (f === 'birthMonth' && parseInt(next.birthMonth, 10) >= 1) return false;
            if (f === 'birthYear' && parseInt(next.birthYear, 10) >= 1900) return false;
            return true;
          })
        );
        if (!next.fullName.trim()) doubts.add('fullName');
        if (!next.omName.trim()) doubts.add('omName');
        if (!parseInt(next.birthDay, 10)) doubts.add('birthDay');
        if (!parseInt(next.birthMonth, 10)) doubts.add('birthMonth');
        next.doubtfulFields = Array.from(doubts);

        if (recheckDuplicate) {
          const dup = findDuplicateCommander(
            {
              fullName: next.fullName,
              omName: next.omName,
              birthDay: parseInt(next.birthDay, 10) || 0,
              birthMonth: parseInt(next.birthMonth, 10) || 0,
            },
            existingCommanders
          );
          next.duplicateMatchId = dup ? dup.commander.id : null;
          next.duplicateReason = dup ? dup.reason : null;
          if (!dup) {
            next.duplicateAction = 'create_new';
          } else if (next.duplicateAction === 'create_new' && !row.duplicateMatchId) {
            next.duplicateAction = 'update';
          }
        }
        return next;
      })
    );
  };

  const toggleAllSelection = (selected: boolean) => {
    setRows((prev) => prev.map((r) => ({ ...r, selected })));
  };

  const handleAddEmptyRow = () => {
    const newRow: CommanderImportDraftRow = {
      rowId: `imp_manual_${Date.now().toString(36)}`,
      selected: true,
      fullName: '',
      rank: '',
      branch: '',
      birthDay: '',
      birthMonth: '',
      birthYear: '',
      birthDateRaw: '',
      omName: '',
      doubtfulFields: ['fullName', 'omName', 'birthDay', 'birthMonth'],
      notes: 'Linha adicionada manualmente na conferência.',
      duplicateMatchId: null,
      duplicateReason: null,
      duplicateAction: 'create_new',
    };
    setRows((prev) => [newRow, ...prev]);
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const handleConfirm = async () => {
    setErrorMsg(null);
    if (stats.selectedCount === 0) {
      setErrorMsg('Selecione ao menos um comandante para salvar.');
      return;
    }
    if (stats.invalidSelected > 0) {
      setErrorMsg(
        `Existem ${stats.invalidSelected} registro(s) selecionado(s) com campos obrigatórios pendentes (Nome completo, OM, Dia ou Mês). Complete os campos destacados em âmbar ou desmarque o registro.`
      );
      return;
    }

    setSaveProgress({ current: 0, total: stats.selectedCount, label: 'Iniciando gravação...' });
    try {
      const result = await onConfirmImport(rows, (current, total, label) => {
        setSaveProgress({ current, total, label });
      });
      if (result.errors.length > 0) {
        setErrorMsg(
          `Importação concluída com avisos (${result.createdCount} criado(s), ${result.updatedCount} atualizado(s)). Erros: ${result.errors.slice(0, 3).join(' • ')}`
        );
      } else {
        setSaveProgress(null);
        triggerImportPulse();
        window.setTimeout(() => {
          setRows([]);
          setSourceFileName(null);
          onClose();
        }, 360);
        return;
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao salvar os comandantes importados.'
      );
    } finally {
      setSaveProgress(null);
    }
  };

  const isFieldFlagged = (row: CommanderImportDraftRow, field: string) =>
    row.doubtfulFields.includes(field);

  const resetToUpload = () => {
    setRows([]);
    setSourceFileName(null);
    setErrorMsg(null);
    setUsedVisionOcr(false);
  };

  return (
    <motion.div
      variants={modalBackdropVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
      className={`fixed inset-0 z-[115] flex items-center justify-center p-2 sm:p-4 overscroll-contain ${SISCOM_MODAL_SCRIM_CLASS}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="commander-import-title"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={COMMANDER_IMPORT_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void processFile(f);
        }}
      />

      <motion.div
        variants={modalPanelVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        onClick={(e) => e.stopPropagation()}
        className="metal-elevated w-full max-w-6xl max-h-[92dvh] rounded-2xl border border-white/15 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-white/[0.02] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#E5C17B]/15 border border-[#E5C17B]/35 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#E5C17B]" />
            </div>
            <div className="min-w-0">
              <h2
                id="commander-import-title"
                className="text-sm sm:text-base font-semibold text-white truncate"
              >
                Importação Inteligente de Comandantes de OM
              </h2>
              <p className="text-[11px] text-[#98A89F] truncate">
                {sourceFileName
                  ? `Arquivo: ${sourceFileName}${usedVisionOcr ? ' • Leitura com IA + OCR visual' : ' • Extração estruturada por IA'}`
                  : 'Suporta PDF, Word (.docx/.doc), Excel (.xlsx/.xls), CSV, TXT e imagens escaneadas'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[#C6D4CC] flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMsg && <SiscomAlert tone="error">{errorMsg}</SiscomAlert>}

          {/* Extraction Progress */}
          {extractProgress && (
            <div className="rounded-xl border border-[#E5C17B]/30 bg-[#1B2B22]/80 p-5 space-y-3">
              <div className="flex items-center gap-3">
                <SiscomSpinner className="w-5 h-5 shrink-0" tone="gold" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-medium text-white">
                    {extractProgress.label}
                  </p>
                  <p className="text-[11px] text-[#98A89F] mt-0.5">
                    Extraindo exatamente os dados presentes no documento, sem inventar campos ausentes.
                  </p>
                </div>
                <span className="font-mono text-xs text-[#E5C17B] font-semibold">
                  {extractProgress.pct}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#2D5A43] to-[#E5C17B] transition-all duration-300"
                  style={{ width: `${extractProgress.pct}%` }}
                />
              </div>
            </div>
          )}

          {/* Save & Agenda Sync Progress */}
          {saveProgress && (
            <div className="rounded-xl border border-[#83B499]/35 bg-[#162C21]/90 p-5 space-y-3">
              <div className="flex items-center gap-3">
                <SiscomSpinner className="w-5 h-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-medium text-white">
                    {saveProgress.label}
                  </p>
                  <p className="text-[11px] text-[#98A89F] mt-0.5">
                    Gerando cartões de aniversário e sincronizando eventos anuais na Agenda...
                  </p>
                </div>
                <span className="font-mono text-xs text-[#83B499] font-semibold">
                  {saveProgress.current}/{saveProgress.total}
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#83B499] transition-all duration-300"
                  style={{
                    width: `${saveProgress.total > 0 ? Math.round((saveProgress.current / saveProgress.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Dropzone when no rows yet */}
          {!extractProgress && rows.length === 0 && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOverDropzone(true);
              }}
              onDragLeave={() => setIsDragOverDropzone(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOverDropzone(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void processFile(file);
              }}
              className={`rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
                isDragOverDropzone
                  ? 'border-[#E5C17B] bg-[#E5C17B]/10'
                  : 'border-white/15 bg-white/[0.02] hover:border-[#83B499]/45'
              }`}
            >
              <div className="w-14 h-14 rounded-2xl bg-[#2D5A43]/30 border border-[#83B499]/35 mx-auto flex items-center justify-center mb-4">
                <FileSpreadsheet className="w-7 h-7 text-[#E5C17B]" />
              </div>
              <h3 className="text-sm sm:text-base font-semibold text-white">
                Arraste a relação de comandantes ou selecione o arquivo
              </h3>
              <p className="text-xs text-[#98A89F] max-w-lg mx-auto mt-1.5 leading-relaxed">
                Aceita <strong className="text-[#C6D4CC]">PDF</strong> (inclusive escaneados com
                OCR), <strong className="text-[#C6D4CC]">Word (.docx/.doc)</strong>,{' '}
                <strong className="text-[#C6D4CC]">Excel (.xlsx/.xls)</strong>,{' '}
                <strong className="text-[#C6D4CC]">CSV</strong> e{' '}
                <strong className="text-[#C6D4CC]">TXT</strong>. Todos os registros passam pela
                tela de conferência antes de serem salvos.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[42px] px-5 rounded-xl bg-[#2D5A43] hover:bg-[#3A7456] text-white text-xs sm:text-sm font-semibold border border-[#83B499]/40 inline-flex items-center gap-2 cursor-pointer"
                >
                  <FileUp className="w-4 h-4" />
                  <span>Selecionar arquivo</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddEmptyRow}
                  className="min-h-[42px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-[#C6D4CC] text-xs font-medium border border-white/10 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Preencher linha manualmente</span>
                </button>
              </div>
            </div>
          )}

          {/* Review Table / Cards */}
          {!extractProgress && rows.length > 0 && (
            <>
              {/* Toolbar */}
              <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-white font-semibold">
                    {stats.total} identificado(s)
                  </span>
                  <span className="text-[#83B499]">
                    {stats.selectedCount} selecionado(s)
                  </span>
                  {stats.duplicates > 0 && (
                    <span className="text-sky-300 font-medium">
                      {stats.duplicates} já cadastrado(s) (atualização sugerida)
                    </span>
                  )}
                  {stats.doubtfulCount > 0 && (
                    <span className="text-amber-300 font-medium inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {stats.doubtfulCount} com campo ausente ou para conferência
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => toggleAllSelection(true)}
                    className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[#C6D4CC] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckSquare className="w-3.5 h-3.5 text-[#83B499]" />
                    <span>Marcar todos</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => toggleAllSelection(false)}
                    className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[#C6D4CC] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 text-[#98A89F]" />
                    <span>Desmarcar</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleAddEmptyRow}
                    className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium bg-[#2D5A43]/60 hover:bg-[#3A7456] border border-[#83B499]/35 text-white inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={resetToUpload}
                    className="min-h-[32px] px-2.5 rounded-lg text-[11px] font-medium bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-[#98A89F] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Outro arquivo</span>
                  </button>
                </div>
              </div>

              {/* Editable Review List */}
              <div className="space-y-3">
                {rows.map((row, index) => {
                  const hasDoubts = row.doubtfulFields.length > 0;
                  const isSkipped =
                    !row.selected || (Boolean(row.duplicateMatchId) && row.duplicateAction === 'skip');

                  return (
                    <div
                      key={row.rowId}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isSkipped
                          ? 'bg-white/[0.015] border-white/[0.06] opacity-60'
                          : hasDoubts
                            ? 'bg-amber-950/15 border-amber-400/35'
                            : row.duplicateMatchId
                              ? 'bg-sky-950/20 border-sky-400/30'
                              : 'bg-white/[0.03] border-white/10'
                      }`}
                    >
                      {/* Row Top Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            disabled={isBusy}
                            onChange={(e) =>
                              updateRow(row.rowId, { selected: e.target.checked })
                            }
                            className="w-4 h-4 accent-[#2D5A43] rounded cursor-pointer"
                          />
                          <span className="text-xs font-semibold text-white">
                            Registro #{index + 1}
                          </span>
                        </label>

                        <div className="flex flex-wrap items-center gap-2">
                          {hasDoubts && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-200 bg-amber-500/15 border border-amber-400/35 rounded-md px-2 py-0.5">
                              <AlertTriangle className="w-3 h-3" />
                              Conferir campo(s) destacados
                            </span>
                          )}

                          {row.duplicateMatchId && (
                            <div className="flex flex-wrap items-center gap-2 bg-sky-950/50 border border-sky-400/35 rounded-lg px-2.5 py-1">
                              <span className="text-[11px] text-sky-200">
                                <strong>Já cadastrado:</strong> {row.duplicateReason}
                              </span>
                              <select
                                aria-label="Ação para registro duplicado"
                                value={row.duplicateAction}
                                disabled={isBusy}
                                onChange={(e) =>
                                  updateRow(row.rowId, {
                                    duplicateAction: e.target.value as DuplicateResolutionAction,
                                  })
                                }
                                className="bg-[#0F1B15] text-[11px] text-white border border-sky-400/40 rounded px-2 py-0.5 cursor-pointer"
                              >
                                <option value="update">Atualizar existente (recomendado)</option>
                                <option value="skip">Ignorar</option>
                                <option value="create_new">Criar novo registro</option>
                              </select>
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRemoveRow(row.rowId)}
                            title="Remover linha da conferência"
                            aria-label="Remover linha da conferência"
                            className="min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-lg bg-red-950/40 hover:bg-red-900/50 border border-red-400/25 text-red-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Editable Fields Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
                        <label className="lg:col-span-2 space-y-1">
                          <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                            Posto / Grad
                            {isFieldFlagged(row, 'rank') && (
                              <span className="text-amber-300 ml-1">• Conferir</span>
                            )}
                          </span>
                          <input
                            type="text"
                            disabled={isBusy}
                            value={row.rank}
                            onChange={(e) => updateRow(row.rowId, { rank: e.target.value })}
                            placeholder="Vazio"
                            className={`siscom-input !min-h-[36px] !px-2.5 text-xs ${
                              isFieldFlagged(row, 'rank') ? '!border-amber-400/70' : ''
                            }`}
                          />
                        </label>

                        <label className="lg:col-span-2 space-y-1">
                          <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                            Arma / Quadro
                            {isFieldFlagged(row, 'branch') && (
                              <span className="text-amber-300 ml-1">• Conferir</span>
                            )}
                          </span>
                          <input
                            type="text"
                            disabled={isBusy}
                            value={row.branch}
                            onChange={(e) => updateRow(row.rowId, { branch: e.target.value })}
                            placeholder="Vazio"
                            className={`siscom-input !min-h-[36px] !px-2.5 text-xs ${
                              isFieldFlagged(row, 'branch') ? '!border-amber-400/70' : ''
                            }`}
                          />
                        </label>

                        <label className="lg:col-span-4 space-y-1">
                          <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                            Nome completo *
                            {isFieldFlagged(row, 'fullName') && (
                              <span className="text-amber-300 ml-1">• Ausente</span>
                            )}
                          </span>
                          <input
                            type="text"
                            disabled={isBusy}
                            value={row.fullName}
                            onChange={(e) =>
                              updateRow(row.rowId, { fullName: e.target.value }, true)
                            }
                            placeholder="Obrigatório"
                            className={`siscom-input !min-h-[36px] !px-2.5 text-xs ${
                              isFieldFlagged(row, 'fullName') ? '!border-amber-400/80' : ''
                            }`}
                          />
                        </label>

                        <label className="lg:col-span-4 space-y-1">
                          <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                            OM que comanda *
                            {isFieldFlagged(row, 'omName') && (
                              <span className="text-amber-300 ml-1">• Ausente</span>
                            )}
                          </span>
                          <input
                            type="text"
                            disabled={isBusy}
                            value={row.omName}
                            onChange={(e) =>
                              updateRow(row.rowId, { omName: e.target.value }, true)
                            }
                            placeholder="Obrigatório"
                            className={`siscom-input !min-h-[36px] !px-2.5 text-xs ${
                              isFieldFlagged(row, 'omName') ? '!border-amber-400/80' : ''
                            }`}
                          />
                        </label>

                        <label className="lg:col-span-2 space-y-1">
                          <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                            Dia *
                            {isFieldFlagged(row, 'birthDay') && (
                              <span className="text-amber-300 ml-1">• Conferir</span>
                            )}
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={31}
                            disabled={isBusy}
                            value={row.birthDay}
                            onChange={(e) =>
                              updateRow(row.rowId, { birthDay: e.target.value }, true)
                            }
                            placeholder="DD"
                            className={`siscom-input !min-h-[36px] !px-2.5 text-xs font-mono ${
                              isFieldFlagged(row, 'birthDay') ? '!border-amber-400/80' : ''
                            }`}
                          />
                        </label>

                        <label className="lg:col-span-3 space-y-1">
                          <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                            Mês *
                            {isFieldFlagged(row, 'birthMonth') && (
                              <span className="text-amber-300 ml-1">• Conferir</span>
                            )}
                          </span>
                          <select
                            disabled={isBusy}
                            value={row.birthMonth}
                            onChange={(e) =>
                              updateRow(row.rowId, { birthMonth: e.target.value }, true)
                            }
                            className={`siscom-input !min-h-[36px] !px-2 text-xs ${
                              isFieldFlagged(row, 'birthMonth') ? '!border-amber-400/80' : ''
                            }`}
                          >
                            <option value="">Selecionar mês...</option>
                            {MONTHS_PT.map((label, mIdx) => (
                              <option key={label} value={String(mIdx + 1)}>
                                {String(mIdx + 1).padStart(2, '0')} — {label}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="lg:col-span-2 space-y-1">
                          <span className="block text-[10px] uppercase tracking-wider text-[#98A89F]">
                            Ano (opc.)
                          </span>
                          <input
                            type="number"
                            min={1900}
                            max={2100}
                            disabled={isBusy}
                            value={row.birthYear}
                            onChange={(e) =>
                              updateRow(row.rowId, { birthYear: e.target.value })
                            }
                            placeholder="Vazio"
                            className="siscom-input !min-h-[36px] !px-2.5 text-xs font-mono"
                          />
                        </label>

                        {(row.birthDateRaw || row.notes) && (
                          <div className="lg:col-span-5 flex flex-col justify-end pb-1">
                            <p className="text-[11px] text-[#98A89F] leading-snug">
                              {row.birthDateRaw && (
                                <span className="text-[#C6D4CC]">
                                  Data no arquivo: <strong>{row.birthDateRaw}</strong>
                                  {row.notes ? ' • ' : ''}
                                </span>
                              )}
                              {row.notes && <span className="text-amber-200/90">{row.notes}</span>}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-white/[0.02] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-[#98A89F]">
            Os registros confirmados serão salvos na base permanente e sincronizados automaticamente na Agenda.
          </p>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="siscom-btn siscom-btn-secondary text-xs"
            >
              Fechar
            </button>
            {rows.length > 0 && (
              <SiscomPulseButton
                type="button"
                disabled={isBusy || stats.selectedCount === 0}
                loading={Boolean(saveProgress)}
                confirmed={importSavedPulse}
                icon={<Check className="w-3.5 h-3.5" />}
                label={`Confirmar e salvar (${stats.selectedCount})`}
                loadingLabel={
                  saveProgress
                    ? `Salvando ${saveProgress.current}/${saveProgress.total}...`
                    : 'Salvando...'
                }
                confirmedLabel="Importado"
                onClick={() => void handleConfirm()}
                className="siscom-btn siscom-btn-primary text-xs"
              />
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
