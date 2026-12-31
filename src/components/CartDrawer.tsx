import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { formatMoney } from '../lib/api';
import type { CartItem, ProductRecord } from '../types/shop';
import { ProductArtwork } from './ProductArtwork';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products: ProductRecord[];
  onClose: () => void;
  onUpdateQty: (productId: string, delta: number) => void;
  onRemove: (productId: string) => void;
  onBrowseCollection: () => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  products,
  onClose,
  onUpdateQty,
  onRemove,
  onBrowseCollection,
  onCheckout,
}: CartDrawerProps) {
  if (!open) return null;

  const resolved = items
    .map((item) => {
      const product = products.find((p) => p.id === item.productId);
      return product ? { ...item, product } : null;
    })
    .filter((entry): entry is { productId: string; quantity: number; product: ProductRecord } =>
      Boolean(entry),
    );

  const total = resolved.reduce(
    (sum, entry) => sum + entry.product.price * entry.quantity,
    0,
  );
  const count = resolved.reduce((sum, entry) => sum + entry.quantity, 0);

  return (
    <div
      className="auvane-overlay-backdrop justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Bag"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[420px] h-full bg-[#241a18] border-l border-[rgba(255,226,206,0.16)] flex flex-col p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-4 border-b border-[rgba(244,226,212,0.14)]">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-4 h-4 text-[#e3c8b4]" strokeWidth={1.6} />
            <h2 className="m-0 text-[18px] font-medium text-[#f4efea]">
              Shopping Bag
            </h2>
            <span className="font-mono-auvane text-[11px] text-[#cdbfb5] tabular-nums">
              {count}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping bag"
            className="auvane-icon-close"
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-5 space-y-4">
          {resolved.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <p className="text-[16px] text-[#f4efea] m-0 mb-2">
                Your bag is empty
              </p>
              <p className="text-[13px] text-[#cdbfb5] m-0 mb-6 max-w-[240px]">
                Explore the Auvane ceramic collection to add a pair and charging case.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBrowseCollection();
                }}
                className="auvane-btn-secondary px-6 py-2.5"
              >
                Explore Collection
              </button>
            </div>
          ) : (
            resolved.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="flex gap-3.5 pb-4 border-b border-[rgba(244,226,212,0.1)]"
              >
                <div className="w-[88px] shrink-0 rounded-xl overflow-hidden border border-[rgba(244,226,212,0.1)]">
                  <ProductArtwork finish={product.finish} className="w-full h-auto block" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="m-0 text-[15px] font-medium text-[#f4efea]">
                        {product.name}
                      </p>
                      <p className="m-0 text-[12px] text-[#cdbfb5]">
                        {product.finishLabel}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(product.id)}
                      aria-label={`Remove ${product.name}`}
                      className="bg-transparent border-0 p-1 text-[#cdbfb5] hover:text-[#ffd4cd] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-3">
                    <div className="inline-flex items-center gap-2 rounded-full border border-[rgba(244,226,212,0.2)] px-2 py-0.5">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(product.id, -1)}
                        aria-label={`Decrease quantity of ${product.name}`}
                        className="w-6 h-6 flex items-center justify-center bg-transparent border-0 text-[#f4efea] cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-mono-auvane text-[12px] text-[#f4efea] min-w-[16px] text-center tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(product.id, 1)}
                        disabled={quantity >= product.stock}
                        aria-label={`Increase quantity of ${product.name}`}
                        className="w-6 h-6 flex items-center justify-center bg-transparent border-0 text-[#f4efea] cursor-pointer disabled:opacity-40"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <span className="text-[14px] font-medium text-[#f4efea] tabular-nums">
                      {formatMoney(product.price * quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {resolved.length > 0 && (
          <div className="pt-4 border-t border-[rgba(244,226,212,0.16)] space-y-3">
            <div className="flex items-center justify-between text-[13px] text-[#cdbfb5]">
              <span>Insured courier delivery</span>
              <span>Complimentary</span>
            </div>
            <div className="flex items-center justify-between text-[17px] font-medium text-[#f4efea]">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(total)}</span>
            </div>
            <button
              type="button"
              onClick={onCheckout}
              className="auvane-btn-primary w-full py-3.5 text-[14px] tracking-[0.04em]"
            >
              PROCEED TO CHECKOUT
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
