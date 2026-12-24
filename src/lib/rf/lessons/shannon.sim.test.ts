import { expect, it } from 'vitest';
import { hearSentence, MESSAGE, NEEDS } from './shannon';

const RUNS = 24;
const rate = (sf: number, snr: number) => {
  let ok = 0;
  for (let seed = 1; seed <= RUNS; seed++) if (hearSentence(sf, snr, seed * 97 + sf).every((w, i) => w === MESSAGE[i])) ok++;
  return ok / RUNS;
};

// 規格書的門檻是「大多收得到」的界線。這台收音機應該在門檻上大多對、少 3 dB 就幾乎不對
it('整句聽對的機會，跟著規格書的門檻走', () => {
  const table = [7, 10, 12].map((sf) => [sf, rate(sf, NEEDS[sf] - 3), rate(sf, NEEDS[sf]), rate(sf, NEEDS[sf] + 1)] as const);
  console.table(table.map(([sf, low, at, high]) => ({ sf, '-3 dB': low, '0 dB': at, '+1 dB': high })));
  for (const [, low, at, high] of table) {
    expect(low).toBeLessThan(0.25);
    expect(at).toBeGreaterThan(0.6);
    expect(high).toBeGreaterThan(0.85);
  }
}, 60_000);
