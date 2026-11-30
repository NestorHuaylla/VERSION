import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  GitBranch,
  Lock,
  Play,
  Plus,
  X,
} from 'lucide-react';
import type { AppState, OrderStatus, Priority } from '../../engine/types';
import {
  buildBomTraceabilityData,
  canRolePerform,
  getRbacDenialMessage,
} from '../../services/apiService';

interface OrdersMrpModuleProps {
  state: AppState;
  highlightEntityId?: string;
  onRegisterOrder: (payload: {
    id: string;
    version: number;
    supermarketName: string;
    destinationDC: string;
    requiredDate: string;
    priority: Priority;
    lines: { productId: string; sku: string; quantity: number; unitPrice: number }[];
    notes?: string;
  }) => void;
  onRunMrp: (orderId: string) => void;
  onAcceptProposedDate: (orderId: string) => void;
}

const STATE_MACHINE_STEPS: OrderStatus[] = [
  'RECIBIDA',
  'VALIDADA',
  'CONFIRMADA',
  'PLANIFICADA',
  'EN_PRODUCCION',
  'LISTA_PARA_DESPACHO',
  'ASN_ENVIADO',
  'DESPACHADA',
  'CERRADA',
];

function getStatusColor(status: OrderStatus): string {
  switch (status) {
    case 'LISTA_PARA_DESPACHO':
    case 'ASN_ENVIADO':
    case 'DESPACHADA':
    case 'CERRADA':
      return 'text-[#10B981] border-[#10B981]/35 bg-[#10B981]/10';
    case 'BLOQUEADA':
    case 'RECHAZADA':
    case 'CANCELADA':
      return 'text-[#EF4444] border-[#EF4444]/40 bg-[#EF4444]/10';
    default:
      return 'text-[#F59E0B] border-[#F59E0B]/35 bg-[#F59E0B]/10';
  }
}

