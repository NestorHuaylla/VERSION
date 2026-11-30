import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import type { AppState } from '../engine/types';
import {
  searchControlTower,
  type ModuleId,
  type SearchResultItem,
  type TelemetryRecord,
} from '../services/apiService';

interface CommandPaletteProps {
  open: boolean;
  state: AppState;
  onClose: () => void;
  onSelectEntity: (moduleId: ModuleId, entityId: string, telemetry: TelemetryRecord) => void;
}

export function CommandPalette({
  open,
  state,
  onClose,
  onSelectEntity,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const searchResult = useMemo(() => searchControlTower(state, query), [state, query]);
  const items = searchResult.items;

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleChoose = (item: SearchResultItem) => {
    onSelectEntity(item.moduleId, item.id, searchResult.telemetry);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      handleChoose(items[selectedIndex]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos y búsqueda instantánea"
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-[#0D0D11] border border-white/15 shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-white/10">
          <Search className="w-4 h-4 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar orden (OCS-2026-101), SKU (SKU-YOG-1000), lote (LOT-MP-2401) o proveedor..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-[#A1A1AA]/60 focus:outline-none"
          />
          <span className="font-mono text-[10px] text-[#10B981] tabular-nums whitespace-nowrap">
            {searchResult.telemetry.durationUs} µs
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar paleta de comandos"
            className="p-1 text-[#A1A1AA] hover:text-white transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto divide-y divide-white/[0.06]">
          {items.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-[#A1A1AA]">
              Sin coincidencias para <span className="font-mono text-white">"{query}"</span>.
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={`${item.type}-${item.id}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleChoose(item)}
                  className={`w-full px-5 py-3.5 text-left flex items-center justify-between gap-4 transition-colors ${
                    active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[10px] text-[#A1A1AA] px-1.5 py-0.5 rounded bg-white/[0.06]">
                        {item.type}
                      </span>
                      <span className="text-sm font-medium text-white truncate">
                        {item.title}
                      </span>
                    </div>
                    <p className="text-xs text-[#A1A1AA] mt-1 truncate">{item.subtitle}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                    <span className="text-[#A1A1AA]">{item.matchMethod}</span>
                    <ArrowRight
                      className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-[#A1A1AA]/40'}`}
                      aria-hidden="true"
                    />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-5 py-2.5 border-t border-white/10 bg-[#060608] flex items-center justify-between text-[11px] font-mono text-[#A1A1AA]">
          <span>↑↓ navegar · Enter ir al módulo · Esc cerrar</span>
          <span>Índice Hash O(1) + Binario O(log n)</span>
        </div>
      </div>
    </div>
  );
}
