import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  ArrowUpRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  Command,
  FlaskConical,
  ShieldCheck,
  X,
} from 'lucide-react';
import bgOrders from '../assets/images/metalab_bg_orders_1795640449150.jpg';
import bgProcurement from '../assets/images/metalab_bg_procurement_1795640442332.jpg';
import bgProduction from '../assets/images/metalab_bg_production_1795640444190.jpg';
import bgQuality from '../assets/images/metalab_bg_quality_1795640444383.jpg';
import bgShipping from '../assets/images/metalab_bg_shipping_1795640472170.jpg';
import type { ActorRole, AppState, KpiMetrics, OperationalAlert } from '../engine/types';
import {
  calculateReorderPoint,
  evaluateSupplierCandidates,
  FefoMinHeap,
  getEligibleMaterialStock,
} from '../engine/algorithms';
import { CONTROL_TOWER_ROLES, type ModuleId } from '../services/apiService';

export interface ShowcaseModuleSpec {
  id: ModuleId;
  index: string;
  pillLabel: string;
  shortTitle: string;
  serifTitle: string;
  editorialCopy: string;
  disciplineTag: string;
  layoutVariant: 'robinhood' | 'nike' | 'midjourney';
  revealDirection: 'from-top' | 'from-left' | 'from-bottom';
  backdropImage: string;
}

export const SHOWCASE_MODULES: ShowcaseModuleSpec[] = [
  {
    id: 'orders-mrp',
    index: '01',
    pillLabel: 'Órdenes & MRP',
    shortTitle: 'Órdenes & MRP',
    serifTitle: 'Órdenes',
    editorialCopy:
      'Recepción de órdenes OCS con idempotencia O(1), explosión BOM con merma estándar y reserva atómica de lotes liberados.',
    disciplineTag: 'MRP · Idempotencia O(1)',
    layoutVariant: 'robinhood',
    revealDirection: 'from-top',
    backdropImage: bgOrders,
  },
  {
    id: 'procurement',
    index: '02',
    pillLabel: 'Compras & SRM',
    shortTitle: 'Compras & SRM',
    serifTitle: 'Compras',
    editorialCopy:
      'Motor determinista de scoring multicriterio 30/25/20/15/10 con exclusión automática de proveedores bloqueados.',
    disciplineTag: 'Scoring · Aprobación OCP',
    layoutVariant: 'nike',
    revealDirection: 'from-left',
    backdropImage: bgProcurement,
  },
  {
    id: 'production',
    index: '03',
    pillLabel: 'Planta & FEFO',
    shortTitle: 'Planta & FEFO',
    serifTitle: 'Planta FEFO',
    editorialCopy:
      'Secuenciación EDD por capacidad finita de líneas, cola Min-Heap por caducidad y curva de stock contra ROP.',
    disciplineTag: 'EDD O(o log o) · Min-Heap FEFO',
    layoutVariant: 'midjourney',
    revealDirection: 'from-bottom',
    backdropImage: bgProduction,
  },
  {
    id: 'quality',
    index: '04',
    pillLabel: 'Calidad QA',
    shortTitle: 'Calidad QA',
    serifTitle: 'Calidad QA',
    editorialCopy:
      'Consola Human-in-the-Loop ISO 22000 para inspección física de materia prima y producto terminado con CAPA automática.',
    disciplineTag: 'Inspección · CAPA · Auditoría',
    layoutVariant: 'robinhood',
    revealDirection: 'from-left',
    backdropImage: bgQuality,
  },
  {
    id: 'shipping',
    index: '05',
    pillLabel: 'Despacho & ASN',
    shortTitle: 'Despacho & ASN',
    serifTitle: 'Despacho',
    editorialCopy:
      'Consolidación de pallets bajo candado físico de Calidad, etiquetas GS1 SSCC-18 vectoriales y transmisión EDI ASN.',
    disciplineTag: 'Candado QA · GS1 SSCC-18',
    layoutVariant: 'nike',
    revealDirection: 'from-top',
    backdropImage: bgShipping,
  },
];

const START_CLIP_POLYGON: Record<ShowcaseModuleSpec['revealDirection'], string> = {
  'from-top': 'polygon(0% 0%, 100% 0%, 100% 0%, 0% 0%)',
  'from-left': 'polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)',
  'from-bottom': 'polygon(0% 100%, 100% 100%, 100% 100%, 0% 100%)',
};

