import { FormEvent, useEffect, useState } from 'react';
import { LogOut, MapPin, Package, Plus, Settings, Trash2, Truck, User, X } from 'lucide-react';
import { auvaneApi, formatMoney } from '../lib/api';
import {
  DashboardTab,
  ORDER_STATUS_SEQUENCE,
  OrderRecord,
  PublicUser,
} from '../types/shop';

interface CustomerDashboardProps {
  open: boolean;
  user: PublicUser;
  initialTab: DashboardTab;
  onTabChange: (tab: DashboardTab) => void;
  onClose: () => void;
  onUserUpdated: (user: PublicUser) => void;
  onLogout: () => void;
  onShopNow: () => void;
}

export function CustomerDashboard({
  open,
  user,
  initialTab,
  onTabChange,
  onClose,
  onUserUpdated,
  onLogout,
  onShopNow,
}: CustomerDashboardProps) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [trackQuery, setTrackQuery] = useState('');

  // Profile edit
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone);
  const [profileMsg, setProfileMsg] = useState('');

  // Address add
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrName, setAddrName] = useState(user.fullName);
  const [addrPhone, setAddrPhone] = useState(user.phone);
  const [addrLine, setAddrLine] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrPostal, setAddrPostal] = useState('');
  const [addrCountry, setAddrCountry] = useState('');
  const [addrError, setAddrError] = useState('');

  // Password change
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confPw, setConfPw] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

  useEffect(() => {
    setFullName(user.fullName);
    setPhone(user.phone);
    setAddrName(user.fullName);
    setAddrPhone(user.phone);
  }, [user]);

  useEffect(() => {
    if (!open) return;
    setLoadingOrders(true);
    auvaneApi
      .getMyOrders()
      .then((list) => {
        setOrders(list);
        if (!trackQuery && list.length > 0) {
          setTrackQuery(list[0].orderId);
        }
      })
      .catch(() => {
        setOrders([]);
      })
      .finally(() => setLoadingOrders(false));
  }, [open, initialTab]);

  if (!open) return null;

  const trackedOrder =
    orders.find(
      (o) => o.orderId.toLowerCase() === trackQuery.trim().toLowerCase(),
    ) ?? null;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    try {
      const updated = await auvaneApi.updateProfile({ fullName, phone });
      onUserUpdated(updated);
      setProfileMsg('Profile saved.');
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Unable to save.');
    }
  };

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    setAddrError('');
    try {
      const updated = await auvaneApi.addAddress({
        label: addrLabel,
        fullName: addrName,
        phone: addrPhone,
        address: addrLine,
        city: addrCity,
        postalCode: addrPostal,
        country: addrCountry,
      });
      onUserUpdated(updated);
      setAddrLine('');
      setAddrCity('');
      setAddrPostal('');
      setAddrCountry('');
    } catch (err) {
      setAddrError(err instanceof Error ? err.message : 'Unable to add address.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg('');
    setPwErr('');
    try {
      await auvaneApi.changePassword({
        currentPassword: curPw,
        newPassword: newPw,
        confirmPassword: confPw,
      });
      setCurPw('');
      setNewPw('');
      setConfPw('');
      setPwMsg('Password updated.');
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : 'Unable to update password.');
    }
  };

  const navItems: Array<{ id: DashboardTab; label: string; Icon: typeof User }> = [
    { id: 'profile', label: 'My Profile', Icon: User },
    { id: 'orders', label: 'My Orders', Icon: Package },
    { id: 'track', label: 'Track Order', Icon: Truck },
    { id: 'addresses', label: 'Saved Addresses', Icon: MapPin },
    { id: 'settings', label: 'Account Settings', Icon: Settings },
  ];

  return (
    <div
      className="auvane-overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Customer Dashboard"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="auvane-modal-card max-w-[980px] max-h-[88svh] overflow-hidden flex flex-col">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-[rgba(244,226,212,0.14)]">
          <div>
            <p className="font-mono-auvane text-[11px] tracking-[0.09em] text-[#e3c8b4] uppercase m-0 mb-1">
              Customer Account
            </p>
            <h2 className="m-0 text-[24px] sm:text-[28px] font-medium text-[#f4efea]">
              {user.fullName}
            </h2>
            <p className="m-0 text-[13px] text-[#cdbfb5]">{user.email}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onShopNow}
              className="auvane-btn-primary px-4 py-2 text-[12px] tracking-[0.05em] hidden sm:inline-flex"
            >
              ORDER NOW
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dashboard"
              className="auvane-icon-close"
            >
              <X className="w-4 h-4" strokeWidth={1.6} />
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-6 pt-5 flex-1 min-h-0 overflow-hidden">
          {/* Sidebar tabs */}
          <nav
            aria-label="Account sections"
            className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-visible md:w-[210px] shrink-0 pb-2 md:pb-0"
          >
            {navItems.map(({ id, label, Icon }) => {
              const active = initialTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTabChange(id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] whitespace-nowrap cursor-pointer border-0 text-left transition-colors ${
                    active
                      ? 'bg-[rgba(227,200,180,0.16)] text-[#ffd9c2]'
                      : 'bg-transparent text-[#cdbfb5] hover:text-[#f4efea] hover:bg-[rgba(244,226,212,0.06)]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" strokeWidth={1.6} />
                  <span>{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-[13px] whitespace-nowrap cursor-pointer border-0 text-left text-[#cdbfb5] hover:text-[#ffd4cd] bg-transparent md:mt-auto"
            >
              <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.6} />
              <span>Logout</span>
            </button>
          </nav>

          {/* Main content pane */}
          <div className="flex-1 overflow-y-auto pr-1 space-y-5">
            {initialTab === 'profile' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="rounded-xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-4">
                    <p className="m-0 text-[12px] text-[#cdbfb5]">Total Orders</p>
                    <p className="m-0 mt-1 text-[22px] font-medium text-[#f4efea] tabular-nums">
                      {orders.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-4">
                    <p className="m-0 text-[12px] text-[#cdbfb5]">Saved Addresses</p>
                    <p className="m-0 mt-1 text-[22px] font-medium text-[#f4efea] tabular-nums">
                      {user.addresses.length}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-4">
                    <p className="m-0 text-[12px] text-[#cdbfb5]">Latest Status</p>
                    <p className="m-0 mt-1 text-[16px] font-medium text-[#ffd9c2] font-mono-auvane uppercase">
                      {orders[0]?.status || 'No orders'}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleSaveProfile}
                  className="rounded-2xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-5 space-y-4"
                >
                  <h3 className="m-0 text-[16px] font-medium text-[#f4efea]">
                    Profile Details
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="prof-name" className="auvane-label">
                        Full Name
                      </label>
                      <input
                        id="prof-name"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="auvane-input"
                      />
                    </div>
                    <div>
                      <label htmlFor="prof-phone" className="auvane-label">
                        Phone Number
                      </label>
                      <input
                        id="prof-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="auvane-input"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button type="submit" className="auvane-btn-primary px-5 py-2.5 text-[13px]">
                      Save Profile
                    </button>
                    {profileMsg && (
                      <span className="text-[13px] text-[#e3c8b4]">{profileMsg}</span>
                    )}
                  </div>
                </form>
              </div>
            )}

            {initialTab === 'orders' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="m-0 text-[18px] font-medium text-[#f4efea]">
                    My Orders
                  </h3>
                  <button
                    type="button"
                    onClick={onShopNow}
                    className="auvane-btn-secondary px-4 py-1.5 text-[12px]"
                  >
                    New Order
                  </button>
                </div>

                {loadingOrders ? (
                  <p className="text-[14px] text-[#cdbfb5]">Loading orders…</p>
                ) : orders.length === 0 ? (
                  <div className="rounded-2xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-8 text-center">
                    <p className="text-[16px] text-[#f4efea] m-0 mb-2">
                      No orders placed yet
                    </p>
                    <p className="text-[13px] text-[#cdbfb5] m-0 mb-5">
                      Select an Auvane finish to place your first order.
                    </p>
                    <button
                      type="button"
                      onClick={onShopNow}
                      className="auvane-btn-primary px-6 py-2.5 text-[13px]"
                    >
                      ORDER NOW
                    </button>
                  </div>
                ) : (
                  orders.map((order) => (
                    <div
                      key={order.orderId}
                      className="rounded-2xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[rgba(244,226,212,0.1)]">
                        <div>
                          <span className="font-mono-auvane text-[12px] text-[#ffd9c2]">
                            {order.orderId}
                          </span>
                          <span className="text-[12px] text-[#cdbfb5] ml-3">
                            {new Date(order.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <span className="font-mono-auvane text-[11px] uppercase tracking-[0.06em] text-[#e3c8b4]">
                          {order.status}
                        </span>
                      </div>

                      <div className="space-y-1.5 text-[14px]">
                        {order.items.map((item) => (
                          <div key={item.productId} className="flex justify-between">
                            <span className="text-[#f4efea]">
                              {item.name} · {item.finishLabel} × {item.quantity}
                            </span>
                            <span className="text-[#f4efea] tabular-nums">
                              {formatMoney(item.lineTotal)}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[rgba(244,226,212,0.1)] text-[13px]">
                        <span className="text-[#cdbfb5]">
                          {order.paymentMethod} · {order.shippingAddress.city},{' '}
                          {order.shippingAddress.country}
                        </span>
                        <div className="flex items-center gap-4">
                          <span className="text-[15px] font-medium text-[#f4efea] tabular-nums">
                            {formatMoney(order.totalAmount)}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setTrackQuery(order.orderId);
                              onTabChange('track');
                            }}
                            className="bg-transparent border-0 p-0 text-[#ffd9c2] underline underline-offset-4 cursor-pointer text-[12px]"
                          >
                            Track
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {initialTab === 'track' && (
              <div className="space-y-5">
                <h3 className="m-0 text-[18px] font-medium text-[#f4efea]">
                  Track Order
                </h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter Order ID (e.g. AUV-20261229-XXXX)"
                    value={trackQuery}
                    onChange={(e) => setTrackQuery(e.target.value)}
                    className="auvane-input flex-1 font-mono-auvane text-[13px]"
                  />
                </div>

                {trackedOrder ? (
                  <div className="rounded-2xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] p-6 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-mono-auvane text-[12px] text-[#e3c8b4] m-0">
                          {trackedOrder.orderId}
                        </p>
                        <p className="text-[14px] text-[#cdbfb5] m-0 mt-0.5">
                          {trackedOrder.shippingAddress.address},{' '}
                          {trackedOrder.shippingAddress.city}
                        </p>
                      </div>
                      <span className="font-mono-auvane text-[12px] text-[#ffd9c2] uppercase">
                        {trackedOrder.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-2">
                      {ORDER_STATUS_SEQUENCE.map((step, i) => {
                        const curIdx = ORDER_STATUS_SEQUENCE.indexOf(trackedOrder.status);
                        const done = i <= curIdx;
                        return (
                          <div key={step} className="space-y-2">
                            <div
                              className={`h-1 rounded-full ${
                                done ? 'bg-[#e3c8b4]' : 'bg-[rgba(244,226,212,0.14)]'
                              }`}
                            />
                            <p
                              className={`m-0 text-[11px] sm:text-[12px] ${
                                done ? 'text-[#f4efea]' : 'text-[#cdbfb5]/60'
                              }`}
                            >
                              {step}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[14px] text-[#cdbfb5]">
                    {orders.length === 0
                      ? 'You have no orders to track yet.'
                      : 'No matching order found for your account.'}
                  </p>
                )}
              </div>
            )}

            {initialTab === 'addresses' && (
              <div className="space-y-5">
                <h3 className="m-0 text-[18px] font-medium text-[#f4efea]">
                  Saved Addresses
                </h3>

                {user.addresses.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {user.addresses.map((a) => (
                      <div
                        key={a.id}
                        className="rounded-xl bg-[rgba(28,20,19,0.68)] border border-[rgba(244,226,212,0.14)] p-4 flex justify-between gap-3"
                      >
                        <div className="text-[13px] space-y-0.5">
                          <p className="m-0 font-mono-auvane text-[11px] text-[#e3c8b4] uppercase">
                            {a.label}
                          </p>
                          <p className="m-0 text-[#f4efea] font-medium">{a.fullName}</p>
                          <p className="m-0 text-[#cdbfb5]">{a.address}</p>
                          <p className="m-0 text-[#cdbfb5]">
                            {a.city}, {a.postalCode} · {a.country}
                          </p>
                          <p className="m-0 text-[#cdbfb5]">{a.phone}</p>
                        </div>
                        <button
                          type="button"
                          aria-label={`Delete ${a.label} address`}
                          onClick={async () => {
                            const updated = await auvaneApi.deleteAddress(a.id);
                            onUserUpdated(updated);
                          }}
                          className="bg-transparent border-0 p-1 text-[#cdbfb5] hover:text-[#ffd4cd] cursor-pointer self-start"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleAddAddress}
                  className="rounded-2xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-5 space-y-3.5"
                >
                  <p className="m-0 text-[14px] font-medium text-[#f4efea] flex items-center gap-2">
                    <Plus className="w-4 h-4 text-[#e3c8b4]" />
                    Add New Address
                  </p>
                  {addrError && (
                    <p className="m-0 text-[13px] text-[#ffd4cd]">{addrError}</p>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="Label (Home / Office)"
                      value={addrLabel}
                      onChange={(e) => setAddrLabel(e.target.value)}
                      className="auvane-input"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Recipient name"
                      value={addrName}
                      onChange={(e) => setAddrName(e.target.value)}
                      className="auvane-input"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="Phone number"
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      className="auvane-input"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Street address, suite or apartment"
                    value={addrLine}
                    onChange={(e) => setAddrLine(e.target.value)}
                    className="auvane-input"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      required
                      placeholder="City"
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      className="auvane-input"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Postal Code"
                      value={addrPostal}
                      onChange={(e) => setAddrPostal(e.target.value)}
                      className="auvane-input"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Country"
                      value={addrCountry}
                      onChange={(e) => setAddrCountry(e.target.value)}
                      className="auvane-input"
                    />
                  </div>
                  <button type="submit" className="auvane-btn-primary px-5 py-2.5 text-[13px]">
                    Save Address
                  </button>
                </form>
              </div>
            )}

            {initialTab === 'settings' && (
              <form
                onSubmit={handleChangePassword}
                className="rounded-2xl bg-[rgba(28,20,19,0.65)] border border-[rgba(244,226,212,0.12)] p-5 space-y-4 max-w-[460px]"
              >
                <h3 className="m-0 text-[16px] font-medium text-[#f4efea]">
                  Change Password
                </h3>
                {pwErr && (
                  <p role="alert" className="m-0 text-[13px] text-[#ffd4cd]">
                    {pwErr}
                  </p>
                )}
                {pwMsg && (
                  <p className="m-0 text-[13px] text-[#e3c8b4]">{pwMsg}</p>
                )}
                <div>
                  <label htmlFor="pw-cur" className="auvane-label">
                    Current Password
                  </label>
                  <input
                    id="pw-cur"
                    type="password"
                    required
                    value={curPw}
                    onChange={(e) => setCurPw(e.target.value)}
                    className="auvane-input"
                  />
                </div>
                <div>
                  <label htmlFor="pw-new" className="auvane-label">
                    New Password
                  </label>
                  <input
                    id="pw-new"
                    type="password"
                    required
                    minLength={8}
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    className="auvane-input"
                  />
                </div>
                <div>
                  <label htmlFor="pw-conf" className="auvane-label">
                    Confirm New Password
                  </label>
                  <input
                    id="pw-conf"
                    type="password"
                    required
                    minLength={8}
                    value={confPw}
                    onChange={(e) => setConfPw(e.target.value)}
                    className="auvane-input"
                  />
                </div>
                <button type="submit" className="auvane-btn-primary px-5 py-2.5 text-[13px]">
                  Update Password
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
