import { describe, expect, it } from 'vitest';
import { AIM_MAX, BARE_DB, COUNTS, delayNs, GAP, ghost, judge, measure, pattern, START, toAim, HUT_BEARING, trickOf, TRICKS, type Row, type Trick } from './antenna';

const row = (rest: Partial<Row> = {}): Row => ({ ...START, ...rest });
const hut = toAim(HUT_BEARING);

describe('一排天線', () => {
  it('總量不變：不管怎麼排，繞一整圈的平均功率都是一根天線那麼多', () => {
    // 天線沿著一條線排，三度空間的平均等於對 sinθ 平均
    for (const r of [row(), row({ n: 12, gap: 0.8, aim: 40 }), row({ n: 5, soft: true, aim: -20 }), row({ n: 2, gap: 0.25 })]) {
      const at = pattern(r);
      let sum = 0;
      for (let i = 0; i < 4000; i++) sum += at(((i + 0.5) / 4000) * 2 - 1) ** 2;
      expect(sum / 4000).toBeCloseTo(1, 3);
    }
  });
  it('N 根半波長的指向性就是 N；根數加倍，寬度減半', () => {
    for (const n of [2, 4, 8, 16]) expect(measure(row({ n })).peakDb).toBeCloseTo(10 * Math.log10(n), 2);
    expect(measure(row({ n: 16 })).widthDeg! / measure(row({ n: 8 })).widthDeg!).toBeCloseTo(0.5, 1);
  });
  it('往東轉 27 度，每根晚 0.25 奈秒', () => {
    expect(delayNs(row({ aim: hut }))).toBeCloseTo(0.25, 2);
  });
  it('間距 λ/2 轉到哪都沒有柵瓣；正前方拉到 1λ，左右各多一瓣一樣大的', () => {
    for (let aim = -AIM_MAX; aim <= AIM_MAX; aim += 5) expect(ghost(row({ aim }))).toBeNull();
    expect(measure(row({ gap: 1 })).beams).toBe(3);
    expect(measure(row()).beams).toBe(1);
  });
});

describe('題目', () => {
  it('一根天線喊不到山屋；朝正南的那一排也不行', () => {
    expect(BARE_DB).toBeLessThan(-3);
    expect(judge(row({ n: 1 })).heard).toBe(false);
    expect(judge(row()).heard).toBe(false);
  });
  it('對準就聽得到，但帳篷會被吵醒', () => {
    const v = judge(row({ aim: hut }));
    expect(v.heard).toBe(true);
    expect(v.hushed).toBe(false);
  });
  it('四種做法都走得通，而且只動一樣', () => {
    const found = new Set<Trick>();
    const both = (r: Row) => {
      const v = judge(r);
      if (v.heard && v.hushed) found.add(trickOf(r));
    };
    for (let aim = hut - 8; aim <= hut + 8; aim += 0.25) both(row({ aim }));
    for (const n of COUNTS) both(row({ aim: hut, n }));
    for (let gap = GAP.min; gap <= GAP.max; gap += 0.02) both(row({ aim: hut, gap }));
    for (const n of COUNTS) for (let aim = hut - 4; aim <= hut + 4; aim += 0.5) both(row({ aim, n, soft: true }));
    expect([...found].sort()).toEqual(Object.keys(TRICKS).sort());
  });
});