const FULL_CLIP_POLYGON = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';

const HUB_ZONES = [
  { code: 'LIM', offsetHours: -5 },
  { code: 'SCL', offsetHours: -3 },
  { code: 'BOG', offsetHours: -5 },
  { code: 'MIA', offsetHours: -5 },
  { code: 'MAD', offsetHours: 1 },
] as const;

function formatHubClock(hubIndex: number): string {
  const now = new Date();
  const utcH = now.getUTCHours();
  const utcM = String(now.getUTCMinutes()).padStart(2, '0');
  const zone = HUB_ZONES[hubIndex % HUB_ZONES.length];
  const localH24 = (utcH + zone.offsetHours + 24) % 24;
  const ampm = localH24 >= 12 ? 'PM' : 'AM';
  const localH12 = localH24 % 12 === 0 ? 12 : localH24 % 12;
  return `${zone.code} ${localH12}:${utcM} ${ampm}`;
}

interface MetalabShowcaseProps {
  state: AppState;
  kpis: KpiMetrics;
  alerts: OperationalAlert[];
  onEnterModule: (moduleId: ModuleId) => void;
  onRoleChange: (role: ActorRole) => void;
  onOpenCommandPalette: () => void;
  onOpenScenarios: () => void;
  onToggleKpiPanel: () => void;
}

