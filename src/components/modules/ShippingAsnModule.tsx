import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  Lock,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import type { AppState } from '../../engine/types';
import { generateGS1SSCC } from '../../engine/algorithms';
import {
  canRolePerform,
  encodeSsccBarcodeBars,
  getRbacDenialMessage,
  triggerCsvDownload,
} from '../../services/apiService';

interface ShippingAsnModuleProps {
  state: AppState;
  highlightEntityId?: string;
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

export function ShippingAsnModule({
  state,
  highlightEntityId,
  onCreateASN,
  onAdvanceDispatch,
}: ShippingAsnModuleProps) {
  const defaultOrder =
    state.orders.find((o) => o.status === 'LISTA_PARA_DESPACHO') ??
    state.orders.find((o) => o.finishedLotId) ??
    state.orders[0];

  const [selectedOrderId, setSelectedOrderId] = useState<string>(defaultOrder?.id ?? '');
  const [dispatchedQty, setDispatchedQty] = useState<number>(
    defaultOrder?.lines.reduce((s, l) => s + l.quantity, 0) ?? 600
  );
  const [palletsCount, setPalletsCount] = useState<number>(3);
  const [carrier, setCarrier] = useState<string>('Transportes Frío Andino S.A.C.');
  const [partialAuthorized, setPartialAuthorized] = useState<boolean>(false);
  const [partialReason, setPartialReason] = useState<string>('');

  useEffect(() => {
    if (highlightEntityId) {
      const hit = state.orders.find((o) => o.id === highlightEntityId);
      if (hit) {
        setSelectedOrderId(hit.id);
        setDispatchedQty(hit.lines.reduce((s, l) => s + l.quantity, 0));
      }
    }
  }, [highlightEntityId, state.orders]);

  const selectedOrder =
    state.orders.find((o) => o.id === selectedOrderId) ?? state.orders[0];

  const orderedQty = selectedOrder
    ? selectedOrder.lines.reduce((s, l) => s + l.quantity, 0)
    : 0;
  const finishedLot = selectedOrder
    ? state.finishedLots.find((fl) => fl.id === selectedOrder.finishedLotId)
    : undefined;
  const product = selectedOrder
    ? state.products.find((p) => p.id === selectedOrder.lines[0]?.productId)
    : undefined;

  const isQaUnlocked = finishedLot?.status === 'LIBERADO';
  const canShipRole = canRolePerform(state.activeRole, 'TRANSMIT_ASN');
  const alreadyHasAsn = Boolean(selectedOrder?.asnId);

  // Live preview SSCC-18 (uses sent ASN's first SSCC if already dispatched, else deterministic preview)
  const existingAsn = state.dispatches.find((d) => d.orderId === selectedOrder?.id);
  const previewSscc = useMemo(
    () =>
      existingAsn?.logisticUnits[0]?.sscc ??
      generateGS1SSCC(10000 + state.dispatches.length * 100 + 1),
    [existingAsn, state.dispatches.length]
  );

  const barcode = useMemo(() => encodeSsccBarcodeBars(previewSscc), [previewSscc]);

  const ediJsonPreview = useMemo(() => {
    if (!selectedOrder) return '{}';
    const pallets = Math.max(1, Math.min(20, Math.floor(palletsCount || 1)));
    const payload = {
      documentType: 'GS1_DESADV_ASN',
      asnId: existingAsn?.id ?? `ASN-2026-${String(701 + state.dispatches.length).padStart(3, '0')}`,
      timestamp: `${state.currentDate}T16:00:00Z`,
      orderId: selectedOrder.id,
      supermarket: selectedOrder.supermarketName,
      destinationDC: selectedOrder.destinationDC,
      carrier,
      qualityGate: {
        finishedLotId: finishedLot?.id ?? 'PENDIENTE',
        qaStatus: finishedLot?.status ?? 'SIN_LOTE',
        unlocked: isQaUnlocked,
      },
      lineItem: {
        sku: product?.sku ?? 'N/A',
        gtin: product?.gtin ?? 'N/A',
        orderedQty,
        dispatchedQty,
        partialAuthorized,
      },
      logisticUnits: existingAsn
        ? existingAsn.logisticUnits
        : Array.from({ length: Math.min(3, pallets) }, (_, idx) => ({
            palletNumber: idx + 1,
            sscc18: generateGS1SSCC(10000 + state.dispatches.length * 100 + idx + 1),
          })),
    };
    return JSON.stringify(payload, null, 2);
  }, [
    selectedOrder,
    existingAsn,
    state.dispatches.length,
    state.currentDate,
    carrier,
    finishedLot,
    isQaUnlocked,
    product,
    orderedQty,
    dispatchedQty,
    partialAuthorized,
    palletsCount,
  ]);

  const handleSelectOrder = (id: string) => {
    setSelectedOrderId(id);
    const ord = state.orders.find((o) => o.id === id);
    if (ord) {
      setDispatchedQty(ord.lines.reduce((s, l) => s + l.quantity, 0));
    }
  };

  const handleSubmitAsn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    onCreateASN({
      orderId: selectedOrder.id,
      dispatchedQty: Number(dispatchedQty) || 0,
      palletsCount: Number(palletsCount) || 1,
      carrier,
      partialAuthorized,
      partialReason,
    });
  };

