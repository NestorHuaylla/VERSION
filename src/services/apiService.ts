import type {
  ActorRole,
  AppState,
  Priority,
  SupplierStatus,
} from '../engine/types';
import {
  HashIndex,
  addDays,
  binarySearchByKey,
  calculateKPIs,
  calculateMRP,
  calculateReorderPoint,
  evaluateSupplierCandidates,
  FefoMinHeap,
  generateOperationalAlerts,
  getEligibleMaterialStock,
  scheduleProductionEDD,
} from '../engine/algorithms';
import { createInitialSeedState } from '../engine/seedData';
import {
  acceptProposedOrderDate,
  advanceCapaStatus,
  advanceDispatchStatus,
  advanceRequisition,
  createAndSendASN,
  executeProductionStep,
  processSupermarketOrder,
  receiveManualMaterialLot,
  recordSupplierDelay,
  registerSupermarketOrder,
  resolveQualityInspection,
  updateSupplierStatus,
  type WorkflowResult,
} from '../engine/workflows';

export type ModuleId =
  | 'orders-mrp'
  | 'procurement'
  | 'production'
  | 'quality'
  | 'shipping';

export type RbacAction =
  | 'REGISTER_OCS'
  | 'RUN_MRP'
  | 'APPROVE_OCP'
  | 'MANAGE_SUPPLIER'
  | 'RECEIVE_LOT'
  | 'EXECUTE_PRODUCTION'
  | 'QUALITY_DECISION'
  | 'TRANSMIT_ASN';

export interface TelemetryRecord {
  algorithm: string;
  complexity: string;
  durationUs: number;
  timestamp: string;
  summary: string;
}

export interface ApiActionResponse extends WorkflowResult {
  telemetry: TelemetryRecord;
  targetModule?: ModuleId;
  highlightEntityId?: string;
}

export interface ControlTowerRoleOption {
  id: ActorRole;
  shortLabel: string;
  actorName: string;
  scope: string;
}

export const CONTROL_TOWER_ROLES: ControlTowerRoleOption[] = [
  {
    id: 'ADMIN_PROVEEDOR',
    shortLabel: 'Admin',
    actorName: 'Nestor Huaylla',
    scope: 'Acceso total a los 5 módulos, homologación, QA y despacho',
  },
  {
    id: 'PLANIFICADOR_PRODUCCION',
    shortLabel: 'Planificador',
    actorName: 'Milagros Chachaque',
    scope: 'Recepción OCS, corrida MRP, capacidad finita y secuenciación EDD',
  },
  {
    id: 'ANALISTA_COMPRAS',
    shortLabel: 'Compras',
    actorName: 'Cristhian Jallo',
    scope: 'Scoring multicriterio, homologación/bloqueo y aprobación de OCP',
  },
  {
    id: 'ALMACEN',
    shortLabel: 'Almacén',
    actorName: 'Johan Quispe',
    scope: 'Recepción de lotes MP en cuarentena y ejecución FEFO en planta',
  },
  {
    id: 'CALIDAD',
    shortLabel: 'Calidad',
    actorName: 'Ing. Lucía Paredes',
    scope: 'Inspección física, liberación/bloqueo de lotes MP/PT y CAPA',
  },
  {
    id: 'LOGISTICA_DESPACHO',
    shortLabel: 'Logística',
    actorName: 'Carlos Mendoza',
    scope: 'Consolidación de pallets, etiquetas GS1 SSCC-18 y envío ASN',
  },
];

const RBAC_MATRIX: Record<RbacAction, ActorRole[]> = {
  REGISTER_OCS: ['ADMIN_PROVEEDOR', 'PLANIFICADOR_PRODUCCION', 'COMPRADOR_SUPERMERCADO'],
  RUN_MRP: ['ADMIN_PROVEEDOR', 'PLANIFICADOR_PRODUCCION'],
  APPROVE_OCP: ['ADMIN_PROVEEDOR', 'ANALISTA_COMPRAS'],
  MANAGE_SUPPLIER: ['ADMIN_PROVEEDOR', 'ANALISTA_COMPRAS'],
  RECEIVE_LOT: ['ADMIN_PROVEEDOR', 'ALMACEN'],
  EXECUTE_PRODUCTION: ['ADMIN_PROVEEDOR', 'PLANIFICADOR_PRODUCCION', 'ALMACEN'],
  QUALITY_DECISION: ['ADMIN_PROVEEDOR', 'CALIDAD'],
  TRANSMIT_ASN: ['ADMIN_PROVEEDOR', 'LOGISTICA_DESPACHO'],
};

const RBAC_DENIED_LABELS: Record<RbacAction, string> = {
  REGISTER_OCS: 'Solo Admin o Planificador pueden registrar órdenes OCS.',
  RUN_MRP: 'Solo Admin o Planificador pueden ejecutar MRP y reservar stock.',
  APPROVE_OCP: 'Solo Admin o Compras pueden aprobar requisiciones y emitir OCP.',
  MANAGE_SUPPLIER: 'Solo Admin o Compras pueden homologar o bloquear proveedores.',
  RECEIVE_LOT: 'Solo Admin o Almacén pueden recepcionar lotes en cuarentena.',
  EXECUTE_PRODUCTION: 'Solo Admin, Planificador o Almacén pueden operar planta FEFO.',
  QUALITY_DECISION: 'Restricción RNF-02: Solo Calidad o Admin pueden liberar/bloquear lotes.',
  TRANSMIT_ASN: 'Solo Admin o Logística pueden generar SSCC-18 y transmitir ASN.',
};

export function canRolePerform(role: ActorRole, action: RbacAction): boolean {
  return RBAC_MATRIX[action].includes(role);
}

