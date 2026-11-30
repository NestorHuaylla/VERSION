import type {
  ActorRole,
  AppState,
  AuditLogEntry,
  DispatchASN,
  FinishedProductLot,
  MaterialLot,
  NonConformity,
  OrderLine,
  Priority,
  ProductionOrder,
  PurchaseRequisition,
  SupermarketOrder,
  SupplierStatus,
} from '../types/domain';
import {
  HashIndex,
  addDays,
  allocateLotsFEFO,
  calculateMRP,
  checkOrderIdempotency,
  daysBetween,
  generateGS1SSCC,
  makeIdempotencyKey,
  scheduleProductionEDD,
  selectBestSupplier,
  validateASNDispatch,
  validateSupermarketOrder,
} from './algorithms';
import { ROLES } from './seedData';

export interface WorkflowResult {
  state: AppState;
  ok: boolean;
  message: string;
  idempotentReplay?: boolean;
}

function getActorName(role: ActorRole): string {
  return ROLES.find((r) => r.id === role)?.actorName ?? 'Operador';
}

function appendAudit(
  state: AppState,
  module: string,
  action: string,
  entityId: string,
  detail: string
): AuditLogEntry[] {
  const entry: AuditLogEntry = {
    id: `AUD-${1005 + state.auditLog.length}`,
    timestamp: new Date().toISOString(),
    actor: getActorName(state.activeRole),
    role: state.activeRole,
    module,
    action,
    entityId,
    detail,
  };
  return [entry, ...state.auditLog];
}

// ============================================================================
// RF-01, RF-02, T02: Recibir y validar nueva OCS con control de idempotencia
// ============================================================================
export function registerSupermarketOrder(
  state: AppState,
  input: {
    id: string;
    version: number;
    supermarketName: string;
    destinationDC: string;
    requiredDate: string;
    priority: Priority;
    lines: OrderLine[];
    notes?: string;
  }
): WorkflowResult {
  const cleanId = input.id.trim().toUpperCase();
  const cached = checkOrderIdempotency(state.appliedMessages, cleanId, input.version);
  if (cached) {
    return {
      state: {
        ...state,
        auditLog: appendAudit(
          state,
          'OrderService',
          'IDEMPOTENCIA_REPLAY',
          cleanId,
          `Mensaje duplicado ${cached.key} detectado; se devolvió la respuesta almacenada sin duplicar reservas.`
        ),
      },
      ok: true,
      idempotentReplay: true,
      message: `Mensaje duplicado (${cached.key}): respuesta previa recuperada [${cached.status}] — ${cached.message}`,
    };
  }

  const validation = validateSupermarketOrder(
    { ...input, id: cleanId },
    state.products,
    state.currentDate
  );

  if (!validation.valid) {
    return {
      state,
      ok: false,
      message: `Validación rechazada: ${validation.errors.join(' ')}`,
    };
  }

  // Prevent overwriting an existing order ID with same or lower version
  const existing = state.orders.find((o) => o.id === cleanId);
  if (existing && input.version <= existing.version) {
    return {
      state,
      ok: false,
      message: `Ya existe la orden ${cleanId} en versión ${existing.version}. Incremente la versión o use un ID único.`,
    };
  }

  const now = new Date().toISOString();
  const actor = getActorName(state.activeRole);
  const newOrder: SupermarketOrder = {
    id: cleanId,
    version: input.version,
    supermarketName: input.supermarketName.trim(),
    destinationDC: input.destinationDC.trim(),
    receivedAt: now,
    requiredDate: input.requiredDate,
    priority: input.priority,
    status: 'RECIBIDA',
    lines: input.lines,
    notes: input.notes?.trim() || undefined,
    history: [
      {
        status: 'RECIBIDA',
        timestamp: now,
        actor,
        reason: `Recepción controlada de OCS v${input.version}`,
      },
    ],
    reservedMaterials: [],
    productionOrderIds: [],
  };

  const key = makeIdempotencyKey(cleanId, input.version);
  const nextOrders = existing
    ? state.orders.map((o) => (o.id === cleanId ? newOrder : o))
    : [newOrder, ...state.orders];

  return {
    state: {
      ...state,
      orders: nextOrders,
      appliedMessages: {
        ...state.appliedMessages,
        [key]: {
          key,
          orderId: cleanId,
          version: input.version,
          status: 'RECIBIDA',
          message: `Orden ${cleanId} registrada y validada correctamente.`,
          processedAt: now,
        },
      },
      auditLog: appendAudit(
        state,
        'OrderService',
        'RECEPCION_OCS',
        cleanId,
        `Orden de ${newOrder.supermarketName} para ${newOrder.destinationDC} (${newOrder.lines.reduce((s, l) => s + l.quantity, 0)} und).`
      ),
    },
    ok: true,
    message: `Orden ${cleanId} registrada correctamente y lista para corrida MRP.`,
  };
}

