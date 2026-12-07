import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { SISCOM_EASE } from '../../shared/motion';
import { useDemandas } from './DemandasContext';
import {
  formatDemandaCountdown,
  getDemandaUrgency,
  parseDueDateParts,
} from './demandaTypes';

interface HomeDemandasWidgetsProps {
  className?: string;
  compact?: boolean;
  spacious?: boolean;
}

export const HomeDemandasWidgets: React.FC<HomeDemandasWidgetsProps> = ({
  className = 'max-w-[368px] md:max-w-[548px]',
  compact = false,
  spacious = false,
}) => {
  const {
    pendingDemandas,
    loading,
    error,
    overdueCount,
    todayCount,
    upcomingCount,
    setPanelOpen,
    setQuickAddOpen,
    setEditingDemanda,
    toggleComplete,
  } = useDemandas();

  const sortedPendingDemandas = useMemo(() => {
    return [...pendingDemandas].sort((a, b) => {
      const aTime = parseDueDateParts(a.dueDate, a.dueTime).exactDateTime.getTime();
      const bTime = parseDueDateParts(b.dueDate, b.dueTime).exactDateTime.getTime();
      if (aTime !== bTime) return aTime - bTime;
      return a.title.localeCompare(b.title, 'pt-BR');
    });
  }, [pendingDemandas]);

  const summaryParts = useMemo(() => {
    const parts: { text: string; toneClass: string }[] = [];
    if (overdueCount > 0) {
      parts.push({
        text: `${overdueCount} ${overdueCount === 1 ? 'atrasada' : 'atrasadas'}`,
        toneClass: 'text-red-300',
      });
    }
    if (todayCount > 0) {
      parts.push({
        text: `${todayCount} hoje`,
        toneClass: 'text-[#DFBC75]',
      });
    }
    if (upcomingCount > 0) {
      parts.push({
        text: `${upcomingCount} ${upcomingCount === 1 ? 'próxima' : 'próximas'}`,
        toneClass: 'text-[#B8B3A6]',
      });
    }
    return parts;
  }, [overdueCount, todayCount, upcomingCount]);

  return (
    <motion.section
      aria-label="Lista de demandas"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: 0.1, ease: SISCOM_EASE }}
      className={`w-full rounded-xl sm:rounded-2xl transition-colors ${
        spacious
          ? 'siscom-home-panel px-6 py-5'
          : compact
            ? 'siscom-home-panel px-3.5 sm:px-4 py-2.5 sm:py-3'
            : 'metal-surface border border-[#C29B56]/22 px-4 sm:px-5 py-4'
      } flex flex-col justify-start ${className}`}
    >
      {/* Header */}
      <div className={`flex items-center justify-between gap-2 border-b border-white/[0.08] ${spacious ? 'pb-3.5' : 'pb-2'}`}>
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className={`font-display font-semibold text-[#EEF3F0] tracking-[-0.01em] whitespace-nowrap ${spacious ? 'text-[17px]' : 'text-[13px]'}`}>
            Demandas
          </h2>
          {!loading && summaryParts.length > 0 && (
            <span className="text-[11px] font-mono tabular-nums flex items-center gap-1.5 truncate">
              {summaryParts.map((part) => (
                <React.Fragment key={part.text}>
                  <span aria-hidden="true" className="text-[#56665E]">
                    ·
                  </span>
                  <span className={`${part.toneClass} whitespace-nowrap`}>{part.text}</span>
                </React.Fragment>
              ))}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setQuickAddOpen(true)}
            title="Nova demanda"
            aria-label="Nova demanda"
            className={`inline-flex items-center justify-center rounded-lg font-medium text-[#A6DBC0] hover:text-[#E2F6EB] bg-[#2D5A43]/30 hover:bg-[#2D5A43]/52 border border-[#4E8C6B]/28 transition-colors cursor-pointer shrink-0 ${
              spacious ? 'w-[38px] h-[38px]' : 'w-[28px] h-[28px]'
            }`}
          >
            <Plus className={spacious ? 'w-4 h-4' : 'w-3.5 h-3.5'} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => setPanelOpen(true)}
            className={`group inline-flex items-center gap-1 -mr-1 rounded-lg font-medium text-[#E7C580] hover:text-[#FAF0D7] hover:bg-white/[0.05] transition-colors cursor-pointer whitespace-nowrap ${
              spacious ? 'min-h-[38px] px-2.5 text-sm' : 'min-h-[28px] px-2 text-xs'
            }`}
          >
            <span>Gerenciar</span>
            <ArrowRight
              className={`${spacious ? 'w-4 h-4' : 'w-3.5 h-3.5'} transition-transform duration-150 group-hover:translate-x-0.5`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Demandas List (nearest deadline first -> farthest deadline last) */}
      <div className={spacious ? 'pt-3' : 'pt-2 max-h-[124px] sm:max-h-[156px] overflow-y-auto'}>
        {loading ? (
          <div className="space-y-1.5 py-0.5" aria-busy="true" aria-label="Carregando demandas">
            <div className="h-3.5 w-3/4 rounded-md bg-white/[0.06] animate-pulse" />
            <div className="h-3 w-1/2 rounded-md bg-white/[0.04] animate-pulse" />
          </div>
        ) : error ? (
          <p className={`${spacious ? 'text-sm' : 'text-xs'} text-[#B8B3A6] py-0.5`}>{error}</p>
        ) : sortedPendingDemandas.length === 0 ? (
          <p className={`${spacious ? 'text-sm' : 'text-xs'} text-[#B8B3A6] py-0.5`}>
            Nenhuma demanda pendente.
          </p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {sortedPendingDemandas.map((item) => {
              const urgency = getDemandaUrgency(item);
              const countdownTone =
                urgency === 'atrasada'
                  ? 'text-red-300'
                  : urgency === 'hoje' || urgency === 'amanha'
                    ? 'text-[#DFBC75]'
                    : 'text-[#B8B3A6]';

              return (
                <li
                  key={item.id}
                  className={`${spacious ? 'py-2.5 gap-3' : 'py-1.5 gap-2'} first:pt-0 last:pb-0 flex items-center`}
                >
                  <button
                    type="button"
                    onClick={() => void toggleComplete(item)}
                    aria-label={`Concluir demanda ${item.title}`}
                    className={`${spacious ? 'w-5 h-5' : 'w-4 h-4'} rounded-full border border-[#C29B56]/45 hover:border-[#83B499] hover:bg-[#2D5A43]/35 flex items-center justify-center shrink-0 transition-colors cursor-pointer`}
                  >
                    <Check className={`${spacious ? 'w-3 h-3' : 'w-2.5 h-2.5'} text-transparent hover:text-[#83B499]`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditingDemanda(item);
                      setPanelOpen(true);
                    }}
                    className="min-w-0 flex-1 text-left group cursor-pointer"
                  >
                    <p className={`${spacious ? 'text-[15px]' : 'text-[12.5px]'} font-medium text-[#E9EFEA] group-hover:text-[#F4E6C4] truncate transition-colors`}>
                      {item.title}
                    </p>
                  </button>

                  <span
                    className={`${spacious ? 'text-xs' : 'text-[11px]'} font-mono tabular-nums whitespace-nowrap shrink-0 ${countdownTone}`}
                  >
                    {formatDemandaCountdown(item)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </motion.section>
  );
};
