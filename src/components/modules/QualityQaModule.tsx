import React, { useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Download,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AppState } from '../../engine/types';
import {
  canRolePerform,
  getRbacDenialMessage,
  triggerCsvDownload,
} from '../../services/apiService';

interface QualityQaModuleProps {
  state: AppState;
  highlightEntityId?: string;
  onResolveInspection: (
    inspectionId: string,
    decision: 'LIBERADO' | 'RECHAZADO',
    reason: string
  ) => void;
  onAdvanceCapa: (ncId: string) => void;
}

export function QualityQaModule({
  state,
  highlightEntityId,
  onResolveInspection,
  onAdvanceCapa,
}: QualityQaModuleProps) {
  const [selectedInspId, setSelectedInspId] = useState<string>(
    state.inspections.find((i) => i.result === 'PENDIENTE')?.id ??
      state.inspections[0]?.id ??
      ''
  );
  const [reasonNote, setReasonNote] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  useEffect(() => {
    if (highlightEntityId) {
      const match = state.inspections.find(
        (i) => i.id === highlightEntityId || i.lotId === highlightEntityId
      );
      if (match) setSelectedInspId(match.id);
    }
  }, [highlightEntityId, state.inspections]);

  const selectedInspection =
    state.inspections.find((i) => i.id === selectedInspId) ?? state.inspections[0];

  const canInspect = canRolePerform(state.activeRole, 'QUALITY_DECISION');

  const handleDecision = (decision: 'LIBERADO' | 'RECHAZADO') => {
    if (!selectedInspection) return;
    if (!reasonNote.trim()) {
      setReasonError(
        'Motivo / evidencia física obligatoria para registrar dictamen en bitácora inmutable.'
      );
      return;
    }
    setReasonError(null);
    onResolveInspection(selectedInspection.id, decision, reasonNote);
    setReasonNote('');
  };

  const handleExportAudit = () => {
    triggerCsvDownload(
      `bitacora_auditoria_qa_${state.currentDate}.csv`,
      ['ID', 'Timestamp', 'Servicio', 'Accion', 'Entidad', 'Responsable', 'Rol', 'Detalle'],
      state.auditLog.map((e) => [
        e.id,
        e.timestamp,
        e.module,
        e.action,
        e.entityId,
        e.actor,
        e.role,
        e.detail,
      ])
    );
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-mono text-[11px] text-[#A1A1AA] tracking-wider">
            04 // CONTROL DE CALIDAD QA · HUMAN-IN-THE-LOOP · ISO 22000 & CAPA
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.04em] text-white mt-1">
            Calidad QA
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-3xl">
            Consola de inspección física para lotes de Materia Prima (MP) y Producto Terminado (PT). Todo dictamen exige motivo obligatorio, firma del rol <span className="font-mono text-white">CALIDAD</span> y abre CAPA automática ante rechazo.
          </p>
        </div>

        {!canInspect && (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#F59E0B] text-xs font-mono">
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Cambia el rol a Calidad o Admin para dictaminar</span>
          </div>
        )}
      </div>

      {/* Inspection Split: Queue (left) + Physical Human-in-the-Loop Console (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 rounded-2xl bg-[#0D0D11] border border-white/10 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between font-mono text-[11px] text-[#A1A1AA]">
            <span>LOTES EN INSPECCIÓN ({state.inspections.length})</span>
            <span>MP / PT</span>
          </div>
          <div className="divide-y divide-white/10 max-h-[540px] overflow-y-auto">
            {state.inspections.map((insp) => {
              const active = selectedInspection?.id === insp.id;
              const tone =
                insp.result === 'LIBERADO'
                  ? 'text-[#10B981] border-[#10B981]/35 bg-[#10B981]/10'
                  : insp.result === 'RECHAZADO'
                    ? 'text-[#EF4444] border-[#EF4444]/40 bg-[#EF4444]/10'
                    : 'text-[#F59E0B] border-[#F59E0B]/35 bg-[#F59E0B]/10';
              return (
                <button
                  key={insp.id}
                  type="button"
                  onClick={() => {
                    setSelectedInspId(insp.id);
                    setReasonError(null);
                  }}
                  className={`w-full px-5 py-4 text-left transition-colors ${
                    active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-xs">
                    <span className="text-white font-semibold">
                      {insp.lotId}
                      <span className="text-[#A1A1AA] font-normal ml-2">
                        {insp.type === 'MATERIA_PRIMA' ? 'MP' : 'PT'}
                      </span>
                    </span>
                    <span className={`text-[10px] px-2 py-0.5 rounded border ${tone}`}>
                      {insp.result}
                    </span>
                  </div>
                  <p className="text-xs text-white/90 mt-1.5">{insp.itemName}</p>
                  <p className="font-mono text-[10px] text-[#A1A1AA] mt-1">
                    {insp.id} · Inspector: {insp.inspector}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Human-in-the-loop Decision Console */}
        {selectedInspection && (
          <section className="xl:col-span-7 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-xs text-[#A1A1AA]">
                  <span className="text-white font-semibold">{selectedInspection.id}</span>
                  <span>/</span>
                  <span>LOTE {selectedInspection.lotId}</span>
                  <span>/</span>
                  <span>
                    {selectedInspection.type === 'MATERIA_PRIMA'
                      ? 'MATERIA PRIMA'
                      : 'PRODUCTO TERMINADO'}
                  </span>
                </div>
                <h2 className="text-xl font-semibold text-white mt-1">
                  {selectedInspection.itemName}
                </h2>
              </div>

              <span
                className={`font-mono text-xs px-3 py-1 rounded-full border ${
                  selectedInspection.result === 'LIBERADO'
                    ? 'text-[#10B981] border-[#10B981]/40 bg-[#10B981]/10'
                    : selectedInspection.result === 'RECHAZADO'
                      ? 'text-[#EF4444] border-[#EF4444]/40 bg-[#EF4444]/10'
                      : 'text-[#F59E0B] border-[#F59E0B]/40 bg-[#F59E0B]/10'
                }`}
              >
                {selectedInspection.result}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-[#060608] border border-white/10 space-y-1">
                <div className="font-mono text-[10px] text-[#A1A1AA]">
                  CRITERIOS DE ACEPTACIÓN (ISO 22000)
                </div>
                <p className="text-white leading-relaxed">{selectedInspection.criteria}</p>
              </div>
              <div className="p-4 rounded-xl bg-[#060608] border border-white/10 space-y-1">
                <div className="font-mono text-[10px] text-[#A1A1AA]">
                  DISPOSICIÓN Y EVIDENCIA ACTUAL
                </div>
                <p className="text-white leading-relaxed">{selectedInspection.disposition}</p>
                <p className="font-mono text-[11px] text-[#A1A1AA] pt-1">
                  {selectedInspection.evidenceNote}
                </p>
              </div>
            </div>

            {selectedInspection.result === 'PENDIENTE' ? (
              <div className="space-y-4 pt-2">
                <label className="block space-y-2">
                  <span className="font-mono text-xs text-white">
                    Criterio verificado / Motivo obligatorio del dictamen *
                  </span>
                  <textarea
                    rows={3}
                    value={reasonNote}
                    onChange={(e) => {
                      setReasonNote(e.target.value);
                      if (reasonError) setReasonError(null);
                    }}
                    placeholder="Ej.: Prueba de humedad 12.8% conforme a ficha técnica, certificado sanitario vigente y sellado íntegro..."
                    className="w-full px-4 py-3 rounded-xl bg-[#060608] border border-white/15 text-sm text-white placeholder:text-[#A1A1AA]/55 focus:outline-none focus:border-white/40"
                  />
                </label>

                {reasonError && (
                  <p className="text-xs text-[#EF4444] font-mono">{reasonError}</p>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => handleDecision('LIBERADO')}
                    disabled={!canInspect}
                    title={!canInspect ? getRbacDenialMessage('QUALITY_DECISION') : undefined}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#10B981] text-[#060608] hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-mono font-semibold transition-opacity"
                  >
                    {canInspect ? (
                      <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Lock className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>LIBERAR LOTE</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDecision('RECHAZADO')}
                    disabled={!canInspect}
                    title={!canInspect ? getRbacDenialMessage('QUALITY_DECISION') : undefined}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#EF4444] text-white hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-mono font-semibold transition-opacity"
                  >
                    {canInspect ? (
                      <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Lock className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>BLOQUEAR / RECHAZAR + CAPA</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#060608] border border-white/10 px-4 py-3 font-mono text-xs text-[#A1A1AA]">
                Dictamen cerrado por <span className="text-white">{selectedInspection.inspector}</span>
                {selectedInspection.inspectedAt && (
                  <span> el {selectedInspection.inspectedAt.slice(0, 19).replace('T', ' ')} UTC</span>
                )}
                . Registro sellado en bitácora de auditoría.
              </div>
            )}
          </section>
        )}
      </div>

      {/* Bottom Split: CAPA Register + Immutable Audit Trail */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div className="flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-[#EF4444]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">
                No Conformidades / CAPA ({state.nonConformities.length})
              </h2>
            </div>
          </div>

          <div className="space-y-3">
            {state.nonConformities.map((nc) => (
              <div
                key={nc.id}
                className="rounded-xl bg-[#060608] border border-white/10 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-xs">
                  <span className="text-white font-semibold">
                    {nc.id} · {nc.lotId}
                  </span>
                  <span
                    className={
                      nc.status === 'CERRADA'
                        ? 'text-[#10B981]'
                        : nc.severity === 'CRITICA'
                          ? 'text-[#EF4444]'
                          : 'text-[#F59E0B]'
                    }
                  >
                    {nc.status} ({nc.severity})
                  </span>
                </div>
                <p className="text-xs text-white/90">{nc.description}</p>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  Acción correctiva: {nc.actionPlan}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-white/[0.06] font-mono text-[11px] text-[#A1A1AA]">
                  <span>
                    Resp: {nc.responsible} · Vence {nc.dueDate}
                  </span>
                  {nc.status !== 'CERRADA' && (
                    <button
                      type="button"
                      onClick={() => onAdvanceCapa(nc.id)}
                      disabled={!canInspect}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-white/15 text-white hover:bg-white/[0.08] disabled:opacity-35 text-[10px]"
                    >
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      <span>{nc.status === 'ABIERTA' ? 'Iniciar acción' : 'Cerrar CAPA'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Immutable Audit Trail */}
        <section className="xl:col-span-7 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Bitácora de Auditoría Inmutable ({state.auditLog.length})
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Trazabilidad completa de usuario, rol, timestamp y evidencia por entidad.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExportAudit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/15 text-xs font-mono text-white hover:bg-white/[0.08] transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
              <span>Exportar CSV</span>
            </button>
          </div>

          <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 font-mono text-[10px] text-[#A1A1AA]">
                  <th className="py-2 pr-3">TIMESTAMP</th>
                  <th className="py-2 px-2">ACCIÓN</th>
                  <th className="py-2 px-2">ENTIDAD</th>
                  <th className="py-2 px-2">RESPONSABLE</th>
                  <th className="py-2 pl-2">DETALLE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {state.auditLog.slice(0, 18).map((entry) => (
                  <tr key={entry.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3 font-mono text-[10px] text-[#A1A1AA] whitespace-nowrap tabular-nums">
                      {entry.timestamp.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[10px] text-white whitespace-nowrap">
                      {entry.action}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[10px] text-[#10B981] whitespace-nowrap">
                      {entry.entityId}
                    </td>
                    <td className="py-2.5 px-2 text-[#A1A1AA] whitespace-nowrap">
                      {entry.actor}
                    </td>
                    <td className="py-2.5 pl-2 text-[#A1A1AA] max-w-xs truncate">
                      {entry.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
