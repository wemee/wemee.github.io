import { describe, expect, it } from 'vitest';
import type { Sound } from '@/lib/kit';
import { Fire } from './fire';
import { cardioid } from './plane';
import { createCrackle } from './sounds';

const STEP = 1 / 60;
const IN = cardioid(2 * Math.PI * 0.3, 0.95);
const OUT = cardioid(2 * Math.PI * 0.3, 1.07);

/** 只記帳的喇叭：同一個 id 太密會被擋掉，和 sound.ts 一樣 */
function bench() {
  const heard: { id: string; at: number; end: number; freq: number }[] = [];
  const last = new Map<string, number>();
  let now = 0;
  const play = (o: any) => {
    const at = now + (o.delay ?? 0);
    if (at - (last.get(o.id) ?? -9) < (o.gap ?? 25) / 1000) return;
    last.set(o.id, at);
    heard.push({ id: o.id, at, end: at + o.attack + o.release, freq: o.freq });
  };
  const crackle = createCrackle({ tone: play, noise: play } as unknown as Sound);
  const fire = new Fire(IN);
  return {
    heard,
    fire,
    run(seconds: number, c: typeof IN, px = 0, demo = false, calm = false) {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        now += STEP;
        fire.step(STEP, c);
        if (calm) fire.settle();
        crackle(px, fire, demo);
      }
    },
    of: (id: string) => heard.filter((v) => v.id.startsWith(id)),
    most: () => Math.max(...heard.map((v) => heard.filter((u) => u.at <= v.at && u.end > v.at).length)),
  };
}

describe('火柴的聲音', () => {
  it('裂成 2、4、8 塊就響 2、4、8 聲，一聲比一聲高，之後就安靜', () => {
    const b = bench();
    b.run(0.4, OUT);
    expect(b.of('ju-pop')).toHaveLength(2);
    b.run(0.32, OUT);
    expect(b.of('ju-pop')).toHaveLength(6);
    b.run(5, OUT, 5);
    const pops = b.of('ju-pop');
    expect(pops).toHaveLength(14);
    pops.slice(1).forEach((p, i) => {
      expect(p.at).toBeGreaterThan(pops[i].at);
      expect(p.freq).toBeGreaterThan(pops[i].freq);
    });
    expect(b.of('ju-heal')).toHaveLength(0);
    expect(b.of('ju-burn')).toHaveLength(0);
    expect(b.most()).toBeLessThanOrEqual(8);
  });

  it('長回來低低一聲；在邊緣抖動、沒真的裂開的，不出聲', () => {
    const b = bench();
    b.run(1, OUT);
    b.run(2, IN);
    expect(b.of('ju-heal')).toHaveLength(1);
    const before = b.heard.length;
    for (let i = 0; i < 20; i++) {
      b.run(0.1, OUT);
      b.run(0.1, IN);
    }
    expect(b.heard.length).toBe(before);
  });

  it('自己演的時候安靜；演到一半換手，走回來的那一聲照樣有', () => {
    const b = bench();
    b.run(2, IN, 5, true);
    b.run(2, OUT, 5, true);
    b.run(2, IN, 5, true);
    b.run(2, OUT, 5, true);
    expect(b.heard).toHaveLength(0);
    b.run(1, IN);
    expect(b.heard.map((v) => v.id)).toEqual(['ju-heal']);
  });

  it('不走就不燒；甩得再快，一秒也不超過二十幾聲', () => {
    const b = bench();
    b.run(3, IN);
    expect(b.heard).toHaveLength(0);
    b.run(3, IN, 1);
    expect(b.heard.length).toBeGreaterThan(5);
    const slow = b.heard.length;
    b.run(3, IN, 200);
    expect(b.heard.length - slow).toBeGreaterThan(slow);
    expect(b.heard.length - slow).toBeLessThan(66);
    expect(b.most()).toBeLessThanOrEqual(2);
  });

  it('減少動態效果時一次裂到底，只響兩聲', () => {
    const b = bench();
    b.run(1, OUT, 0, false, true);
    expect(b.of('ju-pop')).toHaveLength(2);
  });
});
