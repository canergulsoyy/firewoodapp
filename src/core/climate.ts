import data from './climate.json';
import { clamp, rng } from './rng';

/** Bolu ormanlarının gerçek iklimi (ERA5, Open-Meteo). Yenilemek için: node scripts/climate.mjs */
const mean = data.rain.reduce((a, b) => a + b, 0) / data.rain.length;
const spread = Math.sqrt(data.rain.reduce((a, b) => a + (b - mean) ** 2, 0) / data.rain.length);

export type Weather = 'drought' | 'rain' | 'frost';

/** Nisan-ağustos yağışının ortalamadan yüzde farkı. Veri yoksa null. */
export function rainfall(year: number): number | null {
  const mm = data.rain[year - data.first];
  return mm === undefined ? null : Math.round((mm / mean - 1) * 100);
}

/** O yıl ormandaki ağaçların ne kadar büyüdüğü; 1 ortalama. Verisi olmayan yıllar rastgeledir. */
export function growth(year: number): number {
  const i = year - data.first, mm = data.rain[i];
  if (mm === undefined) return 0.7 + 0.6 * rng(year * 7919)();
  return clamp(1 + 0.42 * ((mm - mean) / spread), 0.22, 1.9) * (data.frost[i] < 0 ? 0.5 : 1);
}

/** Bütün ağaçlarda iz bırakan olağandışı yıllar. */
export function weather(year: number): Weather | null {
  const i = year - data.first, mm = data.rain[i];
  if (mm === undefined) return null;
  if (data.frost[i] < 0) return 'frost';
  const z = (mm - mean) / spread;
  return z < -1.35 ? 'drought' : z > 1.35 ? 'rain' : null;
}
