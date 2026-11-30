import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Contrast, Plus } from 'lucide-react';
import type { ActorRole, AppTab } from '../engine/types';
import { ROLES } from '../engine/seedData';

export interface NavItem {
  id: AppTab;
  index: string;
  label: string;
  shortLabel: string;
  description: string;
}

export const METALAB_NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    index: '01',
    label: 'Panel y KPIs',
    shortLabel: 'Panel KPIs',
    description: 'Indicadores OTIF, Fill Rate y centro de excepciones operativas en tiempo real.',
  },
  {
    id: 'orders',
    index: '02',
    label: 'Órdenes del Supermercado',
    shortLabel: 'Órdenes OCS',
    description: 'Recepción EDI, idempotencia v1/vN (T02), explosión MRP y promesa de entrega.',
  },
  {
    id: 'inventory',
    index: '03',
    label: 'Inventario, FEFO y BOM',
    shortLabel: 'Inventario FEFO',
    description: 'Lotes en cuarentena/liberados, cola Min-Heap FEFO (T09) y búsqueda binaria SKU.',
  },
  {
    id: 'suppliers',
    index: '04',
    label: 'Proveedores SRM y OCP',
    shortLabel: 'Proveedores SRM',
    description: 'Ranking multicriterio O(n log n), homologación (T04) y ciclo de compras.',
  },
  {
    id: 'production',
    index: '05',
    label: 'Planificación EDD y Planta',
    shortLabel: 'Producción EDD',
    description: 'Secuenciación Earliest Due Date (T05), capacidad finita y consumo lote-a-lote.',
  },
  {
    id: 'quality',
    index: '06',
    label: 'Calidad ISO y Trazabilidad',
    shortLabel: 'Calidad ISO',
    description: 'Liberación de materia prima (T06), control final (T07), CAPA y cadena completa.',
  },
  {
    id: 'shipping',
    index: '07',
    label: 'Despacho GS1 y ASN',
    shortLabel: 'Despacho ASN',
    description: 'Paletización con códigos SSCC de 18 dígitos y validación de cantidades ASN (T08).',
  },
  {
    id: 'audit',
    index: '08',
    label: 'Auditoría y Algoritmos ADA',
    shortLabel: 'Auditoría ADA',
    description: 'Bitácora inmutable RNF-03 y matriz de complejidad temporal y espacial.',
  },
];

const HUBS = [
  { code: 'LIM', offsetHours: -5 },
  { code: 'AQP', offsetHours: -5 },
  { code: 'CAL', offsetHours: -5 },
  { code: 'UTC', offsetHours: 0 },
];

interface MetalabHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenNewOrder: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  activeRole: ActorRole;
  onRoleChange: (role: ActorRole) => void;
  alertsCount: number;
  pendingQcCount: number;
  heroRevealed?: boolean;
}

