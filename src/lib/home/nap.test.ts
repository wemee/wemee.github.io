import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { jagged, Nap, PUFF } from './nap';

const DT = 1 / 60;
const run = (cat: Nap, seconds: number, each?: () => void) => {
  for (let t = 0; t < seconds; t += DT) (cat.step(DT), each?.());
};

describe('貓那間房', () => {
  it('沒人碰就在背上慢慢來回滑，不會跳，也不會炸毛', () => {
    const cat = new Nap();
    let last = cat.x;
    const seen = [cat.x, cat.x];
    run(cat, 40, () => {
      expect(Math.abs(cat.x - last)).toBeLessThan(0.05);
      expect(cat.fur).toBe(0);
      last = cat.x;
      seen[0] = Math.min(seen[0], cat.x);
      seen[1] = Math.max(seen[1], cat.x);
    });
    expect(seen[1] - seen[0]).toBeGreaterThan(2.5);
  });

  it('不管演到哪，點一下馬上炸毛，時間到了自己順回來', () => {
    const rng = createRng(35);
    const cat = new Nap();
    for (let n = 0; n < 60; n++) {
      run(cat, rng.range(0, 7));
      cat.poke();
      run(cat, 0.2);
      expect(cat.fur).toBeGreaterThan(0.8);
      // 睡著的那隻一點起伏都沒有，豎起來的鏡片裡放再大都是刺
      run(cat, PUFF.hold - 0.6);
      expect(cat.fur).toBeGreaterThan(0.8);
      expect(cat.zoom).toBeGreaterThan(1e4);
      if (n % 3) continue;
      run(cat, 0.4 + PUFF.down + 0.1);
      expect(cat.fur).toBe(0);
    }
  });

  it('睡著的時候鏡片裡幾乎是一條直線；炸毛之後不管停在哪，放幾倍都是刺', () => {
    const rng = createRng(1);
    for (let n = 0; n < 40; n++) {
      const cat = new Nap();
      run(cat, 2);
      run(cat, rng.range(0, 16), () => expect(jagged(cat)).toBeLessThan(0.06));
      cat.poke();
      run(cat, 1);
      let straight = 0;
      run(cat, PUFF.hold - 1.1, () => jagged(cat) < 0.12 && straight++);
      expect(straight / 60, `x=${cat.x}`).toBeLessThan(0.6);
    }
  });

  it('滑鼠帶著走，放手從原地接著滑', () => {
    const cat = new Nap();
    cat.follow(-2);
    run(cat, 2);
    expect(cat.x).toBeCloseTo(-2, 1);
    // 推到底也不會蓋住牠的臉
    cat.follow(99);
    run(cat, 2);
    expect(cat.x).toBeLessThan(0.2);
    cat.follow(-1.5);
    run(cat, 2);
    cat.follow(null);
    const from = cat.x;
    run(cat, 0.5);
    expect(Math.abs(cat.x - from)).toBeLessThan(0.7);
  });

  it('窄的房間左邊少滑一點', () => {
    const cat = new Nap();
    cat.within(-1.5);
    run(cat, 30, () => expect(cat.x).toBeGreaterThan(-1.51));
    cat.follow(-9);
    run(cat, 3, () => expect(cat.x).toBeGreaterThan(-1.51));
  });
});