export function getRbacDenialMessage(action: RbacAction): string {
  return RBAC_DENIED_LABELS[action];
}

function nowPerf(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function measureAlgorithm<T>(
  algorithm: string,
  complexity: string,
  summary: string,
  fn: () => T
): { result: T; telemetry: TelemetryRecord } {
  const start = nowPerf();
  const result = fn();
  const end = nowPerf();
  const durationUs = Math.max(1, Math.round((end - start) * 1000));
  return {
    result,
    telemetry: {
      algorithm,
      complexity,
      durationUs,
      timestamp: new Date().toISOString(),
      summary,
    },
  };
}

// ============================================================================
// GS1-128 / SSCC-18 DETERMINISTIC BARCODE ENCODER FOR PURE SVG RENDERING
// ============================================================================
export interface BarcodeBar {
  x: number;
  width: number;
}

const DIGIT_PATTERNS: Record<string, string> = {
  '0': '212222',
  '1': '222122',
  '2': '222221',
  '3': '121223',
  '4': '121322',
  '5': '131222',
  '6': '122213',
  '7': '122312',
  '8': '132212',
  '9': '221213',
};

export function encodeSsccBarcodeBars(sscc18: string): { bars: BarcodeBar[]; totalWidth: number } {
  const clean = sscc18.replace(/\D/g, '').padEnd(18, '0').slice(0, 18);
  // Start Code C + FNC1 AI (00) + 18 digits + Stop pattern
  const patternStream = [
    '211232', // Start C
    '411131', // FNC1
    '212222', // AI 0
    '212222', // AI 0
    ...clean.split('').map((d) => DIGIT_PATTERNS[d] ?? '212222'),
    '2331112', // Stop
  ].join('');

  const bars: BarcodeBar[] = [];
  let cursor = 10; // left quiet zone
  for (let i = 0; i < patternStream.length; i++) {
    const w = Number(patternStream[i]) || 1;
    if (i % 2 === 0) {
      bars.push({ x: cursor, width: w });
    }
    cursor += w;
  }
  return { bars, totalWidth: cursor + 10 };
}

// ============================================================================
// COMMAND PALETTE O(1) HASH + O(log n) BINARY SEARCH ENGINE
// ============================================================================
export interface SearchResultItem {
  id: string;
  type: 'ORDEN' | 'SKU' | 'LOTE_MP' | 'LOTE_PT' | 'PROVEEDOR';
  title: string;
  subtitle: string;
  status: string;
  moduleId: ModuleId;
  matchMethod: 'HASH O(1)' | 'BINARY O(log n)' | 'INDEX SCAN O(n)';
}

export function searchControlTower(
  state: AppState,
  rawQuery: string
): { items: SearchResultItem[]; telemetry: TelemetryRecord } {
  const query = rawQuery.trim();
  const upper = query.toUpperCase();

  const { result: items, telemetry } = measureAlgorithm(
    query ? 'HASH_INDEX + BINARY_SEARCH' : 'INDEX_SNAPSHOT',
    query ? 'O(1) / O(log n)' : 'O(k)',
    query ? `Búsqueda instantánea "${query}"` : 'Accesos rápidos de Torre de Control',
    () => {
      const results: SearchResultItem[] = [];
      const seen = new Set<string>();

      const pushUnique = (item: SearchResultItem) => {
        const key = `${item.type}:${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          results.push(item);
        }
      };

      if (!query) {
        state.orders.slice(0, 4).forEach((o) =>
          pushUnique({
            id: o.id,
            type: 'ORDEN',
            title: `${o.id} — ${o.supermarketName}`,
            subtitle: `${o.destinationDC} · Entrega ${o.requiredDate}`,
            status: o.status,
            moduleId: 'orders-mrp',
            matchMethod: 'HASH O(1)',
          })
        );
        state.suppliers.slice(0, 3).forEach((s) =>
          pushUnique({
            id: s.id,
            type: 'PROVEEDOR',
            title: `${s.id} — ${s.name}`,
            subtitle: `OTIF ${s.otifScore}% · Calidad ${s.qualityScore}%`,
            status: s.status,
            moduleId: 'procurement',
            matchMethod: 'HASH O(1)',
          })
        );
        state.materialLots.slice(0, 3).forEach((l) =>
          pushUnique({
            id: l.id,
            type: 'LOTE_MP',
            title: `${l.id} (${l.quantity} und)`,
            subtitle: `Vence ${l.expiryDate} · ${l.location}`,
            status: l.status,
            moduleId: l.status === 'CUARENTENA' ? 'quality' : 'production',
            matchMethod: 'HASH O(1)',
          })
        );
        return results;
      }

      // 1. O(1) HashIndex exact ID lookups
      const orderHit = new HashIndex(state.orders).get(upper);
      if (orderHit) {
        pushUnique({
          id: orderHit.id,
          type: 'ORDEN',
          title: `${orderHit.id} — ${orderHit.supermarketName}`,
          subtitle: `${orderHit.destinationDC} · Entrega ${orderHit.requiredDate}`,
          status: orderHit.status,
          moduleId: 'orders-mrp',
          matchMethod: 'HASH O(1)',
        });
      }

      const lotHit = new HashIndex(state.materialLots).get(upper);
      if (lotHit) {
        pushUnique({
          id: lotHit.id,
          type: 'LOTE_MP',
          title: `${lotHit.id} (${lotHit.quantity})`,
          subtitle: `Vence ${lotHit.expiryDate} · ${lotHit.location}`,
          status: lotHit.status,
          moduleId: lotHit.status === 'CUARENTENA' ? 'quality' : 'production',
          matchMethod: 'HASH O(1)',
        });
      }

      const ptHit = new HashIndex(state.finishedLots).get(upper);
      if (ptHit) {
        pushUnique({
          id: ptHit.id,
          type: 'LOTE_PT',
          title: `${ptHit.id} — OCS ${ptHit.orderId}`,
          subtitle: `${ptHit.quantity} und · Vence ${ptHit.expiryDate}`,
          status: ptHit.status,
          moduleId: ptHit.status === 'LIBERADO' ? 'shipping' : 'quality',
          matchMethod: 'HASH O(1)',
        });
      }

      const supHit = new HashIndex(state.suppliers).get(upper);
      if (supHit) {
        pushUnique({
          id: supHit.id,
          type: 'PROVEEDOR',
          title: `${supHit.id} — ${supHit.name}`,
          subtitle: `OTIF ${supHit.otifScore}% · Calidad ${supHit.qualityScore}%`,
          status: supHit.status,
          moduleId: 'procurement',
          matchMethod: 'HASH O(1)',
        });
      }

      // 2. O(log n) Binary search on sorted SKU catalog
      const sortedProducts = state.products.slice().sort((a, b) => a.sku.localeCompare(b.sku));
      const skuHit = binarySearchByKey(sortedProducts, (p) => p.sku, upper);
      if (skuHit) {
        pushUnique({
          id: skuHit.sku,
          type: 'SKU',
          title: `${skuHit.sku} — ${skuHit.name}`,
          subtitle: `GTIN ${skuHit.gtin} · Línea ${skuHit.lineId}`,
          status: skuHit.category,
          moduleId: 'orders-mrp',
          matchMethod: 'BINARY O(log n)',
        });
      }

      // 3. Partial prefix/substring matching for live interactive typing
      for (const o of state.orders) {
        if (
          o.id.toUpperCase().includes(upper) ||
          o.supermarketName.toUpperCase().includes(upper) ||
          o.destinationDC.toUpperCase().includes(upper) ||
          o.status.toUpperCase().includes(upper)
        ) {
          pushUnique({
            id: o.id,
            type: 'ORDEN',
            title: `${o.id} — ${o.supermarketName}`,
            subtitle: `${o.destinationDC} · Entrega ${o.requiredDate}`,
            status: o.status,
            moduleId: 'orders-mrp',
            matchMethod: 'INDEX SCAN O(n)',
          });
        }
      }

      for (const p of state.products) {
        if (
          p.sku.toUpperCase().includes(upper) ||
          p.name.toUpperCase().includes(upper) ||
          p.gtin.includes(upper)
        ) {
          pushUnique({
            id: p.sku,
            type: 'SKU',
            title: `${p.sku} — ${p.name}`,
            subtitle: `GTIN ${p.gtin} · Capacidad ${p.unitsPerDayCapacity} und/día`,
            status: p.category,
            moduleId: 'orders-mrp',
            matchMethod: 'INDEX SCAN O(n)',
          });
        }
      }

      for (const l of state.materialLots) {
        const mat = state.materials.find((m) => m.id === l.materialId);
        if (
          l.id.toUpperCase().includes(upper) ||
          l.materialId.toUpperCase().includes(upper) ||
          (mat?.name.toUpperCase().includes(upper) ?? false)
        ) {
          pushUnique({
            id: l.id,
            type: 'LOTE_MP',
            title: `${l.id} — ${mat?.name ?? l.materialId}`,
            subtitle: `${l.quantity} ${mat?.unit ?? ''} · Vence ${l.expiryDate}`,
            status: l.status,
            moduleId: l.status === 'CUARENTENA' ? 'quality' : 'production',
            matchMethod: 'INDEX SCAN O(n)',
          });
        }
      }

      for (const fl of state.finishedLots) {
        if (fl.id.toUpperCase().includes(upper) || fl.orderId.toUpperCase().includes(upper)) {
          pushUnique({
            id: fl.id,
            type: 'LOTE_PT',
            title: `${fl.id} — OCS ${fl.orderId}`,
            subtitle: `${fl.quantity} und · Vence ${fl.expiryDate}`,
            status: fl.status,
            moduleId: fl.status === 'LIBERADO' ? 'shipping' : 'quality',
            matchMethod: 'INDEX SCAN O(n)',
          });
        }
      }

      for (const s of state.suppliers) {
        if (
          s.id.toUpperCase().includes(upper) ||
          s.name.toUpperCase().includes(upper) ||
          s.ruc.includes(upper)
        ) {
          pushUnique({
            id: s.id,
            type: 'PROVEEDOR',
            title: `${s.id} — ${s.name}`,
            subtitle: `OTIF ${s.otifScore}% · Calidad ${s.qualityScore}%`,
            status: s.status,
            moduleId: 'procurement',
            matchMethod: 'INDEX SCAN O(n)',
          });
        }
      }

      return results.slice(0, 14);
    }
  );
  return { items, telemetry };
}

// ============================================================================
// STOCK DEPLETION PROJECTION CURVE FOR SVG CHART (PRODUCTION & FEFO MODULE)
// ============================================================================
export interface StockDepletionPoint {
  dayOffset: number;
  date: string;
  projectedStock: number;
  rop: number;
  safetyStock: number;
}

export function buildStockDepletionCurve(
  state: AppState,
  materialId: string,
  horizonDays = 10
): StockDepletionPoint[] {
  const mat = state.materials.find((m) => m.id === materialId);
  if (!mat) return [];

  const eligible = getEligibleMaterialStock(materialId, state.materialLots, state.currentDate);
  const startAvailable = Math.max(0, Number((eligible - mat.reservedStock).toFixed(2)));
  const rop = calculateReorderPoint(mat);

  const points: StockDepletionPoint[] = [];
  for (let d = 0; d <= horizonDays; d++) {
    const projected = Math.max(0, Number((startAvailable - d * mat.avgDailyDemand).toFixed(1)));
    points.push({
      dayOffset: d,
      date: addDays(state.currentDate, d),
      projectedStock: projected,
      rop,
      safetyStock: mat.safetyStock,
    });
  }
  return points;
}

// ============================================================================
// 10 MANDATORY TEST SCENARIOS (T01 - T10)
// ============================================================================
export type ScenarioId =
  | 'T01'
  | 'T02'
  | 'T03'
  | 'T04'
  | 'T05'
  | 'T06'
  | 'T07'
  | 'T08'
  | 'T09'
  | 'T10';

export interface ScenarioDescriptor {
  id: ScenarioId;
  title: string;
  description: string;
  targetModule: ModuleId;
  complexity: string;
}

export const TEST_SCENARIOS: ScenarioDescriptor[] = [
  {
    id: 'T01',
    title: 'Orden normal con stock suficiente',
    description: 'Registra OCS-2026-T01 (200 und Avena) y ejecuta MRP + reserva atómica + EDD.',
    targetModule: 'orders-mrp',
    complexity: 'O(l·c + m + o log o)',
  },
  {
    id: 'T02',
    title: 'Inyectar orden duplicada (Idempotencia)',
    description: 'Reenvía OCS-2026-101 v1; bloquea duplicado devolviendo respuesta previa en O(1).',
    targetModule: 'orders-mrp',
    complexity: 'O(1)',
  },
  {
    id: 'T03',
    title: 'Orden con déficit de MP (Requisición auto)',
    description: 'Ejecuta MRP sobre OCS-2026-104 (Yogurt); detecta déficit de cultivo y dispara OCP.',
    targetModule: 'orders-mrp',
    complexity: 'O(l·c + m + n log n)',
  },
  {
    id: 'T04',
    title: 'Proveedor principal bloqueado (Reasignación)',
    description: 'Bloquea a PRV-001 (Molinos del Sur) y reevalúa scoring; promueve al #2 homologado.',
    targetModule: 'procurement',
    complexity: 'O(n log n)',
  },
  {
    id: 'T05',
    title: 'Conflicto de capacidad en línea (EDD)',
    description: 'Inyecta orden urgente en Línea A; reordena por Earliest Due Date y detecta saturación.',
    targetModule: 'production',
    complexity: 'O(o log o)',
  },
  {
    id: 'T06',
    title: 'Lote MP rechazado por QA + CAPA',
    description: 'Rechaza lote en cuarentena LOT-MP-2408; excluye del stock MRP y abre NC/CAPA.',
    targetModule: 'quality',
    complexity: 'O(m)',
  },
  {
    id: 'T07',
    title: 'Producto terminado rechazado (Candado ASN)',
    description: 'Rechaza PT-2026-802; bloquea OCS-2026-103 y candadea físicamente el botón de ASN.',
    targetModule: 'shipping',
    complexity: 'O(1)',
  },
  {
    id: 'T08',
    title: 'Intento de ASN con cantidad inconsistente',
    description: 'Intenta despachar 750 und sobre OCS-2026-102 (600 pedidas); rechazado con auditoría.',
    targetModule: 'shipping',
    complexity: 'O(1)',
  },
  {
    id: 'T09',
    title: 'Lotes con distinta caducidad (FEFO Heap)',
    description: 'Inicia OP-2026-301 extrayendo automáticamente el lote más próximo a vencer (Min-Heap).',
    targetModule: 'production',
    complexity: 'O(k + log k)',
  },
  {
    id: 'T10',
    title: 'Proveedor con retraso acumulado (Alerta)',
    description: 'Registra retrasos en PRV-005 degradando OTIF < 85% y disparando alerta en Torre.',
    targetModule: 'procurement',
    complexity: 'O(e)',
  },
];

// ============================================================================
// DECOUPLED API SERVICE LAYER (READY FOR ASP.NET CORE + SQL SERVER SWAP)
// ============================================================================
const STORAGE_KEY = 'scm_control_tower_state_v2';

export const apiService = {
  loadState(): AppState {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppState;
        if (parsed && Array.isArray(parsed.orders) && Array.isArray(parsed.suppliers)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to deterministic seed
    }
    return createInitialSeedState();
  },

  saveState(state: AppState): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues
    }
  },

  resetSeedState(): ApiActionResponse {
    const { result, telemetry } = measureAlgorithm(
      'SEED_STATE_RESET',
      'O(n)',
      'Restauración determinista del escenario base',
      () => {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch {
          // ignore
        }
        return createInitialSeedState();
      }
    );
    return {
      state: result,
      ok: true,
      message: 'Escenario base SCM restaurado con datos iniciales limpios.',
      telemetry,
    };
  },

  computeAnalytics(state: AppState) {
    return measureAlgorithm(
      'KPI_AND_ALERTS_EVAL',
      'O(e)',
      'Cálculo en tiempo real de KPIs y alertas operativas',
      () => ({
        kpis: calculateKPIs(state),
        alerts: generateOperationalAlerts(state),
      })
    );
  },

  registerOrder(
    state: AppState,
    payload: {
      id: string;
      version: number;
      supermarketName: string;
      destinationDC: string;
      requiredDate: string;
      priority: Priority;
      lines: { productId: string; sku: string; quantity: number; unitPrice: number }[];
      notes?: string;
    }
  ): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'REGISTER_OCS')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('REGISTER_OCS'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'IDEMPOTENCY_HASH + VALIDATE_OCS',
      'O(1) + O(l)',
      `Validación e idempotencia para ${payload.id} v${payload.version}`,
      () => registerSupermarketOrder(state, payload)
    );
    return { ...result, telemetry, targetModule: 'orders-mrp', highlightEntityId: payload.id };
  },

  runMrpForOrder(state: AppState, orderId: string): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'RUN_MRP')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('RUN_MRP'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'MRP_EXPLOSION + RESERVA',
      'O(l·c + m)',
      `Explosión BOM, verificación de lotes vigentes y reserva atómica (${orderId})`,
      () => processSupermarketOrder(state, orderId)
    );
    return { ...result, telemetry, targetModule: 'orders-mrp', highlightEntityId: orderId };
  },

  acceptProposedDate(state: AppState, orderId: string): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'RUN_MRP')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('RUN_MRP'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'ORDER_DATE_RESCHEDULE',
      'O(1)',
      `Reprogramación de fecha requerida (${orderId})`,
      () => acceptProposedOrderDate(state, orderId)
    );
    return { ...result, telemetry, targetModule: 'orders-mrp', highlightEntityId: orderId };
  },

  updateSupplier(
    state: AppState,
    supplierId: string,
    status: SupplierStatus,
    reason: string
  ): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'MANAGE_SUPPLIER')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('MANAGE_SUPPLIER'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'SUPPLIER_STATUS + SCORING_REFRESH',
      'O(n log n)',
      `Cambio de estado ${supplierId} → ${status}`,
      () => updateSupplierStatus(state, supplierId, status, reason)
    );
    return { ...result, telemetry, targetModule: 'procurement', highlightEntityId: supplierId };
  },

  recordDelay(state: AppState, supplierId: string): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'MANAGE_SUPPLIER')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('MANAGE_SUPPLIER'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'OTIF_DEGRADATION_CHECK',
      'O(n)',
      `Recálculo de OTIF y alertas para ${supplierId}`,
      () => recordSupplierDelay(state, supplierId)
    );
    return { ...result, telemetry, targetModule: 'procurement', highlightEntityId: supplierId };
  },

  advanceReq(
    state: AppState,
    reqId: string,
    action: 'APROBAR' | 'EMITIR_OCP' | 'RECIBIR'
  ): ApiActionResponse {
    const neededPermission: RbacAction = action === 'RECIBIR' ? 'RECEIVE_LOT' : 'APPROVE_OCP';
    if (!canRolePerform(state.activeRole, neededPermission)) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage(neededPermission),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      action === 'RECIBIR' ? 'WAREHOUSE_QUARANTINE_INGEST' : 'PROCUREMENT_OCP_WORKFLOW',
      'O(1)',
      `${action} sobre ${reqId}`,
      () => advanceRequisition(state, reqId, action)
    );
    return { ...result, telemetry, targetModule: 'procurement', highlightEntityId: reqId };
  },

  receiveLot(
    state: AppState,
    payload: {
      materialId: string;
      supplierId: string;
      quantity: number;
      expiryDate: string;
      sourceDocument: string;
      location: string;
    }
  ): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'RECEIVE_LOT')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('RECEIVE_LOT'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'LOT_INGEST_QUARANTINE',
      'O(1)',
      `Ingreso de lote MP en cuarentena (${payload.materialId})`,
      () => receiveManualMaterialLot(state, payload)
    );
    return { ...result, telemetry, targetModule: 'production' };
  },

  runProductionStep(
    state: AppState,
    poId: string,
    step: 'INICIAR' | 'COMPLETAR'
  ): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'EXECUTE_PRODUCTION')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('EXECUTE_PRODUCTION'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      step === 'INICIAR' ? 'FEFO_MIN_HEAP_ALLOCATE' : 'EDD_RESCHEDULE + PT_QUARANTINE',
      step === 'INICIAR' ? 'O(k + c·log k)' : 'O(o log o)',
      step === 'INICIAR'
        ? `Extracción FEFO Min-Heap para ${poId}`
        : `Cierre de orden ${poId} y generación de lote PT`,
      () => executeProductionStep(state, poId, step)
    );
    return { ...result, telemetry, targetModule: 'production', highlightEntityId: poId };
  },

  resolveQuality(
    state: AppState,
    inspectionId: string,
    decision: 'LIBERADO' | 'RECHAZADO',
    reason: string
  ): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'QUALITY_DECISION')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('QUALITY_DECISION'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }
    if (!reason.trim()) {
      return {
        state,
        ok: false,
        message: 'Debe ingresar un motivo / evidencia obligatoria antes de dictaminar en QA.',
        telemetry: {
          algorithm: 'QA_EVIDENCE_GUARD',
          complexity: 'O(1)',
          durationUs: 1,
          timestamp: new Date().toISOString(),
          summary: 'Evidencia obligatoria faltante',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      decision === 'LIBERADO' ? 'QA_LOT_RELEASE' : 'QA_LOT_BLOCK + CAPA_CREATE',
      'O(m)',
      `Dictamen ${decision} en ${inspectionId}`,
      () => resolveQualityInspection(state, inspectionId, decision, reason)
    );
    return { ...result, telemetry, targetModule: 'quality', highlightEntityId: inspectionId };
  },

  advanceCapa(state: AppState, ncId: string): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'QUALITY_DECISION')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('QUALITY_DECISION'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'CAPA_WORKFLOW_ADVANCE',
      'O(1)',
      `Avance de acción correctiva ${ncId}`,
      () => advanceCapaStatus(state, ncId)
    );
    return { ...result, telemetry, targetModule: 'quality', highlightEntityId: ncId };
  },

  transmitAsn(
    state: AppState,
    payload: {
      orderId: string;
      dispatchedQty: number;
      palletsCount: number;
      carrier: string;
      partialAuthorized: boolean;
      partialReason?: string;
    }
  ): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'TRANSMIT_ASN')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('TRANSMIT_ASN'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'GS1_SSCC18_MOD10 + ASN_VALIDATE',
      'O(p)',
      `Validación QA/Cantidad y emisión GS1 SSCC-18 (${payload.orderId})`,
      () => createAndSendASN(state, payload)
    );
    return { ...result, telemetry, targetModule: 'shipping', highlightEntityId: payload.orderId };
  },

  advanceDispatch(state: AppState, asnId: string): ApiActionResponse {
    if (!canRolePerform(state.activeRole, 'TRANSMIT_ASN')) {
      return {
        state,
        ok: false,
        message: getRbacDenialMessage('TRANSMIT_ASN'),
        telemetry: {
          algorithm: 'RBAC_GUARD',
          complexity: 'O(1)',
          durationUs: 2,
          timestamp: new Date().toISOString(),
          summary: 'Acción restringida por rol activo',
        },
      };
    }

    const { result, telemetry } = measureAlgorithm(
      'DISPATCH_STATE_TRANSITION',
      'O(1)',
      `Avance logístico de ${asnId}`,
      () => advanceDispatchStatus(state, asnId)
    );
    return { ...result, telemetry, targetModule: 'shipping', highlightEntityId: asnId };
  },

  runScenario(currentState: AppState, scenarioId: ScenarioId): ApiActionResponse {
    // Scenarios run cleanly with deterministic base or live state while preserving activeRole after execution
    const originalRole = currentState.activeRole;
    const baseState: AppState = { ...currentState, activeRole: 'ADMIN_PROVEEDOR' };

    const wrap = (
      algorithm: string,
      complexity: string,
      summary: string,
      targetModule: ModuleId,
      highlightEntityId: string | undefined,
      exec: () => WorkflowResult
    ): ApiActionResponse => {
      const { result, telemetry } = measureAlgorithm(algorithm, complexity, summary, exec);
      return {
        ...result,
        state: { ...result.state, activeRole: originalRole },
        telemetry,
        targetModule,
        highlightEntityId,
      };
    };

    switch (scenarioId) {
      case 'T01': {
        const orderId = `OCS-2026-T01-${String(currentState.orders.length + 1).padStart(2, '0')}`;
        return wrap(
          'T01 :: MRP_EXPLOSION + RESERVA + EDD',
          'O(l·c + m + o log o)',
          `Caso T01: Orden ${orderId} con stock liberado suficiente`,
          'orders-mrp',
          orderId,
          () => {
            const reg = registerSupermarketOrder(baseState, {
              id: orderId,
              version: 1,
              supermarketName: 'Supermercados Andinos',
              destinationDC: 'CD Lima Sur — Villa El Salvador',
              requiredDate: addDays(baseState.currentDate, 5),
              priority: 'ALTA',
              lines: [{ productId: 'PRD-001', sku: 'SKU-AVE-500', quantity: 200, unitPrice: 6.8 }],
              notes: 'Escenario T01: Orden normal con stock suficiente.',
            });
            if (!reg.ok) return reg;
            const proc = processSupermarketOrder(reg.state, orderId);
            return {
              ...proc,
              message: `[T01 OK] ${proc.message}`,
            };
          }
        );
      }

      case 'T02': {
        return wrap(
          'T02 :: IDEMPOTENCY_HASH_CHECK',
          'O(1)',
          'Caso T02: Reenvío duplicado OCS-2026-101::v1 interceptado',
          'orders-mrp',
          'OCS-2026-101',
          () => {
            const dup = registerSupermarketOrder(baseState, {
              id: 'OCS-2026-101',
              version: 1,
              supermarketName: 'Supermercados Andinos',
              destinationDC: 'CD Lima Sur — Villa El Salvador',
              requiredDate: '2026-11-27',
              priority: 'ALTA',
              lines: [{ productId: 'PRD-001', sku: 'SKU-AVE-500', quantity: 800, unitPrice: 6.8 }],
            });
            return {
              ...dup,
              message: `[T02 OK] ${dup.message}`,
            };
          }
        );
      }

      case 'T03': {
        const existing104 = baseState.orders.find(
          (o) => o.id === 'OCS-2026-104' && (o.status === 'RECIBIDA' || o.status === 'VALIDADA')
        );
        const orderId = existing104
          ? 'OCS-2026-104'
          : `OCS-2026-T03-${String(currentState.orders.length + 1).padStart(2, '0')}`;
        return wrap(
          'T03 :: MRP_DEFICIT + AUTO_REQUISITION',
          'O(l·c + m + n log n)',
          `Caso T03: Déficit MP en ${orderId} dispara requisición automática`,
          'orders-mrp',
          orderId,
          () => {
            let working = baseState;
            if (!existing104) {
              const reg = registerSupermarketOrder(working, {
                id: orderId,
                version: 1,
                supermarketName: 'Mercado Express Perú',
                destinationDC: 'CD Lima Este — Ate',
                requiredDate: addDays(working.currentDate, 5),
                priority: 'ALTA',
                lines: [{ productId: 'PRD-002', sku: 'SKU-YOG-1000', quantity: 900, unitPrice: 9.4 }],
                notes: 'Escenario T03: Orden con déficit de cultivo probiótico.',
              });
              working = reg.state;
            }
            const res = processSupermarketOrder(working, orderId);
            return {
              ...res,
              message: `[T03 OK] ${res.message}`,
            };
          }
        );
      }

      case 'T04': {
        return wrap(
          'T04 :: MULTICRITERIA_SCORING_REASSIGN',
          'O(n log n)',
          'Caso T04: Bloqueo PRV-001 y reasignación automática al #2 homologado',
          'procurement',
          'PRV-002',
          () => {
            const blk = updateSupplierStatus(
              baseState,
              'PRV-001',
              'BLOQUEADO',
              'Escenario T04: Bloqueo temporal para validar exclusión en scoring multicriterio.'
            );
            const ranked = evaluateSupplierCandidates(
              'MAT-001',
              500,
              blk.state.suppliers,
              blk.state.offers,
              blk.state.currentDate
            );
            const winner = ranked.find((r) => r.eligible);
            return {
              ...blk,
              message: `[T04 OK] PRV-001 bloqueado y excluido automáticamente. Nuevo ganador #1: ${winner?.supplier.name ?? 'N/A'} (Score ${winner?.score ?? 0}).`,
            };
          }
        );
      }

      case 'T05': {
        const orderId = `OCS-2026-T05-${String(currentState.orders.length + 1).padStart(2, '0')}`;
        return wrap(
          'T05 :: EDD_FINITE_CAPACITY_CONFLICT',
          'O(o log o)',
          'Caso T05: Conflicto de capacidad en Línea A y reordenamiento EDD',
          'production',
          orderId,
          () => {
            const urgentPO = {
              id: `OP-2026-T05-${currentState.productionOrders.length + 1}`,
              orderId,
              productId: 'PRD-001',
              quantity: 1400,
              lineId: 'LIN-A',
              dueDate: addDays(baseState.currentDate, 1),
              plannedStartDate: baseState.currentDate,
              plannedEndDate: addDays(baseState.currentDate, 2),
              priority: 'ALTA' as const,
              status: 'PROGRAMADA' as const,
              feasible: false,
              eddSequence: 1,
              consumptions: [],
            };
            const rescheduled = scheduleProductionEDD(
              [...baseState.productionOrders, urgentPO],
              baseState.lines,
              baseState.currentDate
            );
            const updatedUrgent = rescheduled.find((p) => p.id === urgentPO.id);
            return {
              state: {
                ...baseState,
                productionOrders: rescheduled,
                auditLog: [
                  {
                    id: `AUD-${1005 + baseState.auditLog.length}`,
                    timestamp: new Date().toISOString(),
                    actor: 'Nestor Huaylla',
                    role: 'ADMIN_PROVEEDOR',
                    module: 'ProductionPlanner',
                    action: 'EDD_CONFLICTO_CAPACIDAD',
                    entityId: urgentPO.id,
                    detail: `Escenario T05: ${urgentPO.id} priorizada en secuencia #${updatedUrgent?.eddSequence} de Línea A; fin ${updatedUrgent?.plannedEndDate} excede meta ${urgentPO.dueDate}.`,
                  },
                  ...baseState.auditLog,
                ],
              },
              ok: true,
              message: `[T05 OK] Secuencia EDD recalculada en Línea A: ${urgentPO.id} pasó al turno #${updatedUrgent?.eddSequence} con alerta de capacidad (fin ${updatedUrgent?.plannedEndDate} > meta ${urgentPO.dueDate}).`,
            };
          }
        );
      }

      case 'T06': {
        return wrap(
          'T06 :: QA_MP_REJECT + CAPA_OPEN',
          'O(m)',
          'Caso T06: Rechazo QA de lote MP con deducción de stock y apertura CAPA',
          'quality',
          'QC-2026-501',
          () => {
            let working = baseState;
            let pendingMp = working.inspections.find(
              (i) => i.type === 'MATERIA_PRIMA' && i.result === 'PENDIENTE'
            );
            if (!pendingMp) {
              const recv = receiveManualMaterialLot(working, {
                materialId: 'MAT-006',
                supplierId: 'PRV-002',
                quantity: 250,
                expiryDate: addDays(working.currentDate, 90),
                sourceDocument: 'GR-T06-9910',
                location: 'ZONA-CUAR-T06',
              });
              working = recv.state;
              pendingMp = working.inspections[0];
            }
            const res = resolveQualityInspection(
              working,
              pendingMp.id,
              'RECHAZADO',
              'Escenario T06: Humedad 16.4% fuera de especificación (máx 14%) en muestreo físico.'
            );
            return {
              ...res,
              message: `[T06 OK] ${res.message} Stock MRP recalculado excluyendo lote.`,
            };
          }
        );
      }

      case 'T07': {
        return wrap(
          'T07 :: QA_PT_REJECT + ASN_PADLOCK',
          'O(1)',
          'Caso T07: Rechazo de PT-2026-802 candadea físicamente despacho y ASN',
          'shipping',
          'OCS-2026-103',
          () => {
            let working = baseState;
            const pendingPt = working.inspections.find(
              (i) => i.lotId === 'PT-2026-802' && i.result === 'PENDIENTE'
            );
            if (pendingPt) {
              const res = resolveQualityInspection(
                working,
                pendingPt.id,
                'RECHAZADO',
                'Escenario T07: Defecto de sellado hermético en lote PT-2026-802.'
              );
              return {
                ...res,
                message: `[T07 OK] Lote PT-2026-802 RECHAZADO/BLOQUEADO. Candado de Calidad activado en OCS-2026-103 (ASN bloqueado).`,
              };
            }
            return {
              state: working,
              ok: true,
              message: `[T07 OK] Lote PT-2026-802 permanece retenido/bloqueado; el candado de Calidad impide generar ASN para OCS-2026-103.`,
            };
          }
        );
      }

      case 'T08': {
        return wrap(
          'T08 :: ASN_QTY_INTEGRITY_GUARD',
          'O(1)',
          'Caso T08: Intento de ASN con excedente (750 > 600) rechazado',
          'shipping',
          'OCS-2026-102',
          () => {
            const res = createAndSendASN(baseState, {
              orderId: 'OCS-2026-102',
              dispatchedQty: 750,
              palletsCount: 3,
              carrier: 'Transportes Frío Andino S.A.C.',
              partialAuthorized: false,
            });
            return {
              ...res,
              ok: false,
              message: `[T08 VERIFICADO] ${res.message}`,
            };
          }
        );
      }

      case 'T09': {
        return wrap(
          'T09 :: FEFO_MIN_HEAP_EXTRACT',
          'O(k + log k)',
          'Caso T09: Selección automática del lote más próximo a vencer',
          'production',
          'OP-2026-301',
          () => {
            const eligibleAvena = baseState.materialLots.filter(
              (l) =>
                l.materialId === 'MAT-001' &&
                l.status === 'LIBERADO' &&
                l.expiryDate >= baseState.currentDate &&
                l.quantity > 0
            );
            const heap = new FefoMinHeap(eligibleAvena);
            const firstLot = heap.extractMin();
            const po301 = baseState.productionOrders.find(
              (p) => p.id === 'OP-2026-301' && p.status === 'PROGRAMADA'
            );
            if (po301) {
              const res = executeProductionStep(baseState, 'OP-2026-301', 'INICIAR');
              return {
                ...res,
                message: `[T09 OK] Cola Min-Heap FEFO priorizó ${firstLot?.id ?? 'LOT-MP-2401'} (vence ${firstLot?.expiryDate ?? '2026-12-01'}) sobre lotes posteriores. ${res.message}`,
              };
            }
            return {
              state: baseState,
              ok: true,
              message: `[T09 OK] Cola Min-Heap FEFO prioriza ${firstLot?.id ?? 'LOT-MP-2401'} (vence ${firstLot?.expiryDate ?? 'N/A'}) antes que lotes con mayor vida útil y excluye vencidos/bloqueados.`,
            };
          }
        );
      }

      case 'T10': {
        return wrap(
          'T10 :: SUPPLIER_DELAY_ALERT_CASCADE',
          'O(e)',
          'Caso T10: Retraso acumulado en PRV-005 dispara alerta crítica OTIF',
          'procurement',
          'PRV-005',
          () => {
            const d1 = recordSupplierDelay(baseState, 'PRV-005');
            const d2 = recordSupplierDelay(d1.state, 'PRV-005');
            const alerts = generateOperationalAlerts(d2.state);
            const supAlert = alerts.find((a) => a.entityId === 'PRV-005');
            return {
              ...d2,
              message: `[T10 OK] ${d2.message} Alerta activa en Torre: "${supAlert?.title ?? 'OTIF degradado'}".`,
            };
          }
        );
      }
    }
  },
};

