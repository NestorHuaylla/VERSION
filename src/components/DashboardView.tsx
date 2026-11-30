import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, Download, RotateCcw } from 'lucide-react';
import type { AppState, AppTab, KpiMetrics, OperationalAlert } from '../engine/types';
import { calculateReorderPoint, evaluateSupplierCandidates, FefoMinHeap } from '../engine/algorithms';
import heroSculpture from '../assets/images/metalab_hero_sculpture_1795591316054.jpg';
import { METALAB_NAV_ITEMS } from './MetalabHeader';
import { ScrollReveal } from './ScrollReveal';
import { MinimalTooltip } from './MinimalTooltip';
import {
  formatKpi,
  getOrderTone,
  metalabGhostButtonClass,
  StatusText,
} from './ui';

interface DashboardViewProps {
  state: AppState;
  kpis: KpiMetrics;
  alerts: OperationalAlert[];
  onNavigate: (tab: AppTab) => void;
  onExportReport: () => void;
  onResetDemo: () => void;
  heroRevealed?: boolean;
}

const MODULE_ATMOSPHERE: Record<
  AppTab,
  {
    glow: string;
    discipline: string;
    layout: 'left-card' | 'right-card';
  }
> = {
  dashboard: {
    glow: 'radial-gradient(ellipse 56% 52% at 52% 48%, rgba(79, 70, 229, 0.28), rgba(15, 10, 42, 0.14) 55%, transparent 78%)',
    discipline: 'Cadena de Suministro · ADA',
    layout: 'right-card',
  },
  orders: {
    glow: 'radial-gradient(ellipse 60% 54% at 58% 45%, rgba(185, 28, 28, 0.34), rgba(69, 10, 10, 0.22) 52%, transparent 80%)',
    discipline: 'OrderService · RF-01 a RF-03',
    layout: 'left-card',
  },
  inventory: {
    glow: 'radial-gradient(ellipse 60% 54% at 48% 50%, rgba(16, 185, 129, 0.28), rgba(6, 78, 59, 0.2) 52%, transparent 80%)',
    discipline: 'Min-Heap FEFO · ROP · Búsqueda Binaria',
    layout: 'right-card',
  },
  suppliers: {
    glow: 'radial-gradient(ellipse 60% 54% at 55% 48%, rgba(124, 58, 237, 0.34), rgba(46, 16, 101, 0.22) 52%, transparent 80%)',
    discipline: 'Scoring Multicriterio · O(n log n)',
    layout: 'left-card',
  },
  production: {
    glow: 'radial-gradient(ellipse 60% 54% at 50% 45%, rgba(217, 119, 6, 0.3), rgba(69, 26, 3, 0.2) 52%, transparent 80%)',
    discipline: 'Secuenciación EDD · Capacidad Finita',
    layout: 'right-card',
  },
  quality: {
    glow: 'radial-gradient(ellipse 60% 54% at 52% 48%, rgba(6, 182, 212, 0.28), rgba(8, 51, 68, 0.2) 52%, transparent 80%)',
    discipline: 'ISO 22000 · Compuertas T06 / T07',
    layout: 'left-card',
  },
  shipping: {
    glow: 'radial-gradient(ellipse 60% 54% at 54% 50%, rgba(59, 130, 246, 0.32), rgba(23, 37, 84, 0.22) 52%, transparent 80%)',
    discipline: 'Estándar GS1 · SSCC-18 & ASN',
    layout: 'right-card',
  },
  audit: {
    glow: 'radial-gradient(ellipse 60% 54% at 50% 50%, rgba(148, 163, 184, 0.24), rgba(30, 41, 59, 0.18) 52%, transparent 80%)',
    discipline: 'Bitácora RNF-03 · Complejidad ADA',
    layout: 'left-card',
  },
};

