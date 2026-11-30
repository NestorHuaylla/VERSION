export type ActorRole =
  | 'ADMIN_PROVEEDOR'
  | 'COMPRADOR_SUPERMERCADO'
  | 'PLANIFICADOR_PRODUCCION'
  | 'ANALISTA_COMPRAS'
  | 'ALMACEN'
  | 'CALIDAD'
  | 'LOGISTICA_DESPACHO';

export interface RoleDefinition {
  id: ActorRole;
  label: string;
  actorName: string;
  scope: string;
}

export type OrderStatus =
  | 'RECIBIDA'
  | 'VALIDADA'
  | 'CONFIRMADA'
  | 'PLANIFICADA'
  | 'EN_PRODUCCION'
  | 'LISTA_PARA_DESPACHO'
  | 'ASN_ENVIADO'
  | 'DESPACHADA'
  | 'CERRADA'
  | 'RECHAZADA'
  | 'BLOQUEADA'
  | 'CANCELADA';

export type Priority = 'ALTA' | 'MEDIA' | 'BAJA';

export type LotStatus = 'CUARENTENA' | 'LIBERADO' | 'BLOQUEADO' | 'RECHAZADO' | 'AGOTADO';

export type SupplierStatus = 'HOMOLOGADO' | 'BLOQUEADO' | 'PENDIENTE';

export type RequisitionStatus = 'PENDIENTE_APROBACION' | 'APROBADA' | 'OCP_EMITIDA' | 'RECIBIDA' | 'CANCELADA';

export type ProductionStatus = 'PROGRAMADA' | 'EN_PROCESO' | 'COMPLETADA' | 'BLOQUEADA_CALIDAD';

export type InspectionType = 'MATERIA_PRIMA' | 'PRODUCTO_TERMINADO';

export type InspectionResult = 'PENDIENTE' | 'LIBERADO' | 'RECHAZADO';

export type CapaStatus = 'ABIERTA' | 'EN_ACCION' | 'CERRADA';

export interface OrderLine {
  productId: string;
  sku: string;
  quantity: number;
  unitPrice: number;
}

export interface StatusHistoryEntry {
  status: OrderStatus;
  timestamp: string;
  actor: string;
  reason: string;
}

export interface SupermarketOrder {
  id: string;
  version: number;
  supermarketName: string;
  destinationDC: string;
  receivedAt: string;
  confirmedAt?: string;
  requiredDate: string; // YYYY-MM-DD
  proposedDate?: string; // YYYY-MM-DD if capacity/material infeasible
  priority: Priority;
  status: OrderStatus;
  lines: OrderLine[];
  notes?: string;
  history: StatusHistoryEntry[];
  reservedMaterials: { materialId: string; quantity: number }[];
  productionOrderIds: string[];
  finishedLotId?: string;
  asnId?: string;
}

export interface BomComponent {
  materialId: string;
  unitConsumption: number;
  extraScrapRate: number; // e.g., 0.03 = 3%
}

export interface Product {
  id: string;
  sku: string;
  gtin: string;
  name: string;
  category: string;
  unit: string;
  lineId: string;
  standardBatchHours: number;
  unitsPerDayCapacity: number;
  bom: BomComponent[];
}

export interface RawMaterial {
  id: string;
  code: string;
  name: string;
  unit: string;
  perishable: boolean;
  avgDailyDemand: number;
  leadTimeDays: number;
  safetyStock: number;
  reservedStock: number;
}

export interface MaterialLot {
  id: string;
  materialId: string;
  supplierId: string;
  quantity: number;
  reservedForOrders: number;
  receivedDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  sourceDocument: string;
  status: LotStatus;
  location: string;
}

export interface SupplierOffer {
  supplierId: string;
  materialId: string;
  unitPrice: number;
  leadTimeDays: number;
  maxQuantity: number;
}

export interface Supplier {
  id: string;
  name: string;
  ruc: string;
  category: string;
  status: SupplierStatus;
  certifications: string[];
  docsExpiryDate: string; // YYYY-MM-DD
  qualityScore: number; // 0-100
  otifScore: number; // 0-100
  complianceScore: number; // 0-100 (higher = lower risk)
  totalDeliveries: number;
  onTimeFullDeliveries: number;
  rejectedLots: number;
  receivedLots: number;
  avgLeadTimeDays: number;
}

export interface PurchaseRequisition {
  id: string;
  orderId?: string;
  materialId: string;
  quantity: number;
  recommendedSupplierId: string;
  unitPrice: number;
  totalCost: number;
  supplierScore: number;
  requiredDate: string;
  createdAt: string;
  receivedAt?: string;
  status: RequisitionStatus;
  reason: string;
}

