import { dailySeed, makeTree, type Tree } from './tree';

/** Yerel takvim günü; herkes kendi gününde aynı kütüğü alır. */
export const today = (d = new Date()) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);

export const dailyLog = (day: number): Tree => makeTree(dailySeed(day));
