import { describe, expect, it, vi } from 'vitest';
import { chance, fitDecay, H, MAX_PLATES, Packet, packetChance, steelExponent, WALL } from './tunneling';
import { Stage } from './tunneling-stage';

/** 把波推到離開牆為止 */
function shoot(energy: number, plates: number) {
  const packet = new Packet(energy, plates);
  packet.advance(packet.arrival * 2.6);
  return packet;
}

describe('穿透率公式', () => {
  it('和直接解四個邊界條件的結果一樣', () => {
    // 牆內取兩個基底解 u、v（u=1,u'=0 與 v=0,v'=1），用傳遞矩陣接起來
    const matched = (e: number, w: number) => {
      const k = Math.sqrt(e / H);
      const q2 = (e - WALL) / H;
      const q = Math.sqrt(Math.abs(q2));
      const u = q2 < 0 ? Math.cosh(q * w) : Math.cos(q * w);
      const v = q2 < 0 ? Math.sinh(q * w) / q : Math.sin(q * w) / q;
      const du = q2 < 0 ? q * Math.sinh(q * w) : -q * Math.sin(q * w);
      return 4 / ((u + u) ** 2 + (k * v - du / k) ** 2);
    };
    for (const e of [0.6, 2, 4.9, 5.2, 7, 9]) for (let w = 1; w <= MAX_PLATES; w++) expect(chance(e, w)).toBeCloseTo(matched(e, w), 10);
    expect(chance(WALL, 3)).toBeCloseTo(chance(WALL + 1e-6, 3), 5);
  });

  it('力氣 2 的電子，每多一片大約剩六分之一', () => {
    for (let w = 2; w < MAX_PLATES; w++) {
      const ratio = packetChance(2, w) / packetChance(2, w + 1);
      expect(ratio).toBeGreaterThan(5.5);
      expect(ratio).toBeLessThan(6);
    }
    // 兩片大約一成；加厚一倍，一百顆等不到一顆
    expect(packetChance(2, 2)).toBeCloseTo(0.106, 2);
    expect(packetChance(2, 4) * 100).toBeLessThan(0.5);
  });

  it('推得開門了，還是大部分自己彈回來', () => {
    expect(packetChance(5.5, 4)).toBeGreaterThan(0.28);
    expect(packetChance(5.5, 4)).toBeLessThan(0.38);
  });

  it('某個力氣剛剛好，四片牆像不存在', () => {
    expect(chance(7.35, 4)).toBeGreaterThan(0.999);
    expect(packetChance(7.35, 4)).toBeGreaterThan(0.97);
  });
});

describe('含時薛丁格方程', () => {
  it('機率不會憑空增減，而且量到的和波包平均的公式一致', () => {
    for (const [energy, plates] of [[2, 2], [2, 4], [5.5, 4], [7.35, 4]] as const) {
      const { back, inside, through } = shoot(energy, plates).split();
      expect(back + inside + through).toBeCloseTo(1, 7);
      expect(inside).toBeLessThan(2e-3);
      expect(Math.abs(through / packetChance(energy, plates) - 1)).toBeLessThan(0.05);
    }
  });

  it('進到牆裡就不再起伏，只會一路變矮', () => {
    const packet = new Packet(2, 5);
    packet.advance(packet.arrival);
    const heights = [0.5, 1.5, 2.5, 3.5].map((x) => packet.at(x)[0]);
    for (let i = 1; i < heights.length; i++) {
      // 波高每片剩 e^(−κ)，κ = √((V−E)/H)
      expect(heights[i] / heights[i - 1]).toBeCloseTo(Math.exp(-Math.sqrt((WALL - 2) / H)), 1);
    }
  });
});

describe('紙上的直線', () => {
  it('從訪客自己丟的數字算出每片剩幾分之一', () => {
    const tallies = new Map([1, 2, 3, 4].map((w) => [w, { thrown: 100000, through: Math.round(100000 * packetChance(2, w)) }]));
    const fit = fitDecay(tallies)!;
    expect(fit.factor).toBeGreaterThan(5);
    expect(fit.factor).toBeLessThan(6);
    expect(fit.at(4)).toBeCloseTo(packetChance(2, 4), 2);
    expect(fitDecay(new Map([[1, { thrown: 100, through: 49 }], [4, { thrown: 100, through: 0 }]]))).toBeNull();
  });
});

it('鋼珠要丟的次數，光是零就有四萬多秭個', () => {
  expect(steelExponent()).toBeGreaterThan(4e28);
  expect(steelExponent()).toBeLessThan(4.5e28);
});

describe('一百顆', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const begin = () => {
    const stage = new Stage({ hit() {}, bell() {}, plate() {} });
    const draws = Array.from({ length: 100 }, (_, i) => i % 9 === 0);
    const seen = { landed: 0, passed: 0, over: false };
    stage.volley(draws, { rate() {}, land: (pass) => (seen.landed++, (seen.passed += +pass)) }).then(() => (seen.over = true));
    /** 迴圈跑這麼多秒。每一步之後讓等著的人醒過來，和瀏覽器裡一樣 */
    const run = async (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        stage.update(1 / 60);
        await Promise.resolve();
      }
    };
    return { stage, seen, run };
  };

  it('六秒內丟完，每一顆都落定，兩邊的數字對得上', async () => {
    const { stage, seen, run } = begin();
    await run(6);
    expect(seen).toEqual({ landed: 100, passed: 12, over: true });
    expect([stage.hits, stage.passes]).toEqual([100, 12]);
  });

  it('捲走的時候舞台停多久都沒關係，回來接著丟完', async () => {
    const { stage, seen, run } = begin();
    await run(2.5);
    const midway = stage.hits;
    expect(midway).toBeGreaterThan(4);
    expect(midway).toBeLessThan(90);
    // 迴圈停著，時間照走
    await new Promise((done) => setTimeout(done, 120));
    expect(stage.hits).toBe(midway);
    expect(seen.over).toBe(false);
    await run(4);
    expect(seen).toEqual({ landed: 100, passed: 12, over: true });
  });

  it('球太多演不下的時候直接記帳，一樣會回報', () => {
    const { stage } = begin();
    let landed = 0;
    for (let i = 0; i < 40; i++) stage.toss(false, 1, () => landed++);
    expect(landed).toBeGreaterThan(10);
    expect(stage.hits).toBe(landed);
  });
});
