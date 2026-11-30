import React, { useMemo } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { AppState } from '../../engine/types';
import {
  buildSparklineGeometry,
  computeExecutiveSummaryMetrics,
  type ExecutiveMetricTone,
  type ExecutiveSparklineCardData,
} from '../../utils/executiveSummary';

interface ExecutiveSummaryPanelProps {
  state: AppState;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onSelectCard: (card: ExecutiveSparklineCardData) => void;
}

const TONE_STYLES: Record<
  ExecutiveMetricTone,
  {
    valueClass: string;
    deltaClass: string;
    stroke: string;
    fillTop: string;
  }
> = {
  nominal: {
    valueClass: 'text-[#F4F4F6]',
    deltaClass: 'text-[#34D399]',
    stroke: '#34D399',
    fillTop: 'rgba(52, 211, 153, 0.24)',
  },
  warning: {
    valueClass: 'text-[#F4F4F6]',
    deltaClass: 'text-[#FBBF24]',
    stroke: '#FBBF24',
    fillTop: 'rgba(251, 191, 36, 0.24)',
  },
  critical: {
    valueClass: 'text-[#F4F4F6]',
    deltaClass: 'text-[#F87171]',
    stroke: '#F87171',
    fillTop: 'rgba(248, 113, 113, 0.24)',
  },
};

export const ExecutiveSummaryPanel: React.FC<ExecutiveSummaryPanelProps> = ({
  state,
  collapsed,
  onToggleCollapsed,
  onSelectCard,
}) => {
  const cards = useMemo(() => computeExecutiveSummaryMetrics(state), [state]);

  return (
    <section
      aria-label="Executive Summary"
      data-testid="executive-summary-panel"
      className="lg:sticky lg:top-[64px] z-20 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 mt-3"
    >
      <div className="rounded-xl border border-white/[0.13] bg-[#0B0D14] shadow-[0_18px_48px_rgba(0,0,0,0.82)] overflow-hidden">
        {/* Compact Floating Header Strip */}
        <div className="flex items-center justify-between gap-4 border-b border-white/[0.07] px-4 py-2">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-xs font-semibold tracking-[-0.01em] text-[#E4E7EE] whitespace-nowrap shrink-0">
              Executive Summary
            </h2>
            <span aria-hidden="true" className="text-white/20 hidden sm:inline">
              ·
            </span>
            {collapsed ? (
              <div className="hidden sm:flex items-center gap-4 text-xs tabular-nums truncate">
                {cards.map((card) => {
                  const tone = TONE_STYLES[card.tone];
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => onSelectCard(card)}
                      className="inline-flex items-baseline gap-1.5 whitespace-nowrap text-[#9BA1B0] hover:text-white transition-colors"
                    >
                      <span>{card.title}:</span>
                      <span className={`font-mono font-semibold ${tone.deltaClass}`}>
                        {card.formattedValue}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <span className="hidden sm:inline text-[11px] text-[#8F96A6] tabular-nums truncate">
                Live operational metrics · {state.currentDate}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand executive summary' : 'Minimize executive summary'}
            className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium text-[#9BA1B0] transition-colors hover:bg-white/[0.06] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            <span>{collapsed ? 'Expand' : 'Minimize'}</span>
            {collapsed ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* 3 Hairline-Divided Interactive Sparkline Cards */}
        {!collapsed && (
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
            {cards.map((card) => {
              const tone = TONE_STYLES[card.tone];
              const geom = buildSparklineGeometry(card.series, 112, 32, 3);
              const gradientId = `exec-spark-${card.id}`;

              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onSelectCard(card)}
                  data-testid={`exec-card-${card.id}`}
                  className="group flex flex-col justify-between gap-1.5 px-4 py-3 text-left transition-colors hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
                >
                  {/* Top Row: Metric Name & Delta */}
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-xs font-medium text-[#A1A7B5] group-hover:text-[#F4F4F6] transition-colors truncate">
                      {card.title}
                    </span>
                    <span
                      className={`font-mono text-[11px] font-medium tabular-nums whitespace-nowrap shrink-0 ${tone.deltaClass}`}
                    >
                      {card.deltaLabel}
                    </span>
                  </div>

                  {/* Middle Row: Primary Tabular Value + Live SVG Sparkline */}
                  <div className="flex items-end justify-between gap-3 w-full">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span
                        className={`font-mono text-2xl font-semibold tracking-[-0.02em] tabular-nums leading-none ${tone.valueClass}`}
                      >
                        {card.formattedValue}
                      </span>
                      <span className="text-[11px] font-mono text-[#7E8597] whitespace-nowrap">
                        {card.unitLabel}
                      </span>
                    </div>

                    <svg
                      width={112}
                      height={32}
                      viewBox="0 0 112 32"
                      className="shrink-0 overflow-visible"
                      role="img"
                      aria-label={`${card.title} 7-period trend sparkline`}
                    >
                      <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={tone.fillTop} />
                          <stop offset="100%" stopColor="rgba(11, 13, 20, 0)" />
                        </linearGradient>
                      </defs>
                      <path d={geom.areaPath} fill={`url(#${gradientId})`} />
                      <path
                        d={geom.linePath}
                        fill="none"
                        stroke={tone.stroke}
                        strokeWidth={1.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx={geom.lastPoint.x}
                        cy={geom.lastPoint.y}
                        r={2.5}
                        fill={tone.stroke}
                      />
                    </svg>
                  </div>

                  {/* Bottom Row: Quiet Unboxed Operational Context */}
                  <p className="text-[11px] text-[#8F96A6] tabular-nums truncate w-full">
                    {card.contextLine}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
