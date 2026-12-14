import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  X,
} from 'lucide-react';
import { SiscomSpinner } from '../../shared/ui';
import { SISCOM_MODAL_SCRIM_CLASS } from '../../shared/motion';
import { useEfetivo } from './EfetivoContext';
import { formatShortPtBrDate } from './efetivoTypes';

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

export const EfetivoSheetsAutoSyncModal: React.FC = () => {
  const {
    pendingAutoSheetPush,
    confirmingAutoSheetPush,
    confirmPendingAutoSheetPush,
    dismissPendingAutoSheetPush,
    sheetAutoSyncToast,
    dismissSheetAutoSyncToast,
  } = useEfetivo();

  return (
    <>
      {/* Non-intrusive Auto-Sync Toast */}
      <AnimatePresence>
        {sheetAutoSyncToast && (
          <motion.div
            key="efetivo-sheets-toast"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.2 }}
            className="no-print fixed bottom-4 left-4 z-[165] max-w-[calc(100vw-2rem)] sm:max-w-md"
          >
            <div
              className={`rounded-xl border px-3.5 py-2.5 shadow-[0_14px_34px_rgba(0,0,0,0.55)] backdrop-blur-xl flex items-start gap-2.5 text-xs ${
                sheetAutoSyncToast.tone === 'error'
                  ? 'border-red-400/45 bg-[#220E10]/95 text-red-100'
                  : sheetAutoSyncToast.tone === 'success'
                  ? 'border-emerald-400/45 bg-[#0E2017]/95 text-emerald-100'
                  : 'border-[#C9A961]/45 bg-[#151D18]/95 text-[#F4E6C4]'
              }`}
            >
              {sheetAutoSyncToast.tone === 'error' ? (
                <AlertTriangle className="w-4 h-4 text-red-300 shrink-0 mt-0.5" />
              ) : sheetAutoSyncToast.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-[#DFBC75] shrink-0 mt-0.5" />
              )}
              <span className="flex-1 leading-snug">{sheetAutoSyncToast.message}</span>
              <button
                type="button"
                onClick={dismissSheetAutoSyncToast}
                aria-label="Fechar aviso da planilha"
                className="text-white/60 hover:text-white cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mandatory Explicit Confirmation Dialog before writing changes to Google Sheets */}
      <AnimatePresence>
        {pendingAutoSheetPush && (
          <motion.div
            key="efetivo-sheets-confirm-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget && !confirmingAutoSheetPush) {
                dismissPendingAutoSheetPush();
              }
            }}
            className={`no-print fixed inset-0 z-[160] ${SISCOM_MODAL_SCRIM_CLASS} flex items-center justify-center p-4`}
          >
            <motion.div
              role="alertdialog"
              aria-modal="true"
              aria-label="Confirmar atualização na planilha do Google Sheets"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl border border-[#D8B46E]/55 bg-[#101914]/98 p-5 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.75)]"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#2D5A43]/30 border border-[#83B499]/40 flex items-center justify-center text-[#83B499] shrink-0">
                    <FileSpreadsheet className="w-4.5 h-4.5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-semibold text-[#FFF2CE]">
                      Atualizar planilha no Google Sheets?
                    </h3>
                    <p className="text-[11px] text-[#A8B8AF] mt-0.5 truncate">
                      {pendingAutoSheetPush.spreadsheetTitle} · Aba{' '}
                      <strong className="text-[#EDF3EF]">{pendingAutoSheetPush.tabName}</strong> (
                      {MONTH_NAMES_PT[pendingAutoSheetPush.plan.month - 1]}/
                      {pendingAutoSheetPush.plan.year})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={confirmingAutoSheetPush}
                  onClick={dismissPendingAutoSheetPush}
                  aria-label="Fechar confirmação"
                  className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/[0.08] cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Trigger summary */}
              <div className="rounded-xl border border-[#C9A961]/30 bg-[#C9A961]/10 px-3 py-2 text-xs text-[#F6E6BF]">
                {pendingAutoSheetPush.triggerLabel}
              </div>

              {/* Exact diff preview */}
              <div className="rounded-xl border border-white/[0.09] bg-[#0A110D]/90 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-[#DFBC75]">
                    Alterações prontas para gravar
                  </span>
                  <span className="font-mono text-[#83B499]">
                    {pendingAutoSheetPush.plan.sheetRowWrites.length} linha(s) ·{' '}
                    {pendingAutoSheetPush.plan.totalSheetCellsToWrite} célula(s)
                  </span>
                </div>

                {pendingAutoSheetPush.plan.newMembersForSheet.length > 0 && (
                  <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
                    Novas linhas a adicionar:{' '}
                    <strong>
                      {pendingAutoSheetPush.plan.newMembersForSheet
                        .map((m) => m.name.toUpperCase())
                        .join(', ')}
                    </strong>
                  </div>
                )}

                {pendingAutoSheetPush.plan.cellChangePreviews.length > 0 && (
                  <ul className="space-y-1 max-h-44 overflow-y-auto pr-1">
                    {pendingAutoSheetPush.plan.cellChangePreviews.map((item, idx) => (
                      <li
                        key={`${item.memberId}-${item.dateKey}-${idx}`}
                        className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.05]"
                      >
                        <span className="text-[#DCE5DF] truncate">
                          <strong className="text-white">{item.memberName}</strong> ·{' '}
                          <span className="font-mono text-[#9EB0A6]">
                            {formatShortPtBrDate(item.dateKey)}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 font-mono shrink-0">
                          <span className="text-[#8FA197]">{item.prevVal}</span>
                          <ArrowRight className="w-3 h-3 text-[#C9A961]" />
                          <span className="font-semibold text-[#FFF2CE]">{item.nextVal}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {pendingAutoSheetPush.plan.totalSheetCellsToWrite >
                  pendingAutoSheetPush.plan.cellChangePreviews.length && (
                  <p className="text-[10px] text-[#8FA197]">
                    +{' '}
                    {pendingAutoSheetPush.plan.totalSheetCellsToWrite -
                      pendingAutoSheetPush.plan.cellChangePreviews.length}{' '}
                    célula(s) adicional(is) de contagem de folga recalculadas na mesma linha.
                  </p>
                )}

                <div className="pt-1.5 border-t border-white/[0.07] text-[10px] text-[#98A89F]">
                  Conversão automática: <strong className="text-[#DCE5DF]">Pronto → EXPD.</strong> ·{' '}
                  <strong className="text-[#DCE5DF]">Dispensado → DISP.</strong> ·{' '}
                  <strong className="text-[#DCE5DF]">Serviço → SV</strong> ·{' '}
                  <strong className="text-[#DCE5DF]">Saindo de Serviço → SSV</strong> ·{' '}
                  <strong className="text-[#DCE5DF]">Missão → MISSÃO</strong> ·{' '}
                  <strong className="text-[#DCE5DF]">Baixado / Férias</strong> (combinados separados por{' '}
                  <strong className="text-[#DCE5DF]">+</strong>).
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={confirmingAutoSheetPush}
                  onClick={dismissPendingAutoSheetPush}
                  className="siscom-btn siscom-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3.5 text-xs"
                >
                  Agora não
                </button>
                <button
                  type="button"
                  disabled={confirmingAutoSheetPush}
                  onClick={() => void confirmPendingAutoSheetPush()}
                  className="siscom-btn siscom-btn-primary !min-h-[44px] sm:!min-h-[36px] !px-4 text-xs"
                >
                  {confirmingAutoSheetPush ? (
                    <SiscomSpinner className="w-3.5 h-3.5" />
                  ) : (
                    <Check className="w-3.5 h-3.5" />
                  )}
                  <span>Confirmar e atualizar planilha</span>
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
