import { describe, expect, it } from 'vitest';
import { CAP, DT, FLOW, FLOW_EXAM, LEVEL_EXAM, Tank, score, type Exam } from './ftc';
import { PAIRS, swept } from './ftc-area';
import { rigOf } from './ftc.draw';
import { idle } from './ftc.mount';

/** 用一個會回答「手在哪」的人把整題跑完 */
function sit(e: Exam, hand: (i: number, tank: Tank) => number): number {
  const tank = new Tank(e.start);
  while (tank.time < e.seconds) tank[e.driver](hand(tank.f.length, tank));
  return score(tank, e);
}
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
  it('沒人碰的時候，自己演十分鐘也不會滿、不會乾', () => {
    const t = new Tank(2.4);
    for (let i = 0; i < 600 / DT; i++) t.valve(idle(i * DT));
    expect(Math.min(...t.F)).toBeGreaterThan(0.6);
    expect(Math.max(...t.F)).toBeLessThan(CAP - 0.6);
  });
});

describe('畫面上兩塊藍色真的一樣大', () => {
  it.each([[1280, 672, 371], [1920, 1000, 420], [390, 470, 0], [320, 470, 0]])('%d×%d', (w, h, covered) => {
    const r = rigOf(w, h, covered);
    const tank = new Tank(1);
    for (let i = 0; i < 120; i++) tank.valve(1.3 * Math.sin(i / 40));
    const paper = tank.f.reduce((a, f) => a + f * r.unit * DT * r.second, 0);
    const glass = (tank.level - 1) * r.unit * r.second;
    expect(paper).toBeCloseTo(glass, 4);
    // 東西都放得下
    expect(r.unit).toBeGreaterThan(24);
    expect(r.right - r.pen).toBeGreaterThan(r.second * 1.05);
    expect(r.tank + r.second / 2).toBeLessThan(w);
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
