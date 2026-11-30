import React, { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';

export interface WindowFileDropOptions {
  /** Whether this drop target is currently active and accepting files. */
  enabled?: boolean;
  /** Higher priority targets (e.g., modals = 100) take precedence over page targets (default = 10). */
  priority?: number;
  /** Callback invoked when one or more files are dropped anywhere in the window. */
  onDropFiles: (files: File[]) => void;
}

interface DropRegistration {
  id: number;
  priority: number;
  enabled: boolean;
  onDropFiles: (files: File[]) => void;
  setDragging: (dragging: boolean) => void;
}

let nextRegistrationId = 1;
const registrations: DropRegistration[] = [];
const handledDropEvents = new WeakSet<Event>();
let listenersInstalled = false;
let dragDepth = 0;
let currentActiveDragId: number | null = null;

export function isFileDragEvent(e: DragEvent | React.DragEvent): boolean {
  const dt = e.dataTransfer;
  if (!dt) return false;
  if (
    dt.types &&
    Array.from(dt.types).some(
      (type) => type === 'Files' || type === 'application/x-moz-file'
    )
  ) {
    return true;
  }
  if (dt.items && Array.from(dt.items).some((item) => item.kind === 'file')) {
    return true;
  }
  return Boolean(dt.files && dt.files.length > 0);
}

export function extractDroppedFiles(
  dataTransfer: DataTransfer | null | undefined
): File[] {
  if (!dataTransfer) return [];
  const files: File[] = [];
  if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (let i = 0; i < dataTransfer.files.length; i++) {
      const f = dataTransfer.files[i];
      if (f) files.push(f);
    }
  }
  if (files.length === 0 && dataTransfer.items && dataTransfer.items.length > 0) {
    for (let i = 0; i < dataTransfer.items.length; i++) {
      const item = dataTransfer.items[i];
      if (item && item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
  }
  return files;
}

export function markDropEventHandled(nativeEvent: Event): void {
  handledDropEvents.add(nativeEvent);
  resetAllDragging();
}

function getTopActiveRegistration(): DropRegistration | null {
  let winner: DropRegistration | null = null;
  for (let i = 0; i < registrations.length; i++) {
    const reg = registrations[i];
    if (!reg.enabled) continue;
    if (!winner || reg.priority >= winner.priority) {
      winner = reg;
    }
  }
  return winner;
}

function setActiveDraggingTarget(targetId: number | null): void {
  if (currentActiveDragId === targetId) return;
  const prevId = currentActiveDragId;
  currentActiveDragId = targetId;
  for (let i = 0; i < registrations.length; i++) {
    const reg = registrations[i];
    if (reg.id === prevId && reg.id !== targetId) {
      reg.setDragging(false);
    } else if (reg.id === targetId) {
      reg.setDragging(true);
    }
  }
}

function resetAllDragging(): void {
  dragDepth = 0;
  setActiveDraggingTarget(null);
}

export function installGlobalFileDropGuard(): void {
  if (listenersInstalled || typeof window === 'undefined') return;
  listenersInstalled = true;

  const handleDragEnter = (e: DragEvent) => {
    if (!isFileDragEvent(e)) return;
    e.preventDefault();
    dragDepth += 1;
    const top = getTopActiveRegistration();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = top ? 'copy' : 'none';
    }
    setActiveDraggingTarget(top ? top.id : null);
  };

  const handleDragOver = (e: DragEvent) => {
    if (!isFileDragEvent(e)) return;
    e.preventDefault();
    const top = getTopActiveRegistration();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = top ? 'copy' : 'none';
    }
    setActiveDraggingTarget(top ? top.id : null);
  };

  const handleDragLeave = (e: DragEvent) => {
    if (!isFileDragEvent(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    const leftWindow =
      dragDepth === 0 ||
      e.relatedTarget === null ||
      e.clientX <= 0 ||
      e.clientY <= 0 ||
      e.clientX >= window.innerWidth ||
      e.clientY >= window.innerHeight;
    if (leftWindow) {
      resetAllDragging();
    }
  };

  const handleDrop = (e: DragEvent) => {
    if (!isFileDragEvent(e)) return;
    // Always prevent the browser from navigating/opening the dropped file in a new tab
    e.preventDefault();
    const alreadyHandled = handledDropEvents.has(e);
    const top = getTopActiveRegistration();
    resetAllDragging();

    if (alreadyHandled || !top) return;

    const files = extractDroppedFiles(e.dataTransfer);
    if (files.length > 0) {
      handledDropEvents.add(e);
      top.onDropFiles(files);
    }
  };

  const handleDragEnd = () => {
    resetAllDragging();
  };

  const handleBlur = () => {
    resetAllDragging();
  };

  window.addEventListener('dragenter', handleDragEnter, false);
  window.addEventListener('dragover', handleDragOver, false);
  window.addEventListener('dragleave', handleDragLeave, false);
  window.addEventListener('drop', handleDrop, false);
  window.addEventListener('dragend', handleDragEnd, false);
  window.addEventListener('blur', handleBlur, false);
}

/**
 * Registers the current screen or modal as a full-window file drop target.
 * Prevents the browser from opening dragged files in a new tab and forwards
 * dropped files straight to `onDropFiles`.
 */
export function useWindowFileDrop({
  enabled = true,
  priority = 10,
  onDropFiles,
}: WindowFileDropOptions): { isDraggingFiles: boolean } {
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const callbackRef = useRef(onDropFiles);
  callbackRef.current = onDropFiles;

  const regRef = useRef<DropRegistration | null>(null);

  useEffect(() => {
    installGlobalFileDropGuard();

    const reg: DropRegistration = {
      id: nextRegistrationId++,
      priority,
      enabled,
      onDropFiles: (files) => callbackRef.current(files),
      setDragging: setIsDraggingFiles,
    };
    regRef.current = reg;
    registrations.push(reg);

    return () => {
      const idx = registrations.findIndex((item) => item.id === reg.id);
      if (idx >= 0) {
        registrations.splice(idx, 1);
      }
      if (currentActiveDragId === reg.id) {
        currentActiveDragId = null;
      }
      regRef.current = null;
      setIsDraggingFiles(false);
    };
  }, [priority]);

  useEffect(() => {
    if (!regRef.current) return;
    regRef.current.enabled = enabled;
    if (!enabled && currentActiveDragId === regRef.current.id) {
      setActiveDraggingTarget(null);
    }
  }, [enabled]);

  return { isDraggingFiles };
}

interface FileDropOverlayProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  zIndexClass?: string;
}

export const FileDropOverlay: React.FC<FileDropOverlayProps> = ({
  visible,
  title = 'Solte o arquivo aqui',
  subtitle = 'O arquivo será importado diretamente para o SISCOM',
  zIndexClass = 'z-[90]',
}) => {
  if (!visible) return null;

  return (
    <div
      onClick={() => resetAllDragging()}
      className={`fixed inset-0 ${zIndexClass} pointer-events-none flex items-center justify-center p-4 bg-[#070E0A]/72 backdrop-blur-sm`}
    >
      <div className="w-full max-w-md rounded-2xl border-2 border-dashed border-[#E5C17B] bg-[#101C16]/95 shadow-[0_24px_70px_-12px_rgba(0,0,0,0.85)] px-6 py-8 flex flex-col items-center justify-center gap-3 text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#C9A961]/18 border border-[#E5C17B]/45 flex items-center justify-center text-[#E5C17B]">
          <Upload className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <p className="font-display text-base sm:text-lg font-semibold text-[#F4E6C4]">
            {title}
          </p>
          <p className="text-xs text-[#B7C2BC]">{subtitle}</p>
        </div>
      </div>
    </div>
  );
};
