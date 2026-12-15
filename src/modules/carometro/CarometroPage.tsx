import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Camera,
  Check,
  Eye,
  FileDown,
  ImagePlus,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { useAuth } from '../../core/auth/AuthContext';
import { deliverJsPdf, type PdfDeliveryMode } from '../../shared/nativeShare';
import {
  BlurSwapIcon,
  MaskReveal,
  SiscomActionMenu,
  SiscomAlert,
  SiscomModal,
  SiscomPulseButton,
  SiscomRangeSlider,
  SiscomSpinner,
  ZoomablePreviewFrame,
  useSavePulse,
} from '../../shared/ui';
import {
  CAROMETRO_LIMITS,
  CarometroConfig,
  CarometroEntry,
  DEFAULT_CAROMETRO_CONFIG,
  DEFAULT_CAROMETRO_ENTRIES,
  groupEntriesByRow,
  parseBoldSegments,
  stripBoldMarkers,
} from './carometroTypes';
import {
  compressImageFileToDataUrl,
  deleteCarometroEntry,
  resetCarometroToDefaults,
  saveCarometroConfig,
  saveCarometroEntry,
  subscribeCarometroConfig,
  subscribeCarometroEntries,
} from './carometroService';

const A4_WIDTH_PX = 794; // 210mm at 96 DPI
const A4_HEIGHT_PX = 1123; // 297mm at 96 DPI

interface EntryDraft {
  id?: string;
  row: number;
  order: number;
  name: string;
  role: string;
  photoUrl: string;
  photoPositionY: number;
}

function FormattedCommanderName({ text }: { text: string }) {
  const segments = useMemo(() => parseBoldSegments(text), [text]);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.bold ? (
          <strong key={idx} className="font-bold">
            {seg.text}
          </strong>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
        )
      )}
    </>
  );
}

function PortraitImage({
  src,
  alt,
  positionY = 18,
}: {
  src: string;
  alt: string;
  positionY?: number;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-neutral-100 to-neutral-200 text-neutral-400 select-none">
        <UserRound className="w-10 h-10 opacity-60" strokeWidth={1.5} />
        <span className="mt-1 text-[10px] font-sans text-neutral-500">Sem foto</span>
      </div>
    );
  }

  return (
    <MaskReveal revealKey={src} className="w-full h-full">
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        style={{ objectPosition: `50% ${positionY}%` }}
        className="w-full h-full object-cover bg-white"
      />
    </MaskReveal>
  );
}

function EmblemImage({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-full h-full rounded border border-dashed border-neutral-300 bg-neutral-100/80 flex items-center justify-center text-neutral-400">
        <ImagePlus className="w-5 h-5" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-full h-full object-contain"
    />
  );
}

