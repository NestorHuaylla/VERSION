import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import type { AppState, SupplierStatus } from '../../engine/types';
import { evaluateSupplierCandidates } from '../../engine/algorithms';
import { canRolePerform, getRbacDenialMessage } from '../../services/apiService';

interface ProcurementModuleProps {
  state: AppState;
  highlightEntityId?: string;
  onUpdateSupplier: (id: string, status: SupplierStatus, reason: string) => void;
  onRecordDelay: (id: string) => void;
  onAdvanceRequisition: (reqId: string, action: 'APROBAR' | 'EMITIR_OCP' | 'RECIBIR') => void;
}

export function ProcurementModule({
  state,
  highlightEntityId,
  onUpdateSupplier,
  onRecordDelay,
  onAdvanceRequisition,
}: ProcurementModuleProps) {
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>(
    state.materials[0]?.id ?? 'MAT-001'
  );
  const [simQty, setSimQty] = useState<number>(500);

  const rankedCandidates = useMemo(
    () =>
      evaluateSupplierCandidates(
        selectedMaterialId,
        simQty,
        state.suppliers,
        state.offers,
        state.currentDate
      ),
    [selectedMaterialId, simQty, state.suppliers, state.offers, state.currentDate]
  );

  const canManageSupplier = canRolePerform(state.activeRole, 'MANAGE_SUPPLIER');
  const canApproveOcp = canRolePerform(state.activeRole, 'APPROVE_OCP');
  const canReceiveLot = canRolePerform(state.activeRole, 'RECEIVE_LOT');

  const selectedMat = state.materials.find((m) => m.id === selectedMaterialId);

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-mono text-[11px] text-[#A1A1AA] tracking-wider">
            02 // COMPRAS, HOMOLOGACIÓN & SCORING MULTICRITERIO O(n log n)
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.04em] text-white mt-1">
            Compras & Proveedores
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-3xl">
            Fórmula determinista en vivo:{' '}
            <span className="font-mono text-white text-xs">
              score = 0.30·Calidad + 0.25·OTIF + 0.20·Precio + 0.15·Plazo + 0.10·Cumplimiento
            </span>{' '}
            con desempate por menor costo total e ID. Proveedores bloqueados o con documentos vencidos se excluyen automáticamente.
          </p>
        </div>
      </div>

      {/* Live Multicriteria Scoring Engine */}
      <section className="rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div>
            <h2 className="text-base font-semibold text-white">
              Motor de Scoring Multicriterio en Vivo
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Simula cualquier insumo y volumen requerido para auditar el desglose ponderado de los 5 criterios.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="space-y-1 text-xs">
              <span className="block font-mono text-[10px] text-[#A1A1AA]">INSUMO</span>
              <select
                value={selectedMaterialId}
                onChange={(e) => setSelectedMaterialId(e.target.value)}
                className="px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white text-xs focus:outline-none focus:border-white/40"
              >
                {state.materials.map((m) => (
                  <option key={m.id} value={m.id} className="bg-[#0D0D11]">
                    {m.id} — {m.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="block font-mono text-[10px] text-[#A1A1AA]">
                CANTIDAD ({selectedMat?.unit ?? 'und'})
              </span>
              <input
                type="number"
                min={1}
                value={simQty}
                onChange={(e) => setSimQty(Math.max(1, Number(e.target.value)))}
                className="w-28 px-3 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs tabular-nums focus:outline-none focus:border-white/40"
              />
            </label>
          </div>
        </div>

        {/* Ranked Candidate Cards with 5-Weight Visual Breakdown */}
        <div className="space-y-3">
          {rankedCandidates.map((cand, idx) => {
            const isWinner = cand.eligible && idx === 0;
            const isHighlighted = highlightEntityId === cand.supplier.id;

            const weights = [
              { label: 'Calidad 30%', val: Number((0.3 * cand.supplier.qualityScore).toFixed(1)), raw: cand.supplier.qualityScore, max: 30 },
              { label: 'OTIF 25%', val: Number((0.25 * cand.supplier.otifScore).toFixed(1)), raw: cand.supplier.otifScore, max: 25 },
              { label: 'Precio 20%', val: Number((0.2 * cand.normalizedPrice).toFixed(1)), raw: cand.normalizedPrice, max: 20 },
              { label: 'Plazo 15%', val: Number((0.15 * cand.normalizedLeadTime).toFixed(1)), raw: cand.normalizedLeadTime, max: 15 },
              { label: 'Cumpl. 10%', val: Number((0.1 * cand.supplier.complianceScore).toFixed(1)), raw: cand.supplier.complianceScore, max: 10 },
            ];

            return (
              <div
                key={`${cand.supplier.id}-${cand.offer.materialId}`}
                className={`rounded-xl border p-5 transition-colors ${
                  !cand.eligible
                    ? 'bg-[#EF4444]/[0.05] border-[#EF4444]/30'
                    : isWinner || isHighlighted
                      ? 'bg-white/[0.04] border-[#10B981]/45'
                      : 'bg-[#060608] border-white/10'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span className="text-white font-semibold">
                        {cand.eligible ? `#${idx + 1}` : 'EXCL.'}
                      </span>
                      <span className="text-white/20">/</span>
                      <span className="text-white">{cand.supplier.id}</span>
                      <span className="text-white/20">/</span>
                      <span
                        className={
                          cand.eligible
                            ? 'text-[#10B981]'
                            : 'text-[#EF4444]'
                        }
                      >
                        {cand.supplier.status}
                      </span>
                      {isWinner && (
                        <span className="inline-flex items-center gap-1 text-[#10B981] ml-1">
                          <Award className="w-3.5 h-3.5" aria-hidden="true" />
                          RECOMENDADO
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-medium text-white">
                      {cand.supplier.name}
                    </h3>
                    <p className="font-mono text-[11px] text-[#A1A1AA] tabular-nums">
                      Precio unit. S/ {cand.offer.unitPrice.toFixed(2)} · Costo total S/{' '}
                      {cand.totalCost.toLocaleString('es-PE', { minimumFractionDigits: 2 })} · Lead time{' '}
                      {cand.offer.leadTimeDays}d · Docs vigentes hasta {cand.supplier.docsExpiryDate}
                    </p>
                    {cand.exclusionReason && (
                      <p className="text-xs text-[#EF4444] flex items-center gap-1.5 pt-1">
                        <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{cand.exclusionReason}</span>
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono text-[10px] text-[#A1A1AA]">SCORE FINAL</div>
                    <div
                      className={`font-mono text-3xl font-semibold tabular-nums ${
                        !cand.eligible
                          ? 'text-[#EF4444] line-through opacity-75'
                          : isWinner
                            ? 'text-[#10B981]'
                            : 'text-white'
                      }`}
                    >
                      {cand.score.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* 5-Weight Visual Breakdown Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4 pt-4 border-t border-white/10">
                  {weights.map((w) => {
                    const pct = Math.min(100, Math.round((w.val / w.max) * 100));
                    return (
                      <div key={w.label} className="space-y-1.5">
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="text-[#A1A1AA]">{w.label}</span>
                          <span className="text-white tabular-nums">{w.val} pts</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              !cand.eligible
                                ? 'bg-[#EF4444]/60'
                                : isWinner
                                  ? 'bg-[#10B981]'
                                  : 'bg-white/75'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Split: Human-in-the-loop Requisitions/OCP Queue + Supplier Governance Directory */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Human-in-the-loop OCP Requisitions */}
        <section className="xl:col-span-6 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Requisiciones & Aprobación Humana de OCP
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Toda Orden de Compra de Materia Prima (OCP) exige aprobación explícita del analista de Compras.
              </p>
            </div>
            <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">
              {state.requisitions.length} reg.
            </span>
          </div>

          <div className="space-y-3">
            {state.requisitions.map((req) => {
              const mat = state.materials.find((m) => m.id === req.materialId);
              const sup = state.suppliers.find((s) => s.id === req.recommendedSupplierId);
              return (
                <div
                  key={req.id}
                  className="rounded-xl bg-[#060608] border border-white/10 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span className="text-white font-semibold">{req.id}</span>
                        {req.orderId && (
                          <span className="text-[#A1A1AA]">· {req.orderId}</span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-white mt-1">
                        {mat?.name ?? req.materialId} —{' '}
                        <span className="font-mono tabular-nums">
                          {req.quantity} {mat?.unit ?? ''}
                        </span>
                      </p>
                      <p className="text-xs text-[#A1A1AA] mt-0.5">
                        Proveedor recomendado: <span className="text-white">{sup?.name ?? req.recommendedSupplierId}</span> · Score{' '}
                        <span className="font-mono text-[#10B981]">{req.supplierScore}</span> · S/{' '}
                        <span className="font-mono tabular-nums">{req.totalCost.toLocaleString('es-PE')}</span>
                      </p>
                      <p className="text-[11px] text-[#A1A1AA] mt-1">{req.reason}</p>
                    </div>

                    <span
                      className={`font-mono text-[10px] px-2 py-0.5 rounded border whitespace-nowrap ${
                        req.status === 'RECIBIDA'
                          ? 'text-[#10B981] border-[#10B981]/35 bg-[#10B981]/10'
                          : 'text-[#F59E0B] border-[#F59E0B]/35 bg-[#F59E0B]/10'
                      }`}
                    >
                      {req.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
                    {req.status === 'PENDIENTE_APROBACION' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceRequisition(req.id, 'APROBAR')}
                        disabled={!canApproveOcp}
                        title={!canApproveOcp ? getRbacDenialMessage('APPROVE_OCP') : undefined}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#060608] hover:bg-white/90 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-medium transition-colors"
                      >
                        {canApproveOcp ? (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        ) : (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Aprobar Requisición</span>
                      </button>
                    )}

                    {req.status === 'APROBADA' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceRequisition(req.id, 'EMITIR_OCP')}
                        disabled={!canApproveOcp}
                        title={!canApproveOcp ? getRbacDenialMessage('APPROVE_OCP') : undefined}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white text-[#060608] hover:bg-white/90 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-medium transition-colors"
                      >
                        {!canApproveOcp && <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
                        <span>Emitir OCP a Proveedor</span>
                      </button>
                    )}

                    {req.status === 'OCP_EMITIDA' && (
                      <button
                        type="button"
                        onClick={() => onAdvanceRequisition(req.id, 'RECIBIR')}
                        disabled={!canReceiveLot}
                        title={!canReceiveLot ? getRbacDenialMessage('RECEIVE_LOT') : undefined}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-[#10B981]/40 bg-[#10B981]/15 text-[#10B981] hover:bg-[#10B981]/25 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-mono transition-colors"
                      >
                        {!canReceiveLot && <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
                        <span>Recibir Lote (Cuarentena)</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Supplier Homologation Directory */}
        <section className="xl:col-span-6 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Maestro de Proveedores & Gobernanza
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Homologación sanitaria, control de vigencia documental y trazabilidad de retrasos OTIF.
              </p>
            </div>
            <span className="font-mono text-xs text-[#A1A1AA] tabular-nums">
              {state.suppliers.length} prov.
            </span>
          </div>

          <div className="divide-y divide-white/10">
            {state.suppliers.map((sup) => {
              const docExpired = sup.docsExpiryDate < state.currentDate;
              const lowOtif = sup.otifScore < 85;
              return (
                <div key={sup.id} className="py-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                        <span className="text-white font-semibold">{sup.id}</span>
                        <span className="text-[#A1A1AA]">RUC {sup.ruc}</span>
                        <span
                          className={
                            sup.status === 'HOMOLOGADO' && !docExpired
                              ? 'text-[#10B981]'
                              : 'text-[#EF4444]'
                          }
                        >
                          {docExpired ? 'DOCS VENCIDOS' : sup.status}
                        </span>
                      </div>
                      <h3 className="text-sm font-medium text-white mt-0.5">
                        {sup.name}
                      </h3>
                      <p className="font-mono text-[11px] text-[#A1A1AA] tabular-nums mt-0.5">
                        OTIF{' '}
                        <span className={lowOtif ? 'text-[#F59E0B] font-semibold' : 'text-white'}>
                          {sup.otifScore}%
                        </span>{' '}
                        · Calidad {sup.qualityScore}% · Rechazos {sup.rejectedLots}/{sup.receivedLots} · Cert:{' '}
                        {sup.certifications.join(', ')}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {sup.status !== 'HOMOLOGADO' ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSupplier(sup.id, 'HOMOLOGADO', 'Re-homologación aprobada tras auditoría')
                        }
                        disabled={!canManageSupplier}
                        title={!canManageSupplier ? getRbacDenialMessage('MANAGE_SUPPLIER') : undefined}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#10B981]/35 bg-[#10B981]/10 text-[#10B981] hover:bg-[#10B981]/20 disabled:opacity-35 text-[11px] font-mono transition-colors"
                      >
                        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                        <span>Homologar</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateSupplier(sup.id, 'BLOQUEADO', 'Bloqueo preventivo de compras por desviación')
                        }
                        disabled={!canManageSupplier}
                        title={!canManageSupplier ? getRbacDenialMessage('MANAGE_SUPPLIER') : undefined}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#EF4444]/35 bg-[#EF4444]/10 text-[#EF4444] hover:bg-[#EF4444]/20 disabled:opacity-35 text-[11px] font-mono transition-colors"
                      >
                        <Ban className="w-3 h-3" aria-hidden="true" />
                        <span>Bloquear (T04)</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRecordDelay(sup.id)}
                      disabled={!canManageSupplier}
                      title={!canManageSupplier ? getRbacDenialMessage('MANAGE_SUPPLIER') : undefined}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-[#F59E0B]/35 bg-[#F59E0B]/10 text-[#F59E0B] hover:bg-[#F59E0B]/20 disabled:opacity-35 text-[11px] font-mono transition-colors"
                    >
                      <Clock className="w-3 h-3" aria-hidden="true" />
                      <span>Registrar retraso (T10)</span>
                    </button>

                    {lowOtif && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#F59E0B]">
                        <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                        OTIF &lt; 85%
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
