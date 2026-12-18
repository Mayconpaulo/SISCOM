import React, { useMemo } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  Clock,
  Cloud,
  CloudOff,
  CloudUpload,
  ExternalLink,
  FileText,
  Layers,
  MapPin,
  Paperclip,
  Pencil,
  RefreshCw,
  Repeat,
  Trash2,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import {
  SiscomActionMenu,
  type SiscomActionMenuItem,
  SiscomCopyButton,
  SiscomModal,
} from '../../shared/ui';
import { isSiscomAttachmentUrl } from './agendaAttachments';
import { ScopeBadge } from './AgendaEventModal';
import {
  AGENDA_CATEGORY_MAP,
  AGENDA_STATUS_LABELS,
  type AgendaEvent,
  type GoogleEventAttachment,
  RECURRENCE_OPTIONS,
  REMINDER_OPTIONS,
  formatLocalDateKey,
  formatTimeShort,
  getEffectiveComsocScope,
  getGoogleColorHex,
  parseAttachmentsJson,
  parseAttendeesJson,
  parseEventDate,
  parseRemindersJson,
} from './agendaTypes';

export interface AgendaEventDetailModalProps {
  event: AgendaEvent | null;
  linkedCalendarSummary?: string;
  canSyncGoogle?: boolean;
  onClose: () => void;
  onEdit?: (ev: AgendaEvent) => void;
  onDelete?: (ev: AgendaEvent) => void;
  onToggleScope?: (ev: AgendaEvent) => void;
  onSyncGoogle?: (ev: AgendaEvent) => void;
  onPreviewAttachment?: (att: GoogleEventAttachment) => void;
  onOpenAgenda?: () => void;
}

