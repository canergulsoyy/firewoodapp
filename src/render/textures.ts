import {
  DataTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, RGBAFormat, UnsignedByteType,
} from 'three';
import { rng } from '../core/rng';
import type { Tree } from '../core/tree';

/** Döşenebilir fbm: 4'ten başlayıp her katta iki kat sıklaşan gürültü. */
function fbm(r: () => number, octaves: number) {
  const layers = Array.from({ length: octaves }, (_, i) => {
    const n = 4 << i;
    return { n, l: Float32Array.from({ length: n * n }, r) };
  });
  return (u: number, v: number) => {
    let s = 0, a = 0.5, t = 0;
    for (const { n, l } of layers) {
      const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y);
      let fx = x - xi, fy = y - yi;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const x0 = xi % n, y0 = yi % n, x1 = (xi + 1) % n, y1 = (yi + 1) % n;
      s += a * ((l[y0 * n + x0] * (1 - fx) + l[y0 * n + x1] * fx) * (1 - fy) + (l[y1 * n + x0] * (1 - fx) + l[y1 * n + x1] * fx) * fy);
      t += a; a *= 0.55;
    }
    return s / t;
  };
}

function tiling(data: Uint8Array, size: number, anisotropy: number): DataTexture {
  const t = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Toprak. RG: eğim, B: yükseklik, A: leke. */
export function soilTexture(size = 256): DataTexture {
  const r = rng(77), f = fbm(r, 6), g = fbm(r, 5);
  const h = new Float32Array(size * size).map((_, i) => f((i % size) / size, Math.floor(i / size) / size));
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const k = j * size + i, o = k * 4;
      const dx = h[k] - h[j * size + ((i + 1) % size)], dy = h[k] - h[((j + 1) % size) * size + i];
      data[o] = 128 + Math.max(-127, Math.min(127, dx * 1400));
      data[o + 1] = 128 + Math.max(-127, Math.min(127, dy * 1400));
      data[o + 2] = h[k] * 255;
      data[o + 3] = g(i / size, j / size) * 255;
    }
  }
  return tiling(data, size, 2);
}

/**
 * Bütün sahnenin kullandığı tek gürültü dokusu, döşenebilir.
 * R: yumuşak fbm, G: hücre (levha) kenarı, B: ince benek, A: ikinci fbm.
 */
export function noiseTexture(size = 256): DataTexture {
  const data = new Uint8Array(size * size * 4);
  const r = rng(20);
  const lattice = (n: number) => Float32Array.from({ length: n * n }, r);
  const f1 = fbm(r, 5), f2 = fbm(r, 5);
  const cells = 12;
  const px = lattice(cells), py = lattice(cells);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const u = i / size, v = j / size;
      const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
      let d1 = 9, d2 = 9;
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const k = ((yi + b + cells) % cells) * cells + ((xi + a + cells) % cells);
          const d = Math.hypot(xi + a + px[k] - x, yi + b + py[k] - y);
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
      }
      const o = (j * size + i) * 4;
      data[o] = f1(u, v) * 255;
      data[o + 1] = Math.min(1, (d2 - d1) * 1.6) * 255;
      data[o + 2] = r() * 255;
      data[o + 3] = f2(u, v) * 255;
    }
  }
  return tiling(data, size, 4);
}

export const ROWS = 64;
const RINGS = 1024;

/** Her ağaca bir satır: halka profili ve biçim bilgisi. Shader ağacı buradan tanır. */
export class TreeAtlas {
  readonly rings: DataTexture;
  readonly shape: DataTexture;
  private ringData = new Uint8Array(RINGS * ROWS * 4);
  private shapeData = new Float32Array(4 * ROWS * 4);
  private rowOf = new Map<number, number>();
  private next = 0;

  constructor(private reserved = 4) {
    this.next = reserved;
    this.rings = new DataTexture(this.ringData, RINGS, ROWS, RGBAFormat, UnsignedByteType);
    this.rings.magFilter = this.rings.minFilter = LinearFilter;
    this.shape = new DataTexture(this.shapeData, 4, ROWS, RGBAFormat, FloatType);
    this.shape.magFilter = this.shape.minFilter = NearestFilter;
  }

  row(tree: Tree): number {
    const known = this.rowOf.get(tree.seed);
    if (known !== undefined) return known;
    const row = this.next;
    this.next = this.next + 1 < ROWS ? this.next + 1 : this.reserved;
    for (const [s, r] of this.rowOf) if (r === row) this.rowOf.delete(s);
    this.rowOf.set(tree.seed, row);
    this.write(row, tree);
    return row;
  }

  /** Bir yılın halkasını odunun üstünde boyar. */
  mark(t: Tree, year: number): void {
    const i = year - t.firstYear, lo = i ? t.rings[i - 1] : 0, hi = t.rings[i];
    const mid = (lo + hi) / 2, half = Math.max(0.011, (hi - lo) / 2);
    this.shapeData.set([mid - half, Math.min(0.93, mid + half)], this.row(t) * 16 + 12);
    this.shape.needsUpdate = true;
  }

  write(row: number, t: Tree): void {
    const dark = new Float32Array(RINGS);
    const scarYear = t.events.find((e) => e.kind === 'fire')?.year ?? -1;
    for (let i = 0, k = 0; i < RINGS; i++) {
      const u = (i + 0.5) / RINGS;
      while (k < t.rings.length - 1 && u > t.rings[k]) k++;
      const lo = k ? t.rings[k - 1] : 0;
      const f = (u - lo) / (t.rings[k] - lo);
      dark[i] = Math.min(1, f) ** 2.6;
      const o = (row * RINGS + i) * 4;
      this.ringData[o] = dark[i] * 255;
      this.ringData[o + 1] = t.firstYear + k === scarYear ? 255 : 0;
    }
    // A: hafif, B: geniş bulanık. Uzaklaştıkça sırayla bunlara geçilir, halkalar titremez.
    for (const [channel, reach] of [[3, 4], [2, 24]]) {
      for (let i = 0; i < RINGS; i++) {
        let s = 0, n = 0;
        for (let j = Math.max(0, i - reach); j <= Math.min(RINGS - 1, i + reach); j++) { s += dark[j]; n++; }
        this.ringData[(row * RINGS + i) * 4 + channel] = (s / n) * 255;
      }
    }
    const none = -9;
    this.shapeData.set([
      t.radius, ...t.phases,
      t.knot?.angle ?? 0, t.knot?.y ?? 0, t.knot?.size ?? 0, t.species,
      t.checks[0] ?? none, t.checks[1] ?? none, t.checks[2] ?? none, (t.seed % 97) / 97,
      0, 0, 0, 0,
    ], row * 16);
    this.rings.needsUpdate = this.shape.needsUpdate = true;
  }
}
