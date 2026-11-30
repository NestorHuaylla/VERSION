import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from '../engine/seedData';
import {
  buildCsvReport,
  buildPdfReport,
  buildPlantFefoReportSpec,
  buildPurchasesReportSpec,
  escapeCsvCell,
} from './reportExport';

test('escapeCsvCell handles commas, quotes, and Spanish characters per RFC 4180', () => {
  assert.equal(escapeCsvCell('Azúcar Rubia'), 'Azúcar Rubia');
  assert.equal(escapeCsvCell('Molino, "Andes"'), '"Molino, ""Andes"""');
  assert.equal(escapeCsvCell(1250), '1250');
});

test('buildPurchasesReportSpec & buildCsvReport produce valid UTF-8 BOM CSV with all requisitions', () => {
  const state = createInitialSeedState();
  const spec = buildPurchasesReportSpec(state);
  assert.equal(spec.sections.length, 1);
  assert.equal(spec.sections[0].rows.length, state.requisitions.length);

  const csv = buildCsvReport(spec);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV includes UTF-8 BOM for Excel Spanish accent compatibility');
  assert.ok(csv.includes('Reporte de Compras y Requisiciones'));
  assert.ok(csv.includes(state.requisitions[0].id));
});

test('buildPlantFefoReportSpec includes both EDD production lines and sorted FEFO queue', () => {
  const state = createInitialSeedState();
  const spec = buildPlantFefoReportSpec(state);
  assert.equal(spec.sections.length, 2);
  assert.equal(spec.sections[0].rows.length, state.productionOrders.length);
  assert.ok(spec.sections[1].rows.length > 0, 'FEFO queue contains liberated lots');

  // Verify FEFO lots are sorted ascending by expiry date (column index 4)
  const expiryDates = spec.sections[1].rows.map((r) => r[4]);
  for (let i = 1; i < expiryDates.length; i++) {
    assert.ok(
      expiryDates[i - 1] <= expiryDates[i],
      `FEFO queue must be ascending: ${expiryDates[i - 1]} <= ${expiryDates[i]}`
    );
  }
});

test('buildPdfReport emits a structurally valid PDF 1.4 binary with xref and EOF', () => {
  const state = createInitialSeedState();
  const purchasesPdf = buildPdfReport(buildPurchasesReportSpec(state));
  const fefoPdf = buildPdfReport(buildPlantFefoReportSpec(state));

  for (const bytes of [purchasesPdf, fefoPdf]) {
    assert.ok(bytes.length > 800, 'PDF binary has meaningful content');
    const text = new TextDecoder('latin1').decode(bytes);
    assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF starts with standard %PDF-1.4 header');
    assert.ok(text.includes('xref\n'), 'PDF contains valid cross-reference table');
    assert.ok(text.includes('/Type /Catalog'), 'PDF contains document catalog');
    assert.ok(text.includes('/WinAnsiEncoding'), 'PDF uses WinAnsiEncoding for Spanish accents');
    assert.ok(text.trimEnd().endsWith('%%EOF'), 'PDF terminates with %%EOF marker');
  }
});
