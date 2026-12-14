import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { logActivity } from '../../../core/audit/activityLogger';
import {
  Crosshair,
  Download,
  MessageSquareText,
  Minus,
  Move,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CARTOES_ASSETS } from '../shared/cartoesAssets';
import {
  CartaoModelSwitcherSidebar,
  CartaoModelSwitcherTablet,
} from '../shared/CartaoModelSwitcher';
import { CommanderSignatureControls } from '../shared/CommanderSignatureControls';
import { SaveAsTemplateButton } from '../shared/SaveAsTemplateButton';
import { pesamesToLivreConfig } from '../shared/cardTemplateConverters';
import {
  DEFAULT_PESAMES_MESSAGE,
  DEFAULT_PESAMES_SIGNER_NAME,
  DEFAULT_PESAMES_SIGNER_TITLE,
  PESAMES_BG_ASSET,
  PESAMES_CIRCLE,
  PESAMES_CIRCLE_OFFSET_BOUNDS,
  PESAMES_CREST_BOX,
  PESAMES_CROSS,
  PESAMES_CROSS_OFFSET_BOUNDS,
  PESAMES_DATE_Y_PX,
  PESAMES_HEADER_TITLE_Y_PX,
  PESAMES_HERO_TOP_OFFSET_PX,
  PESAMES_HERO_VISIBLE_H_PX,
  PESAMES_H_PX,
  PESAMES_RECIPIENT_Y_PX,
  PESAMES_SIGNER_NAME_Y_PX,
  PESAMES_SIGNER_TITLE_Y_PX,
  PESAMES_SOURCE_H_PX,
  PESAMES_W_PX,
  type PesamesCardData,
  type PesamesPhotoMode,
  type PesamesPrefix,
  clampPesamesCircleOffset,
  clampPesamesCrossOffset,
  computeCircleImageGeometry,
  fitPesamesMessageText,
  fitPesamesRecipientText,
  formatPesamesRecipientLine,
  generatePesamesPngBlob,
  getPesamesSignatureBox,
} from './pesamesCard';
import { isSafeImageObjectOrDataUrl } from '../../../shared/htmlSanitizer';
import { getSecureVaultItem, setSecureVaultItem } from '../../../core/privacy/privacyVault';
import { PinchZoomSheetFrame } from '../../../shared/PinchZoomSheetFrame';
import {
  WorkspaceSplitLayout,
  type TabletWorkspaceDrawer,
} from '../../../shared/WorkspaceSplitLayout';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonIconButton,
  TabletRibbonRow,
  TabletRibbonSegment,
} from '../../../shared/TabletRibbonPrimitives';
import { fadeSlideVariants } from '../../../shared/motion';
import { SiscomAlert, SiscomRangeSlider, SiscomSegmentedTabs, SiscomSpinner } from '../../../shared/ui';
import { FileDropOverlay, useWindowFileDrop } from '../../../shared/useWindowFileDrop';

const PESAMES_STORAGE_KEY = 'siscom_pesames_state_v1';

interface StoredPesamesPrefs {
  headerTitle: string;
  prefix: PesamesPrefix;
  recipientName: string;
  messageText: string;
  dateText: string;
  includeSignature: boolean;
  signatureScale: number;
  signerName: string;
  signerTitle: string;
  photoMode: PesamesPhotoMode;
  photoScale: number;
  photoOffsetX: number;
  photoOffsetY: number;
  circleOffsetX: number;
  circleOffsetY: number;
  crossOffsetX: number;
  crossOffsetY: number;
  migratedRemetentePlaceholder?: boolean;
}

