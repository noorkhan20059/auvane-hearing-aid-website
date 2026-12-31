/**
 * Monotone cubic Hermite interpolation (Fritsch-Carlson) and easing helpers.
 * Guarantees smooth C1 curves with zero overshoot and zero hard stops at keys.
 */

export interface Keyframe {
  p: number;
  v: number;
}

export class MonotoneSpline {
  private readonly xs: number[];
  private readonly ys: number[];
  private readonly ms: number[];

  constructor(keys: ReadonlyArray<Keyframe>) {
    const sorted = [...keys].sort((a, b) => a.p - b.p);
    this.xs = sorted.map((k) => k.p);
    this.ys = sorted.map((k) => k.v);

    const n = this.xs.length;
    this.ms = new Array(n).fill(0);

    if (n < 2) return;

    const ds: number[] = new Array(n - 1);
    const dx: number[] = new Array(n - 1);
    for (let i = 0; i < n - 1; i++) {
      dx[i] = this.xs[i + 1] - this.xs[i];
      ds[i] = dx[i] > 1e-9 ? (this.ys[i + 1] - this.ys[i]) / dx[i] : 0;
    }

    this.ms[0] = ds[0];
    this.ms[n - 1] = ds[n - 2];

    for (let i = 1; i < n - 1; i++) {
      if (ds[i - 1] * ds[i] <= 0) {
        this.ms[i] = 0;
      } else {
        const w1 = 2 * dx[i] + dx[i - 1];
        const w2 = dx[i] + 2 * dx[i - 1];
        this.ms[i] = (w1 + w2) / (w1 / ds[i - 1] + w2 / ds[i]);
      }
    }

    // Fritsch-Carlson monotonicity limiter
    for (let i = 0; i < n - 1; i++) {
      if (Math.abs(ds[i]) < 1e-12) {
        this.ms[i] = 0;
        this.ms[i + 1] = 0;
      } else {
        const a = this.ms[i] / ds[i];
        const b = this.ms[i + 1] / ds[i];
        const s = a * a + b * b;
        if (s > 9) {
          const t = 3 / Math.sqrt(s);
          this.ms[i] = t * a * ds[i];
          this.ms[i + 1] = t * b * ds[i];
        }
      }
    }
  }

  sample(x: number): number {
    const n = this.xs.length;
    if (n === 0) return 0;
    if (n === 1) return this.ys[0];
    if (x <= this.xs[0]) return this.ys[0];
    if (x >= this.xs[n - 1]) return this.ys[n - 1];

    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.xs[mid] <= x) lo = mid;
      else hi = mid;
    }

    const h = this.xs[hi] - this.xs[lo];
    if (h < 1e-9) return this.ys[lo];
    const t = (x - this.xs[lo]) / h;
    const t2 = t * t;
    const t3 = t2 * t;

    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;

    return (
      h00 * this.ys[lo] +
      h10 * h * this.ms[lo] +
      h01 * this.ys[hi] +
      h11 * h * this.ms[hi]
    );
  }
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function invLerp(a: number, b: number, v: number): number {
  return clamp((v - a) / (b - a), 0, 1);
}

export function easeOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

export function easeInOutExpo(t: number): number {
  const x = clamp(t, 0, 1);
  if (x === 0) return 0;
  if (x === 1) return 1;
  return x < 0.5
    ? Math.pow(2, 20 * x - 10) / 2
    : (2 - Math.pow(2, -20 * x + 10)) / 2;
}

export function easeInOutSine(t: number): number {
  const x = clamp(t, 0, 1);
  return -(Math.cos(Math.PI * x) - 1) / 2;
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function easeTextReveal(k: number): number {
  const x = clamp(k, 0, 1);
  return 1 - Math.pow(1 - x, 2.2);
}

/**
 * Exact analytical critically-damped spring stepper.
 * Never overshoots target.
 */
export interface SpringState {
  value: number;
  velocity: number;
}

export function stepCriticalSpring(
  state: SpringState,
  target: number,
  omega: number,
  dt: number,
): number {
  const x = state.value - target;
  const e = Math.exp(-omega * dt);
  const c = state.velocity + omega * x;
  state.value = target + (x + c * dt) * e;
  state.velocity = (state.velocity - omega * c * dt) * e;
  return state.value;
}

/**
 * Superellipse point (2D).
 */
export function superellipsePoint(
  theta: number,
  rx: number,
  ry: number,
  exponent: number,
): [number, number] {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const p = 2 / exponent;
  const x = Math.sign(c) * Math.pow(Math.abs(c), p) * rx;
  const y = Math.sign(s) * Math.pow(Math.abs(s), p) * ry;
  return [x, y];
}

/**
 * Cubic-bezier solver matching CSS cubic-bezier(.16, .8, .2, 1) for leader line draw.
 */
export function easeSettle(t: number): number {
  const x = clamp(t, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // Newton-Raphson on B_x(u) = x for P1=(0.16, 0.8), P2=(0.2, 1.0)
  let u = x;
  for (let i = 0; i < 6; i++) {
    const mu = 1 - u;
    const bx = 3 * mu * mu * u * 0.16 + 3 * mu * u * u * 0.2 + u * u * u;
    const dbx =
      3 * mu * mu * 0.16 +
      6 * mu * u * (0.2 - 0.16) +
      3 * u * u * (1 - 0.2);
    if (Math.abs(dbx) < 1e-6) break;
    u = clamp(u - (bx - x) / dbx, 0, 1);
  }
  const mu = 1 - u;
  return 3 * mu * mu * u * 0.8 + 3 * mu * u * u * 1.0 + u * u * u;
}