export interface ProductionLine {
  id: string;
  name: string;
  category: string;
  dailyCapacityUnits: number;
}

export interface LotConsumptionRecord {
  materialId: string;
  lotId: string;
  expiryDate: string;
  quantityUsed: number;
  actualScrap: number;
}

export interface ProductionOrder {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  lineId: string;
  dueDate: string; // YYYY-MM-DD
  plannedStartDate: string;
  plannedEndDate: string;
  priority: Priority;
  status: ProductionStatus;
  feasible: boolean;
  eddSequence: number;
  consumptions: LotConsumptionRecord[];
  finishedLotId?: string;
  completedAt?: string;
}

export interface FinishedProductLot {
  id: string;
  productionOrderId: string;
  orderId: string;
  productId: string;
  quantity: number;
  producedDate: string;
  expiryDate: string;
  status: LotStatus;
  consumedMaterialLots: string[];
}

export interface QualityInspection {
  id: string;
  type: InspectionType;
  lotId: string;
  relatedOrderId?: string;
  itemName: string;
  criteria: string;
  result: InspectionResult;
  inspector: string;
  inspectedAt?: string;
  disposition: string;
  evidenceNote: string;
}

export interface NonConformity {
  id: string;
  inspectionId: string;
  lotId: string;
  description: string;
  severity: 'CRITICA' | 'MAYOR' | 'MENOR';
  responsible: string;
  dueDate: string;
  actionPlan: string;
  status: CapaStatus;
  createdAt: string;
}

export interface LogisticUnit {
  sscc: string;
  palletNumber: number;
  units: number;
}

export interface DispatchASN {
  id: string;
  orderId: string;
  finishedLotId: string;
  orderedQty: number;
  dispatchedQty: number;
  partialAuthorized: boolean;
  partialReason?: string;
  carrier: string;
  destinationDC: string;
  dispatchDate: string;
  logisticUnits: LogisticUnit[];
  status: 'PREPARADO' | 'ASN_ENVIADO' | 'DESPACHADO' | 'ENTREGADO';
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  role: ActorRole;
  module: string;
  action: string;
  entityId: string;
  detail: string;
}

export interface IdempotentResponse {
  key: string;
  orderId: string;
  version: number;
  status: OrderStatus;
  message: string;
  processedAt: string;
}

export interface MrpMaterialRequirement {
  materialId: string;
  materialName: string;
  unit: string;
  grossDemand: number;
  eligibleStock: number;
  externalReservations: number;
  availableStock: number;
  netRequirement: number;
}

export interface ScoredSupplierCandidate {
  supplier: Supplier;
  offer: SupplierOffer;
  normalizedPrice: number;
  normalizedLeadTime: number;
  totalCost: number;
  score: number;
  eligible: boolean;
  exclusionReason?: string;
}

export interface KpiMetrics {
  otif: number | null;
  fillRate: number | null;
  supplierDefectRate: number | null;
  avgPurchaseLeadTimeDays: number | null;
  planAdherence: number | null;
  stockoutRate: number | null;
  avgConfirmationHours: number | null;
}

export interface OperationalAlert {
  id: string;
  severity: 'CRITICA' | 'ADVERTENCIA';
  category: 'STOCK' | 'FEFO' | 'PROVEEDOR' | 'CALIDAD' | 'ORDEN';
  title: string;
  detail: string;
  targetTab: AppTab;
  entityId: string;
}

export type AppTab =
  | 'dashboard'
  | 'orders'
  | 'inventory'
  | 'suppliers'
  | 'production'
  | 'quality'
  | 'shipping'
  | 'audit';

export interface AppState {
  currentDate: string; // YYYY-MM-DD operational reference date
  activeRole: ActorRole;
  products: Product[];
  materials: RawMaterial[];
  materialLots: MaterialLot[];
  suppliers: Supplier[];
  offers: SupplierOffer[];
  lines: ProductionLine[];
  orders: SupermarketOrder[];
  requisitions: PurchaseRequisition[];
  productionOrders: ProductionOrder[];
  finishedLots: FinishedProductLot[];
  inspections: QualityInspection[];
  nonConformities: NonConformity[];
  dispatches: DispatchASN[];
  auditLog: AuditLogEntry[];
  appliedMessages: Record<string, IdempotentResponse>;
  historicalEvents: {
    requestedUnits: number;
    fulfilledUnits: number;
    plannedOrders: number;
    completedOnPlanOrders: number;
    materialRequestsTotal: number;
    materialRequestsStockout: number;
  };
}