// ============================================================================
// SECCIÓN 5.1 PROCESAR_ORDEN(orden): MRP + Proveedores + Capacidad EDD + Reserva
// ============================================================================
export function processSupermarketOrder(state: AppState, orderId: string): WorkflowResult {
  const order = new HashIndex(state.orders).get(orderId);
  if (!order) {
    return { state, ok: false, message: `Orden ${orderId} no encontrada.` };
  }
  if (order.status !== 'RECIBIDA' && order.status !== 'VALIDADA' && order.status !== 'BLOQUEADA') {
    return {
      state,
      ok: false,
      message: `La orden ${orderId} ya se encuentra en estado ${order.status}.`,
    };
  }

  const now = new Date().toISOString();
  const actor = getActorName(state.activeRole);
  const productIndex = new HashIndex(state.products);

  // 1. MRP simplificado
  const mrp = calculateMRP(order, state.products, state.materials, state.materialLots, state.currentDate);
  const deficits = mrp.filter((item) => item.netRequirement > 0);
  const daysToDue = Math.max(1, daysBetween(state.currentDate, order.requiredDate));

  // 2. Si hay déficit de materiales -> evaluar proveedores elegibles y generar requisiciones (T03, T04)
  if (deficits.length > 0) {
    const newReqs: PurchaseRequisition[] = [];
    const escalations: string[] = [];
    let maxSupplierLeadTime = 0;

    for (const def of deficits) {
      const winner = selectBestSupplier(
        def.materialId,
        def.netRequirement,
        state.suppliers,
        state.offers,
        state.currentDate
      );

      if (!winner) {
        escalations.push(`${def.materialName} (sin proveedor homologado con capacidad para ${def.netRequirement} ${def.unit})`);
        continue;
      }

      maxSupplierLeadTime = Math.max(maxSupplierLeadTime, winner.offer.leadTimeDays);
      const reqId = `REQ-2026-${String(state.requisitions.length + newReqs.length + 42).padStart(3, '0')}`;
      newReqs.push({
        id: reqId,
        orderId: order.id,
        materialId: def.materialId,
        quantity: Number(Math.ceil(def.netRequirement * 10) / 10),
        recommendedSupplierId: winner.supplier.id,
        unitPrice: winner.offer.unitPrice,
        totalCost: Number((winner.offer.unitPrice * def.netRequirement).toFixed(2)),
        supplierScore: winner.score,
        requiredDate: order.requiredDate,
        createdAt: now,
        status: 'PENDIENTE_APROBACION',
        reason: `Déficit MRP de ${order.id}: demanda bruta ${def.grossDemand}, disponible ${def.availableStock}.`,
      });
    }

    if (escalations.length > 0) {
      const blockedOrder: SupermarketOrder = {
        ...order,
        status: 'BLOQUEADA',
        history: [
          ...order.history,
          {
            status: 'BLOQUEADA',
            timestamp: now,
            actor,
            reason: `Excepción de abastecimiento: ${escalations.join('; ')}`,
          },
        ],
      };
      return {
        state: {
          ...state,
          orders: state.orders.map((o) => (o.id === order.id ? blockedOrder : o)),
          historicalEvents: {
            ...state.historicalEvents,
            materialRequestsTotal: state.historicalEvents.materialRequestsTotal + mrp.length,
            materialRequestsStockout: state.historicalEvents.materialRequestsStockout + deficits.length,
          },
          auditLog: appendAudit(
            state,
            'ProcurementService',
            'EXCEPCION_ABASTECIMIENTO',
            order.id,
            `Sin oferta viable para: ${escalations.join('; ')}`
          ),
        },
        ok: false,
        message: `Excepción escalada en ${order.id}: ${escalations.join('; ')}`,
      };
    }

    // Check if supplier lead time + 1 day production exceeds required date -> propose new date (RF-03)
    const earliestWithProcurement = addDays(state.currentDate, maxSupplierLeadTime + 2);
    const proposedDate = earliestWithProcurement > order.requiredDate ? earliestWithProcurement : undefined;

    const updatedOrder: SupermarketOrder = {
      ...order,
      status: 'VALIDADA',
      proposedDate,
      history: [
        ...order.history,
        {
          status: 'VALIDADA',
          timestamp: now,
          actor,
          reason: proposedDate
            ? `Déficit MRP detectado (${newReqs.length} requisiciones). Plazo excede fecha requerida; se propone ${proposedDate}.`
            : `Déficit MRP detectado: se generaron ${newReqs.length} requisiciones de compra pendientes de aprobación.`,
        },
      ],
    };

    const key = makeIdempotencyKey(order.id, order.version);

    return {
      state: {
        ...state,
        orders: state.orders.map((o) => (o.id === order.id ? updatedOrder : o)),
        requisitions: [...newReqs, ...state.requisitions],
        appliedMessages: {
          ...state.appliedMessages,
          [key]: {
            key,
            orderId: order.id,
            version: order.version,
            status: 'VALIDADA',
            message: `${newReqs.length} requisiciones de compra generadas por déficit MRP.`,
            processedAt: now,
          },
        },
        historicalEvents: {
          ...state.historicalEvents,
          materialRequestsTotal: state.historicalEvents.materialRequestsTotal + mrp.length,
          materialRequestsStockout: state.historicalEvents.materialRequestsStockout + deficits.length,
        },
        auditLog: appendAudit(
          state,
          'MRPService',
          'REQUISICION_POR_DEFICIT',
          order.id,
          `Se generaron ${newReqs.length} requisiciones (${newReqs.map((r) => r.id).join(', ')}).${proposedDate ? ` Nueva fecha propuesta: ${proposedDate}.` : ''}`
        ),
      },
      ok: true,
      message: proposedDate
        ? `Déficit MRP en ${order.id}: ${newReqs.length} requisiciones creadas y nueva fecha propuesta (${proposedDate}) por lead time de abastecimiento.`
        : `Déficit MRP en ${order.id}: se crearon ${newReqs.length} requisiciones de materia prima. Apruebe y reciba el insumo para confirmar.`,
    };
  }

  // 3. Stock suficiente -> evaluar capacidad finita EDD antes de confirmar (Regla crítica #2)
  const newPOs: ProductionOrder[] = order.lines.map((line, idx) => {
    const prod = productIndex.get(line.productId)!;
    const poId = `OP-2026-${String(state.productionOrders.length + idx + 303)}`;
    return {
      id: poId,
      orderId: order.id,
      productId: line.productId,
      quantity: line.quantity,
      lineId: prod.lineId,
      dueDate: order.requiredDate,
      plannedStartDate: state.currentDate,
      plannedEndDate: state.currentDate,
      priority: order.priority,
      status: 'PROGRAMADA',
      feasible: true,
      eddSequence: 0,
      consumptions: [],
    };
  });

  const candidateSchedule = scheduleProductionEDD(
    [...state.productionOrders, ...newPOs],
    state.lines,
    state.currentDate
  );

  const newlyScheduled = candidateSchedule.filter((po) => po.orderId === order.id);
  const infeasiblePO = newlyScheduled.find((po) => !po.feasible);

  if (infeasiblePO) {
    const proposedDate = infeasiblePO.plannedEndDate;
    const updatedOrder: SupermarketOrder = {
      ...order,
      status: 'VALIDADA',
      proposedDate,
      history: [
        ...order.history,
        {
          status: 'VALIDADA',
          timestamp: now,
          actor,
          reason: `Capacidad finita insuficiente para ${order.requiredDate} (${daysToDue} días). Nueva fecha propuesta: ${proposedDate}.`,
        },
      ],
    };

    return {
      state: {
        ...state,
        orders: state.orders.map((o) => (o.id === order.id ? updatedOrder : o)),
        auditLog: appendAudit(
          state,
          'ProductionPlanner',
          'PROPUESTA_NUEVA_FECHA',
          order.id,
          `Capacidad en línea excedida; fecha propuesta ${proposedDate} (compromiso no confirmado).`
        ),
      },
      ok: false,
      message: `Capacidad insuficiente para ${order.requiredDate}. El sistema propone nueva fecha de entrega: ${proposedDate}.`,
    };
  }

  // 4. Transacción atómica: reservar materiales, confirmar OCS y guardar OP programadas por EDD
  const reservationMap = new Map<string, number>();
  for (const req of mrp) {
    reservationMap.set(req.materialId, req.grossDemand);
  }

  const nextMaterials = state.materials.map((m) => {
    const addRes = reservationMap.get(m.id);
    if (!addRes) return m;
    return { ...m, reservedStock: Number((m.reservedStock + addRes).toFixed(3)) };
  });

  const reservedMaterials = mrp.map((m) => ({
    materialId: m.materialId,
    quantity: m.grossDemand,
  }));

  const confirmedOrder: SupermarketOrder = {
    ...order,
    status: 'PLANIFICADA',
    confirmedAt: now,
    proposedDate: undefined,
    reservedMaterials,
    productionOrderIds: newlyScheduled.map((p) => p.id),
    history: [
      ...order.history,
      {
        status: 'CONFIRMADA',
        timestamp: now,
        actor,
        reason: 'Stock disponible validado y reservado atómicamente.',
      },
      {
        status: 'PLANIFICADA',
        timestamp: now,
        actor: 'ProductionPlanner',
        reason: `Programada por EDD (${newlyScheduled.map((p) => `${p.id} fin ${p.plannedEndDate}`).join(', ')}).`,
      },
    ],
  };

  const key = makeIdempotencyKey(order.id, order.version);

  return {
    state: {
      ...state,
      materials: nextMaterials,
      orders: state.orders.map((o) => (o.id === order.id ? confirmedOrder : o)),
      productionOrders: candidateSchedule,
      appliedMessages: {
        ...state.appliedMessages,
        [key]: {
          key,
          orderId: order.id,
          version: order.version,
          status: 'PLANIFICADA',
          message: `Orden confirmada, materiales reservados y producción planificada (${newlyScheduled.map((p) => p.id).join(', ')}).`,
          processedAt: now,
        },
      },
      historicalEvents: {
        ...state.historicalEvents,
        materialRequestsTotal: state.historicalEvents.materialRequestsTotal + mrp.length,
      },
      auditLog: appendAudit(
        state,
        'OrderService',
        'CONFIRMACION_Y_PLANIFICACION',
        order.id,
        `Materiales reservados y ${newlyScheduled.length} OP creadas bajo criterio EDD.`
      ),
    },
    ok: true,
    message: `Orden ${order.id} confirmada y planificada. Se reservaron ${mrp.length} materiales y se creó ${newlyScheduled.map((p) => p.id).join(', ')}.`,
  };
}