export function MetalabShowcase({
  state,
  kpis,
  alerts,
  onEnterModule,
  onRoleChange,
  onOpenCommandPalette,
  onOpenScenarios,
  onToggleKpiPanel,
}: MetalabShowcaseProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isEnteringWorkspace, setIsEnteringWorkspace] = useState(false);
  const [hubIndex, setHubIndex] = useState(0);
  const [clockLabel, setClockLabel] = useState(() => formatHubClock(0));

  const rootRef = useRef<HTMLDivElement>(null);
  const galleryLayerRef = useRef<HTMLDivElement>(null);
  const previewCardRef = useRef<HTMLDivElement>(null);
  const slideContentRef = useRef<HTMLDivElement>(null);

  const activeSpec = SHOWCASE_MODULES[selectedIndex] ?? SHOWCASE_MODULES[0];

  // Cycling logistics hub clock for Screen 2 top bar
  useEffect(() => {
    const id = window.setInterval(() => {
      setHubIndex((prev) => {
        const next = (prev + 1) % HUB_ZONES.length;
        setClockLabel(formatHubClock(next));
        return next;
      });
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  // Smooth GSAP entrance on initial mount
  useEffect(() => {
    const el = galleryLayerRef.current;
    if (!el) return;
    gsap.killTweensOf(el);
    gsap.fromTo(
      el,
      { opacity: 0, scale: 1.015 },
      { opacity: 1, scale: 1, duration: 0.45, ease: 'power3.out' }
    );
  }, []);

  // GSAP Directional Clip-Path + Stagger Reveal for each slide
  useEffect(() => {
    const card = previewCardRef.current;
    const overlay = slideContentRef.current;
    const staggerEls = overlay ? overlay.querySelectorAll('[data-gsap-stagger]') : [];

    gsap.killTweensOf([card, staggerEls]);

    if (card) {
      gsap.fromTo(
        card,
        {
          clipPath: START_CLIP_POLYGON[activeSpec.revealDirection],
          opacity: 0.65,
          scale: 1.04,
        },
        {
          clipPath: FULL_CLIP_POLYGON,
          opacity: 1,
          scale: 1,
          duration: 0.72,
          ease: 'power4.out',
          overwrite: 'auto',
        }
      );
    }

    if (staggerEls.length > 0) {
      gsap.fromTo(
        staggerEls,
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.52,
          stagger: 0.06,
          ease: 'power3.out',
          overwrite: 'auto',
        }
      );
    }

    return () => {
      gsap.killTweensOf([card, staggerEls]);
    };
  }, [activeSpec]);

  // Keyboard navigation between discrete parts (ArrowLeft / ArrowRight / Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % SHOWCASE_MODULES.length);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + SHOWCASE_MODULES.length) % SHOWCASE_MODULES.length);
      } else if (e.key === 'Escape' && menuOpen) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  // Live operational telemetry snapshot per module for the floating preview card
  const liveSnapshot = useMemo(() => {
    const activeOrders = state.orders.length;
    const deficitOrders = state.orders.filter(
      (o) => o.status === 'RECIBIDA' || o.status === 'BLOQUEADA'
    ).length;

    const topSuppliers = evaluateSupplierCandidates(
      'MAT-001',
      500,
      state.suppliers,
      state.offers,
      state.currentDate
    );
    const bestSupplier = topSuppliers.find((s) => s.eligible);

    const liberatedLots = state.materialLots.filter(
      (l) => l.status === 'LIBERADO' && l.expiryDate >= state.currentDate && l.quantity > 0
    );
    const fefoHeap = new FefoMinHeap(liberatedLots);
    const nextFefo = fefoHeap.extractMin();
    const ropBreaches = state.materials.filter((m) => {
      const avail = Math.max(
        0,
        getEligibleMaterialStock(m.id, state.materialLots, state.currentDate) - m.reservedStock
      );
      return avail <= calculateReorderPoint(m);
    }).length;

    const pendingQc = state.inspections.filter((i) => i.result === 'PENDIENTE');
    const openCapas = state.nonConformities.filter((n) => n.status !== 'CERRADA').length;
    const readyToShip = state.orders.filter((o) => o.status === 'LISTA_PARA_DESPACHO').length;

    return {
      'orders-mrp': {
        metric: `${activeOrders} OCS`,
        metricLabel: deficitOrders > 0 ? `${deficitOrders} requieren MRP` : 'Planificación OK',
        metricTone: deficitOrders > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]',
        rows: state.orders.slice(0, 4).map((o) => ({
          code: o.id,
          label: o.supermarketName,
          status: o.status.replace(/_/g, ' '),
          tone:
            o.status === 'BLOQUEADA' || o.status === 'RECHAZADA'
              ? 'crimson'
              : o.status === 'LISTA_PARA_DESPACHO' || o.status === 'CERRADA'
                ? 'emerald'
                : 'amber',
        })),
      },
      procurement: {
        metric: bestSupplier ? `${bestSupplier.score.toFixed(1)}` : '—',
        metricLabel: bestSupplier ? `#1 ${bestSupplier.supplier.name}` : 'Sin elegibles',
        metricTone: 'text-[#10B981]',
        rows: topSuppliers.slice(0, 4).map((c) => ({
          code: c.supplier.id,
          label: c.supplier.name,
          status: c.eligible ? `${c.score.toFixed(1)} pts` : 'EXCLUIDO',
          tone: !c.eligible ? 'crimson' : c.supplier.otifScore < 85 ? 'amber' : 'emerald',
        })),
      },
      production: {
        metric: nextFefo ? nextFefo.id : 'OK',
        metricLabel: ropBreaches > 0 ? `${ropBreaches} insumos bajo ROP` : 'Stock seguro',
        metricTone: ropBreaches > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]',
        rows: state.productionOrders.slice(0, 4).map((po) => ({
          code: po.id,
          label: `Línea ${po.lineId} · ${po.quantity} und`,
          status: po.feasible ? `EDD #${po.eddSequence}` : 'CONFLICTO',
          tone: !po.feasible ? 'crimson' : po.status === 'COMPLETADA' ? 'emerald' : 'amber',
        })),
      },
      quality: {
        metric: `${pendingQc.length} QA`,
        metricLabel: `${openCapas} CAPA abiertas`,
        metricTone: pendingQc.length > 0 ? 'text-[#F59E0B]' : 'text-[#10B981]',
        rows: state.inspections.slice(0, 4).map((i) => ({
          code: i.lotId,
          label: i.itemName,
          status: i.result,
          tone:
            i.result === 'RECHAZADO'
              ? 'crimson'
              : i.result === 'LIBERADO'
                ? 'emerald'
                : 'amber',
        })),
      },
      shipping: {
        metric: `${readyToShip} LISTAS`,
        metricLabel: `${state.dispatches.length} ASN emitidos`,
        metricTone: readyToShip > 0 ? 'text-[#10B981]' : 'text-[#F59E0B]',
        rows: state.finishedLots.slice(0, 4).map((fl) => ({
          code: fl.id,
          label: `OCS ${fl.orderId} · ${fl.quantity} und`,
          status: fl.status === 'LIBERADO' ? 'ASN OK' : 'CANDADO QA',
          tone: fl.status === 'LIBERADO' ? 'emerald' : 'crimson',
        })),
      },
    } as const;
  }, [state]);

  const handleOpenModule = useCallback(
    (id: ModuleId) => {
      if (isEnteringWorkspace) return;
      setIsEnteringWorkspace(true);
      const root = rootRef.current;
      if (!root) {
        onEnterModule(id);
        return;
      }
      gsap.to(root, {
        opacity: 0,
        scale: 0.985,
        duration: 0.28,
        ease: 'power3.inOut',
        onComplete: () => onEnterModule(id),
      });
    },
    [isEnteringWorkspace, onEnterModule]
  );

  const handleStepSlide = (delta: number) => {
    setSelectedIndex(
      (prev) => (prev + delta + SHOWCASE_MODULES.length) % SHOWCASE_MODULES.length
    );
  };

  const criticalAlerts = alerts.filter((a) => a.severity === 'CRITICA').length;
  const activeData = liveSnapshot[activeSpec.id];

  return (
    <div
      ref={rootRef}
      data-testid="metalab-showcase-root"
      data-showcase-stage="gallery"
      className="relative h-screen w-screen overflow-hidden bg-black text-white select-none"
    >
      <div
        ref={galleryLayerRef}
        data-testid="gallery-stage"
        data-active-module={activeSpec.id}
        className="absolute inset-0 z-20 bg-[#060608] text-white overflow-hidden"
      >
        {/* Full-bleed bespoke backdrop images (crossfade per part) */}
        {SHOWCASE_MODULES.map((mod, idx) => {
          const isCurrent = idx === selectedIndex;
          return (
            <img
              key={mod.id}
              src={mod.backdropImage}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className={`pointer-events-none absolute inset-0 w-full h-full object-cover object-center transition-all duration-700 ease-out ${
                isCurrent ? 'opacity-95 scale-100' : 'opacity-0 scale-105'
              }`}
            />
          );
        })}

        {/* High-contrast legibility vignette */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/40 via-black/15 to-black/60"
        />

        {/* Minimal Transparent Top Bar */}
        <header className="absolute top-0 inset-x-0 z-40 px-5 sm:px-7 pt-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                className="px-4 py-1.5 rounded-full bg-[#14151d]/85 hover:bg-[#232533]/92 border border-white/15 text-xs font-medium text-white transition-colors"
              >
                {menuOpen ? 'Cerrar' : 'Menu'}
              </button>
            </div>

            <span className="hidden sm:inline text-sm sm:text-base font-medium tracking-[-0.02em] text-white/95">
              Produccion-Proveedores
            </span>

            <div className="flex items-center gap-3">
              <span
                key={hubIndex}
                className="hidden sm:inline font-mono text-[11px] tracking-wide text-white/85 tabular-nums"
              >
                {clockLabel}
              </span>
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Abrir paleta de comandos Ctrl+K"
                className="w-8 h-8 rounded-full bg-[#14151d]/85 hover:bg-[#232533]/92 border border-white/15 flex items-center justify-center text-white transition-colors"
              >
                <Command className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Slide-down Control Tower Menu Overlay */}
          {menuOpen && (
            <div
              role="dialog"
              aria-label="Menú de Torre de Control"
              className="absolute top-16 left-5 sm:left-7 z-50 w-72 rounded-2xl bg-[#0D0D11]/96 border border-white/15 p-4 shadow-[0_24px_80px_rgba(0,0,0,0.85)] space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                <span className="font-mono text-[10px] tracking-widest text-[#A1A1AA]">
                  CONTROL TOWER · RNF-02
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Cerrar menú"
                  className="text-[#A1A1AA] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              <label className="block space-y-1.5">
                <span className="flex items-center gap-1.5 font-mono text-[10px] text-[#A1A1AA]">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  ROL ACTIVO
                </span>
                <select
                  aria-label="Selector de rol activo"
                  value={state.activeRole}
                  onChange={(e) => onRoleChange(e.target.value as ActorRole)}
                  className="w-full px-3 py-2 rounded-xl bg-[#060608] border border-white/12 text-white font-mono text-xs focus:outline-none focus:border-white/40"
                >
                  {CONTROL_TOWER_ROLES.map((r) => (
                    <option key={r.id} value={r.id} className="bg-[#0D0D11]">
                      {r.shortLabel} — {r.actorName}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-white/10 font-mono text-center">
                <div className="p-2 rounded-lg bg-[#060608] border border-white/10">
                  <div className="text-[9px] text-[#A1A1AA]">OTIF</div>
                  <div className="text-xs font-semibold text-white tabular-nums mt-0.5">
                    {kpis.otif !== null ? `${kpis.otif}%` : '—'}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#060608] border border-white/10">
                  <div className="text-[9px] text-[#A1A1AA]">FILL</div>
                  <div className="text-xs font-semibold text-[#10B981] tabular-nums mt-0.5">
                    {kpis.fillRate !== null ? `${kpis.fillRate}%` : '—'}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[#060608] border border-white/10">
                  <div className="text-[9px] text-[#A1A1AA]">STOCKOUT</div>
                  <div className="text-xs font-semibold text-[#F59E0B] tabular-nums mt-0.5">
                    {kpis.stockoutRate !== null ? `${kpis.stockoutRate}%` : '—'}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onToggleKpiPanel();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-white/10 text-white transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                    KPIs y Alertas
                  </span>
                  <span className="font-mono text-[10px] text-[#EF4444]">
                    {criticalAlerts > 0 ? `${criticalAlerts} CRÍT` : `${alerts.length}`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenScenarios();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-white/10 text-white transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <FlaskConical className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                    Simulador T01–T10
                  </span>
                  <span className="font-mono text-[10px] text-[#A1A1AA]">10 casos</span>
                </button>
              </div>
            </div>
          )}

          {/* Left Floating Glass Capsule Navigation (Partes 01—05) */}
          <nav
            aria-label="Módulos operativos"
            className="absolute left-5 sm:left-6 top-1/2 -translate-y-1/2 z-40 flex flex-col items-start gap-2"
          >
            {SHOWCASE_MODULES.map((mod, idx) => {
              const isActive = idx === selectedIndex;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => {
                    if (isActive) {
                      handleOpenModule(mod.id);
                    } else {
                      setSelectedIndex(idx);
                    }
                  }}
                  className={`px-4 py-1.5 rounded-full text-[13px] tracking-[-0.01em] transition-all duration-250 ease-out whitespace-nowrap inline-flex items-center gap-2 ${
                    isActive
                      ? 'bg-[#09090d]/95 text-white border border-white shadow-[0_0_22px_rgba(255,255,255,0.16)] translate-x-1'
                      : 'bg-[#14151e]/82 text-white/82 border border-white/[0.12] hover:bg-[#09090d]/92 hover:border-white/70 hover:text-white'
                  }`}
                >
                  <span className="font-mono text-[10px] text-white/55">{mod.index}</span>
                  <span>{mod.pillLabel}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={onOpenScenarios}
              className="mt-1 px-4 py-1.5 rounded-full text-[13px] tracking-[-0.01em] bg-[#14151e]/78 text-white/75 border border-white/[0.10] hover:bg-[#09090d]/92 hover:border-white/70 hover:text-white transition-all duration-250 whitespace-nowrap"
            >
              Simulador T01–T10
            </button>

            <button
              type="button"
              onClick={onToggleKpiPanel}
              className="px-4 py-1.5 rounded-full text-[13px] tracking-[-0.01em] bg-[#14151e]/78 text-white/75 border border-white/[0.10] hover:bg-[#09090d]/92 hover:border-white/70 hover:text-white transition-all duration-250 whitespace-nowrap inline-flex items-center gap-2"
            >
              <span>KPIs & Alertas</span>
              {criticalAlerts > 0 && (
                <span className="font-mono text-[10px] text-[#EF4444]">
                  ({criticalAlerts})
                </span>
              )}
            </button>
          </nav>

          {/* Active Sculptural Image Asymmetric Composition (3 Metalab Layouts) */}
          <div
            ref={slideContentRef}
            key={activeSpec.id}
            data-testid="showcase-active-overlay"
            data-layout-variant={activeSpec.layoutVariant}
            data-reveal-direction={activeSpec.revealDirection}
            className="absolute inset-0 z-30 pointer-events-none"
          >
            {/* LAYOUT 1: ROBINHOOD STYLE */}
            {activeSpec.layoutVariant === 'robinhood' && (
              <>
                <p
                  data-gsap-stagger
                  className="hidden md:block absolute left-[42%] top-[20%] max-w-[260px] text-[14px] leading-[1.48] text-white/92 drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]"
                >
                  {activeSpec.editorialCopy}
                </p>

                <h2
                  data-gsap-stagger
                  className="absolute left-[19%] top-[53%] font-editorial font-light text-[60px] lg:text-[96px] xl:text-[112px] leading-[0.92] tracking-[-0.025em] text-white drop-shadow-[0_8px_28px_rgba(0,0,0,0.85)]"
                >
                  {activeSpec.serifTitle}
                </h2>

                <div
                  data-gsap-stagger
                  className="hidden lg:block absolute left-[57%] top-[70%] text-xs font-medium tracking-wide text-white/80"
                >
                  {activeSpec.disciplineTag}
                </div>

                <div
                  ref={previewCardRef}
                  data-testid="showcase-preview-card"
                  className="hidden lg:flex pointer-events-auto absolute right-7 bottom-20 w-[360px] xl:w-[410px] rounded-2xl bg-[#0D0D11]/92 backdrop-blur-xl border border-white/14 p-6 shadow-[0_32px_90px_rgba(0,0,0,0.85)] flex-col justify-between gap-4"
                >
                  <ShowcaseLiveCardBody
                    spec={activeSpec}
                    data={activeData}
                    onOpen={() => handleOpenModule(activeSpec.id)}
                  />
                </div>
              </>
            )}

            {/* LAYOUT 2: NIKE STYLE */}
            {activeSpec.layoutVariant === 'nike' && (
              <>
                <p
                  data-gsap-stagger
                  className="hidden md:block absolute left-[34%] top-[20%] max-w-[260px] text-[14px] leading-[1.48] text-white/92 drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]"
                >
                  {activeSpec.editorialCopy}
                </p>

                <div
                  ref={previewCardRef}
                  data-testid="showcase-preview-card"
                  className="hidden lg:flex pointer-events-auto absolute left-[18%] top-[39%] w-[390px] xl:w-[435px] rounded-2xl bg-[#0D0D11]/92 backdrop-blur-xl border border-white/14 p-6 shadow-[0_32px_90px_rgba(0,0,0,0.85)] flex-col justify-between gap-4"
                >
                  <ShowcaseLiveCardBody
                    spec={activeSpec}
                    data={activeData}
                    onOpen={() => handleOpenModule(activeSpec.id)}
                  />
                </div>

                <h2
                  data-gsap-stagger
                  className="absolute left-[63%] top-[50%] font-editorial font-light text-[60px] lg:text-[94px] xl:text-[108px] leading-[0.92] tracking-[-0.025em] text-white drop-shadow-[0_8px_28px_rgba(0,0,0,0.85)]"
                >
                  {activeSpec.serifTitle}
                </h2>

                <div
                  data-gsap-stagger
                  className="hidden lg:block absolute left-[59%] bottom-[16%] text-xs font-medium tracking-wide text-white/80"
                >
                  {activeSpec.disciplineTag}
                </div>
              </>
            )}

            {/* LAYOUT 3: MIDJOURNEY STYLE */}
            {activeSpec.layoutVariant === 'midjourney' && (
              <>
                <div
                  data-gsap-stagger
                  className="hidden lg:block absolute left-[28%] top-[20%] text-xs font-medium tracking-wide text-white/85"
                >
                  {activeSpec.disciplineTag}
                </div>

                <div
                  ref={previewCardRef}
                  data-testid="showcase-preview-card"
                  className="hidden lg:flex pointer-events-auto absolute right-[7%] top-[14%] w-[440px] xl:w-[510px] rounded-2xl bg-[#0D0D11]/92 backdrop-blur-xl border border-white/14 p-6 shadow-[0_32px_90px_rgba(0,0,0,0.85)] flex-col justify-between gap-4"
                >
                  <ShowcaseLiveCardBody
                    spec={activeSpec}
                    data={activeData}
                    onOpen={() => handleOpenModule(activeSpec.id)}
                  />
                </div>

                <h2
                  data-gsap-stagger
                  className="absolute left-[29%] bottom-[17%] font-editorial font-light text-[60px] lg:text-[94px] xl:text-[108px] leading-[0.92] tracking-[-0.025em] text-white drop-shadow-[0_8px_28px_rgba(0,0,0,0.85)]"
                >
                  {activeSpec.serifTitle}
                </h2>

                <p
                  data-gsap-stagger
                  className="hidden lg:block absolute right-[8%] bottom-[16%] max-w-[240px] text-[13px] leading-[1.48] text-white/88 drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)]"
                >
                  {activeSpec.editorialCopy}
                </p>
              </>
            )}

            {/* Mobile/Tablet direct entry action */}
            <div className="lg:hidden pointer-events-auto absolute left-5 bottom-20">
              <button
                type="button"
                onClick={() => handleOpenModule(activeSpec.id)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white text-[#060608] text-xs font-medium shadow-lg"
              >
                <span>Abrir {activeSpec.shortTitle}</span>
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Discrete Bottom-Right Part-by-Part Pager (01 / 05 — ZERO Scrollbar) */}
          <div className="absolute right-6 sm:right-7 bottom-5 z-40 flex items-center gap-2.5">
            <span
              data-testid="gallery-step-indicator"
              className="font-mono text-xs text-white/80 tabular-nums px-2"
            >
              {activeSpec.index} / 0{SHOWCASE_MODULES.length}
            </span>
            <button
              type="button"
              data-testid="gallery-prev-part"
              onClick={() => handleStepSlide(-1)}
              aria-label="Pantalla anterior"
              className="w-9 h-9 rounded-full bg-[#14151e]/85 hover:bg-white text-white hover:text-[#060608] border border-white/15 flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="gallery-next-part"
              onClick={() => handleStepSlide(1)}
              aria-label="Siguiente pantalla"
              className="w-9 h-9 rounded-full bg-[#14151e]/85 hover:bg-white text-white hover:text-[#060608] border border-white/15 flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
      </div>
    </div>
  );
}

function ShowcaseLiveCardBody({
  spec,
  data,
  onOpen,
}: {
  spec: ShowcaseModuleSpec;
  data: {
    metric: string;
    metricLabel: string;
    metricTone: string;
    rows: readonly { code: string; label: string; status: string; tone: string }[];
  };
  onOpen: () => void;
}) {
  return (
    <>
      <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-3.5">
        <div>
          <div className="font-mono text-[10px] text-[#A1A1AA]">
            MÓDULO {spec.index} · TELEMETRÍA EN VIVO
          </div>
          <div className="text-sm font-medium text-white mt-0.5">{spec.pillLabel}</div>
        </div>
        <div className="text-right">
          <div className={`font-mono text-xl font-semibold tabular-nums leading-none ${data.metricTone}`}>
            {data.metric}
          </div>
          <div className="font-mono text-[10px] text-[#A1A1AA] mt-1">{data.metricLabel}</div>
        </div>
      </div>

      <div className="divide-y divide-white/10">
        {data.rows.map((r) => (
          <div key={`${r.code}-${r.status}`} className="py-2 flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0 truncate">
              <span className="font-mono text-white/95 mr-2">{r.code}</span>
              <span className="text-[#A1A1AA]">{r.label}</span>
            </div>
            <span
              className={`font-mono text-[10px] shrink-0 ${
                r.tone === 'crimson'
                  ? 'text-[#EF4444]'
                  : r.tone === 'emerald'
                    ? 'text-[#10B981]'
                    : 'text-[#F59E0B]'
              }`}
            >
              {r.status}
            </span>
          </div>
        ))}
      </div>

      <div className="pt-1 flex items-center justify-between gap-3">
        <span className="font-mono text-[10px] text-[#A1A1AA]">{spec.disciplineTag}</span>
        <button
          type="button"
          data-testid="gallery-open-module"
          onClick={onOpen}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#060608] hover:bg-white/90 text-xs font-medium transition-colors"
        >
          <span>Abrir módulo</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
