import React, { useState } from 'react';
import {
  Lock,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';
import type { AppState } from '../../shared/types/domain';
import { encodeSsccBarcodeBars } from '../../shared/api/apiService';

interface QualityDispatchViewProps {
  state: AppState;
  onResolveInspection: (inspId: string, decision: 'LIBERADO' | 'RECHAZADO', reason: string) => void;
  onAdvanceCapa: (ncId: string) => void;
  onCreateASN: (payload: {
    orderId: string;
    dispatchedQty: number;
    palletsCount: number;
    carrier: string;
    partialAuthorized: boolean;
  }) => void;
  onAdvanceDispatch: (asnId: string) => void;
}

export const QualityDispatchView: React.FC<QualityDispatchViewProps> = ({
  state,
  onResolveInspection,
  onAdvanceCapa,
  onCreateASN,
  onAdvanceDispatch,
}) => {
  const [evidenceById, setEvidenceById] = useState<Record<string, string>>({});

  const pendingInspections = state.inspections.filter((i) => i.result === 'PENDIENTE');
  const dispatchCandidates = state.orders.filter(
    (o) =>
      o.finishedLotId !== undefined &&
      o.status !== 'CERRADA' &&
      o.status !== 'CANCELADA'
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: QA Inspections + CAPA Data List */}
      <div
        data-scroll-list="quality-inspections-list"
        className="lg:col-span-6 space-y-4"
      >
        <section className="rounded-xl border border-white/[0.09] bg-[#0B0D13]/78 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Inspecciones de calidad pendientes
              </h2>
              <p className="text-xs text-[#9BA1B0]">
                Aprobación o bloqueo con trazabilidad obligatoria antes de consumo o despacho.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#FBBF24] tabular-nums shrink-0">
              {pendingInspections.length} pend.
            </span>
          </div>

          {pendingInspections.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#767D8F]">
              No hay lotes pendientes en cuarentena.
            </p>
          ) : (
            <div className="space-y-3">
              {pendingInspections.map((insp) => {
                const note =
                  evidenceById[insp.id] ??
                  'Muestreo conforme a especificación sanitaria ISO 22000.';
                return (
                  <div
                    key={insp.id}
                    className="rounded-lg border border-white/[0.08] bg-[#11141E]/90 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-white">
                        {insp.id} · {insp.lotId}
                      </span>
                      <span className="text-[11px] font-medium text-[#FBBF24]">
                        {insp.type === 'MATERIA_PRIMA' ? 'Materia Prima' : 'Producto Terminado'}
                      </span>
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-[#F4F4F6]">{insp.itemName}</p>
                      <p className="mt-0.5 text-xs text-[#9BA1B0]">{insp.criteria}</p>
                    </div>

                    <input
                      type="text"
                      value={note}
                      onChange={(e) =>
                        setEvidenceById((prev) => ({ ...prev, [insp.id]: e.target.value }))
                      }
                      aria-label={`Evidencia de inspección ${insp.id}`}
                      className="w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 text-xs text-[#F4F4F6] focus:border-white/35 focus:outline-none"
                    />

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onResolveInspection(insp.id, 'LIBERADO', note)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-3 py-2 text-xs font-semibold text-[#090A0F] hover:bg-white"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Liberar lote
                      </button>
                      <button
                        type="button"
                        onClick={() => onResolveInspection(insp.id, 'RECHAZADO', note)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#F87171]/40 bg-[#1B0D10] px-3 py-2 text-xs font-medium text-[#F87171] hover:bg-[#291318]"
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Rechazar + CAPA
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Active CAPA Actions */}
        {state.nonConformities.length > 0 && (
          <section className="rounded-xl border border-white/[0.09] bg-[#0B0D13]/78 p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Acciones correctivas (CAPA)</h3>
            {state.nonConformities.map((nc) => (
              <div
                key={nc.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#11141E]/85 p-3.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-mono font-semibold text-white">
                    {nc.id} · Lote {nc.lotId} ·{' '}
                    <span className="text-[#F87171]">{nc.severity}</span>
                  </p>
                  <p className="mt-1 text-[#9BA1B0]">{nc.description}</p>
                  <p className="mt-1 text-[11px] text-[#767D8F]">Plan: {nc.actionPlan}</p>
                </div>
                {nc.status !== 'CERRADA' ? (
                  <button
                    type="button"
                    onClick={() => onAdvanceCapa(nc.id)}
                    className="shrink-0 whitespace-nowrap rounded-md border border-white/[0.14] bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/[0.10]"
                  >
                    Avanzar ({nc.status})
                  </button>
                ) : (
                  <span className="shrink-0 text-xs font-semibold text-[#34D399]">Cerrada</span>
                )}
              </div>
            ))}
          </section>
        )}
      </div>

      {/* Right: Dispatch Readiness & GS1 SSCC-18 Barcodes Data List */}
      <div className="lg:col-span-6 flex flex-col rounded-xl border border-white/[0.09] bg-[#0B0D13]/78">
        <div className="border-b border-white/[0.08] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-white">
            Despacho a supermercado y etiquetas GS1 SSCC-18
          </h2>
          <p className="text-xs text-[#9BA1B0]">
            El candado de calidad impide emitir ASN si el lote terminado no está liberado.
          </p>
        </div>

        <div
          data-scroll-list="dispatch-candidates-list"
          className="p-4 space-y-3"
        >
          {dispatchCandidates.map((order) => {
            const ptLot = state.finishedLots.find((fl) => fl.id === order.finishedLotId);
            const existingAsn = state.dispatches.find((d) => d.orderId === order.id);
            const totalUnits = order.lines.reduce((s, l) => s + l.quantity, 0);
            const isReleased = ptLot?.status === 'LIBERADO';

            return (
              <div
                key={order.id}
                className="rounded-lg border border-white/[0.08] bg-[#11141E]/90 p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-xs font-semibold text-white">
                      {order.id} · Lote {order.finishedLotId}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[#F4F4F6]">
                      {order.supermarketName}
                    </p>
                    <p className="text-xs text-[#9BA1B0]">
                      {order.destinationDC} · {totalUnits.toLocaleString('es-PE')} und
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      isReleased ? 'text-[#34D399]' : 'text-[#FBBF24]'
                    }`}
                  >
                    QA: {ptLot?.status ?? 'SIN LOTE'}
                  </span>
                </div>

                {!existingAsn ? (
                  isReleased ? (
                    <button
                      type="button"
                      onClick={() =>
                        onCreateASN({
                          orderId: order.id,
                          dispatchedQty: totalUnits,
                          palletsCount: Math.max(1, Math.ceil(totalUnits / 200)),
                          carrier: 'Transportes Frío Andino S.A.C.',
                          partialAuthorized: false,
                        })
                      }
                      className="w-full inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-4 py-2 text-xs font-semibold text-[#090A0F] hover:bg-white"
                    >
                      <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                      Generar SSCC-18 y emitir ASN
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-[#07080D]/90 px-3 py-2 text-xs text-[#9BA1B0]">
                      <Lock className="h-3.5 w-3.5 text-[#FBBF24] shrink-0" aria-hidden="true" />
                      Despacho bloqueado hasta liberación de Calidad ({ptLot?.status ?? 'PENDIENTE'}).
                    </div>
                  )
                ) : (
                  <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#07080D]/90 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-white">
                        {existingAsn.id} · {existingAsn.carrier}
                      </span>
                      <span className="font-semibold text-[#34D399]">
                        {existingAsn.status.replace(/_/g, ' ')}
                      </span>
                    </div>

                    {/* Real GS1 SSCC-18 SVG Barcode (high-contrast white plate for optical scanners) */}
                    {existingAsn.logisticUnits[0] &&
                      (() => {
                        const unit = existingAsn.logisticUnits[0];
                        const encoded = encodeSsccBarcodeBars(unit.sscc);
                        return (
                          <div className="rounded bg-white px-3 py-2.5 text-center">
                            <svg
                              viewBox={`0 0 ${encoded.totalWidth} 44`}
                              className="mx-auto h-10 w-full max-w-[260px]"
                              role="img"
                              aria-label={`Código de barras GS1 SSCC-18 ${unit.sscc}`}
                            >
                              {encoded.bars.map((bar, i) => (
                                <rect
                                  key={i}
                                  x={bar.x}
                                  y={2}
                                  width={bar.width}
                                  height={40}
                                  fill="#111318"
                                />
                              ))}
                            </svg>
                            <p className="mt-1 font-mono text-[11px] tracking-[0.14em] text-[#111318]">
                              (00) {unit.sscc}
                            </p>
                          </div>
                        );
                      })()}

                    {existingAsn.status !== 'ENTREGADO' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceDispatch(existingAsn.id)}
                        className="w-full rounded-lg border border-white/25 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white hover:bg-white/[0.10]"
                      >
                        Avanzar entrega logística
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
