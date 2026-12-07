import {
  sanitizeAlteracaoHtml,
  sanitizeCssFontFamily,
  sanitizeCssFontSizePt,
  sanitizeCssLineHeight,
} from '../../shared/htmlSanitizer';
import {
  PaginatedRoteiroPage,
  RoteiroDocumentState,
  escapeHtml,
  getEffectiveRoteiroTitle,
  shouldShowExternalPage1Title,
} from './roteirosTypes';

function buildSafeFilename(title: string): string {
  const normalized = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `ROTEIRO_${normalized || 'SOLENIDADE'}.doc`;
}

/**
 * Exports the ceremonial script as an A4 Microsoft Word (.doc) file preserving
 * the exact black-bordered rectangular boxes ("quadrados") and page breaks.
 * Uses single-cell bordered tables for each box so Microsoft Word and LibreOffice
 * render crisp solid black rectangles reliably.
 */
export function exportRoteiroToWordDoc(
  state: RoteiroDocumentState,
  pages: PaginatedRoteiroPage[]
): void {
  const safeFont = sanitizeCssFontFamily(state.fontFamily || 'Arial');
  const safeSize = sanitizeCssFontSizePt(state.fontSizePt || '12pt');
  const safeLineHeight = sanitizeCssLineHeight(state.lineHeight || '1.8');
  const borderWidth = Math.max(1, Math.min(3, Math.round(state.borderWidthPx || 1)));
  const titleText = getEffectiveRoteiroTitle(state);
  const showTopTitle = shouldShowExternalPage1Title(state);
  const textTransform = state.uppercaseMode ? 'uppercase' : 'none';

  const pagesHtml = pages
    .map((page, pageIdx) => {
      const titleBlock =
        pageIdx === 0 && showTopTitle
          ? `<div style="text-align:center; font-weight:700; font-size:14pt; line-height:1.35; margin:0 0 18pt 0; text-transform:${textTransform}; letter-spacing:0.3pt;">${escapeHtml(
              titleText
            )}</div>`
          : '';

      const boxesHtml = page.slices
        .map((slice, sliceIdx) => {
          const cleanHtml = sanitizeAlteracaoHtml(slice.html);
          const marginBottom = sliceIdx === page.slices.length - 1 ? '0' : '14pt';
          return `
            <table cellpadding="0" cellspacing="0" border="0" style="width:100%; border-collapse:collapse; border:${borderWidth}pt solid #000000; margin:0 0 ${marginBottom} 0; mso-table-lspace:0pt; mso-table-rspace:0pt;">
              <tr>
                <td style="border:${borderWidth}pt solid #000000; padding:8pt 12pt; font-family:${safeFont}, Arial, sans-serif; font-size:${safeSize}; line-height:${safeLineHeight}; color:#000000; text-transform:${textTransform}; vertical-align:top;">
                  ${cleanHtml}
                </td>
              </tr>
            </table>
          `;
        })
        .join('\n');

      const pageBreak =
        pageIdx < pages.length - 1
          ? '<br clear="all" style="page-break-before:always; mso-break-type:page-break;" />'
          : '';

      return `<div class="roteiro-word-page">${titleBlock}${boxesHtml}</div>${pageBreak}`;
    })
    .join('\n');

  const docHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(titleText)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page WordSection1 {
      size: 210mm 297mm;
      margin: 22mm 21mm 22mm 21mm;
      mso-header-margin: 10mm;
      mso-footer-margin: 10mm;
    }
    div.WordSection1 {
      page: WordSection1;
    }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: ${safeFont}, Arial, sans-serif;
      font-size: ${safeSize};
      line-height: ${safeLineHeight};
    }
    p, div {
      margin: 0;
      padding: 0;
    }
    p {
      mso-margin-top-alt: 0pt;
      mso-margin-bottom-alt: 0pt;
      line-height: ${safeLineHeight};
    }
  </style>
</head>
<body>
  <div class="WordSection1">
    ${pagesHtml}
  </div>
</body>
</html>`;

  const blob = new Blob(['\ufeff', docHtml], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = buildSafeFilename(titleText);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