export function CarometroPage() {
  const { account } = useAuth();
  const [cloudConfig, setCloudConfig] = useState<CarometroConfig | null>(null);
  const [cloudEntries, setCloudEntries] = useState<CarometroEntry[]>([]);
  const [loadedConfig, setLoadedConfig] = useState(false);
  const [loadedEntries, setLoadedEntries] = useState(false);

  const [cleanPreview, setCleanPreview] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);

  const [editingEntry, setEditingEntry] = useState<EntryDraft | null>(null);
  const [savingEntry, setSavingEntry] = useState(false);
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState(false);
  const [uploadingPhotoForId, setUploadingPhotoForId] = useState<string | null>(null);
  const [uploadingModalPhoto, setUploadingModalPhoto] = useState(false);

  const {
    pulsed: entrySavedPulse,
    triggerPulse: triggerEntrySavedPulse,
    resetPulse: resetEntrySavedPulse,
  } = useSavePulse(1500);

  const [editingEmblemSide, setEditingEmblemSide] = useState<'left' | 'right' | null>(null);
  const [uploadingEmblem, setUploadingEmblem] = useState(false);

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [sheetScale, setSheetScale] = useState<number>(1);
  const [sheetNaturalHeight, setSheetNaturalHeight] = useState<number>(A4_HEIGHT_PX);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const quickPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const quickPhotoTargetRef = useRef<CarometroEntry | null>(null);
  const modalPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const emblemInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const unsubConfig = subscribeCarometroConfig(
      (cfg) => {
        setCloudConfig(cfg);
        setLoadedConfig(true);
      },
      () => {
        setLoadedConfig(true);
      }
    );
    const unsubEntries = subscribeCarometroEntries(
      (list) => {
        setCloudEntries(list);
        setLoadedEntries(true);
      },
      () => {
        setLoadedEntries(true);
      }
    );
    return () => {
      unsubConfig();
      unsubEntries();
    };
  }, []);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (editingTitle) {
      window.setTimeout(() => {
        titleInputRef.current?.focus();
        titleInputRef.current?.select();
      }, 20);
    }
  }, [editingTitle]);

  const effectiveConfig: CarometroConfig = cloudConfig ?? DEFAULT_CAROMETRO_CONFIG;
  const hasCloudEntries = cloudEntries.length > 0;
  const effectiveEntries: readonly CarometroEntry[] = hasCloudEntries
    ? cloudEntries
    : DEFAULT_CAROMETRO_ENTRIES;

  const groupedRows = useMemo(() => groupEntriesByRow(effectiveEntries), [effectiveEntries]);
  const rowCount = groupedRows.length;
  const isFixedSingleA4 = rowCount <= 6;

  useEffect(() => {
    const container = stageContainerRef.current;
    if (!container) return;

    const updateScale = () => {
      const availableWidth = container.clientWidth;
      if (availableWidth > 0) {
        setSheetScale(Math.min(1, Math.max(0.28, availableWidth / A4_WIDTH_PX)));
      }
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(container);
    return () => ro.disconnect();
  }, [loadedConfig, loadedEntries]);

  useEffect(() => {
    const node = sheetRef.current;
    if (!node) return;
    if (isFixedSingleA4) {
      setSheetNaturalHeight(A4_HEIGHT_PX);
      return;
    }

    const updateHeight = () => {
      setSheetNaturalHeight(Math.max(A4_HEIGHT_PX, node.scrollHeight));
    };

    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(node);
    return () => ro.disconnect();
  }, [isFixedSingleA4, rowCount, effectiveEntries]);

  const actor = useMemo(
    () => ({
      uid: account?.uid || '',
      displayName: account?.displayName || account?.username || 'Usuário',
    }),
    [account?.uid, account?.displayName, account?.username]
  );

  const showOk = (text: string) => setFeedback({ type: 'ok', text });
  const showError = (err: unknown, fallback: string) => {
    const msg = err instanceof Error && err.message ? err.message : fallback;
    setFeedback({ type: 'error', text: msg });
  };

  const handleStartEditTitle = () => {
    if (cleanPreview) return;
    setTitleDraft(effectiveConfig.title);
    setEditingTitle(true);
  };

  const handleSaveTitle = async () => {
    const cleaned = titleDraft.trim();
    if (!cleaned) {
      setEditingTitle(false);
      return;
    }
    if (cleaned === effectiveConfig.title) {
      setEditingTitle(false);
      return;
    }
    if (!actor.uid) return;
    setSavingTitle(true);
    try {
      await saveCarometroConfig(actor, {
        title: cleaned,
        leftEmblemUrl: effectiveConfig.leftEmblemUrl,
        rightEmblemUrl: effectiveConfig.rightEmblemUrl,
      });
      setEditingTitle(false);
      showOk('Título atualizado.');
    } catch (err) {
      showError(err, 'Não foi possível salvar o título.');
    } finally {
      setSavingTitle(false);
    }
  };

  const handleEmblemFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const side = editingEmblemSide;
    if (!file || !side || !actor.uid) return;

    setUploadingEmblem(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 320,
        maxHeight: 380,
        maxChars: CAROMETRO_LIMITS.EMBLEM_URL_MAX - 2000,
        preserveTransparency: true,
      });
      await saveCarometroConfig(actor, {
        title: effectiveConfig.title,
        leftEmblemUrl: side === 'left' ? dataUrl : effectiveConfig.leftEmblemUrl,
        rightEmblemUrl: side === 'right' ? dataUrl : effectiveConfig.rightEmblemUrl,
      });
      setEditingEmblemSide(null);
      showOk(`Brasão ${side === 'left' ? 'esquerdo' : 'direito'} atualizado.`);
    } catch (err) {
      showError(err, 'Não foi possível enviar o brasão.');
    } finally {
      setUploadingEmblem(false);
    }
  };

  const handleRestoreSingleEmblem = async (side: 'left' | 'right') => {
    if (!actor.uid) return;
    setUploadingEmblem(true);
    try {
      await saveCarometroConfig(actor, {
        title: effectiveConfig.title,
        leftEmblemUrl:
          side === 'left'
            ? DEFAULT_CAROMETRO_CONFIG.leftEmblemUrl
            : effectiveConfig.leftEmblemUrl,
        rightEmblemUrl:
          side === 'right'
            ? DEFAULT_CAROMETRO_CONFIG.rightEmblemUrl
            : effectiveConfig.rightEmblemUrl,
      });
      setEditingEmblemSide(null);
      showOk(`Brasão ${side === 'left' ? 'esquerdo' : 'direito'} restaurado.`);
    } catch (err) {
      showError(err, 'Não foi possível restaurar o brasão.');
    } finally {
      setUploadingEmblem(false);
    }
  };

  const handleTriggerQuickPhoto = (entry: CarometroEntry, e: React.MouseEvent) => {
    e.stopPropagation();
    if (cleanPreview) return;
    quickPhotoTargetRef.current = entry;
    quickPhotoInputRef.current?.click();
  };

  const handleQuickPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const target = quickPhotoTargetRef.current;
    quickPhotoTargetRef.current = null;
    if (!file || !target || !actor.uid) return;

    setUploadingPhotoForId(target.id);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 460,
        maxHeight: 580,
        maxChars: CAROMETRO_LIMITS.PHOTO_URL_MAX - 2000,
      });
      await saveCarometroEntry({
        actor,
        entry: {
          id: target.id,
          row: target.row,
          order: target.order,
          name: target.name,
          role: target.role,
          photoUrl: dataUrl,
          photoPositionY: target.photoPositionY ?? 18,
        },
        currentVisibleEntries: effectiveEntries,
        hasCloudEntries,
      });
      showOk(`Foto de ${stripBoldMarkers(target.name)} atualizada.`);
    } catch (err) {
      showError(err, 'Não foi possível atualizar a foto.');
    } finally {
      setUploadingPhotoForId(null);
    }
  };

  const handleOpenEditEntry = (entry: CarometroEntry) => {
    if (cleanPreview) return;
    setConfirmDeleteEntry(false);
    resetEntrySavedPulse();
    setEditingEntry({
      id: entry.id,
      row: entry.row,
      order: entry.order,
      name: entry.name,
      role: entry.role,
      photoUrl: entry.photoUrl,
      photoPositionY: entry.photoPositionY ?? 18,
    });
  };

  const handleOpenAddEntry = () => {
    const maxRow = effectiveEntries.reduce((acc, item) => Math.max(acc, item.row), 0);
    setConfirmDeleteEntry(false);
    resetEntrySavedPulse();
    setEditingEntry({
      row: Math.min(CAROMETRO_LIMITS.MAX_ROW, maxRow + 1),
      order: 1,
      name: '',
      role: '',
      photoUrl: '',
      photoPositionY: 18,
    });
  };

  const handleModalPhotoFile = async (file: File) => {
    setUploadingModalPhoto(true);
    try {
      const dataUrl = await compressImageFileToDataUrl(file, {
        maxWidth: 460,
        maxHeight: 580,
        maxChars: CAROMETRO_LIMITS.PHOTO_URL_MAX - 2000,
      });
      setEditingEntry((prev) => (prev ? { ...prev, photoUrl: dataUrl } : prev));
    } catch (err) {
      showError(err, 'Não foi possível processar a imagem selecionada.');
    } finally {
      setUploadingModalPhoto(false);
    }
  };

  const handleWrapSelectionBold = () => {
    const input = nameInputRef.current;
    if (!input || !editingEntry) return;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? 0;
    const value = editingEntry.name;

    if (end <= start) {
      setEditingEntry({
        ...editingEntry,
        name: `${value.slice(0, start)}**texto**${value.slice(end)}`,
      });
      return;
    }

    const selected = value.slice(start, end);
    const wrapped =
      selected.startsWith('**') && selected.endsWith('**') && selected.length > 4
        ? selected.slice(2, -2)
        : `**${selected}**`;
    const nextValue = `${value.slice(0, start)}${wrapped}${value.slice(end)}`;
    setEditingEntry({ ...editingEntry, name: nextValue.slice(0, CAROMETRO_LIMITS.NAME_MAX) });
    window.setTimeout(() => {
      input.focus();
      input.setSelectionRange(start, start + wrapped.length);
    }, 10);
  };

  const handleSaveEntryModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry || !actor.uid) return;
    if (!editingEntry.name.trim()) {
      showError(new Error('Informe o nome do comandante.'), 'Informe o nome do comandante.');
      return;
    }

    setSavingEntry(true);
    try {
      await saveCarometroEntry({
        actor,
        entry: {
          id: editingEntry.id,
          row: editingEntry.row,
          order: editingEntry.order,
          name: editingEntry.name,
          role: editingEntry.role,
          photoUrl: editingEntry.photoUrl,
          photoPositionY: editingEntry.photoPositionY,
        },
        currentVisibleEntries: effectiveEntries,
        hasCloudEntries,
      });
      const wasExisting = Boolean(editingEntry.id);
      triggerEntrySavedPulse();
      showOk(wasExisting ? 'Comandante atualizado.' : 'Comandante adicionado ao Carômetro.');
      window.setTimeout(() => {
        setEditingEntry(null);
      }, 360);
    } catch (err) {
      showError(err, 'Não foi possível salvar os dados do comandante.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntryModal = async () => {
    if (!editingEntry?.id || !actor.uid) return;
    const target = effectiveEntries.find((item) => item.id === editingEntry.id);
    if (!target) return;

    setSavingEntry(true);
    try {
      await deleteCarometroEntry({
        actor,
        entry: target,
        currentVisibleEntries: effectiveEntries,
        hasCloudEntries,
      });
      setEditingEntry(null);
      setConfirmDeleteEntry(false);
      showOk('Comandante removido do Carômetro.');
    } catch (err) {
      showError(err, 'Não foi possível remover este comandante.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleResetAllDefaults = async () => {
    if (!actor.uid) return;
    setResetting(true);
    try {
      await resetCarometroToDefaults({
        actor,
        existingCloudEntries: cloudEntries,
      });
      setConfirmReset(false);
      showOk('Carômetro restaurado para o padrão original.');
    } catch (err) {
      showError(err, 'Não foi possível restaurar o Carômetro.');
    } finally {
      setResetting(false);
    }
  };

  const handleExportPdf = async (delivery: PdfDeliveryMode = 'download') => {
    const node = sheetRef.current;
    if (!node) return;
    const prevClean = cleanPreview;
    if (delivery === 'share') {
      setSharingPdf(true);
    } else {
      setExportingPdf(true);
    }
    setCleanPreview(true);
    setEditingTitle(false);

    try {
      await new Promise((r) => window.setTimeout(r, 120));
      const exportHeight = isFixedSingleA4
        ? A4_HEIGHT_PX
        : Math.max(A4_HEIGHT_PX, node.scrollHeight);

      const dataUrl = await toPng(node, {
        cacheBust: true,
        width: A4_WIDTH_PX,
        height: exportHeight,
        pixelRatio: 2.4,
        backgroundColor: '#F6F6F6',
        style: {
          transform: 'none',
          transformOrigin: 'top left',
          width: `${A4_WIDTH_PX}px`,
          height: `${exportHeight}px`,
          margin: '0',
          borderRadius: '0',
          boxShadow: 'none',
        },
        filter: (domNode) => {
          if (domNode instanceof HTMLElement && domNode.classList.contains('no-print')) {
            return false;
          }
          return true;
        },
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      if (isFixedSingleA4) {
        pdf.addImage(dataUrl, 'PNG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
      } else {
        const imgProps = pdf.getImageProperties(dataUrl);
        const ratio = Math.min(pageWidth / imgProps.width, pageHeight / imgProps.height);
        const renderW = imgProps.width * ratio;
        const renderH = imgProps.height * ratio;
        const x = (pageWidth - renderW) / 2;
        const y = (pageHeight - renderH) / 2;
        pdf.addImage(dataUrl, 'PNG', x, y, renderW, renderH, undefined, 'FAST');
      }

      const slug = effectiveConfig.title
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const filename = `carometro_${slug || 'subordinacao'}.pdf`;
      const result = await deliverJsPdf(pdf, filename, delivery, effectiveConfig.title);
      if (result === 'shared') {
        showOk('PDF do Carômetro compartilhado.');
      } else if (result === 'fallback-downloaded') {
        showOk('PDF baixado (compartilhamento nativo indisponível neste navegador).');
      } else if (result === 'downloaded') {
        showOk('PDF do Carômetro gerado em folha A4.');
      }
    } catch (err) {
      showError(err, 'Não foi possível gerar o PDF. Use a opção Imprimir.');
    } finally {
      setCleanPreview(prevClean);
      setExportingPdf(false);
      setSharingPdf(false);
    }
  };

  const handlePrint = () => {
    setEditingTitle(false);
    window.setTimeout(() => window.print(), 60);
  };

  const isLoading = !loadedConfig || !loadedEntries;

  // Adaptive portrait & typography metrics calibrated for exact 794×1123px A4 distribution
  const portraitBoxClass =
    rowCount <= 5
      ? 'w-[118px] h-[142px]'
      : rowCount === 6
      ? 'w-[100px] h-[120px]'
      : 'w-[90px] h-[108px]';
  const nameTextClass =
    rowCount <= 5
      ? 'mt-[6px] text-[18px] leading-[1.2]'
      : rowCount === 6
      ? 'mt-[5px] text-[15.5px] leading-[1.2]'
      : 'mt-[4px] text-[14.5px] leading-[1.2]';
  const roleTextClass =
    rowCount <= 5
      ? 'mt-[2px] text-[13px] leading-[1.25]'
      : rowCount === 6
      ? 'mt-[2px] text-[11.5px] leading-[1.22]'
      : 'mt-[2px] text-[11px] leading-[1.22]';

  return (
    <div className="workspace-scroll-pane flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 print:p-0">
      {/* Hidden quick file inputs */}
      <input
        ref={quickPhotoInputRef}
        type="file"
        accept="image/*"
        onChange={handleQuickPhotoChange}
        className="hidden"
      />
      <input
        ref={emblemInputRef}
        type="file"
        accept="image/*"
        onChange={handleEmblemFileChange}
        className="hidden"
      />

      <div className="max-w-[940px] mx-auto flex flex-col gap-4 print:max-w-none print:m-0 print:gap-0">
        {/* Top Utility Toolbar */}
        <div className="no-print siscom-card px-3.5 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenAddEntry}
              className="siscom-btn siscom-btn-primary siscom-btn-sm"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Adicionar comandante</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingTitle(false);
                setCleanPreview((v) => !v);
              }}
              className={`siscom-btn siscom-btn-sm ${
                cleanPreview ? 'siscom-btn-gold' : 'siscom-btn-secondary'
              }`}
            >
              <BlurSwapIcon iconKey={cleanPreview ? 'edit' : 'preview'}>
                {cleanPreview ? (
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Eye className="w-3.5 h-3.5 shrink-0" />
                )}
              </BlurSwapIcon>
              <span>{cleanPreview ? 'Voltar a editar' : 'Visualização limpa'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportPdf('download')}
              disabled={exportingPdf || sharingPdf}
              className="siscom-btn siscom-btn-primary siscom-btn-sm"
            >
              {exportingPdf ? (
                <SiscomSpinner className="w-3.5 h-3.5" />
              ) : (
                <FileDown className="w-4 h-4 shrink-0" />
              )}
              <span>Exportar PDF</span>
            </button>

            <button
              type="button"
              onClick={() => void handleExportPdf('share')}
              disabled={exportingPdf || sharingPdf}
              className="siscom-btn siscom-btn-gold siscom-btn-sm"
            >
              {sharingPdf ? (
                <SiscomSpinner className="w-3.5 h-3.5" tone="gold" />
              ) : (
                <Share2 className="w-4 h-4 shrink-0" />
              )}
              <span>{sharingPdf ? 'Abrindo...' : 'Compartilhar'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="siscom-btn siscom-btn-secondary siscom-btn-sm"
            >
              <Printer className="w-4 h-4 text-[#DFBC75] shrink-0" />
              <span>Imprimir</span>
            </button>

            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5 pl-1">
                <button
                  type="button"
                  onClick={handleResetAllDefaults}
                  disabled={resetting}
                  className="siscom-btn siscom-btn-danger siscom-btn-sm"
                >
                  {resetting ? <SiscomSpinner className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5 shrink-0" />}
                  <span>Confirmar padrão</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  disabled={resetting}
                  className="siscom-btn siscom-btn-secondary siscom-btn-icon"
                  aria-label="Cancelar restauração"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <SiscomActionMenu
                ariaLabel="Mais opções do carômetro"
                items={[
                  {
                    id: 'reset-defaults',
                    label: 'Restaurar padrão original',
                    icon: <RotateCcw className="w-3.5 h-3.5" />,
                    tone: 'danger',
                    onSelect: () => setConfirmReset(true),
                  },
                ]}
              />
            )}
          </div>
        </div>

        {/* Contextual edit instruction / feedback */}
        <div className="no-print space-y-2.5">
          <p className="px-1 text-xs text-[#98A9A0]">
            {cleanPreview
              ? 'Modo de visualização limpa ativo. Clique em "Voltar a editar" para alterar título, brasões, fotos, nomes ou funções.'
              : 'Clique no título, nos brasões ou em qualquer foto, nome ou função para editar diretamente.'}
          </p>
          {feedback && (
            <SiscomAlert tone={feedback.type === 'error' ? 'error' : 'success'}>
              {feedback.text}
            </SiscomAlert>
          )}
        </div>

        {/* Institutional Carômetro A4 Sheet (Exact 210×297mm / 794×1123px Canvas) */}
        <div ref={stageContainerRef} className="print-wrapper w-full flex justify-center pb-10 print:pb-0">
          {isLoading ? (
            <div className="siscom-card w-full max-w-[794px] min-h-[520px] flex flex-col items-center justify-center gap-3 text-sm text-[#B8C4BD]">
              <SiscomSpinner className="w-6 h-6" tone="gold" />
              <span>Carregando Carômetro...</span>
            </div>
          ) : (
            <ZoomablePreviewFrame
              zoomScale={1.55}
              className="flex justify-center"
            >
              <div
                className="print-zoom-reset relative shrink-0 mx-auto"
                style={{
                  width: `${Math.round(A4_WIDTH_PX * sheetScale)}px`,
                  height: `${Math.round(sheetNaturalHeight * sheetScale)}px`,
                }}
              >
              <div
                ref={sheetRef}
                className="print-a4-portrait relative bg-[#F6F6F6] text-[#111111] shadow-[0_24px_64px_-20px_rgba(0,0,0,0.85)] rounded-sm print:rounded-none px-[34px] pt-[24px] pb-[24px] flex flex-col box-border"
                style={{
                  width: `${A4_WIDTH_PX}px`,
                  height: isFixedSingleA4 ? `${A4_HEIGHT_PX}px` : undefined,
                  minHeight: `${A4_HEIGHT_PX}px`,
                  transform: sheetScale < 1 ? `scale(${sheetScale})` : undefined,
                  transformOrigin: 'top left',
                }}
              >
                {/* Header: Left Crest · Editable Title · Right Crest */}
                <div className="relative flex items-center justify-center min-h-[56px] mb-[12px]">
                  {/* Left Crest (Top-Left Corner matching PDF) */}
                  <button
                    type="button"
                    onClick={() => !cleanPreview && setEditingEmblemSide('left')}
                    disabled={cleanPreview}
                    className={`group absolute left-[8px] top-[0px] w-[72px] h-[84px] flex items-center justify-center rounded transition-transform z-10 ${
                      cleanPreview
                        ? 'cursor-default'
                        : 'cursor-pointer hover:ring-2 hover:ring-[#2F6349]/50 hover:scale-[1.03]'
                    }`}
                    title={cleanPreview ? undefined : 'Alterar brasão esquerdo'}
                  >
                    <EmblemImage src={effectiveConfig.leftEmblemUrl} alt="Brasão esquerdo" />
                    {!cleanPreview && (
                      <span className="no-print absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#0D1411]/90 text-[#F6EAD0] border border-[#C9A961]/50 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shadow">
                        <Camera className="w-3 h-3" />
                      </span>
                    )}
                  </button>

                  {/* Center Title */}
                  <div className="flex flex-col items-center justify-center min-w-0 px-[96px] pt-[6px]">
                    {editingTitle ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveTitle();
                        }}
                        className="no-print w-full max-w-[460px] flex items-center gap-1.5"
                      >
                        <input
                          ref={titleInputRef}
                          type="text"
                          value={titleDraft}
                          maxLength={CAROMETRO_LIMITS.TITLE_MAX}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingTitle(false);
                          }}
                          disabled={savingTitle}
                          className="w-full px-3 py-1.5 text-center text-[24px] font-bold tracking-[0.02em] text-[#0A0A0A] bg-white border-2 border-[#2F6349] rounded-md focus:outline-none"
                          placeholder="Título do Carômetro"
                        />
                        <button
                          type="submit"
                          disabled={savingTitle}
                          className="shrink-0 w-9 h-9 rounded-md bg-[#2F6349] text-white flex items-center justify-center hover:bg-[#26503B] transition-colors"
                          title="Salvar título"
                        >
                          {savingTitle ? (
                            <SiscomSpinner className="w-4 h-4" />
                          ) : (
                            <Check className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTitle(false)}
                          disabled={savingTitle}
                          className="shrink-0 w-9 h-9 rounded-md bg-neutral-200 text-neutral-700 flex items-center justify-center hover:bg-neutral-300 transition-colors"
                          title="Cancelar"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartEditTitle}
                        disabled={cleanPreview}
                        className={`group relative inline-flex items-center justify-center gap-2 px-3 py-1 rounded-md transition-colors max-w-full ${
                          cleanPreview
                            ? 'cursor-default'
                            : 'cursor-pointer hover:bg-black/[0.04]'
                        }`}
                        title={cleanPreview ? undefined : 'Clique para editar o título'}
                      >
                        <h2
                          className="text-[31px] font-bold tracking-[0.015em] text-[#0A0A0A] text-center leading-none break-words"
                          style={{ fontFamily: '"Plus Jakarta Sans", Arial, sans-serif' }}
                        >
                          {effectiveConfig.title}
                        </h2>
                        {!cleanPreview && (
                          <Pencil className="no-print w-4 h-4 text-neutral-500 opacity-50 group-hover:opacity-100 shrink-0 transition-opacity" />
                        )}
                      </button>
                    )}
                  </div>

                  {/* Right Crest (Top-Right Corner matching PDF) */}
                  <button
                    type="button"
                    onClick={() => !cleanPreview && setEditingEmblemSide('right')}
                    disabled={cleanPreview}
                    className={`group absolute right-[4px] top-[-4px] w-[76px] h-[106px] flex items-center justify-center rounded transition-transform z-10 ${
                      cleanPreview
                        ? 'cursor-default'
                        : 'cursor-pointer hover:ring-2 hover:ring-[#2F6349]/50 hover:scale-[1.03]'
                    }`}
                    title={cleanPreview ? undefined : 'Alterar brasão direito'}
                  >
                    <EmblemImage src={effectiveConfig.rightEmblemUrl} alt="Brasão direito" />
                    {!cleanPreview && (
                      <span className="no-print absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-[#0D1411]/90 text-[#F6EAD0] border border-[#C9A961]/50 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shadow">
                        <Camera className="w-3 h-3" />
                      </span>
                    )}
                  </button>
                </div>

                {/* Chain of Command Rows */}
                {groupedRows.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-20 text-neutral-500 gap-3">
                    <p className="text-sm">Nenhum comandante cadastrado no Carômetro.</p>
                    <button
                      type="button"
                      onClick={handleOpenAddEntry}
                      className="no-print px-4 py-2 rounded-lg bg-[#2F6349] text-white text-xs font-medium hover:bg-[#26503B]"
                    >
                      Adicionar primeiro comandante
                    </button>
                  </div>
                ) : (
                  <div
                    className={`flex-1 flex flex-col ${
                      isFixedSingleA4 ? 'justify-between' : 'justify-start gap-5'
                    }`}
                  >
                    {groupedRows.map(({ row, items }) => {
                      const isSingle = items.length === 1;
                      const gridClass = isSingle
                        ? 'flex justify-center w-full'
                        : items.length === 2
                        ? 'grid grid-cols-2 gap-8 w-full px-2'
                        : 'grid grid-cols-3 gap-4 w-full';

                      return (
                        <div key={row} className={gridClass}>
                          {items.map((entry) => {
                            const isUploadingThis = uploadingPhotoForId === entry.id;
                            return (
                              <div
                                key={entry.id}
                                onClick={() => handleOpenEditEntry(entry)}
                                role={cleanPreview ? undefined : 'button'}
                                tabIndex={cleanPreview ? undefined : 0}
                                onKeyDown={(e) => {
                                  if (!cleanPreview && (e.key === 'Enter' || e.key === ' ')) {
                                    e.preventDefault();
                                    handleOpenEditEntry(entry);
                                  }
                                }}
                                className={`group relative flex flex-col items-center text-center rounded-md px-2 py-0.5 transition-colors ${
                                  cleanPreview
                                    ? ''
                                    : 'cursor-pointer hover:bg-black/[0.035] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6349]'
                                }`}
                              >
                                {/* Portrait Box */}
                                <div
                                  className={`relative ${portraitBoxClass} bg-white border border-neutral-300/70 overflow-hidden shrink-0`}
                                >
                                  <PortraitImage
                                    src={entry.photoUrl}
                                    alt={stripBoldMarkers(entry.name)}
                                    positionY={entry.photoPositionY ?? 18}
                                  />

                                  {isUploadingThis && (
                                    <div className="no-print absolute inset-0 bg-black/55 flex items-center justify-center">
                                      <SiscomSpinner className="w-5 h-5" tone="gold" />
                                    </div>
                                  )}

                                  {!cleanPreview && !isUploadingThis && (
                                    <button
                                      type="button"
                                      onClick={(e) => handleTriggerQuickPhoto(entry, e)}
                                      className="no-print absolute bottom-1.5 right-1.5 w-8 h-8 rounded-full bg-[#0D1411]/88 hover:bg-[#2F6349] text-[#F6EAD0] border border-[#C9A961]/55 flex items-center justify-center shadow-md opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                                      title="Enviar nova foto"
                                      aria-label={`Trocar foto de ${stripBoldMarkers(entry.name)}`}
                                    >
                                      <Camera className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>

                                {/* Commander Name (Institutional Serif with bold highlights) */}
                                <div
                                  className={`${nameTextClass} text-[#0E0E0E] ${
                                    isSingle ? 'max-w-[680px]' : 'max-w-[330px]'
                                  }`}
                                  style={{ fontFamily: 'Georgia, "Times New Roman", Times, serif' }}
                                >
                                  <FormattedCommanderName text={entry.name} />
                                </div>

                                {/* Commander Function / Role */}
                                {entry.role && (
                                  <div
                                    className={`${roleTextClass} text-[#1F1F1F] ${
                                      isSingle ? 'max-w-[680px]' : 'max-w-[330px]'
                                    }`}
                                    style={{ fontFamily: '"Plus Jakarta Sans", Arial, sans-serif' }}
                                  >
                                    {entry.role}
                                  </div>
                                )}

                                {/* Subtle edit badge on hover (desktop) */}
                                {!cleanPreview && (
                                  <span className="no-print absolute top-0.5 right-1 w-6 h-6 rounded-full bg-white/95 border border-neutral-300 text-neutral-700 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow-sm pointer-events-none">
                                    <Pencil className="w-3 h-3" />
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
            </ZoomablePreviewFrame>
          )}
        </div>
      </div>

      {/* Modal: Edit Emblem (Left or Right) */}
      <SiscomModal
        open={Boolean(editingEmblemSide)}
        onClose={() => !uploadingEmblem && setEditingEmblemSide(null)}
        dismissible={!uploadingEmblem}
        maxWidthClass="max-w-sm"
        title={editingEmblemSide === 'left' ? 'Brasão esquerdo' : 'Brasão direito'}
        panelClassName="text-[#EDF2EE]"
      >
        {editingEmblemSide && (
          <>
            <div className="w-28 h-32 mx-auto rounded-xl bg-white p-2 flex items-center justify-center border border-white/15">
              <EmblemImage
                src={
                  editingEmblemSide === 'left'
                    ? effectiveConfig.leftEmblemUrl
                    : effectiveConfig.rightEmblemUrl
                }
                alt="Prévia do brasão"
              />
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => emblemInputRef.current?.click()}
                disabled={uploadingEmblem}
                className="siscom-btn siscom-btn-primary w-full text-sm"
              >
                {uploadingEmblem ? (
                  <SiscomSpinner className="w-4 h-4" />
                ) : (
                  <ImagePlus className="w-4 h-4" />
                )}
                <span>Enviar nova imagem</span>
              </button>

              <button
                type="button"
                onClick={() => void handleRestoreSingleEmblem(editingEmblemSide)}
                disabled={uploadingEmblem}
                className="siscom-btn siscom-btn-secondary w-full text-sm"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Restaurar brasão original</span>
              </button>
            </div>
          </>
        )}
      </SiscomModal>

      {/* Modal: Edit / Add Commander */}
      <SiscomModal
        open={Boolean(editingEntry)}
        onClose={() => !savingEntry && setEditingEntry(null)}
        dismissible={!savingEntry}
        maxWidthClass="max-w-lg"
        title={editingEntry?.id ? 'Editar comandante' : 'Adicionar comandante'}
        panelClassName="text-[#EDF2EE]"
      >
        {editingEntry && (
            <form onSubmit={handleSaveEntryModal} className="flex flex-col gap-4">
              {/* Photo Upload + Framing */}
              <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-xl bg-black/30 border border-white/10">
                <div className="relative w-[96px] h-[122px] rounded-md overflow-hidden bg-white border border-white/20 shrink-0">
                  <PortraitImage
                    src={editingEntry.photoUrl}
                    alt={stripBoldMarkers(editingEntry.name || 'Foto do comandante')}
                    positionY={editingEntry.photoPositionY}
                  />
                  {uploadingModalPhoto && (
                    <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                      <SiscomSpinner className="w-5 h-5" tone="gold" />
                    </div>
                  )}
                </div>

                <div className="flex-1 w-full flex flex-col gap-2.5">
                  <input
                    ref={modalPhotoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) void handleModalPhotoFile(file);
                    }}
                    className="hidden"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => modalPhotoInputRef.current?.click()}
                      disabled={uploadingModalPhoto || savingEntry}
                      className="siscom-btn siscom-btn-gold !min-h-[38px] !px-3.5 text-xs flex-1"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>{editingEntry.photoUrl ? 'Trocar foto' : 'Enviar foto'}</span>
                    </button>
                    {editingEntry.photoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingEntry((prev) => (prev ? { ...prev, photoUrl: '' } : prev))
                        }
                        disabled={uploadingModalPhoto || savingEntry}
                        className="siscom-btn siscom-btn-secondary !min-h-[38px] !px-3 text-xs"
                      >
                        <span>Remover</span>
                      </button>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-[#98A9A0] mb-1">
                      <span>Enquadramento vertical do rosto</span>
                      <span className="font-mono">{editingEntry.photoPositionY}%</span>
                    </div>
                    <SiscomRangeSlider
                      aria-label="Enquadramento vertical do rosto"
                      min={0}
                      max={100}
                      step={2}
                      value={editingEntry.photoPositionY}
                      defaultResetValue={18}
                      onChange={(next) =>
                        setEditingEntry((prev) =>
                          prev ? { ...prev, photoPositionY: next } : prev
                        )
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Name field with Bold helper */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="siscom-label !mb-0" htmlFor="carometro-name-input">
                    Posto e nome completo
                  </label>
                  <button
                    type="button"
                    onClick={handleWrapSelectionBold}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-[#E7C580] bg-[#C9A961]/15 hover:bg-[#C9A961]/25 border border-[#C9A961]/30 transition-colors"
                    title="Selecione uma parte do nome e clique para destacar em negrito"
                  >
                    <Bold className="w-3 h-3" />
                    <span>Negritar seleção</span>
                  </button>
                </div>
                <input
                  id="carometro-name-input"
                  ref={nameInputRef}
                  type="text"
                  required
                  maxLength={CAROMETRO_LIMITS.NAME_MAX}
                  value={editingEntry.name}
                  onChange={(e) =>
                    setEditingEntry((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                  }
                  placeholder="Ex.: **Ten Cel** Alex **Ferreira Gomes** Júnior"
                  className="siscom-input"
                />
                {editingEntry.name.trim() && (
                  <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-white/95 text-[#111111] text-xs text-center">
                    <span style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}>
                      <FormattedCommanderName text={editingEntry.name} />
                    </span>
                  </div>
                )}
              </div>

              {/* Function / Role field */}
              <div>
                <label className="siscom-label mb-1.5" htmlFor="carometro-role-input">
                  Função / Cargo
                </label>
                <input
                  id="carometro-role-input"
                  type="text"
                  maxLength={CAROMETRO_LIMITS.ROLE_MAX}
                  value={editingEntry.role}
                  onChange={(e) =>
                    setEditingEntry((prev) => (prev ? { ...prev, role: e.target.value } : prev))
                  }
                  placeholder="Ex.: Comandante do 1º Batalhão de Infantaria Mecanizado (Escola)"
                  className="siscom-input"
                />
              </div>

              {/* Hierarchy Row & Column Order */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="siscom-label mb-1.5" htmlFor="carometro-row-input">
                    Nível (linha)
                  </label>
                  <input
                    id="carometro-row-input"
                    type="number"
                    min={CAROMETRO_LIMITS.MIN_ROW}
                    max={CAROMETRO_LIMITS.MAX_ROW}
                    value={editingEntry.row}
                    onChange={(e) =>
                      setEditingEntry((prev) =>
                        prev ? { ...prev, row: Math.max(1, Number(e.target.value) || 1) } : prev
                      )
                    }
                    className="siscom-input font-mono"
                  />
                </div>
                <div>
                  <label className="siscom-label mb-1.5" htmlFor="carometro-order-input">
                    Ordem na linha
                  </label>
                  <input
                    id="carometro-order-input"
                    type="number"
                    min={CAROMETRO_LIMITS.MIN_ORDER}
                    max={CAROMETRO_LIMITS.MAX_ORDER}
                    value={editingEntry.order}
                    onChange={(e) =>
                      setEditingEntry((prev) =>
                        prev ? { ...prev, order: Math.max(1, Number(e.target.value) || 1) } : prev
                      )
                    }
                    className="siscom-input font-mono"
                  />
                </div>
              </div>
              <p className="text-[11px] text-[#98A9A0] -mt-2">
                Comandantes com o mesmo número de nível aparecem lado a lado na mesma linha.
              </p>

              {/* Modal Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <div>
                  {editingEntry.id &&
                    (confirmDeleteEntry ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleDeleteEntryModal}
                          disabled={savingEntry}
                          className="siscom-btn siscom-btn-danger !min-h-[44px] sm:!min-h-[38px] !px-3 text-xs"
                        >
                          Confirmar exclusão
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteEntry(false)}
                          disabled={savingEntry}
                          className="siscom-btn siscom-btn-secondary !min-h-[44px] sm:!min-h-[38px] !px-2.5 text-xs"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEntry(true)}
                        disabled={savingEntry}
                        className="siscom-btn siscom-btn-danger !min-h-[44px] sm:!min-h-[38px] !px-3 text-xs"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Excluir</span>
                      </button>
                    ))}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setEditingEntry(null)}
                    disabled={savingEntry}
                    className="siscom-btn siscom-btn-secondary !min-h-[44px] sm:!min-h-[40px] !px-4 text-sm"
                  >
                    Cancelar
                  </button>
                  <SiscomPulseButton
                    type="submit"
                    disabled={savingEntry || uploadingModalPhoto}
                    loading={savingEntry}
                    confirmed={entrySavedPulse}
                    icon={<Check className="w-4 h-4" />}
                    label="Salvar"
                    loadingLabel="Salvando..."
                    confirmedLabel="Salvo"
                    className="siscom-btn siscom-btn-primary !min-h-[44px] sm:!min-h-[40px] !px-5 text-sm"
                  />
                </div>
              </div>
            </form>
        )}
      </SiscomModal>
    </div>
  );
}