// ============================================================================
// RF-03: Aceptar nueva fecha propuesta en una OCS
// ============================================================================
export function acceptProposedOrderDate(state: AppState, orderId: string): WorkflowResult {
  const order = new HashIndex(state.orders).get(orderId);
  if (!order || !order.proposedDate) {
    return { state, ok: false, message: 'No existe fecha propuesta para esta orden.' };
  }
  const now = new Date().toISOString();
  const updated: SupermarketOrder = {
    ...order,
    requiredDate: order.proposedDate,
    proposedDate: undefined,
    history: [
      ...order.history,
      {
        status: order.status,
        timestamp: now,
        actor: getActorName(state.activeRole),
        reason: `Fecha requerida reprogramada a ${order.proposedDate} por acuerdo comercial.`,
      },
    ],
  };
  return {
    state: {
      ...state,
      orders: state.orders.map((o) => (o.id === orderId ? updated : o)),
      auditLog: appendAudit(
        state,
        'OrderService',
        'REPROGRAMACION_FECHA',
        orderId,
        `Nueva fecha aceptada: ${updated.requiredDate}.`
      ),
    },
    ok: true,
    message: `Fecha de ${orderId} actualizada a ${updated.requiredDate}. Ya puede ejecutar MRP + EDD.`,
  };
}

