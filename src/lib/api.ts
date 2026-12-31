import type {
  DeliveryAddress,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  ProductRecord,
  PublicUser,
} from '../types/shop';

// Bearer tokens held strictly in JS memory (never stored in localStorage)
let sessionToken: string | null = null;
let adminToken: string | null = null;

export function setMemorySessionToken(token: string | null): void {
  sessionToken = token;
}

export function setMemoryAdminToken(token: string | null): void {
  adminToken = token;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  url: string,
  options: RequestInit = {},
  useAdminToken = false,
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'fetch',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
  }
  if (useAdminToken && adminToken) {
    headers['X-Admin-Token'] = adminToken;
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'same-origin',
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : 'Request failed.',
      res.status,
    );
  }
  return data as T;
}

export const auvaneApi = {
  // Auth
  async getMe(): Promise<PublicUser | null> {
    const res = await request<{ user: PublicUser | null }>('/api/auth/me');
    return res.user;
  },
  async register(payload: {
    fullName: string;
    email: string;
    phone: string;
    password: string;
    confirmPassword: string;
  }): Promise<{ token: string; user: PublicUser }> {
    const res = await request<{ token: string; user: PublicUser }>(
      '/api/auth/register',
      { method: 'POST', body: JSON.stringify(payload) },
    );
    sessionToken = res.token;
    return res;
  },
  async login(payload: {
    email: string;
    password: string;
    rememberMe: boolean;
  }): Promise<{ token: string; user: PublicUser }> {
    const res = await request<{ token: string; user: PublicUser }>(
      '/api/auth/login',
      { method: 'POST', body: JSON.stringify(payload) },
    );
    sessionToken = res.token;
    return res;
  },
  async forgotPassword(email: string): Promise<{ message: string }> {
    return request<{ message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
  async logout(): Promise<void> {
    await request('/api/auth/logout', { method: 'POST' });
    sessionToken = null;
  },
  async updateProfile(payload: {
    fullName: string;
    phone: string;
  }): Promise<PublicUser> {
    const res = await request<{ user: PublicUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.user;
  },
  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<void> {
    await request('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  async addAddress(
    payload: Omit<DeliveryAddress, 'id' | 'isDefault'>,
  ): Promise<PublicUser> {
    const res = await request<{ user: PublicUser }>('/api/auth/addresses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.user;
  },
  async deleteAddress(id: string): Promise<PublicUser> {
    const res = await request<{ user: PublicUser }>(
      `/api/auth/addresses/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    );
    return res.user;
  },

  // Products
  async getProducts(): Promise<ProductRecord[]> {
    const res = await request<{ products: ProductRecord[] }>('/api/products');
    return res.products;
  },

  // Orders
  async placeOrder(payload: {
    items: Array<{ productId: string; quantity: number }>;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    address: string;
    city: string;
    postalCode: string;
    country: string;
    paymentMethod: PaymentMethod;
  }): Promise<OrderRecord> {
    const res = await request<{ order: OrderRecord }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.order;
  },
  async getMyOrders(): Promise<OrderRecord[]> {
    const res = await request<{ orders: OrderRecord[] }>('/api/orders/mine');
    return res.orders;
  },

  // Admin
  async getAdminStatus(): Promise<{ configured: boolean; isAdmin: boolean }> {
    return request<{ configured: boolean; isAdmin: boolean }>(
      '/api/admin/status',
      {},
      true,
    );
  },
  async claimAdmin(payload: {
    passcode: string;
    confirmPasscode: string;
  }): Promise<void> {
    const res = await request<{ adminToken: string; isAdmin: boolean }>(
      '/api/admin/claim',
      { method: 'POST', body: JSON.stringify(payload) },
    );
    adminToken = res.adminToken;
  },
  async adminLogin(passcode: string): Promise<void> {
    const res = await request<{ adminToken: string; isAdmin: boolean }>(
      '/api/admin/login',
      { method: 'POST', body: JSON.stringify({ passcode }) },
    );
    adminToken = res.adminToken;
  },
  async adminLogout(): Promise<void> {
    await request('/api/admin/logout', { method: 'POST' }, true);
    adminToken = null;
  },
  async adminGetOrders(): Promise<OrderRecord[]> {
    const res = await request<{ orders: OrderRecord[] }>(
      '/api/admin/orders',
      {},
      true,
    );
    return res.orders;
  },
  async adminUpdateOrderStatus(
    orderId: string,
    status: OrderStatus,
  ): Promise<OrderRecord> {
    const res = await request<{ order: OrderRecord }>(
      `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      true,
    );
    return res.order;
  },
  async adminGetProducts(): Promise<ProductRecord[]> {
    const res = await request<{ products: ProductRecord[] }>(
      '/api/admin/products',
      {},
      true,
    );
    return res.products;
  },
  async adminUpdateProduct(
    id: string,
    patch: Partial<
      Pick<
        ProductRecord,
        'name' | 'subtitle' | 'description' | 'price' | 'stock' | 'active'
      >
    >,
  ): Promise<ProductRecord> {
    const res = await request<{ product: ProductRecord }>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      true,
    );
    return res.product;
  },
  async adminCreateProduct(payload: {
    name: string;
    subtitle: string;
    description: string;
    price: number;
    stock: number;
    finish: ProductRecord['finish'];
  }): Promise<ProductRecord> {
    const res = await request<{ product: ProductRecord }>(
      '/api/admin/products',
      { method: 'POST', body: JSON.stringify(payload) },
      true,
    );
    return res.product;
  },
};

export function formatMoney(amount: number): string {
  return `$${amount.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}
