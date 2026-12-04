import { contains, split, type Cut, type Piece } from './polygon';
import { radiusAt } from './tree';

export type Grain = 'clean' | 'plain' | 'knot';
export interface Strike { x: number; z: number; angle: number; grain: Grain }

/** Ayakta kalan parçanın en az kalınlığı (yarıçap oranı). */
const THIN = 0.25;
/** Kesik çatlağa bu kadar (radyan) paralelse temizdir. */
const ALONG = 0.17;
/** Kesik, ilk kesikten bu kadar (açının sinüsü) saparsa ikinci eksen sayılır. Çatlakların arası hep daha açıktır. */
const ACROSS = 0.45;
/** Ustanın vuruşu: bir çatlak boyunca ikiye, sonra iki yarı da başka çatlağa paralel. */
export const MASTER = 3;

/** Bu yöndeki kesik parçayı ikinci eksende de böler mi? Bölerse parça düşer. */
export const crosses = (piece: Piece, angle: number) =>
  piece.path.length > 0 && Math.abs(Math.sin(angle - piece.path[2])) > ACROSS;

/** Vuruşu kesiğe çevirir: dokunulan noktadan, bakış yönünde. Parça bu yönde bölünemeyecek kadar inceyse null. */
export function carve(piece: Piece, x: number, z: number, angle: number): Strike | null {
  const { tree, poly } = piece;
  const nx = -Math.sin(angle), nz = Math.cos(angle);
  const reach = poly.map((p) => p.x * nx + p.z * nz);
  const lo = Math.min(...reach), hi = Math.max(...reach);
  let edge = THIN * tree.radius;
  // Çapraz kesik hep mümkündür; yoksa küçük parça altlıkta kalırdı.
  if (crosses(piece, angle)) edge = Math.min(edge, (hi - lo) * 0.3);
  if (hi - lo < 2 * edge) return null;
  const d = Math.min(hi - edge, Math.max(lo + edge, x * nx + z * nz));
  const s = { x: nx * d, z: nz * d, angle };
  if (tree.checks.some((c) => Math.abs(Math.sin(c - angle)) < ALONG)) return { ...s, grain: 'clean' };
  if (tree.knot) {
    // Budak özden kabuğa uzanır; kesik onu parçanın içinde kesiyor mu?
    const k = tree.knot.angle, t = d / (Math.cos(k) * nx + Math.sin(k) * nz);
    if (t > 0 && t < 0.95 * radiusAt(tree, k) && contains(poly, { x: Math.cos(k) * t, z: Math.sin(k) * t })) return { ...s, grain: 'knot' };
  }
  return { ...s, grain: 'plain' };
}

/** Kesiği uygular. İlk yarı kesiğin (-sin, cos) yanındadır. */
export function cleave(piece: Piece, s: Strike): { halves: [Piece, Piece]; cut: Cut } | null {
  const halves = split(piece, s.x, s.z, s.angle);
  const cut = halves?.[0].edges.find((e) => e && !piece.edges.includes(e));
  return halves && cut ? { halves, cut } : null;
}

/** Kesiğin tutması için gereken vuruş. */
export function hitsNeeded(piece: Piece, grain: Grain): number {
  const plain = piece.tree.tough ? 2 : 1;
  return grain === 'clean' ? 1 : grain === 'plain' ? plain : plain + 1;
}
