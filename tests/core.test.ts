import { describe, expect, it } from 'vitest';
import { area, centroid, overlap, replay, roughness, split, wholeLog } from '../src/core/polygon';
import { makeBody, rotate, World, type V3 } from '../src/core/physics';
import { Stack } from '../src/core/stack';
import { carve, cleave, crosses, hitsNeeded, MASTER } from '../src/core/strike';
import { fit, matchShape, regular } from '../src/core/shapes';
import { dailySeed } from '../src/core/tree';
import { growth } from '../src/core/climate';
import { makeTree } from '../src/core/tree';

const trees = Array.from({ length: 40 }, (_, i) => makeTree(i + 1, 2026));

describe('ağaç', () => {
  it('aynı tohum aynı ağacı verir', () => expect(makeTree(7, 2026)).toEqual(makeTree(7, 2026)));
  it('halkalar artarak 1e ulaşır', () => {
    for (const t of trees) {
      expect(t.rings.at(-1)).toBeCloseTo(1);
      t.rings.forEach((r, i) => i && expect(r).toBeGreaterThan(t.rings[i - 1]));
    }
  });
  it('kurak yıl ince halka bırakır', () => expect(growth(1944)).toBeLessThan(0.5));
});

describe('yarma', () => {
  it('alan korunur, kesit dışbükey ve yönü doğru kalır', () => {
    for (const t of trees) {
      let parts = [wholeLog(t)];
      for (let k = 0; k < 3; k++) {
        parts = parts.flatMap((p, i) => {
          const c = centroid(p.poly);
          const two = split(p, c.x + 0.003, c.z, k * 1.3 + i);
          expect(two).not.toBeNull();
          expect(area(two![0].poly) + area(two![1].poly)).toBeCloseTo(area(p.poly), 8);
          return two!;
        });
      }
      for (const p of parts) {
        expect(area(p.poly)).toBeGreaterThan(0);
        expect(p.edges.length).toBe(p.poly.length);
        const n = p.poly.length;
        for (let i = 0; i < n; i++) {
          const a = p.poly[i], b = p.poly[(i + 1) % n], c = p.poly[(i + 2) % n];
          expect((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x)).toBeGreaterThan(-1e-7);
        }
      }
    }
  });
  it('köşede birleşen iki yüzey aynı noktaya kayar', () => {
    const [half] = split(wholeLog(trees[0]), 0, 0, 0.4)!;
    const c = centroid(half.poly);
    for (const q of split(half, c.x, c.z, 1.9)!) {
      q.poly.forEach((p, i) => {
        const before = q.edges[(i + q.edges.length - 1) % q.edges.length];
        const a = roughness(before, p, 0.07), b = roughness(q.edges[i], p, 0.07);
        expect(a.x).toBeCloseTo(b.x, 6);
        expect(a.z).toBeCloseTo(b.z, 6);
      });
    }
  });
  it('kayıttan aynı parça kurulur', () => {
    const p = split(split(wholeLog(trees[3]), 0.01, 0, 1)![1], -0.02, 0.0, 2.5)?.[0] ?? split(wholeLog(trees[3]), 0.01, 0, 1)![1];
    expect(replay(trees[3], p.path)!.poly).toEqual(p.poly);
  });
  it('aynı yöndeki kesikler ayakta bırakır, çapraz kesik düşürür', () => {
    const log = wholeLog(trees[0]);
    expect(crosses(log, 1)).toBe(false);
    for (const half of cleave(log, carve(log, 0, 0, 1)!)!.halves) {
      for (const a of [1, 1.2, 1 + Math.PI]) expect(crosses(half, a)).toBe(false);
      for (const a of [1 + Math.PI / 2, 1 - Math.PI / 2, 1.6]) expect(crosses(half, a)).toBe(true);
    }
  });
  it('rastgele vuruşlarla her kütük biter, altlıkta parça takılmaz', () => {
    for (const t of trees) {
      let standing = [wholeLog(t)], total = 0;
      for (let n = 0; n < 60; n++) {
        // Önce dar açılarla dilimle, sonra kalan her parçayı çapraz yar
        const i = n % standing.length, p = standing[i], c = centroid(p.poly), a = 0.4 * Math.sin(n * 7 + t.seed);
        const s = carve(p, c.x + 0.05 * Math.sin(n * 3), c.z + 0.05 * Math.cos(n * 5), a);
        if (!s || crosses(p, a)) continue;
        standing.splice(i, 1, ...cleave(p, s)!.halves);
      }
      expect(standing.length).toBeGreaterThan(2);
      for (const p of standing) {
        const a = p.path[2] + Math.PI / 2, c = centroid(p.poly);
        const { halves } = cleave(p, carve(p, c.x, c.z, a)!)!;
        for (const h of halves) { expect(replay(t, h.path)!.poly).toEqual(h.poly); total += area(h.poly); }
      }
      expect(total).toBeCloseTo(area(wholeLog(t).poly), 8);
    }
  });
  it('usta skoru günün kütüğünde her zaman ulaşılabilir', () => {
    for (let d = 0; d < 300; d++) {
      const t = makeTree(dailySeed(20700 + d), 2026), log = wholeLog(t), [a, b] = t.checks;
      const s = carve(log, 0, 0, a)!;
      let hits = hitsNeeded(log, s.grain);
      for (const half of cleave(log, s)!.halves) {
        const c = centroid(half.poly);
        expect(crosses(half, b)).toBe(true);
        hits += hitsNeeded(half, carve(half, c.x, c.z, b)!.grain);
      }
      expect(hits).toBe(MASTER);
    }
  });
});

