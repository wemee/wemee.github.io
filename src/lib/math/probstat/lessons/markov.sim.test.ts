/** 兩題挑戰的難度：預設的步子會漏掉一座島，拉開才過得了；分開藏的圖他真的走不到 */
import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit';
import { bake, islands, patches, step, strokes, type Box, type Terrain } from './markov';
import type { Pt } from '@/lib/math/paper/pen';

const box: Box = { x: [-5, 5], y: [-3.6, 4] };

function walk(land: Terrain, stride: number, n: number, seed: number, from: Pt = [0, 0]): Pt[] {
  const rng = createRng(seed);
  let at = from;
  return Array.from({ length: n }, () => {
    const s = step(at, stride, land, box, rng.next);
    if (s.moved) at = s.to;
    return at;
  });
}

const RUNS = 80;
const land = bake(islands, box, 200);
const soon = (stride: number) => {
  let ok = 0;
  for (let k = 0; k < RUNS; k++) if (patches(land, box, walk(land, stride, 2000, k + 1)).every((p) => p.walked >= p.real / 2)) ok++;
  return ok / RUNS;
};

describe('第 2 張紙', () => {
  it('預設的步子，兩千步以內幾乎不可能走到兩座', () => expect(soon(0.55)).toBeLessThan(0.12));
  it('拉開到兩座島的距離附近就很穩', () => {
    for (const s of [3, 3.6, 4.2]) expect(soon(s)).toBeGreaterThan(0.85);
  });
  it('預設的步子走完八千步，多半還是漏掉一整座', () => {
    let lost = 0;
    for (let k = 0; k < RUNS; k++) if (patches(land, box, walk(land, 0.55, 8000, k + 1)).some((p) => p.walked < 0.04)) lost++;
    expect(lost / RUNS).toBeGreaterThan(0.6);
  });
});

describe('換你藏', () => {
  const missed = (lines: Pt[][]) => {
    const t = bake(strokes(lines), box, 200);
    let n = 0;
    for (let k = 0; k < RUNS; k++) if (patches(t, box, walk(t, 0.5, 8000, k + 1, [lines[0][0][0] + 0.4, lines[0][0][1] + 0.4])).some((p) => p.real >= 0.2 && p.walked < p.real / 10)) n++;
    return n / RUNS;
  };
  it('兩團隔得很開：多半會漏', () => expect(missed([[[-3.5, 2], [-2.5, 2], [-2.5, 3]], [[2.5, -2], [3.5, -2], [3.5, -1]]])).toBeGreaterThan(0.6));
  it('一筆畫完：不會漏', () => expect(missed([[[-3, 1], [-1, 2], [1, 0], [3, 1]]])).toBeLessThan(0.05));
});
