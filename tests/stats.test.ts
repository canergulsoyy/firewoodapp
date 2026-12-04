import { expect, test } from 'vitest';
import { due } from '../src/stats';

test('oyuncu günde, ayda ve toplamda bir kez sayılır', () => {
  const now = { day: 100, month: 5 };
  expect(due(null, now)).toEqual(['yeni-oyuncu', 'gunluk-oyuncu', 'aylik-oyuncu']);
  expect(due(now, now)).toEqual([]);
  expect(due({ day: 99, month: 5 }, now)).toEqual(['gunluk-oyuncu']);
  expect(due({ day: 99, month: 4 }, now)).toEqual(['gunluk-oyuncu', 'aylik-oyuncu']);
});
