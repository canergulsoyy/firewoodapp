import { today } from './core/daily';

const KEY = 'koragac-sayim';
const ENDPOINT: string | undefined = import.meta.env?.VITE_STATS;

export interface Seen { day: number; month: number }

/** Bu tarayıcı için sayılması gerekenler. Kimlik yok: tarayıcı yalnızca en son ne zaman sayıldığını bilir. */
export function due(seen: Seen | null, now: Seen): string[] {
  return [
    ...(seen ? [] : ['yeni-oyuncu']),
    ...(seen?.day === now.day ? [] : ['gunluk-oyuncu']),
    ...(seen?.month === now.month ? [] : ['aylik-oyuncu']),
  ];
}

function send(path: string, title: string, event: boolean) {
  const q = new URLSearchParams({ p: path, t: title, s: String(screen.width), rnd: Math.random().toString(36).slice(2, 8) });
  if (event) q.set('e', 'true');
  if (document.referrer) q.set('r', document.referrer);
  navigator.sendBeacon?.(`${ENDPOINT}?${q}`);
}

function players() {
  const d = new Date(), now: Seen = { day: today(d), month: d.getFullYear() * 12 + d.getMonth() };
  let list: string[];
  try {
    list = due(JSON.parse(localStorage.getItem(KEY) ?? 'null'), now);
    if (list.length) localStorage.setItem(KEY, JSON.stringify(now));
  } catch { return; } // depolama kapalı: her açılışta yeni oyuncu sayılmasın
  for (const name of list) send(name, name, true);
}

/** Açılışı ve oyuncuyu sayar. Adresin # bölümü (hediye notu) gönderilmez. */
export function count() {
  if (!ENDPOINT || navigator.webdriver) return;
  send(location.pathname, 'Açılış', false);
  players();
  // Telefonda sekme günlerce açık kalır; geri dönen oyuncu da o gün sayılır.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) players(); });
}
