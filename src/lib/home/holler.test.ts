import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { coverage } from '@/lib/rf/map/coverage';
import { link } from '@/lib/rf/map/sight';
import { inside } from '@/lib/rf/map/terrain';
import { Holler, PEOPLE, TOUR } from './holler';

const DT = 1 / 60;
/** 手機那間只看得到這一段（公里） */
const slim = (p: { x: number }) => p.x > 3.6 && p.x < 10.4;

describe('登山地圖那間房', () => {
  it.each(TOUR.map((p, i) => [i, p] as const))('自己輪流喊的第 %i 處：桌機手機都看得到有人聽到、有人聽不到', (_, from) => {
    const c = coverage(from, { rays: 240, reach: 11 });
    for (const crowd of [PEOPLE, PEOPLE.filter(slim)]) {
      const yes = crowd.filter((p) => c.at(p) > 0).length;
      expect(yes).toBeGreaterThanOrEqual(2);
      expect(crowd.length - yes).toBeGreaterThanOrEqual(2);
    }
  });

  it('聽不聽得到和電波六課算的一樣（差一兩 dB 的邊緣不算）', () => {
    for (const from of TOUR) {
      const c = coverage(from, { rays: 240, reach: 11 });
      for (const p of PEOPLE) {
        const { marginDb } = link(from, p);
        if (Math.abs(marginDb) > 3) expect(c.at(p) > 0, `${from.x},${from.y} → ${p.x},${p.y}`).toBe(marginDb > 0);
      }
    }
  });

  it('不管演到哪，點一下馬上換那裡的人喊，近的先有答案、遠的後有', () => {
    const rng = createRng(35);
    const map = new Holler();
    for (let n = 0; n < 40; n++) {
      for (let t = rng.range(0, 9); t > 0; t -= DT) map.step(DT);
      const p = { x: rng.range(1, 13), y: rng.range(1.6, 7) };
      map.shout(p);
      expect(map.age).toBe(0);
      expect(Math.hypot(map.from.x - p.x, map.from.y - p.y)).toBeLessThan(0.4);
      expect(inside(map.from)).toBe(true);
      expect(map.listeners.every((q) => q.since < 0)).toBe(true);
      const order: number[] = [];
      for (let t = 0; t < 3; t += DT) for (const q of map.step(DT)) order.push(Math.hypot(q.x - map.from.x, q.y - map.from.y));
      expect(order).toHaveLength(map.listeners.length);
      order.forEach((d, i) => i && expect(d).toBeGreaterThan(order[i - 1] - 0.1));
    }
  });

  it('隨便點都有戲：地圖上不會整片都聽得到', () => {
    const rng = createRng(8);
    let lost = 0;
    for (let n = 0; n < 80; n++) {
      const map = new Holler();
      map.shout({ x: rng.range(1.2, 12.8), y: rng.range(1.8, 6.8) });
      if (map.listeners.some((q) => !q.hears)) lost++;
    }
    expect(lost).toBe(80);
  });
});
