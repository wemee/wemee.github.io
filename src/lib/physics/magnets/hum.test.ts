import { describe, expect, it } from 'vitest';
import { CASES } from './cases';
import { compute, DEPTH, type Field } from './field';
import { createHum } from './hum';
import { Show } from './show';

const DT = 1 / 60;
type Heard = { t: number; id: string; long: number; gain: number };

/** 真的把戲演一遍，記下每一聲什麼時候響、響多久 */
function room(still = false) {
  const crew = {
    run(field: Field, order = [...field.due.keys()].filter((c) => field.due[c] < Infinity)) {
      const task = { view: field.view, base: field.base, level: 1, chunks: order };
      field.put(task, compute(task));
      for (const c of order) field.got[c] = DEPTH;
    },
    drop() {},
  };
  const show = new Show({ crew, ink: () => ({ paint() {}, clear() {} }), base: 8, lensBase: 4, still });
  const heard: Heard[] = [];
  let t = 0;
  const note = (o: any = {}) => {
    heard.push({ t, id: o.id, long: (o.attack ?? 0) + (o.hold ?? 0) + (o.release ?? 0.03), gain: o.gain });
    return { stop() {}, glide() {}, volume() {} };
  };
  const hum = createHum({ tone: note, click: note, thud: note });
  return {
    show,
    heard,
    count: (id: string) => heard.filter((h) => h.id === id).length,
    /** 同一刻最多幾個在響 */
    most: () => Math.max(0, ...heard.map((h) => heard.filter((o) => o.t <= h.t && o.t + o.long > h.t).length)),
    until(done: () => boolean, limit = 30) {
      for (let left = limit; !done() && left > 0; left -= DT, t += DT) {
        show.tick(DT);
        hum(show, DT);
      }
    },
  };
}

describe('聲音', () => {
  it('自己演的時候從頭到尾不出聲，兩分鐘都一樣', () => {
    const { until, heard, show } = room();
    until(() => false, 120);
    expect(show.attract).toBe(true);
    expect(heard).toEqual([]);
  });

  it('有人放手：經過磁鐵嗡幾下，定下來喀一聲，之後就安靜', () => {
    const { until, count, most, heard, show } = room(true);
    for (const at of [...CASES, { x: 2.1, y: -1.7 }, { x: -1.4, y: 2.2 }, { x: 0.3, y: 1.9 }]) {
      heard.length = 0;
      show.drop(at);
      until(() => show.swing?.who != null);
      expect(count('clack')).toBe(1);
      expect(count('hum')).toBeGreaterThan(0);
      expect(count('hum')).toBeLessThan(16);
      expect(most()).toBeLessThanOrEqual(4);
      for (const h of heard) expect(h.gain).toBeLessThanOrEqual(0.16);
      const before = heard.length;
      until(() => !show.swing, 1.5);
      expect(heard.length).toBe(before);
    }
  });

  it('一大群一起放：放手一聲，長完一聲，中間一顆都不響', () => {
    const { until, count, heard, show } = room();
    show.touch();
    show.pour();
    until(() => show.phase === 'map');
    expect(show.phase).toBe('map');
    expect([count('rush'), count('hum'), count('clack')]).toEqual([1, 0, 1]);
    until(() => false, 5);
    expect(heard).toHaveLength(3);
  });

  it('演到一半有人來了，從那一刻才開始有聲音', () => {
    const { until, count, heard, show } = room();
    until(() => !!show.swing);
    expect(heard).toEqual([]);
    show.press(1);
    until(() => show.swing?.who != null);
    expect(count('clack')).toBe(1);
  });
});
