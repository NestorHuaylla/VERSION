import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Plus,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import type { AppState, Priority, SupplierStatus } from '../shared/types/domain';
import {
  buildProcurementSearchIndex,
  executeProcurementSearch,
  type ProcurementSection,
  type SearchAlgorithmMode,
  type SearchHit,
  type StockHealthTier,
} from '../shared/engine/searchAlgorithm';
import { OrdersStockView } from '../features/orders-stock/OrdersStockView';
import { PurchasesView, SuppliersView } from '../features/procurement/SuppliersPurchasesView';
import { PlantFefoView } from '../features/production/PlantFefoView';
import { QualityDispatchView } from '../features/quality-shipping/QualityDispatchView';
import { NewOrderDrawer } from '../features/orders-stock/NewOrderDrawer';
import { ExecutiveSummaryPanel } from '../features/executive-summary/ExecutiveSummaryPanel';
import type { ExecutiveSparklineCardData } from '../features/executive-summary/executiveSummary';

interface ProcurementWebAppProps {
  state: AppState;
  activeSection: ProcurementSection;
  onChangeSection: (section: ProcurementSection) => void;
  toast: { ok: boolean; message: string } | null;
  onDismissToast: () => void;
  onReturnToStart: () => void;
  onRegisterOrder: (payload: {
    id: string;
    version: number;
    supermarketName: string;
    destinationDC: string;
    requiredDate: string;
    priority: Priority;
    lines: { productId: string; sku: string; quantity: number; unitPrice: number }[];
    notes?: string;
  }) => void;
  onRunMrp: (orderId: string) => void;
  onAcceptProposedDate: (orderId: string) => void;
  onReceiveLot: (payload: {
    materialId: string;
    supplierId: string;
    quantity: number;
    expiryDate: string;
    sourceDocument: string;
    location: string;
  }) => void;
  onUpdateSupplier: (id: string, status: SupplierStatus, reason: string) => void;
  onRecordDelay: (id: string) => void;
  onAdvanceRequisition: (reqId: string, action: 'APROBAR' | 'EMITIR_OCP' | 'RECIBIR') => void;
  onExecuteProductionStep: (poId: string, step: 'INICIAR' | 'COMPLETAR') => void;
  onResolveInspection: (inspId: string, decision: 'LIBERADO' | 'RECHAZADO', reason: string) => void;
  onAdvanceCapa: (ncId: string) => void;
  onCreateASN: (payload: {
    orderId: string;
    dispatchedQty: number;
    palletsCount: number;
    carrier: string;
    partialAuthorized: boolean;
  }) => void;
  onAdvanceDispatch: (asnId: string) => void;
}

const NAV_ITEMS: { id: ProcurementSection; label: string }[] = [
  { id: 'orders-stock', label: 'Órdenes y Stock' },
  { id: 'suppliers', label: 'Proveedores' },
  { id: 'purchases', label: 'Compras' },
  { id: 'plant-fefo', label: 'Planta FEFO' },
  { id: 'quality-dispatch', label: 'Calidad y Despacho' },
];

const SEARCH_MODES: { id: SearchAlgorithmMode; label: string }[] = [
  { id: 'HYBRID', label: 'Híbrido' },
  { id: 'EXACT_HASH', label: 'Hash O(1)' },
  { id: 'PREFIX_TRIE', label: 'Trie' },
  { id: 'FUZZY', label: 'Difuso' },
];

const QUICK_SEARCH_QUERIES = [
  { label: 'Sin stock', query: 'sin stock' },
  { label: 'Bajo stock', query: 'bajo stock' },
  { label: 'Cuarentena', query: 'cuarentena' },
  { label: 'Bloqueados', query: 'bloqueado' },
];

const SECTION_LABELS: Record<ProcurementSection, string> = {
  'orders-stock': 'Órdenes y Stock',
  suppliers: 'Proveedores',
  purchases: 'Compras',
  'plant-fefo': 'Planta FEFO',
  'quality-dispatch': 'Calidad y Despacho',
};

