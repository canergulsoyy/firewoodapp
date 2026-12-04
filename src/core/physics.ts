/**
 * Fırlayan odunlar için küçük rijit cisim çözücü. Köşe noktaları zemin ve altlıkla,
 * parçalar kendi aralarında küre olarak çarpışır. Aynı anda birkaç cisim için yeterli.
 */
export type V3 = [number, number, number];
export type Q4 = [number, number, number, number];

export interface Body {
  pos: V3; quat: Q4; vel: V3; spin: V3;
  points: V3[];
  invMass: number;
  invInertia: V3;
  radius: number;
  asleep: boolean;
  still: number;
  onHit?: (speed: number) => void;
}

const GRAVITY = -9.8;
const STEP = 1 / 120;
const FRICTION = 0.55;
const BOUNCE = 0.18;

export const rotate = (q: Q4, v: V3, inverse = false): V3 => {
  const s = inverse ? -1 : 1;
  const x = q[0] * s, y = q[1] * s, z = q[2] * s, w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function makeBody(points: V3[], pos: V3, quat: Q4): Body {
  const half: V3 = [0, 0, 0];
  for (const p of points) for (let i = 0; i < 3; i++) half[i] = Math.max(half[i], Math.abs(p[i]));
  const [a, b, c] = half.map((h) => h * h) as V3;
  return {
    pos: [...pos], quat: [...quat], vel: [0, 0, 0], spin: [0, 0, 0], points, invMass: 1,
    invInertia: [3 / (b + c), 3 / (a + c), 3 / (a + b)],
    radius: Math.min(half[0], half[2]), asleep: false, still: 0,
  };
}

export class World {
  bodies: Body[] = [];
  private acc = 0;

  constructor(readonly stump: { radius: number; height: number }) {}

  step(dt: number): void {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      for (const b of this.bodies) if (!b.asleep) this.integrate(b);
      this.separate();
    }
  }

  get resting(): boolean {
    return this.bodies.every((b) => b.asleep);
  }

  private integrate(b: Body): void {
    b.vel[1] += GRAVITY * STEP;
    for (let i = 0; i < 3; i++) {
      b.pos[i] += b.vel[i] * STEP;
      b.spin[i] *= 0.997;
    }
    const [x, y, z, w] = b.quat, [p, q, r] = b.spin, h = STEP / 2;
    const n: Q4 = [x + h * (p * w + q * z - r * y), y + h * (q * w + r * x - p * z), z + h * (r * w + p * y - q * x), w - h * (p * x + q * y + r * z)];
    const l = Math.hypot(...n);
    b.quat = n.map((v) => v / l) as Q4;

    let hit = 0, touching = false, push: V3 = [0, 0, 0];
    const arms = b.points.map((pt) => rotate(b.quat, pt));
    for (let pass = 0; pass < 3; pass++) {
      for (const arm of arms) {
        const c = this.contact(b.pos[0] + arm[0], b.pos[1] + arm[1], b.pos[2] + arm[2]);
        if (!c) continue;
        touching = true;
        if (pass === 0) for (let i = 0; i < 3; i++) if (Math.abs(c.n[i] * c.depth) > Math.abs(push[i])) push[i] = c.n[i] * c.depth;
        hit = Math.max(hit, this.impulse(b, arm, c.n));
      }
    }
    for (let i = 0; i < 3; i++) b.pos[i] += push[i] * 0.4;
    if (hit > 0.6) b.onHit?.(hit);
    const slow = touching && Math.hypot(...b.vel) < 0.12 && Math.hypot(...b.spin) < 0.7;
    b.still = slow ? b.still + STEP : 0;
    if (touching) {
      for (let i = 0; i < 3; i++) { b.spin[i] *= 0.985; b.vel[i] *= 0.996; }
    }
    if (b.still > 0.18) b.asleep = true;
  }

  private contact(x: number, y: number, z: number): { n: V3; depth: number } | null {
    if (y < 0) return { n: [0, 1, 0], depth: -y };
    const { radius, height } = this.stump;
    const r = Math.hypot(x, z);
    if (r < radius && y < height) {
      return height - y < radius - r ? { n: [0, 1, 0], depth: height - y } : { n: [x / r, 0, z / r], depth: radius - r };
    }
    return null;
  }

  private impulse(b: Body, arm: V3, n: V3): number {
    const s = cross(b.spin, arm);
    const v: V3 = [b.vel[0] + s[0], b.vel[1] + s[1], b.vel[2] + s[2]];
    const vn = dot(v, n);
    if (vn >= 0) return 0;
    const jn = (-(1 + (vn < -0.5 ? BOUNCE : 0)) * vn) / this.mass(b, arm, n);
    this.apply(b, arm, n, jn);
    const t: V3 = [v[0] - vn * n[0], v[1] - vn * n[1], v[2] - vn * n[2]];
    const vt = Math.hypot(...t);
    if (vt > 1e-5) {
      const d: V3 = [t[0] / vt, t[1] / vt, t[2] / vt];
      this.apply(b, arm, d, -Math.min(vt / this.mass(b, arm, d), FRICTION * jn));
    }
    return -vn;
  }

  private turn(b: Body, v: V3): V3 {
    const l = rotate(b.quat, v, true);
    return rotate(b.quat, [l[0] * b.invInertia[0], l[1] * b.invInertia[1], l[2] * b.invInertia[2]]);
  }

  private mass(b: Body, arm: V3, n: V3): number {
    const c = cross(arm, n);
    return b.invMass + dot(c, this.turn(b, c));
  }

  private apply(b: Body, arm: V3, n: V3, j: number): void {
    const w = this.turn(b, cross(arm, n));
    for (let i = 0; i < 3; i++) {
      b.vel[i] += n[i] * j * b.invMass;
      b.spin[i] += w[i] * j;
    }
  }

  /** Yerdeki odunlar iç içe geçmesin. */
  private separate(): void {
    const bs = this.bodies;
    for (let i = 0; i < bs.length; i++) {
      for (let j = i + 1; j < bs.length; j++) {
        const a = bs[i], b = bs[j];
        if (a.asleep && b.asleep) continue;
        const dx = b.pos[0] - a.pos[0], dz = b.pos[2] - a.pos[2], dy = b.pos[1] - a.pos[1];
        const d = Math.hypot(dx, dy, dz) || 1e-4, min = (a.radius + b.radius) * 1.15;
        if (d >= min) continue;
        const f = ((min - d) / d) * 0.08;
        a.pos[0] -= dx * f; a.pos[2] -= dz * f;
        b.pos[0] += dx * f; b.pos[2] += dz * f;
      }
    }
  }
}
