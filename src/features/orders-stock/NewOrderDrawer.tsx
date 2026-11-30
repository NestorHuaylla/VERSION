import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { AppState, Priority } from '../../shared/types/domain';

interface NewOrderDrawerProps {
  open: boolean;
  state: AppState;
  onClose: () => void;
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
}

export const NewOrderDrawer: React.FC<NewOrderDrawerProps> = ({
  open,
  state,
  onClose,
  onRegisterOrder,
}) => {
  const [orderId, setOrderId] = useState(() => `OCS-2026-${105 + state.orders.length}`);
  const [supermarketName, setSupermarketName] = useState('Supermercados Andinos');
  const [destinationDC, setDestinationDC] = useState('CD Lima Sur — Villa El Salvador');
  const [productId, setProductId] = useState(state.products[0]?.id ?? 'PRD-001');
  const [quantity, setQuantity] = useState('450');
  const [requiredDate, setRequiredDate] = useState('2026-11-30');
  const [priority, setPriority] = useState<Priority>('ALTA');
  const [notes, setNotes] = useState('Reposición programada de góndola.');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const product = state.products.find((p) => p.id === productId) ?? state.products[0];
    if (!product) return;
    const qty = Math.max(10, Number(quantity) || 100);
    onRegisterOrder({
      id: orderId.trim() || `OCS-2026-${Date.now().toString().slice(-3)}`,
      version: 1,
      supermarketName: supermarketName.trim() || 'Supermercados Andinos',
      destinationDC: destinationDC.trim() || 'CD Central',
      requiredDate,
      priority,
      lines: [
        {
          productId: product.id,
          sku: product.sku,
          quantity: qty,
          unitPrice: product.id === 'PRD-002' ? 9.4 : product.id === 'PRD-003' ? 5.2 : 6.8,
        },
      ],
      notes: notes.trim() || undefined,
    });
    setOrderId(`OCS-2026-${106 + state.orders.length}`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-order-drawer-title"
    >
      <div className="h-full w-full max-w-md bg-[#0B0D13] border-l border-white/[0.10] p-6 overflow-y-auto flex flex-col text-[#F4F4F6]">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-4">
          <div>
            <h2 id="new-order-drawer-title" className="text-base font-semibold text-white">
              Nueva orden de supermercado (OCS)
            </h2>
            <p className="mt-0.5 text-xs text-[#9BA1B0]">
              Registra una orden con validación de catálogo e idempotencia O(1).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="rounded-lg p-1.5 text-[#9BA1B0] hover:bg-white/[0.08] hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 flex-1 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="font-medium text-[#D4D8E2]">Código OCS</span>
              <input
                type="text"
                required
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 font-mono text-xs text-white focus:border-white/40 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#D4D8E2]">Prioridad</span>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 text-xs text-white focus:border-white/40 focus:outline-none"
              >
                <option value="ALTA">Alta</option>
                <option value="MEDIA">Media</option>
                <option value="BAJA">Baja</option>
              </select>
            </label>
          </div>

          <label className="block">
            <span className="font-medium text-[#D4D8E2]">Cadena de supermercado</span>
            <input
              type="text"
              required
              value={supermarketName}
              onChange={(e) => setSupermarketName(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 text-xs text-white focus:border-white/40 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="font-medium text-[#D4D8E2]">Centro de distribución destino</span>
            <input
              type="text"
              required
              value={destinationDC}
              onChange={(e) => setDestinationDC(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 text-xs text-white focus:border-white/40 focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="font-medium text-[#D4D8E2]">Producto / SKU</span>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 text-xs text-white focus:border-white/40 focus:outline-none"
            >
              {state.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="font-medium text-[#D4D8E2]">Cantidad (unidades)</span>
              <input
                type="number"
                min={10}
                step={10}
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 font-mono text-xs text-white focus:border-white/40 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="font-medium text-[#D4D8E2]">Fecha requerida</span>
              <input
                type="date"
                required
                value={requiredDate}
                onChange={(e) => setRequiredDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 font-mono text-xs text-white focus:border-white/40 focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="font-medium text-[#D4D8E2]">Observaciones</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-white/[0.12] bg-[#07080C] px-3 py-2 text-xs text-white focus:border-white/40 focus:outline-none"
            />
          </label>

          <div className="pt-4 flex items-center gap-2 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-lg border border-white/[0.14] bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-[#D4D8E2] hover:bg-white/[0.10]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 rounded-lg bg-[#F4F4F6] px-4 py-2.5 text-xs font-semibold text-[#090A0F] hover:bg-white"
            >
              Registrar OCS
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
