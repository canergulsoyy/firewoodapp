import { growth, weather, type Weather } from './climate';
import { rng } from './rng';

export const LOG_HEIGHT = 0.34;
export const SPECIES = ['Karaçam', 'Meşe', 'Kayın', 'Huş'] as const;

export type EventKind = Weather | 'sprout' | 'fire' | 'light' | 'shade' | 'felled' | 'born';
export interface TreeEvent { year: number; kind: EventKind }
export interface Knot { angle: number; y: number; size: number }

export interface Tree {
  seed: number;
  species: number;
  radius: number;
  height: number;
  phases: [number, number, number];
  knot: Knot | null;
  /** Merkezden kabuğa giden kuruma çatlakları (açı). */
  checks: number[];
  /** Günün kütüğü: çatlağın dışına vurunca hemen yarılmaz. */
  tough: boolean;
  /** Doğum yılı kütüğünde işaretlenecek yıl. */
  born: number | null;
  firstYear: number;
  lastYear: number;
  /** i. yılın dış sınırı, 0..1. */
  rings: number[];
  events: TreeEvent[];
}

const DAILY = 2_000_000, BIRTH = 3_000_000;
export const OLDEST = 1930;
export const dailySeed = (day: number) => DAILY + day * 8;
export const birthSeed = (year: number) => BIRTH + year;

const TAU = Math.PI * 2;

/** Ağaç yalnızca tohumundan kurulur; tohumun aralığı türünü de söyler. */
export function makeTree(seed: number, lastYear = new Date().getFullYear()): Tree {
  const born = seed >= BIRTH ? seed - BIRTH : null;
  const tough = seed >= DAILY && seed < BIRTH;
  const r = rng(seed * 2654435761);
  // İlk beş sayı kesitin biçimidir. Sırası değişirse eski kayıtlar bozulur.
  const species = Math.floor(r() * SPECIES.length);
  const radius = 0.122 + r() * 0.03;
  const phases: [number, number, number] = [r() * 6.283, r() * 6.283, r() * 6.283];
  let age = 34 + Math.floor(r() * 62);
  if (born) age = Math.max(age, lastYear - born + 7);
  const firstYear = lastYear - age + 1;

  // Ağacın kendi hikâyesi: bir komşu devrilir ya da gölge yapar, etkisi yıllarca sürer.
  const individual = new Map<number, number>();
  const turn = firstYear + 8 + Math.floor(r() * (age - 16));
  const kind: EventKind = r() < 0.5 ? 'light' : 'shade';
  for (let i = 0; i < 6; i++) individual.set(turn + i, kind === 'light' ? 1.7 - i * 0.1 : 0.45 + i * 0.07);
  const own: TreeEvent[] = [{ year: firstYear, kind: 'sprout' }, { year: turn, kind }];
  const burnt = firstYear + 6 + Math.floor(r() * (age - 10));
  if (r() < 0.35 && Math.abs(burnt - turn) > 6) {
    own.push({ year: burnt, kind: 'fire' });
    individual.set(burnt, 0.5);
  }
  if (born) individual.delete(born);

  const rings: number[] = [];
  let sum = 0;
  for (let i = 0; i < age; i++) {
    const y = firstYear + i;
    const youth = 0.65 + 1.1 * Math.exp(-i / 18);
    sum += growth(y) * youth * (individual.get(y) ?? 1) * (0.85 + r() * 0.3);
    rings.push(sum);
  }
  for (let i = 0; i < age; i++) rings[i] /= sum;

  const shared: TreeEvent[] = [];
  for (let y = firstYear + 3; y < lastYear; y++) {
    const k = weather(y);
    if (k && own.every((e) => e.year !== y)) shared.push({ year: y, kind: k });
  }
  while (shared.length > 3) shared.splice(Math.floor(r() * shared.length), 1);
  const events = [...own, ...shared].sort((a, b) => a.year - b.year);
  events.push({ year: lastYear, kind: 'felled' });

  // Çatlak ve budak yaştan bağımsız çekilir; yeni yıla girince kütük değişmez.
  const q = rng(seed + 17);
  const wanted = tough ? 3 : q() < 0.65 ? 2 : 1;
  const checks = [q() * TAU];
  while (checks.length < wanted) {
    const c = q() * TAU;
    // Komşu ya da tam karşılıklı çatlak işe yaramaz.
    if (checks.every((o) => Math.abs(Math.sin(c - o)) > 0.5)) checks.push(c);
  }
  const knot = q() < (tough ? 0.8 : 0.55)
    ? { angle: checks[0] + 0.7 + q() * 0.6, y: (q() - 0.5) * 0.16, size: 0.016 + q() * 0.01 }
    : null;

  return { seed, species, radius, height: LOG_HEIGHT, phases, knot, checks, tough, born, firstYear, lastYear, rings, events };
}

/** Kesit yarıçapı. Genlikler dışbükeyliği koruyacak kadar küçük; shader aynı formülü kullanır. */
export function radiusAt(t: Pick<Tree, 'radius' | 'phases'>, a: number): number {
  const [p1, p2, p3] = t.phases;
  return t.radius * (1 + 0.08 * Math.cos(a + p1) + 0.045 * Math.cos(2 * a + p2) + 0.018 * Math.cos(3 * a + p3));
}