// ============================================================================
// RF-07, T04, T10: Homologar/Bloquear proveedor y registrar retraso histórico
// ============================================================================
export function updateSupplierStatus(
  state: AppState,
  supplierId: string,
  nextStatus: SupplierStatus,
  reason: string
): WorkflowResult {
  const sup = new HashIndex(state.suppliers).get(supplierId);
  if (!sup) return { state, ok: false, message: 'Proveedor no encontrado.' };

  const nextSuppliers = state.suppliers.map((s) =>
    s.id === supplierId ? { ...s, status: nextStatus } : s
  );

  return {
    state: {
      ...state,
      suppliers: nextSuppliers,
      auditLog: appendAudit(
        state,
        'ProcurementService',
        `PROVEEDOR_${nextStatus}`,
        supplierId,
        `${sup.name}: estado cambiado a ${nextStatus}. Motivo: ${reason}`
      ),
    },
    ok: true,
    message: `${sup.name} actualizado a estado ${nextStatus}.`,
  };
}

export function recordSupplierDelay(state: AppState, supplierId: string): WorkflowResult {
  const sup = new HashIndex(state.suppliers).get(supplierId);
  if (!sup) return { state, ok: false, message: 'Proveedor no encontrado.' };

  const nextTotal = sup.totalDeliveries + 1;
  const nextOtif = Number(((sup.onTimeFullDeliveries / nextTotal) * 100).toFixed(1));
  const nextCompliance = Math.max(40, sup.complianceScore - 4);

  const nextSuppliers = state.suppliers.map((s) =>
    s.id === supplierId
      ? {
          ...s,
          totalDeliveries: nextTotal,
          otifScore: nextOtif,
          complianceScore: nextCompliance,
          avgLeadTimeDays: Number((s.avgLeadTimeDays + 0.4).toFixed(1)),
        }
      : s
  );

  return {
    state: {
      ...state,
      suppliers: nextSuppliers,
      auditLog: appendAudit(
        state,
        'AnalyticsService',
        'RETRASO_PROVEEDOR',
        supplierId,
        `Retraso registrado en ${sup.name}. OTIF recalculado a ${nextOtif}% (T10).`
      ),
    },
    ok: true,
    message: `Retraso registrado en ${sup.name}. OTIF actualizado a ${nextOtif}%.`,
  };
}

// ============================================================================
// RF-09, RF-10: Aprobar requisición, emitir OCP y recibir lote en CUARENTENA
// ============================================================================
export function advanceRequisition(
  state: AppState,
  reqId: string,
  action: 'APROBAR' | 'EMITIR_OCP' | 'RECIBIR'
): WorkflowResult {
  const req = state.requisitions.find((r) => r.id === reqId);
  if (!req) return { state, ok: false, message: 'Requisición no encontrada.' };

  const now = new Date().toISOString();

  if (action === 'APROBAR') {
    return {
      state: {
        ...state,
        requisitions: state.requisitions.map((r) =>
          r.id === reqId ? { ...r, status: 'APROBADA' as const } : r
        ),
        auditLog: appendAudit(state, 'ProcurementService', 'APROBAR_REQUISICION', reqId, `Requisición aprobada por compras.`),
      },
      ok: true,
      message: `Requisición ${reqId} aprobada.`,
    };
  }

  if (action === 'EMITIR_OCP') {
    return {
      state: {
        ...state,
        requisitions: state.requisitions.map((r) =>
          r.id === reqId ? { ...r, status: 'OCP_EMITIDA' as const } : r
        ),
        auditLog: appendAudit(
          state,
          'ProcurementService',
          'EMITIR_OCP',
          reqId,
          `Orden de compra emitida al proveedor ${req.recommendedSupplierId} por ${req.quantity} unidades.`
        ),
      },
      ok: true,
      message: `Orden de compra emitida para ${reqId}.`,
    };
  }

  // RECIBIR -> crea lote en CUARENTENA y genera inspección de Calidad pendiente (RF-10, RF-11)
  const mat = new HashIndex(state.materials).get(req.materialId);
  const newLotId = `LOT-MP-${2410 + state.materialLots.length}`;
  const expiryDays = mat?.perishable ? 35 : 365;
  const newLot: MaterialLot = {
    id: newLotId,
    materialId: req.materialId,
    supplierId: req.recommendedSupplierId,
    quantity: req.quantity,
    reservedForOrders: 0,
    receivedDate: state.currentDate,
    expiryDate: addDays(state.currentDate, expiryDays),
    sourceDocument: `GR-${reqId.slice(-3)}-${String(state.materialLots.length + 100)}`,
    status: 'CUARENTENA',
    location: 'ZONA-CUAR-02',
  };

  const newInspection = {
    id: `QC-2026-${503 + state.inspections.length}`,
    type: 'MATERIA_PRIMA' as const,
    lotId: newLotId,
    relatedOrderId: req.orderId,
    itemName: `${mat?.name ?? req.materialId} (${req.quantity} ${mat?.unit ?? ''})`,
    criteria: 'Verificación de guía, integridad de empaque, caducidad y parámetros de inocuidad.',
    result: 'PENDIENTE' as const,
    inspector: 'Ing. Lucía Paredes',
    disposition: 'Ingresado en cuarentena tras recepción de OCP.',
    evidenceNote: `Recepción vinculada a ${reqId}.`,
  };

  const nextSuppliers = state.suppliers.map((s) =>
    s.id === req.recommendedSupplierId
      ? {
          ...s,
          totalDeliveries: s.totalDeliveries + 1,
          onTimeFullDeliveries: s.onTimeFullDeliveries + 1,
          receivedLots: s.receivedLots + 1,
          otifScore: Number((((s.onTimeFullDeliveries + 1) / (s.totalDeliveries + 1)) * 100).toFixed(1)),
        }
      : s
  );

  return {
    state: {
      ...state,
      suppliers: nextSuppliers,
      requisitions: state.requisitions.map((r) =>
        r.id === reqId ? { ...r, status: 'RECIBIDA' as const, receivedAt: now } : r
      ),
      materialLots: [newLot, ...state.materialLots],
      inspections: [newInspection, ...state.inspections],
      auditLog: appendAudit(
        state,
        'InventoryService',
        'RECEPCION_LOTE_MP',
        newLotId,
        `Lote ${newLotId} recibido desde ${reqId} en estado CUARENTENA. Inspección ${newInspection.id} generada.`
      ),
    },
    ok: true,
    message: `OCP ${reqId} recibida: se creó lote ${newLotId} en CUARENTENA y se programó inspección ${newInspection.id}.`,
  };
}

