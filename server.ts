import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  DeliveryAddress,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  ProductRecord,
  PublicUser,
} from './src/types/shop.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Signing secret (env-driven with in-memory CSPRNG fallback — never hardcoded)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const COOKIE_NAME = 'auvane_session';
const ADMIN_COOKIE_NAME = 'auvane_admin_session';

const ALLOWED_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Shipped',
  'Delivered',
];

// ---- Persistent JSON store (atomic write via .tmp rename) ----

interface StoredUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: 'customer' | 'admin';
  addresses: DeliveryAddress[];
  createdAt: string;
}

interface StoredSession {
  tokenId: string;
  userId: string;
  isAdmin: boolean;
  expiresAt: number;
}

interface StoreData {
  users: StoredUser[];
  products: ProductRecord[];
  orders: OrderRecord[];
  sessions: StoredSession[];
  adminCredentialHash: string | null;
}

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'auvane-store.json');

const SEED_PRODUCTS: ProductRecord[] = [
  {
    id: 'auv-one-pearl',
    slug: 'auvane-one-pearl',
    name: 'Auvane One',
    subtitle: 'Pearl Ceramic · Pair & Charging Case',
    description:
      'Hand-finished pearl ceramic behind-the-ear shells joined by a champagne steel seam. Precision acoustic core tuned for natural conversation and quiet comfort all day.',
    price: 1290,
    compareAtPrice: 1490,
    finish: 'pearl',
    finishLabel: 'Pearl Ceramic',
    batteryHours: 26,
    weightGrams: 2.4,
    stock: 28,
    featured: true,
    active: true,
    highlights: [
      'Pearl ceramic shell with champagne steel seam',
      '26 h battery plus 4 full charges in the case',
      'Intuitive 3-zone touch control (Volume, Mode, Link)',
      'Rain & sweat proof · iOS & Android compatible',
    ],
  },
  {
    id: 'auv-one-champagne',
    slug: 'auvane-one-champagne',
    name: 'Auvane Atelier',
    subtitle: 'Champagne Ceramic · Collector Edition',
    description:
      'Warm metallic champagne finish with brushed copper internal disc stack and priority acoustic tuning for music, live rooms, and effortless café clarity.',
    price: 1590,
    compareAtPrice: 1790,
    finish: 'champagne',
    finishLabel: 'Champagne Bronze',
    batteryHours: 26,
    weightGrams: 2.4,
    stock: 16,
    featured: true,
    active: true,
    highlights: [
      'Limited champagne finish & engraved steel hinge',
      'Studio-calibrated clarity core with warm copper veins',
      'Three adaptive room modes: Room, Café, Music',
      'Includes matching hard shell charging case',
    ],
  },
  {
    id: 'auv-one-obsidian',
    slug: 'auvane-one-obsidian',
    name: 'Auvane Noir',
    subtitle: 'Espresso Obsidian · Discreet Edition',
    description:
      'Deep matte espresso ceramic built to vanish effortlessly behind the ear, pairing skin-toned acoustic wire with our lightest silicone ear buds.',
    price: 1390,
    finish: 'obsidian',
    finishLabel: 'Espresso Obsidian',
    batteryHours: 26,
    weightGrams: 2.4,
    stock: 22,
    featured: false,
    active: true,
    highlights: [
      'Low-sheen espresso ceramic body',
      'Ultra-thin flexible wire & 3-step silicone buds',
      'Instant dual-ear call & audio streaming',
      '2.4 g featherweight balanced profile',
    ],
  },
];

function ensureStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const initial: StoreData = {
      users: [],
      products: SEED_PRODUCTS,
      orders: [],
      sessions: [],
      adminCredentialHash: null,
    };
    saveStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const data: StoreData = {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      products:
        Array.isArray(parsed.products) && parsed.products.length > 0
          ? parsed.products
          : SEED_PRODUCTS,
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      adminCredentialHash:
        typeof parsed.adminCredentialHash === 'string'
          ? parsed.adminCredentialHash
          : null,
    };
    return data;
  } catch (err) {
    console.error('[auvane] store read failed, reinitializing', err);
    const fresh: StoreData = {
      users: [],
      products: SEED_PRODUCTS,
      orders: [],
      sessions: [],
      adminCredentialHash: null,
    };
    saveStore(fresh);
    return fresh;
  }
}

let store: StoreData = ensureStore();

function saveStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  const prevLen = store.sessions.length;
  store.sessions = store.sessions.filter((s) => s.expiresAt > now);
  if (store.sessions.length !== prevLen) {
    saveStore(store);
  }
}

// ---- Security helpers ----

function hashSecret(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hex] = parts;
  if (!salt || !hex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf-8');
  const bb = Buffer.from(b, 'utf-8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function signToken(tokenId: string): string {
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(tokenId)
    .digest('base64url');
  return `${tokenId}.${sig}`;
}

function verifySignedToken(token: string): string | null {
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const tokenId = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!tokenId || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(tokenId)
    .digest('base64url');
  if (!timingSafeEqualStr(sig, expected)) return null;
  return tokenId;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function setSessionCookie(
  res: Response,
  name: string,
  value: string,
  maxAgeSec: number,
  req: Request,
): void {
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response, name: string, req: Request): void {
  const isHttps =
    req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const parts = [`${name}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function toPublicUser(u: StoredUser): PublicUser {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    role: u.role,
    addresses: u.addresses,
    createdAt: u.createdAt,
  };
}

function createSession(
  userId: string,
  isAdmin: boolean,
  rememberMe: boolean,
): { token: string; maxAgeSec: number } {
  pruneExpiredSessions();
  const tokenId = crypto.randomBytes(24).toString('hex');
  const maxAgeSec = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
  store.sessions.push({
    tokenId,
    userId,
    isAdmin,
    expiresAt: Date.now() + maxAgeSec * 1000,
  });
  saveStore(store);
  return { token: signToken(tokenId), maxAgeSec };
}

function getAuthenticatedSession(
  req: Request,
): { session: StoredSession; user: StoredUser | null; usedCookie: boolean } | null {
  const authHeader = req.headers.authorization;
  let rawToken: string | null = null;
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req);
    if (cookies[COOKIE_NAME]) {
      rawToken = cookies[COOKIE_NAME];
      usedCookie = true;
    }
  }
  if (!rawToken) return null;

  const tokenId = verifySignedToken(rawToken);
  if (!tokenId) return null;

  const session = store.sessions.find(
    (s) => s.tokenId === tokenId && s.expiresAt > Date.now(),
  );
  if (!session) return null;

  const user = store.users.find((u) => u.id === session.userId) ?? null;
  if (!user && !session.isAdmin) return null;

  return { session, user, usedCookie };
}

function getAdminSession(
  req: Request,
): { session: StoredSession; usedCookie: boolean } | null {
  // Check dedicated admin header/cookie first
  const adminHeader = req.headers['x-admin-token'];
  let raw: string | null =
    typeof adminHeader === 'string' && adminHeader.trim()
      ? adminHeader.trim()
      : null;
  let usedCookie = false;

  if (!raw) {
    const cookies = parseCookies(req);
    if (cookies[ADMIN_COOKIE_NAME]) {
      raw = cookies[ADMIN_COOKIE_NAME];
      usedCookie = true;
    }
  }

  if (raw) {
    const tokenId = verifySignedToken(raw);
    if (tokenId) {
      const s = store.sessions.find(
        (item) =>
          item.tokenId === tokenId && item.isAdmin && item.expiresAt > Date.now(),
      );
      if (s) return { session: s, usedCookie };
    }
  }

  const primary = getAuthenticatedSession(req);
  if (primary && (primary.session.isAdmin || primary.user?.role === 'admin')) {
    return { session: primary.session, usedCookie: primary.usedCookie };
  }
  return null;
}

function checkCsrfIfCookieAuth(req: Request, usedCookie: boolean): boolean {
  if (!usedCookie) return true;
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'fetch') return true;
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function requireUser(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const auth = getAuthenticatedSession(req);
  if (!auth || !auth.user) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  if (!checkCsrfIfCookieAuth(req, auth.usedCookie)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  (req as Request & { authUser: StoredUser; authSession: StoredSession }).authUser =
    auth.user;
  (req as Request & { authUser: StoredUser; authSession: StoredSession }).authSession =
    auth.session;
  next();
}

function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const admin = getAdminSession(req);
  if (!admin) {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  if (!checkCsrfIfCookieAuth(req, admin.usedCookie)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  next();
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isValidString(v: unknown, min: number, max: number): v is string {
  return typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
}

function generateOrderId(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `AUV-${yyyy}${mm}${dd}-${rand}`;
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

// ---- Express App ----

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '512kb' }));

// ---- Auth Routes ----

app.post('/api/auth/register', (req: Request, res: Response) => {
  try {
    const { fullName, email, phone, password, confirmPassword } = req.body ?? {};
    if (!isValidString(fullName, 2, 100)) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (typeof email !== 'string' || !isValidEmail(email.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!isValidString(phone, 6, 30)) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Passwords do not match.' });
      return;
    }

    const normEmail = normalizeEmail(email);
    if (store.users.some((u) => u.email === normEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const newUser: StoredUser = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      fullName: fullName.trim(),
      email: normEmail,
      phone: phone.trim(),
      passwordHash: hashSecret(password),
      role: 'customer',
      addresses: [],
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    saveStore(store);

    const { token, maxAgeSec } = createSession(newUser.id, false, true);
    setSessionCookie(res, COOKIE_NAME, token, maxAgeSec, req);

    res.status(201).json({ token, user: toPublicUser(newUser) });
  } catch (err) {
    console.error('[auvane] register error', err);
    res.status(500).json({ error: 'Unable to create account right now.' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  try {
    const { email, password, rememberMe } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string' || !password) {
      res.status(400).json({ error: 'Please enter your email and password.' });
      return;
    }

    const normEmail = normalizeEmail(email);
    const user = store.users.find((u) => u.email === normEmail);
    if (!user || !verifySecret(password, user.passwordHash)) {
      res.status(401).json({ error: 'Incorrect email or password.' });
      return;
    }

    const { token, maxAgeSec } = createSession(
      user.id,
      user.role === 'admin',
      Boolean(rememberMe),
    );
    setSessionCookie(res, COOKIE_NAME, token, maxAgeSec, req);

    res.json({ token, user: toPublicUser(user) });
  } catch (err) {
    console.error('[auvane] login error', err);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
  const { email } = req.body ?? {};
  if (typeof email !== 'string' || !isValidEmail(email.trim())) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  // Consistent non-enumerating response
  res.json({
    message:
      'If an account exists for that address, a password reset link is sent once email delivery is configured. Signed-in customers can also update their password in Account Settings.',
  });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const auth = getAuthenticatedSession(req);
  if (auth) {
    store.sessions = store.sessions.filter(
      (s) => s.tokenId !== auth.session.tokenId,
    );
    saveStore(store);
  }
  clearSessionCookie(res, COOKIE_NAME, req);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req: Request, res: Response) => {
  const auth = getAuthenticatedSession(req);
  if (!auth || !auth.user) {
    res.status(200).json({ user: null });
    return;
  }
  res.json({ user: toPublicUser(auth.user) });
});

app.patch('/api/auth/profile', requireUser, (req: Request, res: Response) => {
  const user = (req as Request & { authUser: StoredUser }).authUser;
  const { fullName, phone } = req.body ?? {};
  if (!isValidString(fullName, 2, 100)) {
    res.status(400).json({ error: 'Full name must be between 2 and 100 characters.' });
    return;
  }
  if (!isValidString(phone, 6, 30)) {
    res.status(400).json({ error: 'Please enter a valid phone number.' });
    return;
  }
  user.fullName = fullName.trim();
  user.phone = phone.trim();
  saveStore(store);
  res.json({ user: toPublicUser(user) });
});

app.post(
  '/api/auth/change-password',
  requireUser,
  (req: Request, res: Response) => {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    const { currentPassword, newPassword, confirmPassword } = req.body ?? {};
    if (
      typeof currentPassword !== 'string' ||
      !verifySecret(currentPassword, user.passwordHash)
    ) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      res.status(400).json({ error: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      res.status(400).json({ error: 'New passwords do not match.' });
      return;
    }
    const authSession = (req as Request & { authSession: StoredSession }).authSession;
    user.passwordHash = hashSecret(newPassword);
    store.sessions = store.sessions.filter(
      (s) => s.userId !== user.id || s.tokenId === authSession.tokenId,
    );
    saveStore(store);
    res.json({ ok: true });
  },
);

app.post('/api/auth/addresses', requireUser, (req: Request, res: Response) => {
  const user = (req as Request & { authUser: StoredUser }).authUser;
  const { label, fullName, phone, address, city, postalCode, country } =
    req.body ?? {};
  if (
    !isValidString(fullName, 2, 100) ||
    !isValidString(phone, 6, 30) ||
    !isValidString(address, 5, 220) ||
    !isValidString(city, 2, 80) ||
    !isValidString(postalCode, 2, 24) ||
    !isValidString(country, 2, 80)
  ) {
    res.status(400).json({ error: 'Please complete all delivery address fields.' });
    return;
  }
  const entry: DeliveryAddress = {
    id: `addr_${crypto.randomBytes(6).toString('hex')}`,
    label: isValidString(label, 1, 40) ? label.trim() : 'Home',
    fullName: fullName.trim(),
    phone: phone.trim(),
    address: address.trim(),
    city: city.trim(),
    postalCode: postalCode.trim(),
    country: country.trim(),
    isDefault: user.addresses.length === 0,
  };
  user.addresses.push(entry);
  saveStore(store);
  res.status(201).json({ user: toPublicUser(user), address: entry });
});

app.delete(
  '/api/auth/addresses/:id',
  requireUser,
  (req: Request, res: Response) => {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    const addrId = String(req.params.id);
    user.addresses = user.addresses.filter((a) => a.id !== addrId);
    saveStore(store);
    res.json({ user: toPublicUser(user) });
  },
);

// ---- Public Product Catalog ----

app.get('/api/products', (_req: Request, res: Response) => {
  const active = store.products.filter((p) => p.active);
  res.json({ products: active });
});

// ---- Customer Order Routes ----

app.post('/api/orders', requireUser, (req: Request, res: Response) => {
  try {
    const user = (req as Request & { authUser: StoredUser }).authUser;
    const {
      items,
      customerName,
      customerEmail,
      customerPhone,
      address,
      city,
      postalCode,
      country,
      paymentMethod,
    } = req.body ?? {};

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your order has no items.' });
      return;
    }
    if (!isValidString(customerName, 2, 100)) {
      res.status(400).json({ error: 'Please enter the recipient name.' });
      return;
    }
    if (typeof customerEmail !== 'string' || !isValidEmail(customerEmail.trim())) {
      res.status(400).json({ error: 'Please enter a valid contact email.' });
      return;
    }
    if (!isValidString(customerPhone, 6, 30)) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }
    if (
      !isValidString(address, 5, 220) ||
      !isValidString(city, 2, 80) ||
      !isValidString(postalCode, 2, 24) ||
      !isValidString(country, 2, 80)
    ) {
      res.status(400).json({ error: 'Please complete the full delivery address.' });
      return;
    }

    const payMethod: PaymentMethod =
      paymentMethod === 'Online Payment' ? 'Online Payment' : 'Cash on Delivery';
    if (payMethod === 'Online Payment') {
      res.status(400).json({
        error:
          'Online payment is unavailable until a payment gateway is configured. Please select Cash on Delivery.',
      });
      return;
    }

    // Server-side availability verification & price calculation (aggregate duplicate IDs)
    const qtyByProduct = new Map<string, number>();
    for (const raw of items) {
      const productId = typeof raw?.productId === 'string' ? raw.productId : '';
      const qty = Math.floor(Number(raw?.quantity));
      if (!productId || !Number.isFinite(qty) || qty < 1 || qty > 20) {
        res.status(400).json({ error: 'Invalid product quantity in order.' });
        return;
      }
      const nextQty = (qtyByProduct.get(productId) ?? 0) + qty;
      if (nextQty > 20) {
        res.status(400).json({ error: 'Maximum quantity per product is 20.' });
        return;
      }
      qtyByProduct.set(productId, nextQty);
    }

    const orderItems: OrderItemRecord[] = [];
    const stockUpdates: Array<{ product: ProductRecord; qty: number }> = [];
    let subtotal = 0;

    for (const [productId, qty] of qtyByProduct.entries()) {
      const product = store.products.find((p) => p.id === productId && p.active);
      if (!product) {
        res.status(404).json({ error: 'One of the selected products is unavailable.' });
        return;
      }
      if (product.stock < qty) {
        res.status(409).json({
          error: `Only ${product.stock} unit(s) of ${product.name} remain in stock.`,
        });
        return;
      }
      const lineTotal = product.price * qty;
      subtotal += lineTotal;
      orderItems.push({
        productId: product.id,
        name: product.name,
        finish: product.finish,
        finishLabel: product.finishLabel,
        unitPrice: product.price,
        quantity: qty,
        lineTotal,
      });
      stockUpdates.push({ product, qty });
    }

    // Deduct stock atomically inside store mutation
    for (const upd of stockUpdates) {
      upd.product.stock = Math.max(0, upd.product.stock - upd.qty);
    }

    const nowIso = new Date().toISOString();
    let orderId = generateOrderId();
    while (store.orders.some((o) => o.orderId === orderId)) {
      orderId = generateOrderId();
    }

    const order: OrderRecord = {
      orderId,
      userId: user.id,
      customerName: customerName.trim(),
      customerEmail: normalizeEmail(customerEmail),
      customerPhone: customerPhone.trim(),
      shippingAddress: {
        address: address.trim(),
        city: city.trim(),
        postalCode: postalCode.trim(),
        country: country.trim(),
      },
      paymentMethod: payMethod,
      items: orderItems,
      subtotal,
      shippingFee: 0, // Complimentary insured courier delivery
      totalAmount: subtotal,
      status: 'Pending',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Save address if user has none yet
    if (user.addresses.length === 0) {
      user.addresses.push({
        id: `addr_${crypto.randomBytes(6).toString('hex')}`,
        label: 'Primary',
        fullName: order.customerName,
        phone: order.customerPhone,
        address: order.shippingAddress.address,
        city: order.shippingAddress.city,
        postalCode: order.shippingAddress.postalCode,
        country: order.shippingAddress.country,
        isDefault: true,
      });
    }

    store.orders.unshift(order);
    saveStore(store);

    res.status(201).json({ order });
  } catch (err) {
    console.error('[auvane] create order error', err);
    res.status(500).json({ error: 'Unable to place order right now.' });
  }
});

app.get('/api/orders/mine', requireUser, (req: Request, res: Response) => {
  const user = (req as Request & { authUser: StoredUser }).authUser;
  const mine = store.orders.filter((o) => o.userId === user.id);
  res.json({ orders: mine });
});

app.get('/api/orders/:orderId', requireUser, (req: Request, res: Response) => {
  const user = (req as Request & { authUser: StoredUser }).authUser;
  const orderId = String(req.params.orderId);
  const order = store.orders.find((o) => o.orderId === orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const isAdmin = Boolean(getAdminSession(req));
  if (order.userId !== user.id && !isAdmin) {
    res.status(403).json({ error: 'Not authorized to view this order.' });
    return;
  }
  res.json({ order });
});

// ---- Admin Auth & Management Routes ----

app.get('/api/admin/status', (req: Request, res: Response) => {
  const envPass = getEnvAdminPasscode();
  const configured = envPass.length > 0 || store.adminCredentialHash !== null;
  const isAdmin = Boolean(getAdminSession(req));
  res.json({ configured, isAdmin });
});

// One-time first-run admin setup (locks permanently once claimed or when ADMIN_PASSCODE is set)
app.post('/api/admin/claim', (req: Request, res: Response) => {
  const envPass = getEnvAdminPasscode();
  if (envPass.length > 0 || store.adminCredentialHash !== null) {
    res.status(403).json({
      error: 'Admin passcode is already configured. Please sign in instead.',
    });
    return;
  }
  const { passcode, confirmPasscode } = req.body ?? {};
  if (typeof passcode !== 'string' || passcode.length < 8) {
    res.status(400).json({ error: 'Choose an admin passcode of at least 8 characters.' });
    return;
  }
  if (passcode !== confirmPasscode) {
    res.status(400).json({ error: 'Passcodes do not match.' });
    return;
  }
  store.adminCredentialHash = hashSecret(passcode);
  saveStore(store);

  const { token, maxAgeSec } = createSession('__admin__', true, false);
  setSessionCookie(res, ADMIN_COOKIE_NAME, token, maxAgeSec, req);
  res.status(201).json({ adminToken: token, isAdmin: true });
});

app.post('/api/admin/login', (req: Request, res: Response) => {
  const { passcode } = req.body ?? {};
  if (typeof passcode !== 'string' || !passcode) {
    res.status(400).json({ error: 'Please enter the admin passcode.' });
    return;
  }
  const envPass = getEnvAdminPasscode();
  const valid =
    envPass.length > 0
      ? timingSafeEqualStr(passcode, envPass)
      : store.adminCredentialHash
        ? verifySecret(passcode, store.adminCredentialHash)
        : false;

  if (!valid) {
    res.status(401).json({ error: 'Incorrect admin passcode.' });
    return;
  }

  const { token, maxAgeSec } = createSession('__admin__', true, false);
  setSessionCookie(res, ADMIN_COOKIE_NAME, token, maxAgeSec, req);
  res.json({ adminToken: token, isAdmin: true });
});

app.post('/api/admin/logout', (req: Request, res: Response) => {
  const admin = getAdminSession(req);
  if (admin && admin.session.userId === '__admin__') {
    if (!checkCsrfIfCookieAuth(req, admin.usedCookie)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    store.sessions = store.sessions.filter(
      (item) => item.tokenId !== admin.session.tokenId,
    );
    saveStore(store);
  }
  clearSessionCookie(res, ADMIN_COOKIE_NAME, req);
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (_req: Request, res: Response) => {
  res.json({ orders: store.orders });
});

app.patch(
  '/api/admin/orders/:orderId/status',
  requireAdmin,
  (req: Request, res: Response) => {
    const orderId = String(req.params.orderId);
    const status = String(req.body?.status || '') as OrderStatus;
    if (!ALLOWED_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }
    const order = store.orders.find((o) => o.orderId === orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    order.status = status;
    order.updatedAt = new Date().toISOString();
    saveStore(store);
    res.json({ order });
  },
);

app.get('/api/admin/products', requireAdmin, (_req: Request, res: Response) => {
  res.json({ products: store.products });
});

app.patch(
  '/api/admin/products/:id',
  requireAdmin,
  (req: Request, res: Response) => {
    const id = String(req.params.id);
    const prod = store.products.find((p) => p.id === id);
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const { name, subtitle, price, stock, active, description } = req.body ?? {};
    if (isValidString(name, 2, 80)) prod.name = name.trim();
    if (isValidString(subtitle, 2, 120)) prod.subtitle = subtitle.trim();
    if (typeof description === 'string' && description.trim().length > 0) {
      prod.description = description.trim().slice(0, 600);
    }
    if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
      prod.price = Math.round(price);
    }
    if (typeof stock === 'number' && Number.isFinite(stock) && stock >= 0) {
      prod.stock = Math.floor(stock);
    }
    if (typeof active === 'boolean') prod.active = active;
    saveStore(store);
    res.json({ product: prod });
  },
);

app.post('/api/admin/products', requireAdmin, (req: Request, res: Response) => {
  const { name, subtitle, description, price, stock, finish, finishLabel } =
    req.body ?? {};
  if (!isValidString(name, 2, 80)) {
    res.status(400).json({ error: 'Product name is required.' });
    return;
  }
  const parsedPrice = Math.round(Number(price));
  const parsedStock = Math.floor(Number(stock));
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
    res.status(400).json({ error: 'Enter a valid price.' });
    return;
  }
  if (!Number.isFinite(parsedStock) || parsedStock < 0) {
    res.status(400).json({ error: 'Enter a valid stock quantity.' });
    return;
  }
  const fin: ProductRecord['finish'] =
    finish === 'champagne' || finish === 'obsidian' ? finish : 'pearl';
  const id = `auv-${crypto.randomBytes(4).toString('hex')}`;
  const product: ProductRecord = {
    id,
    slug: id,
    name: name.trim(),
    subtitle: isValidString(subtitle, 2, 120)
      ? subtitle.trim()
      : 'Pair & Charging Case',
    description: isValidString(description, 5, 500)
      ? description.trim()
      : 'Hand-finished Auvane ceramic hearing aids with charging case.',
    price: parsedPrice,
    finish: fin,
    finishLabel: isValidString(finishLabel, 2, 40)
      ? finishLabel.trim()
      : fin === 'champagne'
        ? 'Champagne Bronze'
        : fin === 'obsidian'
          ? 'Espresso Obsidian'
          : 'Pearl Ceramic',
    batteryHours: 26,
    weightGrams: 2.4,
    stock: parsedStock,
    featured: false,
    active: true,
    highlights: [
      '26 h battery plus 4 full charges in the case',
      'Rain & sweat proof · iOS & Android',
      'Intuitive 3-zone touch control',
    ],
  };
  store.products.push(product);
  saveStore(store);
  res.status(201).json({ product });
});

// ---- Vite middleware (dev) / Static serving (prod) ----

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[auvane] server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[auvane] failed to start server', err);
  process.exit(1);
});
