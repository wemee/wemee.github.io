import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { Duel, HANDS_OFF, type DuelEvent } from './duel';

const DT = 1 / 60;
const make = (seed = 1) => {
  const rng = createRng(seed);
  return new Duel(() => rng.next());
};
/** 跑幾秒，把事件連同時間收下來 */
function run(duel: Duel, seconds: number) {
  const log: (DuelEvent & { t: number })[] = [];
  for (let t = 0; t < seconds; t += DT) {
    duel.step(DT);
    log.push(...duel.events.map((e) => ({ ...e, t })));
  }
  return log;
}
const yours = (log: ReturnType<typeof run>, type: DuelEvent['type']) => log.filter((e) => e.type === type && e.shot.yours);

describe('彈道對決那間房：點哪裡，打哪裡', () => {
  it('示範演到哪裡點都算數：馬上有記號，0.3 秒內開砲，落在點的地方', () => {
    for (let k = 0; k < 40; k++) {
      const duel = make(k + 1);
      run(duel, 1 + k * 0.31);
      const at = { x: 300 + ((k * 137) % 600), y: 600 };
      const shot = duel.tap(at);
      const log = run(duel, 4);
      expect(yours(log, 'mark')[0].t).toBeLessThan(0.02);
      expect(yours(log, 'fire')[0].t).toBeLessThan(0.3);
      const [burst] = yours(log, 'burst');
      expect(burst.type === 'burst' && Math.abs(burst.at.x - at.x), `第 ${k} 次`).toBeLessThan(12);
      expect(shot.target.y).toBeCloseTo(duel.core.groundAt(at.x), 0);
    }
  });

  it('點半空中就在半空中爆，整片天空都打得到', () => {
    const duel = make();
    let far = 0;
    for (let x = 180; x <= 1000; x += 40) for (let y = 20; y < duel.core.groundAt(x) - 30; y += 40) {
      const { miss } = duel.tap({ x, y }).aim;
      far = Math.max(far, miss);
    }
    // 點在牠旁邊的，砲彈擦到車身就爆了，最多差一個車身
    expect(far).toBeLessThan(18);
  });

  it('你點了之後示範的砲彈收掉，電腦幾秒內不搶；都沒人點才又自己打', () => {
    const duel = make(3);
    let demo = run(duel, 3.4);
    expect(demo.some((e) => e.type === 'fire' && !e.shot.yours)).toBe(true);
    expect(duel.shots.length).toBeGreaterThan(0);
    duel.tap({ x: 700, y: 600 });
    demo = run(duel, HANDS_OFF);
    expect(demo.some((e) => e.type === 'cancel')).toBe(true);
    expect(demo.some((e) => e.type === 'fire' && !e.shot.yours)).toBe(false);
    expect(run(duel, 6).some((e) => e.type === 'fire' && !e.shot.yours)).toBe(true);
  });

  it('連點五下就打五發，一發都不會少', () => {
    const duel = make();
    for (const x of [420, 520, 620, 720, 820]) {
      duel.tap({ x, y: 600 });
      duel.step(DT);
    }
    const log = run(duel, 5);
    expect(yours(log, 'burst').map((e) => e.type === 'burst' && Math.round(e.at.x / 100)).sort()).toEqual([4, 5, 6, 7, 8].sort());
  });
});