// ============================================================================
// RF-10: Registro manual de recepción de lote MP en almacén (entra en CUARENTENA)
// ============================================================================
export function receiveManualMaterialLot(
  state: AppState,
  input: {
    materialId: string;
    supplierId: string;
    quantity: number;
    expiryDate: string;
    sourceDocument: string;
    location: string;
  }
): WorkflowResult {
  if (input.quantity <= 0 || !input.sourceDocument.trim() || !input.expiryDate) {
    return { state, ok: false, message: 'Complete cantidad positiva, vencimiento y documento de origen.' };
  }
  const mat = new HashIndex(state.materials).get(input.materialId);
  const newLotId = `LOT-MP-${2410 + state.materialLots.length}`;
  const lot: MaterialLot = {
    id: newLotId,
    materialId: input.materialId,
    supplierId: input.supplierId,
    quantity: input.quantity,
    reservedForOrders: 0,
    receivedDate: state.currentDate,
    expiryDate: input.expiryDate,
    sourceDocument: input.sourceDocument.trim(),
    status: 'CUARENTENA',
    location: input.location.trim() || 'ZONA-CUAR-01',
  };

  const inspection = {
    id: `QC-2026-${503 + state.inspections.length}`,
    type: 'MATERIA_PRIMA' as const,
    lotId: newLotId,
    itemName: `${mat?.name ?? input.materialId} (${input.quantity} ${mat?.unit ?? ''})`,
    criteria: 'Control sensorial, ficha técnica, vigencia de lote y condiciones sanitarias.',
    result: 'PENDIENTE' as const,
    inspector: 'Ing. Lucía Paredes',
    disposition: 'Esperando inspección de ingreso para liberación.',
    evidenceNote: `Documento de origen: ${lot.sourceDocument}`,
  };

  return {
    state: {
      ...state,
      materialLots: [lot, ...state.materialLots],
      inspections: [inspection, ...state.inspections],
      auditLog: appendAudit(
        state,
        'InventoryService',
        'REGISTRO_RECEPCION_LOTE',
        newLotId,
        `Recepción registrada (${lot.quantity} ${mat?.unit ?? ''}, vence ${lot.expiryDate}). Estado inicial: CUARENTENA.`
      ),
    },
    ok: true,
    message: `Lote ${newLotId} ingresado en CUARENTENA. Debe liberarse en Calidad antes de usarse.`,
  };
}

