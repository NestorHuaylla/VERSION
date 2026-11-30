import type { AppState } from '../engine/types';

export interface TabularReportSection {
  title: string;
  headers: string[];
  rows: string[][];
}

export interface ExecutiveReportSpec {
  filenameBase: string;
  title: string;
  subtitle: string;
  generatedDate: string;
  kpis: { label: string; value: string }[];
  sections: TabularReportSection[];
}

/**
 * Escapes a single cell value per RFC 4180 CSV rules.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds a UTF-8 BOM-prefixed CSV document (ensures Spanish diacritics open cleanly in Excel).
 */
export function buildCsvReport(spec: ExecutiveReportSpec): string {
  const lines: string[] = [];
  lines.push(escapeCsvCell(`Produccion-Proveedores — ${spec.title}`));
  lines.push(`${escapeCsvCell('Fecha operativa')},${escapeCsvCell(spec.generatedDate)}`);
  if (spec.kpis.length > 0) {
    lines.push(
      spec.kpis.map((k) => `${escapeCsvCell(k.label)},${escapeCsvCell(k.value)}`).join(',')
    );
  }
  lines.push('');

  for (let sIdx = 0; sIdx < spec.sections.length; sIdx++) {
    const section = spec.sections[sIdx];
    if (sIdx > 0) lines.push('');
    lines.push(escapeCsvCell(section.title));
    lines.push(section.headers.map(escapeCsvCell).join(','));
    for (const row of section.rows) {
      lines.push(row.map(escapeCsvCell).join(','));
    }
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Encodes a Unicode string into PDF literal string bytes using WinAnsiEncoding (Latin-1),
 * safely preserving Spanish accents (á, é, í, ó, ú, ñ, ü, ¿, ¡, ·, —).
 */
function encodePdfWinAnsiString(input: string): string {
  const normalized = input
    .replace(/\u2014|\u2013/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u2022/g, '-')
    .replace(/\u2605/g, '*');

  let out = '(';
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if (code === 0x28 || code === 0x29 || code === 0x5c) {
      out += '\\' + normalized[i];
    } else if (code >= 0x20 && code <= 0x7e) {
      out += normalized[i];
    } else if (code >= 0xa0 && code <= 0xff) {
      out += '\\' + code.toString(8).padStart(3, '0');
    } else {
      out += ' ';
    }
  }
  out += ')';
  return out;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return text.slice(0, maxChars);
  return text.slice(0, maxChars - 1) + '.';
}

/**
 * Generates a genuine, standards-compliant PDF 1.4 binary document (A4 Landscape)
 * with executive typography, KPI bar, shaded headers, zebra rows, and multi-page pagination.
 * Works 100% client-side with zero popups or external dependencies.
 */
export function buildPdfReport(spec: ExecutiveReportSpec): Uint8Array {
  const pageWidth = 842;
  const pageHeight = 595;
  const marginX = 36;
  const contentWidth = pageWidth - marginX * 2;
  const minY = 48;

  const pageStreams: string[] = [];
  let currentOps: string[] = [];
  let cursorY = pageHeight - 36;

  const startNewPage = (isFirstPage: boolean) => {
    if (currentOps.length > 0) {
      pageStreams.push(currentOps.join('\n'));
    }
    currentOps = [];

    // Header charcoal banner
    const bannerH = isFirstPage ? 58 : 34;
    const bannerY = pageHeight - bannerH;
    currentOps.push('0.078 0.086 0.106 rg');
    currentOps.push(`0 ${bannerY} ${pageWidth} ${bannerH} re f`);

    // Brand + Report Title
    currentOps.push('1 1 1 rg');
    currentOps.push('BT /F2 13 Tf');
    currentOps.push(`1 0 0 1 ${marginX} ${pageHeight - 24} Tm`);
    currentOps.push(`${encodePdfWinAnsiString(`Produccion-Proveedores  |  ${spec.title}`)} Tj ET`);

    if (isFirstPage) {
      currentOps.push('0.84 0.85 0.88 rg');
      currentOps.push('BT /F1 8.5 Tf');
      currentOps.push(`1 0 0 1 ${marginX} ${pageHeight - 42} Tm`);
      currentOps.push(
        `${encodePdfWinAnsiString(`${spec.subtitle}  -  Fecha operativa: ${spec.generatedDate}`)} Tj ET`
      );
      cursorY = pageHeight - bannerH - 18;
    } else {
      cursorY = pageHeight - bannerH - 18;
    }
  };

  startNewPage(true);

  // Executive KPI Summary Row on page 1
  if (spec.kpis.length > 0) {
    const kpiCount = spec.kpis.length;
    const gap = 10;
    const boxW = (contentWidth - gap * (kpiCount - 1)) / kpiCount;
    const boxH = 38;
    const boxY = cursorY - boxH;

    for (let i = 0; i < kpiCount; i++) {
      const kpi = spec.kpis[i];
      const bx = marginX + i * (boxW + gap);
      currentOps.push('0.968 0.968 0.960 rg');
      currentOps.push(`${bx.toFixed(1)} ${boxY.toFixed(1)} ${boxW.toFixed(1)} ${boxH} re f`);
      currentOps.push('0.88 0.88 0.86 RG 0.6 w');
      currentOps.push(`${bx.toFixed(1)} ${boxY.toFixed(1)} ${boxW.toFixed(1)} ${boxH} re S`);

      currentOps.push('0.35 0.37 0.42 rg');
      currentOps.push('BT /F1 7.5 Tf');
      currentOps.push(`1 0 0 1 ${(bx + 8).toFixed(1)} ${(boxY + 24).toFixed(1)} Tm`);
      currentOps.push(`${encodePdfWinAnsiString(truncateText(kpi.label, 34))} Tj ET`);

      currentOps.push('0.07 0.08 0.10 rg');
      currentOps.push('BT /F2 11 Tf');
      currentOps.push(`1 0 0 1 ${(bx + 8).toFixed(1)} ${(boxY + 9).toFixed(1)} Tm`);
      currentOps.push(`${encodePdfWinAnsiString(truncateText(kpi.value, 26))} Tj ET`);
    }
    cursorY = boxY - 18;
  }

  // Render each table section
  for (const section of spec.sections) {
    if (cursorY < minY + 60) {
      startNewPage(false);
    }

    // Section heading
    currentOps.push('0.07 0.08 0.10 rg');
    currentOps.push('BT /F2 10.5 Tf');
    currentOps.push(`1 0 0 1 ${marginX} ${cursorY.toFixed(1)} Tm`);
    currentOps.push(`${encodePdfWinAnsiString(section.title)} Tj ET`);
    cursorY -= 12;

    const colCount = Math.max(1, section.headers.length);
    const colWidths = computeColumnWidths(section.headers, section.rows, contentWidth);

    const drawTableHeader = () => {
      const headerH = 20;
      const hy = cursorY - headerH;
      currentOps.push('0.935 0.933 0.915 rg');
      currentOps.push(`${marginX} ${hy.toFixed(1)} ${contentWidth} ${headerH} re f`);
      currentOps.push('0.78 0.78 0.75 RG 0.6 w');
      currentOps.push(`${marginX} ${hy.toFixed(1)} ${contentWidth} ${headerH} re S`);

      let cx = marginX;
      currentOps.push('0.10 0.11 0.14 rg');
      for (let c = 0; c < colCount; c++) {
        const cw = colWidths[c];
        const maxChars = Math.max(6, Math.floor((cw - 8) / 4.6));
        currentOps.push('BT /F2 7.8 Tf');
        currentOps.push(`1 0 0 1 ${(cx + 5).toFixed(1)} ${(hy + 6.5).toFixed(1)} Tm`);
        currentOps.push(`${encodePdfWinAnsiString(truncateText(section.headers[c], maxChars))} Tj ET`);
        cx += cw;
      }
      cursorY = hy;
    };

    drawTableHeader();

    const rowH = 18;
    const rowsToRender = section.rows.length > 0 ? section.rows : [['Sin registros disponibles']];

    for (let r = 0; r < rowsToRender.length; r++) {
      if (cursorY - rowH < minY) {
        startNewPage(false);
        drawTableHeader();
      }

      const ry = cursorY - rowH;
      if (r % 2 === 1) {
        currentOps.push('0.982 0.982 0.976 rg');
        currentOps.push(`${marginX} ${ry.toFixed(1)} ${contentWidth} ${rowH} re f`);
      }

      // Subtle row bottom hairline
      currentOps.push('0.91 0.91 0.89 RG 0.4 w');
      currentOps.push(`${marginX} ${ry.toFixed(1)} m ${marginX + contentWidth} ${ry.toFixed(1)} l S`);

      const row = rowsToRender[r];
      let cx = marginX;
      currentOps.push('0.14 0.16 0.20 rg');
      for (let c = 0; c < colCount; c++) {
        const cw = colWidths[c];
        const cellText = row[c] ?? '';
        const maxChars = Math.max(5, Math.floor((cw - 8) / 4.35));
        currentOps.push('BT /F1 7.6 Tf');
        currentOps.push(`1 0 0 1 ${(cx + 5).toFixed(1)} ${(ry + 5.8).toFixed(1)} Tm`);
        currentOps.push(`${encodePdfWinAnsiString(truncateText(cellText, maxChars))} Tj ET`);
        cx += cw;
      }

      cursorY = ry;
    }

    cursorY -= 22;
  }

  if (currentOps.length > 0) {
    pageStreams.push(currentOps.join('\n'));
  }

  // Append clean footer with page numbers to every page stream
  const totalPages = pageStreams.length;
  for (let p = 0; p < totalPages; p++) {
    const footer = [
      '0.85 0.85 0.82 RG 0.5 w',
      `${marginX} 34 m ${pageWidth - marginX} 34 l S`,
      '0.46 0.49 0.54 rg',
      'BT /F1 7.5 Tf',
      `1 0 0 1 ${marginX} 21 Tm`,
      `${encodePdfWinAnsiString(`Produccion-Proveedores  -  Reporte Gerencial  (${spec.generatedDate})`)} Tj ET`,
      'BT /F1 7.5 Tf',
      `1 0 0 1 ${pageWidth - marginX - 68} 21 Tm`,
      `${encodePdfWinAnsiString(`Pagina ${p + 1} de ${totalPages}`)} Tj ET`,
    ].join('\n');
    pageStreams[p] = `${pageStreams[p]}\n${footer}`;
  }

  return assemblePdfBinary(pageStreams, pageWidth, pageHeight);
}

function computeColumnWidths(headers: string[], rows: string[][], totalWidth: number): number[] {
  const weights = headers.map((h, colIdx) => {
    let maxLen = h.length + 2;
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
      const len = (rows[r][colIdx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return Math.max(8, Math.min(34, maxLen));
  });
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => (w / weightSum) * totalWidth);
}

function assemblePdfBinary(pageStreams: string[], width: number, height: number): Uint8Array {
  const encoder = new TextEncoder();
  const objects: string[] = [];

  // Object 1: Catalog, Object 2: Pages, Object 3: Font F1 (Helvetica), Object 4: Font F2 (Helvetica-Bold)
  const pageObjNumbers: number[] = [];
  const firstPageObj = 5;
  for (let i = 0; i < pageStreams.length; i++) {
    pageObjNumbers.push(firstPageObj + i * 2);
  }

  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  objects.push(
    `<< /Type /Pages /Kids [${pageObjNumbers.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNumbers.length} >>`
  );
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  objects.push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  );

  for (let i = 0; i < pageStreams.length; i++) {
    const contentObjNum = firstPageObj + i * 2 + 1;
    const streamStr = pageStreams[i];
    const streamBytes = encoder.encode(streamStr).length;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>`
    );
    objects.push(`<< /Length ${streamBytes} >>\nstream\n${streamStr}\nendstream`);
  }

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let byteLength = 0;

  const pushStr = (s: string) => {
    const bytes = encoder.encode(s);
    chunks.push(bytes);
    byteLength += bytes.length;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteLength);
    pushStr(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }

  const xrefOffset = byteLength;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const output = new Uint8Array(byteLength);
  let pos = 0;
  for (const chunk of chunks) {
    output.set(chunk, pos);
    pos += chunk.length;
  }
  return output;
}

/**
 * Triggers a browser file download safely inside sandboxed iframes without window.open.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function exportExecutiveCsv(spec: ExecutiveReportSpec): string {
  const filename = `${spec.filenameBase}-${spec.generatedDate}.csv`;
  const csv = buildCsvReport(spec);
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
  return filename;
}

export function exportExecutivePdf(spec: ExecutiveReportSpec): string {
  const filename = `${spec.filenameBase}-${spec.generatedDate}.pdf`;
  const pdfBytes = buildPdfReport(spec);
  const arrayBuffer = pdfBytes.buffer.slice(
    pdfBytes.byteOffset,
    pdfBytes.byteOffset + pdfBytes.byteLength
  ) as ArrayBuffer;
  triggerBlobDownload(new Blob([arrayBuffer], { type: 'application/pdf' }), filename);
  return filename;
}

/**
 * Builds the structured manager report for the Purchases (Compras) section.
 */
export function buildPurchasesReportSpec(state: AppState): ExecutiveReportSpec {
  const pendingCount = state.requisitions.filter(
    (r) => r.status === 'PENDIENTE_APROBACION' || r.status === 'APROBADA'
  ).length;
  const issuedCount = state.requisitions.filter((r) => r.status === 'OCP_EMITIDA').length;
  const receivedCount = state.requisitions.filter((r) => r.status === 'RECIBIDA').length;
  const totalCost = state.requisitions.reduce((sum, r) => sum + r.totalCost, 0);

  const statusLabels: Record<string, string> = {
    PENDIENTE_APROBACION: 'Por aprobar',
    APROBADA: 'Aprobada',
    OCP_EMITIDA: 'OCP emitida',
    RECIBIDA: 'Recibida',
  };

  const rows = state.requisitions.map((req) => {
    const mat = state.materials.find((m) => m.id === req.materialId);
    const sup = state.suppliers.find((s) => s.id === req.recommendedSupplierId);
    return [
      req.id,
      statusLabels[req.status] ?? req.status,
      mat?.name ?? req.materialId,
      `${req.quantity.toLocaleString('es-PE')} ${mat?.unit ?? ''}`.trim(),
      sup?.name ?? req.recommendedSupplierId,
      req.supplierScore.toFixed(1),
      req.requiredDate,
      `S/ ${req.totalCost.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      req.reason,
    ];
  });

  return {
    filenameBase: 'reporte-compras-requisiciones',
    title: 'Reporte de Compras y Requisiciones (OCP)',
    subtitle: 'Control de requisiciones, scoring de proveedores homologados y compromisos de compra',
    generatedDate: state.currentDate,
    kpis: [
      { label: 'Total Requisiciones', value: String(state.requisitions.length) },
      { label: 'Pendientes / Aprobadas', value: String(pendingCount) },
      { label: 'OCP en Transito / Recibidas', value: `${issuedCount} / ${receivedCount}` },
      {
        label: 'Inversion Comprometida',
        value: `S/ ${totalCost.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      },
    ],
    sections: [
      {
        title: 'Detalle de Requisiciones y Ordenes de Compra a Proveedores',
        headers: [
          'Requisicion',
          'Estado',
          'Insumo',
          'Cantidad',
          'Proveedor Recomendado',
          'Score',
          'Fecha Meta',
          'Costo Total',
          'Motivo',
        ],
        rows,
      },
    ],
  };
}

/**
 * Builds the structured manager report for the Plant FEFO (Planta FEFO) section.
 */
export function buildPlantFefoReportSpec(state: AppState): ExecutiveReportSpec {
  const activeOrders = state.productionOrders.filter((po) => po.status !== 'COMPLETADA');
  const completedOrders = state.productionOrders.filter((po) => po.status === 'COMPLETADA');
  const fefoLots = state.materialLots
    .filter((l) => l.status === 'LIBERADO' && l.quantity > 0)
    .slice()
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  const urgentLots = fefoLots.filter((l) => l.expiryDate <= '2026-12-05').length;

  const productionRows = state.productionOrders
    .slice()
    .sort((a, b) => a.lineId.localeCompare(b.lineId) || a.eddSequence - b.eddSequence)
    .map((po) => {
      const line = state.lines.find((l) => l.id === po.lineId);
      const product = state.products.find((p) => p.id === po.productId);
      return [
        po.id,
        line?.name ?? po.lineId,
        po.orderId,
        product?.name ?? po.productId,
        `${po.quantity.toLocaleString('es-PE')} und`,
        `#${po.eddSequence}`,
        `${po.plannedStartDate} -> ${po.plannedEndDate}`,
        po.dueDate,
        po.status.replace(/_/g, ' '),
      ];
    });

  const fefoRows = fefoLots.map((lot, idx) => {
    const mat = state.materials.find((m) => m.id === lot.materialId);
    const priority = lot.expiryDate <= '2026-12-05' ? 'URGENTE' : 'NORMAL';
    return [
      `#${idx + 1}`,
      lot.id,
      mat?.name ?? lot.materialId,
      lot.location,
      lot.expiryDate,
      `${lot.quantity.toLocaleString('es-PE')} ${mat?.unit ?? ''}`.trim(),
      priority,
    ];
  });

  return {
    filenameBase: 'reporte-planta-fefo',
    title: 'Reporte de Planta EDD y Cola Prioritaria FEFO',
    subtitle: 'Programacion de lineas por fecha de vencimiento mas temprana (EDD) y lotes liberados FEFO',
    generatedDate: state.currentDate,
    kpis: [
      { label: 'Lineas Activas', value: String(state.lines.length) },
      { label: 'OP Activas / Completadas', value: `${activeOrders.length} / ${completedOrders.length}` },
      { label: 'Lotes Liberados FEFO', value: String(fefoLots.length) },
      { label: 'Lotes Proximos a Vencer', value: String(urgentLots) },
    ],
    sections: [
      {
        title: 'Programacion de Ordenes de Produccion por Linea (EDD)',
        headers: [
          'Orden OP',
          'Linea',
          'OCS',
          'Producto',
          'Cantidad',
          'EDD',
          'Ventana Planificada',
          'Fecha Meta',
          'Estado',
        ],
        rows: productionRows,
      },
      {
        title: 'Cola Prioritaria de Consumo de Insumos (FEFO)',
        headers: [
          'Prioridad',
          'Lote',
          'Insumo',
          'Ubicacion',
          'Vencimiento',
          'Cantidad Disponible',
          'Alerta',
        ],
        rows: fefoRows,
      },
    ],
  };
}
