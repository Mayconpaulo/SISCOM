import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cloud,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  MapPin,
  Paperclip,
  Plus,
  RefreshCw,
  Repeat,
  Trash2,
  Upload,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import {
  SiscomAlert,
  SiscomElasticSwitch,
  SiscomHoldConfirmButton,
  SiscomModal,
  SiscomPulseButton,
  SiscomSpinner,
  nudgeRequiredField,
} from '../../shared/ui';
import {
  FileDropOverlay,
  extractDroppedFiles,
  markDropEventHandled,
  useWindowFileDrop,
} from '../../shared/useWindowFileDrop';
import {
  AgendaCategory,
  AgendaEvent,
  AgendaStatus,
  ComsocScope,
  GOOGLE_EVENT_COLORS,
  GoogleContactSuggestion,
  GoogleEventAttachment,
  GoogleEventAttendee,
  GoogleEventReminder,
  GoogleEventTransparency,
  GoogleEventVisibility,
  GoogleSendUpdates,
  RECURRENCE_OPTIONS,
  formatLocalDateKey,
  formatTimeShort,
  getEffectiveComsocScope,
  parseAttachmentsJson,
  parseAttendeesJson,
  parseEventDate,
} from './agendaTypes';
import { auth } from '../../core/auth/firebase';
import { uploadFileToGoogleDriveForEvent } from './googleCalendarService';
import {
  deleteSiscomAttachment,
  extractSiscomAttachmentId,
  isSiscomAttachmentUrl,
  uploadAgendaAttachmentToFirestore,
} from './agendaAttachments';
import { AgendaAttachmentPreviewModal } from './AgendaAttachmentPreviewModal';

export interface EventFormValues {
  title: string;
  comsocScope: 'comsoc' | 'general';
  category: AgendaCategory;
  status: AgendaStatus;
  colorId: string;
  allDay: boolean;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  recurrenceRule: string;
  location: string;
  createMeet: boolean;
  meetLink: string;
  responsibles: string;
  attendees: GoogleEventAttendee[];
  guestsCanModify: boolean;
  guestsCanInviteOthers: boolean;
  guestsCanSeeOtherGuests: boolean;
  sendUpdates: GoogleSendUpdates;
  description: string;
  attachments: GoogleEventAttachment[];
  reminders: GoogleEventReminder[];
  transparency: GoogleEventTransparency;
  visibility: GoogleEventVisibility;
  syncWithGoogle: boolean;
}

interface AgendaEventModalProps {
  open: boolean;
  editingEvent: AgendaEvent | null;
  defaultDate: Date;
  googleConnected: boolean;
  linkedCalendarLabel: string;
  contactSuggestions: GoogleContactSuggestion[];
  locationSuggestions: string[];
  actor?: { uid: string; username?: string; displayName?: string } | null;
  saving: boolean;
  savedPulse?: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSubmit: (values: EventFormValues) => void;
}

interface RegistrationStepDef {
  id: number;
  stepNum: string;
  short: string;
  title: string;
  subtitle: string;
}

const REGISTRATION_STEPS: readonly RegistrationStepDef[] = [
  {
    id: 0,
    stepNum: '01',
    short: 'Atividade e Data',
    title: 'Atividade, Data e Cor',
    subtitle: 'Defina o nome, o período e a cor de identificação na agenda.',
  },
  {
    id: 1,
    stepNum: '02',
    short: 'Local e Convidados',
    title: 'Localização, Meet e Convidados',
    subtitle: 'Informe onde será a atividade e adicione quem deve ser convidado.',
  },
  {
    id: 2,
    stepNum: '03',
    short: 'Descrição e Anexos',
    title: 'Descrição e Documentos',
    subtitle: 'Acrescente observações, fotos, PDFs ou links úteis.',
  },
];

function buildInitialValues(
  editingEvent: AgendaEvent | null,
  defaultDate: Date
): EventFormValues {
  if (!editingEvent) {
    const dayKey = formatLocalDateKey(defaultDate);
    return {
      title: '',
      comsocScope: 'comsoc',
      category: 'outros',
      status: 'agendado',
      colorId: '',
      allDay: false,
      startDate: dayKey,
      startTime: '09:00',
      endDate: dayKey,
      endTime: '10:30',
      recurrenceRule: '',
      location: '',
      createMeet: false,
      meetLink: '',
      responsibles: '',
      attendees: [],
      guestsCanModify: false,
      guestsCanInviteOthers: true,
      guestsCanSeeOtherGuests: true,
      sendUpdates: 'all',
      description: '',
      attachments: [],
      reminders: [],
      transparency: 'opaque',
      visibility: 'default',
      syncWithGoogle: true,
    };
  }

  const start = parseEventDate(editingEvent.startAt, editingEvent.allDay, false);
  const end = parseEventDate(editingEvent.endAt, editingEvent.allDay, true);
  const scope = getEffectiveComsocScope(editingEvent);

  return {
    title: editingEvent.title,
    comsocScope: scope === 'general' ? 'general' : 'comsoc',
    category: editingEvent.category || 'outros',
    status: editingEvent.status || 'agendado',
    colorId: editingEvent.colorId || '',
    allDay: editingEvent.allDay,
    startDate: editingEvent.allDay
      ? editingEvent.startAt.slice(0, 10)
      : formatLocalDateKey(start),
    startTime: editingEvent.allDay ? '09:00' : formatTimeShort(start),
    endDate: editingEvent.allDay
      ? editingEvent.endAt.slice(0, 10)
      : formatLocalDateKey(end),
    endTime: editingEvent.allDay ? '10:00' : formatTimeShort(end),
    recurrenceRule: editingEvent.recurrenceRule || '',
    location: editingEvent.location,
    createMeet: Boolean(editingEvent.createMeet || editingEvent.meetLink),
    meetLink: editingEvent.meetLink || '',
    responsibles: '',
    attendees: parseAttendeesJson(editingEvent.attendeesJson),
    guestsCanModify: false,
    guestsCanInviteOthers: true,
    guestsCanSeeOtherGuests: true,
    sendUpdates: 'all',
    description: editingEvent.description,
    attachments: parseAttachmentsJson(editingEvent.attachmentsJson),
    reminders: [],
    transparency: 'opaque',
    visibility: 'default',
    syncWithGoogle: true,
  };
}

