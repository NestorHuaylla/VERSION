import React, { useEffect, useMemo, useState } from 'react';
import { Truck, Send } from 'lucide-react';
import type { AppState } from '../engine/types';
import {
  EditorialHeader,
  getLotTone,
  metalabGhostButtonClass,
  metalabInputClass,
  metalabPrimaryButtonClass,
  metalabSelectClass,
  StatusText,
} from './ui';

interface ShippingViewProps {
  state: AppState;
  onCreateASN: (payload: {
    orderId: string;
    dispatchedQty: number;
    palletsCount: number;
    carrier: string;
    partialAuthorized: boolean;
    partialReason?: string;
  }) => void;
  onAdvanceDispatch: (asnId: string) => void;
}

export function ShippingView({ state, onCreateASN, onAdvanceDispatch }: ShippingViewProps) {
  // Include orders that have a finishedLot (released OR quarantined/blocked so user can test T07 gate!)
  const dispatchCandidates = useMemo(
    () =>
      state.orders.filter(
        (o) =>
          o.finishedLotId &&
          !['ASN_ENVIADO', 'DESPACHADA', 'CERRADA'].includes(o.status)
      ),
    [state.orders]
  );

  const [selectedOrderId, setSelectedOrderId] = useState(dispatchCandidates[0]?.id ?? '');
  const activeOrder =
    dispatchCandidates.find((o) => o.id === selectedOrderId) ?? dispatchCandidates[0];
  const orderedQty = activeOrder ? activeOrder.lines.reduce((s, l) => s + l.quantity, 0) : 0;
  const finishedLot = activeOrder
    ? state.finishedLots.find((fl) => fl.id === activeOrder.finishedLotId)
    : undefined;

  const [dispatchedQty, setDispatchedQty] = useState<number>(orderedQty || 600);
  const [palletsCount, setPalletsCount] = useState<number>(4);
  const [carrier, setCarrier] = useState('TransSur Logística Refrigerada S.A.C.');
  const [partialAuthorized, setPartialAuthorized] = useState(false);
  const [partialReason, setPartialReason] = useState('');

  // Preserve stale-quantity sync when activeOrder shifts after submitting an ASN
  useEffect(() => {
    if (activeOrder) {
      setDispatchedQty(orderedQty);
      setPartialAuthorized(false);
      setPartialReason('');
    }
  }, [activeOrder?.id, orderedQty]);

  const handleSelectOrder = (nextId: string) => {
    setSelectedOrderId(nextId);
    const ord = dispatchCandidates.find((o) => o.id === nextId);
    if (ord) {
      setDispatchedQty(ord.lines.reduce((s, l) => s + l.quantity, 0));
      setPartialAuthorized(false);
      setPartialReason('');
    }
  };

  const handleSubmitASN = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrder) return;
    onCreateASN({
      orderId: activeOrder.id,
      dispatchedQty: Number(dispatchedQty),
      palletsCount: Number(palletsCount),
      carrier,
      partialAuthorized,
      partialReason,
    });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pt-20 pb-20 space-y-12">
      <EditorialHeader
        eyebrow="07 / DESPACHO GS1 & AVISOS ASN"
        titleLine1="Despacho"
        titleLine2="& SSCC"
        subtitle="Paletización con códigos GS1 SSCC de 18 dígitos (RF-15), compuerta de bloqueo por calidad pendiente (T07) y validación de cantidades ASN (RF-16, T08)."
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
        {/* Prepare ASN Form */}
        <section className="xl:col-span-5 rounded-2xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] backdrop-blur-md p-6 space-y-5">
          <div className="border-b border-black/10 dark:border-white/10 pb-4">
            <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
              EDI / GS1-18 · T07 / T08
            </p>
            <h2 className="font-editorial text-2xl font-light text-neutral-950 dark:text-white mt-1">
              Preparar carga y transmitir ASN
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Solo lotes con estado LIBERADO en Calidad pueden generar ASN. Cantidades superiores a la OCS son bloqueadas.
            </p>
          </div>

          {dispatchCandidates.length === 0 ? (
            <p className="text-sm text-neutral-500 dark:text-neutral-400 py-4">
              No hay órdenes con lote terminado pendiente de ASN. Complete una OP y libérela en Calidad.
            </p>
          ) : (
            <form onSubmit={handleSubmitASN} className="space-y-4">
              <div>
                <label
                  htmlFor="asn-order"
                  className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5"
                >
                  Orden con producto terminado
                </label>
                <select
                  id="asn-order"
                  value={activeOrder?.id ?? ''}
                  onChange={(e) => handleSelectOrder(e.target.value)}
                  className={`w-full ${metalabSelectClass}`}
                >
                  {dispatchCandidates.map((ord) => {
                    const lot = state.finishedLots.find((fl) => fl.id === ord.finishedLotId);
                    return (
                      <option key={ord.id} value={ord.id}>
                        {ord.id} — {ord.supermarketName} (Lote {ord.finishedLotId} · {lot?.status})
                      </option>
                    );
                  })}
                </select>
              </div>

              {activeOrder && finishedLot && (
                <div className="rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.03] dark:bg-white/[0.04] p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500 dark:text-neutral-400">
                      Estado de Calidad del lote {finishedLot.id}:
                    </span>
                    <StatusText status={finishedLot.status} tone={getLotTone(finishedLot.status)} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500 dark:text-neutral-400">
                      Cantidad solicitada en OCS:
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-neutral-950 dark:text-white">
                      {orderedQty} und
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-neutral-500 dark:text-neutral-400">Destino:</span>
                    <span className="text-neutral-900 dark:text-neutral-200 text-right">
                      {activeOrder.destinationDC}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="asn-qty"
                    className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5"
                  >
                    Cantidad a despachar
                  </label>
                  <input
                    id="asn-qty"
                    type="number"
                    min={1}
                    required
                    value={dispatchedQty}
                    onChange={(e) => setDispatchedQty(Number(e.target.value))}
                    className={`${metalabInputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="asn-pallets"
                    className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5"
                  >
                    Número de pallets (SSCC)
                  </label>
                  <input
                    id="asn-pallets"
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={palletsCount}
                    onChange={(e) => setPalletsCount(Number(e.target.value))}
                    className={`${metalabInputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="asn-carrier"
                  className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5"
                >
                  Transportista asignado
                </label>
                <input
                  id="asn-carrier"
                  type="text"
                  required
                  value={carrier}
                  onChange={(e) => setCarrier(e.target.value)}
                  className={metalabInputClass}
                />
              </div>

              {dispatchedQty < orderedQty && (
                <div className="space-y-2.5 border-t border-black/10 dark:border-white/10 pt-4">
                  <label className="flex items-center gap-2.5 text-xs text-neutral-800 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={partialAuthorized}
                      onChange={(e) => setPartialAuthorized(e.target.checked)}
                      className="rounded border-neutral-400 dark:border-neutral-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    Entrega parcial autorizada por el comprador (T08)
                  </label>
                  <input
                    type="text"
                    value={partialReason}
                    onChange={(e) => setPartialReason(e.target.value)}
                    placeholder="Motivo y referencia de autorización parcial..."
                    aria-label="Motivo de entrega parcial"
                    className={metalabInputClass}
                  />
                </div>
              )}

              <button type="submit" className={`w-full ${metalabPrimaryButtonClass}`}>
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                Generar SSCC y Transmitir ASN
              </button>
            </form>
          )}
        </section>

        {/* Transmitted ASNs & GS1 SSCC Registry */}
        <section className="xl:col-span-7 space-y-4">
          <div className="border-b border-black/10 dark:border-white/12 pb-4">
            <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
              Avisos anticipados de envío (ASN) y códigos SSCC
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Vínculo trazable con la orden original, lote terminado y etiquetas GS1 SSCC (18 dígitos con dígito verificador).
            </p>
          </div>

          {state.dispatches.length === 0 ? (
            <div className="py-12 text-sm text-neutral-500 dark:text-neutral-400">
              Aún no se han transmitido ASN. Seleccione la orden{' '}
              <span className="font-mono text-neutral-950 dark:text-white">OCS-2026-102</span> (lote liberado) para generar el primer aviso de despacho.
            </div>
          ) : (
            <div className="divide-y divide-black/10 dark:divide-white/10">
              {state.dispatches.map((asn) => (
                <article key={asn.id} className="py-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                          {asn.id}
                        </span>
                        <span className="text-neutral-400" aria-hidden="true">·</span>
                        <span className="font-mono text-indigo-600 dark:text-indigo-400">
                          OCS {asn.orderId}
                        </span>
                        <span className="text-neutral-400" aria-hidden="true">·</span>
                        <span className="font-mono text-neutral-500 dark:text-neutral-400">
                          Lote {asn.finishedLotId}
                        </span>
                      </div>
                      <p className="font-editorial text-2xl font-light text-neutral-950 dark:text-white mt-1.5">
                        {asn.carrier} → {asn.destinationDC}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono mt-1">
                        Despachado: {asn.dispatchedQty} / {asn.orderedQty} und · Fecha {asn.dispatchDate}
                        {asn.partialAuthorized ? ` · Parcial autorizada (${asn.partialReason})` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <StatusText
                        status={asn.status}
                        tone={asn.status === 'ENTREGADO' ? 'emerald' : 'indigo'}
                      />
                      {asn.status !== 'ENTREGADO' && (
                        <button
                          type="button"
                          onClick={() => onAdvanceDispatch(asn.id)}
                          className={metalabGhostButtonClass}
                        >
                          <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                          {asn.status === 'ASN_ENVIADO' ? 'Confirmar Salida' : 'Cerrar Entrega'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* SSCC Pallets Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                    {asn.logisticUnits.map((unit) => (
                      <div
                        key={unit.sscc}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.03] text-xs font-mono"
                      >
                        <span className="text-neutral-500 dark:text-neutral-400">
                          Pallet #{unit.palletNumber} ·{' '}
                          <span className="text-neutral-950 dark:text-white font-medium">
                            {unit.sscc}
                          </span>
                        </span>
                        <span className="text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {unit.units} und
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
