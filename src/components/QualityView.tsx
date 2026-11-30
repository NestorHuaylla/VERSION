import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, Search } from 'lucide-react';
import type { AppState } from '../engine/types';
import {
  EditorialHeader,
  getLotTone,
  metalabInputClass,
  metalabPrimaryButtonClass,
  StatusText,
} from './ui';

interface QualityViewProps {
  state: AppState;
  onResolveInspection: (inspectionId: string, decision: 'LIBERADO' | 'RECHAZADO', evidenceNote: string) => void;
  onAdvanceCapa: (ncId: string) => void;
}

export function QualityView({ state, onResolveInspection, onAdvanceCapa }: QualityViewProps) {
  const [notesByInspection, setNotesByInspection] = useState<Record<string, string>>({});
  const [traceQuery, setTraceQuery] = useState('OCS-2026-102');

  const traceResult = useMemo(() => {
    const q = traceQuery.trim().toUpperCase();
    if (!q) return null;
    const order =
      state.orders.find((o) => o.id.toUpperCase() === q) ??
      state.orders.find((o) => o.finishedLotId?.toUpperCase() === q) ??
      state.orders.find((o) => o.asnId?.toUpperCase() === q);

    if (!order) return null;
    const pos = state.productionOrders.filter((p) => p.orderId === order.id);
    const finishedLot = state.finishedLots.find((fl) => fl.id === order.finishedLotId);
    const asn = state.dispatches.find((d) => d.orderId === order.id);
    const consumedLotIds = Array.from(
      new Set([
        ...(finishedLot?.consumedMaterialLots ?? []),
        ...pos.flatMap((p) => p.consumptions.map((c) => c.lotId)),
      ])
    );
    const rawLots = state.materialLots.filter((l) => consumedLotIds.includes(l.id));
    return { order, pos, finishedLot, asn, rawLots };
  }, [traceQuery, state]);

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pt-20 pb-20 space-y-14">
      <EditorialHeader
        eyebrow="06 / CALIDAD ISO 22000 & TRAZABILIDAD"
        titleLine1="Calidad"
        titleLine2="& trazabilidad"
        subtitle="Inspección de ingreso de materia prima (T06), liberación de producto terminado (T07), acciones correctivas CAPA y cadena trazable lote-a-lote (RF-11, RF-14)."
      />

      {/* Inspections Queue */}
      <section className="space-y-4">
        <div className="border-b border-black/10 dark:border-white/12 pb-4">
          <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
            COMPUERTAS DE LIBERACIÓN · T06 / T07
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white mt-1">
            Bandeja de inspecciones de calidad
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Ningún insumo en cuarentena entra a MRP y ningún producto terminado se despacha sin liberación formal.
          </p>
        </div>

        <div className="divide-y divide-black/10 dark:divide-white/10">
          {state.inspections.map((insp) => {
            const noteValue = notesByInspection[insp.id] ?? '';
            return (
              <div
                key={insp.id}
                className="py-6 flex flex-col lg:flex-row lg:items-start justify-between gap-6"
              >
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                      {insp.id}
                    </span>
                    <span className="text-neutral-400" aria-hidden="true">·</span>
                    <span className="text-neutral-600 dark:text-neutral-400">
                      {insp.type === 'MATERIA_PRIMA' ? 'Materia Prima' : 'Producto Terminado'}
                    </span>
                    <span className="text-neutral-400" aria-hidden="true">·</span>
                    <span className="font-mono text-neutral-800 dark:text-neutral-200">
                      Lote {insp.lotId}
                    </span>
                    {insp.relatedOrderId && (
                      <>
                        <span className="text-neutral-400" aria-hidden="true">·</span>
                        <span className="font-mono text-indigo-600 dark:text-indigo-400">
                          {insp.relatedOrderId}
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="font-editorial text-2xl font-light text-neutral-950 dark:text-white">
                    {insp.itemName}
                  </h3>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    <span className="font-medium text-neutral-900 dark:text-neutral-200">
                      Criterio ISO 22000 / BPM:
                    </span>{' '}
                    {insp.criteria}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    <span className="font-medium text-neutral-800 dark:text-neutral-300">
                      Disposición:
                    </span>{' '}
                    {insp.disposition} ({insp.evidenceNote})
                  </p>
                </div>

                <div className="flex flex-col items-end gap-3 shrink-0 min-w-[280px]">
                  <StatusText
                    status={insp.result}
                    tone={insp.result === 'LIBERADO' ? 'emerald' : insp.result === 'RECHAZADO' ? 'red' : 'amber'}
                  />

                  {insp.result === 'PENDIENTE' && (
                    <div className="w-full space-y-2.5 mt-1">
                      <input
                        type="text"
                        value={noteValue}
                        onChange={(e) =>
                          setNotesByInspection((prev) => ({ ...prev, [insp.id]: e.target.value }))
                        }
                        placeholder="Evidencia o nota de inspección..."
                        aria-label={`Nota de evidencia para ${insp.lotId}`}
                        className={metalabInputClass}
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onResolveInspection(insp.id, 'RECHAZADO', noteValue)}
                          aria-label={`Rechazar lote ${insp.lotId}`}
                          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-full border border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-500/20 transition-colors whitespace-nowrap"
                        >
                          <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          Rechazar / Bloquear
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveInspection(insp.id, 'LIBERADO', noteValue)}
                          aria-label={`Liberar lote ${insp.lotId}`}
                          className={metalabPrimaryButtonClass}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Liberar Lote
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom 2-column grid: CAPA + End-to-End Traceability */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <section className="lg:col-span-6 space-y-4">
          <div className="border-b border-black/10 dark:border-white/12 pb-4">
            <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
              No conformidades y CAPA
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Seguimiento de desvíos con responsable y fecha límite (RF-14).
            </p>
          </div>
          {state.nonConformities.length === 0 ? (
            <div className="py-8 text-sm text-neutral-500 dark:text-neutral-400">
              Sin no conformidades registradas.
            </div>
          ) : (
            <ul className="divide-y divide-black/10 dark:divide-white/10">
              {state.nonConformities.map((nc) => (
                <li key={nc.id} className="py-5 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                      {nc.id} · Lote {nc.lotId} · {nc.severity}
                    </span>
                    <StatusText
                      status={nc.status}
                      tone={nc.status === 'CERRADA' ? 'emerald' : nc.status === 'EN_ACCION' ? 'amber' : 'red'}
                    />
                  </div>
                  <p className="text-sm text-neutral-950 dark:text-white">{nc.description}</p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">Plan: {nc.actionPlan}</p>
                  <div className="flex items-center justify-between pt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    <span>
                      Responsable:{' '}
                      <span className="text-neutral-900 dark:text-neutral-200 font-medium">
                        {nc.responsible}
                      </span>{' '}
                      · Límite <span className="font-mono">{nc.dueDate}</span>
                    </span>
                    {nc.status !== 'CERRADA' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceCapa(nc.id)}
                        className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline underline-offset-4"
                      >
                        {nc.status === 'ABIERTA' ? 'Pasar a En Acción' : 'Cerrar CAPA'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-6 rounded-2xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] backdrop-blur-md p-6 space-y-5">
          <div className="border-b border-black/10 dark:border-white/10 pb-4">
            <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
              END-TO-END · RF-14
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white mt-1">
              Explorador de trazabilidad completa
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Orden OCS → Lote Materia Prima → Orden Producción → Lote Terminado → Despacho ASN.
            </p>
          </div>
          <div className="relative">
            <Search
              className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={traceQuery}
              onChange={(e) => setTraceQuery(e.target.value)}
              placeholder="Buscar OCS-2026-102, PT-2026-801 o ASN..."
              aria-label="Buscar cadena de trazabilidad"
              className={`${metalabInputClass} pl-10 font-mono`}
            />
          </div>

          {!traceResult ? (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Ingrese un identificador de orden (ej.{' '}
              <span className="font-mono text-neutral-950 dark:text-white">OCS-2026-102</span> o{' '}
              <span className="font-mono text-neutral-950 dark:text-white">OCS-2026-103</span>) para visualizar la cadena completa.
            </p>
          ) : (
            <ol className="divide-y divide-black/10 dark:divide-white/10 text-xs">
              <li className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                    01 · Orden del Supermercado
                  </div>
                  <div className="font-mono font-semibold text-neutral-950 dark:text-white mt-1">
                    {traceResult.order.id}
                  </div>
                  <div className="text-neutral-600 dark:text-neutral-400 mt-0.5">
                    {traceResult.order.supermarketName} → {traceResult.order.destinationDC}
                  </div>
                </div>
                <StatusText status={traceResult.order.status} tone="indigo" />
              </li>
              <li className="py-3.5">
                <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  02 · Lotes de Materia Prima Consumidos
                </div>
                {traceResult.rawLots.length === 0 ? (
                  <div className="text-neutral-500 dark:text-neutral-400 mt-1">
                    Aún sin consumo registrado.
                  </div>
                ) : (
                  <div className="mt-1.5 space-y-1">
                    {traceResult.rawLots.map((l) => (
                      <div key={l.id} className="font-mono text-neutral-900 dark:text-neutral-200">
                        {l.id} (Guía {l.sourceDocument} · Vence {l.expiryDate})
                      </div>
                    ))}
                  </div>
                )}
              </li>
              <li className="py-3.5">
                <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  03 · Órdenes de Producción
                </div>
                <div className="font-mono text-neutral-950 dark:text-white mt-1">
                  {traceResult.pos.map((p) => `${p.id} (${p.status})`).join(' · ') ||
                    'Pendiente de programación'}
                </div>
              </li>
              <li className="py-3.5 flex items-start justify-between gap-4">
                <div>
                  <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                    04 · Lote de Producto Terminado
                  </div>
                  <div className="font-mono font-semibold text-neutral-950 dark:text-white mt-1">
                    {traceResult.finishedLot
                      ? `${traceResult.finishedLot.id} (Vence ${traceResult.finishedLot.expiryDate})`
                      : 'No generado aún'}
                  </div>
                </div>
                {traceResult.finishedLot && (
                  <StatusText
                    status={traceResult.finishedLot.status}
                    tone={getLotTone(traceResult.finishedLot.status)}
                  />
                )}
              </li>
              <li className="py-3.5">
                <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  05 · Despacho GS1 / ASN
                </div>
                <div className="font-mono text-neutral-950 dark:text-white mt-1">
                  {traceResult.asn
                    ? `${traceResult.asn.id} · ${traceResult.asn.dispatchedQty}/${traceResult.asn.orderedQty} und · SSCC ${traceResult.asn.logisticUnits[0]?.sscc}`
                    : 'Pendiente de preparación logística'}
                </div>
              </li>
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
