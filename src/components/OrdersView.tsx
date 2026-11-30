import React, { useMemo, useState } from 'react';
import { Play, Search, Copy, CheckCircle2 } from 'lucide-react';
import type { AppState, OrderStatus, Priority, SupermarketOrder } from '../engine/types';
import { calculateMRP, HashIndex } from '../engine/algorithms';
import {
  EditorialHeader,
  getOrderTone,
  metalabGhostButtonClass,
  metalabInputClass,
  metalabPillButtonClass,
  metalabPrimaryButtonClass,
  metalabSelectClass,
  StatusText,
} from './ui';

interface OrdersViewProps {
  state: AppState;
  showNewModal: boolean;
  onCloseNewModal: () => void;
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
  onProcessOrder: (orderId: string) => void;
  onAcceptProposedDate: (orderId: string) => void;
}

const FILTER_OPTIONS: { id: 'TODAS' | 'PENDIENTES' | 'EN_CURSO' | 'DESPACHO'; label: string }[] = [
  { id: 'TODAS', label: 'Todas' },
  { id: 'PENDIENTES', label: 'Recibidas / Validadas' },
  { id: 'EN_CURSO', label: 'Planificación / Planta' },
  { id: 'DESPACHO', label: 'Listas / Despachadas' },
];

export function OrdersView({
  state,
  showNewModal,
  onCloseNewModal,
  onRegisterOrder,
  onProcessOrder,
  onAcceptProposedDate,
}: OrdersViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterGroup, setFilterGroup] = useState<'TODAS' | 'PENDIENTES' | 'EN_CURSO' | 'DESPACHO'>('TODAS');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(state.orders[0]?.id ?? '');

  // New Order form state
  const [orderId, setOrderId] = useState(`OCS-2026-${105 + state.orders.length}`);
  const [version, setVersion] = useState(1);
  const [supermarketName, setSupermarketName] = useState('Supermercados Andinos');
  const [destinationDC, setDestinationDC] = useState('CD Lima Sur — Villa El Salvador');
  const [requiredDate, setRequiredDate] = useState('2026-11-30');
  const [priority, setPriority] = useState<Priority>('ALTA');
  const [productId, setProductId] = useState(state.products[0]?.id ?? 'PRD-001');
  const [quantity, setQuantity] = useState(400);
  const [notes, setNotes] = useState('');

  const productIndex = useMemo(() => new HashIndex(state.products), [state.products]);

  const filteredOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (filterGroup === 'PENDIENTES' && !['RECIBIDA', 'VALIDADA', 'BLOQUEADA'].includes(o.status)) {
        return false;
      }
      if (filterGroup === 'EN_CURSO' && !['CONFIRMADA', 'PLANIFICADA', 'EN_PRODUCCION'].includes(o.status)) {
        return false;
      }
      if (
        filterGroup === 'DESPACHO' &&
        !['LISTA_PARA_DESPACHO', 'ASN_ENVIADO', 'DESPACHADA', 'CERRADA'].includes(o.status)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        o.supermarketName.toLowerCase().includes(q) ||
        o.destinationDC.toLowerCase().includes(q) ||
        o.status.toLowerCase().includes(q)
      );
    });
  }, [state.orders, searchTerm, filterGroup]);

  const selectedOrder: SupermarketOrder | undefined =
    state.orders.find((o) => o.id === selectedOrderId) ?? filteredOrders[0];

  const selectedOrderMrp = useMemo(() => {
    if (!selectedOrder) return [];
    return calculateMRP(
      selectedOrder,
      state.products,
      state.materials,
      state.materialLots,
      state.currentDate
    );
  }, [selectedOrder, state.products, state.materials, state.materialLots, state.currentDate]);

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const product = productIndex.get(productId);
    onRegisterOrder({
      id: orderId,
      version,
      supermarketName,
      destinationDC,
      requiredDate,
      priority,
      lines: [
        {
          productId,
          sku: product?.sku ?? productId,
          quantity: Number(quantity),
          unitPrice: productId === 'PRD-001' ? 6.8 : productId === 'PRD-002' ? 9.5 : 5.2,
        },
      ],
      notes,
    });
    setSelectedOrderId(orderId.trim().toUpperCase());
    setOrderId(`OCS-2026-${106 + state.orders.length}`);
    onCloseNewModal();
  };

  const handleSimulateDuplicateT02 = (order: SupermarketOrder) => {
    onRegisterOrder({
      id: order.id,
      version: order.version,
      supermarketName: order.supermarketName,
      destinationDC: order.destinationDC,
      requiredDate: order.requiredDate,
      priority: order.priority,
      lines: order.lines,
      notes: order.notes,
    });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pt-20 pb-20 space-y-10">
      <EditorialHeader
        eyebrow="02 · OrderService · RF-01 a RF-03"
        titleLine1="Órdenes del supermercado"
        titleLine2="del pedido al compromiso"
        subtitle="Recepción controlada de OCS, verificación de idempotencia por versión (T02), explosión MRP simplificada y programación EDD."
      />

      {/* Metalab Filter Bar ("Filtrar por:") + Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-neutral-500 dark:text-neutral-400 mr-1">Filtrar por:</span>
          {FILTER_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterGroup(opt.id)}
              className={metalabPillButtonClass(filterGroup === opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search
            className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar ID OCS, cadena o CD..."
            aria-label="Buscar orden de compra"
            className={`${metalabInputClass} pl-10 rounded-full`}
          />
        </div>
      </div>

      {/* Editorial 2-Column Workspace: Left Hairline Index + Right Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
        <div className="xl:col-span-7 border-t border-black/10 dark:border-white/15">
          {filteredOrders.length === 0 ? (
            <p className="py-12 text-sm text-neutral-500 text-center">
              No se encontraron órdenes con el criterio seleccionado.
            </p>
          ) : (
            <ul className="divide-y divide-black/10 dark:divide-white/12">
              {filteredOrders.map((order) => {
                const totalUnits = order.lines.reduce((s, l) => s + l.quantity, 0);
                const isSelected = selectedOrder?.id === order.id;
                return (
                  <li
                    key={order.id}
                    onClick={() => setSelectedOrderId(order.id)}
                    className={`py-5 px-3 -mx-3 rounded-xl cursor-pointer transition-colors grid grid-cols-1 sm:grid-cols-12 gap-3 items-center ${
                      isSelected
                        ? 'bg-black/[0.04] dark:bg-white/[0.06]'
                        : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <div className="sm:col-span-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedOrderId(order.id)}
                        className="font-mono text-sm font-medium text-neutral-950 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-300 whitespace-nowrap"
                      >
                        {order.id}
                      </button>
                      <div className="font-mono text-xs text-neutral-500 mt-0.5 whitespace-nowrap">
                        v{order.version} · {order.priority}
                      </div>
                    </div>

                    <div className="sm:col-span-4 min-w-0">
                      <p className="text-sm font-medium text-neutral-950 dark:text-white truncate">
                        {order.supermarketName}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {order.destinationDC}
                      </p>
                    </div>

                    <div className="sm:col-span-2 sm:text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <div className="text-neutral-950 dark:text-white font-medium">
                        {totalUnits.toLocaleString('es-PE')} und
                      </div>
                      <div className="text-neutral-500">{order.requiredDate}</div>
                    </div>

                    <div className="sm:col-span-3 sm:text-right">
                      <StatusText status={order.status} tone={getOrderTone(order.status)} />
                      {order.proposedDate && (
                        <div className="font-mono text-[11px] text-amber-600 dark:text-amber-400 mt-0.5 whitespace-nowrap">
                          Prop.: {order.proposedDate}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right Inspector Panel */}
        <aside className="xl:col-span-5 border border-black/10 dark:border-white/15 rounded-2xl p-6 bg-black/[0.015] dark:bg-white/[0.03] space-y-6">
          {!selectedOrder ? (
            <p className="text-sm text-neutral-500">Seleccione una orden para inspeccionar su MRP y trazabilidad.</p>
          ) : (
            <>
              <div className="flex items-start justify-between gap-4 pb-5 border-b border-black/10 dark:border-white/12">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs text-neutral-500">
                    <span className="text-neutral-950 dark:text-white font-medium">{selectedOrder.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>v{selectedOrder.version}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedOrder.priority}</span>
                  </div>
                  <h2 className="font-editorial text-3xl font-normal text-neutral-950 dark:text-white mt-1.5 leading-tight">
                    {selectedOrder.supermarketName}
                  </h2>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    {selectedOrder.destinationDC} · Req. {selectedOrder.requiredDate}
                  </p>
                </div>
                <StatusText status={selectedOrder.status} tone={getOrderTone(selectedOrder.status)} />
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2.5">
                {(['RECIBIDA', 'VALIDADA', 'BLOQUEADA'] as OrderStatus[]).includes(selectedOrder.status) && (
                  <button
                    type="button"
                    onClick={() => onProcessOrder(selectedOrder.id)}
                    className={metalabPrimaryButtonClass}
                  >
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Procesar flujo MRP + EDD
                  </button>
                )}

                {selectedOrder.proposedDate && (
                  <button
                    type="button"
                    onClick={() => onAcceptProposedDate(selectedOrder.id)}
                    className={metalabGhostButtonClass}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Aceptar fecha {selectedOrder.proposedDate}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleSimulateDuplicateT02(selectedOrder)}
                  className={metalabGhostButtonClass}
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  Probar duplicado (T02)
                </button>
              </div>

              {/* Lines */}
              <div className="space-y-2.5">
                <h3 className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                  Líneas solicitadas
                </h3>
                <ul className="divide-y divide-black/10 dark:divide-white/10 border-t border-b border-black/10 dark:border-white/10">
                  {selectedOrder.lines.map((line) => {
                    const p = productIndex.get(line.productId);
                    return (
                      <li key={`${line.productId}-${line.sku}`} className="py-3 flex items-center justify-between text-xs gap-4">
                        <div>
                          <div className="font-medium text-neutral-950 dark:text-white text-sm">
                            {p?.name ?? line.sku}
                          </div>
                          <div className="font-mono text-neutral-500 mt-0.5">
                            {line.sku} · GTIN {p?.gtin ?? '—'}
                          </div>
                        </div>
                        <div className="font-mono tabular-nums font-medium text-neutral-950 dark:text-white whitespace-nowrap">
                          {line.quantity.toLocaleString('es-PE')} {p?.unit ?? 'und'}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Real-time MRP explosion */}
              <div className="space-y-2.5">
                <h3 className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                  Explosión MRP simplificada — O(l·c + m)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-black/10 dark:border-white/12 text-neutral-500">
                        <th className="py-2 font-medium">Materia prima</th>
                        <th className="py-2 font-medium text-right">Bruta</th>
                        <th className="py-2 font-medium text-right">Disp.</th>
                        <th className="py-2 font-medium text-right">Neta</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-black/8 dark:divide-white/8">
                      {selectedOrderMrp.map((row) => (
                        <tr key={row.materialId}>
                          <td className="py-2.5 text-neutral-800 dark:text-neutral-200">{row.materialName}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                            {row.grossDemand} {row.unit}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                            {row.availableStock}
                          </td>
                          <td
                            className={`py-2.5 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                              row.netRequirement > 0
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {row.netRequirement > 0 ? `${row.netRequirement} ${row.unit}` : '0'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Status History */}
              <div className="space-y-2.5">
                <h3 className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                  Historial de estados (RNF-03)
                </h3>
                <ol className="space-y-3 border-t border-black/10 dark:border-white/10 pt-3">
                  {selectedOrder.history.map((h, i) => (
                    <li key={`${h.timestamp}-${i}`} className="text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <StatusText status={h.status} tone={getOrderTone(h.status)} />
                        <span className="font-mono text-neutral-500 whitespace-nowrap">
                          {h.timestamp.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <p className="text-neutral-600 dark:text-neutral-400">
                        <span className="text-neutral-950 dark:text-white font-medium">{h.actor}:</span>{' '}
                        {h.reason}
                      </p>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Modal: Registrar nueva OCS (Frosted Obsidian Glass) */}
      {showNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-new-ocs-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
        >
          <div className="bg-white dark:bg-neutral-950 border border-black/15 dark:border-white/15 rounded-3xl w-full max-w-lg p-7 space-y-5 shadow-2xl animate-metalab-fade-up">
            <div className="flex items-start justify-between gap-4 border-b border-black/10 dark:border-white/12 pb-4">
              <div>
                <p className="font-mono text-xs text-neutral-500">OrderService · RF-01</p>
                <h2
                  id="modal-new-ocs-title"
                  className="font-editorial text-3xl font-light text-neutral-950 dark:text-white mt-1"
                >
                  Nueva orden de compra
                </h2>
              </div>
              <button
                type="button"
                onClick={onCloseNewModal}
                className="text-xs font-medium text-neutral-500 hover:text-neutral-950 dark:hover:text-white"
              >
                Cerrar
              </button>
            </div>

            <form onSubmit={handleSubmitOrder} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="ocs-id" className="block text-xs text-neutral-500 mb-1.5">
                    ID de Orden (único)
                  </label>
                  <input
                    id="ocs-id"
                    type="text"
                    required
                    value={orderId}
                    onChange={(e) => setOrderId(e.target.value)}
                    className={`${metalabInputClass} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="ocs-ver" className="block text-xs text-neutral-500 mb-1.5">
                    Versión
                  </label>
                  <input
                    id="ocs-ver"
                    type="number"
                    min={1}
                    required
                    value={version}
                    onChange={(e) => setVersion(Number(e.target.value))}
                    className={`${metalabInputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ocs-chain" className="block text-xs text-neutral-500 mb-1.5">
                    Cadena de supermercado
                  </label>
                  <input
                    id="ocs-chain"
                    type="text"
                    required
                    value={supermarketName}
                    onChange={(e) => setSupermarketName(e.target.value)}
                    className={metalabInputClass}
                  />
                </div>
                <div>
                  <label htmlFor="ocs-dc" className="block text-xs text-neutral-500 mb-1.5">
                    Centro de distribución
                  </label>
                  <input
                    id="ocs-dc"
                    type="text"
                    required
                    value={destinationDC}
                    onChange={(e) => setDestinationDC(e.target.value)}
                    className={metalabInputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ocs-date" className="block text-xs text-neutral-500 mb-1.5">
                    Fecha requerida
                  </label>
                  <input
                    id="ocs-date"
                    type="date"
                    required
                    value={requiredDate}
                    onChange={(e) => setRequiredDate(e.target.value)}
                    className={`${metalabInputClass} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="ocs-prio" className="block text-xs text-neutral-500 mb-1.5">
                    Prioridad
                  </label>
                  <select
                    id="ocs-prio"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as Priority)}
                    className={`${metalabSelectClass} w-full`}
                  >
                    <option value="ALTA">ALTA</option>
                    <option value="MEDIA">MEDIA</option>
                    <option value="BAJA">BAJA</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="ocs-prod" className="block text-xs text-neutral-500 mb-1.5">
                    Producto (SKU / GTIN)
                  </label>
                  <select
                    id="ocs-prod"
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className={`${metalabSelectClass} w-full`}
                  >
                    {state.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ocs-qty" className="block text-xs text-neutral-500 mb-1.5">
                    Cantidad
                  </label>
                  <input
                    id="ocs-qty"
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className={`${metalabInputClass} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ocs-notes" className="block text-xs text-neutral-500 mb-1.5">
                  Observaciones comerciales (opcional)
                </label>
                <input
                  id="ocs-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Etiquetado GS1 por pallet, ventana recepción 07:00-11:00"
                  className={metalabInputClass}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-black/10 dark:border-white/12">
                <button
                  type="button"
                  onClick={onCloseNewModal}
                  className={metalabGhostButtonClass}
                >
                  Cancelar
                </button>
                <button type="submit" className={metalabPrimaryButtonClass}>
                  Registrar OCS
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
