import { BufferAttribute, BufferGeometry } from 'three';
import { centroid, roughness, type P, type Piece } from '../core/polygon';

/** Kabuk, testere kesiği, yarık. Shader'daki aFace değeri. */
const BARK = 0, CAP = 1, SPLIT = 2;

export interface Detail { rows: number; step: number }
export const FINE: Detail = { rows: 10, step: 0.012 };
export const COARSE: Detail = { rows: 4, step: 0.03 };

/**
 * Parçayı ağ örgüsüne çevirir. Yerel başlangıç parçanın ortasıdır.
 * aLog her köşenin kütükteki yerini taşır; damar dokusu buradan hesaplanır.
 */
export function woodGeometry(piece: Piece, row: number, detail: Detail, length?: number): BufferGeometry {
  const { poly, edges } = piece;
  const c = centroid(poly);
  const pos: number[] = [], log: number[] = [], nor: number[] = [], face: number[] = [], idx: number[] = [];
  const rimTop: P[] = [], rimBottom: P[] = [];
  const [lo, hi] = length ? [-length / 2, length / 2] : piece.span;
  const height = hi - lo, mid = (hi + lo) / 2, whole = length ?? piece.tree.height;
  const barrel = (y: number) => 1 - (0.05 * y) / whole;

  const vertex = (x: number, y: number, z: number, nx: number, ny: number, nz: number, f: number) => {
    const k = barrel(y);
    pos.push((x - c.x) * k, y - mid, (z - c.z) * k);
    log.push(x, y, z);
    nor.push(nx, ny, nz);
    face.push(f);
    return face.length - 1;
  };

  const n = poly.length;
  const flat = poly.map((a, i) => {
    const b = poly[(i + 1) % n], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: (b.z - a.z) / l, z: -(b.x - a.x) / l };
  });

  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], cut = edges[i];
    const cols = cut ? Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / detail.step)) : 1;
    const rows = cut ? detail.rows : 1;
    const grid: P[][] = [];
    for (let r = 0; r <= rows; r++) {
      const y = lo + (height * r) / rows;
      grid.push(Array.from({ length: cols + 1 }, (_, k) => {
        const p = { x: a.x + ((b.x - a.x) * k) / cols, z: a.z + ((b.z - a.z) * k) / cols };
        const d = roughness(cut, p, y);
        return { x: p.x + d.x, z: p.z + d.z };
      }));
    }
    for (let k = 0; k < cols; k++) { rimBottom.push(grid[0][k]); rimTop.push(grid[rows][k]); }

    const base = face.length;
    for (let r = 0; r <= rows; r++) {
      for (let k = 0; k <= cols; k++) {
        const p = grid[r][k];
        let nx: number, ny = 0, nz: number;
        if (cut) {
          const l = grid[r][Math.max(0, k - 1)], q = grid[r][Math.min(cols, k + 1)];
          const d = grid[Math.max(0, r - 1)][k], u = grid[Math.min(rows, r + 1)][k];
          const dy = (height / rows) * (Math.min(rows, r + 1) - Math.max(0, r - 1));
          const tx = q.x - l.x, tz = q.z - l.z, sx = u.x - d.x, sz = u.z - d.z;
          // s × t, dışa bakan normal
          nx = dy * tz; ny = sz * tx - sx * tz; nz = -dy * tx;
        } else {
          // Komşu kabuk yüzleriyle yumuşat
          const j = k ? (i + 1) % n : (i + n - 1) % n;
          const o = edges[j] ? flat[i] : flat[j];
          nx = flat[i].x + o.x; nz = flat[i].z + o.z;
        }
        const m = Math.hypot(nx, ny, nz) || 1;
        vertex(p.x, lo + (height * r) / rows, p.z, nx / m, ny / m, nz / m, cut ? SPLIT : BARK);
      }
    }
    const w = cols + 1;
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const v = base + r * w + k;
        idx.push(v, v + w, v + 1, v + 1, v + w, v + w + 1);
      }
    }
  }

  for (const [rim, sign] of [[rimTop, 1], [rimBottom, -1]] as const) {
    const y = sign > 0 ? hi : lo;
    const hub = vertex(c.x, y, c.z, 0, sign, 0, CAP);
    const first = face.length;
    for (const p of rim) vertex(p.x, y, p.z, 0, sign, 0, CAP);
    for (let i = 0; i < rim.length; i++) {
      const v = first + i, u = first + ((i + 1) % rim.length);
      if (sign > 0) idx.push(hub, u, v); else idx.push(hub, v, u);
    }
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('aLog', new BufferAttribute(new Float32Array(log), 3));
  g.setAttribute('aFace', new BufferAttribute(new Float32Array(face), 1));
  g.setAttribute('aRow', new BufferAttribute(new Float32Array(face.length).fill(row), 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
