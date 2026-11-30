import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  Package,
  PackagePlus,
  Play,
  ShieldAlert,
} from 'lucide-react';
import type { AppState } from '../../shared/types/domain';
import {
  calculateMRP,
  evaluateSupplierCandidates,
} from '../../shared/engine/algorithms';
import {
  computeMaterialStockSummaries,
  type StockHealthTier,
} from '../../shared/engine/searchAlgorithm';

interface OrdersStockViewProps {
  state: AppState;
  selectedEntityId?: string;
  stockQuickFilter: 'ALL' | StockHealthTier;
  onChangeStockQuickFilter: (f: 'ALL' | StockHealthTier) => void;
  onSelectEntity: (id: string) => void;
  onRunMrp: (orderId: string) => void;
  onAcceptProposedDate: (orderId: string) => void;
  onReceiveLot: (payload: {
    materialId: string;
    supplierId: string;
    quantity: number;
    expiryDate: string;
    sourceDocument: string;
    location: string;
  }) => void;
}

const HEALTH_STYLE: Record<
  StockHealthTier,
  { label: string; text: string; bar: string }
> = {
  SIN_STOCK: {
    label: 'Sin stock',
    text: 'text-[#F87171]',
    bar: 'bg-[#EF4444]',
  },
  BAJO_STOCK: {
    label: 'Bajo stock',
    text: 'text-[#FBBF24]',
    bar: 'bg-[#F59E0B]',
  },
  DISPONIBLE: {
    label: 'Disponible',
    text: 'text-[#34D399]',
    bar: 'bg-[#10B981]',
  },
};

function formatOrderStatus(status: string): { label: string; text: string } {
  switch (status) {
    case 'BLOQUEADA':
    case 'RECHAZADA':
      return { label: status.replace(/_/g, ' '), text: 'text-[#F87171]' };
    case 'RECIBIDA':
    case 'VALIDADA':
      return { label: 'Pendiente MRP', text: 'text-[#FBBF24]' };
    case 'LISTA_PARA_DESPACHO':
    case 'DESPACHADA':
    case 'CERRADA':
      return { label: status.replace(/_/g, ' '), text: 'text-[#34D399]' };
    default:
      return { label: status.replace(/_/g, ' '), text: 'text-[#D4D8E2]' };
  }
}

