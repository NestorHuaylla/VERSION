import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from '../../shared/engine/seedData';
import { apiService } from '../../shared/api/apiService';
import {
  buildSparklineGeometry,
  computeExecutiveSummaryMetrics,
} from './executiveSummary';

test('computeExecutiveSummaryMetrics returns all 3 high-level cards anchored to live seed state', () => {
  const state = createInitialSeedState();
  const cards = computeExecutiveSummaryMetrics(state);

  assert.equal(cards.length, 3);
  assert.deepEqual(
    cards.map((c) => c.title),
    ['Total Pending Orders', 'Supplier Reliability Index', 'Critical Stock Alerts']
  );

  const pendingCard = cards[0];
  const expectedPending = state.orders.filter(
    (o) => !['CERRADA', 'CANCELADA', 'DESPACHADA', 'RECHAZADA'].includes(o.status)
  ).length;
  assert.equal(pendingCard.numericValue, expectedPending);
  assert.equal(pendingCard.series.length, 7);
  assert.equal(pendingCard.series[pendingCard.series.length - 1], expectedPending);

  const reliabilityCard = cards[1];
  assert.ok(reliabilityCard.numericValue > 0 && reliabilityCard.numericValue <= 100);
  assert.equal(
    reliabilityCard.series[reliabilityCard.series.length - 1],
    reliabilityCard.numericValue
  );

  const stockCard = cards[2];
  assert.ok(stockCard.numericValue >= 1, 'seed state has critical/low stock alerts');
  assert.equal(stockCard.tone, 'critical');
  assert.equal(stockCard.series[stockCard.series.length - 1], stockCard.numericValue);
});

test('computeExecutiveSummaryMetrics updates live when supplier delay is recorded or new order is registered', () => {
  const seed = createInitialSeedState();
  const before = computeExecutiveSummaryMetrics(seed);

  const afterDelay = apiService.recordDelay(seed, 'PRV-001').state;
  const metricsAfterDelay = computeExecutiveSummaryMetrics(afterDelay);
  assert.ok(
    metricsAfterDelay[1].numericValue < before[1].numericValue,
    'Supplier Reliability Index drops when a supplier delay is recorded'
  );

  const afterOrder = apiService.registerOrder(seed, {
    id: 'OCS-2026-999',
    version: 1,
    supermarketName: 'Supermercados Andinos S.A.',
    destinationDC: 'CD Lima Sur',
    requiredDate: '2026-11-30',
    priority: 'ALTA',
    lines: [{ productId: 'PRD-001', sku: 'SKU-AV-500', quantity: 200, unitPrice: 8.5 }],
  }).state;
  const metricsAfterOrder = computeExecutiveSummaryMetrics(afterOrder);
  assert.equal(metricsAfterOrder[0].numericValue, before[0].numericValue + 1);
});

test('buildSparklineGeometry produces finite SVG line and area paths even for flat or empty series', () => {
  const varying = buildSparklineGeometry([2, 4, 3, 6, 5, 7, 8], 112, 32, 3);
  assert.equal(varying.points.length, 7);
  assert.ok(varying.linePath.startsWith('M '));
  assert.ok(varying.areaPath.endsWith(' Z'));
  assert.ok(!varying.linePath.includes('NaN'));
  assert.ok(varying.lastPoint.y < varying.points[0].y, 'higher values map closer to top of SVG');

  const flat = buildSparklineGeometry([5, 5, 5, 5], 112, 32, 3);
  assert.ok(!flat.linePath.includes('NaN'));
  assert.equal(flat.points[0].y, flat.lastPoint.y);

  const empty = buildSparklineGeometry([]);
  assert.equal(empty.points.length, 2);
  assert.ok(!empty.linePath.includes('NaN'));
});
