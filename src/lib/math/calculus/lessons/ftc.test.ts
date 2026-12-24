import { describe, expect, it } from 'vitest';
import { CAP, DT, FLOW, FLOW_EXAM, LEVEL_EXAM, Tank, score, slip, type Exam } from './ftc';
import { PAIRS, swept } from './ftc-area';
import { rigOf, yOf } from './ftc.draw';
import { idle, warm } from './ftc.mount';

/** 用一個會回答「手在哪」的人把整題跑完 */
function paper(e: Exam, hand: (i: number, tank: Tank) => number): Tank {
  const tank = new Tank(e.start);
  while (tank.time < e.seconds) tank[e.driver](hand(tank.f.length, tank));
  return tank;
}
const sit = (e: Exam, hand: (i: number, tank: Tank) => number): number => score(paper(e, hand), e);
/** 反應慢 late 秒的人看到的東西 */
const seen = (list: number[], i: number, late: number) => list[Math.max(i - Math.round(late / DT), 0)];

describe('不管抓哪一個，兩條線永遠互為微分和積分', () => {
  const wild = (use: (t: Tank, i: number) => void) => {
    const tank = new Tank(2);
    for (let i = 0; i < 1500; i++) use(tank, i);
    return tank;
  };
  const both: [string, Tank][] = [
    ['抓水龍頭', wild((t, i) => t.valve(3 * Math.sin(i * 0.013) + 2 * Math.sin(i * 0.05)))],
    ['抓鴨子', wild((t, i) => t.duck(3 + 5 * Math.sin(i * 0.021)))],
  ];
  it.each(both)('%s：水位的斜率就是水龍頭開多大', (_, t) => {
    t.f.forEach((f, i) => expect((t.F[i + 1] - t.F[i]) / DT).toBeCloseTo(f, 8));
  });
  it.each(both)('%s：塗掉的面積加起來，就是水位的變化', (_, t) => {
    expect(t.f.reduce((a, f) => a + f * DT, 0)).toBeCloseTo(t.level - t.F[0], 8);
  });
  it.each(both)('%s：不會滿出來、不會變負的，水龍頭也不會開過頭', (_, t) => {
    expect(Math.min(...t.F)).toBeGreaterThanOrEqual(-1e-9);
    expect(Math.max(...t.F)).toBeLessThanOrEqual(CAP + 1e-9);
    expect(Math.max(...t.f.map(Math.abs))).toBeLessThanOrEqual(FLOW + 1e-9);
  });
  it('關掉水龍頭，鴨子停在原地', () => {
    const t = new Tank(1);
    for (let i = 0; i < 90; i++) t.valve(1);
    const level = t.level;
    for (let i = 0; i < 300; i++) t.valve(0);
    expect(level).toBeCloseTo(2.5, 8);
    expect(t.level).toBe(level);
  });
  it('鴨子停在手上不動，水龍頭就自己關到 0', () => {
    const t = new Tank(1);
    for (let i = 0; i < 240; i++) t.duck(4);
    expect(t.level).toBeCloseTo(4, 3);
    expect(t.flow).toBeCloseTo(0, 3);
  });
  it('打開頁面、回到「隨便玩」的時候，水龍頭是開著的：點公式才有東西亮', () => {
    expect(Math.abs(warm().flow)).toBeGreaterThan(0.4);
    expect(warm().time).toBeGreaterThan(5);
  });
  it('沒人碰的時候自己演十分鐘，不會乾；不管哪一刻接手，往上推到底都順順漲兩秒以上', () => {
    const t = warm();
    const from = t.f.length;
    while (t.time < 600) t.valve(idle(t.time));
    expect(Math.min(...t.F.slice(from))).toBeGreaterThan(0.5);
    // 手推到底要 0.2 秒左右，這段也在漲。水龍頭從手上掉下來之前，都算順順漲
    let shortest = Infinity;
    for (let i = from; i < t.f.length; i += 20) {
      const mine = new Tank(t.F[i + 1]);
      let hand = t.f[i];
      let full = 0;
      while (mine.flow >= hand - 1e-9 || full === 0) {
        hand = Math.min(hand + 8 * DT, FLOW);
        mine.valve(hand);
        if (hand === FLOW) full += DT;
      }
      shortest = Math.min(shortest, full);
    }
    expect(shortest).toBeGreaterThan(2);
  });
});

