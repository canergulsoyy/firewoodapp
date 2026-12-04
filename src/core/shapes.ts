import { area, centroid, type P, type Piece } from './polygon';

export const SHAPES = [
  { sides: 3, name: 'Triangle' },
  { sides: 4, name: 'Square' },
  { sides: 5, name: 'Pentagon' },
] as const;
export type ShapeName = (typeof SHAPES)[number]['name'];
export interface Match { shape: ShapeName; accuracy: number }

/** Sutherland–Hodgman: a'nın dışbükey b içinde kalan kısmı. */
export function clip(a: P[], b: P[]): P[] {
  let out = a;
  for (let i = 0; i < b.length && out.length; i++) {
    const p = b[i], q = b[(i + 1) % b.length];
    const side = (v: P) => (q.x - p.x) * (v.z - p.z) - (q.z - p.z) * (v.x - p.x);
    const next: P[] = [];
    out.forEach((v, j) => {
      const w = out[(j + 1) % out.length], sv = side(v), sw = side(w);
      if (sv >= 0) next.push(v);
      if (sv >= 0 !== sw >= 0) {
        const t = sv / (sv - sw);
        next.push({ x: v.x + (w.x - v.x) * t, z: v.z + (w.z - v.z) * t });
      }
    });
    out = next;
  }
  return out;
}

export function regular(n: number, r: number, x = 0, z = 0, turn = 0): P[] {
  return Array.from({ length: n }, (_, i) => {
    const a = turn + (i / n) * Math.PI * 2;
    return { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
  });
}

/** En iyi oturan düzgün n-genle örtüşme: kesişim / birleşim. */
export function fit(poly: P[], n: number): number {
  const own = area(poly), c = centroid(poly);
  const r0 = Math.sqrt((2 * own) / (n * Math.sin((Math.PI * 2) / n)));
  const iou = ([r, x, z, t]: number[]) => {
    const both = clip(poly, regular(n, r, x, z, t));
    const inter = both.length > 2 ? area(both) : 0;
    return inter / (own + (n / 2) * r * r * Math.sin((Math.PI * 2) / n) - inter);
  };
  let at = [r0, c.x, c.z, 0], best = 0;
  for (let k = 0; k < 16; k++) {
    const v = [r0, c.x, c.z, (k / 16) * ((Math.PI * 2) / n)], s = iou(v);
    if (s > best) { best = s; at = v; }
  }
  const step = [r0 * 0.1, r0 * 0.1, r0 * 0.1, 0.1];
  for (let pass = 0; pass < 40; pass++) {
    let moved = false;
    for (let i = 0; i < 4; i++) {
      for (const sign of [1, -1]) {
        const v = [...at];
        v[i] += sign * step[i];
        const s = iou(v);
        if (s > best) { best = s; at = v; moved = true; }
      }
    }
    if (!moved) for (let i = 0; i < 4; i++) step[i] /= 2;
  }
  return best;
}

/** Kesite en yakın şekil ve yüzde doğruluk. */
export function matchShape(piece: Piece): Match {
  const [best] = SHAPES.map((s) => ({ shape: s.name, score: fit(piece.poly, s.sides) })).sort((a, b) => b.score - a.score);
  return { shape: best.shape, accuracy: Math.round(1000 * best.score) / 10 };
}