// ============================================================================
// RF-13, T09: Iniciar y completar producción con consumo FEFO y trazabilidad lote-a-lote
// ============================================================================
export function executeProductionStep(
  state: AppState,
  poId: string,
  step: 'INICIAR' | 'COMPLETAR'
): WorkflowResult {
  const po = state.productionOrders.find((p) => p.id === poId);
  if (!po) return { state, ok: false, message: 'Orden de producción no encontrada.' };

  const product = new HashIndex(state.products).get(po.productId);
  if (!product) return { state, ok: false, message: 'Producto de la OP no encontrado.' };

  const now = new Date().toISOString();
  const actor = getActorName(state.activeRole);

  if (step === 'INICIAR') {
    if (po.status !== 'PROGRAMADA') {
      return { state, ok: false, message: `La OP ${poId} no está en estado PROGRAMADA.` };
    }

    let workingLots = state.materialLots;
    const allConsumptions: ProductionOrder['consumptions'] = [];
    const releasedReservationByMat = new Map<string, number>();

    for (const comp of product.bom) {
      const needed = Number((po.quantity * comp.unitConsumption * (1 + comp.extraScrapRate)).toFixed(3));
      const allocation = allocateLotsFEFO(
        comp.materialId,
        needed,
        workingLots,
        state.currentDate,
        comp.extraScrapRate
      );
      if (!allocation.fulfilled) {
        const mat = new HashIndex(state.materials).get(comp.materialId);
        return {
          state,
          ok: false,
          message: `No se puede iniciar ${poId}: falta ${allocation.shortfall} ${mat?.unit ?? ''} de ${mat?.name ?? comp.materialId} en lotes LIBERADOS y vigentes.`,
        };
      }
      workingLots = allocation.updatedLots;
      allConsumptions.push(...allocation.allocations);
      releasedReservationByMat.set(comp.materialId, needed);
    }

    const nextMaterials = state.materials.map((m) => {
      const dec = releasedReservationByMat.get(m.id);
      if (!dec) return m;
      return { ...m, reservedStock: Number(Math.max(0, m.reservedStock - dec).toFixed(3)) };
    });

    const nextPOs = state.productionOrders.map((p) =>
      p.id === poId ? { ...p, status: 'EN_PROCESO' as const, consumptions: allConsumptions } : p
    );

    const nextOrders = state.orders.map((o) =>
      o.id === po.orderId
        ? {
            ...o,
            status: 'EN_PRODUCCION' as const,
            history: [
              ...o.history,
              {
                status: 'EN_PRODUCCION' as const,
                timestamp: now,
                actor,
                reason: `OP ${poId} iniciada con consumo FEFO de ${allConsumptions.map((c) => c.lotId).join(', ')}.`,
              },
            ],
          }
        : o
    );

    return {
      state: {
        ...state,
        materials: nextMaterials,
        materialLots: workingLots,
        productionOrders: nextPOs,
        orders: nextOrders,
        auditLog: appendAudit(
          state,
          'ProductionPlanner',
          'INICIO_PRODUCCION_FEFO',
          poId,
          `Consumo FEFO ejecutado sobre lotes: ${allConsumptions.map((c) => `${c.lotId} (${c.quantityUsed})`).join(', ')}.`
        ),
      },
      ok: true,
      message: `Producción ${poId} iniciada con asignación FEFO sobre ${allConsumptions.length} extracciones de lote.`,
    };
  }

  // COMPLETAR -> crea lote de producto terminado en CUARENTENA + inspección final (T07)
  if (po.status !== 'EN_PROCESO') {
    return { state, ok: false, message: `La OP ${poId} debe estar EN_PROCESO para completarse.` };
  }

  const finishedLotId = `PT-2026-${803 + state.finishedLots.length}`;
  const shelfLifeDays = product.category === 'Refrigerados' ? 25 : 180;
  const newFinishedLot: FinishedProductLot = {
    id: finishedLotId,
    productionOrderId: po.id,
    orderId: po.orderId,
    productId: po.productId,
    quantity: po.quantity,
    producedDate: state.currentDate,
    expiryDate: addDays(state.currentDate, shelfLifeDays),
    status: 'CUARENTENA',
    consumedMaterialLots: Array.from(new Set(po.consumptions.map((c) => c.lotId))),
  };

  const finalInspection = {
    id: `QC-2026-${503 + state.inspections.length}`,
    type: 'PRODUCTO_TERMINADO' as const,
    lotId: finishedLotId,
    relatedOrderId: po.orderId,
    itemName: `${product.name} (${po.quantity} ${product.unit})`,
    criteria: `Inocuidad ISO 22000, peso neto, sellado y lectura GTIN ${product.gtin}.`,
    result: 'PENDIENTE' as const,
    inspector: 'Ing. Lucía Paredes',
    disposition: 'Esperando control de calidad final antes de habilitar despacho (T07).',
    evidenceNote: `Trazabilidad de insumos: ${newFinishedLot.consumedMaterialLots.join(', ') || 'Estándar'}.`,
  };

  const nextPOs = scheduleProductionEDD(
    state.productionOrders.map((p) =>
      p.id === poId
        ? { ...p, status: 'COMPLETADA' as const, finishedLotId, completedAt: now }
        : p
    ),
    state.lines,
    state.currentDate
  );

  const nextOrders = state.orders.map((o) =>
    o.id === po.orderId ? { ...o, finishedLotId } : o
  );

  return {
    state: {
      ...state,
      productionOrders: nextPOs,
      finishedLots: [newFinishedLot, ...state.finishedLots],
      inspections: [finalInspection, ...state.inspections],
      orders: nextOrders,
      auditLog: appendAudit(
        state,
        'ProductionPlanner',
        'FIN_PRODUCCION',
        finishedLotId,
        `OP ${poId} completada. Lote ${finishedLotId} enviado a inspección final ${finalInspection.id}.`
      ),
    },
    ok: true,
    message: `OP ${poId} completada. Lote terminado ${finishedLotId} en cuarentena esperando liberación de Calidad.`,
  };
}