describe('畫面上兩塊藍色真的一樣大', () => {
  it.each([[1280, 672, 371], [1920, 1000, 420], [390, 470, 0], [320, 470, 0]])('%d×%d', (w, h, covered) => {
    const r = rigOf(w, h, covered);
    const tank = new Tank(1);
    for (let i = 0; i < 120; i++) tank.valve(1.3 * Math.sin(i / 40));
    const blue = tank.f.reduce((a, f) => a + f * r.unit * DT * r.second, 0);
    const water = (tank.level - 1) * r.unit * r.glass;
    expect(blue).toBeCloseTo(water, 4);
    // 東西都放得下
    expect(r.unit).toBeGreaterThan(24);
    expect(r.right - r.pen).toBeGreaterThan(r.second * 1.05);
    expect(r.tank + r.second / 2).toBeLessThan(w);
  });
});

describe('字和筆有自己的地方，曲線到不了', () => {
  it.each([[390, 472], [390, 400], [320, 400], [375, 400]])('手機 %d×%d', (w, h) => {
    const r = rigOf(w, h, 0);
    // 16px 的字寫在 11.5±9，下面那行寫在兩張紙中間
    expect(yOf.flow(r, FLOW)).toBeGreaterThan(20.5 + 11);
    const second = yOf.flow(r, -FLOW) + 22;
    expect(yOf.level(r, CAP) - 6.6).toBeGreaterThan(second + 9);
    expect(yOf.flow(r, -FLOW) + 11).toBeLessThan(second - 9);
    // 紙底下留一行字和按鈕：按鈕佔到 54，字佔 22
    expect(h - r.floor - 11).toBeGreaterThanOrEqual(54 + 22);
  });
});

describe('批改', () => {
  /** 各種做錯的人 */
  const hands: ((e: Exam) => (i: number) => number)[] = [
    () => () => 0,
    () => () => 6,
    () => (i) => 1.6 * Math.sin(i * 0.02),
    () => (i) => 3 + 2.5 * Math.sin(i * 0.03),
    (e) => (i) => e.F[i] / 2 - 1,
    (e) => (i) => e.f[Math.max(i - 90, 0)],
    (e) => (i) => 1.45 * e.f[i],
    (e) => (i) => 0.4 * e.f[i],
    (e) => (i) => 3 + e.f[i],
    (e) => (i) => 0.5 * e.F[i] + 1,
  ];
  const cases = [LEVEL_EXAM, FLOW_EXAM].flatMap((e) => hands.map((h, i) => [e.driver, i, e, paper(e, h(e))] as const));
  it.each(cases)('%s 第 %d 種錯法：說的方向是對的，圈的地方在考卷裡', (_, __, e, tank) => {
    const { i, text } = slip(tank, e);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(e.f.length);
    const near = (list: number[]) => list.slice(Math.max(i - 27, 0), i + 28).reduce((a, v, _k, all) => a + v / all.length, 0);
    const [mine, right] = [near(tank.f), near(e.f)];
    if (/要開/.test(text)) expect(mine).toBeLessThan(right);
    if (/要放|放水/.test(text)) expect(mine).toBeGreaterThan(right);
    if (/太大|慢慢往上/.test(text)) expect(mine).toBeGreaterThan(right);
    if (/太快.*往下|放太快/.test(text)) expect(mine).toBeLessThan(right);
    if (/要關/.test(text)) expect(Math.abs(right)).toBeLessThan(0.3);
    // 320px 的手機一行放得下 19 個字
    expect(text.length).toBeLessThanOrEqual(18);
  });
  it('考水龍頭：前面少開、後面都對，圈的是前面少開的地方，不是後面一直差著的平路', () => {
    const tank = paper(LEVEL_EXAM, (i) => (i * DT < 3.2 ? 0.45 * LEVEL_EXAM.f[i] : LEVEL_EXAM.f[i]));
    const { i, text } = slip(tank, LEVEL_EXAM);
    expect(i * DT).toBeLessThan(3.6);
    expect(text).toContain('開大');
  });
});