export function MetalabHeader({
  activeTab,
  onSelectTab,
  onOpenNewOrder,
  isDark,
  onToggleTheme,
  activeRole,
  onRoleChange,
  alertsCount,
  pendingQcCount,
  heroRevealed = true,
}: MetalabHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hubIdx, setHubIdx] = useState(0);
  const [clockText, setClockText] = useState('');

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 72);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const formatHubTime = (idx: number) => {
      const hub = HUBS[idx % HUBS.length];
      const now = new Date();
      const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
      const target = new Date(utcMs + hub.offsetHours * 3600000);
      const formatted = target.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      return `${hub.code} ${formatted}`;
    };

    setClockText(formatHubTime(hubIdx));
    const timer = window.setInterval(() => {
      setHubIdx((prev) => {
        const next = (prev + 1) % HUBS.length;
        setClockText(formatHubTime(next));
        return next;
      });
    }, 4500);

    return () => window.clearInterval(timer);
  }, [hubIdx]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isOverDarkHero = activeTab === 'dashboard' && !scrolled && !menuOpen;
  const activeRoleObj = ROLES.find((r) => r.id === activeRole) ?? ROLES[0];

  const handleNavClick = (tab: AppTab) => {
    onSelectTab(tab);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <header
        className={`fixed top-0 inset-x-0 z-40 pointer-events-none px-4 sm:px-6 pt-3.5 transition-all duration-300 ${
          heroRevealed ? 'animate-hero-header' : 'opacity-0'
        }`}
        style={heroRevealed ? { animationDelay: '220ms' } : undefined}
      >
        <div
          className={`pointer-events-auto mx-auto flex items-center justify-between transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            scrolled && !menuOpen
              ? 'max-w-2xl rounded-full px-4 py-2 backdrop-blur-2xl bg-neutral-900/75 dark:bg-neutral-800/75 border border-white/15 text-white shadow-[0_12px_40px_rgba(0,0,0,0.35)]'
              : `max-w-[1440px] rounded-full px-2 sm:px-3 py-1.5 ${
                  isOverDarkHero || isDark || menuOpen ? 'text-white' : 'text-neutral-950'
                }`
          }`}
        >
          {/* Left: Frosted Menu Pill with Metalab vertical slot-machine text roll */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
              className={`group relative overflow-hidden px-4 py-1.5 text-xs font-medium rounded-full transition-all duration-200 whitespace-nowrap shrink-0 backdrop-blur-md border ${
                scrolled && !menuOpen
                  ? 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                  : isOverDarkHero || isDark || menuOpen
                  ? 'bg-white/12 hover:bg-white/22 border-white/15 text-white'
                  : 'bg-black/6 hover:bg-black/12 border-black/10 text-neutral-950'
              }`}
            >
              <span className="relative block h-4 overflow-hidden leading-4">
                <span
                  className={`block transition-transform duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    menuOpen ? '-translate-y-4' : 'translate-y-0 group-hover:-translate-y-4'
                  }`}
                >
                  <span className="block h-4">Menú</span>
                  <span className="block h-4" aria-hidden={!menuOpen}>
                    {menuOpen ? 'Cerrar' : 'Menú'}
                  </span>
                </span>
              </span>
            </button>
          </div>

          {/* Center: Clean Wordmark */}
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            aria-label="Ir al inicio CadenaPro"
            className="text-base sm:text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity"
          >
            CadenaPro
          </button>

          {/* Right: Rolling Hub Clock + Light/Dark Contrast Toggle + Primary CTA */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={`hidden md:inline-block h-4 overflow-hidden font-mono text-[11px] tabular-nums tracking-tight whitespace-nowrap ${
                scrolled || isOverDarkHero || isDark || menuOpen
                  ? 'text-white/75'
                  : 'text-neutral-600'
              }`}
            >
              <span key={clockText} className="block leading-4 animate-clock-roll">
                {clockText}
              </span>
            </span>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              className={`w-8 h-8 rounded-full flex items-center justify-center border transition-all duration-200 backdrop-blur-md ${
                scrolled || isOverDarkHero || isDark || menuOpen
                  ? 'bg-white/10 hover:bg-white/22 border-white/15 text-white'
                  : 'bg-black/6 hover:bg-black/12 border-black/10 text-neutral-900'
              }`}
            >
              <Contrast className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenNewOrder();
              }}
              aria-label="Nueva OCS"
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-all duration-200 whitespace-nowrap shrink-0 ${
                scrolled || isOverDarkHero || isDark || menuOpen
                  ? 'bg-white text-black hover:bg-neutral-200'
                  : 'bg-neutral-950 text-white hover:bg-neutral-800'
              }`}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Nueva OCS</span>
            </button>
          </div>
        </div>
      </header>

      {/* Fullscreen Metalab Editorial Navigation Curtain */}
      {menuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menú principal de módulos"
          className="fixed inset-0 z-30 bg-black/95 text-white backdrop-blur-2xl overflow-y-auto pt-24 pb-12 px-6 sm:px-12 animate-metalab-fade-up"
        >
          <div className="max-w-[1360px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <nav aria-label="Módulos del sistema" className="lg:col-span-8 divide-y divide-white/12">
              {METALAB_NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className="group w-full py-4 sm:py-5 flex items-baseline justify-between gap-6 text-left transition-colors hover:text-indigo-300"
                  >
                    <div className="flex items-baseline gap-4 sm:gap-6 min-w-0">
                      <span className="font-mono text-xs text-neutral-500 shrink-0">
                        {item.index}
                      </span>
                      <span
                        className={`font-editorial text-3xl sm:text-4xl lg:text-5xl font-light tracking-tight transition-transform duration-300 group-hover:translate-x-2 ${
                          active ? 'italic text-indigo-300' : 'text-white'
                        }`}
                      >
                        {item.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {item.id === 'dashboard' && alertsCount > 0 && (
                        <span className="font-mono text-xs text-amber-400 tabular-nums">
                          {alertsCount} alertas
                        </span>
                      )}
                      {item.id === 'quality' && pendingQcCount > 0 && (
                        <span className="font-mono text-xs text-amber-400 tabular-nums">
                          {pendingQcCount} pendientes
                        </span>
                      )}
                      <ArrowUpRight
                        className="w-5 h-5 text-neutral-500 group-hover:text-white transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                );
              })}
            </nav>

            {/* Right column inside Menu: Active Role Control (RNF-02) & System Scope */}
            <div className="lg:col-span-4 space-y-8 lg:pt-4 border-t lg:border-t-0 lg:border-l border-white/12 pt-8 lg:pl-10">
              <div className="space-y-3">
                <label htmlFor="menu-role-select" className="block font-mono text-xs text-neutral-400">
                  Actor activo y permisos (RNF-02)
                </label>
                <select
                  id="menu-role-select"
                  value={activeRole}
                  onChange={(e) => onRoleChange(e.target.value as ActorRole)}
                  className="w-full px-4 py-2.5 text-sm rounded-xl bg-white/8 border border-white/15 text-white focus:outline-none focus:ring-2 focus:ring-indigo-400/50"
                >
                  {ROLES.map((r) => (
                    <option key={r.id} value={r.id} className="bg-neutral-950 text-white">
                      {r.label}
                    </option>
                  ))}
                </select>
                <p className="text-sm text-white font-medium">{activeRoleObj.actorName}</p>
                <p className="text-xs text-neutral-400 leading-relaxed">{activeRoleObj.scope}</p>
              </div>

              <div className="space-y-2 border-t border-white/12 pt-6">
                <p className="font-mono text-xs text-neutral-500">Alcance del módulo</p>
                <p className="text-sm text-neutral-300 leading-relaxed">
                  Producción – Proveedores para la cadena de suministro de un supermercado.
                  Integración de MRP, scoring multicriterio, secuenciación EDD, control FEFO y despacho GS1 SSCC/ASN.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
