export type PdfDeliveryMode = 'download' | 'share';

export type PdfShareResult = 'downloaded' | 'shared' | 'cancelled' | 'fallback-downloaded';

/**
 * Triggers a standard browser file download from a Blob.
 */
export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Shares a file Blob via the OS native share sheet (WhatsApp, e-mail, Drive, etc.)
 * using the Web Share API (`navigator.share`).
 *
 * - Returns `'shared'` when the native share sheet completes.
 * - Returns `'cancelled'` when the user dismisses the share sheet.
 * - Falls back seamlessly to downloading the file and returns `'fallback-downloaded'`
 *   on desktop browsers that do not support `navigator.share({ files })`.
 */
export async function shareFileBlob(
  blob: Blob,
  filename: string,
  title?: string
): Promise<'shared' | 'cancelled' | 'fallback-downloaded'> {
  const mimeType = blob.type || 'application/pdf';

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: mimeType });
      const shareData: ShareData = {
        files: [file],
        title: title || filename.replace(/\.pdf$/i, ''),
      };

      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare(shareData) : false;

      if (canShareFiles) {
        await navigator.share(shareData);
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to download fallback if native share is unavailable or blocked
    }
  }

  downloadBlobFile(blob, filename);
  return 'fallback-downloaded';
}

/**
 * Unified helper for delivering a PDF Blob either as a direct download or via native share.
 */
export async function deliverPdfBlob(
  blob: Blob,
  filename: string,
  mode: PdfDeliveryMode = 'download',
  title?: string
): Promise<PdfShareResult> {
  if (mode === 'share') {
    return shareFileBlob(blob, filename, title);
  }
  downloadBlobFile(blob, filename);
  return 'downloaded';
}

/**
 * Unified helper for delivering a jsPDF document either as a direct download or via native share.
 */
export async function deliverJsPdf(
  pdf: { output: (type: 'blob') => Blob; save: (filename: string) => void },
  filename: string,
  mode: PdfDeliveryMode = 'download',
  title?: string
): Promise<PdfShareResult> {
  if (mode === 'share') {
    const blob = pdf.output('blob');
    return shareFileBlob(blob, filename, title);
  }
  pdf.save(filename);
  return 'downloaded';
}
