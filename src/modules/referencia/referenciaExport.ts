import {
  sanitizeAlteracaoHtml,
  sanitizeCssFontFamily,
  sanitizeCssFontSizePt,
  sanitizeCssLineHeight,
} from '../../shared/htmlSanitizer';
import {
  REGIMENTO_CREST_URL,
  ReferenciaDocumentState,
  SHIELD_WATERMARK_URL,
  escapeHtmlText,
  normalizeReferenciaPageHtml,
  pagesContainClosingRoles,
  resolveReferenciaDateLine,
} from './referenciaTypes';

async function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function imageUrlToDataUrl(url: string, opacity = 1): Promise<string> {
  try {
    const img = await loadImageElement(url);
    if (!img || !img.naturalWidth || !img.naturalHeight) return '';
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    if (opacity < 1) {
      // Composite onto white so Word renders exact soft pastel watermark identical to screen preview
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = Math.max(0.05, Math.min(1, opacity));
    }
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

export async function exportReferenciaToWordDoc(
  doc: ReferenciaDocumentState,
  closingOnSeparatePage = false
): Promise<void> {
  const safeFont = sanitizeCssFontFamily(doc.fontFamily, 'Courier New');
  const safeSize = sanitizeCssFontSizePt(doc.fontSizePt, '12pt');
  const safeLH = sanitizeCssLineHeight(doc.lineHeight, '1.42');
  const indentCm = Number.isFinite(doc.paragraphIndentCm) ? doc.paragraphIndentCm : 1.25;
  const spacingPt = Number.isFinite(doc.paragraphSpacingPt) ? doc.paragraphSpacingPt : 10;
  const padTopMm = Number.isFinite(doc.bodyPaddingTopMm) ? doc.bodyPaddingTopMm : 8;
  const padBottomMm = Number.isFinite(doc.bodyPaddingBottomMm) ? doc.bodyPaddingBottomMm : 9;
  const padXMm = Number.isFinite(doc.bodyPaddingXmm) ? doc.bodyPaddingXmm : 9.5;
  const headingBottomGapPt = Number.isFinite(doc.headingBottomGapPt) ? doc.headingBottomGapPt : 12;
  const closingTopGapPt = Number.isFinite(doc.closingTopGapPt) ? doc.closingTopGapPt : 22;
  const mottoBottomGapPt = Number.isFinite(doc.mottoBottomGapPt) ? doc.mottoBottomGapPt : 16;
  const dateBottomGapPt = Number.isFinite(doc.dateBottomGapPt) ? doc.dateBottomGapPt : 40;
  const signerBottomGapPt = Number.isFinite(doc.signerBottomGapPt) ? doc.signerBottomGapPt : 26;
  const dateOffsetXmm = Number.isFinite(doc.dateOffsetXmm) ? doc.dateOffsetXmm : 0;

  const dateAlign = doc.dateAlign || 'center';
  const closingMottoAlign = doc.closingMottoAlign || 'center';
  const signerAlign = doc.signerAlign || 'center';
  const footerAlign = doc.footerAlign || 'center';
  const bodyHeaderAlign = doc.bodyHeaderAlign || 'center';
  const elogioHeadingAlign = doc.elogioHeadingAlign || 'left';

  const [shieldSolidDataUrl, regimentoCrestDataUrl, watermarkPastelDataUrl] = await Promise.all([
    imageUrlToDataUrl(SHIELD_WATERMARK_URL, 1),
    imageUrlToDataUrl(REGIMENTO_CREST_URL, 1),
    imageUrlToDataUrl(SHIELD_WATERMARK_URL, doc.watermarkOpacity || 0.17),
  ]);

  const dateLine = resolveReferenciaDateLine(doc);
  const dateOffsetStyle =
    dateOffsetXmm > 0
      ? `padding-left: ${dateOffsetXmm}mm;`
      : dateOffsetXmm < 0
        ? `padding-right: ${Math.abs(dateOffsetXmm)}mm;`
        : '';

  const coverHtml = doc.includeCover
    ? `
    <div style="border: 3pt double #000000; padding: 14mm 12mm; min-height: 256mm; text-align: center; font-family: 'Courier New', monospace; page-break-after: always;">
      <div style="font-size: 13pt; font-weight: bold; margin-bottom: 10pt;">${escapeHtmlText(doc.coverOmTop)}</div>
      <div style="font-size: 20pt; font-weight: bold; letter-spacing: 0.5pt; margin-bottom: 18pt;">${escapeHtmlText(doc.coverRegiment)}</div>
      ${
        shieldSolidDataUrl
          ? `<div style="margin: 8pt 0 22pt 0;"><img src="${shieldSolidDataUrl}" width="215" style="width: 215px; height: auto;" /></div>`
          : ''
      }
      <div style="font-size: 24pt; font-weight: bold; line-height: 1.25;">${escapeHtmlText(doc.coverTitleLine1)}</div>
      <div style="font-size: 24pt; font-weight: bold; line-height: 1.25; margin-bottom: 20pt;">${escapeHtmlText(doc.coverTitleLine2)}</div>
      <div style="font-size: 15pt; font-weight: bold; line-height: 1.3;">${escapeHtmlText(doc.coverMottoLine1)}</div>
      <div style="font-size: 15pt; font-weight: bold; line-height: 1.3; margin-bottom: 18pt;">${escapeHtmlText(doc.coverMottoLine2)}</div>
      ${
        regimentoCrestDataUrl
          ? `<div style="margin: 12pt 0 22pt 0;"><img src="${regimentoCrestDataUrl}" width="235" style="width: 235px; height: auto;" /></div>`
          : ''
      }
      <div style="font-size: 14pt; font-weight: bold; margin-top: 12pt;">${escapeHtmlText(doc.honoreeName)}</div>
    </div>`
    : '';

  const closingBlockHtml = `
    <div style="margin-top: ${closingTopGapPt}pt; font-family: '${safeFont}', 'Courier New', monospace; font-size: ${safeSize}; line-height: ${safeLH}; color: #000;">
      ${
        doc.closingMotto.trim()
          ? `<p style="text-align: ${closingMottoAlign}; text-indent: 0; font-weight: bold; margin: 0 0 ${mottoBottomGapPt}pt 0;">${escapeHtmlText(doc.closingMotto)}</p>`
          : ''
      }
      ${
        dateLine.trim()
          ? `<p style="text-align: ${dateAlign}; text-indent: 0; ${dateOffsetStyle} margin: 0 0 ${dateBottomGapPt}pt 0;">${escapeHtmlText(dateLine)}</p>`
          : ''
      }
      <p style="text-align: ${signerAlign}; text-indent: 0; font-weight: bold; margin: 0 0 2pt 0;">${escapeHtmlText(doc.signerName)}</p>
      <p style="text-align: ${signerAlign}; text-indent: 0; margin: 0 0 ${signerBottomGapPt}pt 0;">${escapeHtmlText(doc.signerRole)}</p>
      <div style="text-align: ${footerAlign}; font-size: 10.5pt; line-height: 1.35; margin-top: 10pt;">
        ${doc.footerLine1.trim() ? `<div style="font-weight: bold;">${escapeHtmlText(doc.footerLine1)}</div>` : ''}
        ${doc.footerLine2.trim() ? `<div>${escapeHtmlText(doc.footerLine2)}</div>` : ''}
        ${doc.footerLine3.trim() ? `<div style="font-style: italic;">${escapeHtmlText(doc.footerLine3)}</div>` : ''}
      </div>
    </div>
  `;

  const bgStyleGlobal = watermarkPastelDataUrl
    ? `background-image: url('${watermarkPastelDataUrl}'); background-repeat: no-repeat; background-position: center center; background-size: 74% auto;`
    : '';

  const hasInlineClosing = doc.closingInBody || pagesContainClosingRoles(doc.pagesHtml);

  const bodyPagesHtml =
    doc.pagesHtml
      .map((rawPage, idx) => {
        const cleanBody = sanitizeAlteracaoHtml(normalizeReferenciaPageHtml(rawPage, false, true));
        const isFirst = idx === 0;
        const isLast = idx === doc.pagesHtml.length - 1;
        const breakStyle = idx > 0 ? 'page-break-before: always;' : '';

        const headerMarkup = isFirst
          ? `
            ${
              doc.bodyHeaderTitle.trim()
                ? `<div style="text-align: ${bodyHeaderAlign}; margin-bottom: 14pt;">
                     <span style="font-family: '${safeFont}', 'Courier New', monospace; font-size: 13pt; font-weight: bold; text-decoration: underline;">${escapeHtmlText(doc.bodyHeaderTitle)}</span>
                   </div>`
                : ''
            }
            ${
              doc.elogioHeading.trim()
                ? `<p style="text-align: ${elogioHeadingAlign}; text-indent: 0; font-weight: bold; margin: 0 0 ${headingBottomGapPt}pt 0;">${escapeHtmlText(doc.elogioHeading)}</p>`
                : ''
            }
          `
          : '';

        return `
          <div class="ref-sheet" style="${breakStyle} border: 3pt double #000000; padding: ${padTopMm}mm ${padXMm}mm ${padBottomMm}mm ${padXMm}mm; min-height: 256mm; font-family: '${safeFont}', 'Courier New', monospace; font-size: ${safeSize}; line-height: ${safeLH}; color: #000; ${bgStyleGlobal}">
            ${headerMarkup}
            <div class="ref-body">${cleanBody}</div>
            ${!hasInlineClosing && isLast && !closingOnSeparatePage ? closingBlockHtml : ''}
          </div>
        `;
      })
      .join('\n') +
    (!hasInlineClosing && closingOnSeparatePage
      ? `\n<div class="ref-sheet" style="page-break-before: always; border: 3pt double #000000; padding: ${padTopMm + 4}mm ${padXMm}mm ${padBottomMm + 3}mm ${padXMm}mm; min-height: 256mm; font-family: '${safeFont}', 'Courier New', monospace; font-size: ${safeSize}; line-height: ${safeLH}; color: #000; ${bgStyleGlobal}">${closingBlockHtml}</div>`
      : '');

  const wordHtml = `<!DOCTYPE html>
<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>Referência Elogiosa - ${escapeHtmlText(doc.honoreeName || 'Militar')}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 12mm;
    }
    body {
      margin: 0;
      padding: 0;
      color: #000000;
      font-family: '${safeFont}', 'Courier New', monospace;
      font-size: ${safeSize};
      line-height: ${safeLH};
    }
    .ref-body p {
      margin: 0 0 ${spacingPt}pt 0;
      text-indent: ${indentCm}cm;
      text-align: justify;
    }
    .ref-body p[data-ref-cont="true"],
    .ref-body p[data-ref-role] {
      text-indent: 0 !important;
    }
    .ref-body p[data-ref-split-end="true"] {
      text-align-last: justify;
      margin-bottom: 0 !important;
    }
    .ref-body > p:last-child {
      margin-bottom: 0 !important;
    }
    .ref-body ul, .ref-body ol {
      margin: 0 0 ${spacingPt}pt 0;
      padding-left: 1.5cm;
      text-align: justify;
    }
  </style>
</head>
<body>
  ${coverHtml}
  ${bodyPagesHtml}
</body>
</html>`;

  const blob = new Blob(['\ufeff', wordHtml], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  const slug = (doc.honoreeName || 'referencia-elogiosa')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  anchor.download = `referencia-elogiosa-${slug || 'militar'}.doc`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
