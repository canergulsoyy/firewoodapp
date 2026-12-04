// Bolu ormanlarının gerçek iklimini indirir ve src/core/climate.json dosyasını yazar.
// Kaynak: Open-Meteo arşivi (ERA5 yeniden analizi, Copernicus). Yılda bir, ekimden sonra çalıştırmak yeter.
import { writeFileSync } from 'node:fs';

const now = new Date();
// Büyüme mevsimi (nisan-ağustos) bitmeden o yıl yazılmaz.
const last = now.getUTCMonth() >= 9 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
const rain = {}, frost = {};

for (let from = 1940; from <= last; from += 15) {
  const to = Math.min(last, from + 14);
  const url = 'https://archive-api.open-meteo.com/v1/archive?latitude=40.73&longitude=31.61&timezone=GMT'
    + `&daily=precipitation_sum,temperature_2m_min&start_date=${from}-01-01&end_date=${to}-09-01`;
  let d;
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(url);
    d = await r.json();
    if (r.ok) break;
    if (attempt === 4) throw new Error(`${from}: ${d.reason}`);
    console.log(`${from}: ${d.reason}, bekleniyor`);
    await new Promise((f) => setTimeout(f, 61_000));
  }
  d.daily.time.forEach((day, i) => {
    const y = +day.slice(0, 4), md = day.slice(5);
    const p = d.daily.precipitation_sum[i], t = d.daily.temperature_2m_min[i];
    if (md >= '04-01' && md <= '08-31' && (p === null || t === null)) throw new Error(`Eksik gün: ${day}`);
    if (md >= '04-01' && md <= '08-31') rain[y] = (rain[y] ?? 0) + p;
    // Yapraklar açtıktan sonraki en soğuk gece
    if (md >= '05-01' && md <= '06-10') frost[y] = Math.min(frost[y] ?? 99, t);
  });
}

const years = Object.keys(rain).map(Number);
writeFileSync('src/core/climate.json', JSON.stringify({
  first: years[0],
  rain: years.map((y) => Math.round(rain[y])),
  frost: years.map((y) => +frost[y].toFixed(1)),
}) + '\n');
console.log(`${years[0]}-${years.at(-1)} yazıldı`);