// ============================================================================
// RF-11, RF-14, T06, T07: Ejecutar inspección de Calidad (Liberar / Rechazar + CAPA)
// ============================================================================
export function resolveQualityInspection(
  state: AppState,
  inspectionId: string,
  decision: 'LIBERADO' | 'RECHAZADO',
  evidenceNote: string
): WorkflowResult {
  const insp = state.inspections.find((i) => i.id === inspectionId);
  if (!insp) return { state, ok: false, message: 'Inspección no encontrada.' };

  const now = new Date().toISOString();
  const actor = getActorName(state.activeRole);
  const note = evidenceNote.trim() || (decision === 'LIBERADO' ? 'Parámetros conformes a especificación.' : 'Desviación detectada en muestreo de calidad.');

  const nextInspections = state.inspections.map((i) =>
    i.id === inspectionId
      ? {
          ...i,
          result: decision,
          inspector: actor,
          inspectedAt: now,
          disposition:
            decision === 'LIBERADO'
              ? insp.type === 'MATERIA_PRIMA'
                ? 'Lote liberado e incorporado al stock disponible para MRP/FEFO.'
                : 'Producto terminado liberado; habilitado para despacho y ASN.'
              : insp.type === 'MATERIA_PRIMA'
                ? 'Lote bloqueado/rechazado; excluido del stock disponible (T06).'
                : 'Lote bloqueado; despacho impedido hasta resolución CAPA (T07).',
          evidenceNote: note,
        }
      : i
  );

  let nextMaterialLots = state.materialLots;
  let nextFinishedLots = state.finishedLots;
  let nextOrders = state.orders;
  let nextSuppliers = state.suppliers;
  let nextNonConformities = state.nonConformities;

  if (insp.type === 'MATERIA_PRIMA') {
    const lot = state.materialLots.find((l) => l.id === insp.lotId);
    nextMaterialLots = state.materialLots.map((l) =>
      l.id === insp.lotId
        ? {
            ...l,
            status: decision === 'LIBERADO' ? ('LIBERADO' as const) : ('RECHAZADO' as const),
            location: decision === 'LIBERADO' ? 'ALM-LIB-01' : 'ZONA-BLOQ-QC',
          }
        : l
    );
    if (decision === 'RECHAZADO' && lot) {
      nextSuppliers = state.suppliers.map((s) =>
        s.id === lot.supplierId
          ? {
              ...s,
              rejectedLots: s.rejectedLots + 1,
              qualityScore: Math.max(40, s.qualityScore - 6),
            }
          : s
      );
    }
  } else {
    nextFinishedLots = state.finishedLots.map((fl) =>
      fl.id === insp.lotId
        ? {
            ...fl,
            status: decision === 'LIBERADO' ? ('LIBERADO' as const) : ('BLOQUEADO' as const),
          }
        : fl
    );

    if (insp.relatedOrderId) {
      nextOrders = state.orders.map((o) => {
        if (o.id !== insp.relatedOrderId) return o;
        const nextStatus = decision === 'LIBERADO' ? ('LISTA_PARA_DESPACHO' as const) : ('BLOQUEADA' as const);
        return {
          ...o,
          status: nextStatus,
          history: [
            ...o.history,
            {
              status: nextStatus,
              timestamp: now,
              actor,
              reason:
                decision === 'LIBERADO'
                  ? `Lote ${insp.lotId} liberado por Calidad (${inspectionId}).`
                  : `Lote ${insp.lotId} rechazado en control final (${inspectionId}): ${note}`,
            },
          ],
        };
      });
    }
  }

  if (decision === 'RECHAZADO') {
    const nc: NonConformity = {
      id: `NC-2026-${String(15 + state.nonConformities.length).padStart(3, '0')}`,
      inspectionId,
      lotId: insp.lotId,
      description: `${insp.itemName} — ${note}`,
      severity: insp.type === 'PRODUCTO_TERMINADO' ? 'CRITICA' : 'MAYOR',
      responsible: actor,
      dueDate: addDays(state.currentDate, 5),
      actionPlan:
        insp.type === 'MATERIA_PRIMA'
          ? 'Segregar lote en zona bloqueada, notificar al proveedor y solicitar reposición.'
          : 'Retener embarque, investigar causa raíz en línea y evaluar reproceso o descarte.',
      status: 'ABIERTA',
      createdAt: now,
    };
    nextNonConformities = [nc, ...state.nonConformities];
  }

  return {
    state: {
      ...state,
      inspections: nextInspections,
      materialLots: nextMaterialLots,
      finishedLots: nextFinishedLots,
      orders: nextOrders,
      suppliers: nextSuppliers,
      nonConformities: nextNonConformities,
      auditLog: appendAudit(
        state,
        'QualityService',
        decision === 'LIBERADO' ? 'LIBERACION_LOTE' : 'RECHAZO_LOTE',
        insp.lotId,
        `${inspectionId} resuelta como ${decision}. Evidencia: ${note}`
      ),
    },
    ok: true,
    message:
      decision === 'LIBERADO'
        ? `Lote ${insp.lotId} LIBERADO por Calidad.`
        : `Lote ${insp.lotId} RECHAZADO/BLOQUEADO y no conformidad CAPA abierta.`,
  };
}

export function advanceCapaStatus(state: AppState, ncId: string): WorkflowResult {
  const nc = state.nonConformities.find((n) => n.id === ncId);
  if (!nc) return { state, ok: false, message: 'No conformidad no encontrada.' };
  const nextStatus = nc.status === 'ABIERTA' ? 'EN_ACCION' : 'CERRADA';
  return {
    state: {
      ...state,
      nonConformities: state.nonConformities.map((n) =>
        n.id === ncId ? { ...n, status: nextStatus } : n
      ),
      auditLog: appendAudit(
        state,
        'QualityService',
        `CAPA_${nextStatus}`,
        ncId,
        `Acción correctiva actualizada a ${nextStatus}.`
      ),
    },
    ok: true,
    message: `No conformidad ${ncId} actualizada a ${nextStatus}.`,
  };
}

