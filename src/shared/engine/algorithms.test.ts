import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HashIndex,
  binarySearchByKey,
  calculateMRP,
  evaluateSupplierCandidates,
  selectBestSupplier,
  allocateLotsFEFO,
  scheduleProductionEDD,
  calculateReorderPoint,
  generateGS1SSCC,
  validateASNDispatch,
  checkOrderIdempotency,
  makeIdempotencyKey,
  calculateKPIs,
  generateOperationalAlerts,
} from './algorithms';
import { createInitialSeedState } from './seedData';

test('HashIndex O(1) and Binary Search O(log n) lookup work accurately', () => {
  const state = createInitialSeedState();
  const orderHash = new HashIndex(state.orders);
  assert.equal(orderHash.get('OCS-2026-101')?.supermarketName, 'Supermercados Andinos');
  assert.equal(orderHash.get('OCS-NO-EXISTE'), undefined);

  const sortedProducts = state.products.slice().sort((a, b) => a.sku.localeCompare(b.sku));
  const found = binarySearchByKey(sortedProducts, (p) => p.sku, 'SKU-YOG-1000');
  assert.equal(found?.id, 'PRD-002');
  assert.equal(binarySearchByKey(sortedProducts, (p) => p.sku, 'SKU-999'), undefined);
});

test('T01 & T03: MRP calculates gross/net requirements and ignores blocked/expired/quarantined lots', () => {
  const state = createInitialSeedState();
  // OCS-2026-104 needs 900 units of PRD-002 (Yogurt):
  // MAT-004: 900 * 0.95 * 1.04 = 889.2 L (eligible 950 - reserved 200 = 750 -> net 139.2)
  // MAT-005: 900 * 0.02 * 1.02 = 18.36 kg (eligible 18 - reserved 5 = 13 -> net 5.36)
  // MAT-002: 900 * 0.06 * 1.01 = 54.54 kg (eligible 480 - reserved 60 = 420 -> net 0)
  const order = state.orders.find((o) => o.id === 'OCS-2026-104')!;
  const mrp = calculateMRP(order, state.products, state.materials, state.materialLots, state.currentDate);

  const milk = mrp.find((r) => r.materialId === 'MAT-004')!;
  const culture = mrp.find((r) => r.materialId === 'MAT-005')!;
  const sugar = mrp.find((r) => r.materialId === 'MAT-002')!;

  assert.equal(milk.grossDemand, 889.2);
  assert.equal(milk.availableStock, 750);
  assert.equal(milk.netRequirement, 139.2);

  assert.equal(culture.grossDemand, 18.36);
  assert.equal(culture.availableStock, 13);
  assert.equal(culture.netRequirement, 5.36);

  assert.equal(sugar.netRequirement, 0);

  // Verify blocked/expired lot LOT-MP-2399 (150kg MAT-001) is excluded from eligibleStock
  const oatOrder = state.orders.find((o) => o.id === 'OCS-2026-101')!;
  const mrpOat = calculateMRP(oatOrder, state.products, state.materials, state.materialLots, state.currentDate);
  const oat = mrpOat.find((r) => r.materialId === 'MAT-001')!;
  // Only LOT-MP-2401 (320) + LOT-MP-2402 (680) = 1000, NOT 1150
  assert.equal(oat.eligibleStock, 1000);
});

test('T02: Idempotency returns cached response for duplicate order ID + version', () => {
  const state = createInitialSeedState();
  const cached = checkOrderIdempotency(state.appliedMessages, 'OCS-2026-101', 1);
  assert.ok(cached);
  assert.equal(cached.key, makeIdempotencyKey('OCS-2026-101', 1));
  assert.equal(cached.status, 'PLANIFICADA');
  assert.equal(checkOrderIdempotency(state.appliedMessages, 'OCS-2026-101', 2), undefined);
});

test('T04: Blocked or expired-doc supplier is excluded from automatic ranking and next eligible wins', () => {
  const state = createInitialSeedState();
  // PRV-006 has cheapest price on MAT-001 (3.70) but is BLOQUEADO -> must be excluded
  const candidates = evaluateSupplierCandidates(
    'MAT-001',
    500,
    state.suppliers,
    state.offers,
    state.currentDate
  );
  const blocked = candidates.find((c) => c.supplier.id === 'PRV-006')!;
  assert.equal(blocked.eligible, false);

  const winner = selectBestSupplier('MAT-001', 500, state.suppliers, state.offers, state.currentDate);
  assert.equal(winner?.supplier.id, 'PRV-001');

  // If we now block PRV-001, PRV-002 must win automatically
  const updatedSuppliers = state.suppliers.map((s) =>
    s.id === 'PRV-001' ? { ...s, status: 'BLOQUEADO' as const } : s
  );
  const fallbackWinner = selectBestSupplier('MAT-001', 500, updatedSuppliers, state.offers, state.currentDate);
  assert.equal(fallbackWinner?.supplier.id, 'PRV-002');
});

