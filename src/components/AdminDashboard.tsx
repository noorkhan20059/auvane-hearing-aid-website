import { FormEvent, useEffect, useState } from 'react';
import { LogOut, Package, Plus, ShieldCheck, ShoppingBag, X } from 'lucide-react';
import { auvaneApi, formatMoney } from '../lib/api';
import {
  ORDER_STATUS_SEQUENCE,
  OrderRecord,
  OrderStatus,
  ProductRecord,
} from '../types/shop';

interface AdminDashboardProps {
  open: boolean;
  onClose: () => void;
  onProductsChanged: () => void;
}

export function AdminDashboard({
  open,
  onClose,
  onProductsChanged,
}: AdminDashboardProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState<'orders' | 'products'>('orders');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [feedback, setFeedback] = useState('');

  // New product form
  const [newName, setNewName] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPrice, setNewPrice] = useState('1290');
  const [newStock, setNewStock] = useState('15');
  const [newFinish, setNewFinish] = useState<ProductRecord['finish']>('pearl');

  const refreshData = async () => {
    const [ord, prod] = await Promise.all([
      auvaneApi.adminGetOrders(),
      auvaneApi.adminGetProducts(),
    ]);
    setOrders(ord);
    setProducts(prod);
  };

  useEffect(() => {
    if (!open) return;
    setStatusLoading(true);
    setAuthError('');
    auvaneApi
      .getAdminStatus()
      .then(async (st) => {
        setConfigured(st.configured);
        setIsAdmin(st.isAdmin);
        if (st.isAdmin) await refreshData();
      })
      .catch(() => {
        setIsAdmin(false);
      })
      .finally(() => setStatusLoading(false));
  }, [open]);

  if (!open) return null;

  const handleClaim = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      await auvaneApi.claimAdmin({ passcode, confirmPasscode });
      setPasscode('');
      setConfirmPasscode('');
      setConfigured(true);
      setIsAdmin(true);
      await refreshData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to configure admin.');
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      await auvaneApi.adminLogin(passcode);
      setPasscode('');
      setIsAdmin(true);
      await refreshData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Incorrect passcode.');
    }
  };

  const handleStatusChange = async (orderId: string, status: OrderStatus) => {
    setFeedback('');
    try {
      const updated = await auvaneApi.adminUpdateOrderStatus(orderId, status);
      setOrders((prev) =>
        prev.map((o) => (o.orderId === orderId ? updated : o)),
      );
      setFeedback(`Updated ${orderId} to ${status}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleQuickProductSave = async (
    p: ProductRecord,
    patch: { price?: number; stock?: number; active?: boolean },
  ) => {
    try {
      const updated = await auvaneApi.adminUpdateProduct(p.id, patch);
      setProducts((prev) => prev.map((x) => (x.id === p.id ? updated : x)));
      onProductsChanged();
      setFeedback(`Saved ${updated.name}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to update product.');
    }
  };

  const handleCreateProduct = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback('');
    try {
      const created = await auvaneApi.adminCreateProduct({
        name: newName,
        subtitle: newSubtitle,
        description: newDesc,
        price: Number(newPrice),
        stock: Number(newStock),
        finish: newFinish,
      });
      setProducts((prev) => [...prev, created]);
      setNewName('');
      setNewSubtitle('');
      setNewDesc('');
      onProductsChanged();
      setFeedback(`Created ${created.name}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to create product.');
    }
  };

  return (
    <div
      className="auvane-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Order Management"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="auvane-modal-card max-w-[1040px] max-h-[88svh] overflow-hidden flex flex-col">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[rgba(244,226,212,0.14)]">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-[#e3c8b4]" strokeWidth={1.6} />
            <div>
              <p className="font-mono-auvane text-[11px] tracking-[0.09em] text-[#e3c8b4] uppercase m-0">
                Admin Console
              </p>
              <h2 className="m-0 text-[24px] font-medium text-[#f4efea]">
                Order &amp; Product Management
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={async () => {
                  await auvaneApi.adminLogout();
                  setIsAdmin(false);
                }}
                className="auvane-btn-secondary px-3.5 py-2 text-[12px] inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Lock
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin panel"
              className="auvane-icon-close"
            >
              <X className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pt-5">
          {statusLoading ? (
            <p className="text-[14px] text-[#cdbfb5]">Checking access…</p>
          ) : !isAdmin ? (
            <div className="max-w-[420px] mx-auto py-8">
              <h3 className="m-0 mb-2 text-[20px] font-medium text-[#f4efea]">
                {configured ? 'Admin Sign In' : 'Claim Admin Passcode'}
              </h3>
              <p className="m-0 mb-5 text-[13px] text-[#cdbfb5] leading-[1.5]">
                {configured
                  ? 'Enter your server admin passcode to view all customer orders and manage products.'
                  : 'No admin passcode is configured yet. Create your private passcode once to lock and protect the admin console.'}
              </p>
              {authError && (
                <div
                  role="alert"
                  className="mb-4 px-3.5 py-2.5 rounded-xl bg-[rgba(196,86,70,0.18)] border border-[rgba(255,152,135,0.42)] text-[13px] text-[#ffd4cd]"
                >
                  {authError}
                </div>
              )}
              <form
                onSubmit={configured ? handleLogin : handleClaim}
                className="space-y-4"
              >
                <div>
                  <label htmlFor="adm-pw" className="auvane-label">
                    Admin Passcode
                  </label>
                  <input
                    id="adm-pw"
                    type="password"
                    required
                    minLength={configured ? 1 : 8}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder={configured ? 'Enter passcode' : 'At least 8 characters'}
                    className="auvane-input"
                  />
                </div>
                {!configured && (
                  <div>
                    <label htmlFor="adm-pw-c" className="auvane-label">
                      Confirm Passcode
                    </label>
                    <input
                      id="adm-pw-c"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      placeholder="Re-enter passcode"
                      className="auvane-input"
                    />
                  </div>
                )}
                <button type="submit" className="auvane-btn-primary w-full py-3">
                  {configured ? 'Unlock Admin Console' : 'Set Admin Passcode'}
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1.5 p-1 rounded-xl bg-[rgba(28,20,19,0.7)] border border-[rgba(244,226,212,0.12)]">
                  <button
                    type="button"
                    onClick={() => setTab('orders')}
                    className={`px-4 py-2 rounded-lg text-[13px] cursor-pointer border-0 inline-flex items-center gap-2 ${
                      tab === 'orders'
                        ? 'bg-[#e3c8b4] text-[#1c1413] font-medium'
                        : 'bg-transparent text-[#cdbfb5] hover:text-[#f4efea]'
                    }`}
                  >
                    <Package className="w-3.5 h-3.5" />
                    Orders ({orders.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('products')}
                    className={`px-4 py-2 rounded-lg text-[13px] cursor-pointer border-0 inline-flex items-center gap-2 ${
                      tab === 'products'
                        ? 'bg-[#e3c8b4] text-[#1c1413] font-medium'
                        : 'bg-transparent text-[#cdbfb5] hover:text-[#f4efea]'
                    }`}
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Products ({products.length})
                  </button>
                </div>
                {feedback && (
                  <span className="text-[13px] text-[#e3c8b4]">{feedback}</span>
                )}
              </div>

              {tab === 'orders' ? (
                orders.length === 0 ? (
                  <p className="text-[14px] text-[#cdbfb5] py-8 text-center">
                    No customer orders have been placed yet.
                  </p>
                ) : (
                  <div className="space-y-3.5">
                    {orders.map((order) => (
                      <div
                        key={order.orderId}
                        className="rounded-2xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="font-mono-auvane text-[12px] text-[#ffd9c2]">
                              {order.orderId}
                            </span>
                            <span className="text-[12px] text-[#cdbfb5] ml-3">
                              {new Date(order.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="text-[15px] font-medium text-[#f4efea] tabular-nums">
                              {formatMoney(order.totalAmount)}
                            </span>
                            <select
                              aria-label={`Order status for ${order.orderId}`}
                              value={order.status}
                              onChange={(e) =>
                                handleStatusChange(
                                  order.orderId,
                                  e.target.value as OrderStatus,
                                )
                              }
                              className="bg-[#2a1f1c] text-[#ffd9c2] border border-[rgba(255,217,194,0.3)] rounded-lg px-2.5 py-1.5 text-[12px] font-mono-auvane cursor-pointer"
                            >
                              {ORDER_STATUS_SEQUENCE.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px] pt-2 border-t border-[rgba(244,226,212,0.1)]">
                          <div>
                            <p className="m-0 text-[#f4efea] font-medium">
                              {order.customerName}
                            </p>
                            <p className="m-0 text-[#cdbfb5]">
                              {order.customerEmail} · {order.customerPhone}
                            </p>
                            <p className="m-0 text-[#cdbfb5]">
                              {order.shippingAddress.address}, {order.shippingAddress.city},{' '}
                              {order.shippingAddress.postalCode}, {order.shippingAddress.country}
                            </p>
                          </div>
                          <div className="space-y-1">
                            {order.items.map((it) => (
                              <p key={it.productId} className="m-0 text-[#f4efea]">
                                {it.name} ({it.finishLabel}) × {it.quantity} —{' '}
                                <span className="tabular-nums">
                                  {formatMoney(it.lineTotal)}
                                </span>
                              </p>
                            ))}
                            <p className="m-0 text-[#e3c8b4] text-[12px]">
                              Payment: {order.paymentMethod}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : (
                <div className="space-y-5">
                  <div className="space-y-3">
                    {products.map((p) => (
                      <div
                        key={p.id}
                        className="rounded-xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] p-4 flex flex-wrap items-center justify-between gap-4"
                      >
                        <div>
                          <p className="m-0 text-[15px] font-medium text-[#f4efea]">
                            {p.name}
                          </p>
                          <p className="m-0 text-[12px] text-[#cdbfb5]">
                            {p.finishLabel} · {p.subtitle}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="text-[12px] text-[#cdbfb5] flex items-center gap-1.5">
                            Price ($)
                            <input
                              type="number"
                              min={1}
                              defaultValue={p.price}
                              onBlur={(e) => {
                                const v = Number(e.target.value);
                                if (v > 0 && v !== p.price) {
                                  void handleQuickProductSave(p, { price: v });
                                }
                              }}
                              className="w-24 bg-[#2a1f1c] text-[#f4efea] border border-[rgba(244,226,212,0.2)] rounded-lg px-2 py-1 text-[13px] tabular-nums"
                            />
                          </label>
                          <label className="text-[12px] text-[#cdbfb5] flex items-center gap-1.5">
                            Stock
                            <input
                              type="number"
                              min={0}
                              defaultValue={p.stock}
                              onBlur={(e) => {
                                const v = Number(e.target.value);
                                if (v >= 0 && v !== p.stock) {
                                  void handleQuickProductSave(p, { stock: v });
                                }
                              }}
                              className="w-20 bg-[#2a1f1c] text-[#f4efea] border border-[rgba(244,226,212,0.2)] rounded-lg px-2 py-1 text-[13px] tabular-nums"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              handleQuickProductSave(p, { active: !p.active })
                            }
                            className="auvane-btn-secondary px-3 py-1.5 text-[12px]"
                          >
                            {p.active ? 'Visible' : 'Hidden'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <form
                    onSubmit={handleCreateProduct}
                    className="rounded-2xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-5 space-y-3.5"
                  >
                    <p className="m-0 text-[14px] font-medium text-[#f4efea] flex items-center gap-2">
                      <Plus className="w-4 h-4 text-[#e3c8b4]" />
                      Add New Product
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        required
                        placeholder="Model Name"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="auvane-input"
                      />
                      <input
                        type="text"
                        placeholder="Subtitle"
                        value={newSubtitle}
                        onChange={(e) => setNewSubtitle(e.target.value)}
                        className="auvane-input"
                      />
                      <select
                        value={newFinish}
                        onChange={(e) =>
                          setNewFinish(e.target.value as ProductRecord['finish'])
                        }
                        className="auvane-input"
                      >
                        <option value="pearl">Pearl Ceramic</option>
                        <option value="champagne">Champagne Bronze</option>
                        <option value="obsidian">Espresso Obsidian</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      required
                      placeholder="Short description"
                      value={newDesc}
                      onChange={(e) => setNewDesc(e.target.value)}
                      className="auvane-input"
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <input
                        type="number"
                        required
                        min={1}
                        placeholder="Price ($)"
                        value={newPrice}
                        onChange={(e) => setNewPrice(e.target.value)}
                        className="auvane-input"
                      />
                      <input
                        type="number"
                        required
                        min={0}
                        placeholder="Stock"
                        value={newStock}
                        onChange={(e) => setNewStock(e.target.value)}
                        className="auvane-input"
                      />
                      <button type="submit" className="auvane-btn-primary py-2.5 text-[13px] col-span-2 sm:col-span-1">
                        Add Product
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