describe('兩題考試：懂的人過，不懂的人不過', () => {
  it('考水龍頭：反應慢 0.4 秒、看得懂坡度的人會過', () => {
    const off = sit(LEVEL_EXAM, (i, t) => seen(LEVEL_EXAM.f, i, 0.4) + 0.9 * (seen(LEVEL_EXAM.F, i, 0.4) - seen(t.F, i, 0.4)));
    expect(off).toBeLessThan(LEVEL_EXAM.pass);
  });
  it('考水龍頭：把手照著「路多高」擺，怎麼擺都不過', () => {
    for (const k of [1, 1.5, 2, 3]) for (const mid of [1, 2, 3]) expect(sit(LEVEL_EXAM, (i) => (LEVEL_EXAM.F[i] - mid) / k)).toBeGreaterThan(LEVEL_EXAM.pass * 2);
  });
  it('考鴨子：反應慢 0.4 秒、速度抓不準兩成的人會過', () => {
    for (const q of [0.8, 1, 1.25]) {
      let hand = FLOW_EXAM.start;
      expect(sit(FLOW_EXAM, (i) => (hand += seen(FLOW_EXAM.f, i, 0.4) * DT * q))).toBeLessThan(FLOW_EXAM.pass);
    }
  });
  it('考鴨子：鴨子照著水龍頭的形狀擺，不過；不動也不過', () => {
    for (const k of [0.6, 1, 1.5, 2]) expect(sit(FLOW_EXAM, (i) => 3 + FLOW_EXAM.f[i] * k)).toBeGreaterThan(FLOW_EXAM.pass * 1.5);
    expect(sit(FLOW_EXAM, () => FLOW_EXAM.start)).toBeGreaterThan(FLOW_EXAM.pass * 1.4);
    expect(sit(LEVEL_EXAM, () => 0)).toBeGreaterThan(LEVEL_EXAM.pass * 2);
  });
});

describe('量兩次水位', () => {
  it.each(PAIRS.map((p) => [p.tex, p] as const))('%s：F 的斜率真的是 f', (_, p) => {
    for (let i = 1; i < 20; i++) {
      const x = p.x[0] + ((p.x[1] - p.x[0]) * i) / 20;
      expect((p.F(x + 1e-4) - p.F(x - 1e-4)) / 2e-4).toBeCloseTo(p.f(x), 5);
    }
  });
  it.each(PAIRS.map((p) => [p.tex, p] as const))('%s：減一次，和剪四千張色紙一樣', (_, p) => {
    const n = 4000;
    const w = (p.b - p.a) / n;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += p.f(p.a + (i + 0.5) * w) * w;
    expect(swept(p, p.a, p.b)).toBeCloseTo(sum, 5);
    expect(swept(p, p.b, p.a)).toBeCloseTo(-sum, 5);
  });
  it('旁白裡寫死的答案', () => {
    const [square, cubic, sine] = PAIRS;
    expect(swept(square, 0, 2)).toBeCloseTo(8 / 3, 12);
    expect(swept(cubic, -1, 1)).toBeCloseTo(0, 12);
    expect(swept(sine, 0, Math.PI)).toBeCloseTo(2, 12);
    expect(swept(sine, 0, 2 * Math.PI)).toBeCloseTo(0, 12);
  });
});
