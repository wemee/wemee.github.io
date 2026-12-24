import { describe, expect, it } from 'vitest';
import { angle, apply, BINS, chase, CLOCKS, covered, judge, lines, REACH, settle, slant, split, swept, turn, unit, unseen, visit } from './eigen';

const [twin, cuckoo, pocket, square] = CLOCKS;
const deg = Math.PI / 180;

describe('四個鐘裡的矩陣', () => {
  it('條數和倍數照筆記寫的：2、2、1、0 條', () => {
    expect(CLOCKS.map((c) => c.lines.length)).toEqual([2, 2, 1, 0]);
    const ks = CLOCKS.map((c) => c.lines.map((l) => +l.k.toFixed(9)));
    expect(ks).toEqual([[3, 1], [2, -1], [1], []]);
  });
  it('每一條線都真的不轉彎：Av = kv', () => {
    for (const c of CLOCKS) for (const { t, k } of c.lines) {
      const v = unit(t);
      const w = apply(c.m, v);
      expect(w[0]).toBeCloseTo(k * v[0], 12);
      expect(w[1]).toBeCloseTo(k * v[1], 12);
    }
  });
  it('雙鈴鐘是對稱的，兩條線垂直；咕咕鐘不是', () => {
    expect(Math.abs(slant(twin.lines[0].t, twin.lines[1].t))).toBeCloseTo(Math.PI / 2, 12);
    expect(Math.abs(slant(cuckoo.lines[0].t, cuckoo.lines[1].t))).toBeLessThan(Math.PI / 2 - 0.1);
  });
  it('倍數加起來是跡，乘起來是行列式', () => {
    for (const { m: [a, b, c, d], lines: l } of [twin, cuckoo]) {
      expect(l[0].k + l[1].k).toBeCloseTo(a + d, 12);
      expect(l[0].k * l[1].k).toBeCloseTo(a * d - b * c, 12);
    }
  });
  it('方鐘的紅針永遠跑在前面，最近也差 17 度多，不會誤以為疊到', () => {
    let least = Infinity;
    for (let t = 0; t < 360; t += 0.25) {
      const d = turn(t * deg, angle(apply(square.m, unit(t * deg))));
      expect(d).toBeGreaterThan(0);
      least = Math.min(least, d);
    }
    expect(least / deg).toBeGreaterThan(17.5);
    expect(least).toBeGreaterThan(REACH * 4);
    // 筆記寫的複數 3/2 ± (√3/2)i：和是 3，積是 3
    expect(square.m[0] + square.m[3]).toBe(3);
    expect(square.m[0] * square.m[3] - square.m[1] * square.m[2]).toBe(3);
  });
  it('單位矩陣的每個方向都是，零矩陣也不會算壞', () => {
    expect(lines([1, 0, 0, 1])).toHaveLength(1);
    for (const l of lines([0, 0, 0, 0])) expect(Number.isFinite(l.t)).toBe(true);
  });
});

describe('撥針', () => {
  it('靠近才卡住，頭尾都算，卡住就剛好在線上', () => {
    const { t } = twin.lines[0];
    expect(settle(t + REACH * 1.2, twin.lines).on).toBe(-1);
    for (const at of [t + REACH * 0.8, t - REACH * 0.8, t + Math.PI + 0.03]) {
      const s = settle(at, twin.lines);
      expect(s.on).toBe(0);
      expect(slant(s.t, t)).toBeCloseTo(0, 12);
      expect(Math.abs(s.t - at)).toBeLessThan(REACH);
    }
  });
  it('一下子撥過頭也算有掃過', () => {
    expect(swept(0, 100 * deg, twin.lines)).toEqual([0]);
    expect(swept(0, 150 * deg, twin.lines)).toEqual([0, 1]);
    expect(swept(0, -30 * deg, twin.lines)).toEqual([]);
    expect(swept(60 * deg, 30 * deg, twin.lines)).toEqual([0]);
  });
  it('轉半圈就算看完，兩段對面的四分之一圈也行', () => {
    const half = unseen();
    visit(half, 0, 90 * deg);
    expect(covered(half)).toBeGreaterThan(0.45);
    expect(covered(half)).toBeLessThan(0.55);
    visit(half, 270 * deg, 360 * deg);
    expect(covered(half)).toBeGreaterThan(0.97);
    expect(half.length).toBe(BINS);
  });
  it('方鐘 0 條也要轉完才算；還有漏的不會說對', () => {
    const none = unseen();
    expect(judge(square, new Set(), none)).toBe('early');
    const full = unseen();
    for (let t = 0; t < 360; t += 90) visit(full, t * deg, (t + 90) * deg);
    expect(judge(square, new Set(), full)).toBe('right');
    expect(judge(twin, new Set([0]), full)).toBe('missing');
    expect(judge(twin, new Set([0, 1]), full)).toBe('right');
  });
});

describe('藍針追紅針', () => {
  it('雙鈴鐘：除了站在 ×1 上的，追 8 次以內全部躺到 ×3 那條', () => {
    for (let a = 0; a < 360; a += 3) {
      if (a % 180 === 135) continue;
      let t = a * deg;
      for (let n = 0; n < 8; n++) t = chase(twin.m, t);
      expect(Math.abs(slant(t, twin.lines[0].t))).toBeLessThan(REACH);
    }
  });
  it('站在 ×1 上追再多次都不動；歪 0.1 就會走掉', () => {
    let t = twin.lines[1].t;
    for (let n = 0; n < 500; n++) t = chase(twin.m, t);
    expect(slant(t, twin.lines[1].t)).toBeCloseTo(0, 9);
    let off = twin.lines[1].t + 0.1;
    for (let n = 0; n < 8; n++) off = chase(twin.m, off);
    expect(Math.abs(slant(off, twin.lines[0].t))).toBeLessThan(REACH);
  });
  it('方鐘追一輩子也不會停', () => {
    let t = 0.3;
    for (let n = 0; n < 300; n++) {
      const next = chase(square.m, t);
      expect(Math.abs(slant(t, next))).toBeGreaterThan(17.5 * deg);
      t = next;
    }
  });
  it('拆成兩半再拼回來一樣，各乘各的倍數就是紅針', () => {
    for (let a = 5; a < 360; a += 17) {
      const v = unit(a * deg);
      const [p, q] = split(twin.lines, v)!;
      expect(p[0] + q[0]).toBeCloseTo(v[0], 12);
      expect(p[1] + q[1]).toBeCloseTo(v[1], 12);
      const w = apply(twin.m, v);
      expect(p[0] * 3 + q[0]).toBeCloseTo(w[0], 12);
      expect(p[1] * 3 + q[1]).toBeCloseTo(w[1], 12);
    }
    expect(split(pocket.lines, [1, 0])).toBeNull();
  });
});