  const handleExportCsv = () => {
    triggerCsvDownload(
      `reporte_despachos_asn_${state.currentDate}.csv`,
      ['ASN_ID', 'OCS_ID', 'Lote_PT', 'Destino', 'Transportista', 'Ordenado', 'Despachado', 'SSCC_18_Principal', 'Estado'],
      state.dispatches.length > 0
        ? state.dispatches.map((d) => [
            d.id,
            d.orderId,
            d.finishedLotId,
            d.destinationDC,
            d.carrier,
            d.orderedQty,
            d.dispatchedQty,
            d.logisticUnits[0]?.sscc ?? '',
            d.status,
          ])
        : state.orders.map((o) => [
            o.asnId ?? 'PENDIENTE',
            o.id,
            o.finishedLotId ?? 'SIN_LOTE',
            o.destinationDC,
            carrier,
            o.lines.reduce((s, l) => s + l.quantity, 0),
            0,
            'PENDIENTE',
            o.status,
          ])
    );
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-mono text-[11px] text-[#A1A1AA] tracking-wider">
            05 // CONSOLIDACIÓN DE PALLETS · CANDADO QA · GS1 SSCC-18 & EDI ASN
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.04em] text-white mt-1">
            Despacho & ASN
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-3xl">
            Validación estricta de cantidades contra OCS, candado físico de Calidad (impide emitir ASN si el Producto Terminado no está liberado), generación de etiqueta logística GS1 SSCC-18 en SVG y exportación CSV.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/15 bg-[#0D0D11] hover:border-white/35 text-xs font-mono text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          <span>Exportar reporte CSV</span>
        </button>
      </div>

      {/* Main Split: Consolidation & Quality Lock (left) + GS1 SSCC-18 SVG Label & JSON/EDI (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Consolidation Form + Physical Quality Padlock */}
        <section className="xl:col-span-6 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-6">
          <div className="space-y-2">
            <label className="block font-mono text-[10px] text-[#A1A1AA]">
              SELECCIONAR ORDEN OCS PARA DESPACHO
            </label>
            <select
              aria-label="Seleccionar orden OCS para despacho"
              value={selectedOrder?.id ?? ''}
              onChange={(e) => handleSelectOrder(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#060608] border border-white/15 text-white font-mono text-xs focus:outline-none focus:border-white/40"
            >
              {state.orders.map((o) => {
                const fl = state.finishedLots.find((f) => f.id === o.finishedLotId);
                return (
                  <option key={o.id} value={o.id} className="bg-[#0D0D11]">
                    {o.id} — {o.supermarketName} · Lote PT: {fl ? `${fl.id} (${fl.status})` : 'NO PRODUCIDO'}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Physical Quality Lock Banner (Candado de Calidad) */}
          <div
            data-testid="quality-padlock-banner"
            className={`rounded-xl border p-4 flex items-start gap-3 ${
              isQaUnlocked
                ? 'bg-[#10B981]/10 border-[#10B981]/40 text-white'
                : 'bg-[#EF4444]/10 border-[#EF4444]/45 text-white'
            }`}
          >
            {isQaUnlocked ? (
              <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Lock className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1 text-xs">
              <div className="font-mono font-semibold">
                {isQaUnlocked
                  ? `CANDADO DE CALIDAD LIBERADO · LOTE ${finishedLot?.id}`
                  : `CANDADO DE CALIDAD ACTIVO · DESPACHO BLOQUEADO (T07)`}
              </div>
              <p className="text-[#A1A1AA] leading-relaxed">
                {isQaUnlocked
                  ? `El producto terminado ${finishedLot?.id} cuenta con liberación ISO 22000 y puede consolidarse en pallets SSCC-18.`
                  : `El botón de generar ASN está físicamente bloqueado porque el lote PT (${finishedLot?.id ?? 'aún no completado'}) se encuentra en estado ${finishedLot?.status ?? 'PENDIENTE'}. Debe ser liberado en 04 Calidad QA.`}
              </p>
            </div>
          </div>

          {/* Pallet Consolidation Form */}
          <form onSubmit={handleSubmitAsn} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-3.5 rounded-xl bg-[#060608] border border-white/10">
                <div className="font-mono text-[10px] text-[#A1A1AA]">CANT. ORDENADA OCS</div>
                <div className="font-mono text-lg font-semibold text-white tabular-nums mt-1">
                  {orderedQty} und
                </div>
              </div>

              <label className="space-y-1 text-xs">
                <span className="font-mono text-[10px] text-[#A1A1AA]">CANT. A DESPACHAR</span>
                <input
                  type="number"
                  min={1}
                  value={dispatchedQty}
                  onChange={(e) => setDispatchedQty(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#060608] border border-white/15 text-white font-mono text-sm tabular-nums focus:outline-none focus:border-white/40"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-mono text-[10px] text-[#A1A1AA]">PALLETS GS1</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={palletsCount}
                  onChange={(e) => setPalletsCount(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#060608] border border-white/15 text-white font-mono text-sm tabular-nums focus:outline-none focus:border-white/40"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-mono text-[10px] text-[#A1A1AA]">TRANSPORTISTA ASIGNADO</span>
              <input
                type="text"
                required
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#060608] border border-white/15 text-white text-xs focus:outline-none focus:border-white/40"
              />
            </label>

            {dispatchedQty < orderedQty && (
              <div className="p-3.5 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/35 space-y-2.5">
                <label className="flex items-center gap-2 text-xs text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={partialAuthorized}
                    onChange={(e) => setPartialAuthorized(e.target.checked)}
                    className="rounded border-white/30 bg-[#060608]"
                  />
                  <span>Autorizar entrega parcial con motivo obligatorio (T08)</span>
                </label>
                {partialAuthorized && (
                  <input
                    type="text"
                    placeholder="Motivo de autorización de entrega parcial..."
                    value={partialReason}
                    onChange={(e) => setPartialReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-xs text-white"
                  />
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={!isQaUnlocked || !canShipRole || alreadyHasAsn}
              title={
                !isQaUnlocked
                  ? 'Bloqueado por Candado de Calidad (T07)'
                  : !canShipRole
                    ? getRbacDenialMessage('TRANSMIT_ASN')
                    : alreadyHasAsn
                      ? 'Esta OCS ya tiene un ASN transmitido'
                      : undefined
              }
              className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-xs font-mono font-semibold transition-all ${
                !isQaUnlocked || !canShipRole || alreadyHasAsn
                  ? 'bg-white/10 text-[#A1A1AA] border border-white/10 cursor-not-allowed'
                  : 'bg-white text-[#060608] hover:bg-white/90'
              }`}
            >
              {!isQaUnlocked || !canShipRole ? (
                <Lock className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Truck className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {alreadyHasAsn
                  ? `ASN YA TRANSMITIDO (${selectedOrder?.asnId})`
                  : !isQaUnlocked
                    ? 'ASN BLOQUEADO POR CALIDAD QA'
                    : 'GENERAR SSCC-18 Y TRANSMITIR ASN'}
              </span>
            </button>
          </form>

          {/* Dispatched ASN List */}
          {state.dispatches.length > 0 && (
            <div className="pt-4 border-t border-white/10 space-y-3">
              <div className="font-mono text-[10px] text-[#A1A1AA]">
                DESPACHOS ASN EMITIDOS ({state.dispatches.length})
              </div>
              {state.dispatches.map((asn) => (
                <div
                  key={asn.id}
                  className="rounded-xl bg-[#060608] border border-white/10 p-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-white font-semibold">
                      {asn.id} · {asn.orderId}
                    </div>
                    <div className="font-mono text-[11px] text-[#A1A1AA] tabular-nums mt-0.5">
                      {asn.dispatchedQty}/{asn.orderedQty} und · {asn.logisticUnits.length} pallets ·{' '}
                      <span className="text-[#10B981]">{asn.status}</span>
                    </div>
                  </div>
                  {asn.status !== 'ENTREGADO' && (
                    <button
                      type="button"
                      onClick={() => onAdvanceDispatch(asn.id)}
                      disabled={!canShipRole}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-[#10B981]/40 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20 disabled:opacity-35 text-[11px] font-mono whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {asn.status === 'ASN_ENVIADO' ? 'Marcar Despachado' : 'Confirmar Entrega'}
                      </span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: GS1 / SSCC-18 SVG Logistic Label + EDI/JSON Preview */}
        <section className="xl:col-span-6 space-y-6">
          {/* Printable-grade High-Contrast GS1 SSCC-18 Industrial Label */}
          <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Etiqueta Logística GS1 / SSCC-18 (SVG Vectorial)
              </h2>
              <span className="font-mono text-[10px] text-[#A1A1AA]">
                AI (00) · MOD-10 VERIFICADO
              </span>
            </div>

            <div className="rounded-xl bg-white text-[#060608] p-5 space-y-4 shadow-xl">
              <div className="flex items-start justify-between border-b-2 border-[#060608] pb-3 gap-4">
                <div>
                  <div className="font-mono text-[10px] font-bold tracking-wider">
                    SCM // CONTROL TOWER · GS1 LOGISTIC LABEL
                  </div>
                  <div className="text-base font-bold leading-tight mt-0.5">
                    {selectedOrder?.supermarketName ?? 'Supermercado Destino'}
                  </div>
                  <div className="text-xs text-neutral-700">
                    {selectedOrder?.destinationDC}
                  </div>
                </div>
                <div className="text-right font-mono text-xs">
                  <div className="font-bold">{selectedOrder?.id}</div>
                  <div className="text-[11px]">LOTE: {finishedLot?.id ?? 'PENDIENTE'}</div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 border-b border-neutral-300 pb-3 font-mono text-[11px] tabular-nums">
                <div>
                  <div className="text-[9px] text-neutral-500">GTIN-13 (01)</div>
                  <div className="font-bold">{product?.gtin ?? '7750123000000'}</div>
                </div>
                <div>
                  <div className="text-[9px] text-neutral-500">CANTIDAD (37)</div>
                  <div className="font-bold">{dispatchedQty} UND</div>
                </div>
                <div>
                  <div className="text-[9px] text-neutral-500">CADUCIDAD (17)</div>
                  <div className="font-bold">{finishedLot?.expiryDate ?? '—'}</div>
                </div>
              </div>

              {/* Real Deterministic SVG GS1-128 Barcode */}
              <div className="pt-1 text-center space-y-2">
                <svg
                  viewBox={`0 0 ${barcode.totalWidth} 76`}
                  className="w-full h-20"
                  preserveAspectRatio="none"
                  role="img"
                  aria-label={`Código de barras GS1 SSCC-18 ${previewSscc}`}
                >
                  <rect x="0" y="0" width={barcode.totalWidth} height="76" fill="#FFFFFF" />
                  {barcode.bars.map((bar, idx) => (
                    <rect
                      key={idx}
                      x={bar.x}
                      y="4"
                      width={bar.width}
                      height="68"
                      fill="#060608"
                    />
                  ))}
                </svg>
                <div className="font-mono text-sm font-bold tracking-[0.14em] tabular-nums">
                  (00) {previewSscc.slice(0, 1)} {previewSscc.slice(1, 8)} {previewSscc.slice(8, 17)}{' '}
                  {previewSscc.slice(17)}
                </div>
              </div>
            </div>
          </div>

          {/* Live JSON / EDI ASN Payload Preview */}
          <div className="rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">
                  Vista Previa Payload ASN (JSON / EDI DESADV)
                </h2>
              </div>
              <span className="font-mono text-[10px] text-[#10B981]">LIVE SYNC</span>
            </div>

            <pre className="rounded-xl bg-[#060608] border border-white/10 p-4 font-mono text-[11px] leading-relaxed text-[#A1A1AA] overflow-x-auto max-h-[300px] overflow-y-auto tabular-nums">
              {ediJsonPreview}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
