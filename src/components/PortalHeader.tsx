import React from 'react';
import {
  Bell,
  Command,
  FlaskConical,
  LayoutGrid,
  ShieldCheck,
} from 'lucide-react';
import type { ActorRole } from '../engine/types';
import { CONTROL_TOWER_ROLES, type ModuleId } from '../services/apiService';
import { SHOWCASE_MODULES } from './MetalabShowcase';

interface PortalHeaderProps {
  activeModule: ModuleId;
  activeRole: ActorRole;
  alertsCount: number;
  criticalAlertsCount: number;
  onSelectModule: (id: ModuleId) => void;
  onReturnShowcase: () => void;
  onRoleChange: (role: ActorRole) => void;
  onOpenCommandPalette: () => void;
  onOpenScenarios: () => void;
  onToggleKpiPanel: () => void;
}

export function PortalHeader({
  activeModule,
  activeRole,
  alertsCount,
  criticalAlertsCount,
  onSelectModule,
  onReturnShowcase,
  onRoleChange,
  onOpenCommandPalette,
  onOpenScenarios,
  onToggleKpiPanel,
}: PortalHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060608]/90 backdrop-blur-xl">
      <div className="max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Left: Return to Metalab Showcase */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onReturnShowcase}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0D0D11] border border-white/10 hover:border-white/30 text-xs font-mono text-white transition-colors whitespace-nowrap"
            aria-label="Volver al Showcase principal"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
            <span>Produccion-Proveedores</span>
          </button>
        </div>

        {/* Center: Floating Portal Menu Capsule for instant 01-05 switching */}
        <nav
          aria-label="Navegación de módulos Portal Menu"
          className="hidden xl:flex items-center gap-1 p-1 rounded-full bg-[#0D0D11] border border-white/10"
        >
          {SHOWCASE_MODULES.map((mod) => {
            const active = activeModule === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => onSelectModule(mod.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs transition-all duration-200 whitespace-nowrap flex items-center gap-1.5 ${
                  active
                    ? 'bg-white text-[#060608] font-medium'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-white/[0.06]'
                }`}
              >
                <span className={`font-mono text-[10px] ${active ? 'text-[#060608]/70' : 'text-[#A1A1AA]/70'}`}>
                  {mod.index}
                </span>
                <span>{mod.shortTitle}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Role Selector (RNF-02), KPIs/Alerts, T01-T10 Drawer, Ctrl+K */}
        <div className="flex items-center gap-2 shrink-0">
          <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0D0D11] border border-white/10 text-xs">
            <ShieldCheck className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
            <span className="sr-only">Rol activo</span>
            <select
              aria-label="Selector de rol activo"
              value={activeRole}
              onChange={(e) => onRoleChange(e.target.value as ActorRole)}
              className="bg-transparent text-white font-mono text-[11px] focus:outline-none pr-1"
            >
              {CONTROL_TOWER_ROLES.map((r) => (
                <option key={r.id} value={r.id} className="bg-[#0D0D11] text-white">
                  {r.shortLabel}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={onToggleKpiPanel}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-mono transition-colors whitespace-nowrap ${
              criticalAlertsCount > 0
                ? 'bg-[#EF4444]/10 border-[#EF4444]/40 text-[#EF4444] hover:bg-[#EF4444]/15'
                : 'bg-[#0D0D11] border-white/10 text-white hover:border-white/25'
            }`}
            aria-label="Abrir panel de KPIs y alertas"
          >
            <Bell className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="tabular-nums">
              {criticalAlertsCount > 0 ? `${criticalAlertsCount} CRÍT` : `${alertsCount}`}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenScenarios}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0D0D11] border border-white/10 hover:border-white/30 text-xs font-mono text-white transition-colors whitespace-nowrap"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
            <span className="hidden sm:inline">T01–T10</span>
          </button>

          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white text-[#060608] hover:bg-white/90 text-xs font-mono font-medium transition-colors whitespace-nowrap"
            aria-label="Abrir paleta de comandos Ctrl+K"
          >
            <Command className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Ctrl+K</span>
          </button>
        </div>
      </div>

      {/* Compact sub-strip for tablet/mobile module switching */}
      <div className="xl:hidden border-t border-white/10 px-4 py-2 overflow-x-auto flex items-center gap-1.5">
        {SHOWCASE_MODULES.map((mod) => {
          const active = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              className={`px-3 py-1 rounded-full text-xs whitespace-nowrap transition-colors ${
                active
                  ? 'bg-white text-[#060608] font-medium'
                  : 'text-[#A1A1AA] bg-[#0D0D11] border border-white/10'
              }`}
            >
              {mod.index} {mod.shortTitle}
            </button>
          );
        })}
      </div>
    </header>
  );
}