describe('şekiller', () => {
  it('düzgün çokgen kendine tam oturur, başkasına oturmaz', () => {
    for (const n of [3, 4, 5]) {
      expect(fit(regular(n, 0.1, 0.02, -0.01, 0.7), n)).toBeGreaterThan(0.999);
      for (const k of [3, 4, 5]) if (k !== n) expect(fit(regular(n, 0.1), k)).toBeLessThan(0.93);
    }
  });
  it('altmış derecelik dilim üçgene, kalın orta parça kareye benzer', () => {
    const cut = (t: typeof trees[0], ...cuts: [number, number, number, number][]) =>
      cuts.reduce((p, [x, z, a, side]) => split(p, x * t.radius, z * t.radius, a)![side], wholeLog(t));
    for (const t of trees) {
      const wedge = matchShape(cut(t, [0, 0, 0, 0], [0, 0, Math.PI / 3, 1]));
      expect(wedge.shape).toBe('Triangle');
      expect(wedge.accuracy).toBeGreaterThan(75);
      const block = matchShape(cut(t, [0, -0.45, 0, 0], [0, 0.45, 0, 1], [0, 0, Math.PI / 2, 0]));
      expect(block.shape).toBe('Square');
      expect(block.accuracy).toBeGreaterThan(80);
    }
  });
});

describe('itme', () => {
  it('örtüşme itmesi parçaları ayırır', () => {
    const a = wholeLog(trees[0]).poly, b = a.map((p) => ({ x: p.x + 0.1, z: p.z }));
    const d = overlap(a, b)!;
    expect(overlap(a.map((p) => ({ x: p.x + d.x * 1.001, z: p.z + d.z * 1.001 })), b)).toBeNull();
  });
});

describe('istif', () => {
  it('sığana kadar doldurur, sınırı aşmaz, sıkı yerleşir', () => {
    const s = new Stack(1.6, 0.8);
    let used = 0, n = 0;
    for (;;) {
      const [h] = split(wholeLog(trees[n % 40]), 0, 0, n)!;
      const c0 = centroid(h.poly);
      const q = split(h, c0.x, c0.z, n + 1.57)![0];
      const c = centroid(q.poly);
      const slot = s.place(q.poly.map((p) => ({ x: p.x - c.x, y: c.z - p.z })));
      if (!slot) break;
      used += area(q.poly); n++;
    }
    expect(n).toBeGreaterThan(40);
    expect(used / (1.6 * 0.8)).toBeGreaterThan(0.62);
    const f = s.fill;
    s.pop();
    expect(s.items.length).toBe(n - 1);
    expect(s.fill).toBeLessThanOrEqual(f);
  });
});

describe('fizik', () => {
  it('fırlayan odun zemine iner ve durur', () => {
    const pts: V3[] = [];
    for (const x of [-0.06, 0.06]) for (const y of [-0.17, 0.17]) for (const z of [-0.05, 0.05]) pts.push([x, y, z]);
    for (let k = 0; k < 12; k++) {
      const w = new World({ radius: 0.27, height: 0.42 });
      const b = makeBody(pts, [0.12, 0.62, 0], [0, 0, 0, 1]);
      b.vel = [1.5 * Math.cos(k), 1.4, 1.5 * Math.sin(k)];
      b.spin = [4 * Math.sin(k), 1, -4 * Math.cos(k)];
      w.bodies.push(b);
      let t = 0;
      while (!w.resting && t < 5) { w.step(1 / 60); t += 1 / 60; }
      expect(t).toBeLessThan(4);
      const low = Math.min(...pts.map((p) => rotate(b.quat, p)[1] + b.pos[1]));
      expect(low).toBeGreaterThan(-0.02);
      expect(b.pos[1]).toBeLessThan(0.75);
    }
  });
});
