import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { AppState } from '../engine/types';
import {
  binarySearchByKey,
  calculateReorderPoint,
  daysBetween,
  FefoMinHeap,
  getEligibleMaterialStock,
  HashIndex,
} from '../engine/algorithms';
import {
  EditorialHeader,
  getLotTone,
  metalabInputClass,
  metalabPillButtonClass,
  metalabPrimaryButtonClass,
  metalabSelectClass,
  StatusText,
} from './ui';

interface InventoryViewProps {
  state: AppState;
  onReceiveLot: (payload: {
    materialId: string;
    supplierId: string;
    quantity: number;
    expiryDate: string;
    sourceDocument: string;
    location: string;
  }) => void;
}

export function InventoryView({ state, onReceiveLot }: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'lotes' | 'rop' | 'bom'>('lotes');
  const [fefoMaterialId, setFefoMaterialId] = useState(state.materials[0]?.id ?? 'MAT-001');
  const [skuSearch, setSkuSearch] = useState('');

  // Receive lot form
  const [showLotForm, setShowLotForm] = useState(false);
  const [matId, setMatId] = useState(state.materials[0]?.id ?? 'MAT-001');
  const [supId, setSupId] = useState(state.suppliers[0]?.id ?? 'PRV-001');
  const [qty, setQty] = useState(250);
  const [expiryDate, setExpiryDate] = useState('2027-01-15');
  const [sourceDocument, setSourceDocument] = useState('GR-001-9520');
  const [location, setLocation] = useState('ZONA-CUAR-01');

  const materialIndex = useMemo(() => new HashIndex(state.materials), [state.materials]);
  const supplierIndex = useMemo(() => new HashIndex(state.suppliers), [state.suppliers]);

  // Explicit FEFO min-heap extraction order preview for selected material (O(k) build + O(log k) extract)
  const fefoQueue = useMemo(() => {
    const eligible = state.materialLots.filter(
      (l) =>
        l.materialId === fefoMaterialId &&
        l.status === 'LIBERADO' &&
        l.expiryDate >= state.currentDate &&
        l.quantity > 0
    );
    const heap = new FefoMinHeap(eligible);
    const ordered = [];
    while (heap.size() > 0) {
      ordered.push(heap.extractMin()!);
    }
    return ordered;
  }, [state.materialLots, fefoMaterialId, state.currentDate]);

  // Binary search demonstration on sorted SKU catalog O(log n)
  const sortedProducts = useMemo(
    () => state.products.slice().sort((a, b) => a.sku.localeCompare(b.sku)),
    [state.products]
  );

  const binaryMatch = useMemo(() => {
    if (!skuSearch.trim()) return null;
    return binarySearchByKey(sortedProducts, (p) => p.sku, skuSearch);
  }, [sortedProducts, skuSearch]);

  const handleLotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onReceiveLot({
      materialId: matId,
      supplierId: supId,
      quantity: Number(qty),
      expiryDate,
      sourceDocument,
      location,
    });
    setShowLotForm(false);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pt-20 pb-20 space-y-10">
      <EditorialHeader
        eyebrow="03 / INVENTARIO, FEFO Y RECETAS BOM"
        titleLine1="Lotes, FEFO"
        titleLine2="& MRP"
        subtitle="Control de stock liberado frente a cuarentena o bloqueo, cola Min-Heap FEFO (T09), punto de reposición ROP y búsqueda binaria en catálogo SKU/GTIN (RF-04, RF-05, RF-10)."
        action={
          <button
            type="button"
            onClick={() => setShowLotForm((v) => !v)}
            className={metalabPrimaryButtonClass}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Registrar recepción de lote
          </button>
        }
      />

      {showLotForm && (
        <form
          onSubmit={handleLotSubmit}
          className="rounded-2xl border border-black/12 dark:border-white/15 bg-black/[0.02] dark:bg-white/[0.03] backdrop-blur-md p-6 space-y-5 animate-metalab-fade-up"
        >
          <div className="flex items-start justify-between gap-4 border-b border-black/10 dark:border-white/12 pb-4">
            <div>
              <h2 className="font-editorial text-2xl font-light text-neutral-950 dark:text-white">
                Ingreso de lote de materia prima (RF-10)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Todo lote recibido ingresa en estado CUARENTENA hasta su liberación formal en Calidad (T06).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowLotForm(false)}
              className="text-xs font-medium text-neutral-500 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white underline underline-offset-4"
            >
              Cerrar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div className="lg:col-span-2">
              <label htmlFor="lot-mat" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Materia prima
              </label>
              <select
                id="lot-mat"
                value={matId}
                onChange={(e) => setMatId(e.target.value)}
                className={`w-full ${metalabSelectClass}`}
              >
                {state.materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="lot-sup" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Proveedor
              </label>
              <select
                id="lot-sup"
                value={supId}
                onChange={(e) => setSupId(e.target.value)}
                className={`w-full ${metalabSelectClass}`}
              >
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} — {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lot-qty" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Cantidad
              </label>
              <input
                id="lot-qty"
                type="number"
                min={1}
                required
                value={qty}
                onChange={(e) => setQty(Number(e.target.value))}
                className={`${metalabInputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="lot-exp" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Vencimiento
              </label>
              <input
                id="lot-exp"
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className={`${metalabInputClass} font-mono tabular-nums`}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label htmlFor="lot-doc" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Guía / Documento origen
              </label>
              <input
                id="lot-doc"
                type="text"
                required
                value={sourceDocument}
                onChange={(e) => setSourceDocument(e.target.value)}
                className={`${metalabInputClass} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="lot-loc" className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Ubicación almacén
              </label>
              <input
                id="lot-loc"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className={`${metalabInputClass} font-mono`}
              />
            </div>
            <div className="flex justify-end">
              <button type="submit" className={metalabPrimaryButtonClass}>
                Ingresar a Cuarentena
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Metalab Editorial Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mr-2">
          Vista:
        </span>
        {[
          { id: 'lotes' as const, label: 'Lotes y Cola FEFO' },
          { id: 'rop' as const, label: 'Stock Disponible y Punto de Reposición' },
          { id: 'bom' as const, label: 'Catálogo SKU/GTIN y Recetas BOM' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={metalabPillButtonClass(subTab === tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'lotes' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-10 items-start">
          {/* Lots table */}
          <div className="xl:col-span-8">
            <div className="pb-4 border-b border-black/10 dark:border-white/12">
              <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
                Maestro de lotes de materia prima
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Regla crítica: lotes en CUARENTENA, BLOQUEADO, RECHAZADO o vencidos se excluyen automáticamente de MRP y FEFO.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                    <th className="py-3.5 pr-4 font-normal">Lote / Guía</th>
                    <th className="py-3.5 px-3 font-normal">Material</th>
                    <th className="py-3.5 px-3 font-normal text-right">Cantidad</th>
                    <th className="py-3.5 px-3 font-normal">Vencimiento</th>
                    <th className="py-3.5 px-3 font-normal">Ubicación</th>
                    <th className="py-3.5 pl-4 font-normal text-right">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {state.materialLots.map((lot) => {
                    const mat = materialIndex.get(lot.materialId);
                    const sup = supplierIndex.get(lot.supplierId);
                    const daysLeft = daysBetween(state.currentDate, lot.expiryDate);
                    return (
                      <tr
                        key={lot.id}
                        className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                      >
                        <td className="py-4 pr-4">
                          <div className="font-mono text-xs font-semibold text-neutral-950 dark:text-white">
                            {lot.id}
                          </div>
                          <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                            {lot.sourceDocument}
                          </div>
                        </td>
                        <td className="py-4 px-3">
                          <div className="text-sm font-medium text-neutral-950 dark:text-white">
                            {mat?.name ?? lot.materialId}
                          </div>
                          <div className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                            {sup?.name ?? lot.supplierId}
                          </div>
                        </td>
                        <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-950 dark:text-white">
                          {lot.quantity} {mat?.unit ?? ''}
                        </td>
                        <td className="py-4 px-3 font-mono text-xs tabular-nums">
                          <div
                            className={
                              daysLeft < 0
                                ? 'text-red-600 dark:text-red-400 font-semibold'
                                : daysLeft <= 10
                                ? 'text-amber-600 dark:text-amber-400 font-semibold'
                                : 'text-neutral-800 dark:text-neutral-200'
                            }
                          >
                            {lot.expiryDate}
                          </div>
                          <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                            {daysLeft < 0 ? 'Vencido' : `${daysLeft} d`}
                          </div>
                        </td>
                        <td className="py-4 px-3 font-mono text-xs text-neutral-600 dark:text-neutral-400">
                          {lot.location}
                        </td>
                        <td className="py-4 pl-4 text-right">
                          <StatusText status={lot.status} tone={getLotTone(lot.status)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* FEFO Min-Heap Live Priority Queue */}
          <aside className="xl:col-span-4 rounded-2xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] backdrop-blur-md p-6 space-y-5">
            <div className="border-b border-black/10 dark:border-white/10 pb-4">
              <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                MIN-HEAP · O(log k)
              </p>
              <h2 className="font-editorial text-2xl font-light text-neutral-950 dark:text-white mt-1">
                Cola de prioridad FEFO
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Orden exacto de extracción por vencimiento más próximo (T09).
              </p>
            </div>
            <div>
              <label
                htmlFor="fefo-mat-select"
                className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5"
              >
                Seleccionar materia prima
              </label>
              <select
                id="fefo-mat-select"
                value={fefoMaterialId}
                onChange={(e) => setFefoMaterialId(e.target.value)}
                className={`w-full ${metalabSelectClass}`}
              >
                {state.materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            {fefoQueue.length === 0 ? (
              <p className="text-xs text-red-600 dark:text-red-400 py-3">
                No existen lotes LIBERADOS y vigentes disponibles para este material.
              </p>
            ) : (
              <ol className="divide-y divide-black/10 dark:divide-white/10 border-t border-black/10 dark:border-white/10">
                {fefoQueue.map((lot, idx) => (
                  <li key={lot.id} className="py-3.5 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono font-semibold text-neutral-950 dark:text-white">
                        #{idx + 1} · {lot.id}
                      </div>
                      <div className="text-neutral-500 dark:text-neutral-400 mt-0.5">
                        Vence{' '}
                        <span className="font-mono text-neutral-900 dark:text-neutral-200">
                          {lot.expiryDate}
                        </span>{' '}
                        · {lot.location}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums font-semibold text-indigo-600 dark:text-indigo-400">
                      {lot.quantity} {materialIndex.get(lot.materialId)?.unit}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </aside>
        </div>
      )}

      {subTab === 'rop' && (
        <section>
          <div className="pb-4 border-b border-black/10 dark:border-white/12">
            <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
              Balance de disponibilidad y punto de reposición — O(1)
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              ROP = Demanda diaria × Lead Time + Stock de seguridad. Disponible = Liberado vigente − Reservas.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  <th className="py-3.5 pr-4 font-normal">Código / Material</th>
                  <th className="py-3.5 px-3 font-normal text-right">Liberado Vigente</th>
                  <th className="py-3.5 px-3 font-normal text-right">Reservado</th>
                  <th className="py-3.5 px-3 font-normal text-right">Disponible</th>
                  <th className="py-3.5 px-3 font-normal text-right">ROP</th>
                  <th className="py-3.5 pl-4 font-normal text-right">Condición</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/10 dark:divide-white/10">
                {state.materials.map((mat) => {
                  const eligible = getEligibleMaterialStock(mat.id, state.materialLots, state.currentDate);
                  const available = Math.max(0, Number((eligible - mat.reservedStock).toFixed(2)));
                  const rop = calculateReorderPoint(mat);
                  const belowRop = available <= rop;
                  return (
                    <tr
                      key={mat.id}
                      className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <td className="py-4 pr-4">
                        <div className="font-medium text-neutral-950 dark:text-white">{mat.name}</div>
                        <div className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                          {mat.code} · LT {mat.leadTimeDays}d · SS {mat.safetyStock} {mat.unit}
                        </div>
                      </td>
                      <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                        {eligible} {mat.unit}
                      </td>
                      <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                        {mat.reservedStock} {mat.unit}
                      </td>
                      <td className="py-4 px-3 text-right font-mono tabular-nums font-semibold text-neutral-950 dark:text-white">
                        {available} {mat.unit}
                      </td>
                      <td className="py-4 px-3 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                        {rop} {mat.unit}
                      </td>
                      <td className="py-4 pl-4 text-right">
                        <StatusText
                          status={belowRop ? 'BAJO_ROP' : 'OPTIMO'}
                          tone={belowRop ? 'red' : 'emerald'}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {subTab === 'bom' && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-editorial text-2xl font-light text-neutral-950 dark:text-white">
                Búsqueda binaria en catálogo SKU — O(log n)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                Escriba un SKU exacto (ej. <span className="font-mono">SKU-AVE-500</span>,{' '}
                <span className="font-mono">SKU-YOG-1000</span>, <span className="font-mono">SKU-GAL-250</span>).
              </p>
            </div>
            <div className="relative w-full sm:w-80">
              <Search
                className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={skuSearch}
                onChange={(e) => setSkuSearch(e.target.value)}
                placeholder="Buscar SKU exacto..."
                aria-label="Búsqueda binaria por SKU"
                className={`${metalabInputClass} pl-10 font-mono`}
              />
            </div>
          </div>

          {skuSearch.trim() && (
            <div className="rounded-xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] px-5 py-3.5 text-xs">
              {binaryMatch ? (
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  Coincidencia exacta O(log n): <span className="font-mono">{binaryMatch.sku}</span> —{' '}
                  {binaryMatch.name} (GTIN <span className="font-mono">{binaryMatch.gtin}</span>)
                </span>
              ) : (
                <span className="text-neutral-600 dark:text-neutral-400">
                  Sin coincidencia exacta para{' '}
                  <span className="font-mono text-neutral-950 dark:text-white">
                    {skuSearch.toUpperCase()}
                  </span>{' '}
                  en el catálogo ordenado.
                </span>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {sortedProducts.map((product) => (
              <article
                key={product.id}
                className="rounded-2xl border border-black/10 dark:border-white/12 bg-black/[0.02] dark:bg-white/[0.03] p-6 space-y-4"
              >
                <div className="border-b border-black/10 dark:border-white/10 pb-4">
                  <div className="font-mono text-xs text-indigo-600 dark:text-indigo-400">
                    {product.sku} · GTIN {product.gtin}
                  </div>
                  <h3 className="font-editorial text-2xl font-light text-neutral-950 dark:text-white mt-1.5">
                    {product.name}
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    {product.category} · Cap. {product.unitsPerDayCapacity} {product.unit}/día
                  </p>
                </div>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-neutral-500 dark:text-neutral-400 border-b border-black/10 dark:border-white/10 font-mono text-[11px]">
                      <th className="py-2 font-normal">Componente BOM</th>
                      <th className="py-2 font-normal text-right">Consumo</th>
                      <th className="py-2 font-normal text-right">Merma</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/10 dark:divide-white/10">
                    {product.bom.map((comp) => {
                      const mat = materialIndex.get(comp.materialId);
                      return (
                        <tr key={comp.materialId}>
                          <td className="py-2.5 text-neutral-900 dark:text-neutral-100">
                            {mat?.name ?? comp.materialId}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                            {comp.unitConsumption} {mat?.unit}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                            {(comp.extraScrapRate * 100).toFixed(0)}%
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </article>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
