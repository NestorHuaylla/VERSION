import React from 'react';
import { AlertTriangle, ArrowUpRight, X } from 'lucide-react';
import type { KpiMetrics, OperationalAlert } from '../engine/types';
import type { ModuleId } from '../services/apiService';

interface KpiAlertsPanelProps {
  open: boolean;
  kpis: KpiMetrics;
  alerts: OperationalAlert[];
  onClose: () => void;
  onNavigateAlert: (moduleId: ModuleId, entityId: string) => void;
}

function mapAlertTabToModule(tab: OperationalAlert['targetTab']): ModuleId {
  switch (tab) {
    case 'orders':
      return 'orders-mrp';
    case 'suppliers':
      return 'procurement';
    case 'inventory':
    case 'production':
      return 'production';
    case 'quality':
      return 'quality';
    case 'shipping':
      return 'shipping';
    default:
      return 'orders-mrp';
  }
}

export function KpiAlertsPanel({
  open,
  kpis,
  alerts,
  onClose,
  onNavigateAlert,
}: KpiAlertsPanelProps) {
  if (!open) return null;

  const cards = [
    {
      label: 'OTIF Proveedores',
      value: kpis.otif !== null ? `${kpis.otif}%` : 'N/A',
      meta: 'Entregas a tiempo y completas',
      tone:
        kpis.otif !== null && kpis.otif >= 90
          ? 'text-[#10B981]'
          : 'text-[#F59E0B]',
    },
    {
      label: 'Fill Rate Comercial',
      value: kpis.fillRate !== null ? `${kpis.fillRate}%` : 'N/A',
      meta: 'Unidades atendidas / solicitadas',
      tone: 'text-[#10B981]',
    },
    {
      label: 'Supplier Defect Rate',
      value: kpis.supplierDefectRate !== null ? `${kpis.supplierDefectRate}%` : 'N/A',
      meta: 'Lotes rechazados / recibidos',
      tone:
        kpis.supplierDefectRate !== null && kpis.supplierDefectRate > 5
          ? 'text-[#EF4444]'
          : 'text-white',
    },
    {
      label: 'Stockout Rate',
      value: kpis.stockoutRate !== null ? `${kpis.stockoutRate}%` : 'N/A',
      meta: 'Solicitudes con quiebre MRP',
      tone:
        kpis.stockoutRate !== null && kpis.stockoutRate > 5
          ? 'text-[#EF4444]'
          : 'text-[#F59E0B]',
    },
  ];

  const criticalCount = alerts.filter((a) => a.severity === 'CRITICA').length;
  const warningCount = alerts.filter((a) => a.severity === 'ADVERTENCIA').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Panel de KPIs y Alertas de Torre de Control"
    >
      <div
        className="w-full max-w-xl h-full bg-[#0D0D11] border-l border-white/10 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <p className="font-mono text-[11px] text-[#A1A1AA]">
              TELEMETRÍA OPERATIVA EN TIEMPO REAL
            </p>
            <h2 className="text-xl font-semibold tracking-[-0.03em] text-white mt-0.5">
              KPIs & Alertas de Torre de Control
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de KPIs"
            className="p-2 rounded-full border border-white/10 text-[#A1A1AA] hover:text-white hover:border-white/30 transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* 4 Primary KPIs */}
        <div className="p-6 grid grid-cols-2 gap-3 border-b border-white/10">
          {cards.map((c) => (
            <div
              key={c.label}
              className="p-4 rounded-xl bg-[#060608] border border-white/10 space-y-1.5"
            >
              <div className="font-mono text-[10px] text-[#A1A1AA] uppercase tracking-wider">
                {c.label}
              </div>
              <div className={`font-mono text-2xl font-semibold tabular-nums ${c.tone}`}>
                {c.value}
              </div>
              <div className="text-[11px] text-[#A1A1AA]">{c.meta}</div>
            </div>
          ))}
        </div>

        {/* Active Alerts Feed */}
        <div className="px-6 py-3 border-b border-white/10 flex items-center justify-between font-mono text-[11px]">
          <span className="text-white">FEED DE ALERTAS ACTIVAS</span>
          <span className="tabular-nums text-[#A1A1AA]">
            <span className="text-[#EF4444]">{criticalCount} CRÍTICAS</span> ·{' '}
            <span className="text-[#F59E0B]">{warningCount} ADVERTENCIAS</span>
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-white/10 px-6 pb-12">
          {alerts.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#A1A1AA]">
              Operación nominal sin excepciones activas.
            </div>
          ) : (
            alerts.map((alert) => {
              const targetMod = mapAlertTabToModule(alert.targetTab);
              return (
                <div
                  key={alert.id}
                  className="py-4 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 font-mono text-[10px]">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          alert.severity === 'CRITICA'
                            ? 'text-[#EF4444]'
                            : 'text-[#F59E0B]'
                        }`}
                        aria-hidden="true"
                      />
                      <span
                        className={
                          alert.severity === 'CRITICA'
                            ? 'text-[#EF4444]'
                            : 'text-[#F59E0B]'
                        }
                      >
                        {alert.severity}
                      </span>
                      <span className="text-white/20">/</span>
                      <span className="text-[#A1A1AA]">{alert.category}</span>
                      <span className="text-white/20">/</span>
                      <span className="text-white">{alert.entityId}</span>
                    </div>
                    <p className="text-sm font-medium text-white">{alert.title}</p>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">{alert.detail}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onNavigateAlert(targetMod, alert.entityId);
                      onClose();
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-white/15 text-xs font-mono text-white hover:bg-white/[0.08] transition-colors whitespace-nowrap"
                  >
                    <span>Atender</span>
                    <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
