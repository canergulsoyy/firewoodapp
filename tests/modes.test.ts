import { describe, expect, it } from 'vitest';
import { dailyLog, today } from '../src/core/daily';
import { rainfall, weather } from '../src/core/climate';
import { birthSeed, makeTree, OLDEST } from '../src/core/tree';
import { giftHash, readGift } from '../src/share';

describe('günün kütüğü', () => {
  it('herkeste aynı', () => expect(dailyLog(20700)).toEqual(dailyLog(20700)));
  it('gün yerel takvime göre değişir', () => {
    expect(today(new Date(2026, 11, 5, 0, 1)) - today(new Date(2026, 11, 4, 23, 59))).toBe(1);
  });
});

describe('doğum yılı', () => {
  it('ağaç o yılı her zaman kapsar', () => {
    const now = new Date().getFullYear();
    for (let y = OLDEST; y <= now; y++) {
      const t = makeTree(birthSeed(y));
      expect(t.born).toBe(y);
      expect(t.firstYear).toBeLessThan(y);
      expect(t.lastYear).toBeGreaterThanOrEqual(y);
    }
  });
  it('gerçek iklim verisi: 1944 kurak, 1972 yağışlı, 1935 bilinmiyor', () => {
    expect(weather(1944)).toBe('drought');
    expect(weather(1972)).toBe('rain');
    expect(rainfall(1935)).toBeNull();
  });
  it('hediye notu bağlantıda bozulmadan taşınır', () => {
    for (const note of ['', 'İyi ki doğdun Ayşe! Şu ağaç seninle yaşıt 🌲', 'ğ'.repeat(120)]) {
      const h = giftHash({ year: 1990, note });
      expect(h).toMatch(/^#[A-Za-z0-9-]+$/);
      expect(readGift(h)).toEqual({ year: 1990, note });
    }
    for (const bad of ['', '#x', '#hediye-1800', '#hediye-1990-!!', '#hediye-9999']) expect(readGift(bad)).toBeNull();
  });
});
