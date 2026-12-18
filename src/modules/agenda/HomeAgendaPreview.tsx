import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { SISCOM_EASE } from '../../shared/motion';
import {
  ElasticScrollContainer,
  SiscomLoadReveal,
  SiscomRollingNumber,
} from '../../shared/ui';
import { AgendaAttachmentPreviewModal } from './AgendaAttachmentPreviewModal';
import { AgendaEventDetailModal } from './AgendaEventDetailModal';
import { subscribeAgendaEvents } from './agendaStore';
import {
  type AgendaEvent,
  type GoogleEventAttachment,
  formatTimeShort,
  getEffectiveComsocScope,
  resolveEventEffectiveRange,
} from './agendaTypes';

export type HomeAgendaDensity = 'empty' | 'light' | 'busy';

interface HomeAgendaPreviewProps {
  onOpenAgenda: () => void;
  onDensityChange?: (density: HomeAgendaDensity, count: number) => void;
  className?: string;
  compact?: boolean;
  spacious?: boolean;
}

interface ParsedPreviewEvent {
  event: AgendaEvent;
  start: Date;
  end: Date;
}

const MAX_TODAY_PREVIEW_ITEMS = 6;

function formatShortDayMonth(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}`;
}

function formatRelativeUpcomingDate(date: Date, now: Date): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (
    date.getFullYear() === tomorrow.getFullYear() &&
    date.getMonth() === tomorrow.getMonth() &&
    date.getDate() === tomorrow.getDate()
  ) {
    return 'Amanhã';
  }

  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
    .format(date)
    .replace(/\.$/, '');
  const capitalizedWeekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalizedWeekday}, ${formatShortDayMonth(date)}`;
}

