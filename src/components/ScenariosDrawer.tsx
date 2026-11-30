import React from 'react';
import { CheckCircle2, Play, RotateCcw, X, XCircle } from 'lucide-react';
import {
  TEST_SCENARIOS,
  type ScenarioId,
} from '../services/apiService';
import { MinimalTooltip } from './MinimalTooltip';

export interface ScenarioRunStatus {
  ok: boolean;
  message: string;
  durationUs: number;
}

interface ScenariosDrawerProps {
  open: boolean;
  results: Partial<Record<ScenarioId, ScenarioRunStatus>>;
  onClose: () => void;
  onRunScenario: (id: ScenarioId) => void;
  onResetDemo: () => void;
}

export function ScenariosDrawer({
  open,
  results,
  onClose,
  onRunScenario,
  onResetDemo,
}: ScenariosDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Simulador de escenarios T01 a T10"
    >
      <div
        className="w-full max-w-lg h-full bg-[#0D0D11] border-l border-white/10 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] text-[#A1A1AA]">
              VERIFICACIÓN INTEGRAL · 10 CASOS OBLIGATORIOS
            </p>
            <h2 className="text-xl font-semibold tracking-[-0.03em] text-white mt-0.5">
              Simulador de Escenarios (T01–T10)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar simulador de escenarios"
            className="p-2 rounded-full border border-white/10 text-[#A1A1AA] hover:text-white hover:border-white/30 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-white/10 bg-[#060608]/60 flex items-center justify-between gap-3">
          <span className="text-xs text-[#A1A1AA]">
            Ejecuta cada caso en vivo sobre el estado operativo real.
          </span>
          <MinimalTooltip
            label="Reinicia órdenes, inventario y KPIs al estado inicial"
            side="bottom"
            align="end"
          >
            {(triggerProps) => (
              <button
                type="button"
                onClick={onResetDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/15 text-xs font-mono text-white hover:bg-white/[0.08] transition-colors whitespace-nowrap"
                {...triggerProps}
              >
                <RotateCcw
                  className="w-3.5 h-3.5 transition-transform duration-[420ms] ease-[cubic-bezier(0.77,0,0.175,1)] group-hover/tooltip:-rotate-45"
                  aria-hidden="true"
                />
                <span>Restaurar</span>
              </button>
            )}
          </MinimalTooltip>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/10 px-6 pb-12">
          {TEST_SCENARIOS.map((sc) => {
            const last = results[sc.id];
            return (
              <div key={sc.id} className="py-4 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="text-white font-semibold">{sc.id}</span>
                      <span className="text-white/20">/</span>
                      <span className="text-[#A1A1AA]">{sc.complexity}</span>
                    </div>
                    <h3 className="text-sm font-medium text-white mt-1">
                      {sc.title}
                    </h3>
                    <p className="text-xs text-[#A1A1AA] mt-0.5 leading-relaxed">
                      {sc.description}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRunScenario(sc.id)}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white text-[#060608] hover:bg-white/90 text-xs font-mono font-medium transition-colors whitespace-nowrap"
                    aria-label={`Ejecutar escenario ${sc.id}`}
                  >
                    <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                    <span>Ejecutar</span>
                  </button>
                </div>

                {last && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                      last.ok || sc.id === 'T08'
                        ? 'bg-[#10B981]/10 border-[#10B981]/30 text-white'
                        : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-white'
                    }`}
                  >
                    {last.ok || sc.id === 'T08' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug">{last.message}</p>
                      <p className="font-mono text-[10px] text-[#A1A1AA] mt-1 tabular-nums">
                        Tiempo medido: {last.durationUs} µs
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
