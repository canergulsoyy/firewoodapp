import { rng } from './rng';
import { radiusAt, type Tree } from './tree';

export interface P { x: number; z: number }

/** Bir yarık yüzeyi. Pürüzü yalnızca buradaki veriye bağlı, bu yüzden iki yarı birbirine tam oturur. */
export interface Cut { seed: number; a: P; b: P; onA: Cut | null; onB: Cut | null }

/** Odun parçası: dışbükey kesit × yükseklik. edges[i], poly[i] → poly[i+1] kenarıdır; null kabuktur. */
export interface Piece {
  tree: Tree;
  poly: P[];
  edges: (Cut | null)[];
  /** Parçanın kütükteki alt ve üst sınırı; kütüğün ortası 0. */
  span: [number, number];
  /** Kütükten bu parçaya giden kesikler: x, z, açı, taraf. Kayıt için yeterli tek bilgi. */
  path: number[];
}

export function wholeLog(tree: Tree, sides = 40): Piece {
  const poly: P[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = radiusAt(tree, a);
    poly.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
  }
  return { tree, poly, edges: poly.map(() => null), span: [-tree.height / 2, tree.height / 2], path: [] };
}

export function area(poly: P[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a.x * b.z - b.x * a.z;
  }
  return s / 2;
}

export function centroid(poly: P[]): P {
  let x = 0, z = 0, s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const c = a.x * b.z - b.x * a.z;
    x += (a.x + b.x) * c; z += (a.z + b.z) * c; s += c;
  }
  return { x: x / (3 * s), z: z / (3 * s) };
}

export function contains(poly: P[], p: P): boolean {
  return poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length];
    return (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x) >= 0;
  });
}

/** (x, z) noktasından `angle` yönünde geçen doğruyla ikiye böler. Doğru parçaya değmiyorsa null. */
export function split(piece: Piece, x: number, z: number, angle: number): [Piece, Piece] | null {
  const nx = -Math.sin(angle), nz = Math.cos(angle);
  const { poly, edges } = piece;
  const n = poly.length;
  const d = poly.map((p) => {
    const v = (p.x - x) * nx + (p.z - z) * nz;
    return Math.abs(v) < 1e-7 ? 1e-7 : v;
  });
  const out: { poly: P[]; edges: (Cut | null)[] }[] = [{ poly: [], edges: [] }, { poly: [], edges: [] }];
  const hits: { p: P; on: Cut | null; exits: number }[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const side = d[i] > 0 ? 0 : 1;
    out[side].poly.push(poly[i]);
    out[side].edges.push(edges[i]);
    if (d[i] > 0 !== d[j] > 0) {
      const t = d[i] / (d[i] - d[j]);
      const p = { x: poly[i].x + (poly[j].x - poly[i].x) * t, z: poly[i].z + (poly[j].z - poly[i].z) * t };
      hits.push({ p, on: edges[i], exits: side });
      out[side].poly.push(p);
      out[side].edges.push(null); // yeni yarık, aşağıda doldurulur
      out[1 - side].poly.push(p);
      out[1 - side].edges.push(edges[i]);
    }
  }
  if (hits.length !== 2) return null;
  const cut: Cut = {
    seed: Math.floor(rng(piece.tree.seed * 31 + piece.path.length * 977 + Math.round(angle * 1e4))() * 1e6),
    a: hits[0].p, b: hits[1].p, onA: hits[0].on, onB: hits[1].on,
  };
  for (const h of hits) out[h.exits].edges[out[h.exits].poly.indexOf(h.p)] = cut;
  if (out.some((o) => Math.abs(area(o.poly)) < 1e-6)) return null;
  const make = (s: number): Piece => ({ tree: piece.tree, ...out[s], span: piece.span, path: [...piece.path, x, z, angle, s] });
  return [make(0), make(1)];
}

/** Kayıttan geri kurma. */
export function replay(tree: Tree, path: number[]): Piece | null {
  let p: Piece = wholeLog(tree);
  for (let i = 0; i + 3 < path.length; i += 4) {
    const halves = split(p, path[i], path[i + 1], path[i + 2]);
    if (!halves) return null;
    p = halves[path[i + 3] ? 1 : 0];
  }
  return p;
}

const wave = (seed: number, u: number, y: number) =>
  Math.sin(y * 19 + seed) * 0.5 + Math.sin(y * 43 + u * 60 + seed * 1.7) * 0.28 + Math.sin(u * 95 - y * 12 + seed * 2.3) * 0.34;

/** Yarık yüzeyinin p noktasında, y yüksekliğindeki kayması. Uçlarda dayandığı yüzeye eşittir. */
export function roughness(cut: Cut | null, p: P, y: number): P {
  if (!cut) return { x: 0, z: 0 };
  const dx = cut.b.x - cut.a.x, dz = cut.b.z - cut.a.z;
  const len = Math.hypot(dx, dz) || 1;
  const t = Math.min(1, Math.max(0, ((p.x - cut.a.x) * dx + (p.z - cut.a.z) * dz) / (len * len)));
  const own = 0.0042 * Math.min(1, Math.min(t, 1 - t) * 5) * wave(cut.seed, t * len, y);
  const a = roughness(cut.onA, cut.a, y), b = roughness(cut.onB, cut.b, y);
  return {
    x: (-dz / len) * own + a.x * (1 - t) + b.x * t,
    z: (dx / len) * own + a.z * (1 - t) + b.z * t,
  };
}

/** Dışbükey iki çokgeni ayırmak için A'ya uygulanacak en kısa itme. Örtüşme yoksa null. */
export function overlap(a: P[], b: P[], gap = 0): P | null {
  let best = Infinity, ax = 0, az = 0;
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l < 1e-6) continue;
      const nx = (q.z - p.z) / l, nz = -(q.x - p.x) / l;
      const pa = project(a, nx, nz), pb = project(b, nx, nz);
      const right = pa[1] - pb[0] + gap, left = pb[1] - pa[0] + gap;
      if (right <= 0 || left <= 0) return null;
      if (right < best) { best = right; ax = -nx; az = -nz; }
      if (left < best) { best = left; ax = nx; az = nz; }
    }
  }
  return { x: ax * best, z: az * best };
}

function project(poly: P[], nx: number, nz: number): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const p of poly) {
    const v = p.x * nx + p.z * nz;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}
