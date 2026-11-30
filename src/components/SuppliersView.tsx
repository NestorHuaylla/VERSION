import React, { useMemo, useState } from 'react';
import { Ban, CheckCircle2, ClockAlert, Send, PackageCheck } from 'lucide-react';
import type { AppState, SupplierStatus } from '../engine/types';
import { evaluateSupplierCandidates, HashIndex } from '../engine/algorithms';
import {
  EditorialHeader,
  metalabGhostButtonClass,
  metalabInputClass,
  metalabPrimaryButtonClass,
  metalabSelectClass,
  StatusText,
} from './ui';

interface SuppliersViewProps {
  state: AppState;
  onUpdateSupplierStatus: (supplierId: string, status: SupplierStatus, reason: string) => void;
  onRecordSupplierDelay: (supplierId: string) => void;
  onAdvanceRequisition: (reqId: string, action: 'APROBAR' | 'EMITIR_OCP' | 'RECIBIR') => void;
}

export function SuppliersView({
  state,
  onUpdateSupplierStatus,
  onRecordSupplierDelay,
  onAdvanceRequisition,
}: SuppliersViewProps) {
  const [selectedMaterialId, setSelectedMaterialId] = useState(state.materials[0]?.id ?? 'MAT-001');
  const [simQty, setSimQty] = useState(500);

  const materialIndex = useMemo(() => new HashIndex(state.materials), [state.materials]);
  const supplierIndex = useMemo(() => new HashIndex(state.suppliers), [state.suppliers]);

  const rankedCandidates = useMemo(
    () =>
      evaluateSupplierCandidates(
        selectedMaterialId,
        Math.max(1, simQty),
        state.suppliers,
        state.offers,
        state.currentDate
      ),
    [selectedMaterialId, simQty, state.suppliers, state.offers, state.currentDate]
  );

  const getReqTone = (status: string): 'emerald' | 'amber' | 'indigo' | 'slate' => {
    if (status === 'RECIBIDA') return 'emerald';
    if (status === 'OCP_EMITIDA' || status === 'APROBADA') return 'indigo';
    if (status === 'PENDIENTE_APROBACION') return 'amber';
    return 'slate';
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pt-20 pb-20 space-y-14">
      <EditorialHeader
        eyebrow="04 / PROVEEDORES SRM & COMPRAS OCP"
        titleLine1="Proveedores"
        titleLine2="& scoring"
        subtitle="Homologación documentaria, ranking multicriterio O(n log n) (T04), seguimiento OTIF ante retrasos (T10) y ciclo de requisiciones OCP (RF-06 a RF-09)."
      />

      {/* Interactive Multicriteria Scoring Comparator */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-black/10 dark:border-white/12 pb-5">
          <div>
            <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
              RANKING PONDERADO · O(n log n)
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white mt-1">
              Simulador de selección multicriterio
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              0.30·Calidad + 0.25·OTIF + 0.20·PrecioNorm + 0.15·PlazoNorm + 0.10·Cumplimiento (desempate: menor costo total → ID)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="srm-mat" className="sr-only">
                Material a cotizar
              </label>
              <select
                id="srm-mat"
                value={selectedMaterialId}
                onChange={(e) => setSelectedMaterialId(e.target.value)}
                className={metalabSelectClass}
              >
                {state.materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="srm-qty" className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                Cant.:
              </label>
              <input
                id="srm-qty"
                type="number"
                min={1}
                value={simQty}
                onChange={(e) => setSimQty(Number(e.target.value))}
                className={`w-28 ${metalabInputClass} font-mono tabular-nums`}
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                <th className="py-3 pr-4 font-normal">Ranking / Proveedor</th>
                <th className="py-3 px-3 font-normal text-right">Precio Unit.</th>
                <th className="py-3 px-3 font-normal text-right">Lead Time</th>
                <th className="py-3 px-3 font-normal text-right">Calidad / OTIF</th>
                <th className="py-3 px-3 font-normal text-right">Costo Total</th>
                <th className="py-3 px-3 font-normal text-right">Score</th>
                <th className="py-3 pl-4 font-normal text-right">Elegibilidad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10">
              {rankedCandidates.map((cand, idx) => (
                <tr
                  key={`${cand.supplier.id}-${cand.offer.materialId}`}
                  className={
                    idx === 0 && cand.eligible
                      ? 'bg-indigo-500/[0.06] dark:bg-indigo-500/[0.12]'
                      : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors'
                  }
                >
                  <td className="py-4 pr-4">
                    <div className="font-medium text-neutral-950 dark:text-white">
                      <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400 mr-2">
                        {cand.eligible ? `#${idx + 1}` : '—'}
                      </span>
                      {cand.supplier.name}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400 font-mono mt-0.5">
                      {cand.supplier.id} · {cand.supplier.certifications.join(', ')}
                    </div>
                  </td>
                  <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-800 dark:text-neutral-200">
                    S/ {cand.offer.unitPrice.toFixed(2)}
                  </td>
                  <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
                    {cand.offer.leadTimeDays} d
                  </td>
                  <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                    {cand.supplier.qualityScore} / {cand.supplier.otifScore}%
                  </td>
                  <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-950 dark:text-white">
                    S/ {cand.totalCost.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-4 px-3 text-right font-mono tabular-nums font-semibold text-indigo-600 dark:text-indigo-400">
                    {cand.score.toFixed(2)}
                  </td>
                  <td className="py-4 pl-4 text-right">
                    {cand.eligible ? (
                      <StatusText
                        status={idx === 0 ? 'RECOMENDADO' : 'ELEGIBLE'}
                        tone={idx === 0 ? 'emerald' : 'indigo'}
                      />
                    ) : (
                      <div className="text-right">
                        <StatusText status="EXCLUIDO" tone="red" />
                        <div className="text-xs text-red-600 dark:text-red-400 max-w-[240px] ml-auto mt-0.5">
                          {cand.exclusionReason}
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Supplier Directory (Homologation & Delay Simulation) */}
      <section className="space-y-5">
        <div className="border-b border-black/10 dark:border-white/12 pb-4">
          <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
            Directorio y homologación de proveedores
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Bloquear un proveedor lo excluye inmediatamente del ranking automático (T04). Registrar retrasos recalcula el OTIF y dispara alertas (T10).
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                <th className="py-3 pr-4 font-normal">Proveedor / RUC</th>
                <th className="py-3 px-3 font-normal">Certificaciones / Vigencia</th>
                <th className="py-3 px-3 font-normal text-right">OTIF</th>
                <th className="py-3 px-3 font-normal text-right">Calidad</th>
                <th className="py-3 px-3 font-normal">Estado</th>
                <th className="py-3 pl-4 font-normal text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10">
              {state.suppliers.map((sup) => (
                <tr
                  key={sup.id}
                  className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <td className="py-4 pr-4">
                    <div className="font-medium text-neutral-950 dark:text-white">{sup.name}</div>
                    <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {sup.id} · RUC {sup.ruc} · {sup.category}
                    </div>
                  </td>
                  <td className="py-4 px-3 text-xs text-neutral-700 dark:text-neutral-300">
                    <div>{sup.certifications.join(' · ')}</div>
                    <div
                      className={`font-mono mt-0.5 ${
                        sup.docsExpiryDate < state.currentDate
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      Vence: {sup.docsExpiryDate}
                    </div>
                  </td>
                  <td
                    className={`py-4 px-3 text-right font-mono tabular-nums font-semibold ${
                      sup.otifScore < 85
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-neutral-950 dark:text-white'
                    }`}
                  >
                    {sup.otifScore}%
                  </td>
                  <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-800 dark:text-neutral-200">
                    {sup.qualityScore}/100
                  </td>
                  <td className="py-4 px-3">
                    <StatusText
                      status={sup.status}
                      tone={sup.status === 'HOMOLOGADO' ? 'emerald' : sup.status === 'BLOQUEADO' ? 'red' : 'amber'}
                    />
                  </td>
                  <td className="py-4 pl-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onRecordSupplierDelay(sup.id)}
                        aria-label={`Registrar retraso de ${sup.name}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 transition-colors whitespace-nowrap"
                      >
                        <ClockAlert className="w-3.5 h-3.5" aria-hidden="true" />
                        Retraso (T10)
                      </button>
                      {sup.status === 'HOMOLOGADO' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSupplierStatus(sup.id, 'BLOQUEADO', 'Bloqueo preventivo desde SRM (T04).')
                          }
                          aria-label={`Bloquear a ${sup.name}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300 hover:bg-red-500/20 transition-colors whitespace-nowrap"
                        >
                          <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                          Bloquear
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSupplierStatus(sup.id, 'HOMOLOGADO', 'Reactivación tras verificación documentaria.')
                          }
                          aria-label={`Reactivar a ${sup.name}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-full border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Reactivar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Requisitions & Raw Material POs (OCP) */}
      <section className="space-y-5">
        <div className="border-b border-black/10 dark:border-white/12 pb-4">
          <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
            Requisiciones y órdenes de compra de materia prima (OCP)
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Flujo controlado: Aprobar requisición → Emitir OCP → Recibir lote en Cuarentena para inspección de Calidad.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                <th className="py-3 pr-4 font-normal">Requisición / Origen</th>
                <th className="py-3 px-3 font-normal">Material y Proveedor</th>
                <th className="py-3 px-3 font-normal text-right">Cantidad / Total</th>
                <th className="py-3 px-3 font-normal">Estado</th>
                <th className="py-3 pl-4 font-normal text-right">Siguiente paso</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10">
              {state.requisitions.map((req) => {
                const mat = materialIndex.get(req.materialId);
                const sup = supplierIndex.get(req.recommendedSupplierId);
                return (
                  <tr
                    key={req.id}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-4 pr-4">
                      <div className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                        {req.id}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {req.orderId ? `OCS ${req.orderId}` : 'Punto de reposición'}
                      </div>
                    </td>
                    <td className="py-4 px-3">
                      <div className="font-medium text-neutral-950 dark:text-white">
                        {mat?.name ?? req.materialId}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        {sup?.name ?? req.recommendedSupplierId} · Score{' '}
                        <span className="font-mono text-indigo-600 dark:text-indigo-400">
                          {req.supplierScore}
                        </span>
                      </div>
                    </td>
                    <td className="py-4 px-3 text-right font-mono tabular-nums">
                      <div className="text-neutral-950 dark:text-white font-medium">
                        {req.quantity} {mat?.unit}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                        S/ {req.totalCost.toFixed(2)}
                      </div>
                    </td>
                    <td className="py-4 px-3">
                      <StatusText status={req.status} tone={getReqTone(req.status)} />
                    </td>
                    <td className="py-4 pl-4 text-right">
                      {req.status === 'PENDIENTE_APROBACION' && (
                        <button
                          type="button"
                          onClick={() => onAdvanceRequisition(req.id, 'APROBAR')}
                          className={metalabPrimaryButtonClass}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Aprobar
                        </button>
                      )}
                      {req.status === 'APROBADA' && (
                        <button
                          type="button"
                          onClick={() => onAdvanceRequisition(req.id, 'EMITIR_OCP')}
                          className={metalabPrimaryButtonClass}
                        >
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          Emitir OCP
                        </button>
                      )}
                      {req.status === 'OCP_EMITIDA' && (
                        <button
                          type="button"
                          onClick={() => onAdvanceRequisition(req.id, 'RECIBIR')}
                          className={metalabGhostButtonClass}
                        >
                          <PackageCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Recibir en Almacén
                        </button>
                      )}
                      {req.status === 'RECIBIDA' && (
                        <span className="text-xs text-neutral-400 dark:text-neutral-500 font-mono">
                          Completada
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
