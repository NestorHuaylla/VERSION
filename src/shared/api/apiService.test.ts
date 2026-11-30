import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedState } from '../engine/seedData';
import {
  apiService,
  buildBomTraceabilityData,
  buildStockDepletionCurve,
  canRolePerform,
  encodeSsccBarcodeBars,
  searchControlTower,
} from './apiService';

test('RBAC matrix enforces RNF-02 role permissions accurately', () => {
  assert.equal(canRolePerform('CALIDAD', 'QUALITY_DECISION'), true);
  assert.equal(canRolePerform('ANALISTA_COMPRAS', 'QUALITY_DECISION'), false);
  assert.equal(canRolePerform('ANALISTA_COMPRAS', 'APPROVE_OCP'), true);
  assert.equal(canRolePerform('LOGISTICA_DESPACHO', 'APPROVE_OCP'), false);
  assert.equal(canRolePerform('LOGISTICA_DESPACHO', 'TRANSMIT_ASN'), true);
  assert.equal(canRolePerform('ADMIN_PROVEEDOR', 'QUALITY_DECISION'), true);
});

test('searchControlTower resolves O(1) HashIndex and O(log n) Binary Search hits with telemetry', () => {
  const state = createInitialSeedState();
  const hashHit = searchControlTower(state, 'OCS-2026-101');
  assert.equal(hashHit.items[0]?.id, 'OCS-2026-101');
  assert.equal(hashHit.items[0]?.matchMethod, 'HASH O(1)');
  assert.ok(hashHit.telemetry.durationUs >= 1);

  const skuHit = searchControlTower(state, 'SKU-YOG-1000');
  assert.equal(skuHit.items[0]?.id, 'SKU-YOG-1000');
  assert.equal(skuHit.items[0]?.matchMethod, 'BINARY O(log n)');
});

test('encodeSsccBarcodeBars produces deterministic SVG bar geometry for 18-digit SSCC', () => {
  const encoded = encodeSsccBarcodeBars('077501230000100015');
  assert.ok(encoded.bars.length > 40);
  assert.ok(encoded.totalWidth > 100);
});

test('buildStockDepletionCurve projects descending inventory against ROP', () => {
  const state = createInitialSeedState();
  const curve = buildStockDepletionCurve(state, 'MAT-001', 6);
  assert.equal(curve.length, 7);
  assert.ok(curve[0].projectedStock > curve[3].projectedStock);
  assert.ok(curve[0].rop > 0);
});

test('buildBomTraceabilityData flags deficit/blocked lots along critical path', () => {
  const state = createInitialSeedState();
  const trace = buildBomTraceabilityData(state, 'OCS-2026-104');
  assert.ok(trace);
  assert.equal(trace.hasCriticalPath, true);
});

test('All 10 test scenarios (T01-T10) execute cleanly and emit microsecond telemetry', () => {
  const base = createInitialSeedState();
  const ids = ['T01', 'T02', 'T03', 'T04', 'T05', 'T06', 'T07', 'T08', 'T09', 'T10'] as const;

  for (const id of ids) {
    const res = apiService.runScenario(base, id);
    assert.ok(res.telemetry.durationUs >= 1, `${id} should report telemetry µs`);
    assert.ok(res.message.includes(id), `${id} should confirm execution`);
    if (id === 'T08') {
      assert.equal(res.ok, false, 'T08 should reject inconsistent ASN quantity');
    } else {
      assert.equal(res.ok, true, `${id} should succeed`);
    }
  }
});
