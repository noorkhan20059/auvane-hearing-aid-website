export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Shipped'
  | 'Delivered';

export const ORDER_STATUS_SEQUENCE: ReadonlyArray<OrderStatus> = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
];

export type PaymentMethod = 'Cash on Delivery' | 'Online Payment';

export interface ProductRecord {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  description: string;
  price: number; // USD cents or whole dollars? Use whole USD dollars with cents decimals cleanly (e.g. 1290)
  compareAtPrice?: number;
  finish: 'pearl' | 'champagne' | 'obsidian';
  finishLabel: string;
  batteryHours: number;
  weightGrams: number;
  stock: number;
  featured: boolean;
  active: boolean;
  highlights: string[];
}

export interface DeliveryAddress {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
  isDefault?: boolean;
}

export interface PublicUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin';
  addresses: DeliveryAddress[];
  createdAt: string;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface OrderItemRecord {
  productId: string;
  name: string;
  finish: ProductRecord['finish'];
  finishLabel: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderRecord {
  orderId: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: {
    address: string;
    city: string;
    postalCode: string;
    country: string;
  };
  paymentMethod: PaymentMethod;
  items: OrderItemRecord[];
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export type ActiveOverlay =
  | 'none'
  | 'catalog'
  | 'auth'
  | 'checkout'
  | 'order-success'
  | 'dashboard'
  | 'admin';

export type AuthTab = 'signin' | 'signup' | 'forgot';

export type DashboardTab =
  | 'profile'
  | 'orders'
  | 'track'
  | 'addresses'
  | 'settings';
