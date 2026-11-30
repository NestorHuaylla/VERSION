import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  PackagePlus,
  Play,
  TrendingDown,
} from 'lucide-react';
import type { AppState } from '../../engine/types';
import {
  addDays,
  calculateReorderPoint,
  daysBetween,
  FefoMinHeap,
} from '../../engine/algorithms';
import {
  buildStockDepletionCurve,
  canRolePerform,
  getRbacDenialMessage,
} from '../../services/apiService';

interface ProductionFefoModuleProps {
  state: AppState;
  highlightEntityId?: string;
  onExecuteStep: (poId: string, step: 'INICIAR' | 'COMPLETAR') => void;
  onReceiveLot: (payload: {
    materialId: string;
    supplierId: string;
    quantity: number;
    expiryDate: string;
    sourceDocument: string;
    location: string;
  }) => void;
}

export function ProductionFefoModule({
  state,
  highlightEntityId,
  onExecuteStep,
  onReceiveLot,
}: ProductionFefoModuleProps) {
  const [selectedMaterialId, setSelectedMaterialId] = useState<string>(
    state.materials[0]?.id ?? 'MAT-001'
  );
  const [showLotForm, setShowLotForm] = useState(false);
  const [lotMatId, setLotMatId] = useState('MAT-001');
  const [lotSupId, setLotSupId] = useState('PRV-001');
  const [lotQty, setLotQty] = useState(350);
  const [lotExp, setLotExp] = useState('2027-01-25');
  const [lotDoc, setLotDoc] = useState('GR-2026-9901');
  const [lotLoc, setLotLoc] = useState('ZONA-CUAR-02');

  const canOperatePlanta = canRolePerform(state.activeRole, 'EXECUTE_PRODUCTION');
  const canReceiveLot = canRolePerform(state.activeRole, 'RECEIVE_LOT');

  // 8-day horizontal Gantt axis
  const ganttDays = useMemo(
    () => Array.from({ length: 8 }, (_, idx) => addDays(state.currentDate, idx - 1)),
    [state.currentDate]
  );

  // FEFO Min-Heap extraction order for selected material (or all)
  const fefoQueue = useMemo(() => {
    const eligible = state.materialLots.filter(
      (l) =>
        l.materialId === selectedMaterialId &&
        l.status === 'LIBERADO' &&
        l.expiryDate >= state.currentDate &&
        l.quantity > 0
    );
    const heap = new FefoMinHeap(eligible);
    const ordered: typeof eligible = [];
    while (heap.size() > 0) {
      ordered.push(heap.extractMin()!);
    }

    const excluded = state.materialLots.filter(
      (l) =>
        l.materialId === selectedMaterialId &&
        !(l.status === 'LIBERADO' && l.expiryDate >= state.currentDate && l.quantity > 0)
    );
    return { ordered, excluded };
  }, [state.materialLots, state.currentDate, selectedMaterialId]);

  // Stock Depletion Curve SVG geometry
  const curveData = useMemo(
    () => buildStockDepletionCurve(state, selectedMaterialId, 8),
    [state, selectedMaterialId]
  );

  const selectedMat = state.materials.find((m) => m.id === selectedMaterialId);
  const ropValue = selectedMat ? calculateReorderPoint(selectedMat) : 0;

  const chartSvg = useMemo(() => {
    if (curveData.length === 0) return null;
    const width = 620;
    const height = 230;
    const padL = 52;
    const padR = 20;
    const padT = 22;
    const padB = 34;
    const innerW = width - padL - padR;
    const innerH = height - padT - padB;

    const maxVal = Math.max(
      ...curveData.map((p) => p.projectedStock),
      curveData[0].rop * 1.25,
      10
    );

    const toX = (idx: number) =>
      padL + (idx / Math.max(1, curveData.length - 1)) * innerW;
    const toY = (val: number) => padT + innerH - (val / maxVal) * innerH;

    const linePath = curveData
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.projectedStock).toFixed(1)}`)
      .join(' ');

    const areaPath = `${linePath} L ${toX(curveData.length - 1).toFixed(1)} ${(padT + innerH).toFixed(1)} L ${toX(0).toFixed(1)} ${(padT + innerH).toFixed(1)} Z`;

    const ropY = toY(curveData[0].rop);
    const safetyY = toY(curveData[0].safetyStock);
    const breachPoint = curveData.find((p) => p.projectedStock <= p.rop);

    return {
      width,
      height,
      padL,
      padT,
      innerH,
      maxVal,
      linePath,
      areaPath,
      ropY,
      safetyY,
      breachPoint,
      points: curveData.map((p, i) => ({
        ...p,
        x: toX(i),
        y: toY(p.projectedStock),
      })),
    };
  }, [curveData]);

  const handleSubmitLot = (e: React.FormEvent) => {
    e.preventDefault();
    onReceiveLot({
      materialId: lotMatId,
      supplierId: lotSupId,
      quantity: Number(lotQty) || 0,
      expiryDate: lotExp,
      sourceDocument: lotDoc,
      location: lotLoc,
    });
    setShowLotForm(false);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-mono text-[11px] text-[#A1A1AA] tracking-wider">
            03 // PLANIFICACIÓN EDD O(o log o) · COLA FEFO MIN-HEAP · CURVA ROP
          </p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-[-0.04em] text-white mt-1">
            Planta & FEFO
          </h1>
          <p className="text-sm text-[#A1A1AA] mt-2 max-w-3xl">
            Secuenciación horizontal por fecha más cercana (Earliest Due Date) con capacidad finita por línea, consumo estricto por vencimiento más próximo (Min-Heap FEFO) y curva de proyección contra Punto de Reposición.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowLotForm((v) => !v)}
          disabled={!canReceiveLot}
          title={!canReceiveLot ? getRbacDenialMessage('RECEIVE_LOT') : undefined}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/15 bg-[#0D0D11] hover:border-white/35 disabled:opacity-35 disabled:cursor-not-allowed text-xs font-mono text-white transition-colors whitespace-nowrap shrink-0"
        >
          {canReceiveLot ? (
            <PackagePlus className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          )}
          <span>Ingresar lote MP (Cuarentena)</span>
        </button>
      </div>

      {/* Inline Receive Lot Form */}
      {showLotForm && (
        <form
          onSubmit={handleSubmitLot}
          className="rounded-2xl bg-[#0D0D11] border border-white/15 p-5 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end"
        >
          <label className="space-y-1 text-xs">
            <span className="font-mono text-[10px] text-[#A1A1AA]">MATERIAL</span>
            <select
              value={lotMatId}
              onChange={(e) => setLotMatId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[#060608] border border-white/15 text-white text-xs"
            >
              {state.materials.map((m) => (
                <option key={m.id} value={m.id} className="bg-[#0D0D11]">
                  {m.id} — {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-mono text-[10px] text-[#A1A1AA]">PROVEEDOR</span>
            <select
              value={lotSupId}
              onChange={(e) => setLotSupId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[#060608] border border-white/15 text-white text-xs"
            >
              {state.suppliers.map((s) => (
                <option key={s.id} value={s.id} className="bg-[#0D0D11]">
                  {s.id} — {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-mono text-[10px] text-[#A1A1AA]">CANTIDAD</span>
            <input
              type="number"
              min={1}
              required
              value={lotQty}
              onChange={(e) => setLotQty(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-mono text-[10px] text-[#A1A1AA]">VENCIMIENTO</span>
            <input
              type="date"
              required
              value={lotExp}
              onChange={(e) => setLotExp(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-mono text-[10px] text-[#A1A1AA]">GUÍA / DOC</span>
            <input
              type="text"
              required
              value={lotDoc}
              onChange={(e) => setLotDoc(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs"
            />
          </label>
          <button
            type="submit"
            className="px-4 py-2 rounded-full bg-white text-[#060608] hover:bg-white/90 text-xs font-medium whitespace-nowrap"
          >
            Ingresar a Cuarentena
          </button>
        </form>
      )}

      {/* EDD Horizontal Finite-Capacity Gantt Timeline */}
      <section className="rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              Timeline Gantt Horizontal — Secuenciación EDD con Capacidad Finita
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Las órdenes se asignan en cada línea productiva priorizando estrictamente la fecha de vencimiento más próxima (<span className="font-mono text-white">dueDate</span>).
            </p>
          </div>
          <div className="flex items-center gap-3 font-mono text-[10px]">
            <span className="text-[#10B981]">● En plazo / Completada</span>
            <span className="text-[#F59E0B]">● En proceso</span>
            <span className="text-[#EF4444]">● Conflicto capacidad</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[920px] rounded-xl border border-white/10 bg-[#060608] overflow-hidden">
            {/* Date Header */}
            <div className="grid grid-cols-12 border-b border-white/10 font-mono text-[10px] text-[#A1A1AA] tabular-nums">
              <div className="col-span-3 px-4 py-2.5 border-r border-white/10">
                LÍNEA PRODUCTIVA (CAP./DÍA)
              </div>
              <div className="col-span-7 grid grid-cols-8 border-r border-white/10">
                {ganttDays.map((day) => (
                  <div
                    key={day}
                    className={`px-2 py-2.5 text-center border-r border-white/[0.06] last:border-r-0 ${
                      day === state.currentDate ? 'bg-white/[0.08] text-white font-semibold' : ''
                    }`}
                  >
                    {day.slice(5)}
                  </div>
                ))}
              </div>
              <div className="col-span-2 px-3 py-2.5 text-right">ACCIÓN PLANTA</div>
            </div>

            {/* Line Rows */}
            {state.lines.map((line) => {
              const lineOrders = state.productionOrders.filter((p) => p.lineId === line.id);
              return (
                <div
                  key={line.id}
                  className="grid grid-cols-12 border-b border-white/10 last:border-b-0 min-h-[78px]"
                >
                  <div className="col-span-3 px-4 py-3 border-r border-white/10 flex flex-col justify-center">
                    <span className="font-mono text-xs font-semibold text-white">
                      {line.id}
                    </span>
                    <span className="text-xs text-[#A1A1AA] truncate">{line.name}</span>
                    <span className="font-mono text-[10px] text-[#A1A1AA] tabular-nums mt-0.5">
                      Cap: {line.dailyCapacityUnits} und/día
                    </span>
                  </div>

                  <div className="col-span-9 divide-y divide-white/[0.06]">
                    {lineOrders.length === 0 ? (
                      <div className="h-full flex items-center px-4 text-xs font-mono text-[#A1A1AA]/50">
                        Sin órdenes asignadas
                      </div>
                    ) : (
                      lineOrders.map((po) => {
                        const startIdx = Math.max(
                          0,
                          Math.min(7, daysBetween(ganttDays[0], po.plannedStartDate))
                        );
                        const duration = Math.max(
                          1,
                          daysBetween(po.plannedStartDate, po.plannedEndDate)
                        );
                        const widthSpan = Math.min(8 - startIdx, duration);
                        const leftPct = (startIdx / 8) * 100;
                        const widthPct = Math.max(24, (widthSpan / 8) * 100);
                        const isHighlighted = highlightEntityId === po.id;

                        const barTone = !po.feasible
                          ? 'bg-[#EF4444]/15 border-[#EF4444]/60 text-white'
                          : po.status === 'COMPLETADA'
                            ? 'bg-[#10B981]/15 border-[#10B981]/50 text-white'
                            : po.status === 'EN_PROCESO'
                              ? 'bg-[#F59E0B]/15 border-[#F59E0B]/55 text-white'
                              : 'bg-white/[0.08] border-white/25 text-white';

                        return (
                          <div
                            key={po.id}
                            className="grid grid-cols-9 min-h-[66px] items-center"
                          >
                            {/* 8-day proportional timeline */}
                            <div className="col-span-7 relative h-full px-2 py-2 border-r border-white/10 flex items-center">
                              <div
                                className="pointer-events-none absolute inset-0 grid grid-cols-8"
                                aria-hidden="true"
                              >
                                {ganttDays.map((d) => (
                                  <div
                                    key={d}
                                    className={`border-r border-white/[0.05] last:border-r-0 ${
                                      d === state.currentDate ? 'bg-white/[0.03]' : ''
                                    }`}
                                  />
                                ))}
                              </div>

                              <div
                                style={{
                                  left: `${leftPct}%`,
                                  width: `${Math.min(100 - leftPct, widthPct)}%`,
                                }}
                                className={`relative rounded-lg border px-3 py-1.5 ${barTone} ${
                                  isHighlighted ? 'ring-1 ring-white' : ''
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-semibold whitespace-nowrap">
                                  <span>
                                    {po.status === 'COMPLETADA' ? 'DONE' : `EDD #${po.eddSequence}`} · {po.id}
                                  </span>
                                </div>
                                <div className="font-mono text-[10px] text-[#A1A1AA] tabular-nums whitespace-nowrap">
                                  {po.quantity} und · Meta {po.dueDate}
                                </div>
                              </div>
                            </div>

                            {/* Dedicated right-hand action column */}
                            <div className="col-span-2 px-3 py-2 flex items-center justify-end">
                              {po.status === 'PROGRAMADA' && (
                                <button
                                  type="button"
                                  onClick={() => onExecuteStep(po.id, 'INICIAR')}
                                  disabled={!canOperatePlanta}
                                  title={
                                    !canOperatePlanta
                                      ? getRbacDenialMessage('EXECUTE_PRODUCTION')
                                      : 'Iniciar producción consumiendo lotes vía FEFO Min-Heap'
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#060608] hover:bg-white/90 disabled:opacity-35 text-[11px] font-mono font-semibold whitespace-nowrap"
                                >
                                  <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                                  <span>Iniciar FEFO</span>
                                </button>
                              )}
                              {po.status === 'EN_PROCESO' && (
                                <button
                                  type="button"
                                  onClick={() => onExecuteStep(po.id, 'COMPLETAR')}
                                  disabled={!canOperatePlanta}
                                  title={
                                    !canOperatePlanta
                                      ? getRbacDenialMessage('EXECUTE_PRODUCTION')
                                      : 'Completar OP y enviar lote PT a inspección QA'
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#10B981] text-[#060608] hover:opacity-90 disabled:opacity-35 text-[11px] font-mono font-semibold whitespace-nowrap"
                                >
                                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                  <span>Completar OP</span>
                                </button>
                              )}
                              {po.status === 'COMPLETADA' && (
                                <span className="font-mono text-[10px] text-[#10B981]">
                                  COMPLETADA
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom Split: FEFO Min-Heap Visual Queue + SVG Stock Depletion Curve vs ROP */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* FEFO Min-Heap Priority Queue */}
        <section className="xl:col-span-6 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <h2 className="text-base font-semibold text-white">
                Cola Visual FEFO (Min-Heap por Caducidad)
              </h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">
                Extrae primero el lote vigente más próximo a vencer; bloquea vencidos o no liberados por QA.
              </p>
            </div>
            <select
              aria-label="Seleccionar materia prima para FEFO y curva de stock"
              value={selectedMaterialId}
              onChange={(e) => setSelectedMaterialId(e.target.value)}
              className="px-3 py-1.5 rounded-lg bg-[#060608] border border-white/15 text-white font-mono text-xs focus:outline-none"
            >
              {state.materials.map((m) => (
                <option key={m.id} value={m.id} className="bg-[#0D0D11]">
                  {m.id} — {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2.5">
            {fefoQueue.ordered.map((lot, idx) => {
              const daysLeft = daysBetween(state.currentDate, lot.expiryDate);
              const urgent = daysLeft <= 10;
              return (
                <div
                  key={lot.id}
                  className={`rounded-xl border p-4 flex items-center justify-between gap-4 ${
                    idx === 0
                      ? 'bg-[#10B981]/[0.07] border-[#10B981]/45'
                      : 'bg-[#060608] border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="px-1.5 py-0.5 rounded bg-white text-[#060608] font-semibold text-[10px]">
                        HEAP #{idx + 1}
                      </span>
                      <span className="text-white font-semibold">{lot.id}</span>
                      <span className="text-[#10B981]">LIBERADO</span>
                    </div>
                    <p className="font-mono text-[11px] text-[#A1A1AA] mt-1 tabular-nums">
                      Ubicación {lot.location} · Ingreso {lot.receivedDate} · Doc {lot.sourceDocument}
                    </p>
                  </div>

                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className="text-sm font-semibold text-white">
                      {lot.quantity} {selectedMat?.unit ?? ''}
                    </div>
                    <div className={`text-[11px] ${urgent ? 'text-[#F59E0B]' : 'text-[#A1A1AA]'}`}>
                      Vence {lot.expiryDate} ({daysLeft}d)
                    </div>
                  </div>
                </div>
              );
            })}

            {fefoQueue.excluded.map((lot) => {
              const isExpired = lot.expiryDate < state.currentDate;
              return (
                <div
                  key={lot.id}
                  className="rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/[0.05] p-4 flex items-center justify-between gap-4 opacity-85"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <Lock className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                      <span className="text-white font-semibold">{lot.id}</span>
                      <span className="text-[#EF4444]">
                        {isExpired ? 'VENCIDO / EXCLUIDO' : `${lot.status} (NO CONSUMIBLE)`}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[#A1A1AA] mt-1">
                      Excluido físicamente del Min-Heap FEFO y del cálculo MRP.
                    </p>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div className="text-sm text-[#A1A1AA] line-through">
                      {lot.quantity} {selectedMat?.unit ?? ''}
                    </div>
                    <div className="text-[11px] text-[#EF4444]">{lot.expiryDate}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Stock Depletion Curve SVG Chart */}
        <section className="xl:col-span-6 rounded-2xl bg-[#0D0D11] border border-white/10 p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Curva de Caída de Stock vs Punto de Reposición (ROP)
                </h2>
              </div>
              <p className="font-mono text-[11px] text-[#A1A1AA] mt-1 tabular-nums">
                {selectedMat?.name} · Demanda {selectedMat?.avgDailyDemand} {selectedMat?.unit}/día · Lead time{' '}
                {selectedMat?.leadTimeDays}d · ROP = {ropValue} {selectedMat?.unit}
              </p>
            </div>
            {chartSvg?.breachPoint && (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#EF4444] whitespace-nowrap">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                CRUCE ROP: {chartSvg.breachPoint.date.slice(5)}
              </span>
            )}
          </div>

          {chartSvg && (
            <div className="rounded-xl bg-[#060608] border border-white/10 p-4">
              <svg
                viewBox={`0 0 ${chartSvg.width} ${chartSvg.height}`}
                className="w-full h-auto"
                role="img"
                aria-label={`Curva proyectada de caída de stock para ${selectedMat?.name}`}
              >
                <defs>
                  <linearGradient id="stockFillGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {/* Horizontal Y reference lines */}
                {[0, 0.5, 1].map((ratio) => {
                  const y = chartSvg.padT + chartSvg.innerH * (1 - ratio);
                  const val = Math.round(chartSvg.maxVal * ratio);
                  return (
                    <g key={ratio}>
                      <line
                        x1={chartSvg.padL}
                        y1={y}
                        x2={chartSvg.width - 20}
                        y2={y}
                        stroke="rgba(255,255,255,0.07)"
                        strokeWidth="1"
                      />
                      <text
                        x={chartSvg.padL - 8}
                        y={y + 3}
                        textAnchor="end"
                        fill="#A1A1AA"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Safety Stock subtle amber line */}
                <line
                  x1={chartSvg.padL}
                  y1={chartSvg.safetyY}
                  x2={chartSvg.width - 20}
                  y2={chartSvg.safetyY}
                  stroke="#F59E0B"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />

                {/* Dashed Crimson ROP Line */}
                <line
                  x1={chartSvg.padL}
                  y1={chartSvg.ropY}
                  x2={chartSvg.width - 20}
                  y2={chartSvg.ropY}
                  stroke="#EF4444"
                  strokeWidth="1.6"
                  strokeDasharray="6 4"
                />
                <text
                  x={chartSvg.width - 24}
                  y={chartSvg.ropY - 6}
                  textAnchor="end"
                  fill="#EF4444"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono"
                  fontWeight="600"
                >
                  ROP {ropValue} {selectedMat?.unit}
                </text>

                {/* Stock Depletion Area & Curve */}
                <path d={chartSvg.areaPath} fill="url(#stockFillGrad)" />
                <path
                  d={chartSvg.linePath}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />

                {/* Data Points & X Axis Dates */}
                {chartSvg.points.map((pt) => {
                  const belowRop = pt.projectedStock <= pt.rop;
                  return (
                    <g key={pt.date}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={belowRop ? 4 : 3.2}
                        fill={belowRop ? '#EF4444' : '#10B981'}
                        stroke="#060608"
                        strokeWidth="1.5"
                      />
                      <text
                        x={pt.x}
                        y={chartSvg.height - 10}
                        textAnchor="middle"
                        fill="#A1A1AA"
                        fontSize="9"
                        fontFamily="JetBrains Mono"
                      >
                        {pt.date.slice(5)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