export const HomeAgendaPreview: React.FC<HomeAgendaPreviewProps> = ({
  onOpenAgenda,
  onDensityChange,
  className = 'max-w-[368px] md:max-w-[548px]',
  compact = false,
  spacious = false,
}) => {
  const [events, setEvents] = useState<AgendaEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [dayTick, setDayTick] = useState(() => formatShortDayMonth(new Date()));
  const [viewingEventId, setViewingEventId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<GoogleEventAttachment | null>(null);

  const viewingEvent = useMemo(
    () => (viewingEventId ? events.find((e) => e.id === viewingEventId) ?? null : null),
    [events, viewingEventId]
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const currentKey = formatShortDayMonth(new Date());
      setDayTick((prev) => (prev === currentKey ? prev : currentKey));
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setLoading(true);
    setHasError(false);

    const unsubscribe = subscribeAgendaEvents(
      (list) => {
        setEvents(list);
        setLoading(false);
        setHasError(false);
      },
      () => {
        setHasError(true);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const preview = useMemo(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const activeComsoc: ParsedPreviewEvent[] = events
      .filter((ev) => ev.status !== 'cancelado' && getEffectiveComsocScope(ev) === 'comsoc')
      .map((event) => {
        const range = resolveEventEffectiveRange(event, now);
        return {
          event,
          start: range.start,
          end: range.end,
        };
      });

    const todayEvents = activeComsoc
      .filter(({ start, end }) => start <= todayEnd && end >= todayStart)
      .sort((a, b) => {
        if (a.event.allDay !== b.event.allDay) {
          return a.event.allDay ? -1 : 1;
        }
        const diff = a.start.getTime() - b.start.getTime();
        if (diff !== 0) return diff;
        return a.event.title.localeCompare(b.event.title, 'pt-BR');
      });

    if (todayEvents.length > 0) {
      return {
        mode: 'today' as const,
        todayLabel: dayTick,
        todayStart,
        totalCount: todayEvents.length,
        items: todayEvents.slice(0, MAX_TODAY_PREVIEW_ITEMS),
        extraCount: Math.max(0, todayEvents.length - MAX_TODAY_PREVIEW_ITEMS),
        now,
      };
    }

    const upcoming = activeComsoc
      .filter(({ start }) => start > todayEnd)
      .sort((a, b) => {
        const diff = a.start.getTime() - b.start.getTime();
        if (diff !== 0) return diff;
        return a.event.title.localeCompare(b.event.title, 'pt-BR');
      });

    if (upcoming.length > 0) {
      return {
        mode: 'upcoming' as const,
        todayLabel: dayTick,
        todayStart,
        totalCount: 1,
        items: [upcoming[0]],
        extraCount: 0,
        now,
      };
    }

    return {
      mode: 'empty' as const,
      todayLabel: dayTick,
      todayStart,
      totalCount: 0,
      items: [] as ParsedPreviewEvent[],
      extraCount: 0,
      now,
    };
  }, [events, dayTick]);

  const density: HomeAgendaDensity =
    loading || preview.totalCount === 0
      ? 'empty'
      : preview.totalCount <= 2
        ? 'light'
        : 'busy';

  useEffect(() => {
    onDensityChange?.(density, preview.totalCount);
  }, [density, preview.totalCount, onDensityChange]);

  const headerTitle =
    preview.mode === 'today'
      ? 'Agenda de hoje'
      : preview.mode === 'upcoming'
        ? 'Próximo evento'
        : 'Agenda';

  // Ultra-slim single-row bar when there are no events (gives maximum space to Functions)
  if (compact && !loading && !hasError && preview.mode === 'empty') {
    return (
      <motion.section
        aria-label="Prévia da agenda"
        initial={false}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16, ease: SISCOM_EASE }}
        className={`w-full rounded-xl siscom-home-panel px-3.5 py-2 flex items-center justify-between gap-2 ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0 text-xs">
          <h2 className="font-display font-semibold text-[#EEF3F0] whitespace-nowrap">
            {headerTitle}
          </h2>
          <span aria-hidden="true" className="text-[#7E8F86]">
            ·
          </span>
          <span className="text-[#9AA8A0] truncate">
            Nenhuma atividade prevista
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenAgenda}
          className="group inline-flex items-center gap-1 px-2 -mr-1 min-h-[34px] text-xs font-medium text-[#E7C580] hover:text-[#FAF0D7] hover:bg-white/[0.05] transition-colors whitespace-nowrap shrink-0 cursor-pointer rounded-lg"
        >
          <span>Acessar agenda</span>
          <ArrowRight
            className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </button>
      </motion.section>
    );
  }

  // Adaptive max-height: sleek when 1-2 items, gently taller with smooth scroll when busy
  const listMaxHeightClass = spacious
    ? ''
    : density === 'busy'
      ? 'max-h-[144px] sm:max-h-[168px] lg:max-h-[188px]'
      : 'max-h-[96px] sm:max-h-[112px]';

  return (
    <motion.section
      aria-label="Prévia da agenda"
      initial={false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: SISCOM_EASE }}
      className={`w-full rounded-xl sm:rounded-2xl transition-all duration-200 ${
        spacious
          ? 'siscom-home-panel px-6 py-5'
          : compact
            ? 'siscom-home-panel px-3 sm:px-4 py-2 sm:py-2.5'
            : 'metal-surface border border-[#C29B56]/22 px-4 sm:px-5 py-4'
      } flex flex-col justify-start ${className}`}
    >
      <div
        className={`flex items-center justify-between gap-2 border-b border-white/[0.07] ${
          spacious ? 'pb-3.5' : 'pb-1.5'
        }`}
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <h2
            className={`font-display font-semibold text-[#EEF3F0] tracking-[-0.01em] whitespace-nowrap ${
              spacious ? 'text-[17px]' : 'text-[12.5px] sm:text-[13px]'
            }`}
          >
            {headerTitle}
          </h2>
          {preview.mode === 'today' && (
            <span
              className={`font-mono text-[#9AA8A0] tabular-nums whitespace-nowrap inline-flex items-baseline gap-1 ${
                spacious ? 'text-xs' : 'text-[11px]'
              }`}
            >
              <span aria-hidden="true">·</span>
              <span>{preview.todayLabel}</span>
              {preview.totalCount > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <SiscomRollingNumber value={preview.totalCount} />
                </>
              )}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenAgenda}
          className={`group inline-flex items-center gap-1 px-2 -mr-1 font-medium text-[#E7C580] hover:text-[#FAF0D7] hover:bg-white/[0.05] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A961]/60 rounded-lg ${
            spacious ? 'min-h-[40px] text-sm' : 'min-h-[30px] text-[11.5px] sm:text-xs'
          }`}
        >
          <span>Acessar agenda</span>
          <ArrowRight
            className={`${spacious ? 'w-4 h-4' : 'w-3.5 h-3.5'} transition-transform duration-150 group-hover:translate-x-0.5`}
            aria-hidden="true"
          />
        </button>
      </div>

      <ElasticScrollContainer
        className={`${spacious ? 'pt-3.5' : 'pt-1.5'} ${listMaxHeightClass} ${
          spacious ? '' : 'overflow-y-auto'
        }`}
      >
        <SiscomLoadReveal
          loading={loading}
          skeleton={
            <div
              className="space-y-2 py-1"
              aria-busy="true"
              aria-label="Carregando prévia da agenda"
            >
              <div className="flex items-center gap-3">
                <div className="h-3 w-12 rounded siscom-shimmer shrink-0" />
                <div className="h-3 flex-1 max-w-[240px] rounded siscom-shimmer" />
              </div>
              {spacious && (
                <div className="flex items-center gap-3">
                  <div className="h-3 w-14 rounded siscom-shimmer shrink-0" />
                  <div className="h-3 flex-1 max-w-[190px] rounded siscom-shimmer" />
                </div>
              )}
            </div>
          }
        >
        {hasError ? (
          <p className={spacious ? 'text-sm text-[#B8B3A6]' : 'text-xs text-[#B8B3A6]'}>
            Não foi possível carregar a prévia da agenda.
          </p>
        ) : (
          <ul
            className={
              compact && density === 'busy'
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-x-5 divide-y lg:divide-y-0 divide-white/[0.06]'
                : 'divide-y divide-white/[0.06]'
            }
          >
            {preview.items.map(({ event, start }) => {
              const timeLabel = event.allDay
                ? 'Dia todo'
                : preview.mode === 'today' && start < preview.todayStart
                  ? 'Agora'
                  : formatTimeShort(start);
              const dateTimeLabel =
                preview.mode === 'upcoming'
                  ? `${formatRelativeUpcomingDate(start, preview.now)} · ${timeLabel}`
                  : timeLabel;

              const detailParts: string[] = [];
              if (event.location?.trim()) {
                detailParts.push(event.location.trim());
              }

              if (spacious) {
                return (
                  <li key={event.id} className="py-1 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setViewingEventId(event.id)}
                      className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-white/[0.05] active:bg-white/[0.07] transition-colors cursor-pointer space-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A961]/55"
                    >
                      <p className="text-[16px] font-semibold text-[#F1F5F2] leading-snug line-clamp-2">
                        {event.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px]">
                        <span className="font-mono tabular-nums text-[#E7C580] font-medium whitespace-nowrap">
                          {dateTimeLabel}
                        </span>
                        {detailParts.length > 0 && (
                          <>
                            <span aria-hidden="true" className="text-[#7E7A70]">
                              ·
                            </span>
                            <span className="text-[#C4CFC8] truncate">
                              {detailParts.join(' · ')}
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  </li>
                );
              }

              if (compact) {
                return (
                  <li key={event.id} className="py-0.5 first:pt-0 last:pb-0 min-w-0">
                    <button
                      type="button"
                      onClick={() => setViewingEventId(event.id)}
                      className="w-full text-left px-1.5 py-1 rounded-lg hover:bg-white/[0.05] active:bg-white/[0.07] transition-colors cursor-pointer flex items-baseline gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A961]/55"
                    >
                      <span className="font-mono tabular-nums text-[11px] font-medium text-[#DFBC75] whitespace-nowrap shrink-0 min-w-[42px]">
                        {dateTimeLabel}
                      </span>
                      <span className="text-[12px] sm:text-[12.5px] font-medium text-[#E8EEEA] leading-snug truncate flex-1 min-w-0">
                        {event.title}
                      </span>
                      {detailParts.length > 0 && (
                        <span className="hidden sm:inline text-[11px] text-[#94A59C] truncate max-w-[180px] shrink-0">
                          · {detailParts.join(' · ')}
                        </span>
                      )}
                    </button>
                  </li>
                );
              }

              return (
                <li key={event.id} className="py-0.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => setViewingEventId(event.id)}
                    className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-white/[0.05] active:bg-white/[0.07] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C9A961]/55"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-[#E8E4D8] truncate">
                        {event.title}
                      </p>
                      {detailParts.length > 0 && (
                        <p className="text-xs text-[#B8B3A6] truncate mt-0.5">
                          {detailParts.join(' · ')}
                        </p>
                      )}
                    </div>

                    <span className="text-xs font-mono tabular-nums text-[#DFBC75] whitespace-nowrap shrink-0">
                      {dateTimeLabel}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {!loading && !hasError && preview.extraCount > 0 && (
          <p className="text-[11px] pt-1.5 mt-1 text-[#A4B3AA] tabular-nums border-t border-white/[0.06]">
            +{preview.extraCount}{' '}
            {preview.extraCount === 1 ? 'atividade hoje' : 'atividades hoje'}
          </p>
        )}
        </SiscomLoadReveal>
      </ElasticScrollContainer>

      <AgendaEventDetailModal
        event={viewingEvent}
        onClose={() => setViewingEventId(null)}
        onOpenAgenda={() => {
          setViewingEventId(null);
          onOpenAgenda();
        }}
        onPreviewAttachment={(att) => setPreviewAttachment(att)}
      />

      <AgendaAttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </motion.section>
  );
};