// ============================================================================
// RF-15, RF-16, T07, T08: Preparar palets/SSCC y transmitir ASN
// ============================================================================
export function createAndSendASN(
  state: AppState,
  input: {
    orderId: string;
    dispatchedQty: number;
    palletsCount: number;
    carrier: string;
    partialAuthorized: boolean;
    partialReason?: string;
  }
): WorkflowResult {
  const order = new HashIndex(state.orders).get(input.orderId);
  if (!order) return { state, ok: false, message: 'Orden no encontrada.' };

  const orderedQty = order.lines.reduce((s, l) => s + l.quantity, 0);
  const finishedLot = state.finishedLots.find((fl) => fl.id === order.finishedLotId);

  const check = validateASNDispatch({
    finishedLotStatus: finishedLot?.status,
    orderedQty,
    dispatchedQty: input.dispatchedQty,
    partialAuthorized: input.partialAuthorized,
    partialReason: input.partialReason,
    carrier: input.carrier,
  });

  if (!check.valid) {
    return {
      state: {
        ...state,
        auditLog: appendAudit(
          state,
          'ShippingService',
          'VALIDACION_ASN_RECHAZADA',
          order.id,
          check.error ?? 'Error de validación ASN.'
        ),
      },
      ok: false,
      message: check.error ?? 'Error de validación ASN.',
    };
  }

  const pallets = Math.max(1, Math.min(20, Math.floor(input.palletsCount || 1)));
  const baseUnits = Math.floor(input.dispatchedQty / pallets);
  const remainder = input.dispatchedQty - baseUnits * pallets;

  const logisticUnits = Array.from({ length: pallets }, (_, idx) => ({
    sscc: generateGS1SSCC(10000 + state.dispatches.length * 100 + idx + 1),
    palletNumber: idx + 1,
    units: baseUnits + (idx === pallets - 1 ? remainder : 0),
  }));

  const asnId = `ASN-2026-${String(701 + state.dispatches.length).padStart(3, '0')}`;
  const now = new Date().toISOString();
  const actor = getActorName(state.activeRole);

  const newDispatch: DispatchASN = {
    id: asnId,
    orderId: order.id,
    finishedLotId: finishedLot!.id,
    orderedQty,
    dispatchedQty: input.dispatchedQty,
    partialAuthorized: input.partialAuthorized,
    partialReason: input.partialReason?.trim() || undefined,
    carrier: input.carrier.trim(),
    destinationDC: order.destinationDC,
    dispatchDate: state.currentDate,
    logisticUnits,
    status: 'ASN_ENVIADO',
  };

  const nextOrders = state.orders.map((o) =>
    o.id === order.id
      ? {
          ...o,
          status: 'ASN_ENVIADO' as const,
          asnId,
          history: [
            ...o.history,
            {
              status: 'ASN_ENVIADO' as const,
              timestamp: now,
              actor,
              reason: `ASN ${asnId} transmitido (${input.dispatchedQty}/${orderedQty} und, ${pallets} pallets GS1 SSCC).`,
            },
          ],
        }
      : o
  );

  return {
    state: {
      ...state,
      dispatches: [newDispatch, ...state.dispatches],
      orders: nextOrders,
      auditLog: appendAudit(
        state,
        'ShippingService',
        'TRANSMISION_ASN',
        asnId,
        `ASN enviado para ${order.id} con ${pallets} códigos SSCC (${logisticUnits[0].sscc}${pallets > 1 ? '…' : ''}).`
      ),
    },
    ok: true,
    message: `ASN ${asnId} generado y transmitido con ${pallets} unidades logísticas GS1 SSCC.`,
  };
}

export function advanceDispatchStatus(state: AppState, asnId: string): WorkflowResult {
  const asn = state.dispatches.find((d) => d.id === asnId);
  if (!asn) return { state, ok: false, message: 'ASN no encontrado.' };

  const now = new Date().toISOString();
  const actor = getActorName(state.activeRole);
  const nextDispatchStatus = asn.status === 'ASN_ENVIADO' ? 'DESPACHADO' : 'ENTREGADO';
  const nextOrderStatus = nextDispatchStatus === 'DESPACHADO' ? 'DESPACHADA' : 'CERRADA';

  return {
    state: {
      ...state,
      dispatches: state.dispatches.map((d) =>
        d.id === asnId ? { ...d, status: nextDispatchStatus } : d
      ),
      orders: state.orders.map((o) =>
        o.id === asn.orderId
          ? {
              ...o,
              status: nextOrderStatus,
              history: [
                ...o.history,
                {
                  status: nextOrderStatus,
                  timestamp: now,
                  actor,
                  reason:
                    nextOrderStatus === 'DESPACHADA'
                      ? `Carga entregada al transportista ${asn.carrier}.`
                      : `Recepción confirmada en ${asn.destinationDC}; ciclo cerrado.`,
                },
              ],
            }
          : o
      ),
      auditLog: appendAudit(
        state,
        'ShippingService',
        `DESPACHO_${nextDispatchStatus}`,
        asnId,
        `Orden ${asn.orderId} actualizada a ${nextOrderStatus}.`
      ),
    },
    ok: true,
    message: `Despacho ${asnId} actualizado a ${nextDispatchStatus} (OCS ${nextOrderStatus}).`,
  };
}
