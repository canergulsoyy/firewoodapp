import { OLDEST } from './core/tree';

export interface Gift { year: number; note: string }
export const NOTE_MAX = 120;

/** Yayın adresi derlemede verilir; verilmezse sayfanın kendi adresi kullanılır. */
export const home: string = import.meta.env?.VITE_SHARE_URL || (typeof location === 'undefined' ? '' : location.href.split('#')[0].replace('/pomodoro/', '/'));

/** Rakibin puanları: onda bir yüzde olarak, SHAPES sırasıyla. 0: henüz yok. */
export const shapesHash = (scores: number[]) => '#sekiller-' + scores.map((s) => Math.round(s * 10)).join('-');

export function readShapes(hash: string): number[] | null {
  const m = /^#sekiller-([0-9]{1,4})-([0-9]{1,4})-([0-9]{1,4})$/.exec(hash);
  return m && m.slice(1).every((s) => +s <= 1000) ? m.slice(1).map((s) => +s / 10) : null;
}

/** Not, yalnızca harf ve rakamdan oluşan bir etikete sığar; sunucuya gitmez. */
export function giftHash(g: Gift): string {
  const hex = [...new TextEncoder().encode(g.note.trim())].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `#hediye-${g.year}` + (hex ? `-${BigInt('0x1' + hex).toString(36)}` : '');
}

export function readGift(hash: string): Gift | null {
  const m = /^#hediye-([0-9]{4})(?:-([0-9a-z]{1,900}))?$/.exec(hash);
  if (!m) return null;
  const year = +m[1];
  if (year < OLDEST || year > new Date().getFullYear()) return null;
  let note = '';
  if (m[2]) {
    let n = 0n;
    for (const ch of m[2]) n = n * 36n + BigInt(parseInt(ch, 36));
    const hex = n.toString(16).slice(1);
    const bytes = (hex.match(/../g) ?? []).map((h) => parseInt(h, 16));
    note = new TextDecoder().decode(new Uint8Array(bytes)).slice(0, NOTE_MAX);
  }
  return { year, note };
}
