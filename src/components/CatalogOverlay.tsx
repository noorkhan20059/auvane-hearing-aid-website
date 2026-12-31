import { useState } from 'react';
import { Check, ShoppingBag, X } from 'lucide-react';
import { formatMoney } from '../lib/api';
import type { ProductRecord } from '../types/shop';
import { ProductArtwork } from './ProductArtwork';

interface CatalogOverlayProps {
  open: boolean;
  products: ProductRecord[];
  onClose: () => void;
  onAddToCart: (product: ProductRecord) => void;
  onOrderNow: (product: ProductRecord) => void;
}

export function CatalogOverlay({
  open,
  products,
  onClose,
  onAddToCart,
  onOrderNow,
}: CatalogOverlayProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  if (!open) return null;

  const detail = selectedId
    ? products.find((p) => p.id === selectedId) ?? null
    : null;

  const handleAdd = (prod: ProductRecord) => {
    onAddToCart(prod);
    setJustAddedId(prod.id);
    window.setTimeout(() => setJustAddedId((c) => (c === prod.id ? null : c)), 1400);
  };

  return (
    <div
      className="auvane-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Auvane Collection"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="auvane-modal-card max-w-[1040px] max-h-[88svh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <p className="font-mono-auvane text-[11px] tracking-[0.09em] text-[#e3c8b4] uppercase m-0 mb-1.5">
              Auvane Collection
            </p>
            <h2 className="text-[28px] sm:text-[34px] font-medium tracking-[-0.025em] text-[#f4efea] m-0 leading-[1.1]">
              {detail ? detail.name : 'Choose your finish'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {detail && (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="auvane-btn-secondary px-4 py-2 text-[13px]"
              >
                All Models
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close collection"
              className="auvane-icon-close"
            >
              <X className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
        </div>

        {detail ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
            <div className="rounded-2xl overflow-hidden border border-[rgba(244,226,212,0.14)]">
              <ProductArtwork finish={detail.finish} className="w-full h-auto block" />
            </div>
            <div className="space-y-5">
              <div>
                <p className="font-mono-auvane text-[11px] tracking-[0.08em] text-[#cdbfb5] uppercase m-0 mb-1">
                  {detail.finishLabel} · {detail.weightGrams} g each · {detail.batteryHours} h battery
                </p>
                <div className="flex items-baseline gap-3 mt-2">
                  <span className="text-[28px] font-medium text-[#f4efea] tabular-nums">
                    {formatMoney(detail.price)}
                  </span>
                  {detail.compareAtPrice && (
                    <span className="text-[15px] text-[#cdbfb5] line-through tabular-nums">
                      {formatMoney(detail.compareAtPrice)}
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-[#e3c8b4] m-0 mt-1">
                  {detail.stock > 0
                    ? `In stock · ${detail.stock} pairs available · Complimentary insured delivery`
                    : 'Currently out of stock'}
                </p>
              </div>

              <p className="text-[15px] leading-[1.55] text-[#cdbfb5] m-0">
                {detail.description}
              </p>

              <ul className="m-0 p-0 list-none space-y-2 border-t border-[rgba(244,226,212,0.14)] pt-4">
                {detail.highlights.map((h) => (
                  <li key={h} className="flex items-center gap-2.5 text-[14px] text-[#f4efea]">
                    <Check className="w-4 h-4 text-[#e3c8b4] shrink-0" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  disabled={detail.stock <= 0}
                  onClick={() => onOrderNow(detail)}
                  className="auvane-btn-primary flex-1 py-3.5 text-[13px] tracking-[0.06em]"
                >
                  ORDER NOW
                </button>
                <button
                  type="button"
                  disabled={detail.stock <= 0}
                  onClick={() => handleAdd(detail)}
                  className="auvane-btn-secondary px-5 py-3.5 text-[13px] inline-flex items-center justify-center gap-2"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {justAddedId === detail.id ? 'Added' : 'Add to Bag'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {products.map((prod) => {
              const added = justAddedId === prod.id;
              return (
                <article
                  key={prod.id}
                  className="flex flex-col rounded-2xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(prod.id)}
                    className="p-0 bg-transparent border-0 cursor-pointer text-left block w-full"
                    aria-label={`View details for ${prod.name}`}
                  >
                    <ProductArtwork finish={prod.finish} className="w-full h-auto block" />
                  </button>

                  <div className="p-5 flex-1 flex flex-col">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h3 className="m-0 text-[19px] font-medium text-[#f4efea]">
                        {prod.name}
                      </h3>
                      <span className="text-[16px] font-medium text-[#f4efea] tabular-nums shrink-0">
                        {formatMoney(prod.price)}
                      </span>
                    </div>
                    <p className="m-0 text-[12px] text-[#cdbfb5] mb-3">
                      {prod.subtitle}
                    </p>
                    <p className="m-0 text-[13px] leading-[1.5] text-[#cdbfb5] flex-1 mb-4">
                      {prod.description}
                    </p>
                    <p className="m-0 mb-3 font-mono-auvane text-[11px] text-[#e3c8b4]">
                      {prod.stock > 0 ? `${prod.stock} IN STOCK` : 'OUT OF STOCK'}
                    </p>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={prod.stock <= 0}
                        onClick={() => onOrderNow(prod)}
                        className="auvane-btn-primary flex-1 py-2.5 text-[12px] tracking-[0.06em]"
                      >
                        ORDER NOW
                      </button>
                      <button
                        type="button"
                        disabled={prod.stock <= 0}
                        onClick={() => handleAdd(prod)}
                        aria-label={`Add ${prod.name} to bag`}
                        className="auvane-btn-secondary px-3.5 py-2.5 text-[12px] inline-flex items-center gap-1.5"
                      >
                        {added ? <Check className="w-3.5 h-3.5" /> : <ShoppingBag className="w-3.5 h-3.5" />}
                        <span>{added ? 'Added' : 'Bag'}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