export function OrdersMrpModule({
  state,
  highlightEntityId,
  onRegisterOrder,
  onRunMrp,
  onAcceptProposedDate,
}: OrdersMrpModuleProps) {
  const [selectedOrderId, setSelectedOrderId] = useState<string>(
    state.orders[0]?.id ?? ''
  );
  const [showNewForm, setShowNewForm] = useState(false);
  const [selectedBomNode, setSelectedBomNode] = useState<string | null>(null);

  // New OCS Form State
  const [newId, setNewId] = useState(`OCS-2026-${105 + state.orders.length}`);
  const [newVersion, setNewVersion] = useState(1);
  const [newMarket, setNewMarket] = useState('Supermercados Andinos');
  const [newDc, setNewDc] = useState('CD Lima Sur — Villa El Salvador');
  const [newDate, setNewDate] = useState('2026-11-30');
  const [newPriority, setNewPriority] = useState<Priority>('ALTA');
  const [newProductId, setNewProductId] = useState(state.products[0]?.id ?? 'PRD-001');
  const [newQty, setNewQty] = useState(400);
  const [newNotes, setNewNotes] = useState('');

  useEffect(() => {
    if (highlightEntityId && state.orders.some((o) => o.id === highlightEntityId)) {
      setSelectedOrderId(highlightEntityId);
    }
  }, [highlightEntityId, state.orders]);

  const selectedOrder =
    state.orders.find((o) => o.id === selectedOrderId) ?? state.orders[0];

  const bomTrace = useMemo(
    () => (selectedOrder ? buildBomTraceabilityData(state, selectedOrder.id) : null),
    [state, selectedOrder]
  );

  const canRegister = canRolePerform(state.activeRole, 'REGISTER_OCS');
  const canRunMrp = canRolePerform(state.activeRole, 'RUN_MRP');

  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const product = state.products.find((p) => p.id === newProductId) ?? state.products[0];
    onRegisterOrder({
      id: newId,
      version: Number(newVersion) || 1,
      supermarketName: newMarket,
      destinationDC: newDc,
      requiredDate: newDate,
      priority: newPriority,
      lines: [
        {
          productId: product.id,
          sku: product.sku,
          quantity: Number(newQty) || 0,
          unitPrice: product.id === 'PRD-002' ? 9.5 : product.id === 'PRD-003' ? 5.2 : 6.8,
        },
      ],
      notes: newNotes,
    });
    setSelectedOrderId(newId.trim().toUpperCase());
    setNewId(`OCS-2026-${106 + state.orders.length}`);
    setShowNewForm(false);
  };

  const handleDuplicateCheck = () => {
    if (!selectedOrder) return;
    onRegisterOrder({
      id: selectedOrder.id,
      version: selectedOrder.version,
      supermarketName: selectedOrder.supermarketName,
      destinationDC: selectedOrder.destinationDC,
      requiredDate: selectedOrder.requiredDate,
      priority: selectedOrder.priority,
      lines: selectedOrder.lines,
    });
  };

  // Interactive SVG BOM Graph geometry
  const bomSvgData = useMemo(() => {
    if (!bomTrace || bomTrace.products.length === 0) return null;
    const prod = bomTrace.products[0];
    const comps = prod.components;
    const svgWidth = 890;
    const rowHeight = 104;
    const svgHeight = Math.max(250, comps.length * rowHeight + 40);
    const centerY = svgHeight / 2;

    return { prod, comps, svgWidth, svgHeight, rowHeight, centerY };
  }, [bomTrace]);

  const currentStepIdx = selectedOrder
    ? STATE_MACHINE_STEPS.indexOf(selectedOrder.status)
    : -1;

  return (
    <div className="space-y-8">
      {/* Module Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-mono text-[11px] text-[#A1A1AA] tracking-wider">
            01 // ÓRDENES DE COMPRA (OCS) & MOTOR MRP SIMPLIFICADO
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.04em] text-white mt-1">
            Órdenes & MRP
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-2xl">
            Validación de idempotencia O(1) por clave única + versión, explosión BOM con merma estándar, reserva atómica sobre lotes liberados vigentes y trazabilidad visual de déficits.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleDuplicateCheck}
            disabled={!selectedOrder || !canRegister}
            title={!canRegister ? getRbacDenialMessage('REGISTER_OCS') : undefined}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/15 bg-[#0D0D11] hover:border-white/35 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-mono text-white transition-colors whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
            <span>Probar duplicado (T02)</span>
          </button>

          <button
            type="button"
            onClick={() => setShowNewForm((v) => !v)}
            disabled={!canRegister}
            title={!canRegister ? getRbacDenialMessage('REGISTER_OCS') : undefined}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#060608] hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-medium transition-colors whitespace-nowrap"
          >
            {canRegister ? (
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Nueva OCS</span>
          </button>
        </div>
      </div>

      {/* Create New OCS Form */}
      {showNewForm && (
        <form
          onSubmit={handleCreateOrder}
          className="rounded-2xl bg-[#0D0D11] border border-white/15 p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Registrar nueva Orden de Compra de Supermercado (OCS)
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Clave de idempotencia generada automáticamente como <span className="font-mono text-white">{newId.trim().toUpperCase()}::v{newVersion}</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              aria-label="Cerrar formulario nueva OCS"
              className="p-1.5 text-[#A1A1AA] hover:text-white"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">ID Orden *</span>
              <input
                type="text"
                required
                value={newId}
                onChange={(e) => setNewId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs focus:outline-none focus:border-white/40"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">Versión *</span>
              <input
                type="number"
                min={1}
                required
                value={newVersion}
                onChange={(e) => setNewVersion(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs focus:outline-none focus:border-white/40"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">Supermercado *</span>
              <input
                type="text"
                required
                value={newMarket}
                onChange={(e) => setNewMarket(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white text-xs focus:outline-none focus:border-white/40"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">Centro de Distribución *</span>
              <input
                type="text"
                required
                value={newDc}
                onChange={(e) => setNewDc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white text-xs focus:outline-none focus:border-white/40"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">Producto (SKU) *</span>
              <select
                value={newProductId}
                onChange={(e) => setNewProductId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white text-xs focus:outline-none focus:border-white/40"
              >
                {state.products.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#0D0D11]">
                    {p.sku} — {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">Cantidad *</span>
              <input
                type="number"
                min={1}
                required
                value={newQty}
                onChange={(e) => setNewQty(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs focus:outline-none focus:border-white/40"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">Fecha Requerida *</span>
              <input
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs focus:outline-none focus:border-white/40"
              />
            </label>
            <label className="space-y-1.5 text-xs">
              <span className="font-mono text-[#A1A1AA]">Prioridad</span>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as Priority)}
                className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs focus:outline-none focus:border-white/40"
              >
                <option value="ALTA" className="bg-[#0D0D11]">ALTA</option>
                <option value="MEDIA" className="bg-[#0D0D11]">MEDIA</option>
                <option value="BAJA" className="bg-[#0D0D11]">BAJA</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-4 pt-2">
            <input
              type="text"
              placeholder="Notas operativas opcionales (ej. cadena de frío, campaña fin de mes)"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white text-xs focus:outline-none focus:border-white/40"
            />
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-white text-[#060608] hover:bg-white/90 text-xs font-medium whitespace-nowrap"
            >
              Registrar OCS
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Orders Queue (left) + Selected Order Machine & Interactive BOM Graph (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left List of Orders */}
        <section className="xl:col-span-4 rounded-2xl bg-[#0D0D11] border border-white/10 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between font-mono text-[11px] text-[#A1A1AA]">
            <span>BANDEJA OCS ({state.orders.length})</span>
            <span>CLAVE IDEMPOTENCIA</span>
          </div>
          <div className="divide-y divide-white/10 max-h-[640px] overflow-y-auto">
            {state.orders.map((order) => {
              const active = selectedOrder?.id === order.id;
              const qty = order.lines.reduce((sum, l) => sum + l.quantity, 0);
              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => {
                    setSelectedOrderId(order.id);
                    setSelectedBomNode(null);
                  }}
                  className={`w-full px-5 py-4 text-left transition-colors ${
                    active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-white">
                      {order.id}
                      <span className="text-[#A1A1AA] font-normal ml-1.5">v{order.version}</span>
                    </span>
                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded border ${getStatusColor(order.status)}`}
                    >
                      {order.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-white/90 mt-1.5 truncate">
                    {order.supermarketName}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                    <span>{order.lines[0]?.sku} · {qty} und</span>
                    <span>Entrega {order.requiredDate}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right Detail Panel */}
        {selectedOrder && bomTrace && (
          <section className="xl:col-span-8 space-y-6">
            {/* Order Control Bar + Strict State Machine */}
            <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5 font-mono text-xs">
                    <span className="text-white font-semibold">{selectedOrder.id}</span>
                    <span className="text-white/20">/</span>
                    <span className="text-[#A1A1AA]">v{selectedOrder.version}</span>
                    <span className="text-white/20">/</span>
                    <span className="text-[#A1A1AA]">PRIORIDAD {selectedOrder.priority}</span>
                  </div>
                  <h2 className="text-xl font-semibold text-white mt-1">
                    {selectedOrder.supermarketName} — {selectedOrder.destinationDC}
                  </h2>
                  <p className="font-mono text-xs text-[#A1A1AA] mt-1 tabular-nums">
                    Fecha requerida: <span className="text-white">{selectedOrder.requiredDate}</span>
                    {selectedOrder.proposedDate && (
                      <span className="text-[#F59E0B] ml-3">
                        · Fecha propuesta por capacidad/plazo: {selectedOrder.proposedDate}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {selectedOrder.proposedDate && (
                    <button
                      type="button"
                      onClick={() => onAcceptProposedDate(selectedOrder.id)}
                      disabled={!canRunMrp}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B] hover:bg-[#F59E0B]/20 disabled:opacity-40 text-xs font-mono transition-colors whitespace-nowrap"
                    >
                      Aceptar fecha {selectedOrder.proposedDate}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRunMrp(selectedOrder.id)}
                    disabled={
                      !canRunMrp ||
                      !['RECIBIDA', 'VALIDADA', 'BLOQUEADA'].includes(selectedOrder.status)
                    }
                    title={
                      !canRunMrp
                        ? getRbacDenialMessage('RUN_MRP')
                        : 'Explosión BOM, verificación de lotes vigentes y reserva atómica'
                    }
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-white text-[#060608] hover:bg-white/90 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    {canRunMrp ? (
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Ejecutar MRP</span>
                  </button>
                </div>
              </div>

              {/* Strict State Machine Pipeline */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between font-mono text-[10px] text-[#A1A1AA]">
                  <span>MÁQUINA DE ESTADOS ESTRICTA</span>
                  {(selectedOrder.status === 'BLOQUEADA' || selectedOrder.status === 'RECHAZADA') && (
                    <span className="text-[#EF4444]">
                      ESTADO EXCEPCIÓN: {selectedOrder.status}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-1.5">
                  {STATE_MACHINE_STEPS.map((step, idx) => {
                    const isCurrent = selectedOrder.status === step;
                    const isPassed = currentStepIdx > idx;
                    return (
                      <div
                        key={step}
                        className={`px-2 py-2 rounded-lg border text-center font-mono text-[9px] leading-tight transition-colors ${
                          isCurrent
                            ? 'bg-white text-[#060608] border-white font-semibold'
                            : isPassed
                              ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                              : 'bg-[#060608] border-white/10 text-[#A1A1AA]/60'
                        }`}
                      >
                        {step.replace(/_/g, ' ')}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Interactive SVG BOM Traceability Graph */}
            <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
                  <h3 className="text-sm font-semibold text-white">
                    Grafo Interactivo de Trazabilidad BOM (Orden → Producto → Insumos → Lotes)
                  </h3>
                </div>
                <div className="flex items-center gap-3 font-mono text-[10px]">
                  <span className="text-[#10B981]">● Ruta liberada OK</span>
                  <span className="text-[#EF4444]">● Lote bloqueado / déficit</span>
                </div>
              </div>

              {bomSvgData && (
                <div className="w-full overflow-x-auto rounded-xl bg-[#060608] border border-white/10 p-3">
                  <svg
                    viewBox={`0 0 ${bomSvgData.svgWidth} ${bomSvgData.svgHeight}`}
                    className="w-full min-w-[720px] h-auto"
                    role="img"
                    aria-label={`Diagrama BOM interactivo para ${selectedOrder.id}`}
                  >
                    {/* Column Labels */}
                    <text x="80" y="20" textAnchor="middle" fill="#A1A1AA" fontSize="10" fontFamily="JetBrains Mono">
                      ORDEN OCS
                    </text>
                    <text x="275" y="20" textAnchor="middle" fill="#A1A1AA" fontSize="10" fontFamily="JetBrains Mono">
                      PRODUCTO SKU
                    </text>
                    <text x="526" y="20" textAnchor="middle" fill="#A1A1AA" fontSize="10" fontFamily="JetBrains Mono">
                      INSUMO BOM + MERMA
                    </text>
                    <text x="776" y="20" textAnchor="middle" fill="#A1A1AA" fontSize="10" fontFamily="JetBrains Mono">
                      LOTES MP (ESTADO)
                    </text>

                    {/* Edge: Order -> Product */}
                    <path
                      d={`M 148 ${bomSvgData.centerY} C 178 ${bomSvgData.centerY}, 182 ${bomSvgData.centerY}, 202 ${bomSvgData.centerY}`}
                      fill="none"
                      stroke={bomTrace.hasCriticalPath ? '#EF4444' : '#10B981'}
                      strokeWidth={bomTrace.hasCriticalPath ? 2.2 : 1.6}
                      strokeDasharray={bomTrace.hasCriticalPath ? '6 4' : undefined}
                      className={bomTrace.hasCriticalPath ? 'animate-bom-flow' : undefined}
                    />

                    {/* Edges & Nodes for each BOM component + Lots */}
                    {bomSvgData.comps.map((comp, idx) => {
                      const compY = 66 + idx * bomSvgData.rowHeight;
                      const strokeColor = comp.isCriticalPath
                        ? '#EF4444'
                        : comp.belowRop
                          ? '#F59E0B'
                          : '#10B981';
                      const isNodeSelected = selectedBomNode === comp.materialId;

                      return (
                        <g key={comp.materialId}>
                          {/* Edge: Product -> Material */}
                          <path
                            d={`M 348 ${bomSvgData.centerY} C 385 ${bomSvgData.centerY}, 390 ${compY}, 424 ${compY}`}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth={comp.isCriticalPath ? 2.2 : 1.5}
                            strokeDasharray={comp.isCriticalPath ? '6 4' : undefined}
                            className={comp.isCriticalPath ? 'animate-bom-flow' : undefined}
                          />

                          {/* Material Node */}
                          <g
                            onClick={() => setSelectedBomNode(comp.materialId)}
                            className="cursor-pointer"
                          >
                            <rect
                              x="424"
                              y={compY - 28}
                              width="206"
                              height="56"
                              rx="10"
                              fill={isNodeSelected ? '#18181f' : '#0D0D11'}
                              stroke={strokeColor}
                              strokeWidth={isNodeSelected ? 2 : 1.2}
                            />
                            <text
                              x="436"
                              y={compY - 9}
                              fill="#FFFFFF"
                              fontSize="11"
                              fontFamily="JetBrains Mono"
                              fontWeight="600"
                            >
                              {comp.materialId} ({(comp.scrapRate * 100).toFixed(0)}% merma)
                            </text>
                            <text
                              x="436"
                              y={compY + 7}
                              fill="#A1A1AA"
                              fontSize="10"
                              fontFamily="Inter"
                            >
                              {comp.materialName.length > 28
                                ? `${comp.materialName.slice(0, 27)}…`
                                : comp.materialName}
                            </text>
                            <text
                              x="436"
                              y={compY + 21}
                              fill={comp.hasDeficit ? '#EF4444' : '#10B981'}
                              fontSize="9.5"
                              fontFamily="JetBrains Mono"
                            >
                              {comp.hasDeficit
                                ? `DÉFICIT -${comp.netRequirement} ${comp.unit}`
                                : `DISP ${comp.availableStock}/${comp.grossDemand} ${comp.unit}`}
                            </text>
                          </g>

                          {/* Lot Chips connected to this material */}
                          {comp.lots.slice(0, 2).map((lot, lIdx) => {
                            const lotY =
                              comp.lots.slice(0, 2).length === 1
                                ? compY
                                : compY - 19 + lIdx * 38;
                            const lotColor = lot.isFaulty
                              ? '#EF4444'
                              : lot.status === 'CUARENTENA'
                                ? '#F59E0B'
                                : '#10B981';
                            return (
                              <g key={lot.id}>
                                <path
                                  d={`M 630 ${compY} C 652 ${compY}, 658 ${lotY}, 680 ${lotY}`}
                                  fill="none"
                                  stroke={lotColor}
                                  strokeWidth={lot.isFaulty ? 2 : 1.2}
                                  strokeDasharray={lot.isFaulty ? '5 4' : undefined}
                                  className={lot.isFaulty ? 'animate-bom-flow' : undefined}
                                />
                                <rect
                                  x="680"
                                  y={lotY - 15}
                                  width="194"
                                  height="30"
                                  rx="7"
                                  fill="#0D0D11"
                                  stroke={lotColor}
                                  strokeWidth="1.1"
                                />
                                <text
                                  x="690"
                                  y={lotY - 2}
                                  fill="#FFFFFF"
                                  fontSize="9.5"
                                  fontFamily="JetBrains Mono"
                                  fontWeight="600"
                                >
                                  {lot.id} · {lot.quantity}
                                </text>
                                <text
                                  x="690"
                                  y={lotY + 10}
                                  fill={lotColor}
                                  fontSize="8.5"
                                  fontFamily="JetBrains Mono"
                                >
                                  {lot.expired ? 'VENCIDO' : lot.status} · {lot.expiryDate}
                                </text>
                              </g>
                            );
                          })}
                        </g>
                      );
                    })}

                    {/* Order Node */}
                    <rect
                      x="14"
                      y={bomSvgData.centerY - 30}
                      width="134"
                      height="60"
                      rx="10"
                      fill="#0D0D11"
                      stroke={bomTrace.hasCriticalPath ? '#EF4444' : '#FFFFFF'}
                      strokeWidth="1.5"
                    />
                    <text
                      x="81"
                      y={bomSvgData.centerY - 7}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontFamily="JetBrains Mono"
                      fontWeight="700"
                    >
                      {selectedOrder.id}
                    </text>
                    <text
                      x="81"
                      y={bomSvgData.centerY + 10}
                      textAnchor="middle"
                      fill="#A1A1AA"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono"
                    >
                      {selectedOrder.status.replace(/_/g, ' ')}
                    </text>

                    {/* Product Node */}
                    <rect
                      x="202"
                      y={bomSvgData.centerY - 30}
                      width="146"
                      height="60"
                      rx="10"
                      fill="#0D0D11"
                      stroke={bomTrace.hasCriticalPath ? '#EF4444' : '#10B981'}
                      strokeWidth="1.5"
                    />
                    <text
                      x="275"
                      y={bomSvgData.centerY - 8}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="11"
                      fontFamily="JetBrains Mono"
                      fontWeight="600"
                    >
                      {bomSvgData.prod.sku}
                    </text>
                    <text
                      x="275"
                      y={bomSvgData.centerY + 9}
                      textAnchor="middle"
                      fill="#A1A1AA"
                      fontSize="9.5"
                      fontFamily="JetBrains Mono"
                    >
                      {bomSvgData.prod.quantity} und
                    </text>
                  </svg>
                </div>
              )}

              {/* MRP Explosion Numerical Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-white/10 font-mono text-[10px] text-[#A1A1AA]">
                      <th className="py-2.5 pr-4">INSUMO</th>
                      <th className="py-2.5 px-3 text-right">DEM. BRUTA</th>
                      <th className="py-2.5 px-3 text-right">LIBERADO VIG.</th>
                      <th className="py-2.5 px-3 text-right">RESERVADO</th>
                      <th className="py-2.5 px-3 text-right">DISPONIBLE</th>
                      <th className="py-2.5 pl-3 text-right">DÉFICIT NETO</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06] text-xs font-mono tabular-nums">
                    {bomTrace.mrpRows.map((row) => {
                      const hasDeficit = row.netRequirement > 0;
                      return (
                        <tr key={row.materialId} className="hover:bg-white/[0.02]">
                          <td className="py-3 pr-4 font-sans">
                            <span className="font-mono text-white font-medium mr-2">
                              {row.materialId}
                            </span>
                            <span className="text-[#A1A1AA]">{row.materialName}</span>
                          </td>
                          <td className="py-3 px-3 text-right text-white">
                            {row.grossDemand} {row.unit}
                          </td>
                          <td className="py-3 px-3 text-right text-[#A1A1AA]">
                            {row.eligibleStock} {row.unit}
                          </td>
                          <td className="py-3 px-3 text-right text-[#A1A1AA]">
                            {row.externalReservations} {row.unit}
                          </td>
                          <td className="py-3 px-3 text-right text-white">
                            {row.availableStock} {row.unit}
                          </td>
                          <td className="py-3 pl-3 text-right">
                            {hasDeficit ? (
                              <span className="inline-flex items-center gap-1 text-[#EF4444] font-semibold">
                                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                -{row.netRequirement} {row.unit}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[#10B981]">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                0 {row.unit}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
