import { FormEvent, useEffect, useState } from 'react';
import { CheckCircle2, Minus, Plus, X } from 'lucide-react';
import { auvaneApi, formatMoney } from '../lib/api';
import type {
  CartItem,
  OrderRecord,
  PaymentMethod,
  ProductRecord,
  PublicUser,
} from '../types/shop';
import { ProductArtwork } from './ProductArtwork';

interface CheckoutModalProps {
  open: boolean;
  items: CartItem[];
  products: ProductRecord[];
  user: PublicUser;
  onUpdateQty: (productId: string, delta: number) => void;
  onClose: () => void;
  onOrderPlaced: (order: OrderRecord) => void;
}

export function CheckoutModal({
  open,
  items,
  products,
  user,
  onUpdateQty,
  onClose,
  onOrderPlaced,
}: CheckoutModalProps) {
  const defaultAddr = user.addresses[0];
  const [customerName, setCustomerName] = useState(
    defaultAddr?.fullName || user.fullName || '',
  );
  const [customerEmail, setCustomerEmail] = useState(user.email || '');
  const [customerPhone, setCustomerPhone] = useState(
    defaultAddr?.phone || user.phone || '',
  );
  const [address, setAddress] = useState(defaultAddr?.address || '');
  const [city, setCity] = useState(defaultAddr?.city || '');
  const [postalCode, setPostalCode] = useState(defaultAddr?.postalCode || '');
  const [country, setCountry] = useState(defaultAddr?.country || '');
  const [paymentMethod] = useState<PaymentMethod>('Cash on Delivery');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      const addr = user.addresses[0];
      setCustomerName(addr?.fullName || user.fullName || '');
      setCustomerEmail(user.email || '');
      setCustomerPhone(addr?.phone || user.phone || '');
      setAddress(addr?.address || '');
      setCity(addr?.city || '');
      setPostalCode(addr?.postalCode || '');
      setCountry(addr?.country || '');
      setError('');
    }
  }, [open, user]);

  if (!open) return null;

  const resolved = items
    .map((it) => {
      const product = products.find((p) => p.id === it.productId);
      return product ? { ...it, product } : null;
    })
    .filter((x): x is { productId: string; quantity: number; product: ProductRecord } =>
      Boolean(x),
    );

  const totalAmount = resolved.reduce(
    (sum, r) => sum + r.product.price * r.quantity,
    0,
  );

  const applySavedAddress = (idx: number) => {
    const a = user.addresses[idx];
    if (!a) return;
    setCustomerName(a.fullName);
    setCustomerPhone(a.phone);
    setAddress(a.address);
    setCity(a.city);
    setPostalCode(a.postalCode);
    setCountry(a.country);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (resolved.length === 0) {
      setError('No product selected.');
      return;
    }
    setSubmitting(true);
    try {
      const order = await auvaneApi.placeOrder({
        items: resolved.map((r) => ({
          productId: r.product.id,
          quantity: r.quantity,
        })),
        customerName,
        customerEmail,
        customerPhone,
        address,
        city,
        postalCode,
        country,
        paymentMethod,
      });
      onOrderPlaced(order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="auvane-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Checkout"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="auvane-modal-card max-w-[920px] max-h-[90svh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-6">
          <div>
            <p className="font-mono-auvane text-[11px] tracking-[0.09em] text-[#e3c8b4] uppercase m-0 mb-1.5">
              Secure Checkout
            </p>
            <h2 className="text-[26px] sm:text-[32px] font-medium tracking-[-0.02em] text-[#f4efea] m-0">
              Complete your order
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkout"
            className="auvane-icon-close"
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 px-4 py-3 rounded-xl bg-[rgba(196,86,70,0.18)] border border-[rgba(255,152,135,0.42)] text-[13px] text-[#ffd4cd]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-7">
          {/* Delivery & Payment column */}
          <div className="lg:col-span-7 space-y-5">
            {user.addresses.length > 0 && (
              <div>
                <p className="auvane-label">Saved Addresses</p>
                <div className="flex flex-wrap gap-2">
                  {user.addresses.map((a, idx) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => applySavedAddress(idx)}
                      className="auvane-btn-secondary px-3 py-1.5 text-[12px]"
                    >
                      {a.label} · {a.city}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="co-name" className="auvane-label">
                  Customer Name
                </label>
                <input
                  id="co-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="auvane-input"
                />
              </div>
              <div>
                <label htmlFor="co-phone" className="auvane-label">
                  Phone Number
                </label>
                <input
                  id="co-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="auvane-input"
                />
              </div>
            </div>

            <div>
              <label htmlFor="co-email" className="auvane-label">
                Email Address
              </label>
              <input
                id="co-email"
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="auvane-input"
              />
            </div>

            <div>
              <label htmlFor="co-addr" className="auvane-label">
                Complete Delivery Address
              </label>
              <input
                id="co-addr"
                type="text"
                required
                placeholder="Street, apartment or suite"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="auvane-input"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="co-city" className="auvane-label">
                  City
                </label>
                <input
                  id="co-city"
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="auvane-input"
                />
              </div>
              <div>
                <label htmlFor="co-zip" className="auvane-label">
                  Postal Code
                </label>
                <input
                  id="co-zip"
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="auvane-input"
                />
              </div>
              <div>
                <label htmlFor="co-country" className="auvane-label">
                  Country
                </label>
                <input
                  id="co-country"
                  type="text"
                  required
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="auvane-input"
                />
              </div>
            </div>

            {/* Payment method */}
            <div className="pt-2">
              <p className="auvane-label">Payment Method</p>
              <div className="space-y-2.5">
                <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[rgba(227,200,180,0.1)] border border-[rgba(255,217,194,0.45)] cursor-pointer">
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'Cash on Delivery'}
                    readOnly
                    className="accent-[#e3c8b4] mt-1"
                  />
                  <div>
                    <p className="m-0 text-[14px] font-medium text-[#f4efea]">
                      Cash on Delivery
                    </p>
                    <p className="m-0 text-[12px] text-[#cdbfb5]">
                      Pay upon arrival when your Auvane case is delivered.
                    </p>
                  </div>
                </label>

                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[rgba(28,20,19,0.5)] border border-[rgba(244,226,212,0.1)] opacity-60">
                  <input
                    type="radio"
                    name="payment"
                    disabled
                    className="mt-1"
                  />
                  <div>
                    <p className="m-0 text-[14px] font-medium text-[#cdbfb5]">
                      Online Payment
                    </p>
                    <p className="m-0 text-[12px] text-[#cdbfb5]">
                      Unavailable until a payment gateway is configured.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Summary column */}
          <div className="lg:col-span-5 flex flex-col justify-between rounded-2xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] p-5">
            <div>
              <h3 className="m-0 mb-4 text-[15px] font-medium text-[#f4efea]">
                Order Summary
              </h3>
              <div className="space-y-4">
                {resolved.map(({ product, quantity }) => (
                  <div
                    key={product.id}
                    className="flex gap-3 pb-3.5 border-b border-[rgba(244,226,212,0.1)]"
                  >
                    <div className="w-[74px] shrink-0 rounded-lg overflow-hidden border border-[rgba(244,226,212,0.1)]">
                      <ProductArtwork finish={product.finish} className="w-full h-auto block" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="m-0 text-[14px] font-medium text-[#f4efea]">
                        {product.name}
                      </p>
                      <p className="m-0 text-[12px] text-[#cdbfb5]">
                        {product.finishLabel} · {formatMoney(product.price)}
                      </p>
                      <div className="flex items-center justify-between mt-2">
                        <div className="inline-flex items-center gap-2 rounded-full border border-[rgba(244,226,212,0.2)] px-2 py-0.5">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, -1)}
                            disabled={quantity <= 1}
                            aria-label={`Decrease quantity of ${product.name}`}
                            className="w-5 h-5 flex items-center justify-center bg-transparent border-0 text-[#f4efea] cursor-pointer disabled:opacity-35"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono-auvane text-[11px] text-[#f4efea] tabular-nums">
                            {quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(product.id, 1)}
                            disabled={quantity >= product.stock}
                            aria-label={`Increase quantity of ${product.name}`}
                            className="w-5 h-5 flex items-center justify-center bg-transparent border-0 text-[#f4efea] cursor-pointer disabled:opacity-35"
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
                ))}
              </div>
            </div>

            <div className="pt-4 space-y-2.5 mt-4">
              <div className="flex justify-between text-[13px] text-[#cdbfb5]">
                <span>Delivery</span>
                <span>Complimentary</span>
              </div>
              <div className="flex justify-between text-[19px] font-medium text-[#f4efea] pt-2 border-t border-[rgba(244,226,212,0.14)]">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(totalAmount)}</span>
              </div>
              <button
                type="submit"
                disabled={submitting || resolved.length === 0}
                className="auvane-btn-primary w-full py-3.5 text-[14px] tracking-[0.06em] mt-3"
              >
                {submitting ? 'PLACING ORDER…' : 'PLACE ORDER'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface OrderSuccessModalProps {
  order: OrderRecord | null;
  onClose: () => void;
  onViewMyOrders: () => void;
}

export function OrderSuccessModal({
  order,
  onClose,
  onViewMyOrders,
}: OrderSuccessModalProps) {
  if (!order) return null;

  return (
    <div
      className="auvane-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Order Confirmation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="auvane-modal-card max-w-[600px] max-h-[90svh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="w-8 h-8 text-[#e3c8b4] shrink-0" strokeWidth={1.6} />
            <div>
              <p className="font-mono-auvane text-[11px] tracking-[0.08em] text-[#e3c8b4] uppercase m-0 mb-0.5">
                {order.orderId}
              </p>
              <h2 className="m-0 text-[24px] font-medium text-[#f4efea]">
                Order Successfully Placed!
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close confirmation"
            className="auvane-icon-close"
          >
            <X className="w-4 h-4" strokeWidth={1.6} />
          </button>
        </div>

        <div className="rounded-2xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] p-4 mb-5 space-y-3">
          {order.items.map((item) => (
            <div key={item.productId} className="flex items-center justify-between text-[14px]">
              <span className="text-[#f4efea]">
                {item.name} · {item.finishLabel} × {item.quantity}
              </span>
              <span className="text-[#f4efea] tabular-nums">
                {formatMoney(item.lineTotal)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between pt-3 border-t border-[rgba(244,226,212,0.14)] text-[16px] font-medium">
            <span className="text-[#f4efea]">Total Amount</span>
            <span className="text-[#ffd9c2] tabular-nums">
              {formatMoney(order.totalAmount)}
            </span>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px] m-0 mb-6">
          <div>
            <dt className="text-[#cdbfb5] mb-0.5">Customer</dt>
            <dd className="m-0 text-[#f4efea]">{order.customerName}</dd>
            <dd className="m-0 text-[#cdbfb5]">{order.customerEmail}</dd>
            <dd className="m-0 text-[#cdbfb5]">{order.customerPhone}</dd>
          </div>
          <div>
            <dt className="text-[#cdbfb5] mb-0.5">Delivery Address</dt>
            <dd className="m-0 text-[#f4efea]">{order.shippingAddress.address}</dd>
            <dd className="m-0 text-[#cdbfb5]">
              {order.shippingAddress.city}, {order.shippingAddress.postalCode}
            </dd>
            <dd className="m-0 text-[#cdbfb5]">{order.shippingAddress.country}</dd>
          </div>
          <div>
            <dt className="text-[#cdbfb5] mb-0.5">Payment Method</dt>
            <dd className="m-0 text-[#f4efea]">{order.paymentMethod}</dd>
          </div>
          <div>
            <dt className="text-[#cdbfb5] mb-0.5">Order Status</dt>
            <dd className="m-0 text-[#ffd9c2] font-mono-auvane text-[12px] uppercase">
              {order.status}
            </dd>
          </div>
        </dl>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onViewMyOrders}
            className="auvane-btn-primary flex-1 py-3"
          >
            View My Orders
          </button>
          <button
            type="button"
            onClick={onClose}
            className="auvane-btn-secondary flex-1 py-3"
          >
            Continue Exploring
          </button>
        </div>
      </div>
    </div>
  );
}