export const ProcurementWebApp: React.FC<ProcurementWebAppProps> = ({
  state,
  activeSection,
  onChangeSection,
  toast,
  onDismissToast,
  onReturnToStart,
  onRegisterOrder,
  onRunMrp,
  onAcceptProposedDate,
  onReceiveLot,
  onUpdateSupplier,
  onRecordDelay,
  onAdvanceRequisition,
  onExecuteProductionStep,
  onResolveInspection,
  onAdvanceCapa,
  onCreateASN,
  onAdvanceDispatch,
}) => {
  const [selectedEntityId, setSelectedEntityId] = useState<string | undefined>(undefined);
  const [stockQuickFilter, setStockQuickFilter] = useState<'ALL' | StockHealthTier>('ALL');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [summaryCollapsed, setSummaryCollapsed] = useState(false);

  // Multi-strategy Search Engine State
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<SearchAlgorithmMode>('HYBRID');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const searchIndex = useMemo(() => buildProcurementSearchIndex(state), [state]);
  const searchResult = useMemo(
    () =>
      executeProcurementSearch(searchIndex, query, {
        mode: searchMode,
        limit: 8,
      }),
    [searchIndex, query, searchMode]
  );

  const handleSelectSearchHit = (hit: SearchHit) => {
    onChangeSection(hit.doc.section);
    setSelectedEntityId(hit.doc.entityId);
    if (hit.doc.section === 'orders-stock' && hit.doc.kind === 'MATERIAL') {
      setStockQuickFilter('ALL');
    }
    setSearchFocused(false);
  };

  const handleSelectExecutiveCard = (card: ExecutiveSparklineCardData) => {
    onChangeSection(card.targetSection);
    if (card.targetStockFilter) {
      setStockQuickFilter(card.targetStockFilter);
    }
    if (card.targetEntityId) {
      setSelectedEntityId(card.targetEntityId);
    }
  };

  const showSearchResults = query.trim().length > 0 && searchFocused;
  const stickyInspectorTop = summaryCollapsed ? '120px' : '224px';

  return (
    <div
      style={{ '--workspace-sticky-top': stickyInspectorTop } as React.CSSProperties}
      className="relative z-10 flex min-h-screen w-full flex-col text-[#F4F4F6]"
    >
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 shrink-0 border-b border-white/[0.08] bg-[#08090E]/95">
        <div className="mx-auto flex h-full w-full max-w-[1440px] items-center justify-between gap-4 lg:gap-6 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={onReturnToStart}
            className="whitespace-nowrap shrink-0 text-[15px] font-semibold tracking-[-0.02em] text-[#F4F4F6] transition-opacity hover:opacity-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded"
          >
            Produccion-Proveedores
          </button>

          {/* Zone 2: 5 Clean Single-Line Navigation Links */}
          <nav
            aria-label="Submódulos de Aprovisionamiento y Proveedores"
            className="hidden lg:flex h-full items-center gap-1 xl:gap-3"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeSection(item.id)}
                  className={`relative h-full px-3 text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-white' : 'text-[#9BA1B0] hover:text-[#F4F4F6]'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-0 h-[2px] bg-white"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#F4F4F6] px-3.5 py-2 text-xs font-semibold text-[#090A0F] transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Nueva orden
          </button>
        </div>
      </header>

      {/* Tablet & Mobile Submodule Switcher */}
      <div className="lg:hidden sticky top-14 z-20 shrink-0 border-b border-white/[0.08] bg-[#08090E]/92 px-4 py-2 overflow-x-auto">
        <div className="flex items-center gap-1.5">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeSection(item.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium ${
                  active ? 'bg-[#F4F4F6] text-[#090A0F]' : 'text-[#9BA1B0] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Executive Summary Panel (Sparkline Cards) */}
      <ExecutiveSummaryPanel
        state={state}
        collapsed={summaryCollapsed}
        onToggleCollapsed={() => setSummaryCollapsed((prev) => !prev)}
        onSelectCard={handleSelectExecutiveCard}
      />

      {/* Compact Command & Multi-Strategy Search Bar (Fixed height, results open as floating popover) */}
      <section className="shrink-0 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 pt-3.5 pb-3">
        <div
          ref={searchBoxRef}
          className="relative rounded-xl border border-white/[0.09] bg-[#0B0D13]/78 px-4 py-3"
        >
          <div className="flex flex-col xl:flex-row xl:items-center gap-3">
            {/* Compact Submodule Context */}
            <div className="shrink-0 xl:pr-4 xl:border-r xl:border-white/[0.08]">
              <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-white leading-tight">
                Aprovisionamiento y Proveedores
              </h1>
              <p className="mt-0.5 text-xs text-[#9BA1B0]">
                {SECTION_LABELS[activeSection]} ·{' '}
                <span className="font-mono text-[#D4D8E2] tabular-nums">{state.currentDate}</span>
              </p>
            </div>

            {/* Search Input */}
            <div className="relative flex-1 min-w-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#767D8F]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                role="searchbox"
                value={query}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder='Buscar SKU, insumo, proveedor, RUC, OCS o estado ("sin stock", "bajo stock", "leceh")...'
                aria-label="Buscador inteligente de aprovisionamiento y proveedores"
                className="w-full rounded-lg border border-white/[0.1] bg-[#07080C] py-2 pl-9 pr-8 text-xs sm:text-[13px] text-[#F4F4F6] placeholder:text-[#767D8F] focus:border-white/35 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[#767D8F] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Search Algorithm Mode Selector */}
            <div
              role="group"
              aria-label="Modo de algoritmo de búsqueda"
              className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#07080C] p-0.5 shrink-0"
            >
              {SEARCH_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSearchMode(m.id)}
                  className={`rounded-md px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    searchMode === m.id
                      ? 'bg-[#1D212D] text-white'
                      : 'text-[#8F96A6] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Queries & Live Engine Readout */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[#767D8F] mr-0.5">Consultas:</span>
              {QUICK_SEARCH_QUERIES.map((q) => (
                <button
                  key={q.query}
                  type="button"
                  onClick={() => {
                    setQuery(q.query);
                    setSearchFocused(true);
                  }}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    query.toLowerCase() === q.query
                      ? 'border-white/40 bg-[#F4F4F6] text-[#090A0F]'
                      : 'border-white/[0.08] bg-white/[0.03] text-[#A1A7B5] hover:border-white/20 hover:text-white'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>

            <span className="font-mono text-[11px] text-[#767D8F] tabular-nums">
              {query.trim()
                ? `${searchResult.hits.length} coincidencias · ${searchResult.dominantStrategy} · ${(
                    searchResult.durationUs / 1000
                  ).toFixed(2)} ms`
                : `${searchResult.indexedDocsCount} registros indexados (Hash O(1) + Trie + Fuzzy)`}
            </span>
          </div>

          {/* Floating Cross-Submodule Search Results Overlay (never pushes viewport layout) */}
          {showSearchResults && (
            <div className="absolute left-0 right-0 top-full mt-2 z-40 rounded-xl border border-white/[0.12] bg-[#0B0D13] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.82)] max-h-[340px] overflow-y-auto">
              {searchResult.hits.length === 0 ? (
                <p className="py-4 text-center text-xs text-[#8F96A6]">
                  Sin resultados para «{query}» con modo {searchMode}. Prueba en modo Híbrido o Difuso.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {searchResult.hits.map((hit) => {
                    const urgencyText =
                      hit.doc.urgency === 3
                        ? 'text-[#F87171]'
                        : hit.doc.urgency === 2
                          ? 'text-[#FBBF24]'
                          : 'text-[#34D399]';
                    return (
                      <button
                        key={hit.doc.key}
                        type="button"
                        onClick={() => handleSelectSearchHit(hit)}
                        className="group flex items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#11141E] px-3.5 py-2.5 text-left transition-colors hover:border-white/30 hover:bg-[#171B28]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[11px]">
                            <span className="font-medium text-[#A1A7B5]">
                              {SECTION_LABELS[hit.doc.section]}
                            </span>
                            <span className="text-white/20">·</span>
                            <span className="font-mono text-[10px] text-[#767D8F]">
                              {hit.strategy}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs font-semibold text-[#F4F4F6] truncate">
                            {hit.doc.title}
                          </p>
                          <p className="text-[11px] text-[#9BA1B0] truncate">
                            {hit.doc.subtitle}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`font-mono text-[11px] font-medium ${urgencyText}`}>
                            {hit.doc.statusLabel}
                          </span>
                          <ArrowRight
                            className="h-3.5 w-3.5 text-[#767D8F] transition-transform group-hover:translate-x-0.5 group-hover:text-white"
                            aria-hidden="true"
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Scrollable Data-List Workspace Container (zero clipped items) */}
      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 pb-10">
        {activeSection === 'orders-stock' && (
          <OrdersStockView
            state={state}
            selectedEntityId={selectedEntityId}
            stockQuickFilter={stockQuickFilter}
            onChangeStockQuickFilter={setStockQuickFilter}
            onSelectEntity={setSelectedEntityId}
            onRunMrp={onRunMrp}
            onAcceptProposedDate={onAcceptProposedDate}
            onReceiveLot={onReceiveLot}
          />
        )}

        {activeSection === 'suppliers' && (
          <SuppliersView
            state={state}
            selectedEntityId={selectedEntityId}
            onSelectEntity={setSelectedEntityId}
            onUpdateSupplier={onUpdateSupplier}
            onRecordDelay={onRecordDelay}
          />
        )}

        {activeSection === 'purchases' && (
          <PurchasesView
            state={state}
            onAdvanceRequisition={onAdvanceRequisition}
          />
        )}

        {activeSection === 'plant-fefo' && (
          <PlantFefoView
            state={state}
            onExecuteStep={onExecuteProductionStep}
          />
        )}

        {activeSection === 'quality-dispatch' && (
          <QualityDispatchView
            state={state}
            onResolveInspection={onResolveInspection}
            onAdvanceCapa={onAdvanceCapa}
            onCreateASN={onCreateASN}
            onAdvanceDispatch={onAdvanceDispatch}
          />
        )}
      </main>

      {/* Floating Status Toast (never alters viewport height) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 flex max-w-md items-start justify-between gap-4 rounded-xl border px-4 py-3 text-xs shadow-[0_18px_48px_rgba(0,0,0,0.75)] ${
            toast.ok
              ? 'border-[#34D399]/30 bg-[#0B1412] text-[#F4F4F6]'
              : 'border-[#F87171]/35 bg-[#190D0E] text-[#F4F4F6]'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {toast.ok ? (
              <CheckCircle2 className="h-4 w-4 text-[#34D399] shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <XCircle className="h-4 w-4 text-[#F87171] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <span className="leading-relaxed">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={onDismissToast}
            aria-label="Cerrar aviso"
            className="text-[#9BA1B0] hover:text-white shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <NewOrderDrawer
        open={drawerOpen}
        state={state}
        onClose={() => setDrawerOpen(false)}
        onRegisterOrder={onRegisterOrder}
      />
    </div>
  );
};