export const OrdersStockView: React.FC<OrdersStockViewProps> = ({
  state,
  selectedEntityId,
  stockQuickFilter,
  onChangeStockQuickFilter,
  onSelectEntity,
  onRunMrp,
  onAcceptProposedDate,
  onReceiveLot,
}) => {
  const [subView, setSubView] = useState<'stock' | 'orders'>('stock');
  const [restockQty, setRestockQty] = useState<string>('400');

  const stockSummaries = useMemo(() => computeMaterialStockSummaries(state), [state]);

  const counts = useMemo(() => {
    let sinStock = 0;
    let bajoStock = 0;
    let disponible = 0;
    for (const s of stockSummaries) {
      if (s.health === 'SIN_STOCK') sinStock++;
      else if (s.health === 'BAJO_STOCK') bajoStock++;
      else disponible++;
    }
    return { sinStock, bajoStock, disponible };
  }, [stockSummaries]);

  const filteredStock = useMemo(() => {
    if (stockQuickFilter === 'ALL') return stockSummaries;
    return stockSummaries.filter((s) => s.health === stockQuickFilter);
  }, [stockSummaries, stockQuickFilter]);

  const selectedOrder = useMemo(
    () => state.orders.find((o) => o.id === selectedEntityId),
    [state.orders, selectedEntityId]
  );

  const effectiveMode: 'stock' | 'orders' = selectedOrder ? 'orders' : subView;

  const activeMaterial = useMemo(() => {
    if (effectiveMode !== 'stock') return null;
    const exact = stockSummaries.find((s) => s.material.id === selectedEntityId);
    return exact ?? filteredStock[0] ?? stockSummaries[0] ?? null;
  }, [effectiveMode, stockSummaries, filteredStock, selectedEntityId]);

  const activeOrder = useMemo(() => {
    if (effectiveMode !== 'orders') return null;
    return selectedOrder ?? state.orders[0] ?? null;
  }, [effectiveMode, selectedOrder, state.orders]);

  const activeOrderMrp = useMemo(() => {
    if (!activeOrder) return [];
    return calculateMRP(
      activeOrder,
      state.products,
      state.materials,
      state.materialLots,
      state.currentDate
    );
  }, [activeOrder, state]);

  const activeMaterialCandidates = useMemo(() => {
    if (!activeMaterial) return [];
    return evaluateSupplierCandidates(
      activeMaterial.material.id,
      Math.max(50, activeMaterial.rop),
      state.suppliers,
      state.offers,
      state.currentDate
    );
  }, [activeMaterial, state]);

  const activeMaterialLots = useMemo(() => {
    if (!activeMaterial) return [];
    return state.materialLots
      .filter((l) => l.materialId === activeMaterial.material.id)
      .slice()
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [activeMaterial, state.materialLots]);

  const pendingOrdersCount = state.orders.filter(
    (o) => o.status === 'RECIBIDA' || o.status === 'BLOQUEADA'
  ).length;

  const handleQuickRestock = () => {
    if (!activeMaterial) return;
    const qty = Math.max(10, Number(restockQty) || 200);
    const bestSupplier =
      activeMaterialCandidates.find((c) => c.eligible)?.supplier.id ??
      state.suppliers[0]?.id ??
      'PRV-001';
    onReceiveLot({
      materialId: activeMaterial.material.id,
      supplierId: bestSupplier,
      quantity: qty,
      expiryDate: '2027-06-30',
      sourceDocument: `GR-REP-${Math.floor(1000 + Math.random() * 9000)}`,
      location: 'ZONA-CUAR-01',
    });
  };

  return (
    <div className="space-y-4">
      {/* Compact Unboxed Hairline KPI Strip */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 rounded-xl border border-white/[0.08] bg-[#0B0D13]/76 overflow-hidden">
        <button
          type="button"
          onClick={() => {
            setSubView('stock');
            onChangeStockQuickFilter('SIN_STOCK');
          }}
          className="px-4 py-3 text-left transition-colors hover:bg-white/[0.04] border-r border-b lg:border-b-0 border-white/[0.08]"
        >
          <p className="text-[11px] font-medium text-[#9BA1B0]">Sin stock / Agotado</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-semibold tabular-nums text-[#F87171]">
              {counts.sinStock}
            </span>
            <span className="text-[11px] text-[#767D8F]">insumos en quiebre</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubView('stock');
            onChangeStockQuickFilter('BAJO_STOCK');
          }}
          className="px-4 py-3 text-left transition-colors hover:bg-white/[0.04] lg:border-r border-b lg:border-b-0 border-white/[0.08]"
        >
          <p className="text-[11px] font-medium text-[#9BA1B0]">Bajo punto de reposición</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-semibold tabular-nums text-[#FBBF24]">
              {counts.bajoStock}
            </span>
            <span className="text-[11px] text-[#767D8F]">bajo ROP mínimo</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubView('stock');
            onChangeStockQuickFilter('DISPONIBLE');
          }}
          className="px-4 py-3 text-left transition-colors hover:bg-white/[0.04] border-r border-white/[0.08]"
        >
          <p className="text-[11px] font-medium text-[#9BA1B0]">Stock saludable</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-semibold tabular-nums text-[#34D399]">
              {counts.disponible}
            </span>
            <span className="text-[11px] text-[#767D8F]">sobre ROP operativo</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setSubView('orders');
            if (state.orders[0]) onSelectEntity(state.orders[0].id);
          }}
          className="px-4 py-3 text-left transition-colors hover:bg-white/[0.04]"
        >
          <p className="text-[11px] font-medium text-[#9BA1B0]">Órdenes supermercado (OCS)</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-xl font-semibold tabular-nums text-white">
              {state.orders.length}
            </span>
            <span className="text-[11px] text-[#767D8F]">
              {pendingOrdersCount > 0 ? `${pendingOrdersCount} requiere acción` : 'planificadas'}
            </span>
          </div>
        </button>
      </div>

      {/* Sub-view Switcher & Stock Filter Controls (Fixed, non-scrolling) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex rounded-lg border border-white/[0.09] bg-[#0B0D13]/76 p-1">
          <button
            type="button"
            onClick={() => {
              setSubView('stock');
              if (stockSummaries[0]) onSelectEntity(stockSummaries[0].material.id);
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              effectiveMode === 'stock'
                ? 'bg-[#F4F4F6] text-[#090A0F]'
                : 'text-[#9BA1B0] hover:text-white'
            }`}
          >
            Triaje visual de stock ({stockSummaries.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setSubView('orders');
              if (state.orders[0]) onSelectEntity(state.orders[0].id);
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
              effectiveMode === 'orders'
                ? 'bg-[#F4F4F6] text-[#090A0F]'
                : 'text-[#9BA1B0] hover:text-white'
            }`}
          >
            Órdenes de supermercado ({state.orders.length})
          </button>
        </div>

        {effectiveMode === 'stock' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: `Todos (${stockSummaries.length})` },
                { id: 'SIN_STOCK', label: `Sin stock (${counts.sinStock})` },
                { id: 'BAJO_STOCK', label: `Bajo stock (${counts.bajoStock})` },
                { id: 'DISPONIBLE', label: `Disponible (${counts.disponible})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeStockQuickFilter(opt.id)}
                className={`rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  stockQuickFilter === opt.id
                    ? 'border-white/40 bg-[#F4F4F6] text-[#090A0F]'
                    : 'border-white/[0.09] bg-[#0B0D13]/76 text-[#9BA1B0] hover:border-white/25 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Master-Detail Split: Full visible data list + sticky inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT MASTER DATA LIST */}
        <div
          data-scroll-list="orders-stock-list"
          className="lg:col-span-7 space-y-2.5"
        >
          {effectiveMode === 'stock' ? (
            filteredStock.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#0B0D13]/76 p-8 text-center">
                <p className="text-sm font-medium text-[#F4F4F6]">
                  No hay insumos en esta categoría de stock.
                </p>
                <button
                  type="button"
                  onClick={() => onChangeStockQuickFilter('ALL')}
                  className="mt-3 text-xs font-medium text-[#A1A7B5] underline underline-offset-4 hover:text-white"
                >
                  Mostrar todo el inventario
                </button>
              </div>
            ) : (
              filteredStock.map((item) => {
                const isSelected = activeMaterial?.material.id === item.material.id;
                const style = HEALTH_STYLE[item.health];
                const barPercent = Math.min(
                  100,
                  Math.max(
                    item.availableStock > 0 ? 4 : 0,
                    Math.round((item.availableStock / Math.max(1, item.rop * 1.4)) * 100)
                  )
                );
                const ropMarkerPercent = Math.min(92, Math.round((1 / 1.4) * 100));

                return (
                  <button
                    key={item.material.id}
                    type="button"
                    onClick={() => onSelectEntity(item.material.id)}
                    className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                      isSelected
                        ? 'border-white/35 bg-[#121520]/95'
                        : 'border-white/[0.08] bg-[#0B0D13]/76 hover:border-white/20 hover:bg-[#10131D]/92'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono text-[11px] font-medium text-[#8F96A6]">
                            {item.material.code}
                          </span>
                          <span className="text-white/20">·</span>
                          <span className={`font-semibold ${style.text}`}>{style.label}</span>
                        </div>
                        <h3 className="mt-1 text-sm font-semibold text-[#F4F4F6] truncate">
                          {item.material.name}
                        </h3>
                      </div>

                      <div className="text-right shrink-0">
                        <p className="font-mono text-base font-semibold tabular-nums text-white">
                          {item.availableStock.toLocaleString('es-PE')}{' '}
                          <span className="text-xs font-normal text-[#8F96A6]">
                            {item.material.unit}
                          </span>
                        </p>
                        <p className="text-[11px] text-[#767D8F] tabular-nums">
                          ROP {item.rop.toLocaleString('es-PE')} {item.material.unit}
                        </p>
                      </div>
                    </div>

                    {/* Visual Proportional Stock Gauge vs Reorder Point */}
                    <div className="mt-3">
                      <div className="relative h-1.5 w-full rounded-full bg-white/[0.08] overflow-visible">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${style.bar}`}
                          style={{ width: `${barPercent}%` }}
                        />
                        <div
                          title={`Punto de reposición (ROP): ${item.rop} ${item.material.unit}`}
                          className="absolute -top-0.5 h-2.5 w-0.5 bg-white/75"
                          style={{ left: `${ropMarkerPercent}%` }}
                        />
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#9BA1B0] tabular-nums">
                        <span>
                          Cobertura:{' '}
                          <strong className="font-semibold text-[#F4F4F6]">
                            {item.daysOfCover} días
                          </strong>
                        </span>
                        <div className="flex items-center gap-3">
                          {item.reservedStock > 0 && (
                            <span>
                              Reservado: {item.reservedStock} {item.material.unit}
                            </span>
                          )}
                          {item.quarantinedStock > 0 && (
                            <span className="text-[#FBBF24] font-medium">
                              Cuarentena: {item.quarantinedStock} {item.material.unit}
                            </span>
                          )}
                          {item.blockedStock > 0 && (
                            <span className="text-[#F87171] font-medium">
                              Bloqueado: {item.blockedStock} {item.material.unit}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })
            )
          ) : (
            state.orders.map((order) => {
              const isSelected = activeOrder?.id === order.id;
              const st = formatOrderStatus(order.status);
              const firstLine = order.lines[0];
              const product = state.products.find((p) => p.id === firstLine?.productId);
              const totalUnits = order.lines.reduce((sum, l) => sum + l.quantity, 0);
              const totalAmount = order.lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);

              return (
                <button
                  key={order.id}
                  type="button"
                  onClick={() => onSelectEntity(order.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-white/35 bg-[#121520]/95'
                      : 'border-white/[0.08] bg-[#0B0D13]/76 hover:border-white/20 hover:bg-[#10131D]/92'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-white">{order.id}</span>
                        <span className="text-white/20">·</span>
                        <span className={`font-semibold ${st.text}`}>{st.label}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-[#F4F4F6] truncate">
                        {order.supermarketName}
                      </h3>
                      <p className="mt-0.5 text-xs text-[#9BA1B0] truncate">
                        {product?.name ?? firstLine?.sku} · {order.destinationDC}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold tabular-nums text-white">
                        {totalUnits.toLocaleString('es-PE')} und
                      </p>
                      <p className="text-[11px] font-mono text-[#8F96A6] tabular-nums">
                        S/ {totalAmount.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.07] pt-2 text-[11px] text-[#9BA1B0]">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="h-3.5 w-3.5 text-[#767D8F]" aria-hidden="true" />
                      Entrega requerida: <strong className="text-[#F4F4F6]">{order.requiredDate}</strong>
                    </span>
                    <span className="font-medium text-[#D4D8E2]">
                      Prioridad {order.priority.toLowerCase()}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* RIGHT STICKY DETAIL INSPECTOR */}
        <aside className="lg:col-span-5 lg:sticky lg:top-[var(--workspace-sticky-top,206px)] lg:max-h-[calc(100vh-var(--workspace-sticky-top,206px)-1.25rem)] lg:overflow-y-auto rounded-xl border border-white/[0.09] bg-[#0B0D13]/82 p-4 sm:p-5">
          {effectiveMode === 'stock' && activeMaterial ? (
            <div className="space-y-4">
              <div className="border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono text-[#8F96A6]">
                    {activeMaterial.material.id} · {activeMaterial.material.code}
                  </span>
                  <span className={`font-semibold ${HEALTH_STYLE[activeMaterial.health].text}`}>
                    {HEALTH_STYLE[activeMaterial.health].label}
                  </span>
                </div>
                <h2 className="mt-1 text-base font-semibold text-white">
                  {activeMaterial.material.name}
                </h2>
                <p className="mt-1 text-xs text-[#9BA1B0] tabular-nums">
                  Demanda {activeMaterial.material.avgDailyDemand} {activeMaterial.material.unit}/día · Lead time{' '}
                  {activeMaterial.material.leadTimeDays}d · Seguridad {activeMaterial.material.safetyStock}{' '}
                  {activeMaterial.material.unit}
                </p>
              </div>

              {/* Numeric Breakdown Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <p className="text-[11px] text-[#9BA1B0]">Libre disponible</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                    {activeMaterial.availableStock} {activeMaterial.material.unit}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <p className="text-[11px] text-[#9BA1B0]">Punto ROP</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                    {activeMaterial.rop} {activeMaterial.material.unit}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-2.5">
                  <p className="text-[11px] text-[#9BA1B0]">En cuarentena</p>
                  <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#FBBF24]">
                    {activeMaterial.quarantinedStock} {activeMaterial.material.unit}
                  </p>
                </div>
              </div>

              {/* Active Lots (FEFO ordered) */}
              <div>
                <h3 className="text-xs font-semibold text-[#A1A7B5]">
                  Lotes en almacén ({activeMaterialLots.length})
                </h3>
                <div className="mt-2 space-y-2">
                  {activeMaterialLots.map((lot) => (
                    <div
                      key={lot.id}
                      className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#07080D]/80 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-mono font-medium text-[#F4F4F6]">{lot.id}</p>
                        <p className="text-[11px] text-[#767D8F]">
                          {lot.location} · Vence {lot.expiryDate}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-semibold tabular-nums text-white">
                          {lot.quantity} {activeMaterial.material.unit}
                        </p>
                        <p
                          className={`text-[11px] font-medium ${
                            lot.status === 'LIBERADO'
                              ? 'text-[#34D399]'
                              : lot.status === 'CUARENTENA'
                                ? 'text-[#FBBF24]'
                                : 'text-[#F87171]'
                          }`}
                        >
                          {lot.status}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recommended Supplier for Replenishment */}
              <div>
                <h3 className="text-xs font-semibold text-[#A1A7B5]">
                  Mejor proveedor homologado (Scoring)
                </h3>
                {activeMaterialCandidates.slice(0, 2).map((cand, idx) => (
                  <div
                    key={cand.supplier.id}
                    className="mt-2 flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#07080D]/80 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-[#F4F4F6] truncate">
                        {idx === 0 && cand.eligible ? '★ ' : ''}
                        {cand.supplier.name}
                      </p>
                      <p className="text-[11px] text-[#767D8F] tabular-nums">
                        S/ {cand.offer.unitPrice.toFixed(2)}/{activeMaterial.material.unit} · Entrega{' '}
                        {cand.offer.leadTimeDays}d
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                        cand.eligible ? 'text-[#34D399]' : 'text-[#F87171]'
                      }`}
                    >
                      {cand.eligible ? `${cand.score.toFixed(1)} pts` : 'Excluido'}
                    </span>
                  </div>
                ))}
              </div>

              {/* 1-Click Direct Restock Action */}
              <div className="rounded-lg border border-white/[0.09] bg-white/[0.03] p-3">
                <p className="text-xs font-semibold text-white">
                  Recepcionar lote de reposición rápida
                </p>
                <p className="mt-0.5 text-[11px] text-[#9BA1B0]">
                  Ingresa mercadería en cuarentena para inspección QA y recuperación de stock.
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <input
                    type="number"
                    min={10}
                    step={50}
                    aria-label="Cantidad a recepcionar"
                    value={restockQty}
                    onChange={(e) => setRestockQty(e.target.value)}
                    className="w-24 rounded-lg border border-white/[0.12] bg-[#07080C] px-2.5 py-2 font-mono text-xs text-white focus:border-white/40 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleQuickRestock}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-3 py-2 text-xs font-semibold text-[#090A0F] transition-colors hover:bg-white"
                  >
                    <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    Ingresar lote ({activeMaterial.material.unit})
                  </button>
                </div>
              </div>
            </div>
          ) : effectiveMode === 'orders' && activeOrder ? (
            <div className="space-y-4">
              <div className="border-b border-white/[0.08] pb-3.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-white">
                    {activeOrder.id} · v{activeOrder.version}
                  </span>
                  <span className={`font-semibold ${formatOrderStatus(activeOrder.status).text}`}>
                    {formatOrderStatus(activeOrder.status).label}
                  </span>
                </div>
                <h2 className="mt-1 text-base font-semibold text-white">
                  {activeOrder.supermarketName}
                </h2>
                <p className="mt-1 text-xs text-[#9BA1B0]">
                  {activeOrder.destinationDC} · Entrega requerida {activeOrder.requiredDate}
                </p>
                {activeOrder.notes && (
                  <p className="mt-1.5 text-xs text-[#767D8F]">{activeOrder.notes}</p>
                )}
              </div>

              {/* MRP Explosion Visual Bars */}
              <div>
                <h3 className="text-xs font-semibold text-[#A1A7B5]">
                  Verificación de materiales (MRP)
                </h3>
                <div className="mt-2 space-y-2">
                  {activeOrderMrp.map((row) => {
                    const hasDeficit = row.netRequirement > 0;
                    const ratio = Math.min(
                      100,
                      Math.round((row.availableStock / Math.max(1, row.grossDemand)) * 100)
                    );
                    return (
                      <div
                        key={row.materialId}
                        className="rounded-lg border border-white/[0.07] bg-[#07080D]/80 p-3"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium text-[#F4F4F6] truncate">
                            {row.materialName}
                          </span>
                          <span
                            className={`font-mono font-semibold tabular-nums shrink-0 ${
                              hasDeficit ? 'text-[#F87171]' : 'text-[#34D399]'
                            }`}
                          >
                            {hasDeficit ? `Déficit ${row.netRequirement} ${row.unit}` : 'Cubierto'}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${hasDeficit ? 'bg-[#EF4444]' : 'bg-[#10B981]'}`}
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                        <div className="mt-1.5 flex justify-between text-[11px] font-mono text-[#8F96A6] tabular-nums">
                          <span>
                            Libre: {row.availableStock} {row.unit}
                          </span>
                          <span>
                            Requerido: {row.grossDemand} {row.unit}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {activeOrder.proposedDate && (
                <div className="rounded-lg border border-[#FBBF24]/30 bg-[#1F170B]/90 p-3 text-xs">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-[#FBBF24] shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-[#FDE68A]">
                        Fecha propuesta alternativa: {activeOrder.proposedDate}
                      </p>
                      <p className="mt-0.5 text-[#FCD34D]/80">
                        Detectado déficit de insumos o saturación de línea para la fecha original.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Direct Order Actions */}
              <div className="flex flex-wrap gap-2 pt-1">
                {(activeOrder.status === 'RECIBIDA' || activeOrder.status === 'VALIDADA') && (
                  <button
                    type="button"
                    onClick={() => onRunMrp(activeOrder.id)}
                    className="flex-1 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-4 py-2.5 text-xs font-semibold text-[#090A0F] transition-colors hover:bg-white"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Ejecutar MRP y reservar stock
                  </button>
                )}

                {activeOrder.proposedDate && (
                  <button
                    type="button"
                    onClick={() => onAcceptProposedDate(activeOrder.id)}
                    className="flex-1 inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-white/25 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:bg-white/[0.10]"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Aceptar fecha {activeOrder.proposedDate}
                  </button>
                )}

                {activeOrder.status !== 'RECIBIDA' &&
                  activeOrder.status !== 'VALIDADA' &&
                  !activeOrder.proposedDate && (
                    <div className="w-full rounded-lg border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5 text-xs text-[#9BA1B0] flex items-center gap-2">
                      {activeOrder.status === 'BLOQUEADA' ? (
                        <ShieldAlert className="h-4 w-4 text-[#F87171] shrink-0" aria-hidden="true" />
                      ) : (
                        <Package className="h-4 w-4 text-[#34D399] shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        Estado actual:{' '}
                        <strong className="text-white">{activeOrder.status.replace(/_/g, ' ')}</strong>
                        {activeOrder.productionOrderIds.length > 0 &&
                          ` · Planta ${activeOrder.productionOrderIds.join(', ')}`}
                      </span>
                      <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-[#767D8F]" aria-hidden="true" />
                    </div>
                  )}
              </div>
            </div>
          ) : null}
        </aside>
      </div>
    </div>
  );
};
