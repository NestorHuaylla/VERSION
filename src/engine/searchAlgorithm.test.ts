import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from './seedData';
import {
  boundedDamerauLevenshtein,
  buildProcurementSearchIndex,
  computeMaterialStockSummaries,
  executeProcurementSearch,
  normalizeText,
} from './searchAlgorithm';

test('computeMaterialStockSummaries classifies SIN_STOCK, BAJO_STOCK, and DISPONIBLE accurately', () => {
  const state = createInitialSeedState();
  const summaries = computeMaterialStockSummaries(state);

  const sinStock = summaries.filter((s) => s.health === 'SIN_STOCK');
  const bajoStock = summaries.filter((s) => s.health === 'BAJO_STOCK');
  const disponible = summaries.filter((s) => s.health === 'DISPONIBLE');

  assert.ok(sinStock.some((s) => s.material.id === 'MAT-007'), 'MAT-007 must be SIN_STOCK');
  assert.ok(sinStock.some((s) => s.material.id === 'MAT-008'), 'MAT-008 must be SIN_STOCK');
  assert.ok(bajoStock.some((s) => s.material.id === 'MAT-005'), 'MAT-005 must be BAJO_STOCK');
  assert.ok(disponible.some((s) => s.material.id === 'MAT-001'), 'MAT-001 must be DISPONIBLE');
  // Sorted by severity first: SIN_STOCK appears at index 0
  assert.equal(summaries[0].health, 'SIN_STOCK');
});

test('Stage 1: O(1) Exact Hash lookup resolves order IDs, material codes, SKUs, and RUCs immediately', () => {
  const index = buildProcurementSearchIndex(createInitialSeedState());

  const ocsRes = executeProcurementSearch(index, 'OCS-2026-104');
  assert.equal(ocsRes.hits[0]?.doc.entityId, 'OCS-2026-104');
  assert.equal(ocsRes.hits[0]?.strategy, 'HASH O(1)');

  const matRes = executeProcurementSearch(index, 'MP-BOT-07', { mode: 'EXACT_HASH' });
  assert.equal(matRes.hits[0]?.doc.entityId, 'MAT-007');
  assert.equal(matRes.hits[0]?.strategy, 'HASH O(1)');

  const supRes = executeProcurementSearch(index, '20451289011', { mode: 'EXACT_HASH' });
  assert.equal(supRes.hits[0]?.doc.entityId, 'PRV-001');
});

test('Stage 2: Prefix Trie finds instant prefix matches across materials and suppliers', () => {
  const index = buildProcurementSearchIndex(createInitialSeedState());

  const res = executeProcurementSearch(index, 'molin', { mode: 'PREFIX_TRIE' });
  assert.ok(res.hits.length > 0);
  assert.equal(res.hits[0].doc.entityId, 'PRV-001');
  assert.equal(res.hits[0].strategy, 'PREFIJO TRIE O(L+k)');
});

test('Stage 3: Spanish diacritic normalization & semantic stock queries ("sin stock", "bajo stock") work', () => {
  assert.equal(normalizeText('Azúcar Probiótico Láctea'), 'azucar probiotico lactea');

  const index = buildProcurementSearchIndex(createInitialSeedState());

  const outOfStock = executeProcurementSearch(index, 'sin stock');
  assert.ok(outOfStock.hits.length >= 2);
  assert.equal(outOfStock.hits[0].doc.statusLabel, 'Sin stock');

  const lowStock = executeProcurementSearch(index, 'bajo stock');
  assert.ok(lowStock.hits.some((h) => h.doc.entityId === 'MAT-005'));
});

test('Stage 4: Bounded Damerau-Levenshtein Fuzzy Matcher tolerates real operator typos', () => {
  assert.equal(boundedDamerauLevenshtein('leceh', 'leche', 2), 1);
  assert.equal(boundedDamerauLevenshtein('avnea', 'avena', 2), 1);

  const index = buildProcurementSearchIndex(createInitialSeedState());

  const milkTypo = executeProcurementSearch(index, 'leceh');
  assert.ok(milkTypo.hits.some((h) => h.doc.entityId === 'MAT-004'), 'typo "leceh" should match Leche');
  assert.equal(milkTypo.hits[0].strategy, 'DIFUSO LEVENSHTEIN');

  const supplierTypo = executeProcurementSearch(index, 'molnos', { mode: 'FUZZY' });
  assert.ok(supplierTypo.hits.some((h) => h.doc.entityId === 'PRV-001'), 'typo "molnos" should match Molinos');
});
