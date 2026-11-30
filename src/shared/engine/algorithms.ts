import type {
  AppState,
  DispatchASN,
  IdempotentResponse,
  KpiMetrics,
  LotConsumptionRecord,
  MaterialLot,
  MrpMaterialRequirement,
  OperationalAlert,
  Priority,
  Product,
  ProductionLine,
  ProductionOrder,
  RawMaterial,
  ScoredSupplierCandidate,
  SupermarketOrder,
  Supplier,
  SupplierOffer,
} from '../types/domain';

// ============================================================================
// 1. TABLA HASH — O(1) promedio para búsqueda por ID
// ============================================================================
export class HashIndex<T extends { id: string }> {
  private map: Map<string, T>;

  constructor(items: T[]) {
    this.map = new Map<string, T>();
    for (const item of items) {
      this.map.set(item.id, item);
    }
  }

  get(id: string): T | undefined {
    return this.map.get(id);
  }

  has(id: string): boolean {
    return this.map.has(id);
  }

  size(): number {
    return this.map.size;
  }
}

// ============================================================================
// 2. BÚSQUEDA BINARIA — O(log n) en catálogos ordenados
// ============================================================================
export function binarySearchByKey<T>(
  sortedItems: T[],
  keyExtractor: (item: T) => string,
  targetKey: string
): T | undefined {
  let low = 0;
  let high = sortedItems.length - 1;
  const target = targetKey.trim().toUpperCase();

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const midKey = keyExtractor(sortedItems[mid]).trim().toUpperCase();
    if (midKey === target) {
      return sortedItems[mid];
    }
    if (midKey < target) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return undefined;
}

