import React, { useState } from 'react';
import { Download } from 'lucide-react';
import type { AppState } from '../engine/types';
import { EditorialHeader, metalabGhostButtonClass, metalabPillButtonClass } from './ui';

interface AuditViewProps {
  state: AppState;
  onExportAuditCsv: () => void;
}

const ALGORITHMS_TABLE = [
  {
    name: 'Tabla hash (HashIndex)',
    purpose: 'Búsqueda inmediata de órdenes, materiales, lotes y proveedores por ID.',
    time: 'O(1) prom. / O(n) peor',
    space: 'O(r)',
  },
  {
    name: 'Búsqueda binaria',
    purpose: 'Consulta exacta en catálogos ordenados por SKU/código.',
    time: 'O(log n)',
    space: 'O(1)',
  },
  {
    name: 'Ordenamiento (Sort)',
    purpose: 'Ranking multicriterio de proveedores y listas de análisis.',
    time: 'O(n log n)',
    space: 'O(n)',
  },
  {
    name: 'MRP simplificado',
    purpose: 'Explosión de BOM, descuento de stock liberado y cálculo de necesidad neta.',
    time: 'O(l · c + m)',
    space: 'O(m)',
  },
  {
    name: 'EDD (Earliest Due Date)',
    purpose: 'Secuenciación greedy de órdenes de producción por fecha requerida más próxima.',
    time: 'O(o log o)',
    space: 'O(o)',
  },
  {
    name: 'Scoring multicriterio',
    purpose: 'Evaluación ponderada (0.30 Cal + 0.25 OTIF + 0.20 Precio + 0.15 Plazo + 0.10 Riesgo).',
    time: 'O(n log n)',
    space: 'O(n)',
  },
  {
    name: 'FEFO (Min-Heap)',
    purpose: 'Priorización de lotes liberados con fecha de vencimiento más cercana.',
    time: 'O(k) build / O(log k) ext.',
    space: 'O(k)',
  },
  {
    name: 'Punto de reposición (ROP)',
    purpose: 'Disparo de abastecimiento: demanda en lead time + stock de seguridad.',
    time: 'O(1) por material',
    space: 'O(1)',
  },
];

export function AuditView({ state, onExportAuditCsv }: AuditViewProps) {
  const [moduleFilter, setModuleFilter] = useState<string>('TODOS');
  const modules = ['TODOS', ...Array.from(new Set(state.auditLog.map((a) => a.module)))];

  const filteredLogs = state.auditLog.filter((entry) =>
    moduleFilter === 'TODOS' ? true : entry.module === moduleFilter
  );

  return (
    <div className="max-w-[1440px] mx-auto px-5 sm:px-10 pt-20 pb-20 space-y-14">
      <EditorialHeader
        eyebrow="08 / AUDITORÍA RNF-03 & ALGORITMOS ADA"
        titleLine1="Bitácora"
        titleLine2="& complejidad"
        subtitle="Trazabilidad inmutable de eventos con usuario, rol, fecha y motivo (RF-19, RNF-03) junto a la matriz formal de complejidad algorítmica del curso ADA."
        action={
          <button type="button" onClick={onExportAuditCsv} className={metalabGhostButtonClass}>
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Exportar bitácora CSV
          </button>
        }
      />

      {/* Audit Log Table */}
      <section className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-black/10 dark:border-white/12 pb-5">
          <div>
            <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white">
              Registro inmutable de eventos
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              {filteredLogs.length} eventos registrados en la sesión y persistencia local.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por servicio">
            <span className="font-mono text-xs text-neutral-500 dark:text-neutral-400 mr-1">
              Filtrar por:
            </span>
            {modules.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModuleFilter(m)}
                className={metalabPillButtonClass(moduleFilter === m)}
              >
                {m === 'TODOS' ? 'Todos' : m}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                <th className="py-3 pr-4 font-normal">Fecha / Hora</th>
                <th className="py-3 px-3 font-normal">Servicio / Acción</th>
                <th className="py-3 px-3 font-normal">Entidad</th>
                <th className="py-3 px-3 font-normal">Responsable</th>
                <th className="py-3 pl-4 font-normal">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10 text-xs">
              {filteredLogs.map((log) => (
                <tr
                  key={log.id}
                  className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <td className="py-3.5 pr-4 font-mono tabular-nums text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                    {log.timestamp.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <div className="font-medium text-neutral-950 dark:text-white">{log.module}</div>
                    <div className="font-mono text-indigo-600 dark:text-indigo-400 mt-0.5">
                      {log.action}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 font-mono font-semibold text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                    {log.entityId}
                  </td>
                  <td className="py-3.5 px-3 text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                    {log.actor}
                  </td>
                  <td className="py-3.5 pl-4 text-neutral-600 dark:text-neutral-400">
                    {log.detail}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Algorithms Complexity Matrix (Section 6 & 8A) */}
      <section className="space-y-4">
        <div className="border-b border-black/10 dark:border-white/12 pb-4">
          <p className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
            ESPECIFICACIÓN FORMAL · SECCIÓN 6 &amp; 8A
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-light text-neutral-950 dark:text-white mt-1">
            Algoritmos implementados en el motor web
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            Correspondencia directa con el documento de Análisis y Diseño de Algoritmos.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-black/10 dark:border-white/12 font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                <th className="py-3 pr-4 font-normal">Algoritmo / Estructura</th>
                <th className="py-3 px-3 font-normal">Propósito en el módulo</th>
                <th className="py-3 px-3 font-normal text-right">Temporal</th>
                <th className="py-3 pl-4 font-normal text-right">Espacial</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10 text-xs">
              {ALGORITHMS_TABLE.map((row) => (
                <tr
                  key={row.name}
                  className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors"
                >
                  <td className="py-3.5 pr-4 font-medium text-neutral-950 dark:text-white whitespace-nowrap">
                    {row.name}
                  </td>
                  <td className="py-3.5 px-3 text-neutral-600 dark:text-neutral-400">
                    {row.purpose}
                  </td>
                  <td className="py-3.5 px-3 text-right font-mono tabular-nums text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                    {row.time}
                  </td>
                  <td className="py-3.5 pl-4 text-right font-mono tabular-nums text-neutral-700 dark:text-neutral-300 whitespace-nowrap">
                    {row.space}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
