import { describe, expect, it } from 'vitest';
import { BORED, createRoam, LINGER, REACTION } from './roam';

/** 照頁面的用法跑：逛的時候換台、記下從哪走掉 */
function hall({ cameBack = false, busy = () => false }: { cameBack?: boolean; busy?: () => boolean } = {}) {
  const roam = createRoam(cameBack);
  let here = 0;
  return {
    roam,
    get here() { return here; },
    wait(seconds: number) {
      for (let t = 0; t < seconds; t += 1 / 60) {
        if (!roam.tick(1 / 60, busy)) continue;
        roam.slipped(here);
        here++;
      }
    },
    /** 按下投幣：進的是哪一台 */
    press() {
      const meant = roam.meant(here);
      roam.wake();
      return (here = meant);
    },
  };
}

describe('沒人碰就自己逛', () => {
  it('每台看幾秒就走', () => {
    const h = hall();
    h.wait(LINGER * 3 + 1);
    expect(h.here).toBe(3);
  });

  it('滑鼠停在投幣上（或鍵盤焦點在上面）多久都不換', () => {
    let hovering = true;
    const h = hall({ busy: () => hovering });
    h.wait(60);
    expect(h.here).toBe(0);
    // 滑鼠移開，移動本身又重新算時間
    hovering = false;
    h.roam.stir();
    h.wait(LINGER - 0.5);
    expect(h.here).toBe(0);
    h.wait(1);
    expect(h.here).toBe(1);
  });

  it('滑鼠一直在動就不換，往投幣移動的路上不會被換掉', () => {
    const h = hall();
    for (let i = 0; i < 10; i++) { h.wait(LINGER - 0.5); h.roam.stir(); }
    expect(h.here).toBe(0);
  });

  it('按下去之後就不再自己換，放著很久才又開始', () => {
    const h = hall();
    h.press();
    h.wait(BORED);
    expect(h.here).toBe(0);
    h.wait(LINGER + 0.5);
    expect(h.here).toBe(1);
  });

  it('剛從遊戲裡回來的人，也要放很久才會換', () => {
    const h = hall({ cameBack: true });
    h.wait(BORED);
    h.roam.stir();
    expect(h.here).toBe(0);
    h.wait(LINGER + 0.5);
    expect(h.here).toBe(1);
  });
});

describe('按下去要進看到的那台', () => {
  it('手指剛好在換台那一瞬間按下去，進的是換之前那台', () => {
    for (const late of [0, 0.1, 0.3, 0.6, REACTION - 0.05]) {
      const h = hall();
      while (h.here === 0) h.wait(1 / 60);
      h.wait(late);
      expect(h.press(), `換台後 ${late} 秒`).toBe(0);
    }
  });

  it('已經換好、看清楚了才按，進的就是新的那台', () => {
    const h = hall();
    while (h.here === 0) h.wait(1 / 60);
    h.wait(REACTION + 0.1);
    expect(h.press()).toBe(1);
  });

  it('退回去之後再按一次，不會又退一台', () => {
    const h = hall();
    while (h.here === 0) h.wait(1 / 60);
    expect(h.press()).toBe(0);
    expect(h.press()).toBe(0);
  });
});
