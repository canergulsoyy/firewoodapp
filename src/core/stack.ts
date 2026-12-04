/** İstif: her parça, ufuk çizgisinde en az boşluk bırakan yere ve açıya yerleşir. Simülasyon yok. */
export interface P2 { x: number; y: number }
export interface Slot { x: number; y: number; angle: number }

const CELL = 0.01;
const ANGLES = 24;

export class Stack {
  private sky: Float32Array;
  readonly items: { poly: P2[]; slot: Slot }[] = [];

  constructor(readonly width: number, readonly height: number) {
    this.sky = new Float32Array(Math.round(width / CELL));
  }

  /** Parçayı yerleştirir; sığmıyorsa null. */
  place(poly: P2[]): Slot | null {
    let best: Slot | null = null;
    let bestCost = Infinity;
    for (let k = 0; k < ANGLES; k++) {
      const angle = (k / ANGLES) * Math.PI * 2;
      const prof = profile(poly, angle);
      const n = prof.lo.length;
      for (let i = 0; i + n <= this.sky.length; i += 2) {
        let y = 0;
        for (let j = 0; j < n; j++) y = Math.max(y, this.sky[i + j] - prof.lo[j]);
        if (y + prof.top > this.height) continue;
        let gap = 0, top = 0;
        for (let j = 0; j < n; j++) {
          gap += y + prof.lo[j] - this.sky[i + j];
          top += y + prof.hi[j];
        }
        // Boşluk, ortalama yükseklik ve sivri tepe cezası. Soldan başlamak için küçük x payı.
        const cost = (gap * 2.2 + top) / n + (y + prof.top) * 0.7 + i * 0.00002;
        if (cost < bestCost) {
          bestCost = cost;
          best = { x: i * CELL - prof.left - this.width / 2, y, angle };
        }
      }
    }
    if (best) this.add(poly, best);
    return best;
  }

  add(poly: P2[], slot: Slot): void {
    this.items.push({ poly, slot });
    const prof = profile(poly, slot.angle);
    const i0 = Math.round((slot.x + prof.left + this.width / 2) / CELL);
    for (let j = 0; j < prof.hi.length; j++) {
      const i = i0 + j;
      if (i >= 0 && i < this.sky.length) this.sky[i] = Math.max(this.sky[i], slot.y + prof.hi[j]);
    }
  }

  pop(): void {
    const rest = this.items.slice(0, -1);
    this.clear();
    for (const it of rest) this.add(it.poly, it.slot);
  }

  clear(): void {
    this.items.length = 0;
    this.sky.fill(0);
  }

  get fill(): number {
    let s = 0;
    for (const v of this.sky) s += v;
    return s / (this.sky.length * this.height);
  }
}

/** Döndürülmüş çokgenin sütun sütun alt ve üst sınırı. */
function profile(poly: P2[], angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const pts = poly.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c }));
  let left = Infinity, right = -Infinity, top = -Infinity;
  for (const p of pts) {
    left = Math.min(left, p.x); right = Math.max(right, p.x); top = Math.max(top, p.y);
  }
  const n = Math.max(1, Math.ceil((right - left) / CELL));
  const lo = new Float32Array(n).fill(Infinity), hi = new Float32Array(n).fill(-Infinity);
  const put = (j: number, y: number) => {
    if (j < 0 || j >= n) return;
    if (y < lo[j]) lo[j] = y;
    if (y > hi[j]) hi[j] = y;
  };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    put(Math.min(n - 1, Math.floor((a.x - left) / CELL)), a.y);
    const [p, q] = a.x < b.x ? [a, b] : [b, a];
    if (q.x - p.x < 1e-9) continue;
    for (let j = Math.ceil((p.x - left) / CELL); j * CELL + left <= q.x; j++) {
      const y = p.y + ((q.y - p.y) * (j * CELL + left - p.x)) / (q.x - p.x);
      put(j, y); put(j - 1, y);
    }
  }
  return { lo, hi, left, top };
}