function loadInitialPesamesPrefs(): StoredPesamesPrefs {
  const fallback: StoredPesamesPrefs = {
    headerTitle: '',
    prefix: 'À',
    recipientName: '',
    messageText: DEFAULT_PESAMES_MESSAGE,
    dateText: '',
    includeSignature: false,
    signatureScale: 1,
    signerName: '',
    signerTitle: '',
    photoMode: 'com_foto',
    photoScale: 1,
    photoOffsetX: 0,
    photoOffsetY: 0,
    circleOffsetX: 0,
    circleOffsetY: 0,
    crossOffsetX: 0,
    crossOffsetY: 0,
    migratedRemetentePlaceholder: true,
  };
  try {
    const raw = getSecureVaultItem(PESAMES_STORAGE_KEY);
    if (!raw) return fallback;
    const p = JSON.parse(raw) as Partial<StoredPesamesPrefs>;
    const savedName = typeof p.recipientName === 'string' ? p.recipientName : '';
    const isOldDefault = savedName.trim().toUpperCase() === 'SRA. LIA';
    const clampedCircle = clampPesamesCircleOffset(
      typeof p.circleOffsetX === 'number' && Number.isFinite(p.circleOffsetX) ? p.circleOffsetX : 0,
      typeof p.circleOffsetY === 'number' && Number.isFinite(p.circleOffsetY) ? p.circleOffsetY : 0
    );
    const clampedCross = clampPesamesCrossOffset(
      typeof p.crossOffsetX === 'number' && Number.isFinite(p.crossOffsetX) ? p.crossOffsetX : 0,
      typeof p.crossOffsetY === 'number' && Number.isFinite(p.crossOffsetY) ? p.crossOffsetY : 0
    );
    return {
      headerTitle: typeof p.headerTitle === 'string' ? p.headerTitle : '',
      prefix: p.prefix === 'AO' || p.prefix === 'NENHUM' ? p.prefix : 'À',
      recipientName:
        !p.migratedRemetentePlaceholder && isOldDefault ? '' : savedName,
      messageText:
        typeof p.messageText === 'string' ? p.messageText : DEFAULT_PESAMES_MESSAGE,
      dateText: typeof p.dateText === 'string' ? p.dateText : '',
      includeSignature: typeof p.includeSignature === 'boolean' ? p.includeSignature : false,
      signatureScale:
        typeof p.signatureScale === 'number' && Number.isFinite(p.signatureScale)
          ? Math.max(0.5, Math.min(2.0, p.signatureScale))
          : 1,
      signerName: typeof p.signerName === 'string' ? p.signerName : '',
      signerTitle: typeof p.signerTitle === 'string' ? p.signerTitle : '',
      photoMode: p.photoMode === 'sem_foto' ? 'sem_foto' : 'com_foto',
      photoScale:
        typeof p.photoScale === 'number' && Number.isFinite(p.photoScale)
          ? Math.min(4, Math.max(0.4, p.photoScale))
          : 1,
      photoOffsetX:
        typeof p.photoOffsetX === 'number' && Number.isFinite(p.photoOffsetX)
          ? p.photoOffsetX
          : 0,
      photoOffsetY:
        typeof p.photoOffsetY === 'number' && Number.isFinite(p.photoOffsetY)
          ? p.photoOffsetY
          : 0,
      circleOffsetX: clampedCircle.x,
      circleOffsetY: clampedCircle.y,
      crossOffsetX: clampedCross.x,
      crossOffsetY: clampedCross.y,
      migratedRemetentePlaceholder: true,
    };
  } catch {
    return fallback;
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

interface PesamesCardWorkspaceProps {
  onSwitchToBoasVindas: () => void;
  onSwitchToAniversario: () => void;
  onSwitchToPromocao: () => void;
  externalDownloadSignal?: number;
}

const CROP_UI_DIAM = 200;

export const PesamesCardWorkspace: React.FC<PesamesCardWorkspaceProps> = ({
  externalDownloadSignal = 0,
}) => {
  const [initial] = useState<StoredPesamesPrefs>(() => loadInitialPesamesPrefs());
  const [headerTitle, setHeaderTitle] = useState<string>(initial.headerTitle);
  const [prefix, setPrefix] = useState<PesamesPrefix>(initial.prefix);
  const [recipientName, setRecipientName] = useState<string>(initial.recipientName);
  const [messageText, setMessageText] = useState<string>(initial.messageText);
  const [dateText, setDateText] = useState<string>(initial.dateText);
  const [includeSignature, setIncludeSignature] = useState<boolean>(initial.includeSignature);
  const [signatureScale, setSignatureScale] = useState<number>(initial.signatureScale);
  const [signerName, setSignerName] = useState<string>(initial.signerName);
  const [signerTitle, setSignerTitle] = useState<string>(initial.signerTitle);
  const [photoMode, setPhotoMode] = useState<PesamesPhotoMode>(initial.photoMode);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoNaturalW, setPhotoNaturalW] = useState<number>(0);
  const [photoNaturalH, setPhotoNaturalH] = useState<number>(0);
  const [photoFileName, setPhotoFileName] = useState<string | null>(null);
  const [photoScale, setPhotoScale] = useState<number>(initial.photoScale);
  const [photoOffsetX, setPhotoOffsetX] = useState<number>(initial.photoOffsetX);
  const [photoOffsetY, setPhotoOffsetY] = useState<number>(initial.photoOffsetY);
  const [circleOffsetX, setCircleOffsetX] = useState<number>(initial.circleOffsetX);
  const [circleOffsetY, setCircleOffsetY] = useState<number>(initial.circleOffsetY);
  const [crossOffsetX, setCrossOffsetX] = useState<number>(initial.crossOffsetX);
  const [crossOffsetY, setCrossOffsetY] = useState<number>(initial.crossOffsetY);

  const [isExportingPng, setIsExportingPng] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tabletDrawer, setTabletDrawer] = useState<'photo' | 'message' | null>(null);
  const [activeCanvasDrag, setActiveCanvasDrag] = useState<'circle' | 'cross' | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cropAreaRef = useRef<HTMLDivElement>(null);
  const previewSvgRef = useRef<SVGSVGElement>(null);
  const activeObjectUrlRef = useRef<string | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);
  const canvasDragRef = useRef<{
    target: 'circle' | 'cross';
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const cropPinchRef = useRef<{ startDist: number; startScale: number } | null>(null);
  const photoScaleRef = useRef<number>(photoScale);
  photoScaleRef.current = photoScale;

  useEffect(() => {
    try {
      const payload: StoredPesamesPrefs = {
        headerTitle,
        prefix,
        recipientName,
        messageText,
        dateText,
        includeSignature,
        signatureScale,
        signerName,
        signerTitle,
        photoMode,
        photoScale,
        photoOffsetX,
        photoOffsetY,
        circleOffsetX,
        circleOffsetY,
        crossOffsetX,
        crossOffsetY,
        migratedRemetentePlaceholder: true,
      };
      setSecureVaultItem(PESAMES_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    headerTitle,
    prefix,
    recipientName,
    messageText,
    dateText,
    includeSignature,
    signatureScale,
    signerName,
    signerTitle,
    photoMode,
    photoScale,
    photoOffsetX,
    photoOffsetY,
    circleOffsetX,
    circleOffsetY,
    crossOffsetX,
    crossOffsetY,
  ]);

  useEffect(() => {
    const handlePurged = () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
      setHeaderTitle('');
      setPrefix('À');
      setRecipientName('');
      setMessageText(DEFAULT_PESAMES_MESSAGE);
      setDateText('');
      setIncludeSignature(false);
      setSignatureScale(1);
      setSignerName('');
      setSignerTitle('');
      setPhotoMode('com_foto');
      setPhotoUrl(null);
      setPhotoNaturalW(0);
      setPhotoNaturalH(0);
      setPhotoFileName(null);
      setPhotoScale(1);
      setPhotoOffsetX(0);
      setPhotoOffsetY(0);
      setCircleOffsetX(0);
      setCircleOffsetY(0);
      setCrossOffsetX(0);
      setCrossOffsetY(0);
      setErrorMsg(null);
    };
    window.addEventListener('siscom:vault-purged', handlePurged);
    return () => window.removeEventListener('siscom:vault-purged', handlePurged);
  }, []);

  useEffect(() => {
    return () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
    };
  }, []);

  // Support two-finger pinch resize directly on the interactive circle framing box
  useEffect(() => {
    const el = cropAreaRef.current;
    if (!el) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        dragRef.current = null;
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        if (dist > 0) {
          cropPinchRef.current = { startDist: dist, startScale: photoScaleRef.current };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && cropPinchRef.current) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const curDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
        const start = cropPinchRef.current;
        if (start.startDist > 0) {
          const next = Math.min(4, Math.max(0.4, start.startScale * (curDist / start.startDist)));
          setPhotoScale(Number(next.toFixed(3)));
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        cropPinchRef.current = null;
      }
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [photoUrl, photoMode]);

  const handleUploadPhoto = (file: File) => {
    setErrorMsg(null);
    if (file.type.toLowerCase() === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
      setErrorMsg('Por segurança, use imagens rasterizadas (PNG, JPG, WEBP ou GIF).');
      return;
    }
    const nextObjectUrl = URL.createObjectURL(file);
    if (!isSafeImageObjectOrDataUrl(nextObjectUrl)) {
      URL.revokeObjectURL(nextObjectUrl);
      setErrorMsg('Formato de URL de imagem inválido.');
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
      }
      activeObjectUrlRef.current = nextObjectUrl;
      setPhotoUrl(nextObjectUrl);
      setPhotoNaturalW(probe.naturalWidth || PESAMES_CIRCLE.diam);
      setPhotoNaturalH(probe.naturalHeight || PESAMES_CIRCLE.diam);
      setPhotoFileName(file.name);
      setPhotoScale(1);
      setPhotoOffsetX(0);
      setPhotoOffsetY(0);
      setPhotoMode('com_foto');
    };
    probe.onerror = () => {
      URL.revokeObjectURL(nextObjectUrl);
      setErrorMsg('Não foi possível abrir esta imagem. Tente outro arquivo.');
    };
    probe.src = nextObjectUrl;
  };

  const handleRemovePhoto = () => {
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setPhotoUrl(null);
    setPhotoNaturalW(0);
    setPhotoNaturalH(0);
    setPhotoFileName(null);
    setPhotoScale(1);
    setPhotoOffsetX(0);
    setPhotoOffsetY(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const circleCx = PESAMES_CIRCLE.cx + circleOffsetX;
  const circleCy = PESAMES_CIRCLE.cy + circleOffsetY;
  const crossCx = PESAMES_CROSS.cx + crossOffsetX;
  const crossCy = PESAMES_CROSS.cy + crossOffsetY;

  const startCanvasElementDrag = (
    target: 'circle' | 'cross',
    e: React.PointerEvent<SVGGElement>
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    canvasDragRef.current = {
      target,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: target === 'circle' ? circleOffsetX : crossOffsetX,
      origY: target === 'circle' ? circleOffsetY : crossOffsetY,
    };
    setActiveCanvasDrag(target);
  };

  const moveCanvasElementDrag = (e: React.PointerEvent<SVGGElement>) => {
    const drag = canvasDragRef.current;
    const svg = previewSvgRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !svg) return;
    e.stopPropagation();
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = ((e.clientX - drag.startClientX) / rect.width) * PESAMES_W_PX;
    const dy = ((e.clientY - drag.startClientY) / rect.height) * PESAMES_H_PX;
    const rawX = drag.origX + dx;
    const snappedX = Math.abs(rawX) <= 12 ? 0 : rawX;
    const rawY = drag.origY + dy;

    if (drag.target === 'circle') {
      const clamped = clampPesamesCircleOffset(snappedX, rawY);
      setCircleOffsetX(clamped.x);
      setCircleOffsetY(clamped.y);
    } else {
      const clamped = clampPesamesCrossOffset(snappedX, rawY);
      setCrossOffsetX(clamped.x);
      setCrossOffsetY(clamped.y);
    }
  };

  const endCanvasElementDrag = (e: React.PointerEvent<SVGGElement>) => {
    if (canvasDragRef.current?.pointerId === e.pointerId) {
      canvasDragRef.current = null;
      setActiveCanvasDrag(null);
    }
  };

  const handleIncludeSignatureChange = (next: boolean) => {
    setIncludeSignature(next);
    if (next && !signerName.trim() && !signerTitle.trim()) {
      setSignerName(DEFAULT_PESAMES_SIGNER_NAME);
      setSignerTitle(DEFAULT_PESAMES_SIGNER_TITLE);
    }
  };

  const hasFooterBlock = useMemo(
    () =>
      Boolean(
        includeSignature || dateText.trim() || signerName.trim() || signerTitle.trim()
      ),
    [includeSignature, dateText, signerName, signerTitle]
  );

  const pesamesSigBox = useMemo(
    () => getPesamesSignatureBox(signatureScale),
    [signatureScale]
  );

  const recipientLine = useMemo(
    () => formatPesamesRecipientLine(prefix, recipientName),
    [prefix, recipientName]
  );

  const fittedRecipient = useMemo(
    () => fitPesamesRecipientText(recipientLine),
    [recipientLine]
  );

  const fittedMessage = useMemo(
    () => fitPesamesMessageText(messageText, hasFooterBlock),
    [messageText, hasFooterBlock]
  );

  const isTemplateModified = useMemo(
    () =>
      headerTitle.trim() !== '' ||
      recipientName.trim() !== '' ||
      messageText !== DEFAULT_PESAMES_MESSAGE ||
      dateText.trim() !== '' ||
      includeSignature ||
      Math.abs(signatureScale - 1) > 0.01 ||
      signerName.trim() !== '' ||
      signerTitle.trim() !== '',
    [
      headerTitle,
      recipientName,
      messageText,
      dateText,
      includeSignature,
      signatureScale,
      signerName,
      signerTitle,
    ]
  );

  const buildPesamesTemplateConfig = () =>
    pesamesToLivreConfig({
      headerTitle,
      recipientLine,
      messageBody: messageText,
      dateText,
      includeSignature,
      signatureScale,
      signerName,
      signerTitle,
    });

  const circlePhotoGeom = useMemo(() => {
    if (!photoUrl || photoNaturalW <= 0 || photoNaturalH <= 0) return null;
    return computeCircleImageGeometry(
      photoNaturalW,
      photoNaturalH,
      circleCx,
      circleCy,
      PESAMES_CIRCLE.diam,
      photoScale,
      photoOffsetX,
      photoOffsetY
    );
  }, [photoUrl, photoNaturalW, photoNaturalH, circleCx, circleCy, photoScale, photoOffsetX, photoOffsetY]);

  const miniCropGeom = useMemo(() => {
    if (!photoUrl || photoNaturalW <= 0 || photoNaturalH <= 0) return null;
    const uiRatio = CROP_UI_DIAM / PESAMES_CIRCLE.diam;
    return computeCircleImageGeometry(
      photoNaturalW,
      photoNaturalH,
      CROP_UI_DIAM / 2,
      CROP_UI_DIAM / 2,
      CROP_UI_DIAM,
      photoScale,
      photoOffsetX * uiRatio,
      photoOffsetY * uiRatio
    );
  }, [photoUrl, photoNaturalW, photoNaturalH, photoScale, photoOffsetX, photoOffsetY]);

  const cardData: PesamesCardData = useMemo(
    () => ({
      headerTitle,
      prefix,
      recipientName,
      messageText,
      dateText,
      includeSignature,
      signatureScale,
      signerName,
      signerTitle,
      photoMode,
      photoUrl,
      photoNaturalW,
      photoNaturalH,
      photoScale,
      photoOffsetX,
      photoOffsetY,
      circleOffsetX,
      circleOffsetY,
      crossOffsetX,
      crossOffsetY,
    }),
    [
      headerTitle,
      prefix,
      recipientName,
      messageText,
      dateText,
      includeSignature,
      signatureScale,
      signerName,
      signerTitle,
      photoMode,
      photoUrl,
      photoNaturalW,
      photoNaturalH,
      photoScale,
      photoOffsetX,
      photoOffsetY,
      circleOffsetX,
      circleOffsetY,
      crossOffsetX,
      crossOffsetY,
    ]
  );

  const handleDownloadPng = async () => {
    setErrorMsg(null);
    setIsExportingPng(true);
    try {
      const blob = await generatePesamesPngBlob(cardData);
      const slug = (recipientLine || 'pesames-story')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 60);
      triggerBlobDownload(blob, `cartao-pesames-${slug || 'story'}.png`);
      void logActivity({
        module: 'cartoes',
        action: 'export_pesames_png',
        summary: `Exportou cartão de pêsames (Stories): ${recipientLine || 'Sem destinatário'}`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao exportar PNG.');
    } finally {
      setIsExportingPng(false);
    }
  };

  useEffect(() => {
    if (externalDownloadSignal > 0) {
      void handleDownloadPng();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDownloadSignal]);

  const cardScaleFactor = PESAMES_CIRCLE.diam / CROP_UI_DIAM;
  const isCircleMoved = circleOffsetX !== 0 || circleOffsetY !== 0;
  const isCrossMoved = crossOffsetX !== 0 || crossOffsetY !== 0;

  const circlePositionControls = (
    <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-[#C6D4CC] font-medium">
          <Crosshair className="w-3.5 h-3.5 text-[#83B499]" />
          <span>Posição do círculo</span>
        </span>
        {isCircleMoved && (
          <button
            type="button"
            onClick={() => {
              setCircleOffsetX(0);
              setCircleOffsetY(0);
            }}
            className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Centralizar</span>
          </button>
        )}
      </div>

      <div className="space-y-2">
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#98A89F]">Horizontal (X)</span>
            <span className="font-mono text-[#E5C17B]">{circleOffsetX}px</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição horizontal do círculo"
            scrubLabel="Círculo (X)"
            scrubValueLabel={`${circleOffsetX}px`}
            min={PESAMES_CIRCLE_OFFSET_BOUNDS.minX}
            max={PESAMES_CIRCLE_OFFSET_BOUNDS.maxX}
            step={2}
            value={circleOffsetX}
            defaultResetValue={0}
            onChange={(next) => setCircleOffsetX(next)}
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#98A89F]">Vertical (Y)</span>
            <span className="font-mono text-[#E5C17B]">{circleOffsetY}px</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição vertical do círculo"
            scrubLabel="Círculo (Y)"
            scrubValueLabel={`${circleOffsetY}px`}
            min={PESAMES_CIRCLE_OFFSET_BOUNDS.minY}
            max={PESAMES_CIRCLE_OFFSET_BOUNDS.maxY}
            step={2}
            value={circleOffsetY}
            defaultResetValue={0}
            onChange={(next) => setCircleOffsetY(next)}
          />
        </label>
      </div>

      <p className="text-[10.5px] text-[#98A89F]">
        Dica: você também pode arrastar o círculo direto sobre o cartão.
      </p>
    </div>
  );

  const crossPositionControls = (
    <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-[#C6D4CC] font-medium">
          <Crosshair className="w-3.5 h-3.5 text-[#E5C17B]" />
          <span>Posição da cruz (†)</span>
        </span>
        {isCrossMoved && (
          <button
            type="button"
            onClick={() => {
              setCrossOffsetX(0);
              setCrossOffsetY(0);
            }}
            className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Centralizar</span>
          </button>
        )}
      </div>

      <div className="space-y-2">
        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#98A89F]">Horizontal (X)</span>
            <span className="font-mono text-[#E5C17B]">{crossOffsetX}px</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição horizontal da cruz"
            scrubLabel="Cruz (X)"
            scrubValueLabel={`${crossOffsetX}px`}
            min={PESAMES_CROSS_OFFSET_BOUNDS.minX}
            max={PESAMES_CROSS_OFFSET_BOUNDS.maxX}
            step={2}
            value={crossOffsetX}
            defaultResetValue={0}
            onChange={(next) => setCrossOffsetX(next)}
          />
        </label>

        <label className="block space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#98A89F]">Vertical (Y)</span>
            <span className="font-mono text-[#E5C17B]">{crossOffsetY}px</span>
          </div>
          <SiscomRangeSlider
            aria-label="Posição vertical da cruz"
            scrubLabel="Cruz (Y)"
            scrubValueLabel={`${crossOffsetY}px`}
            min={PESAMES_CROSS_OFFSET_BOUNDS.minY}
            max={PESAMES_CROSS_OFFSET_BOUNDS.maxY}
            step={2}
            value={crossOffsetY}
            defaultResetValue={0}
            onChange={(next) => setCrossOffsetY(next)}
          />
        </label>
      </div>

      <p className="text-[10.5px] text-[#98A89F]">
        Dica: você também pode arrastar a cruz direto sobre o cartão.
      </p>
    </div>
  );

  const photoCropEditor =
    photoUrl && miniCropGeom ? (
      <div className="siscom-liquid-subcard rounded-xl p-3.5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[#C6D4CC] font-medium">
            <Move className="w-3.5 h-3.5 text-[#83B499]" />
            <span>Ajustar foto no círculo</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setPhotoScale(1);
              setPhotoOffsetX(0);
              setPhotoOffsetY(0);
            }}
            className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Centralizar</span>
          </button>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <div
            ref={cropAreaRef}
            onPointerDown={(e) => {
              if (e.button !== 0 && e.pointerType === 'mouse') return;
              e.currentTarget.setPointerCapture(e.pointerId);
              dragRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                origOffsetX: photoOffsetX,
                origOffsetY: photoOffsetY,
              };
            }}
            onPointerMove={(e) => {
              const drag = dragRef.current;
              if (!drag || drag.pointerId !== e.pointerId || cropPinchRef.current) return;
              const dx = (e.clientX - drag.startX) * cardScaleFactor;
              const dy = (e.clientY - drag.startY) * cardScaleFactor;
              setPhotoOffsetX(
                Math.min(500, Math.max(-500, Math.round(drag.origOffsetX + dx)))
              );
              setPhotoOffsetY(
                Math.min(500, Math.max(-500, Math.round(drag.origOffsetY + dy)))
              );
            }}
            onPointerUp={(e) => {
              if (dragRef.current?.pointerId === e.pointerId) {
                dragRef.current = null;
              }
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.08 : -0.08;
              setPhotoScale((prev) =>
                Math.min(4, Math.max(0.4, Number((prev + delta).toFixed(3))))
              );
            }}
            style={{
              width: `${CROP_UI_DIAM}px`,
              height: `${CROP_UI_DIAM}px`,
              touchAction: 'none',
            }}
            className="relative rounded-full overflow-hidden border-2 border-[#83B499]/55 bg-[#141414] cursor-grab active:cursor-grabbing select-none shadow-inner"
          >
            <img
              src={photoUrl}
              alt="Ajuste da foto no círculo"
              draggable={false}
              style={{
                position: 'absolute',
                left: `${miniCropGeom.x}px`,
                top: `${miniCropGeom.y}px`,
                width: `${miniCropGeom.width}px`,
                height: `${miniCropGeom.height}px`,
                maxWidth: 'none',
                pointerEvents: 'none',
              }}
            />
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[#98A89F]">Zoom da foto</span>
            <span className="font-mono text-[#E5C17B]">
              {Math.round(photoScale * 100)}%
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setPhotoScale((prev) =>
                  Math.max(0.4, Number((prev - 0.1).toFixed(2)))
                )
              }
              aria-label="Diminuir foto"
              className="siscom-btn siscom-btn-secondary !min-h-[38px] !w-[38px] !px-0 shrink-0"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>

            <SiscomRangeSlider
              aria-label="Redimensionar foto no círculo"
              scrubLabel="Zoom da foto"
              scrubValueLabel={`${Math.round(photoScale * 100)}%`}
              min={0.4}
              max={4}
              step={0.02}
              value={photoScale}
              defaultResetValue={1}
              onChange={(next) => setPhotoScale(next)}
              className="flex-1"
            />

            <button
              type="button"
              onClick={() =>
                setPhotoScale((prev) =>
                  Math.min(4, Number((prev + 0.1).toFixed(2)))
                )
              }
              aria-label="Aumentar foto"
              className="siscom-btn siscom-btn-secondary !min-h-[38px] !w-[38px] !px-0 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const isDefaultMessage = messageText === DEFAULT_PESAMES_MESSAGE;

  const messageEditor = (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="siscom-field-label !text-[11px]">Mensagem de pêsames</span>
        {!isDefaultMessage && (
          <button
            type="button"
            onClick={() => setMessageText(DEFAULT_PESAMES_MESSAGE)}
            className="inline-flex items-center gap-1 text-[11px] text-[#83B499] hover:text-[#A8D6BC] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Padrão</span>
          </button>
        )}
      </div>

      <textarea
        rows={6}
        aria-label="Mensagem de pêsames"
        value={messageText}
        onChange={(e) => setMessageText(e.target.value)}
        placeholder="Digite a mensagem de pêsames..."
        className="siscom-input !min-h-[138px] py-2.5 text-xs leading-relaxed resize-y"
      />

      {fittedMessage.shrunk && (
        <p className="text-[11px] text-[#83B499]">
          Tamanho da fonte ajustado automaticamente ({fittedMessage.lines.length} linhas).
        </p>
      )}
    </div>
  );

  const extraTextAndSignatureEditor = (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2.5">
        <label className="block space-y-1">
          <span className="siscom-field-label !text-[11px]">Título superior (opcional)</span>
          <input
            type="text"
            value={headerTitle}
            onChange={(e) => setHeaderTitle(e.target.value)}
            placeholder="Ex.: NOTA DE PESAR"
            className="siscom-input !min-h-[38px] text-xs uppercase"
          />
        </label>

        <label className="block space-y-1">
          <span className="siscom-field-label !text-[11px]">Data / local (opcional)</span>
          <input
            type="text"
            value={dateText}
            onChange={(e) => setDateText(e.target.value)}
            placeholder="Ex.: Vila Militar, RJ, 09 de Dezembro de 2026"
            className="siscom-input !min-h-[38px] text-xs"
          />
        </label>
      </div>

      <div className="border-t border-white/8 pt-3.5">
        <CommanderSignatureControls
          includeSignature={includeSignature}
          onIncludeSignatureChange={handleIncludeSignatureChange}
          signatureScale={signatureScale}
          onSignatureScaleChange={setSignatureScale}
          signerName={signerName}
          onSignerNameChange={setSignerName}
          signerTitle={signerTitle}
          onSignerTitleChange={setSignerTitle}
          defaultSignerName={DEFAULT_PESAMES_SIGNER_NAME}
          defaultSignerTitle={DEFAULT_PESAMES_SIGNER_TITLE}
        />
      </div>

      <div className="border-t border-white/8 pt-3.5">
        <SaveAsTemplateButton
          isModified={isTemplateModified}
          suggestedName={headerTitle.trim() || 'Nota de Pesar Personalizada'}
          buildConfig={buildPesamesTemplateConfig}
        />
      </div>
    </div>
  );

  const activeTabletDrawer: TabletWorkspaceDrawer | null =
    tabletDrawer === 'photo' && photoMode === 'com_foto'
      ? {
          title: 'Foto e Posição do Círculo',
          anchor: 'top',
          onClose: () => setTabletDrawer(null),
          content: (
            <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
              {photoCropEditor}
              {circlePositionControls}
            </div>
          ),
        }
      : tabletDrawer === 'message'
        ? {
            title: 'Textos, Assinatura e Cruz',
            anchor: 'bottom',
            onClose: () => setTabletDrawer(null),
            headerAction: !isDefaultMessage ? (
              <button
                type="button"
                onClick={() => setMessageText(DEFAULT_PESAMES_MESSAGE)}
                className="min-h-[30px] px-2.5 rounded-lg inline-flex items-center gap-1 text-xs text-[#83B499] bg-white/[0.05] border border-white/[0.1] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Padrão</span>
              </button>
            ) : undefined,
            content: (
              <div className="space-y-3.5 max-h-[52vh] overflow-y-auto pr-1">
                {messageEditor}
                <div className="border-t border-white/8 pt-3.5">
                  {extraTextAndSignatureEditor}
                </div>
                <div className="border-t border-white/8 pt-3.5">
                  {crossPositionControls}
                </div>
              </div>
            ),
          }
        : null;

  const { isDraggingFiles } = useWindowFileDrop({
    enabled: true,
    onDropFiles: (files) => {
      const imageFile = files.find((f) => f.type.startsWith('image/')) || files[0];
      if (!imageFile) return;
      setPhotoMode('com_foto');
      handleUploadPhoto(imageFile);
      setTabletDrawer('photo');
    },
  });

  const fadeStartY = PESAMES_HERO_TOP_OFFSET_PX + 530;
  const fadeEndY = PESAMES_HERO_TOP_OFFSET_PX + PESAMES_HERO_VISIBLE_H_PX;
  const showCenterSnapGuide =
    (activeCanvasDrag === 'circle' && circleOffsetX === 0) ||
    (activeCanvasDrag === 'cross' && crossOffsetX === 0);

  return (
    <>
      <FileDropOverlay
        visible={isDraggingFiles}
        title="Solte a foto para o cartão de pêsames"
        subtitle="A imagem será posicionada automaticamente no círculo do cartão"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            handleUploadPhoto(file);
            setTabletDrawer('photo');
          }
        }}
      />

      <WorkspaceSplitLayout
        sidebarWidthClass="lg:w-[300px] xl:w-[325px]"
        rightSidebarWidthClass="lg:w-[290px] xl:w-[310px]"
        tabletDrawer={activeTabletDrawer}
        tabletTopBar={
          <TabletRibbonRow className="justify-between">
            <TabletRibbonGroup>
              <CartaoModelSwitcherTablet />

              <TabletRibbonDivider />

              <TabletRibbonSegment
                ariaLabel="Modo de foto"
                value={photoMode}
                onChange={(next) => {
                  setPhotoMode(next);
                  if (next === 'sem_foto' && tabletDrawer === 'photo') setTabletDrawer(null);
                }}
                options={[
                  { value: 'sem_foto', label: 'Sem foto' },
                  { value: 'com_foto', label: 'Com foto' },
                ]}
              />

              {photoMode === 'com_foto' && (
                <>
                  <TabletRibbonButton
                    variant="gold"
                    onClick={() => fileInputRef.current?.click()}
                    icon={<Upload className="w-3.5 h-3.5" />}
                  >
                    {photoUrl ? 'Trocar foto' : 'Enviar foto'}
                  </TabletRibbonButton>

                  <TabletRibbonButton
                    chevron
                    open={tabletDrawer === 'photo'}
                    onClick={() =>
                      setTabletDrawer((prev) => (prev === 'photo' ? null : 'photo'))
                    }
                    icon={<Move className="w-3.5 h-3.5 text-[#83B499]" />}
                  >
                    Círculo
                  </TabletRibbonButton>

                  {photoUrl && (
                    <TabletRibbonIconButton
                      onClick={() => {
                        if (tabletDrawer === 'photo') setTabletDrawer(null);
                        handleRemovePhoto();
                      }}
                      aria-label="Remover foto"
                      className="!text-red-300 hover:!bg-red-950/60"
                    >
                      <Trash2 className="w-4 h-4" />
                    </TabletRibbonIconButton>
                  )}
                </>
              )}
            </TabletRibbonGroup>

            <TabletRibbonGroup>
              {errorMsg && (
                <button
                  type="button"
                  onClick={() => setErrorMsg(null)}
                  className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border bg-red-950/60 border-red-400/35 text-red-200 whitespace-nowrap cursor-pointer"
                >
                  {errorMsg}
                </button>
              )}

              <TabletRibbonButton
                variant="primary"
                onClick={handleDownloadPng}
                disabled={isExportingPng}
                icon={
                  isExportingPng ? (
                    <SiscomSpinner className="w-3.5 h-3.5" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )
                }
              >
                {isExportingPng ? 'Gerando...' : 'Baixar PNG'}
              </TabletRibbonButton>
            </TabletRibbonGroup>
          </TabletRibbonRow>
        }
        tabletBottomBar={
          <TabletRibbonRow>
            <TabletRibbonGroup>
              <TabletRibbonSegment
                ariaLabel="Tratamento"
                value={prefix}
                onChange={setPrefix}
                options={[
                  { value: 'À', label: 'À' },
                  { value: 'AO', label: 'AO' },
                  { value: 'NENHUM', label: 'Nenhum' },
                ]}
              />
            </TabletRibbonGroup>

            <TabletRibbonDivider />

            <div className="flex-1 min-w-[200px] flex items-center gap-2">
              <span className="text-[11px] font-medium text-[#A2B1A8] whitespace-nowrap shrink-0">
                Destinatário
              </span>
              <input
                type="text"
                aria-label="Nome do destinatário (opcional)"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Opcional (vazio = sem remetente)"
                className="siscom-input flex-1 !min-h-[40px] !rounded-xl text-xs sm:text-sm uppercase"
              />
            </div>

            <TabletRibbonDivider />

            <TabletRibbonButton
              chevron
              open={tabletDrawer === 'message'}
              onClick={() =>
                setTabletDrawer((prev) => (prev === 'message' ? null : 'message'))
              }
              icon={<MessageSquareText className="w-3.5 h-3.5 text-[#83B499]" />}
            >
              Texto & Assin.
            </TabletRibbonButton>

            <SaveAsTemplateButton
              compact
              isModified={isTemplateModified}
              suggestedName={headerTitle.trim() || 'Nota de Pesar Personalizada'}
              buildConfig={buildPesamesTemplateConfig}
            />
          </TabletRibbonRow>
        }
        sidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
            {/* Card Model Switcher */}
            <CartaoModelSwitcherSidebar />

            {/* Photo Option: Sem foto / Com foto + Upload + Circular Resizing + Circle Position */}
            <section className="space-y-3.5 border-t border-white/8 pt-4">
              <span className="siscom-field-label">Foto no cartão</span>

              <SiscomSegmentedTabs
                layoutId="pesames-photo-mode"
                ariaLabel="Modo de foto no cartão"
                value={photoMode}
                onChange={setPhotoMode}
                options={[
                  { value: 'sem_foto', label: 'Sem foto' },
                  { value: 'com_foto', label: 'Com foto' },
                ]}
              />

              <AnimatePresence initial={false}>
                {photoMode === 'com_foto' && (
                  <motion.div
                    key="pesames-photo-controls"
                    variants={fadeSlideVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    className="space-y-3.5"
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 min-h-[44px] rounded-lg border border-dashed border-white/25 bg-black/25 hover:bg-black/38 hover:border-[#E5C17B]/55 backdrop-blur-md px-3 py-2 flex items-center justify-center gap-2 text-xs sm:text-sm font-medium text-[#E4EAE6] transition-all active:scale-[0.985] min-w-0 cursor-pointer"
                      >
                        <Upload className="w-4 h-4 text-[#83B499] shrink-0" />
                        <span className="truncate">
                          {photoFileName ? `Trocar (${photoFileName})` : 'Enviar foto'}
                        </span>
                      </button>

                      {photoUrl && (
                        <button
                          type="button"
                          onClick={handleRemovePhoto}
                          title="Remover foto"
                          aria-label="Remover foto"
                          className="siscom-btn siscom-btn-danger !min-h-[44px] !w-11 !px-0 shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {photoCropEditor}
                    {circlePositionControls}
                  </motion.div>
                )}
              </AnimatePresence>
            </section>

            {/* Export PNG Action */}
            <section className="space-y-2.5 border-t border-white/8 pt-4">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={isExportingPng}
                className="siscom-btn siscom-btn-primary w-full text-sm"
              >
                {isExportingPng ? (
                  <SiscomSpinner className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{isExportingPng ? 'Gerando...' : 'Baixar PNG (Stories)'}</span>
              </button>

              <AnimatePresence>
                {errorMsg && (
                  <SiscomAlert tone="error" onDismiss={() => setErrorMsg(null)}>
                    {errorMsg}
                  </SiscomAlert>
                )}
              </AnimatePresence>
            </section>
          </div>
        }
        rightSidebar={
          <div className="metal-surface lg:bg-transparent lg:border-0 lg:shadow-none rounded-xl lg:rounded-none p-4 sm:p-5 lg:p-1 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/[0.07]">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E5C17B]">
                Texto & Elementos
              </span>
              <span className="font-mono text-[10px] text-[#98A89F]">
                Stories {PESAMES_W_PX}×{PESAMES_H_PX}
              </span>
            </div>

            {/* Editable Optional Recipient (À / AO / Nenhum + Nome) */}
            <section className="space-y-3.5">
              <span className="siscom-field-label">Destinatário (opcional)</span>

              <div className="space-y-1.5">
                <span className="siscom-field-label !text-[11px]">Tratamento</span>
                <SiscomSegmentedTabs
                  layoutId="pesames-prefix-tabs"
                  size="sm"
                  ariaLabel="Tratamento"
                  value={prefix}
                  onChange={setPrefix}
                  options={[
                    { value: 'À', label: 'À' },
                    { value: 'AO', label: 'AO' },
                    { value: 'NENHUM', label: 'Nenhum' },
                  ]}
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <span className="siscom-field-label !text-[11px]">Nome / Remetente</span>
                <div className="relative">
                  <input
                    type="text"
                    aria-label="Nome ou remetente (opcional)"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Deixe vazio para não exibir"
                    className={`siscom-input !min-h-[42px] text-xs sm:text-sm uppercase ${
                      recipientName ? '!pr-9' : ''
                    }`}
                  />
                  {recipientName && (
                    <button
                      type="button"
                      onClick={() => setRecipientName('')}
                      aria-label="Limpar destinatário"
                      title="Remover destinatário"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md inline-flex items-center justify-center text-[#98A89F] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Editable Condolence Message */}
            <section className="border-t border-white/8 pt-4">
              {messageEditor}
            </section>

            {/* Optional Header Title, Date, Commander Signature & Save As Template */}
            <section className="border-t border-white/8 pt-4">
              {extraTextAndSignatureEditor}
            </section>

            {/* Movable Cross Position */}
            <section className="border-t border-white/8 pt-4">
              {crossPositionControls}
            </section>

            <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between text-[11px] text-[#98A89F]">
              <span>Pêsames · {photoMode === 'com_foto' ? 'Com foto' : 'Sem foto'}</span>
              <span className="font-mono text-[#E5C17B]">9:16 PNG</span>
            </div>
          </div>
        }
      >
        <div className="w-full min-h-full flex flex-col items-center">
          <PinchZoomSheetFrame
            maxWidthClass="max-w-[400px]"
            sheetAspectRatio={PESAMES_W_PX / PESAMES_H_PX}
            className="rounded-xl shadow-2xl border border-white/10 bg-black"
          >
            <svg
              ref={previewSvgRef}
              viewBox={`0 0 ${PESAMES_W_PX} ${PESAMES_H_PX}`}
              className="w-full h-auto bg-black block select-none"
              role="img"
              aria-label={`Pré-visualização do cartão de pêsames Stories${recipientLine ? ` para ${recipientLine}` : ''}`}
            >
              <defs>
                <linearGradient id="pesames-sky-extension" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#858585" />
                  <stop offset="100%" stopColor="#8E8E8E" />
                </linearGradient>

                <clipPath id="pesames-hero-slice-clip">
                  <rect
                    x={0}
                    y={PESAMES_HERO_TOP_OFFSET_PX}
                    width={PESAMES_W_PX}
                    height={PESAMES_HERO_VISIBLE_H_PX}
                  />
                </clipPath>

                <linearGradient id="pesames-hero-bottom-fade" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#000000" stopOpacity={0} />
                  <stop offset="62%" stopColor="#000000" stopOpacity={1} />
                  <stop offset="100%" stopColor="#000000" stopOpacity={1} />
                </linearGradient>

                <clipPath id="pesames-photo-circle-clip">
                  <circle cx={circleCx} cy={circleCy} r={PESAMES_CIRCLE.r} />
                </clipPath>
              </defs>

              {/* Solid Black Stories Base (1080 x 1920) */}
              <rect x={0} y={0} width={PESAMES_W_PX} height={PESAMES_H_PX} fill="#000000" />

              {/* Seamless Top Sky Extension (Stories header safe zone) */}
              <rect
                x={0}
                y={0}
                width={PESAMES_W_PX}
                height={PESAMES_HERO_TOP_OFFSET_PX + 6}
                fill="url(#pesames-sky-extension)"
              />

              {/* Unstretched 1:1 Aerial Hero Photo + Mourning Ribbon */}
              <g clipPath="url(#pesames-hero-slice-clip)">
                <image
                  href={PESAMES_BG_ASSET}
                  x={0}
                  y={PESAMES_HERO_TOP_OFFSET_PX}
                  width={PESAMES_W_PX}
                  height={PESAMES_SOURCE_H_PX}
                  preserveAspectRatio="none"
                />
              </g>

              {/* Seamless Bottom Fade merging photo into black Story area */}
              <rect
                x={0}
                y={fadeStartY}
                width={PESAMES_W_PX}
                height={fadeEndY - fadeStartY + 10}
                fill="url(#pesames-hero-bottom-fade)"
              />

              {/* Bottom 1º BI Mec Crest */}
              <image
                href={CARTOES_ASSETS.distintivo1BiMec}
                x={PESAMES_CREST_BOX.x}
                y={PESAMES_CREST_BOX.y}
                width={PESAMES_CREST_BOX.width}
                height={PESAMES_CREST_BOX.height}
                preserveAspectRatio="xMidYMid meet"
              />

              {/* Subtle Vertical Center Snap Guide while dragging */}
              {showCenterSnapGuide && (
                <line
                  className="no-print pointer-events-none"
                  x1={PESAMES_W_PX / 2}
                  y1={0}
                  x2={PESAMES_W_PX / 2}
                  y2={PESAMES_H_PX}
                  stroke="rgba(229, 193, 123, 0.55)"
                  strokeWidth={2.5}
                  strokeDasharray="12 10"
                />
              )}

              {/* Movable Circular Photo Frame when "Com foto" */}
              {photoMode === 'com_foto' && (
                <g
                  style={{ touchAction: 'none' }}
                  onPointerDown={(e) => startCanvasElementDrag('circle', e)}
                  onPointerMove={moveCanvasElementDrag}
                  onPointerUp={endCanvasElementDrag}
                  onPointerCancel={endCanvasElementDrag}
                  className="cursor-grab active:cursor-grabbing"
                >
                  {photoUrl && circlePhotoGeom ? (
                    <g clipPath="url(#pesames-photo-circle-clip)">
                      <rect
                        x={circleCx - PESAMES_CIRCLE.r}
                        y={circleCy - PESAMES_CIRCLE.r}
                        width={PESAMES_CIRCLE.diam}
                        height={PESAMES_CIRCLE.diam}
                        fill="#111111"
                      />
                      <image
                        href={photoUrl}
                        x={circlePhotoGeom.x}
                        y={circlePhotoGeom.y}
                        width={circlePhotoGeom.width}
                        height={circlePhotoGeom.height}
                        preserveAspectRatio="none"
                      />
                    </g>
                  ) : (
                    <g>
                      <circle
                        cx={circleCx}
                        cy={circleCy}
                        r={PESAMES_CIRCLE.r}
                        fill="rgba(12, 16, 14, 0.55)"
                        stroke="rgba(255, 255, 255, 0.45)"
                        strokeWidth={3}
                        strokeDasharray="12 10"
                      />
                      <text
                        x={circleCx}
                        y={circleCy}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="rgba(255, 255, 255, 0.72)"
                        fontFamily="'Plus Jakarta Sans', Arial, sans-serif"
                        fontSize={26}
                        fontWeight={500}
                      >
                        Envie uma foto
                      </text>
                    </g>
                  )}

                  {/* Active drag ring indicator (never exported) */}
                  {activeCanvasDrag === 'circle' && (
                    <circle
                      className="no-print pointer-events-none"
                      cx={circleCx}
                      cy={circleCy}
                      r={PESAMES_CIRCLE.r + 4}
                      fill="none"
                      stroke="#E5C17B"
                      strokeWidth={4}
                      strokeDasharray="14 10"
                    />
                  )}
                </g>
              )}

              {/* Optional Header Title above Recipient */}
              {headerTitle.trim() && (
                <text
                  x={PESAMES_W_PX / 2}
                  y={PESAMES_HEADER_TITLE_Y_PX}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontFamily="'Plus Jakarta Sans', 'Manrope', Arial, sans-serif"
                  fontWeight={600}
                  fontSize={30}
                  letterSpacing={3.3}
                  textLength={
                    headerTitle.trim().length * 22 > 920 ? 920 : undefined
                  }
                  lengthAdjust="spacingAndGlyphs"
                >
                  {headerTitle.trim().toUpperCase()}
                </text>
              )}

              {/* Optional Recipient Line (À / AO / Nenhum + Nome) */}
              {fittedRecipient.lines.map((line, idx) => {
                const startY =
                  PESAMES_RECIPIENT_Y_PX -
                  ((fittedRecipient.lines.length - 1) * fittedRecipient.lineHeightPx) / 2;
                return (
                  <text
                    key={idx}
                    x={PESAMES_W_PX / 2}
                    y={
                      fittedRecipient.lines.length === 1
                        ? PESAMES_RECIPIENT_Y_PX
                        : startY + idx * fittedRecipient.lineHeightPx
                    }
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill="#FFFFFF"
                    fontFamily="'Plus Jakarta Sans', 'Manrope', Arial, sans-serif"
                    fontWeight={400}
                    fontSize={fittedRecipient.fontSizePx}
                    letterSpacing={fittedRecipient.letterSpacingPx}
                  >
                    {line}
                  </text>
                );
              })}

              {/* Movable Crisp White Vector Cross (†) */}
              <g
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => startCanvasElementDrag('cross', e)}
                onPointerMove={moveCanvasElementDrag}
                onPointerUp={endCanvasElementDrag}
                onPointerCancel={endCanvasElementDrag}
                className="cursor-grab active:cursor-grabbing"
              >
                {/* Generous invisible hit box for easy dragging */}
                <rect
                  x={crossCx - 48}
                  y={crossCy - 48}
                  width={96}
                  height={96}
                  fill="transparent"
                />
                {activeCanvasDrag === 'cross' && (
                  <rect
                    className="no-print pointer-events-none"
                    x={crossCx - 30}
                    y={crossCy - 34}
                    width={60}
                    height={68}
                    rx={8}
                    fill="rgba(229, 193, 123, 0.12)"
                    stroke="#E5C17B"
                    strokeWidth={3}
                    strokeDasharray="8 6"
                  />
                )}
                {/* Vertical bar */}
                <rect
                  x={crossCx - PESAMES_CROSS.thickness / 2}
                  y={crossCy - PESAMES_CROSS.height / 2}
                  width={PESAMES_CROSS.thickness}
                  height={PESAMES_CROSS.height}
                  fill="#FFFFFF"
                />
                {/* Horizontal bar */}
                <rect
                  x={crossCx - PESAMES_CROSS.width / 2}
                  y={crossCy + PESAMES_CROSS.barYOffset - PESAMES_CROSS.thickness / 2}
                  width={PESAMES_CROSS.width}
                  height={PESAMES_CROSS.thickness}
                  fill="#FFFFFF"
                />
              </g>

              {/* Editable Condolence Message Body */}
              {fittedMessage.lines.map((line, idx) => (
                <text
                  key={`msg-${idx}`}
                  x={PESAMES_W_PX / 2}
                  y={line.yPx}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontFamily="'Plus Jakarta Sans', 'Manrope', Arial, sans-serif"
                  fontWeight={400}
                  fontSize={fittedMessage.fontSizePx}
                >
                  {line.text}
                </text>
              ))}

              {/* Optional Date Line */}
              {dateText.trim() && (
                <text
                  x={PESAMES_W_PX / 2}
                  y={PESAMES_DATE_Y_PX}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#E5E7EB"
                  fontFamily="'Plus Jakarta Sans', 'Manrope', Arial, sans-serif"
                  fontStyle="italic"
                  fontWeight={400}
                  fontSize={26}
                  textLength={dateText.trim().length * 14 > 920 ? 920 : undefined}
                  lengthAdjust="spacingAndGlyphs"
                >
                  {dateText.trim()}
                </text>
              )}

              {/* Optional Commander Signature (inverted to pure white for black Story background) */}
              {includeSignature && (
                <image
                  href={CARTOES_ASSETS.assinaturaCmt}
                  x={pesamesSigBox.x}
                  y={pesamesSigBox.y}
                  width={pesamesSigBox.width}
                  height={pesamesSigBox.height}
                  preserveAspectRatio="xMidYMid meet"
                  style={{ filter: 'invert(1) brightness(2)' }}
                />
              )}

              {/* Optional Signer Name & Title */}
              {signerName.trim() && (
                <text
                  x={PESAMES_W_PX / 2}
                  y={PESAMES_SIGNER_NAME_Y_PX}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontFamily='"Times New Roman", Georgia, serif'
                  fontWeight={700}
                  fontSize={28}
                  textLength={signerName.trim().length * 16 > 920 ? 920 : undefined}
                  lengthAdjust="spacingAndGlyphs"
                >
                  {signerName.trim()}
                </text>
              )}
              {signerTitle.trim() && (
                <text
                  x={PESAMES_W_PX / 2}
                  y={PESAMES_SIGNER_TITLE_Y_PX}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#E5E7EB"
                  fontFamily='"Times New Roman", Georgia, serif'
                  fontWeight={400}
                  fontSize={23}
                  textLength={signerTitle.trim().length * 12 > 920 ? 920 : undefined}
                  lengthAdjust="spacingAndGlyphs"
                >
                  {signerTitle.trim()}
                </text>
              )}
            </svg>
          </PinchZoomSheetFrame>
        </div>
      </WorkspaceSplitLayout>
    </>
  );
};
