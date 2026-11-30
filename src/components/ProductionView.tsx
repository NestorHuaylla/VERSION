import React, { useMemo } from 'react';
import { Play, CheckCircle2 } from 'lucide-react';
import type { AppState } from '../engine/types';
import { HashIndex } from '../engine/algorithms';
import {
  EditorialHeader,
  metalabGhostButtonClass,
  metalabPrimaryButtonClass,
  StatusText,
} from './ui';

interface ProductionViewProps {
  state: AppState;
  onExecuteStep: (poId: string, step: 'INICIAR' | 'COMPLETAR') => void;
}

export function ProductionView({ state, onExecuteStep }: ProductionViewProps) {
  const productIndex = useMemo(() => new HashIndex(state.products), [state.products]);
  const lineIndex = useMemo(() => new HashIndex(state.lines), [state.lines]);

  const activePOs = state.productionOrders.filter((p) => p.status !== 'COMPLETADA');
  const completedPOs = state.productionOrders.filter((p) => p.status === 'COMPLETADA');

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pt-20 pb-20 space-y-14">
      <EditorialHeader
        eyebrow="05 / PLANIFICACIÓN EDD & PLANTA"
        titleLine1="Producción"
        titleLine2="& secuenciación"
        subtitle="Secuenciación Earliest Due Date O(o log o) (T05), balanceo de capacidad finita por línea y consumo automático de lotes por vencimiento FEFO (RF-12, RF-13)."
      />

      {/* Finite Capacity Lines Strip */}
      <section aria-label="Capacidad de líneas de producción">
        <div className="grid grid-cols-1 md:grid-cols-3 border-y border-black/10 dark:border-white/12 divide-y md:divide-y-0 md:divide-x divide-black/10 dark:divide-white/12">
          {state.lines.map((line) => {
            const assigned = activePOs.filter((po) => po.lineId === line.id);
            const totalUnits = assigned.reduce((s, po) => s + po.quantity, 0);
            const utilizationDays = (totalUnits / line.dailyCapacityUnits).toFixed(1);
            return (
              <div key={line.id} className="py-6 md:px-7 first:md:pl-0 last:md:pr-0 space-y-3">
                <div className="flex items-center justify-between font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span>{line.id}</span>
                  <span>{line.category}</span>
                </div>
                <h2 className="font-editorial text-2xl font-light text-neutral-950 dark:text-white">
                  {line.name}
                </h2>
                <div className="flex items-baseline justify-between pt-3 border-t border-black/10 dark:border-white/10 text-xs">
                  <span className="text-neutral-500 dark:text-neutral-400">Capacidad diaria</span>
                  <span className="font-mono tabular-nums font-medium text-neutral-950 dark:text-white">
                    {line.dailyCapacityUnits.toLocaleString('es-PE')} und/día
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-neutral-500 dark:text-neutral-400">
                    Carga asignada ({assigned.length} OP)
                  </span>
                  <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400 font-semibold">
                    {totalUnits.toLocaleString('es-PE')} und ({utilizationDays} d)
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* EDD Queue Table */}
      <section className="space-y-4">
        <div className="border-b border-black/10 dark:border-white/12 pb-4">
          <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
            EARLIEST DUE DATE · O(o log o)
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white mt-1">
            Cola de producción secuenciada por EDD
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Prioridad automática por fecha de entrega más cercana. Iniciar producción ejecuta extracción FEFO de lotes liberados.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                <th className="py-3 pr-4 font-normal">Seq. EDD</th>
                <th className="py-3 px-3 font-normal">OP / OCS</th>
                <th className="py-3 px-3 font-normal">Producto y Línea</th>
                <th className="py-3 px-3 font-normal text-right">Cantidad</th>
                <th className="py-3 px-3 font-normal">Ventana Planificada</th>
                <th className="py-3 px-3 font-normal">Fecha Req.</th>
                <th className="py-3 px-3 font-normal">Estado</th>
                <th className="py-3 pl-4 font-normal text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10">
              {activePOs.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-12 text-center text-neutral-500 dark:text-neutral-400 text-sm"
                  >
                    No hay órdenes de producción activas. Confirme una OCS para programar nuevas OP.
                  </td>
                </tr>
              ) : (
                activePOs.map((po) => {
                  const prod = productIndex.get(po.productId);
                  const line = lineIndex.get(po.lineId);
                  return (
                    <tr
                      key={po.id}
                      className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-4 pr-4 font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        #{po.eddSequence}
                      </td>
                      <td className="py-4 px-3">
                        <div className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                          {po.id}
                        </div>
                        <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {po.orderId}
                        </div>
                      </td>
                      <td className="py-4 px-3">
                        <div className="font-medium text-neutral-950 dark:text-white">
                          {prod?.name ?? po.productId}
                        </div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {line?.name ?? po.lineId}
                        </div>
                      </td>
                      <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-950 dark:text-white">
                        {po.quantity.toLocaleString('es-PE')}
                      </td>
                      <td className="py-4 px-3 font-mono text-xs tabular-nums text-neutral-700 dark:text-neutral-300">
                        {po.plannedStartDate} → {po.plannedEndDate}
                      </td>
                      <td className="py-4 px-3 font-mono text-xs tabular-nums">
                        <span
                          className={
                            po.feasible
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : 'text-red-600 dark:text-red-400 font-semibold'
                          }
                        >
                          {po.dueDate}
                        </span>
                      </td>
                      <td className="py-4 px-3">
                        <StatusText
                          status={po.status}
                          tone={po.status === 'EN_PROCESO' ? 'indigo' : 'amber'}
                        />
                      </td>
                      <td className="py-4 pl-4 text-right">
                        {po.status === 'PROGRAMADA' && (
                          <button
                            type="button"
                            onClick={() => onExecuteStep(po.id, 'INICIAR')}
                            className={metalabPrimaryButtonClass}
                          >
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                            Iniciar (FEFO)
                          </button>
                        )}
                        {po.status === 'EN_PROCESO' && (
                          <button
                            type="button"
                            onClick={() => onExecuteStep(po.id, 'COMPLETAR')}
                            className={metalabGhostButtonClass}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Finalizar a QC
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Completed Production & Lot-to-Lot Consumption Traceability */}
      <section className="space-y-4">
        <div className="border-b border-black/10 dark:border-white/12 pb-4">
          <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
            Consumo real FEFO y órdenes completadas
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Trazabilidad directa entre lotes de materia prima consumidos, merma real y lote de producto terminado (RF-13).
          </p>
        </div>
        <div className="divide-y divide-black/10 dark:divide-white/10">
          {[...activePOs.filter((p) => p.consumptions.length > 0), ...completedPOs].map((po) => {
            const prod = productIndex.get(po.productId);
            return (
              <div
                key={po.id}
                className="py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-neutral-950 dark:text-white">
                      {po.id}
                    </span>
                    <span className="text-neutral-400" aria-hidden="true">→</span>
                    <span className="font-mono text-neutral-600 dark:text-neutral-400">
                      {po.orderId}
                    </span>
                    {po.finishedLotId && (
                      <>
                        <span className="text-neutral-400" aria-hidden="true">→</span>
                        <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                          {po.finishedLotId}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="font-editorial text-xl font-light text-neutral-950 dark:text-white mt-1.5">
                    {prod?.name} ·{' '}
                    <span className="font-mono text-sm">
                      {po.quantity.toLocaleString('es-PE')} {prod?.unit}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  {po.consumptions.map((c, idx) => (
                    <div
                      key={`${c.lotId}-${idx}`}
                      className="px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] font-mono text-neutral-600 dark:text-neutral-400"
                    >
                      <span className="font-semibold text-neutral-950 dark:text-white">{c.lotId}</span>{' '}
                      ({c.quantityUsed} usado · merma {c.actualScrap} · vence {c.expiryDate})
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