// ============================================================================
// UTILIDADES DE FECHAS (ISO YYYY-MM-DD)
// ============================================================================
export function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function daysBetween(startIso: string, endIso: string): number {
  const [y1, m1, d1] = startIso.split('-').map(Number);
  const [y2, m2, d2] = endIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

// ============================================================================
// 3. IDEMPOTENCIA Y VALIDACIÓN DE OCS (RF-01, RF-02, T02)
// ============================================================================
export function makeIdempotencyKey(orderId: string, version: number): string {
  return `${orderId.trim().toUpperCase()}::v${version}`;
}

export function checkOrderIdempotency(
  appliedMessages: Record<string, IdempotentResponse>,
  orderId: string,
  version: number
): IdempotentResponse | undefined {
  return appliedMessages[makeIdempotencyKey(orderId, version)];
}

export interface OrderValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateSupermarketOrder(
  order: Pick<SupermarketOrder, 'id' | 'version' | 'supermarketName' | 'destinationDC' | 'requiredDate' | 'lines'>,
  products: Product[],
  referenceDate: string
): OrderValidationResult {
  const errors: string[] = [];
  const productIndex = new HashIndex(products);

  if (!order.id || !order.id.trim()) {
    errors.push('El identificador único de la orden es obligatorio.');
  }
  if (!Number.isInteger(order.version) || order.version < 1) {
    errors.push('La versión del mensaje debe ser un entero mayor o igual a 1.');
  }
  if (!order.supermarketName.trim()) {
    errors.push('Debe especificar la cadena de supermercado emisora.');
  }
  if (!order.destinationDC.trim()) {
    errors.push('Debe indicar el centro de distribución de destino.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(order.requiredDate)) {
    errors.push('La fecha requerida debe tener formato YYYY-MM-DD.');
  } else if (order.requiredDate < referenceDate) {
    errors.push(`La fecha requerida (${order.requiredDate}) no puede ser anterior a la fecha operativa (${referenceDate}).`);
  }
  if (!order.lines || order.lines.length === 0) {
    errors.push('La orden debe contener al menos una línea de producto.');
  } else {
    for (const line of order.lines) {
      if (!productIndex.has(line.productId)) {
        errors.push(`El producto ${line.productId} no existe en el maestro de catálogo.`);
      }
      if (!Number.isFinite(line.quantity) || line.quantity <= 0) {
        errors.push(`La cantidad para ${line.sku || line.productId} debe ser mayor a cero.`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

// ============================================================================
// 4. MRP SIMPLIFICADO — O(l · c + m) (RF-05, T01, T03)
//    Regla crítica: nunca planificar con stock bloqueado, vencido o reservado.
// ============================================================================
export function getEligibleMaterialStock(
  materialId: string,
  lots: MaterialLot[],
  consumptionDate: string
): number {
  let total = 0;
  for (const lot of lots) {
    if (
      lot.materialId === materialId &&
      lot.status === 'LIBERADO' &&
      lot.expiryDate >= consumptionDate &&
      lot.quantity > 0
    ) {
      total += lot.quantity;
    }
  }
  return Number(total.toFixed(3));
}

export function calculateNetRequirement(
  grossDemand: number,
  liberatedStock: number,
  reservedStock: number
): { available: number; net: number } {
  const available = Math.max(0, liberatedStock - reservedStock);
  const net = Math.max(0, grossDemand - available);
  return {
    available: Number(available.toFixed(3)),
    net: Number(net.toFixed(3)),
  };
}

export function calculateMRP(
  order: Pick<SupermarketOrder, 'lines' | 'requiredDate'>,
  products: Product[],
  materials: RawMaterial[],
  lots: MaterialLot[],
  referenceDate: string
): MrpMaterialRequirement[] {
  const productIndex = new HashIndex(products);
  const materialIndex = new HashIndex(materials);
  const demandMap = new Map<string, number>();

  // O(l * c)
  for (const line of order.lines) {
    const product = productIndex.get(line.productId);
    if (!product) continue;
    for (const comp of product.bom) {
      const gross = line.quantity * comp.unitConsumption * (1 + comp.extraScrapRate);
      demandMap.set(comp.materialId, (demandMap.get(comp.materialId) ?? 0) + gross);
    }
  }

  // O(m) consolidación (con lotes pre-filtrados por material)
  const eligibleByMaterial = new Map<string, number>();
  for (const lot of lots) {
    if (lot.status === 'LIBERADO' && lot.expiryDate >= referenceDate && lot.quantity > 0) {
      eligibleByMaterial.set(
        lot.materialId,
        (eligibleByMaterial.get(lot.materialId) ?? 0) + lot.quantity
      );
    }
  }

  const results: MrpMaterialRequirement[] = [];
  for (const [materialId, grossDemandRaw] of demandMap.entries()) {
    const mat = materialIndex.get(materialId);
    if (!mat) continue;
    const grossDemand = Number(grossDemandRaw.toFixed(3));
    const eligibleStock = Number((eligibleByMaterial.get(materialId) ?? 0).toFixed(3));
    const externalReservations = Number(mat.reservedStock.toFixed(3));
    const { available, net } = calculateNetRequirement(
      grossDemand,
      eligibleStock,
      externalReservations
    );
    results.push({
      materialId,
      materialName: mat.name,
      unit: mat.unit,
      grossDemand,
      eligibleStock,
      externalReservations,
      availableStock: available,
      netRequirement: net,
    });
  }

  return results;
}

// ============================================================================
// 5. SCORING MULTICRITERIO Y ORDENAMIENTO DE PROVEEDORES — O(n log n) (RF-08, T04)
//    score = 0.30*calidad + 0.25*OTIF + 0.20*precio_norm + 0.15*plazo_norm + 0.10*cumplimiento
//    Desempate: menor costo total -> identificador estable (id ascendente)
// ============================================================================
export function evaluateSupplierCandidates(
  materialId: string,
  requiredQty: number,
  suppliers: Supplier[],
  offers: SupplierOffer[],
  referenceDate: string,
  maxLeadTimeDays?: number
): ScoredSupplierCandidate[] {
  const supplierIndex = new HashIndex(suppliers);
  const relevantOffers = offers.filter((o) => o.materialId === materialId);

  const preliminary = relevantOffers
    .map((offer) => {
      const supplier = supplierIndex.get(offer.supplierId);
      if (!supplier) return null;

      let eligible = true;
      let exclusionReason: string | undefined;

      if (supplier.status !== 'HOMOLOGADO') {
        eligible = false;
        exclusionReason = `Proveedor en estado ${supplier.status} (no homologado).`;
      } else if (supplier.docsExpiryDate < referenceDate) {
        eligible = false;
        exclusionReason = `Documentación crítica vencida el ${supplier.docsExpiryDate}.`;
      } else if (offer.maxQuantity < requiredQty) {
        eligible = false;
        exclusionReason = `Capacidad insuficiente (máx. ${offer.maxQuantity}, requerido ${requiredQty}).`;
      } else if (maxLeadTimeDays !== undefined && offer.leadTimeDays > maxLeadTimeDays) {
        eligible = false;
        exclusionReason = `Plazo de entrega (${offer.leadTimeDays} días) excede ventana disponible (${maxLeadTimeDays} días).`;
      }

      return { supplier, offer, eligible, exclusionReason };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const eligiblePool = preliminary.filter((p) => p.eligible);
  const normSource = eligiblePool.length > 0 ? eligiblePool : preliminary;

  const prices = normSource.map((p) => p.offer.unitPrice);
  const leadTimes = normSource.map((p) => p.offer.leadTimeDays);
  const actualMinPrice = prices.length ? Math.min(...prices) : 0;
  const actualMinLead = leadTimes.length ? Math.min(...leadTimes) : 0;

  const scored: ScoredSupplierCandidate[] = preliminary.map((item) => {
    const normalizedPrice =
      item.offer.unitPrice <= 0 || actualMinPrice <= 0
        ? 100
        : Number(
            Math.max(0, Math.min(100, (actualMinPrice / item.offer.unitPrice) * 100)).toFixed(2)
          );

    const normalizedLeadTime =
      item.offer.leadTimeDays <= 0 || actualMinLead <= 0
        ? 100
        : Number(
            Math.max(0, Math.min(100, (actualMinLead / item.offer.leadTimeDays) * 100)).toFixed(2)
          );

    const score = Number(
      (
        0.3 * item.supplier.qualityScore +
        0.25 * item.supplier.otifScore +
        0.2 * normalizedPrice +
        0.15 * normalizedLeadTime +
        0.1 * item.supplier.complianceScore
      ).toFixed(2)
    );

    const totalCost = Number((item.offer.unitPrice * requiredQty).toFixed(2));

    return {
      supplier: item.supplier,
      offer: item.offer,
      normalizedPrice,
      normalizedLeadTime,
      totalCost,
      score,
      eligible: item.eligible,
      exclusionReason: item.exclusionReason,
    };
  });

  // Ordenamiento O(n log n): elegibles primero -> score desc -> menor costo total -> ID ascendente
  scored.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (a.score !== b.score) return b.score - a.score;
    if (a.totalCost !== b.totalCost) return a.totalCost - b.totalCost;
    return a.supplier.id.localeCompare(b.supplier.id);
  });

  return scored;
}

export function selectBestSupplier(
  materialId: string,
  requiredQty: number,
  suppliers: Supplier[],
  offers: SupplierOffer[],
  referenceDate: string,
  maxLeadTimeDays?: number
): ScoredSupplierCandidate | null {
  const ranked = evaluateSupplierCandidates(
    materialId,
    requiredQty,
    suppliers,
    offers,
    referenceDate,
    maxLeadTimeDays
  );
  return ranked.find((c) => c.eligible) ?? null;
}

// ============================================================================
// 6. HEAP MÍNIMO FEFO (First Expired, First Out) — O(k) build, O(log k) extract (T09)
// ============================================================================
export class FefoMinHeap {
  private heap: MaterialLot[] = [];

  constructor(lots: MaterialLot[] = []) {
    this.heap = lots.slice();
    for (let i = Math.floor(this.heap.length / 2) - 1; i >= 0; i--) {
      this.siftDown(i);
    }
  }

  private compare(a: MaterialLot, b: MaterialLot): number {
    if (a.expiryDate !== b.expiryDate) {
      return a.expiryDate < b.expiryDate ? -1 : 1;
    }
    if (a.receivedDate !== b.receivedDate) {
      return a.receivedDate < b.receivedDate ? -1 : 1;
    }
    return a.id.localeCompare(b.id);
  }

  private siftDown(idx: number): void {
    const n = this.heap.length;
    while (true) {
      let smallest = idx;
      const left = 2 * idx + 1;
      const right = 2 * idx + 2;
      if (left < n && this.compare(this.heap[left], this.heap[smallest]) < 0) {
        smallest = left;
      }
      if (right < n && this.compare(this.heap[right], this.heap[smallest]) < 0) {
        smallest = right;
      }
      if (smallest === idx) break;
      [this.heap[idx], this.heap[smallest]] = [this.heap[smallest], this.heap[idx]];
      idx = smallest;
    }
  }

  extractMin(): MaterialLot | undefined {
    if (this.heap.length === 0) return undefined;
    const min = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.siftDown(0);
    }
    return min;
  }

  size(): number {
    return this.heap.length;
  }
}

export interface FefoAllocationResult {
  fulfilled: boolean;
  allocations: LotConsumptionRecord[];
  shortfall: number;
  updatedLots: MaterialLot[];
}

export function allocateLotsFEFO(
  materialId: string,
  requiredQty: number,
  allLots: MaterialLot[],
  referenceDate: string,
  scrapRate = 0.02
): FefoAllocationResult {
  const eligibleLots = allLots.filter(
    (l) =>
      l.materialId === materialId &&
      l.status === 'LIBERADO' &&
      l.expiryDate >= referenceDate &&
      l.quantity > 0
  );

  const heap = new FefoMinHeap(eligibleLots);
  let remaining = Number(requiredQty.toFixed(3));
  const allocations: LotConsumptionRecord[] = [];
  const consumedMap = new Map<string, number>();

  while (remaining > 0.0001 && heap.size() > 0) {
    const lot = heap.extractMin()!;
    const take = Math.min(lot.quantity, remaining);
    const actualScrap = Number((take * scrapRate).toFixed(3));
    allocations.push({
      materialId,
      lotId: lot.id,
      expiryDate: lot.expiryDate,
      quantityUsed: Number(take.toFixed(3)),
      actualScrap,
    });
    consumedMap.set(lot.id, (consumedMap.get(lot.id) ?? 0) + take);
    remaining = Number((remaining - take).toFixed(3));
  }

  const updatedLots = allLots.map((lot) => {
    const used = consumedMap.get(lot.id);
    if (!used) return lot;
    const nextQty = Number(Math.max(0, lot.quantity - used).toFixed(3));
    return {
      ...lot,
      quantity: nextQty,
      status: nextQty <= 0 ? ('AGOTADO' as const) : lot.status,
    };
  });

  return {
    fulfilled: remaining <= 0.0001,
    allocations,
    shortfall: Math.max(0, remaining),
    updatedLots,
  };
}

// ============================================================================
// 7. PROGRAMACIÓN EDD (Earliest Due Date) + CAPACIDAD FINITA — O(o log o) (RF-12, T05)
// ============================================================================
const PRIORITY_RANK: Record<Priority, number> = {
  ALTA: 0,
  MEDIA: 1,
  BAJA: 2,
};

export function scheduleProductionEDD(
  orders: ProductionOrder[],
  lines: ProductionLine[],
  referenceDate: string
): ProductionOrder[] {
  const lineIndex = new HashIndex(lines);

  const activeOrders = orders.filter((o) => o.status !== 'COMPLETADA');
  const completedOrders = orders.filter((o) => o.status === 'COMPLETADA');

  // Orden EDD O(o log o): fecha requerida más próxima -> prioridad -> ID estable
  const sortedActive = activeOrders.slice().sort((a, b) => {
    if (a.dueDate !== b.dueDate) {
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) {
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    }
    return a.id.localeCompare(b.id);
  });

  // Seguimiento de fecha libre acumulada por línea productiva
  const lineCursor = new Map<string, string>();
  for (const line of lines) {
    lineCursor.set(line.id, referenceDate);
  }

  const rescheduled = sortedActive.map((po, idx) => {
    const line = lineIndex.get(po.lineId);
    const dailyCap = line ? line.dailyCapacityUnits : 1000;
    const durationDays = Math.max(1, Math.ceil(po.quantity / dailyCap));

    const startDate = lineCursor.get(po.lineId) ?? referenceDate;
    const endDate = addDays(startDate, durationDays);
    lineCursor.set(po.lineId, endDate);

    const feasible = endDate <= po.dueDate;

    return {
      ...po,
      eddSequence: idx + 1,
      plannedStartDate: startDate,
      plannedEndDate: endDate,
      feasible,
    };
  });

  return [...rescheduled, ...completedOrders];
}

// ============================================================================
// 8. PUNTO DE REPOSICIÓN — O(1) por material (RF-06)
// ============================================================================
export function calculateReorderPoint(material: RawMaterial): number {
  return Number((material.avgDailyDemand * material.leadTimeDays + material.safetyStock).toFixed(2));
}

// ============================================================================
// 9. CÓDIGO GS1 SSCC (18 dígitos con dígito verificador Mod-10) (RF-15)
// ============================================================================
export function generateGS1SSCC(serialSeed: number, extensionDigit = '0', companyPrefix = '7750123'): string {
  const serialLen = 17 - 1 - companyPrefix.length; // 17 digits before check digit
  const serial = String(Math.abs(Math.floor(serialSeed))).padStart(serialLen, '0').slice(-serialLen);
  const body = `${extensionDigit}${companyPrefix}${serial}`;

  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    const digit = Number(body[body.length - 1 - i]);
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${body}${checkDigit}`;
}

// ============================================================================
// 10. VALIDACIÓN DE DESPACHO / ASN (RF-16, T07, T08)
// ============================================================================
export interface AsnValidationResult {
  valid: boolean;
  error?: string;
}

export function validateASNDispatch(params: {
  finishedLotStatus?: string;
  orderedQty: number;
  dispatchedQty: number;
  partialAuthorized: boolean;
  partialReason?: string;
  carrier: string;
}): AsnValidationResult {
  if (params.finishedLotStatus !== 'LIBERADO') {
    return {
      valid: false,
      error: 'El producto terminado solo puede pasar a despacho después de la liberación de calidad (T07).',
    };
  }
  if (!params.carrier.trim()) {
    return {
      valid: false,
      error: 'Debe especificar el transportista asignado para el despacho.',
    };
  }
  if (!Number.isFinite(params.dispatchedQty) || params.dispatchedQty <= 0) {
    return {
      valid: false,
      error: 'La cantidad despachada debe ser mayor que cero.',
    };
  }
  if (params.dispatchedQty > params.orderedQty) {
    return {
      valid: false,
      error: `El ASN no puede superar la cantidad ordenada (${params.dispatchedQty} > ${params.orderedQty}) (T08).`,
    };
  }
  if (params.dispatchedQty < params.orderedQty) {
    if (!params.partialAuthorized || !params.partialReason?.trim()) {
      return {
        valid: false,
        error: 'Una entrega parcial requiere autorización explícita y motivo registrado (T08).',
      };
    }
  }
  return { valid: true };
}

// ============================================================================
// 11. CÁLCULO DE KPIs — O(e) (RF-17, Matriz de KPIs)
//     Si el denominador es cero, retorna null ("No aplicable").
// ============================================================================
export function calculateKPIs(state: AppState): KpiMetrics {
  let totalDeliveries = 0;
  let onTimeFullDeliveries = 0;
  let totalRejectedLots = 0;
  let totalReceivedLots = 0;
  let leadTimeSum = 0;
  let leadTimeCount = 0;

  for (const s of state.suppliers) {
    totalDeliveries += s.totalDeliveries;
    onTimeFullDeliveries += s.onTimeFullDeliveries;
    totalRejectedLots += s.rejectedLots;
    totalReceivedLots += s.receivedLots;
  }

  for (const req of state.requisitions) {
    if (req.status === 'RECIBIDA' && req.receivedAt) {
      const days = Math.max(0, daysBetween(req.createdAt.slice(0, 10), req.receivedAt.slice(0, 10)));
      leadTimeSum += days;
      leadTimeCount += 1;
    }
  }

  // Also include active dispatches in Fill Rate
  let requestedUnits = state.historicalEvents.requestedUnits;
  let fulfilledUnits = state.historicalEvents.fulfilledUnits;
  for (const d of state.dispatches) {
    if (d.status === 'ASN_ENVIADO' || d.status === 'DESPACHADO' || d.status === 'ENTREGADO') {
      requestedUnits += d.orderedQty;
      fulfilledUnits += d.dispatchedQty;
    }
  }

  let confirmHoursSum = 0;
  let confirmCount = 0;
  for (const o of state.orders) {
    if (o.confirmedAt) {
      const diffMs = new Date(o.confirmedAt).getTime() - new Date(o.receivedAt).getTime();
      if (Number.isFinite(diffMs) && diffMs >= 0) {
        confirmHoursSum += diffMs / (1000 * 60 * 60);
        confirmCount += 1;
      }
    }
  }

  const completedPos = state.productionOrders.filter((p) => p.status === 'COMPLETADA');
  const plannedTotal = state.historicalEvents.plannedOrders + completedPos.length;
  const completedOnPlan =
    state.historicalEvents.completedOnPlanOrders + completedPos.filter((p) => p.feasible).length;

  const { materialRequestsTotal, materialRequestsStockout } = state.historicalEvents;

  return {
    otif: totalDeliveries > 0 ? Number(((onTimeFullDeliveries / totalDeliveries) * 100).toFixed(1)) : null,
    fillRate: requestedUnits > 0 ? Number(((fulfilledUnits / requestedUnits) * 100).toFixed(1)) : null,
    supplierDefectRate:
      totalReceivedLots > 0 ? Number(((totalRejectedLots / totalReceivedLots) * 100).toFixed(1)) : null,
    avgPurchaseLeadTimeDays:
      leadTimeCount > 0 ? Number((leadTimeSum / leadTimeCount).toFixed(1)) : null,
    planAdherence:
      plannedTotal > 0 ? Number(((completedOnPlan / plannedTotal) * 100).toFixed(1)) : null,
    stockoutRate:
      materialRequestsTotal > 0
        ? Number(((materialRequestsStockout / materialRequestsTotal) * 100).toFixed(1))
        : null,
    avgConfirmationHours:
      confirmCount > 0 ? Number((confirmHoursSum / confirmCount).toFixed(1)) : null,
  };
}

// ============================================================================
// 12. GENERADOR DE ALERTAS OPERATIVAS (RF-18, RNF-07)
// ============================================================================
export function generateOperationalAlerts(state: AppState): OperationalAlert[] {
  const alerts: OperationalAlert[] = [];

  // 1. Stock crítico por punto de reposición
  for (const mat of state.materials) {
    const eligible = getEligibleMaterialStock(mat.id, state.materialLots, state.currentDate);
    const available = Math.max(0, eligible - mat.reservedStock);
    const rop = calculateReorderPoint(mat);
    if (available <= rop) {
      alerts.push({
        id: `ALT-ROP-${mat.id}`,
        severity: available < mat.safetyStock ? 'CRITICA' : 'ADVERTENCIA',
        category: 'STOCK',
        title: `Stock bajo punto de reposición: ${mat.name}`,
        detail: `Disponible ${available} ${mat.unit} frente a ROP ${rop} ${mat.unit} (stock seguridad: ${mat.safetyStock}).`,
        targetTab: 'inventory',
        entityId: mat.id,
      });
    }
  }

  // 2. Lotes perecibles próximos a vencer (<= 10 días) o vencidos
  for (const lot of state.materialLots) {
    if (lot.status !== 'LIBERADO' || lot.quantity <= 0) continue;
    const daysLeft = daysBetween(state.currentDate, lot.expiryDate);
    if (daysLeft < 0) {
      alerts.push({
        id: `ALT-EXP-${lot.id}`,
        severity: 'CRITICA',
        category: 'FEFO',
        title: `Lote vencido excluido de planificación: ${lot.id}`,
        detail: `Caducó el ${lot.expiryDate}. No se considera en MRP ni consumo.`,
        targetTab: 'inventory',
        entityId: lot.id,
      });
    } else if (daysLeft <= 10) {
      alerts.push({
        id: `ALT-FEFO-${lot.id}`,
        severity: 'ADVERTENCIA',
        category: 'FEFO',
        title: `Prioridad FEFO en lote ${lot.id} (${daysLeft} días restantes)`,
        detail: `Vence el ${lot.expiryDate}. Se prioriza en la cola de consumo de producción.`,
        targetTab: 'inventory',
        entityId: lot.id,
      });
    }
  }

  // 3. Proveedores bloqueados o con OTIF degradado (< 85%) o documentos vencidos (T10)
  for (const sup of state.suppliers) {
    if (sup.status === 'BLOQUEADO') {
      alerts.push({
        id: `ALT-SUP-BLK-${sup.id}`,
        severity: 'CRITICA',
        category: 'PROVEEDOR',
        title: `Proveedor bloqueado: ${sup.name}`,
        detail: `Excluido del ranking automático de compras hasta reactivación.`,
        targetTab: 'suppliers',
        entityId: sup.id,
      });
    } else if (sup.docsExpiryDate < state.currentDate) {
      alerts.push({
        id: `ALT-SUP-DOC-${sup.id}`,
        severity: 'CRITICA',
        category: 'PROVEEDOR',
        title: `Certificación vencida: ${sup.name}`,
        detail: `Documentación venció el ${sup.docsExpiryDate}. Bloqueado para selección automática.`,
        targetTab: 'suppliers',
        entityId: sup.id,
      });
    } else if (sup.otifScore < 85) {
      alerts.push({
        id: `ALT-SUP-OTIF-${sup.id}`,
        severity: 'ADVERTENCIA',
        category: 'PROVEEDOR',
        title: `Desempeño OTIF degradado: ${sup.name}`,
        detail: `OTIF actual ${sup.otifScore}% por retrasos acumulados (umbral mínimo 85%).`,
        targetTab: 'suppliers',
        entityId: sup.id,
      });
    }
  }

  // 4. Inspecciones de calidad pendientes o rechazadas
  for (const insp of state.inspections) {
    if (insp.result === 'PENDIENTE') {
      alerts.push({
        id: `ALT-QC-${insp.id}`,
        severity: 'ADVERTENCIA',
        category: 'CALIDAD',
        title: `Inspección pendiente: ${insp.lotId}`,
        detail: `${insp.type === 'MATERIA_PRIMA' ? 'Materia prima' : 'Producto terminado'} en cuarentena esperando liberación.`,
        targetTab: 'quality',
        entityId: insp.id,
      });
    }
  }

  // 5. Órdenes con riesgo de incumplimiento de fecha
  for (const po of state.productionOrders) {
    if (po.status !== 'COMPLETADA' && !po.feasible) {
      alerts.push({
        id: `ALT-EDD-${po.id}`,
        severity: 'CRITICA',
        category: 'ORDEN',
        title: `Riesgo de retraso en producción: ${po.id}`,
        detail: `Fin estimado ${po.plannedEndDate} supera la fecha requerida ${po.dueDate}.`,
        targetTab: 'production',
        entityId: po.id,
      });
    }
  }

  return alerts;
}
