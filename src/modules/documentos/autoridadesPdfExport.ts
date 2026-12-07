import { jsPDF } from 'jspdf';
import type { AutoridadeEntry } from './autoridadesData';

export interface AutoridadesPdfGroup {
  category: string;
  entries: AutoridadeEntry[];
}

export interface GenerateAutoridadesPdfOptions {
  title: string;
  subtitle: string;
  filterSummary?: string;
  groups: AutoridadesPdfGroup[];
  totalCount: number;
}

export function generateAutoridadesPdfBlob(options: GenerateAutoridadesPdfOptions): Blob {
  const { title, subtitle, filterSummary, groups, totalCount } = options;
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 12;
  const marginTop = 14;
  const marginBottom = 15;
  const contentW = pageW - marginX * 2; // 186mm

  // Columns: Nr (10mm) | Posto/Cargo (44mm) | Nome (62mm) | Função (70mm) = 186mm
  const colNrW = 10;
  const colRankW = 44;
  const colNameW = 62;
  const colRoleW = contentW - colNrW - colRankW - colNameW;

  const colNrX = marginX;
  const colRankX = colNrX + colNrW;
  const colNameX = colRankX + colRankW;
  const colRoleX = colNameX + colNameW;

  let y = marginTop;

  const drawDocumentHeader = () => {
    pdf.setTextColor(20, 34, 27);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    const titleLines = pdf.splitTextToSize(title || 'NOMINATA DE AUTORIDADES', contentW);
    pdf.text(titleLines, pageW / 2, y, { align: 'center' });
    y += titleLines.length * 5.2;

    if (subtitle.trim()) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9);
      pdf.setTextColor(75, 88, 81);
      const subLines = pdf.splitTextToSize(subtitle.trim(), contentW);
      pdf.text(subLines, pageW / 2, y, { align: 'center' });
      y += subLines.length * 4;
    }

    const metaParts = [`Total exibido: ${totalCount} autoridade(s)`];
    if (filterSummary) {
      metaParts.push(filterSummary);
    }
    metaParts.push(`Gerado em ${new Date().toLocaleDateString('pt-BR')}`);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 110, 105);
    pdf.text(metaParts.join('  ·  '), pageW / 2, y + 1.2, { align: 'center' });
    y += 5;

    pdf.setDrawColor(45, 90, 67);
    pdf.setLineWidth(0.45);
    pdf.line(marginX, y, pageW - marginX, y);
    y += 4;
  };

  const drawTableColumnHeader = () => {
    const headerH = 7;
    pdf.setFillColor(235, 241, 237);
    pdf.setDrawColor(180, 194, 186);
    pdf.setLineWidth(0.2);
    pdf.rect(marginX, y, contentW, headerH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.8);
    pdf.setTextColor(25, 48, 36);

    pdf.text('Nº', colNrX + colNrW / 2, y + 4.7, { align: 'center' });
    pdf.text('Posto / Graduação / Cargo', colRankX + 2, y + 4.7);
    pdf.text('Nome', colNameX + 2, y + 4.7);
    pdf.text('Função', colRoleX + 2, y + 4.7);

    // Column vertical dividers
    pdf.line(colRankX, y, colRankX, y + headerH);
    pdf.line(colNameX, y, colNameX, y + headerH);
    pdf.line(colRoleX, y, colRoleX, y + headerH);

    y += headerH;
  };

  const ensureSpace = (neededH: number, repeatTableHeader = true) => {
    if (y + neededH > pageH - marginBottom) {
      pdf.addPage();
      y = marginTop;
      if (repeatTableHeader) {
        drawTableColumnHeader();
      }
    }
  };

  drawDocumentHeader();
  drawTableColumnHeader();

  let seq = 0;

  for (const group of groups) {
    // Ensure category banner + at least one row fits without orphan category heading
    const catBarH = 6.8;
    ensureSpace(catBarH + 9, true);

    pdf.setFillColor(45, 90, 67);
    pdf.setDrawColor(45, 90, 67);
    pdf.rect(marginX, y, contentW, catBarH, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.2);
    pdf.setTextColor(255, 255, 255);
    pdf.text(
      `${group.category.toUpperCase()} (${group.entries.length})`,
      marginX + 2.5,
      y + 4.6
    );
    y += catBarH;

    for (let idx = 0; idx < group.entries.length; idx++) {
      const item = group.entries[idx];
      seq += 1;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      const rankLines = pdf.splitTextToSize(item.rank || '—', colRankW - 4);
      pdf.setFont('helvetica', 'bold');
      const nameLines = pdf.splitTextToSize(item.name || '—', colNameW - 4);
      pdf.setFont('helvetica', 'normal');
      const roleLines = pdf.splitTextToSize(item.role || '—', colRoleW - 4);

      const maxLines = Math.max(rankLines.length, nameLines.length, roleLines.length, 1);
      const lineH = 3.5;
      const rowH = Math.max(6.4, maxLines * lineH + 2.8);

      ensureSpace(rowH, true);

      if (idx % 2 === 1) {
        pdf.setFillColor(248, 250, 249);
        pdf.rect(marginX, y, contentW, rowH, 'F');
      }

      pdf.setDrawColor(205, 213, 208);
      pdf.setLineWidth(0.18);
      pdf.rect(marginX, y, contentW, rowH, 'S');
      pdf.line(colRankX, y, colRankX, y + rowH);
      pdf.line(colNameX, y, colNameX, y + rowH);
      pdf.line(colRoleX, y, colRoleX, y + rowH);

      const textStartY = y + 4.2;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.5);
      pdf.setTextColor(95, 106, 100);
      pdf.text(String(seq), colNrX + colNrW / 2, textStartY, { align: 'center' });

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      pdf.setTextColor(40, 52, 46);
      pdf.text(rankLines, colRankX + 2, textStartY);

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.8);
      pdf.setTextColor(18, 26, 22);
      pdf.text(nameLines, colNameX + 2, textStartY);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(7.8);
      pdf.setTextColor(40, 52, 46);
      pdf.text(roleLines, colRoleX + 2, textStartY);

      y += rowH;
    }
  }

  // Page footer numbering
  const totalPages = pdf.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(110, 120, 114);
    pdf.text(`Página ${p} de ${totalPages}`, pageW - marginX, pageH - 7, { align: 'right' });
    pdf.text('SISCOM · Documento de Autoridades', marginX, pageH - 7);
  }

  return pdf.output('blob');
}