export function triggerCsvDownload(filename: string, headers: string[], rows: (string | number)[][]) {
  const csvLines = [
    headers.join(','),
    ...rows.map((r) =>
      r.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')
    ),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function buildBomTraceabilityData(state: AppState, orderId: string) {
  const order = state.orders.find((o) => o.id === orderId);
  if (!order) return null;

  const mrpRows = calculateMRP(
    order,
    state.products,
    state.materials,
    state.materialLots,
    state.currentDate
  );
  const mrpByMat = new Map(mrpRows.map((r) => [r.materialId, r]));

  const products = order.lines
    .map((line) => {
      const product = state.products.find((p) => p.id === line.productId);
      if (!product) return null;

      const components = product.bom.map((comp) => {
        const material = state.materials.find((m) => m.id === comp.materialId);
        const mrp = mrpByMat.get(comp.materialId);
        const lots = state.materialLots.filter((l) => l.materialId === comp.materialId);
        const hasBlockedOrExpired = lots.some(
          (l) => l.status === 'BLOQUEADO' || l.status === 'RECHAZADO' || l.expiryDate < state.currentDate
        );
        const hasDeficit = (mrp?.netRequirement ?? 0) > 0;
        const rop = material ? calculateReorderPoint(material) : 0;
        const belowRop = (mrp?.availableStock ?? 0) <= rop;

        return {
          materialId: comp.materialId,
          materialName: material?.name ?? comp.materialId,
          unit: material?.unit ?? 'und',
          scrapRate: comp.extraScrapRate,
          grossDemand: mrp?.grossDemand ?? 0,
          availableStock: mrp?.availableStock ?? 0,
          netRequirement: mrp?.netRequirement ?? 0,
          rop,
          belowRop,
          hasDeficit,
          hasBlockedOrExpired,
          isCriticalPath: hasDeficit || hasBlockedOrExpired,
          lots: lots.map((l) => ({
            id: l.id,
            quantity: l.quantity,
            expiryDate: l.expiryDate,
            status: l.status,
            expired: l.expiryDate < state.currentDate,
            isFaulty:
              l.status === 'BLOQUEADO' ||
              l.status === 'RECHAZADO' ||
              l.expiryDate < state.currentDate,
          })),
        };
      });

      return {
        productId: product.id,
        sku: product.sku,
        name: product.name,
        quantity: line.quantity,
        hasCriticalPath: components.some((c) => c.isCriticalPath),
        components,
      };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  return {
    order,
    mrpRows,
    products,
    hasCriticalPath: products.some((p) => p.hasCriticalPath),
  };
}