test('T05: EDD prioritizes earliest due date on the same production line', () => {
  const state = createInitialSeedState();
  const competing = [
    {
      id: 'OP-LATE',
      orderId: 'OCS-LATE',
      productId: 'PRD-001',
      quantity: 1200,
      lineId: 'LIN-A',
      dueDate: '2026-11-30',
      plannedStartDate: '',
      plannedEndDate: '',
      priority: 'MEDIA' as const,
      status: 'PROGRAMADA' as const,
      feasible: true,
      eddSequence: 0,
      consumptions: [],
    },
    {
      id: 'OP-URGENT',
      orderId: 'OCS-URGENT',
      productId: 'PRD-001',
      quantity: 1200,
      lineId: 'LIN-A',
      dueDate: '2026-11-26',
      plannedStartDate: '',
      plannedEndDate: '',
      priority: 'ALTA' as const,
      status: 'PROGRAMADA' as const,
      feasible: true,
      eddSequence: 0,
      consumptions: [],
    },
  ];
  const scheduled = scheduleProductionEDD(competing, state.lines, '2026-11-24');
  assert.equal(scheduled[0].id, 'OP-URGENT');
  assert.equal(scheduled[0].eddSequence, 1);
  assert.equal(scheduled[0].plannedStartDate, '2026-11-24');
  assert.equal(scheduled[0].plannedEndDate, '2026-11-25');
  assert.equal(scheduled[1].id, 'OP-LATE');
  assert.equal(scheduled[1].plannedStartDate, '2026-11-25');
});

test('T06 & T09: FEFO min-heap prioritizes earliest expiring liberated lot and skips quarantined/blocked lots', () => {
  const state = createInitialSeedState();
  // MAT-001 has LOT-MP-2399 (BLOQUEADO, expired), LOT-MP-2401 (320kg, exp 2026-12-01), LOT-MP-2402 (680kg, exp 2027-02-18)
  const result = allocateLotsFEFO('MAT-001', 400, state.materialLots, state.currentDate);
  assert.equal(result.fulfilled, true);
  assert.equal(result.allocations.length, 2);
  assert.equal(result.allocations[0].lotId, 'LOT-MP-2401');
  assert.equal(result.allocations[0].quantityUsed, 320);
  assert.equal(result.allocations[1].lotId, 'LOT-MP-2402');
  assert.equal(result.allocations[1].quantityUsed, 80);

  // MAT-006 has LOT-MP-2408 in CUARENTENA (300kg) -> must not be allocated
  const flourRes = allocateLotsFEFO('MAT-006', 600, state.materialLots, state.currentDate);
  assert.equal(flourRes.fulfilled, false);
  assert.equal(flourRes.allocations.length, 1);
  assert.equal(flourRes.allocations[0].lotId, 'LOT-MP-2407');
  assert.equal(flourRes.shortfall, 60);
});

test('T07 & T08: ASN blocks un-released finished product, blocks over-quantity, and enforces partial authorization', () => {
  // T07: Finished product not LIBERADO
  const t07 = validateASNDispatch({
    finishedLotStatus: 'CUARENTENA',
    orderedQty: 500,
    dispatchedQty: 500,
    partialAuthorized: false,
    carrier: 'TransSur Logística',
  });
  assert.equal(t07.valid, false);

  // T08a: Over-quantity rejected
  const t08Over = validateASNDispatch({
    finishedLotStatus: 'LIBERADO',
    orderedQty: 600,
    dispatchedQty: 650,
    partialAuthorized: false,
    carrier: 'TransSur Logística',
  });
  assert.equal(t08Over.valid, false);

  // T08b: Unauthorized partial rejected
  const t08PartialUnauth = validateASNDispatch({
    finishedLotStatus: 'LIBERADO',
    orderedQty: 600,
    dispatchedQty: 500,
    partialAuthorized: false,
    carrier: 'TransSur Logística',
  });
  assert.equal(t08PartialUnauth.valid, false);

  // T08c: Authorized partial with reason accepted
  const t08PartialOk = validateASNDispatch({
    finishedLotStatus: 'LIBERADO',
    orderedQty: 600,
    dispatchedQty: 500,
    partialAuthorized: true,
    partialReason: 'Autorizado por Comprador del Supermercado vía correo #442',
    carrier: 'TransSur Logística',
  });
  assert.equal(t08PartialOk.valid, true);
});

test('GS1 SSCC generates valid 18-digit check digit, ROP works O(1), and KPIs + T10 alerts compute cleanly', () => {
  const sscc = generateGS1SSCC(10025);
  assert.equal(sscc.length, 18);
  assert.match(sscc, /^\d{18}$/);

  const state = createInitialSeedState();
  const mat5 = state.materials.find((m) => m.id === 'MAT-005')!;
  assert.equal(calculateReorderPoint(mat5), 85); // 12 * 5 + 25

  const kpis = calculateKPIs(state);
  assert.ok(kpis.otif !== null && kpis.otif > 0);
  assert.ok(kpis.fillRate !== null && kpis.fillRate > 0);

  // T10: PRV-005 has OTIF 81% (< 85%) -> performance alert present
  const alerts = generateOperationalAlerts(state);
  assert.ok(alerts.some((a) => a.entityId === 'PRV-005' && a.category === 'PROVEEDOR'));
});
