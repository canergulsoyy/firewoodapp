import type { ShapeName } from './core/shapes';
import type { Slot } from './core/stack';

/** İstifteki odun, geldiği ağaç ve ona giden kesiklerle saklanır; biçimi bunlardan yeniden kurulur. */
export interface SavedPiece { seed: number; path: number[]; slot: Slot; depth: number;
  /** Yalnızca eski kayıtlardaki yatay dilimlerde var. */
  span?: [number, number] }
export interface BestShape { accuracy: number; seed: number; path: number[] }
export interface SaveData { base: number; logs: number; winters: number; phase: number; muted: boolean; pile: SavedPiece[];
  /** Son bitirilen günün kütüğü. */
  daily: { day: number; hits: number; clean: number } | null;
  born: number;
  /** Odak ateşinin biteceği an; 0 ise ateş yok. */
  focusUntil: number;
  fires: { day: string; count: number } | null;
  shapes: { best: Partial<Record<ShapeName, BestShape>>; sum: number; count: number };
}

const KEY = 'koragac-1';

const fresh = (): SaveData => ({ base: 1 + Math.floor(Math.random() * 1e6), logs: 0, winters: 0, phase: 0.14, muted: false, pile: [], daily: null, born: 0, focusUntil: 0, fires: null, shapes: { best: {}, sum: 0, count: 0 } });

export function load(): SaveData {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (d && Number.isFinite(d.base) && Number.isFinite(d.logs) && Array.isArray(d.pile)) return { ...fresh(), ...d };
  } catch { /* depolama kapalı ya da kayıt bozuk: baştan başla */ }
  return fresh();
}

export function store(d: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* depolama kapalı */ }
}
