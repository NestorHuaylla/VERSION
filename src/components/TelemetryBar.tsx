import React from 'react';
import { Cpu } from 'lucide-react';
import type { ActorRole } from '../engine/types';
import { CONTROL_TOWER_ROLES, type TelemetryRecord } from '../services/apiService';

interface TelemetryBarProps {
  telemetry: TelemetryRecord;
  activeRole: ActorRole;
  operationalDate: string;
}

export function TelemetryBar({
  telemetry,
  activeRole,
  operationalDate,
}: TelemetryBarProps) {
  const roleObj = CONTROL_TOWER_ROLES.find((r) => r.id === activeRole);

  return (
    <footer
      aria-label="Barra de telemetría algorítmica"
      className="fixed bottom-0 inset-x-0 z-40 h-9 border-t border-white/10 bg-[#060608]/95 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4 font-mono text-[11px]"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Cpu className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
        <span className="text-white font-medium truncate" data-testid="telemetry-algorithm">
          {telemetry.algorithm}
        </span>
        <span className="text-white/20" aria-hidden="true">|</span>
        <span className="text-[#A1A1AA] whitespace-nowrap" data-testid="telemetry-complexity">
          {telemetry.complexity}
        </span>
        <span className="text-white/20" aria-hidden="true">|</span>
        <span
          className="text-[#10B981] font-semibold tabular-nums whitespace-nowrap"
          data-testid="telemetry-duration"
        >
          {telemetry.durationUs} µs
        </span>
        <span className="hidden lg:inline text-white/20" aria-hidden="true">·</span>
        <span className="hidden lg:inline text-[#A1A1AA] truncate">
          {telemetry.summary}
        </span>
      </div>

      <div className="hidden sm:flex items-center gap-3 shrink-0 text-[#A1A1AA] tabular-nums">
        <span>ROL: {roleObj?.shortLabel.toUpperCase() ?? activeRole}</span>
        <span className="text-white/20" aria-hidden="true">|</span>
        <span>OP: {operationalDate}</span>
      </div>
    </footer>
  );
}