export const AgendaEventModal: React.FC<AgendaEventModalProps> = ({
  open,
  editingEvent,
  defaultDate,
  googleConnected,
  linkedCalendarLabel,
  contactSuggestions,
  locationSuggestions,
  actor,
  saving,
  savedPulse = false,
  errorMsg,
  onClose,
  onSubmit,
}) => {
  const [form, setForm] = useState<EventFormValues>(() =>
    buildInitialValues(editingEvent, defaultDate)
  );
  const [step, setStep] = useState(0);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Guest autocomplete input state
  const [guestQuery, setGuestQuery] = useState('');
  const [showGuestDropdown, setShowGuestDropdown] = useState(false);

  // Location suggestions dropdown
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false);

  // Attachments upload & manual link state
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [dragOverAttachment, setDragOverAttachment] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<GoogleEventAttachment | null>(null);
  const [manualLinkTitle, setManualLinkTitle] = useState('');
  const [manualLinkUrl, setManualLinkUrl] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sessionUploadedIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setForm(buildInitialValues(editingEvent, defaultDate));
      setStep(0);
      setValidationError(null);
      setGuestQuery('');
      setShowGuestDropdown(false);
      setShowLocationSuggestions(false);
      setUploadError(null);
      setUploadNotice(null);
      setDragOverAttachment(false);
      setPreviewAttachment(null);
      setManualLinkTitle('');
      setManualLinkUrl('');
      sessionUploadedIdsRef.current = new Set();
    }
  }, [open, editingEvent, defaultDate]);

  const filteredContacts = useMemo(() => {
    const existingEmails = new Set(form.attendees.map((a) => a.email.toLowerCase()));
    const q = guestQuery.trim().toLowerCase();
    return contactSuggestions
      .filter((c) => !existingEmails.has(c.email.toLowerCase()))
      .filter((c) => {
        if (!q) return true;
        return (
          c.displayName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [contactSuggestions, form.attendees, guestQuery]);

  const filteredLocations = useMemo(() => {
    const q = form.location.trim().toLowerCase();
    return locationSuggestions
      .filter((loc) => (!q ? true : loc.toLowerCase().includes(q)))
      .filter((loc) => loc.toLowerCase() !== q)
      .slice(0, 6);
  }, [locationSuggestions, form.location]);

  const addAttendee = (emailRaw: string, displayName?: string) => {
    const email = emailRaw.trim().toLowerCase();
    if (!email || !email.includes('@')) return;
    if (form.attendees.some((a) => a.email.toLowerCase() === email)) {
      setGuestQuery('');
      return;
    }
    setForm((p) => ({
      ...p,
      attendees: [...p.attendees, { email, displayName: displayName || undefined, optional: false }],
    }));
    setGuestQuery('');
    setShowGuestDropdown(false);
  };

  const removeAttendee = (email: string) => {
    setForm((p) => ({
      ...p,
      attendees: p.attendees.filter((a) => a.email !== email),
    }));
  };

  const toggleAttendeeOptional = (email: string) => {
    setForm((p) => ({
      ...p,
      attendees: p.attendees.map((a) =>
        a.email === email ? { ...a, optional: !a.optional } : a
      ),
    }));
  };

  const processSelectedAttachmentFiles = async (fileList: File[]) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    setUploadNotice(null);
    setUploadingDrive(true);
    try {
      const resolvedActor = actor?.uid
        ? actor
        : auth.currentUser?.uid
          ? {
              uid: auth.currentUser.uid,
              displayName: auth.currentUser.displayName || auth.currentUser.email || 'Usuário',
            }
          : null;

      const uploaded: GoogleEventAttachment[] = [];
      let driveFallbackReason: string | null = null;
      const attendeeEmails = form.attendees.map((a) => a.email);

      for (const file of fileList) {
        let att: GoogleEventAttachment | null = null;

        if (googleConnected) {
          try {
            att = await uploadFileToGoogleDriveForEvent(file, {
              calendarId: linkedCalendarLabel.includes('@') ? linkedCalendarLabel : undefined,
              attendeeEmails,
            });
          } catch (driveErr) {
            driveFallbackReason =
              driveErr instanceof Error ? driveErr.message : 'erro no Google Drive';
            if (resolvedActor) {
              att = await uploadAgendaAttachmentToFirestore(file, resolvedActor);
              if (att.fileId) sessionUploadedIdsRef.current.add(att.fileId);
            } else {
              throw driveErr;
            }
          }
        } else {
          if (!resolvedActor) {
            throw new Error('Faça login no SISCOM para enviar anexos.');
          }
          att = await uploadAgendaAttachmentToFirestore(file, resolvedActor);
          if (att.fileId) sessionUploadedIdsRef.current.add(att.fileId);
        }

        if (att) {
          uploaded.push(att);
        }
      }

      if (driveFallbackReason) {
        setUploadNotice(
          `Anexo salvo no SISCOM, mas não foi possível enviar agora ao Google Drive (${driveFallbackReason}). Ele será enviado ao Google Calendar assim que a permissão do Drive estiver ativa na sincronização.`
        );
      } else if (!googleConnected && uploaded.length > 0) {
        setUploadNotice(
          'Anexo salvo no SISCOM. Ao sincronizar com o Google, ele será enviado automaticamente ao Google Drive e anexado ao evento na Agenda Google.'
        );
      }

      setForm((p) => ({
        ...p,
        attachments: [...p.attachments, ...uploaded],
      }));
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Falha ao enviar o arquivo.'
      );
    } finally {
      setUploadingDrive(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDriveFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    await processSelectedAttachmentFiles(files);
  };

  const { isDraggingFiles } = useWindowFileDrop({
    enabled: open && !uploadingDrive && !previewAttachment,
    priority: 100,
    onDropFiles: (files) => {
      if (files.length === 0) return;
      setStep(2);
      void processSelectedAttachmentFiles(files);
    },
  });

  const handleRemoveAttachment = (idx: number, att: GoogleEventAttachment) => {
    setForm((p) => ({
      ...p,
      attachments: p.attachments.filter((_, i) => i !== idx),
    }));
    const siscomId = extractSiscomAttachmentId(att.fileUrl);
    if (siscomId && sessionUploadedIdsRef.current.has(siscomId)) {
      sessionUploadedIdsRef.current.delete(siscomId);
      void deleteSiscomAttachment(siscomId);
    }
  };

  const handleAddManualLink = () => {
    const url = manualLinkUrl.trim();
    if (!url) return;
    const normalizedUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    const title = manualLinkTitle.trim() || 'Anexo / Documento';
    setForm((p) => ({
      ...p,
      attachments: [...p.attachments, { title, fileUrl: normalizedUrl }],
    }));
    setManualLinkTitle('');
    setManualLinkUrl('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (!form.title.trim()) {
      setStep(0);
      setValidationError('Informe o título da atividade.');
      window.requestAnimationFrame(() => nudgeRequiredField('#agenda-title'));
      return;
    }

    if (!form.startDate || !form.endDate) {
      setStep(0);
      setValidationError('Informe as datas de início e término.');
      window.requestAnimationFrame(() =>
        nudgeRequiredField(!form.startDate ? '#agenda-start-date' : '#agenda-end-date')
      );
      return;
    }

    if (form.allDay) {
      if (form.endDate < form.startDate) {
        setStep(0);
        setValidationError('A data de término não pode ser anterior à data de início.');
        window.requestAnimationFrame(() => nudgeRequiredField('#agenda-end-date'));
        return;
      }
    } else {
      const startIso = new Date(`${form.startDate}T${form.startTime}:00`);
      const endIso = new Date(`${form.endDate}T${form.endTime}:00`);
      if (Number.isNaN(startIso.getTime()) || Number.isNaN(endIso.getTime())) {
        setStep(0);
        setValidationError('Horário informado é inválido.');
        window.requestAnimationFrame(() => nudgeRequiredField('#agenda-start-time'));
        return;
      }
      if (endIso <= startIso) {
        setStep(0);
        setValidationError('O horário de término deve ser posterior ao início.');
        window.requestAnimationFrame(() => nudgeRequiredField('#agenda-end-time'));
        return;
      }
    }

    // Enforce standard defaults and mandatory Google Calendar sync on every submit
    onSubmit({
      ...form,
      responsibles: '',
      guestsCanModify: false,
      guestsCanInviteOthers: true,
      guestsCanSeeOtherGuests: true,
      sendUpdates: 'all',
      reminders: [],
      transparency: 'opaque',
      visibility: 'default',
      syncWithGoogle: true,
    });
  };

  const currentStep = REGISTRATION_STEPS[step];
  const selectedColorMeta = GOOGLE_EVENT_COLORS.find((c) => c.id === form.colorId);

  const getStepBadge = (idx: number): string | null => {
    if (idx === 1 && form.attendees.length > 0) return String(form.attendees.length);
    if (idx === 2 && form.attachments.length > 0) return String(form.attachments.length);
    return null;
  };

  const isStepFilled = (idx: number): boolean => {
    switch (idx) {
      case 0:
        return Boolean(form.title.trim() && form.startDate && form.endDate);
      case 1:
        return Boolean(
          form.location.trim() || form.createMeet || form.meetLink || form.attendees.length > 0
        );
      case 2:
        return Boolean(form.description.trim() || form.attachments.length > 0);
      default:
        return false;
    }
  };

  return (
    <>
      <SiscomModal
        open={open}
        onClose={saving ? undefined : onClose}
        dismissible={!saving}
        title={editingEvent ? 'Editar atividade' : 'Nova atividade'}
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {(validationError || errorMsg) && (
            <SiscomAlert tone="error" onDismiss={() => setValidationError(null)}>
              {validationError || errorMsg}
            </SiscomAlert>
          )}

          {/* 3-Step Registration Flow Stepper */}
          <div className="grid grid-cols-3 gap-2">
            {REGISTRATION_STEPS.map((item, idx) => {
              const active = idx === step;
              const filled = isStepFilled(idx);
              const countBadge = getStepBadge(idx);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(idx)}
                  className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-[#2D5A43]/90 backdrop-blur-md border-[#83B499]/55 text-white shadow-sm'
                      : filled
                        ? 'bg-[#15211B]/60 backdrop-blur-md border-[#C9A961]/35 text-[#F4E6C4] hover:border-[#C9A961]/60'
                        : 'bg-black/30 backdrop-blur-md border-white/12 text-[#B8B3A6] hover:text-[#E8E4D8] hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                        active
                          ? 'bg-black/25 text-[#F4E6C4]'
                          : filled
                            ? 'bg-[#C9A961]/18 text-[#E5C17B]'
                            : 'bg-white/8 text-[#98A89F]'
                      }`}
                    >
                      {item.stepNum}
                    </span>
                    <span className="text-[11px] sm:text-xs font-medium truncate">
                      {item.short}
                    </span>
                  </div>
                  {countBadge ? (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#C9A961]/25 text-[#F4E6C4] text-[10px] font-mono shrink-0">
                      {countBadge}
                    </span>
                  ) : filled && !active ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E5C17B] shrink-0" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Active Step Card Surface */}
          <div className="rounded-2xl siscom-liquid-subcard !border-[#C9A961]/28 p-4 sm:p-5 min-h-[320px] flex flex-col justify-between">
            <AnimatePresence mode="wait">
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
                className="space-y-4"
              >
                <div className="border-b border-white/8 pb-2.5">
                  <h3 className="font-display text-sm sm:text-base font-semibold text-[#F4E6C4]">
                    {currentStep.title}
                  </h3>
                  <p className="text-[11px] text-[#98A89F] mt-0.5">{currentStep.subtitle}</p>
                </div>

                {/* STEP 1: Atividade, Data, Horário, Repetição e Cor */}
                {step === 0 && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="agenda-title" className="siscom-field-label">
                        Título da atividade *
                      </label>
                      <input
                        id="agenda-title"
                        type="text"
                        required
                        autoFocus={!editingEvent}
                        maxLength={140}
                        value={form.title}
                        onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                        placeholder="Ex.: Formatura do Dia do Soldado, Cobertura fotográfica..."
                        className="siscom-input !min-h-[42px] text-sm"
                      />
                    </div>

                    {/* Date & Time Block */}
                    <div className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E4EAE6]">
                          <Clock className="w-3.5 h-3.5 text-[#E5C17B]" />
                          <span>Data e horário</span>
                        </span>
                        <label className="inline-flex items-center gap-2 text-xs text-[#E4EAE6] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={form.allDay}
                            onChange={(e) => setForm((p) => ({ ...p, allDay: e.target.checked }))}
                            className="h-4 w-4 accent-[#C29B56] cursor-pointer"
                          />
                          <span>Dia inteiro</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label htmlFor="agenda-start-date" className="siscom-field-label">
                              Início *
                            </label>
                            <input
                              id="agenda-start-date"
                              type="date"
                              required
                              value={form.startDate}
                              onChange={(e) => {
                                const nextStart = e.target.value;
                                setForm((p) => ({
                                  ...p,
                                  startDate: nextStart,
                                  endDate: p.endDate < nextStart ? nextStart : p.endDate,
                                }));
                              }}
                              className="siscom-input !min-h-[38px] text-xs"
                            />
                          </div>
                          {!form.allDay && (
                            <div className="space-y-1">
                              <label htmlFor="agenda-start-time" className="siscom-field-label">
                                Hora
                              </label>
                              <input
                                id="agenda-start-time"
                                type="time"
                                value={form.startTime}
                                onChange={(e) =>
                                  setForm((p) => ({ ...p, startTime: e.target.value }))
                                }
                                className="siscom-input !min-h-[38px] text-xs"
                              />
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label htmlFor="agenda-end-date" className="siscom-field-label">
                              Término *
                            </label>
                            <input
                              id="agenda-end-date"
                              type="date"
                              required
                              value={form.endDate}
                              min={form.startDate}
                              onChange={(e) => setForm((p) => ({ ...p, endDate: e.target.value }))}
                              className="siscom-input !min-h-[38px] text-xs"
                            />
                          </div>
                          {!form.allDay && (
                            <div className="space-y-1">
                              <label htmlFor="agenda-end-time" className="siscom-field-label">
                                Hora
                              </label>
                              <input
                                id="agenda-end-time"
                                type="time"
                                value={form.endTime}
                                onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                                className="siscom-input !min-h-[38px] text-xs"
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1 pt-0.5">
                        <label
                          htmlFor="agenda-recurrence"
                          className="siscom-field-label inline-flex items-center gap-1.5"
                        >
                          <Repeat className="w-3.5 h-3.5 text-[#E5C17B]" />
                          <span>Repetição</span>
                        </label>
                        <select
                          id="agenda-recurrence"
                          value={form.recurrenceRule}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, recurrenceRule: e.target.value }))
                          }
                          className="siscom-input !min-h-[38px] text-xs"
                        >
                          {RECURRENCE_OPTIONS.map((opt) => (
                            <option key={opt.value || 'none'} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Google Event Color Palette */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="siscom-field-label">Cor na agenda</span>
                        <span className="text-[11px] font-mono text-[#98A89F]">
                          {selectedColorMeta ? selectedColorMeta.label : 'Padrão'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setForm((p) => ({ ...p, colorId: '' }))}
                          className={`px-2.5 h-8 rounded-lg border text-[11px] transition-all cursor-pointer ${
                            !form.colorId
                              ? 'border-[#E5C17B] bg-[#221D12] text-[#F4E6C4]'
                              : 'border-white/10 bg-black/25 text-[#98A89F] hover:text-[#E4EAE6]'
                          }`}
                        >
                          Padrão
                        </button>
                        {GOOGLE_EVENT_COLORS.map((color) => {
                          const selected = form.colorId === color.id;
                          return (
                            <button
                              key={color.id}
                              type="button"
                              title={color.label}
                              aria-label={`Cor ${color.label}`}
                              onClick={() => setForm((p) => ({ ...p, colorId: color.id }))}
                              className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                                selected
                                  ? 'scale-110 ring-2 ring-[#F4E6C4] ring-offset-2 ring-offset-[#121815]'
                                  : 'opacity-80 hover:opacity-100 hover:scale-105'
                              }`}
                              style={{ backgroundColor: color.hex }}
                            >
                              {selected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* STEP 2: Localização, Google Meet e Convidados */}
                {step === 1 && (
                  <div className="space-y-4">
                    {/* Location */}
                    <div className="space-y-1.5 relative">
                      <label htmlFor="agenda-location" className="siscom-field-label">
                        Localização
                      </label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <MapPin className="w-4 h-4 text-[#C8A461] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="agenda-location"
                            type="text"
                            maxLength={180}
                            value={form.location}
                            onFocus={() => setShowLocationSuggestions(true)}
                            onBlur={() => setTimeout(() => setShowLocationSuggestions(false), 180)}
                            onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                            placeholder="Ex.: Pátio de Formaturas, Auditório do 4º BCom..."
                            className="siscom-input !pl-9 !min-h-[40px] text-xs"
                          />
                        </div>
                        {form.location.trim() && (
                          <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                              form.location.trim()
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Abrir endereço no Google Maps"
                            className="siscom-btn siscom-btn-secondary !min-h-[40px] !px-3 text-xs shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Maps</span>
                          </a>
                        )}
                      </div>

                      {showLocationSuggestions && filteredLocations.length > 0 && (
                        <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-white/14 bg-[#0D1310]/96 backdrop-blur-xl shadow-2xl overflow-hidden divide-y divide-white/[0.06]">
                          {filteredLocations.map((loc) => (
                            <button
                              key={loc}
                              type="button"
                              onMouseDown={() => {
                                setForm((p) => ({ ...p, location: loc }));
                                setShowLocationSuggestions(false);
                              }}
                              className="w-full px-3 py-2 text-left text-xs text-[#E4EAE6] hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5 text-[#C8A461] shrink-0" />
                              <span className="truncate">{loc}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Google Meet Toggle */}
                    <div className="rounded-xl border border-[#93B7D8]/25 bg-[#101A22]/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex items-center gap-2.5 text-xs text-[#E4EAE6] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={form.createMeet}
                          onChange={(e) =>
                            setForm((p) => ({ ...p, createMeet: e.target.checked }))
                          }
                          className="h-4 w-4 accent-[#93B7D8] cursor-pointer"
                        />
                        <Video className="w-4 h-4 text-[#93B7D8] shrink-0" />
                        <span className="font-medium">
                          {form.meetLink
                            ? 'Videoconferência do Google Meet ativa'
                            : 'Adicionar sala do Google Meet'}
                        </span>
                      </label>

                      {form.meetLink && (
                        <a
                          href={form.meetLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#93B7D8] hover:underline"
                        >
                          <span>Abrir Meet</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    {/* Guests ONLY (no checkboxes, no Responsáveis) */}
                    <div className="space-y-2 relative">
                      <label htmlFor="agenda-guest-input" className="siscom-field-label inline-flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-[#E5C17B]" />
                        <span>Convidados</span>
                      </label>

                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <UserPlus className="w-4 h-4 text-[#83B499] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="agenda-guest-input"
                            type="text"
                            value={guestQuery}
                            onFocus={() => setShowGuestDropdown(true)}
                            onBlur={() => setTimeout(() => setShowGuestDropdown(false), 180)}
                            onChange={(e) => {
                              setGuestQuery(e.target.value);
                              setShowGuestDropdown(true);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (guestQuery.includes('@')) {
                                  addAttendee(guestQuery);
                                } else if (filteredContacts.length > 0) {
                                  addAttendee(
                                    filteredContacts[0].email,
                                    filteredContacts[0].displayName
                                  );
                                }
                              }
                            }}
                            placeholder="Digite o e-mail ou busque um contato..."
                            className="siscom-input !pl-9 !min-h-[40px] text-xs"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={!guestQuery.includes('@')}
                          onClick={() => addAttendee(guestQuery)}
                          className="siscom-btn siscom-btn-gold !min-h-[40px] !px-3 text-xs shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Adicionar</span>
                        </button>
                      </div>

                      {showGuestDropdown && filteredContacts.length > 0 && (
                        <div className="absolute left-0 right-0 z-30 rounded-xl border border-white/14 bg-[#0D1310]/96 backdrop-blur-xl shadow-2xl overflow-x-hidden divide-y divide-white/[0.06] max-h-48 overflow-y-auto">
                          {filteredContacts.map((contact) => (
                            <button
                              key={contact.email}
                              type="button"
                              onMouseDown={() => addAttendee(contact.email, contact.displayName)}
                              className="w-full px-3 py-2 text-left hover:bg-white/[0.07] flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-medium text-[#F4E6C4] truncate">
                                  {contact.displayName}
                                </p>
                                <p className="text-[11px] text-[#98A89F] truncate">
                                  {contact.email}
                                </p>
                              </div>
                              <Plus className="w-3.5 h-3.5 text-[#E5C17B] shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Added Guests Chips */}
                      {form.attendees.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {form.attendees.map((att) => (
                            <div
                              key={att.email}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-xs text-[#E4EAE6]"
                            >
                              <span className="truncate max-w-[190px]" title={att.email}>
                                {att.displayName || att.email}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleAttendeeOptional(att.email)}
                                title={
                                  att.optional
                                    ? 'Opcional (clique para tornar obrigatório)'
                                    : 'Obrigatório (clique para tornar opcional)'
                                }
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded cursor-pointer ${
                                  att.optional
                                    ? 'bg-white/10 text-[#98A89F]'
                                    : 'bg-[#2D5A43]/40 text-[#A7D3BA]'
                                }`}
                              >
                                {att.optional ? 'Opcional' : 'Obrig.'}
                              </button>
                              <button
                                type="button"
                                onClick={() => removeAttendee(att.email)}
                                aria-label={`Remover ${att.email}`}
                                className="text-[#98A89F] hover:text-red-300 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#697870]">
                          Nenhum convidado adicionado.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* STEP 3: Descrição e Anexos */}
                {step === 2 && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="agenda-desc" className="siscom-field-label">
                        Descrição
                      </label>
                      <textarea
                        id="agenda-desc"
                        rows={4}
                        maxLength={4000}
                        value={form.description}
                        onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                        placeholder="Detalhes, orientações, uniforme, roteiro ou links da atividade..."
                        className="siscom-input text-xs resize-y"
                      />
                    </div>

                    {/* Attachments Dropzone + Upload */}
                    <div className="space-y-2.5">
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (!dragOverAttachment) setDragOverAttachment(true);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOverAttachment(false);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          markDropEventHandled(e.nativeEvent);
                          setDragOverAttachment(false);
                          const dropped = extractDroppedFiles(e.dataTransfer);
                          if (dropped.length > 0 && !uploadingDrive) {
                            void processSelectedAttachmentFiles(dropped);
                          }
                        }}
                        className={`rounded-xl border border-dashed p-3.5 transition-colors flex flex-wrap items-center justify-between gap-2.5 ${
                          dragOverAttachment
                            ? 'border-[#E5C17B] bg-[#C29B56]/15'
                            : 'border-white/15 bg-black/25 hover:border-[#C29B56]/45'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <Paperclip className="w-4 h-4 text-[#E5C17B] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#F4E6C4]">
                              Anexos (fotos, PDFs ou documentos)
                            </p>
                            <p className="text-[11px] text-[#98A89F]">
                              Arraste arquivos para cá ou clique para enviar.
                            </p>
                          </div>
                        </div>

                        <div>
                          <input
                            ref={fileInputRef}
                            type="file"
                            multiple
                            accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
                            onChange={handleDriveFileSelected}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={uploadingDrive}
                            onClick={() => fileInputRef.current?.click()}
                            className="siscom-btn siscom-btn-gold !min-h-[34px] !px-3 text-[11px]"
                          >
                            {uploadingDrive ? (
                              <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>{uploadingDrive ? 'Enviando...' : 'Enviar arquivo'}</span>
                          </button>
                        </div>
                      </div>

                      {uploadError && (
                        <SiscomAlert tone="error" onDismiss={() => setUploadError(null)}>
                          {uploadError}
                        </SiscomAlert>
                      )}

                      {uploadNotice && (
                        <SiscomAlert tone="warning" onDismiss={() => setUploadNotice(null)}>
                          {uploadNotice}
                        </SiscomAlert>
                      )}

                      {/* Manual Document Link */}
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2">
                        <input
                          type="text"
                          value={manualLinkTitle}
                          onChange={(e) => setManualLinkTitle(e.target.value)}
                          placeholder="Nome do anexo"
                          className="siscom-input !min-h-[36px] text-xs"
                        />
                        <input
                          type="url"
                          value={manualLinkUrl}
                          onChange={(e) => setManualLinkUrl(e.target.value)}
                          placeholder="URL"
                          className="siscom-input !min-h-[36px] text-xs"
                        />
                        <button
                          type="button"
                          disabled={!manualLinkUrl.trim()}
                          onClick={handleAddManualLink}
                          className="siscom-btn siscom-btn-secondary !min-h-[36px] !px-3 text-xs"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Anexar link</span>
                        </button>
                      </div>

                      {/* Attachment Cards */}
                      {form.attachments.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {form.attachments.map((att, idx) => {
                            const isImg = att.mimeType?.startsWith('image/');
                            const isSiscomFile = isSiscomAttachmentUrl(att.fileUrl);
                            const isDriveFile = /^https:\/\/(drive|docs)\.google\.com\//i.test(
                              att.fileUrl || ''
                            );
                            return (
                              <div
                                key={`${att.fileUrl}-${idx}`}
                                className="flex items-center justify-between gap-2 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-2 text-xs"
                              >
                                {isSiscomFile ? (
                                  <button
                                    type="button"
                                    onClick={() => setPreviewAttachment(att)}
                                    className="flex items-center gap-2 min-w-0 text-left text-[#E4EAE6] hover:text-[#F4E6C4] cursor-pointer"
                                  >
                                    {isImg ? (
                                      <ImageIcon className="w-4 h-4 text-[#E5C17B] shrink-0" />
                                    ) : (
                                      <FileText className="w-4 h-4 text-[#83B499] shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <div className="truncate">{att.title}</div>
                                      <div className="text-[10px] text-[#E5C17B]/85 truncate">
                                        SISCOM · irá p/ Google ao sincronizar
                                      </div>
                                    </div>
                                  </button>
                                ) : (
                                  <a
                                    href={att.fileUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="flex items-center gap-2 min-w-0 text-[#E4EAE6] hover:text-[#F4E6C4]"
                                  >
                                    {isImg ? (
                                      <ImageIcon className="w-4 h-4 text-[#E5C17B] shrink-0" />
                                    ) : (
                                      <FileText className="w-4 h-4 text-[#83B499] shrink-0" />
                                    )}
                                    <div className="min-w-0">
                                      <div className="truncate">{att.title}</div>
                                      <div className="text-[10px] text-[#83B499] truncate">
                                        {isDriveFile
                                          ? 'Google Drive · visível na Agenda Google'
                                          : 'Link externo · na descrição do Google'}
                                      </div>
                                    </div>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleRemoveAttachment(idx, att)}
                                  aria-label="Remover anexo"
                                  className="p-1 text-[#98A89F] hover:text-red-300 cursor-pointer shrink-0"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>

            {/* Step Navigation Footer */}
            <div className="flex items-center justify-between gap-2 pt-4 mt-4 border-t border-white/8">
              <button
                type="button"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="siscom-btn siscom-btn-secondary !min-h-[44px] sm:!min-h-[36px] !px-3 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Anterior</span>
              </button>

              <span className="text-[11px] font-mono text-[#98A89F]">
                Etapa {step + 1} de {REGISTRATION_STEPS.length}
              </span>

              {step < REGISTRATION_STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(REGISTRATION_STEPS.length - 1, s + 1))}
                  className="siscom-btn siscom-btn-gold !min-h-[44px] sm:!min-h-[36px] !px-3 text-xs"
                >
                  <span>Próximo</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <span className="w-[88px]" />
              )}
            </div>
          </div>

          {/* Final Submit Bar (always reachable from any step, with Google Sync permanently enabled) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-[#98A89F]">
              <Cloud className="w-3.5 h-3.5 text-[#E5C17B] shrink-0" />
              <span className="truncate max-w-[260px]">
                Sync Google ativo ({linkedCalendarLabel})
              </span>
            </span>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="siscom-btn siscom-btn-secondary text-xs"
              >
                Cancelar
              </button>
              <SiscomPulseButton
                type="submit"
                loading={saving}
                confirmed={savedPulse}
                icon={<Check className="w-3.5 h-3.5" />}
                label={editingEvent ? 'Salvar alterações' : 'Cadastrar atividade'}
                loadingLabel="Salvando..."
                confirmedLabel="Salvo"
                className="siscom-btn siscom-btn-primary text-xs"
              />
            </div>
          </div>
        </form>
      </SiscomModal>

      <AgendaAttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
      <FileDropOverlay
        visible={isDraggingFiles}
        title="Solte a foto ou PDF para anexar ao evento"
        subtitle="Os arquivos serão enviados automaticamente aos anexos desta atividade"
        zIndexClass="z-[95]"
      />
    </>
  );
};

/* ── Mandatory Explicit Confirmation Modal for Google Calendar Mutations ──── */

export interface PendingGoogleConfirmation {
  type: 'update_google' | 'push_google' | 'delete_event' | 'push_queue';
  eventTitle: string;
  calendarSummary: string;
  isSynced: boolean;
  queueCount?: number;
  onConfirm: (alsoDeleteInGoogle: boolean) => Promise<void>;
}

interface GoogleActionConfirmModalProps {
  pending: PendingGoogleConfirmation | null;
  busy: boolean;
  onCancel: () => void;
}

export const GoogleActionConfirmModal: React.FC<GoogleActionConfirmModalProps> = ({
  pending,
  busy,
  onCancel,
}) => {
  const [alsoDeleteInGoogle, setAlsoDeleteInGoogle] = useState(true);

  useEffect(() => {
    setAlsoDeleteInGoogle(true);
  }, [pending]);

  if (!pending) return null;

  const isDelete = pending.type === 'delete_event';
  const title =
    pending.type === 'delete_event'
      ? 'Confirmar exclusão de atividade'
      : pending.type === 'push_queue'
        ? 'Confirmar envio da fila ao Google Calendar'
        : pending.type === 'update_google'
          ? 'Confirmar atualização no Google Calendar'
          : 'Confirmar envio ao Google Calendar';

  return (
    <SiscomModal
      open={Boolean(pending)}
      onClose={busy ? undefined : onCancel}
      dismissible={!busy}
      title={title}
      maxWidthClass="max-w-md"
      zIndexClass="z-[60]"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border border-[#C29B56]/35 bg-[#241E12]/62 backdrop-blur-md p-3.5 text-xs text-[#F0D69A]">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#E5C17B]" />
          <div className="space-y-1.5">
            {pending.type === 'update_google' && (
              <p>
                Esta ação vai <strong>alterar o evento correspondente no Google Calendar</strong>{' '}
                no calendário <strong>“{pending.calendarSummary}”</strong>.
              </p>
            )}
            {pending.type === 'push_google' && (
              <p>
                Esta ação vai <strong>criar um evento no Google Calendar</strong> dentro do
                calendário <strong>“{pending.calendarSummary}”</strong>.
              </p>
            )}
            {pending.type === 'push_queue' && (
              <p>
                Esta ação vai enviar/atualizar{' '}
                <strong>{pending.queueCount || 1} atividade(s) pendente(s)</strong> no calendário{' '}
                <strong>“{pending.calendarSummary}”</strong>.
              </p>
            )}
            {pending.type === 'delete_event' && (
              <p>
                Tem certeza que deseja excluir permanentemente a atividade{' '}
                <strong>“{pending.eventTitle}”</strong> da Agenda do SISCOM?
              </p>
            )}
            <p className="text-[11px] text-[#C6D4CC]">
              Referência:{' '}
              <span className="font-medium text-[#F4E6C4]">{pending.eventTitle}</span>
            </p>
          </div>
        </div>

        {isDelete && pending.isSynced && (
          <div className="siscom-liquid-subcard flex items-center justify-between gap-3 rounded-lg p-3 text-xs text-[#E4EAE6]">
            <span>
              Excluir também o evento vinculado no Google Calendar (
              <strong>{pending.calendarSummary}</strong>).
            </span>
            <SiscomElasticSwitch
              checked={alsoDeleteInGoogle}
              onChange={setAlsoDeleteInGoogle}
              tone="gold"
              size="sm"
              ariaLabel="Excluir também o evento vinculado no Google Calendar"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-white/8">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="siscom-btn siscom-btn-secondary text-xs"
          >
            Cancelar
          </button>
          {isDelete ? (
            <SiscomHoldConfirmButton
              disabled={busy}
              onConfirm={() => void pending.onConfirm(alsoDeleteInGoogle)}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              label={busy ? 'Excluindo...' : 'Segure para excluir'}
              holdingLabel="Solte para cancelar"
              className="siscom-btn siscom-btn-danger text-xs"
            />
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void pending.onConfirm(alsoDeleteInGoogle)}
              className="siscom-btn siscom-btn-gold text-xs"
            >
              {busy ? (
                <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{busy ? 'Processando...' : 'Confirmar sincronização'}</span>
            </button>
          )}
        </div>
      </div>
    </SiscomModal>
  );
};

/* ── Compact Badge Helper ─────────────────────────────────────────────────── */

export function ScopeBadge({ scope }: { scope: ComsocScope }) {
  if (scope === 'comsoc') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#83B499]/35 bg-[#2D5A43]/25 text-[10px] font-mono text-[#A7D3BA]">
        <CalendarIcon className="w-3 h-3" />
        COMSOC
      </span>
    );
  }
  if (scope === 'pending') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#E5C17B]/45 bg-[#2B2210] text-[10px] font-mono text-[#F4E6C4]">
        <Clock className="w-3 h-3" />
        Pendente triagem
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-white/12 bg-white/[0.03] text-[10px] font-mono text-[#98A89F]">
      Geral
    </span>
  );
}