export function DashboardView({
  state,
  kpis,
  alerts,
  onNavigate,
  onExportReport,
  onResetDemo,
  heroRevealed = true,
}: DashboardViewProps) {
  // activePreviewModule = null -> default Metalab "Producción / & suministro" hero
  // activePreviewModule = AppTab -> Metalab hover stage showcase (like Nike / Midjourney on metalab.com!)
  const [spotlightModule, setSpotlightModule] = useState<AppTab>('dashboard');
  const [hoveredPreview, setHoveredPreview] = useState<AppTab | null>(null);
  const [isUserHoveringNav, setIsUserHoveringNav] = useState(false);

  // Smooth rAF exponential damping for 3D sculpture parallax (zero React re-renders per mousemove)
  const artworkRef = useRef<HTMLDivElement>(null);
  const parallaxTarget = useRef({ x: 0, y: 0 });
  const parallaxCurrent = useRef({ x: 0, y: 0 });

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      parallaxCurrent.current.x += (parallaxTarget.current.x - parallaxCurrent.current.x) * 0.08;
      parallaxCurrent.current.y += (parallaxTarget.current.y - parallaxCurrent.current.y) * 0.08;
      if (artworkRef.current) {
        artworkRef.current.style.transform = `translate3d(${parallaxCurrent.current.x.toFixed(2)}px, ${parallaxCurrent.current.y.toFixed(2)}px, 0)`;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Gentle idle pill spotlight cycle (matches Metalab frames 00:10 -> 00:13)
  useEffect(() => {
    if (!heroRevealed || isUserHoveringNav) return;
    const timer = window.setInterval(() => {
      setSpotlightModule((prev) => {
        const idx = METALAB_NAV_ITEMS.findIndex((m) => m.id === prev);
        return METALAB_NAV_ITEMS[(idx + 1) % METALAB_NAV_ITEMS.length].id;
      });
    }, 3200);
    return () => window.clearInterval(timer);
  }, [heroRevealed, isUserHoveringNav]);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    parallaxTarget.current = { x: nx * -26, y: ny * -18 };
  };

  const handleMouseLeaveHero = () => {
    parallaxTarget.current = { x: 0, y: 0 };
    setHoveredPreview(null);
    setIsUserHoveringNav(false);
  };

  // Live module telemetry snapshot for the floating Metalab hover showcase card
  const livePreviewData = useMemo(() => {
    const firstMat = state.materials[0];
    const topSuppliers = firstMat
      ? evaluateSupplierCandidates(firstMat.id, 500, state.suppliers, state.offers, state.currentDate).slice(0, 3)
      : [];
    const eligibleLots = state.materialLots.filter(
      (l) => l.status === 'LIBERADO' && l.expiryDate >= state.currentDate && l.quantity > 0
    );
    const heap = new FefoMinHeap(eligibleLots);
    const nextFefo = heap.extractMin();
    const belowRopCount = state.materials.filter((m) => {
      const stock = state.materialLots
        .filter((l) => l.materialId === m.id && l.status === 'LIBERADO' && l.expiryDate >= state.currentDate)
        .reduce((s, l) => s + l.quantity, 0);
      return Math.max(0, stock - m.reservedStock) <= calculateReorderPoint(m);
    }).length;
    const pendingQc = state.inspections.filter((i) => i.result === 'PENDIENTE');
    const activePOs = state.productionOrders.filter((p) => p.status !== 'COMPLETADA');
    const readyToShip = state.orders.filter((o) => o.status === 'LISTA_PARA_DESPACHO');

    return { topSuppliers, nextFefo, belowRopCount, pendingQc, activePOs, readyToShip };
  }, [state]);

  const activeShowcaseTab = hoveredPreview && hoveredPreview !== 'dashboard' ? hoveredPreview : null;
  const activeMeta =
    METALAB_NAV_ITEMS.find((m) => m.id === (activeShowcaseTab ?? spotlightModule)) ??
    METALAB_NAV_ITEMS[0];
  const atmosphere = MODULE_ATMOSPHERE[activeShowcaseTab ?? 'dashboard'];

  const kpiCards = [
    {
      label: 'OTIF Proveedores',
      value: formatKpi(kpis.otif, '%'),
      meta: 'Entregas a tiempo y completas',
      tone:
        kpis.otif !== null && kpis.otif >= 90
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-amber-600 dark:text-amber-400',
    },
    {
      label: 'Fill Rate Comercial',
      value: formatKpi(kpis.fillRate, '%'),
      meta: 'Unidades atendidas / solicitadas',
      tone: 'text-neutral-950 dark:text-white',
    },
    {
      label: 'Adherencia al Plan',
      value: formatKpi(kpis.planAdherence, '%'),
      meta: 'Órdenes terminadas según EDD',
      tone: 'text-neutral-950 dark:text-white',
    },
    {
      label: 'Defectos Materia Prima',
      value: formatKpi(kpis.supplierDefectRate, '%'),
      meta: 'Lotes rechazados / recibidos',
      tone:
        kpis.supplierDefectRate !== null && kpis.supplierDefectRate > 5
          ? 'text-red-600 dark:text-red-400'
          : 'text-neutral-950 dark:text-white',
    },
    {
      label: 'Stockout Rate',
      value: formatKpi(kpis.stockoutRate, '%'),
      meta: 'Solicitudes con quiebre MRP',
      tone: 'text-neutral-950 dark:text-white',
    },
    {
      label: 'Tiempo Confirmación',
      value: formatKpi(kpis.avgConfirmationHours, ' h'),
      meta: 'Recepción a confirmación OCS',
      tone: 'text-neutral-950 dark:text-white',
    },
  ];

  const criticalCount = alerts.filter((a) => a.severity === 'CRITICA').length;
  const warningCount = alerts.filter((a) => a.severity === 'ADVERTENCIA').length;

  const renderShowcaseCardContent = (tab: AppTab) => {
    switch (tab) {
      case 'orders':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-b border-white/10 pb-2.5">
              <span>OCS ACTIVAS ({state.orders.length})</span>
              <span className="text-red-300">MRP · O(l·c + m)</span>
            </div>
            {state.orders.slice(0, 3).map((ord) => (
              <div key={ord.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/8 last:border-0">
                <div>
                  <p className="font-mono font-semibold text-white">{ord.id}</p>
                  <p className="text-neutral-400">{ord.supermarketName}</p>
                </div>
                <StatusText status={ord.status} tone={getOrderTone(ord.status)} />
              </div>
            ))}
          </div>
        );
      case 'inventory':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-b border-white/10 pb-2.5">
              <span>COLA MIN-HEAP FEFO</span>
              <span className="text-emerald-300">O(log k)</span>
            </div>
            {livePreviewData.nextFefo && (
              <div className="rounded-xl bg-white/[0.05] border border-white/10 p-3 space-y-1">
                <p className="font-mono text-[11px] text-emerald-400">PRÓXIMO EXTRACCIÓN #1</p>
                <p className="font-mono text-sm font-semibold text-white">
                  {livePreviewData.nextFefo.id}
                </p>
                <p className="text-xs text-neutral-400 font-mono tabular-nums">
                  Vence {livePreviewData.nextFefo.expiryDate} · {livePreviewData.nextFefo.quantity} disp.
                </p>
              </div>
            )}
            <div className="flex items-center justify-between text-xs font-mono text-neutral-300 pt-1">
              <span>Materiales bajo ROP</span>
              <span className="text-amber-300 font-semibold tabular-nums">
                {livePreviewData.belowRopCount} de {state.materials.length}
              </span>
            </div>
          </div>
        );
      case 'suppliers':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-b border-white/10 pb-2.5">
              <span>RANKING MULTICRITERIO</span>
              <span className="text-violet-300">O(n log n)</span>
            </div>
            {livePreviewData.topSuppliers.map((c, idx) => (
              <div key={c.supplier.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/8 last:border-0">
                <div className="min-w-0 pr-3">
                  <p className="font-medium text-white truncate">
                    {c.eligible ? `#${idx + 1} ` : '— '}
                    {c.supplier.name}
                  </p>
                  <p className="font-mono text-[11px] text-neutral-400">
                    OTIF {c.supplier.otifScore}% · Cal {c.supplier.qualityScore}
                  </p>
                </div>
                <span className={`font-mono font-semibold tabular-nums ${c.eligible ? 'text-violet-300' : 'text-red-400'}`}>
                  {c.eligible ? c.score.toFixed(1) : 'BLOQ'}
                </span>
              </div>
            ))}
          </div>
        );
      case 'production':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-b border-white/10 pb-2.5">
              <span>SECUENCIA EDD ACTIVA</span>
              <span className="text-amber-300">O(o log o)</span>
            </div>
            {livePreviewData.activePOs.slice(0, 3).map((po) => (
              <div key={po.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/8 last:border-0">
                <div>
                  <p className="font-mono font-semibold text-white">
                    #{po.eddSequence} · {po.id}
                  </p>
                  <p className="font-mono text-[11px] text-neutral-400">
                    {po.plannedStartDate} → {po.plannedEndDate}
                  </p>
                </div>
                <span className="font-mono text-xs tabular-nums text-amber-300">
                  {po.quantity} und
                </span>
              </div>
            ))}
          </div>
        );
      case 'quality':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-b border-white/10 pb-2.5">
              <span>COMPUERTAS ISO 22000</span>
              <span className="text-cyan-300">{livePreviewData.pendingQc.length} PENDIENTES</span>
            </div>
            {state.inspections.slice(0, 3).map((insp) => (
              <div key={insp.id} className="flex items-center justify-between text-xs py-1.5 border-b border-white/8 last:border-0">
                <div className="min-w-0 pr-3">
                  <p className="font-mono font-semibold text-white">{insp.lotId}</p>
                  <p className="text-neutral-400 truncate">{insp.itemName}</p>
                </div>
                <StatusText
                  status={insp.result}
                  tone={insp.result === 'LIBERADO' ? 'emerald' : insp.result === 'RECHAZADO' ? 'red' : 'amber'}
                />
              </div>
            ))}
          </div>
        );
      case 'shipping':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-b border-white/10 pb-2.5">
              <span>DESPACHO GS1 · SSCC-18</span>
              <span className="text-blue-300">T07 / T08</span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl bg-white/[0.05] border border-white/10 p-3">
                <p className="font-mono text-[11px] text-neutral-400">LISTAS PARA ASN</p>
                <p className="font-editorial text-3xl text-white tabular-nums mt-1">
                  {livePreviewData.readyToShip.length}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.05] border border-white/10 p-3">
                <p className="font-mono text-[11px] text-neutral-400">ASN ENVIADOS</p>
                <p className="font-editorial text-3xl text-blue-300 tabular-nums mt-1">
                  {state.dispatches.length}
                </p>
              </div>
            </div>
            <p className="font-mono text-[11px] text-neutral-400">
              Validación estricta de liberación de calidad y dígito verificador GS1.
            </p>
          </div>
        );
      default:
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between font-mono text-[11px] text-neutral-400 border-b border-white/10 pb-2.5">
              <span>BITÁCORA INMUTABLE</span>
              <span className="text-neutral-300">{state.auditLog.length} EVENTOS</span>
            </div>
            {state.auditLog.slice(0, 3).map((ev) => (
              <div key={ev.id} className="text-xs py-1.5 border-b border-white/8 last:border-0">
                <p className="font-mono text-white">
                  {ev.module} · <span className="text-indigo-300">{ev.action}</span>
                </p>
                <p className="text-neutral-400 truncate mt-0.5">{ev.detail}</p>
              </div>
            ))}
          </div>
        );
    }
  };

  return (
    <div>
      {/* ====================================================================
          METALAB SIGNATURE FULL-BLEED OBSIDIAN HERO STAGE
          Transforms dynamically when hovering any left floating pill (like
          metalab.com's Nike / Midjourney hover showcase!) and smoothly
          returns to the default 3D obsidian-cobalt hero on leave.
      ==================================================================== */}
      <section
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeaveHero}
        className="relative min-h-screen w-full bg-black text-white overflow-hidden flex flex-col justify-between pt-20 pb-12 px-5 sm:px-10"
      >
        {/* Sculptural liquid-chrome obsidian artwork with smooth rAF-damped parallax + ambient float */}
        <div
          ref={artworkRef}
          className="absolute inset-0 pointer-events-none will-change-transform"
        >
          <img
            src={heroSculpture}
            alt="Escultura tridimensional en cromo negro y reflejos cobalto"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-center animate-metalab-float transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              activeShowcaseTab ? 'opacity-55 scale-105 blur-[2px]' : 'opacity-90'
            }`}
          />

          {/* Continuous sweeping studio specular reflection */}
          <div
            aria-hidden="true"
            className="absolute -inset-24 animate-metalab-specular mix-blend-screen"
            style={{
              background:
                'radial-gradient(ellipse 46% 34% at 50% 50%, rgba(99, 102, 241, 0.34), rgba(59, 40, 204, 0.12) 45%, transparent 72%)',
            }}
          />

          {/* Module-specific atmospheric color wash on pill hover */}
          <div
            aria-hidden="true"
            className="absolute inset-0 transition-all duration-700 ease-out"
            style={{ background: atmosphere.glow }}
          />

          <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/25 to-black/90" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-transparent to-black/65" />
        </div>

        {/* Middle Hero Grid: Left Floating Vertical Frosted Stack + Dynamic Center/Right Showcase */}
        <div className="relative z-10 max-w-[1440px] w-full mx-auto flex-1 grid grid-cols-1 lg:grid-cols-12 items-center gap-8 py-8">
          {/* Left Floating Frosted Module Stack (exact Metalab vertical pill motif) */}
          <nav
            aria-label="Accesos directos a módulos"
            onMouseEnter={() => setIsUserHoveringNav(true)}
            onMouseLeave={() => {
              setIsUserHoveringNav(false);
              setHoveredPreview(null);
            }}
            className="lg:col-span-3 flex flex-wrap lg:flex-col items-start gap-2"
          >
            {METALAB_NAV_ITEMS.map((item, idx) => {
              const isActivelyHovered = hoveredPreview === item.id;
              const isSpotlight = !hoveredPreview && spotlightModule === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => {
                    setSpotlightModule(item.id);
                    setHoveredPreview(item.id);
                  }}
                  onFocus={() => {
                    setIsUserHoveringNav(true);
                    setSpotlightModule(item.id);
                    setHoveredPreview(item.id);
                  }}
                  onBlur={() => {
                    setIsUserHoveringNav(false);
                    setHoveredPreview(null);
                  }}
                  onClick={() => {
                    if (item.id === 'dashboard') {
                      document.getElementById('panel-operativo')?.scrollIntoView({ behavior: 'smooth' });
                    } else {
                      onNavigate(item.id);
                    }
                  }}
                  style={heroRevealed ? { animationDelay: `${260 + idx * 52}ms` } : undefined}
                  className={`px-4 py-1.5 text-xs sm:text-[13px] font-medium rounded-full backdrop-blur-md border transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] whitespace-nowrap ${
                    heroRevealed ? 'animate-hero-pill' : 'opacity-0'
                  } ${
                    isActivelyHovered
                      ? 'bg-black/65 text-white border-white translate-x-1.5 shadow-[0_0_24px_rgba(255,255,255,0.18)]'
                      : isSpotlight
                      ? 'bg-white/30 text-white border-white/40 translate-x-1 shadow-[0_4px_24px_rgba(99,102,241,0.25)]'
                      : 'bg-white/10 text-white/85 border-white/12 hover:bg-white/22 hover:text-white'
                  }`}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </nav>

          {/* Dynamic Stage Content: Default Manifesto OR Live Floating Module Showcase Card (Metalab Nike/Midjourney hover!) */}
          {!activeShowcaseTab ? (
            <div
              key="default-manifesto"
              className={`lg:col-span-5 lg:col-start-8 self-start lg:pt-12 max-w-sm [text-shadow:0_2px_18px_rgba(0,0,0,0.9)] ${
                heroRevealed ? 'animate-hero-headline' : 'opacity-0'
              }`}
              style={heroRevealed ? { animationDelay: '60ms' } : undefined}
            >
              <p className="font-mono text-[11px] text-indigo-300 tracking-wider mb-2.5">
                {activeMeta.index} · {activeMeta.label}
              </p>
              <p className="text-[15px] sm:text-base text-white/95 leading-relaxed font-normal">
                {spotlightModule === 'dashboard'
                  ? 'Desde la orden del supermercado hasta el despacho con SSCC y ASN. Planificación MRP, ranking multicriterio de proveedores, secuencia EDD y trazabilidad FEFO en un solo motor.'
                  : activeMeta.description}
              </p>
              <p className="font-mono text-xs text-white/75 mt-4 tabular-nums">
                Fecha operativa {state.currentDate} · {state.orders.length} OCS · {alerts.length} alertas
              </p>
            </div>
          ) : (
            <div
              key={activeShowcaseTab}
              className={`lg:col-span-9 grid grid-cols-1 lg:grid-cols-12 items-center gap-8 ${
                atmosphere.layout === 'left-card' ? '' : ''
              }`}
            >
              {/* Floating rounded obsidian showcase card (alternates left/right like Metalab!) */}
              <div
                className={`rounded-2xl border border-white/15 bg-neutral-950/85 backdrop-blur-2xl p-6 shadow-[0_32px_80px_rgba(0,0,0,0.65)] animate-preview-card ${
                  atmosphere.layout === 'left-card'
                    ? 'lg:col-span-6 lg:order-1'
                    : 'lg:col-span-6 lg:col-start-7 lg:order-2'
                }`}
              >
                {renderShowcaseCardContent(activeShowcaseTab)}
                <div className="mt-5 pt-3.5 border-t border-white/10 flex items-center justify-between text-xs text-neutral-400">
                  <span>Haz clic en el acceso para abrir el módulo</span>
                  <ArrowUpRight className="w-4 h-4 text-white" aria-hidden="true" />
                </div>
              </div>

              {/* Editorial Discipline + Description beside the floating preview card */}
              <div
                className={`space-y-3 max-w-sm animate-hero-headline [text-shadow:0_2px_18px_rgba(0,0,0,0.9)] ${
                  atmosphere.layout === 'left-card'
                    ? 'lg:col-span-5 lg:col-start-8 lg:order-2'
                    : 'lg:col-span-5 lg:order-1'
                }`}
              >
                <p className="font-mono text-[11px] text-white/70 tracking-wider">
                  {atmosphere.discipline}
                </p>
                <p className="text-[15px] sm:text-base text-white/95 leading-relaxed">
                  {activeMeta.description}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Bottom-Center Monumental Staggered Metalab Serif Headline (morphs dynamically on pill hover!) */}
        <div className="relative z-10 max-w-[1440px] w-full mx-auto flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <div
            key={activeShowcaseTab ?? 'default-headline'}
            className={`sm:mx-auto text-left sm:text-center ${
              heroRevealed ? 'animate-hero-headline' : 'opacity-0'
            }`}
            style={heroRevealed ? { animationDelay: '20ms' } : undefined}
          >
            {!activeShowcaseTab ? (
              <h1 className="font-editorial text-6xl sm:text-7xl lg:text-[6.4rem] font-light leading-[0.86] text-white tracking-tight">
                <span className="block sm:-translate-x-14">Producción</span>
                <span className="block sm:translate-x-14 font-light text-white/95">
                  &amp; suministro
                </span>
              </h1>
            ) : (
              <h1 className="font-editorial text-6xl sm:text-7xl lg:text-[6.2rem] font-light leading-[0.9] text-white tracking-tight">
                {activeMeta.shortLabel}
              </h1>
            )}
          </div>

          <a
            href="#panel-operativo"
            className={`inline-flex items-center gap-2 font-mono text-xs text-white/70 hover:text-white transition-colors sm:absolute sm:right-0 sm:bottom-2 whitespace-nowrap ${
              heroRevealed ? 'animate-hero-headline' : 'opacity-0'
            }`}
            style={heroRevealed ? { animationDelay: '420ms' } : undefined}
          >
            <span>Explorar KPIs</span>
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </section>

      {/* ====================================================================
          OPERATIONAL EDITORIAL INDEX (SCROLL-REVEALED KPI RIBBON + EXCEPTIONS + OCS)
      ==================================================================== */}
      <div
        id="panel-operativo"
        className="max-w-[1440px] mx-auto px-5 sm:px-10 py-16 space-y-20"
      >
        {/* KPI Hairline Ribbon */}
        <ScrollReveal>
          <section aria-label="Indicadores clave de desempeño" className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-black/10 dark:border-white/15 pb-6">
              <div>
                <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mb-2">
                  01 · Métricas de cadena de suministro
                </p>
                <h2 className="font-editorial text-4xl sm:text-5xl font-light text-neutral-950 dark:text-white leading-none">
                  Rendimiento operativo
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onExportReport}
                  className={metalabGhostButtonClass}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Exportar reporte JSON
                </button>
                <MinimalTooltip
                  label="Reinicia órdenes, inventario y KPIs al estado inicial"
                  side="top"
                  align="end"
                >
                  {(triggerProps) => (
                    <button
                      type="button"
                      onClick={onResetDemo}
                      className={metalabGhostButtonClass}
                      {...triggerProps}
                    >
                      <RotateCcw
                        className="w-3.5 h-3.5 transition-transform duration-[420ms] ease-[cubic-bezier(0.77,0,0.175,1)] group-hover/tooltip:-rotate-45"
                        aria-hidden="true"
                      />
                      Restaurar demo
                    </button>
                  )}
                </MinimalTooltip>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-x-6 gap-y-8">
              {kpiCards.map((item) => (
                <div
                  key={item.label}
                  className="pt-4 border-t border-black/10 dark:border-white/12 space-y-2"
                >
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {item.label}
                  </div>
                  <div
                    className={`font-editorial text-4xl sm:text-5xl font-light tabular-nums leading-none ${item.tone}`}
                  >
                    {item.value}
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400 leading-snug">
                    {item.meta}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </ScrollReveal>

        {/* Editorial Exceptions List (Metalab /work hairline rows aesthetic) */}
        <ScrollReveal delayMs={60}>
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-black/10 dark:border-white/15 pb-5">
              <div>
                <h2 className="font-editorial text-3xl sm:text-4xl font-light text-neutral-950 dark:text-white">
                  Centro de excepciones
                </h2>
              </div>
              <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                {criticalCount} críticas · {warningCount} advertencias activas (RF-18)
              </p>
            </div>

            {alerts.length === 0 ? (
              <p className="py-10 text-sm text-neutral-500 dark:text-neutral-400">
                Sin excepciones activas. Todos los indicadores y lotes se encuentran dentro de umbrales.
              </p>
            ) : (
              <ul className="divide-y divide-black/10 dark:divide-white/12">
                {alerts.map((alert) => (
                  <li
                    key={alert.id}
                    className="group py-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] px-3 -mx-3 rounded-xl transition-all duration-300"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-6 items-baseline flex-1">
                      <div className="md:col-span-3 flex items-center gap-2.5">
                        <StatusText
                          status={alert.severity}
                          tone={alert.severity === 'CRITICA' ? 'red' : 'amber'}
                        />
                        <span className="font-mono text-xs text-neutral-400" aria-hidden="true">
                          /
                        </span>
                        <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                          {alert.category}
                        </span>
                      </div>

                      <div className="md:col-span-9 space-y-1">
                        <p className="text-sm sm:text-base font-medium text-neutral-950 dark:text-white group-hover:translate-x-1 transition-transform duration-300">
                          {alert.title}
                        </p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          {alert.detail}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-5 shrink-0">
                      <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400">
                        {alert.entityId}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate(alert.targetTab)}
                        aria-label={`Atender ${alert.title}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-neutral-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors"
                      >
                        <span>Atender</span>
                        <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </ScrollReveal>

        {/* Active Supermarket Orders Editorial Index */}
        <ScrollReveal delayMs={80}>
          <section className="space-y-6">
            <div className="flex items-end justify-between gap-4 border-b border-black/10 dark:border-white/15 pb-5">
              <h2 className="font-editorial text-3xl sm:text-4xl font-light text-neutral-950 dark:text-white">
                Órdenes activas
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors"
              >
                <span>Ver todas ({state.orders.length})</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="divide-y divide-black/10 dark:divide-white/12">
              {state.orders.map((order) => (
                <div
                  key={order.id}
                  className="group py-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-6 items-center hover:bg-black/[0.02] dark:hover:bg-white/[0.03] px-3 -mx-3 rounded-xl transition-all duration-300"
                >
                  <div className="md:col-span-3">
                    <button
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="font-mono text-sm font-semibold text-neutral-950 dark:text-white hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                    >
                      {order.id}
                    </button>
                    <p className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                      v{order.version} · Prioridad {order.priority}
                    </p>
                  </div>

                  <div className="md:col-span-4">
                    <p className="text-sm font-medium text-neutral-950 dark:text-white group-hover:translate-x-1 transition-transform duration-300">
                      {order.supermarketName}
                    </p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                      {order.destinationDC}
                    </p>
                  </div>

                  <div className="md:col-span-3 font-mono text-xs tabular-nums text-neutral-600 dark:text-neutral-400">
                    Entrega {order.proposedDate ?? order.requiredDate}
                  </div>

                  <div className="md:col-span-2 md:text-right">
                    <StatusText status={order.status} tone={getOrderTone(order.status)} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </ScrollReveal>
      </div>
    </div>
  );
}
