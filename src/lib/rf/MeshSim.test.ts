import { describe, expect, it } from 'vitest';
import { airtimeMs, LONGFAST, MESH_MODES, MESSAGE_BYTES, openField, reachable, simulate, slotMs, tally, windowSlots, type MeshMode, type Topology } from './MeshSim';

/** 排成一排，只聽得到隔壁 */
const row = (n: number, snr = 0): Topology => ({ size: n, snr: Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => (Math.abs(i - j) === 1 ? snr : -Infinity))) });
const run = (topo: Topology, mode: MeshMode, seed = 1, more = {}) => simulate(topo, { ...LONGFAST, ...more, mode }, seed);

describe('一句話要多久', () => {
  it('LongFast 的空中時間', () => {
    expect(airtimeMs(16)).toBeCloseTo(354.3, 1);
    expect(MESSAGE_BYTES).toBe(new TextEncoder().encode('我在這裡，我沒事').length + 16);
    expect(airtimeMs(MESSAGE_BYTES)).toBeCloseTo(559.1, 1);
  });
  it('等幾格照韌體：越小聲的格子越少', () => {
    expect(slotMs()).toBeCloseTo(28.08, 2);
    expect([-25, -20, 10, 15].map(windowSlots)).toEqual([8, 8, 256, 256]);
    for (let snr = -20; snr < 10; snr++) expect(windowSlots(snr)).toBeLessThanOrEqual(windowSlots(snr + 1));
  });
});

describe('傳話', () => {
  it('同一顆骰子，同一個結果', () => {
    const topo = openField(20, 30, 3);
    for (const { id } of MESH_MODES) expect(run(topo, id, 9)).toEqual(run(topo, id, 9));
  });

  it('排成一排、一次一個人：一棒一棒傳，跳數用完就停', () => {
    const { heardAt } = run(row(7), 'dedupe', 1, { hopLimit: 3 });
    expect([...heardAt].map((t) => t < Infinity)).toEqual([true, true, true, true, true, false, false]);
    expect(reachable(row(7), 3)).toEqual([true, true, true, true, true, false, false]);
  });

  it('講話的時候聽不到別人', () => {
    for (const { id } of MESH_MODES) {
      for (let seed = 1; seed < 12; seed++) {
        const { shouts } = run(openField(18, 34, seed), id, seed);
        for (const a of shouts) for (const b of shouts) if (a !== b && a.start < b.end && b.start < a.end) expect(a.heard).not.toContain(b.from);
      }
    }
  });

  it('兩邊一樣大聲、同時講：中間的人聽不懂；一邊大很多就聽得懂大的', () => {
    // 0 講給 1、2；1 和 2 同時轉給 3，彼此聽不到
    const diamond = (weak: number): Topology => {
      const snr = Array.from({ length: 4 }, () => new Float64Array(4).fill(-Infinity));
      const pair = (a: number, b: number, v: number) => (snr[a][b] = snr[b][a] = v);
      pair(0, 1, 5), pair(0, 2, 5), pair(1, 3, 5), pair(2, 3, weak);
      return { size: 4, snr };
    };
    const heard = (weak: number) => Array.from({ length: 30 }, (_, seed) => run(diamond(weak), 'dedupe', seed + 1, { jitterMs: 60 }).heardAt[3] < Infinity).filter(Boolean).length;
    expect(heard(5)).toBe(0);
    expect(heard(-10)).toBe(30);
  });

  it('閉嘴的人都是聽到別人轉了才閉嘴，而且真的沒講', () => {
    const topo = openField(20, 40, 5);
    for (let seed = 1; seed < 10; seed++) {
      const { shouts, hushed } = run(topo, 'meshtastic', seed);
      expect(hushed.length).toBeGreaterThan(0);
      for (const h of hushed) expect(shouts.some((s) => s.end === h.at && s.heard.includes(h.node))).toBe(true);
      expect(shouts.filter((s) => hushed.some((h) => h.node === s.from))).toEqual([]);
    }
  });

  it('流水帳加總', () => {
    const story = run(row(3), 'counter');
    const t = tally(story);
    expect(t.targetRatio).toBe(1);
    expect(t.airtimeMs).toBeCloseTo(story.shouts.length * LONGFAST.airtimeMs, 6);
  });
});