function capitalizeFirst(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

function formatLongDate(date: Date): string {
  return capitalizeFirst(
    date.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  );
}

function formatShortDate(date: Date): string {
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function formatDurationLabel(start: Date, end: Date): string | null {
  const diffMin = Math.round((end.getTime() - start.getTime()) / 60000);
  if (diffMin <= 0) return null;
  const hours = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}min`;
  if (hours > 0) return `${hours}h`;
  return `${mins}min`;
}

function formatReminderLabel(minutes: number): string {
  const exact = REMINDER_OPTIONS.find((opt) => opt.value === minutes);
  if (exact) return exact.label;
  if (minutes < 60) return `${minutes} min antes`;
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return `${days} dia${days === 1 ? '' : 's'} antes`;
  }
  const hours = Math.round(minutes / 60);
  return `${hours}h antes`;
}

function formatRecurrenceLabel(rule?: string): string | null {
  if (!rule) return null;
  const exact = RECURRENCE_OPTIONS.find((opt) => opt.value === rule);
  if (exact && exact.value) return exact.label;
  if (/FREQ=YEARLY/i.test(rule)) return 'Anualmente';
  if (/FREQ=MONTHLY/i.test(rule)) return 'Mensalmente';
  if (/FREQ=WEEKLY/i.test(rule)) return 'Semanalmente';
  if (/FREQ=DAILY/i.test(rule)) return 'Diariamente';
  return 'Evento recorrente';
}

function attendeeStatusLabel(status?: string): string | null {
  if (status === 'accepted') return 'Confirmado';
  if (status === 'declined') return 'Recusado';
  if (status === 'tentative') return 'Talvez';
  if (status === 'needsAction') return 'Pendente';
  return null;
}

export const AgendaEventDetailModal: React.FC<AgendaEventDetailModalProps> = ({
  event,
  linkedCalendarSummary,
  canSyncGoogle = false,
  onClose,
  onEdit,
  onDelete,
  onToggleScope,
  onSyncGoogle,
  onPreviewAttachment,
  onOpenAgenda,
}) => {
  const parsed = useMemo(() => {
    if (!event) return null;
    const start = parseEventDate(event.startAt, event.allDay, false);
    const end = parseEventDate(event.endAt || event.startAt, event.allDay, true);
    const sameDay = formatLocalDateKey(start) === formatLocalDateKey(end);
    const duration = event.allDay ? null : formatDurationLabel(start, end);
    const attendees = parseAttendeesJson(event.attendeesJson);
    const attachments = parseAttachmentsJson(event.attachmentsJson);
    const reminders = parseRemindersJson(event.remindersJson, event.reminderMinutes);
    const scope = getEffectiveComsocScope(event);
    const categoryMeta = AGENDA_CATEGORY_MAP[event.category] || AGENDA_CATEGORY_MAP.outros;
    const googleColorHex = getGoogleColorHex(event.colorId);
    const recurrenceLabel = formatRecurrenceLabel(event.recurrenceRule);

    return {
      start,
      end,
      sameDay,
      duration,
      attendees,
      attachments,
      reminders,
      scope,
      categoryMeta,
      googleColorHex,
      recurrenceLabel,
    };
  }, [event]);

  const copySummaryText = () => {
    if (!event || !parsed) return '';
    const dateLine = parsed.sameDay
      ? `${formatShortDate(parsed.start)} · ${
          event.allDay
            ? 'Dia inteiro'
            : `${formatTimeShort(parsed.start)} – ${formatTimeShort(parsed.end)}`
        }`
      : event.allDay
        ? `${formatShortDate(parsed.start)} a ${formatShortDate(parsed.end)} (Dia inteiro)`
        : `${formatShortDate(parsed.start)} ${formatTimeShort(parsed.start)} – ${formatShortDate(parsed.end)} ${formatTimeShort(parsed.end)}`;

    const parts = [
      event.title,
      `Data/Horário: ${dateLine}`,
      event.location ? `Local: ${event.location}` : '',
      event.responsibles ? `Responsáveis: ${event.responsibles}` : '',
      event.description?.trim() ? `Observações:\n${event.description.trim()}` : '',
    ].filter(Boolean);
    return parts.join('\n');
  };

  const actionMenuItems: SiscomActionMenuItem[] =
    event && parsed
      ? [
          ...(onToggleScope
            ? [
                {
                  id: 'scope',
                  label: parsed.scope === 'comsoc' ? 'Mover para Só Geral' : 'Incluir no COMSOC',
                  icon: <Layers className="w-3.5 h-3.5 text-[#E5C17B]" />,
                  onSelect: () => onToggleScope(event),
                },
              ]
            : []),
          ...(canSyncGoogle && onSyncGoogle
            ? [
                {
                  id: 'sync',
                  label:
                    event.syncStatus === 'synced' ? 'Atualizar no Google' : 'Enviar ao Google',
                  icon: <RefreshCw className="w-3.5 h-3.5" />,
                  tone: 'accent' as const,
                  onSelect: () => onSyncGoogle(event),
                },
              ]
            : []),
          ...(event.googleHtmlLink
            ? [
                {
                  id: 'google-link',
                  label: 'Abrir no Google Calendar',
                  icon: <ExternalLink className="w-3.5 h-3.5" />,
                  href: event.googleHtmlLink,
                },
              ]
            : []),
          ...(onDelete
            ? [
                {
                  id: 'delete',
                  label: 'Excluir atividade',
                  icon: <Trash2 className="w-3.5 h-3.5" />,
                  tone: 'danger' as const,
                  dividerBefore: true,
                  onSelect: () => {
                    onClose();
                    onDelete(event);
                  },
                },
              ]
            : []),
        ]
      : [];

  return (
    <SiscomModal
      open={Boolean(event && parsed)}
      onClose={onClose}
      maxWidthClass="max-w-xl"
      zIndexClass="z-[60]"
      panelClassName="!p-0 overflow-hidden"
    >
      {event && parsed && (
        <div className="flex flex-col max-h-[86dvh]">
          {/* Top Accent Strip */}
          <div
            aria-hidden="true"
            className="h-1.5 w-full shrink-0"
            style={{
              background: parsed.googleColorHex
                ? `linear-gradient(90deg, ${parsed.googleColorHex}, rgba(229, 193, 123, 0.72))`
                : 'linear-gradient(90deg, #2D5A43, #C9A961)',
            }}
          />

          {/* Header: Badges + Title + Close */}
          <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-white/[0.09] space-y-2.5 shrink-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <ScopeBadge scope={parsed.scope} />

                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${parsed.categoryMeta.chipClass}`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${parsed.categoryMeta.dotClass}`}
                    style={
                      parsed.googleColorHex ? { backgroundColor: parsed.googleColorHex } : undefined
                    }
                  />
                  <span>{parsed.categoryMeta.shortLabel}</span>
                </span>

                {event.status !== 'agendado' && (
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                      event.status === 'realizado'
                        ? 'bg-[#2D5A43]/30 text-[#A7E0BE] border-[#83B499]/40'
                        : 'bg-red-950/50 text-red-200 border-red-400/35'
                    }`}
                  >
                    {AGENDA_STATUS_LABELS[event.status]}
                  </span>
                )}

                {event.pendingGoogleSync ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F4DDA6] pl-0.5">
                    <CloudUpload className="w-3.5 h-3.5 text-[#E5C17B]" />
                    <span>Aguardando envio</span>
                  </span>
                ) : event.syncStatus === 'synced' ? (
                  <span
                    title={`Sincronizado com ${event.googleCalendarSummary || linkedCalendarSummary || 'Google Calendar'}`}
                    className="inline-flex items-center gap-1 text-[11px] text-[#C8B88C] pl-0.5"
                  >
                    <Cloud className="w-3.5 h-3.5 text-[#C9A961]" />
                    <span>Sincronizado</span>
                  </span>
                ) : event.syncStatus === 'error' ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-300 pl-0.5">
                    <CloudOff className="w-3.5 h-3.5" />
                    <span>Erro de sync</span>
                  </span>
                ) : null}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar detalhes do evento"
                className="min-h-[38px] min-w-[38px] -mt-1 -mr-1 inline-flex items-center justify-center rounded-xl text-[#98A9A0] hover:text-[#EDF2EE] hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
              >
                <span aria-hidden="true" className="text-lg leading-none">
                  ×
                </span>
              </button>
            </div>

            <h2 className="font-display text-lg sm:text-[21px] font-bold text-[#FAF2DE] leading-snug tracking-[-0.015em] break-words">
              {event.title}
            </h2>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
            {/* Date & Time Highlight Panel */}
            <div className="rounded-xl border border-[#C9A961]/26 bg-[#131C17]/75 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg siscom-icon-vessel flex items-center justify-center text-[#E5C17B] shrink-0 mt-0.5">
                    <CalendarIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    {parsed.sameDay ? (
                      <p className="text-xs sm:text-[13.5px] font-semibold text-[#EEF4F0]">
                        {formatLongDate(parsed.start)}
                      </p>
                    ) : (
                      <p className="text-xs sm:text-[13.5px] font-semibold text-[#EEF4F0]">
                        {formatShortDate(parsed.start)} até {formatShortDate(parsed.end)}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums text-[#F4DDA6]">
                        <Clock className="w-3.5 h-3.5 text-[#DFBC75] shrink-0" />
                        {event.allDay
                          ? 'Dia inteiro'
                          : parsed.sameDay
                            ? `${formatTimeShort(parsed.start)} – ${formatTimeShort(parsed.end)}`
                            : `${formatTimeShort(parsed.start)} (${formatShortDate(parsed.start)}) → ${formatTimeShort(parsed.end)} (${formatShortDate(parsed.end)})`}
                      </span>

                      {parsed.duration && (
                        <span className="px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.1] text-[10.5px] font-mono text-[#B7C7BE] tabular-nums">
                          {parsed.duration}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {(parsed.recurrenceLabel || parsed.reminders.length > 0) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-white/[0.08] text-[11.5px] text-[#B8C7BE]">
                  {parsed.recurrenceLabel && (
                    <span className="inline-flex items-center gap-1.5">
                      <Repeat className="w-3.5 h-3.5 text-[#DFBC75] shrink-0" />
                      <span>{parsed.recurrenceLabel}</span>
                    </span>
                  )}
                  {parsed.reminders.length > 0 && (
                    <span className="inline-flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-[#83B499] shrink-0" />
                      <span>
                        Lembrete:{' '}
                        {parsed.reminders.map((r) => formatReminderLabel(r.minutes)).join(', ')}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Location, Video Meet & Responsibles */}
            {(event.location?.trim() || event.meetLink?.trim() || event.responsibles?.trim()) && (
              <div className="rounded-xl border border-white/[0.09] bg-black/24 p-3.5 space-y-2.5">
                {event.location?.trim() && (
                  <div className="flex items-start gap-2.5 text-xs sm:text-[13px]">
                    <MapPin className="w-4 h-4 text-[#DFBC75] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10.5px] uppercase tracking-wider text-[#8FA197]">
                        Local
                      </span>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#EEF4F0] hover:text-[#F4DDA6] transition-colors break-words"
                        title="Abrir no Google Maps"
                      >
                        <span>{event.location}</span>
                        <ExternalLink className="w-3 h-3 text-[#C9A961] shrink-0" />
                      </a>
                    </div>
                  </div>
                )}

                {event.responsibles?.trim() && (
                  <div className="flex items-start gap-2.5 text-xs sm:text-[13px]">
                    <UserCheck className="w-4 h-4 text-[#83B499] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10.5px] uppercase tracking-wider text-[#8FA197]">
                        Responsáveis
                      </span>
                      <p className="text-[#E5EEE9] break-words">{event.responsibles}</p>
                    </div>
                  </div>
                )}

                {event.meetLink?.trim() && (
                  <div className="flex items-start gap-2.5 text-xs sm:text-[13px]">
                    <Video className="w-4 h-4 text-[#93B7D8] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="block text-[10.5px] uppercase tracking-wider text-[#8FA197]">
                        Videochamada
                      </span>
                      <a
                        href={event.meetLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#9CC4E8] hover:text-[#CFE5FA] hover:underline break-all"
                      >
                        <span>Entrar no Google Meet</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Observations / Notes */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#C8B894]">
                <FileText className="w-3.5 h-3.5 text-[#DFBC75]" />
                <span>Observações e detalhes</span>
              </div>
              <div className="rounded-xl border border-white/[0.1] bg-[#0B120E]/78 px-3.5 py-3">
                {event.description?.trim() ? (
                  <p className="text-xs sm:text-[13.5px] text-[#E4ECE7] whitespace-pre-wrap leading-relaxed break-words">
                    {event.description.trim()}
                  </p>
                ) : (
                  <p className="text-xs italic text-[#7E9086]">
                    Nenhuma observação anotada para este evento.
                  </p>
                )}
              </div>
            </div>

            {/* Guests / Attendees */}
            {parsed.attendees.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#C8B894]">
                  <Users className="w-3.5 h-3.5 text-[#DFBC75]" />
                  <span>
                    Convidados ({parsed.attendees.length})
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {parsed.attendees.map((att) => {
                    const statusText = attendeeStatusLabel(att.responseStatus);
                    return (
                      <span
                        key={att.email}
                        title={statusText ? `${att.email} · ${statusText}` : att.email}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.035] px-2.5 py-1 text-[11.5px] text-[#DCE6E0] max-w-full"
                      >
                        <span className="truncate max-w-[210px]">
                          {att.displayName || att.email}
                        </span>
                        {statusText && (
                          <span className="text-[10px] text-[#98A89F] shrink-0">
                            · {statusText}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Attachments */}
            {parsed.attachments.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#C8B894]">
                  <Paperclip className="w-3.5 h-3.5 text-[#DFBC75]" />
                  <span>Anexos ({parsed.attachments.length})</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {parsed.attachments.map((att, idx) =>
                    isSiscomAttachmentUrl(att.fileUrl) && onPreviewAttachment ? (
                      <button
                        key={`${att.fileUrl}-${idx}`}
                        type="button"
                        onClick={() => onPreviewAttachment(att)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B100E] px-2.5 py-1.5 text-xs text-[#D5E1DA] hover:border-[#C29B56]/50 hover:text-[#F4E6C4] transition-colors max-w-[260px] cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-[#C8A461] shrink-0" />
                        <span className="truncate">{att.title}</span>
                      </button>
                    ) : (
                      <a
                        key={`${att.fileUrl}-${idx}`}
                        href={att.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0B100E] px-2.5 py-1.5 text-xs text-[#D5E1DA] hover:border-[#C29B56]/50 hover:text-[#F4E6C4] transition-colors max-w-[260px]"
                      >
                        <Paperclip className="w-3.5 h-3.5 text-[#C8A461] shrink-0" />
                        <span className="truncate">{att.title}</span>
                        <ExternalLink className="w-3 h-3 opacity-70 shrink-0" />
                      </a>
                    )
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer: Author Metadata + Consultation / Edit Actions */}
          <div className="px-4 sm:px-6 py-3 border-t border-white/[0.09] bg-black/25 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="text-[11px] text-[#889990] min-w-0 truncate">
              <span>Registrado por {event.createdByName}</span>
              {event.updatedByName && event.updatedByName !== event.createdByName && (
                <span> · Editado por {event.updatedByName}</span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              <SiscomCopyButton
                text={copySummaryText}
                label="Copiar"
                copiedLabel="Copiado"
                title="Copiar dados do evento"
              />

              {onOpenAgenda && !onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAgenda();
                  }}
                  className="siscom-btn siscom-btn-gold siscom-btn-sm"
                >
                  <CalendarIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Abrir na Agenda</span>
                </button>
              )}

              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(event);
                  }}
                  className="siscom-btn siscom-btn-gold siscom-btn-sm"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>Editar</span>
                </button>
              )}

              {actionMenuItems.length > 0 && (
                <SiscomActionMenu
                  ariaLabel={`Mais opções para ${event.title}`}
                  items={actionMenuItems}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </SiscomModal>
  );
};
