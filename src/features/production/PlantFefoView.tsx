import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Play,
} from 'lucide-react';
import type { AppState } from '../../shared/types/domain';
import {
  buildPlantFefoReportSpec,
  exportExecutiveCsv,
  exportExecutivePdf,
} from '../../shared/utils/reportExport';

interface PlantFefoViewProps {
  state: AppState;
  onExecuteStep: (poId: string, step: 'INICIAR' | 'COMPLETAR') => void;
}

export const PlantFefoView: React.FC<PlantFefoViewProps> = ({
  state,
  onExecuteStep,
}) => {
  const [lastExported, setLastExported] = useState<string | null>(null);

  const fefoQueue = useMemo(() => {
    return state.materialLots
      .filter((l) => l.status === 'LIBERADO' && l.quantity > 0)
      .slice()
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [state.materialLots]);

  const liberatedLotsCount = useMemo(
    () => state.materialLots.filter((l) => l.status === 'LIBERADO' && l.quantity > 0).length,
    [state.materialLots]
  );

  const handleExportCsv = () => {
    const filename = exportExecutiveCsv(buildPlantFefoReportSpec(state));
    setLastExported(filename);
  };

  const handleExportPdf = () => {
    const filename = exportExecutivePdf(buildPlantFefoReportSpec(state));
    setLastExported(filename);
  };

  return (
    <div className="space-y-4">
      {/* Executive Export Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.09] bg-[#0B0D13]/78 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Reporte de Planta EDD y Cola Prioritaria FEFO
          </h2>
          <p className="text-xs text-[#9BA1B0] tabular-nums">
            {state.productionOrders.length} órdenes de producción en {state.lines.length} líneas ·{' '}
            {liberatedLotsCount} lotes liberados en cola FEFO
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

      {/* EDD Production Lines + Sticky FEFO Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: EDD Production Lines & Orders Data List */}
        <div
          data-scroll-list="plant-edd-list"
          className="lg:col-span-7 space-y-3.5"
        >
          {state.lines.map((line) => {
            const lineOrders = state.productionOrders
              .filter((po) => po.lineId === line.id)
              .slice()
              .sort((a, b) => a.eddSequence - b.eddSequence);

            const activeUnits = lineOrders
              .filter((po) => po.status !== 'COMPLETADA')
              .reduce((s, po) => s + po.quantity, 0);
            const loadPct = Math.min(
              100,
              Math.round((activeUnits / Math.max(1, line.dailyCapacityUnits)) * 100)
            );

            return (
              <div
                key={line.id}
                className="rounded-xl border border-white/[0.09] bg-[#0B0D13]/76 p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-white">{line.name}</h2>
                    <p className="text-xs text-[#9BA1B0]">
                      {line.category} · Capacidad {line.dailyCapacityUnits.toLocaleString('es-PE')}{' '}
                      und/día
                    </p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-white">
                    Carga {loadPct}%
                  </span>
                </div>

                <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      loadPct > 90
                        ? 'bg-[#EF4444]'
                        : loadPct > 70
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#10B981]'
                    }`}
                    style={{ width: `${loadPct}%` }}
                  />
                </div>

                <div className="space-y-2 pt-0.5">
                  {lineOrders.map((po) => {
                    const product = state.products.find((p) => p.id === po.productId);
                    return (
                      <div
                        key={po.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#11141E]/88 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-mono font-semibold text-white">{po.id}</span>
                            <span className="text-white/20">·</span>
                            <span className="font-mono text-[#9BA1B0]">OCS {po.orderId}</span>
                            <span className="text-white/20">·</span>
                            <span
                              className={`font-semibold ${
                                po.status === 'COMPLETADA'
                                  ? 'text-[#34D399]'
                                  : po.status === 'EN_PROCESO'
                                    ? 'text-[#FBBF24]'
                                    : 'text-[#D4D8E2]'
                              }`}
                            >
                              {po.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="mt-0.5 text-sm font-medium text-[#F4F4F6] truncate">
                            {product?.name ?? po.productId} ({po.quantity.toLocaleString('es-PE')} und)
                          </p>
                          <p className="text-[11px] font-mono text-[#767D8F] tabular-nums">
                            EDD #{po.eddSequence} · Plan {po.plannedStartDate} → {po.plannedEndDate}{' '}
                            · Meta {po.dueDate}
                          </p>
                        </div>

                        <div className="shrink-0">
                          {po.status === 'PROGRAMADA' && (
                            <button
                              type="button"
                              onClick={() => onExecuteStep(po.id, 'INICIAR')}
                              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#F4F4F6] px-3 py-1.5 text-xs font-semibold text-[#090A0F] hover:bg-white"
                            >
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              Iniciar con FEFO
                            </button>
                          )}
                          {po.status === 'EN_PROCESO' && (
                            <button
                              type="button"
                              onClick={() => onExecuteStep(po.id, 'COMPLETAR')}
                              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white hover:bg-white/[0.10]"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Finalizar lote PT
                            </button>
                          )}
                          {po.status === 'COMPLETADA' && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#34D399]">
                              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                              {po.finishedLotId ?? 'Completada'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: FEFO Nearest-Expiry Queue Panel */}
        <aside className="lg:col-span-5 lg:sticky lg:top-[var(--workspace-sticky-top,206px)] lg:max-h-[calc(100vh-var(--workspace-sticky-top,206px)-1.25rem)] flex flex-col rounded-xl border border-white/[0.09] bg-[#0B0D13]/82 overflow-hidden">
          <div className="shrink-0 border-b border-white/[0.08] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-white">
              Cola prioritaria de consumo FEFO
            </h2>
            <p className="mt-0.5 text-xs text-[#9BA1B0]">
              Lotes liberados ordenados por fecha de vencimiento más próxima (First-Expired, First-Out).
            </p>
          </div>

          <div
            data-scroll-list="plant-fefo-queue"
            className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2"
          >
            {fefoQueue.map((lot, idx) => {
              const mat = state.materials.find((m) => m.id === lot.materialId);
              const urgent = lot.expiryDate <= '2026-12-05';
              return (
                <div
                  key={lot.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#11141E]/85 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-[#767D8F]">#{idx + 1}</span>
                      <span className="font-mono font-semibold text-white">{lot.id}</span>
                      <span
                        className={`font-mono text-[11px] font-semibold ${
                          urgent ? 'text-[#FBBF24]' : 'text-[#34D399]'
                        }`}
                      >
                        Vence {lot.expiryDate}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-[#F4F4F6] truncate">
                      {mat?.name ?? lot.materialId}
                    </p>
                    <p className="text-[11px] text-[#767D8F]">{lot.location}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-white shrink-0">
                    {lot.quantity} {mat?.unit ?? ''}
                  </span>
                </div>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
};
