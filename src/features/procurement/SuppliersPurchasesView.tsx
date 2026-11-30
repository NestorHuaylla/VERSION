import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  ShieldBan,
  ShieldCheck,
} from 'lucide-react';
import type { AppState, SupplierStatus } from '../../shared/types/domain';
import {
  buildPurchasesReportSpec,
  exportExecutiveCsv,
  exportExecutivePdf,
} from '../../shared/utils/reportExport';

interface SuppliersViewProps {
  state: AppState;
  selectedEntityId?: string;
  onSelectEntity: (id: string) => void;
  onUpdateSupplier: (id: string, status: SupplierStatus, reason: string) => void;
  onRecordDelay: (id: string) => void;
}

export const SuppliersView: React.FC<SuppliersViewProps> = ({
  state,
  selectedEntityId,
  onSelectEntity,
  onUpdateSupplier,
  onRecordDelay,
}) => {
  const sortedSuppliers = useMemo(() => {
    return state.suppliers.slice().sort((a, b) => {
      if (a.status === 'BLOQUEADO' && b.status !== 'BLOQUEADO') return 1;
      if (b.status === 'BLOQUEADO' && a.status !== 'BLOQUEADO') return -1;
      const scoreA = a.qualityScore * 0.45 + a.otifScore * 0.35 + a.complianceScore * 0.2;
      const scoreB = b.qualityScore * 0.45 + b.otifScore * 0.35 + b.complianceScore * 0.2;
      return scoreB - scoreA;
    });
  }, [state.suppliers]);

  const activeSupplier = useMemo(
    () => sortedSuppliers.find((s) => s.id === selectedEntityId) ?? sortedSuppliers[0],
    [sortedSuppliers, selectedEntityId]
  );

  const supplierOffers = useMemo(() => {
    if (!activeSupplier) return [];
    return state.offers
      .filter((o) => o.supplierId === activeSupplier.id)
      .map((o) => ({
        ...o,
        material: state.materials.find((m) => m.id === o.materialId),
      }));
  }, [activeSupplier, state.offers, state.materials]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left Supplier Data List */}
      <div
        data-scroll-list="suppliers-list"
        className="lg:col-span-7 space-y-2.5"
      >
        {sortedSuppliers.map((sup) => {
          const isSelected = activeSupplier?.id === sup.id;
          const composite = Math.round(
            sup.qualityScore * 0.45 + sup.otifScore * 0.35 + sup.complianceScore * 0.2
          );
          const isBlocked = sup.status === 'BLOQUEADO';
          const lowOtif = sup.otifScore < 85;

          return (
            <button
              key={sup.id}
              type="button"
              onClick={() => onSelectEntity(sup.id)}
              className={`w-full rounded-xl border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-white/35 bg-[#121520]/95'
                  : 'border-white/[0.08] bg-[#0B0D13]/76 hover:border-white/20 hover:bg-[#10131D]/92'
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-[11px] text-[#8F96A6]">{sup.id}</span>
                    <span className="text-white/20">·</span>
                    <span
                      className={`font-semibold ${
                        isBlocked
                          ? 'text-[#F87171]'
                          : lowOtif
                            ? 'text-[#FBBF24]'
                            : 'text-[#34D399]'
                      }`}
                    >
                      {isBlocked ? 'Bloqueado' : lowOtif ? 'Alerta OTIF' : 'Homologado'}
                    </span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold text-[#F4F4F6] truncate">
                    {sup.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#9BA1B0]">
                    {sup.category} · RUC {sup.ruc}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="font-mono text-lg font-semibold tabular-nums text-white">
                    {composite}
                    <span className="text-xs font-normal text-[#767D8F]">/100</span>
                  </p>
                  <p className="text-[11px] text-[#767D8F] tabular-nums">
                    Lead {sup.avgLeadTimeDays}d
                  </p>
                </div>
              </div>

              {/* Visual 3-Bar Score Breakdown */}
              <div className="mt-3 grid grid-cols-3 gap-3 border-t border-white/[0.07] pt-2.5">
                {[
                  { label: 'Calidad', value: sup.qualityScore },
                  { label: 'OTIF', value: sup.otifScore },
                  { label: 'Cumplim.', value: sup.complianceScore },
                ].map((metric) => (
                  <div key={metric.label}>
                    <div className="flex justify-between text-[11px] text-[#9BA1B0] tabular-nums">
                      <span>{metric.label}</span>
                      <span className="font-mono font-medium text-[#F4F4F6]">{metric.value}%</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          metric.value >= 90
                            ? 'bg-[#10B981]'
                            : metric.value >= 80
                              ? 'bg-[#F59E0B]'
                              : 'bg-[#EF4444]'
                        }`}
                        style={{ width: `${Math.min(100, metric.value)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      {/* Right Sticky Supplier Inspector */}
      {activeSupplier && (
        <aside className="lg:col-span-5 lg:sticky lg:top-[var(--workspace-sticky-top,206px)] lg:max-h-[calc(100vh-var(--workspace-sticky-top,206px)-1.25rem)] lg:overflow-y-auto rounded-xl border border-white/[0.09] bg-[#0B0D13]/82 p-5 space-y-4">
          <div className="border-b border-white/[0.08] pb-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[#8F96A6]">
                {activeSupplier.id} · RUC {activeSupplier.ruc}
              </span>
              <span
                className={`font-semibold ${
                  activeSupplier.status === 'HOMOLOGADO' ? 'text-[#34D399]' : 'text-[#F87171]'
                }`}
              >
                {activeSupplier.status}
              </span>
            </div>
            <h2 className="mt-1 text-base font-semibold text-white">{activeSupplier.name}</h2>
            <p className="mt-1 text-xs text-[#9BA1B0]">
              Certificaciones: {activeSupplier.certifications.join(', ')} · Vigencia doc.{' '}
              <span className="font-mono text-[#F4F4F6]">{activeSupplier.docsExpiryDate}</span>
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-3">
              <p className="text-[11px] text-[#9BA1B0]">Entregas OTIF</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                {activeSupplier.onTimeFullDeliveries}/{activeSupplier.totalDeliveries}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-3">
              <p className="text-[11px] text-[#9BA1B0]">Lotes rechazados</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F87171]">
                {activeSupplier.rejectedLots}
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] p-3">
              <p className="text-[11px] text-[#9BA1B0]">Lead promedio</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-white">
                {activeSupplier.avgLeadTimeDays} días
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#A1A7B5]">
              Catálogo de insumos ofertados ({supplierOffers.length})
            </h3>
            <div className="mt-2 space-y-2">
              {supplierOffers.map((offer) => (
                <div
                  key={`${offer.supplierId}-${offer.materialId}`}
                  className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-[#07080D]/80 px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[#F4F4F6] truncate">
                      {offer.material?.name ?? offer.materialId}
                    </p>
                    <p className="text-[11px] text-[#767D8F] tabular-nums">
                      Máx. {offer.maxQuantity.toLocaleString('es-PE')} {offer.material?.unit} ·{' '}
                      {offer.leadTimeDays} días
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-white tabular-nums shrink-0">
                    S/ {offer.unitPrice.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 1-Click Governance Controls */}
          <div className="flex flex-wrap gap-2 pt-1">
            {activeSupplier.status === 'HOMOLOGADO' ? (
              <button
                type="button"
                onClick={() =>
                  onUpdateSupplier(
                    activeSupplier.id,
                    'BLOQUEADO',
                    'Bloqueo preventivo desde panel de Aprovisionamiento y Proveedores.'
                  )
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#F87171]/40 bg-[#1B0D10] px-3.5 py-2.5 text-xs font-medium text-[#F87171] transition-colors hover:bg-[#291318]"
              >
                <ShieldBan className="h-3.5 w-3.5" aria-hidden="true" />
                Bloquear proveedor
              </button>
            ) : (
              <button
                type="button"
                onClick={() =>
                  onUpdateSupplier(
                    activeSupplier.id,
                    'HOMOLOGADO',
                    'Re-homologación aprobada con documentación sanitaria vigente.'
                  )
                }
                className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-3.5 py-2.5 text-xs font-semibold text-[#090A0F] transition-colors hover:bg-white"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Homologar proveedor
              </button>
            )}

            <button
              type="button"
              onClick={() => onRecordDelay(activeSupplier.id)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.12] bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-[#F4F4F6] transition-colors hover:bg-white/[0.10]"
            >
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Registrar retraso
            </button>
          </div>
        </aside>
      )}
    </div>
  );
};

interface PurchasesViewProps {
  state: AppState;
  onAdvanceRequisition: (reqId: string, action: 'APROBAR' | 'EMITIR_OCP' | 'RECIBIR') => void;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  state,
  onAdvanceRequisition,
}) => {
  const [lastExported, setLastExported] = useState<string | null>(null);

  const totalInvestment = useMemo(
    () => state.requisitions.reduce((sum, r) => sum + r.totalCost, 0),
    [state.requisitions]
  );

  const handleExportCsv = () => {
    const filename = exportExecutiveCsv(buildPurchasesReportSpec(state));
    setLastExported(filename);
  };

  const handleExportPdf = () => {
    const filename = exportExecutivePdf(buildPurchasesReportSpec(state));
    setLastExported(filename);
  };

  const columns = [
    {
      id: 'pending',
      title: 'Por aprobar',
      items: state.requisitions.filter(
        (r) => r.status === 'PENDIENTE_APROBACION' || r.status === 'APROBADA'
      ),
    },
    {
      id: 'issued',
      title: 'OCP emitida en tránsito',
      items: state.requisitions.filter((r) => r.status === 'OCP_EMITIDA'),
    },
    {
      id: 'received',
      title: 'Recibida en almacén',
      items: state.requisitions.filter((r) => r.status === 'RECIBIDA'),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Executive Export Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.09] bg-[#0B0D13]/78 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Reporte de Compras y Requisiciones (OCP)
          </h2>
          <p className="text-xs text-[#9BA1B0] tabular-nums">
            {state.requisitions.length} requisiciones registradas · Inversión comprometida S/{' '}
            {totalInvestment.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastExported && (
            <span role="status" className="text-xs font-medium text-[#34D399] mr-1">
              Descargado: {lastExported}
            </span>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.14] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#F4F4F6] transition-colors hover:bg-white/[0.10]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#A1A7B5]" aria-hidden="true" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-3.5 py-1.5 text-xs font-semibold text-[#090A0F] transition-colors hover:bg-white"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Exportar PDF
          </button>
        </div>
      </div>

      {/* 3-Column Requisitions Board (full visibility, zero clipped cards) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {columns.map((col) => (
          <div
            key={col.id}
            className="flex flex-col rounded-xl border border-white/[0.09] bg-[#0B0D13]/76"
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
              <h2 className="text-sm font-semibold text-white">{col.title}</h2>
              <span className="font-mono text-xs font-medium text-[#8F96A6] tabular-nums">
                {col.items.length}
              </span>
            </div>

            <div
              data-scroll-list={`purchases-${col.id}`}
              className="p-3.5 space-y-2.5"
            >
              {col.items.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#767D8F]">
                  Sin requisiciones en esta etapa.
                </p>
              ) : (
                col.items.map((req) => {
                  const mat = state.materials.find((m) => m.id === req.materialId);
                  const sup = state.suppliers.find((s) => s.id === req.recommendedSupplierId);
                  return (
                    <div
                      key={req.id}
                      className="rounded-lg border border-white/[0.08] bg-[#11141E]/90 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-white">{req.id}</span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#F4F4F6]">
                          S/ {req.totalCost.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div>
                        <p className="text-sm font-semibold text-[#F4F4F6]">
                          {mat?.name ?? req.materialId}
                        </p>
                        <p className="mt-0.5 text-xs text-[#9BA1B0] tabular-nums">
                          {req.quantity.toLocaleString('es-PE')} {mat?.unit ?? ''} ·{' '}
                          {sup?.name ?? req.recommendedSupplierId}
                        </p>
                      </div>

                      <p className="text-[11px] leading-relaxed text-[#767D8F]">{req.reason}</p>

                      <div className="flex items-center justify-between pt-1 gap-2">
                        <span className="text-[11px] font-mono text-[#9BA1B0] tabular-nums">
                          Score {req.supplierScore.toFixed(1)} · Meta {req.requiredDate}
                        </span>

                        {req.status === 'PENDIENTE_APROBACION' && (
                          <button
                            type="button"
                            onClick={() => onAdvanceRequisition(req.id, 'APROBAR')}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#F4F4F6] px-3 py-1.5 text-xs font-semibold text-[#090A0F] hover:bg-white"
                          >
                            Aprobar
                          </button>
                        )}

                        {req.status === 'APROBADA' && (
                          <button
                            type="button"
                            onClick={() => onAdvanceRequisition(req.id, 'EMITIR_OCP')}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#F4F4F6] px-3 py-1.5 text-xs font-semibold text-[#090A0F] hover:bg-white"
                          >
                            Emitir OCP
                          </button>
                        )}

                        {req.status === 'OCP_EMITIDA' && (
                          <button
                            type="button"
                            onClick={() => onAdvanceRequisition(req.id, 'RECIBIR')}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-white/25 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.10]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Confirmar recepción
                          </button>
                        )}

                        {req.status === 'RECIBIDA' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#34D399]">
                            <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Ingresada
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
