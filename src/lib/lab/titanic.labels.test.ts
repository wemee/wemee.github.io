/**
 * 八張圖上的字：不出界、不互相疊、不被線劃過，刻度寫的數字就是它的位置。每一格都把可以拖的地方拖過一輪，在幾種螢幕寬度各看一次。
 * 這裡沒有真的字型，字寬用等寬 0.6、中文 1、黑體數字 0.6 估，寧可估寬一點。
 */
import { expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { actor, type Actor } from './crowd';
import type { Ctx } from './plot';
import { PEOPLE, rate, type Passenger } from './titanic';
import * as c1 from './cells/ds/data-analysis/01-workflow';
import * as c2 from './cells/ds/data-analysis/02-data-cleaning';
import * as c3 from './cells/ds/data-analysis/03-eda';
import * as c4 from './cells/ds/data-analysis/04-visualization';
import * as c5 from './cells/ds/data-analysis/05-feature-engineering';
import * as c6 from './cells/ds/data-analysis/06-statistical-testing';
import * as c7 from './cells/ds/data-analysis/07-analysis-to-model';
import * as c8 from './cells/ds/data-analysis/08-project';

type Rect = { x0: number; y0: number; x1: number; y1: number };

/** 假的畫布：不畫，只記下每個字和每條粗線在哪裡 */
function recorder() {
  /** x、y 是 fillText 收到的那個點，刻度就對著它 */
  const words: (Rect & { s: string; x: number; y: number })[] = [];
  const lines: Rect[] = [];
  let path: Rect[] = [];
  let pen = { x: 0, y: 0 };
  const saved: Record<string, unknown>[] = [];
  const size = () => Number(/([\d.]+)px/.exec(ctx.font)![1]);
  const width = (s: string) => [...s].reduce((n, ch) => n + (ch > '\u2e7f' ? 1 : 0.6), 0) * size();
  const state: Record<string, unknown> = { font: '12px mono', textAlign: 'left', textBaseline: 'alphabetic', lineWidth: 1, frame: null };
  const ctx: any = new Proxy({ ...state } as Record<string, any>, {
    get(t, k: string) {
      if (k in t) return t[k];
      return () => {};
    },
  });
  Object.assign(ctx, {
    save: () => saved.push(Object.fromEntries(Object.keys(state).map((k) => [k, ctx[k]]))),
    restore: () => Object.assign(ctx, saved.pop()),
    measureText: (s: string) => ({ width: width(s) }),
    beginPath: () => (path = []),
    moveTo: (x: number, y: number) => (pen = { x, y }),
    lineTo: (x: number, y: number) => {
      path.push({ x0: Math.min(pen.x, x), y0: Math.min(pen.y, y), x1: Math.max(pen.x, x), y1: Math.max(pen.y, y) });
      pen = { x, y };
    },
    rect: (x: number, y: number, w: number, h: number) => path.push({ x0: x, y0: y, x1: x + w, y1: y + h }),
    clip: () => (ctx.frame = path[0]),
    // 只記水平和垂直的粗線：斜的那幾條旁邊沒有字
    stroke: () => {
      if (ctx.lineWidth < 2) return;
      const f: Rect = ctx.frame ?? { x0: -1e4, y0: -1e4, x1: 1e4, y1: 1e4 };
      for (const p of path.filter((p) => p.x0 === p.x1 || p.y0 === p.y1)) {
        const seen = { x0: Math.max(p.x0, f.x0), y0: Math.max(p.y0, f.y0), x1: Math.min(p.x1, f.x1), y1: Math.min(p.y1, f.y1) };
        if (seen.x0 <= seen.x1 && seen.y0 <= seen.y1) lines.push(seen);
      }
    },
    fillText: (s: string, x: number, y: number) => {
      if (ctx.globalAlpha === 0) return;
      const w = width(s);
      const h = size() * 0.8;
      const x0 = ctx.textAlign === 'center' ? x - w / 2 : ctx.textAlign === 'right' ? x - w : x;
      const y0 = ctx.textBaseline === 'middle' ? y - h / 2 : ctx.textBaseline === 'top' ? y : y - h;
      words.push({ s, x, y, x0, y0, x1: x0 + w, y1: y0 + h });
    },
  });
  return { ctx: ctx as Ctx, words, lines };
}

const hit = (a: Rect, b: Rect) => a.x0 < b.x1 - 0.5 && b.x0 < a.x1 - 0.5 && a.y0 < b.y1 - 0.5 && b.y0 < a.y1 - 0.5;

/** 畫一次，回傳看不清楚的地方 */
function trouble(w: number, h: number, paint: (ctx: Ctx) => void, ticks?: 'x' | 'y'): string[] {
  const { ctx, words, lines } = recorder();
  paint(ctx);
  const bad: string[] = ticks ? skewed(words, ticks) : [];
  words.forEach((a, i) => {
    if (a.x0 < -0.5 || a.x1 > w + 0.5 || a.y0 < -0.5 || a.y1 > h + 0.5) bad.push(`「${a.s}」出界`);
    for (const b of words.slice(i + 1)) if (hit(a, b)) bad.push(`「${a.s}」疊到「${b.s}」`);
    for (const l of lines) if (hit(a, l)) bad.push(`「${a.s}」被線劃過`);
  });
  return bad;
}

/**
 * 同一排（或同一欄）的刻度，數字差多少，位置就要差多少。
 * -0.25、0、0.25、0.5 印成 -0.3、0.0、0.3、0.5，在這裡就會對不起來
 */
function skewed(words: { s: string; x: number; y: number }[], along: 'x' | 'y'): string[] {
  const across = along === 'x' ? 'y' : 'x';
  const rows = new Map<string, { v: number; at: number }[]>();
  for (const w of words) {
    if (!/^−?\d\.\d+$/.test(w.s)) continue;
    const key = w[across].toFixed(2);
    rows.set(key, [...(rows.get(key) ?? []), { v: Number(w.s.replace('−', '-')), at: w[along] }]);
  }
  const bad: string[] = [];
  for (const row of rows.values()) {
    if (row.length < 3) continue;
    const [a, b] = [row[0], row.at(-1)!];
    for (const t of row) {
      const off = Math.abs(a.at + ((t.v - a.v) / (b.v - a.v)) * (b.at - a.at) - t.at);
      if (!(off < 0.5)) bad.push(`刻度 ${row.map((t) => t.v).join('、')} 的 ${t.v} 差了 ${off.toFixed(1)}px`);
    }
  }
  return bad;
}

/** 1280 的筆電、768 的平板、1024 的小筆電（旁邊有檔案）、390 和 360 的手機、模組頁的縮圖 */
const SCREENS = [[847, 400], [704, 420], [608, 330], [358, 290], [328, 290], [760, 410]] as const;
/** 只看字，人就不用畫了（here = 0），快很多 */
const crowd = PEOPLE.map((p) => ({ ...actor(p), here: 0 }));
const settle = (list: Actor[]) => list.forEach((a) => Object.assign(a, a.to));

function check(name: string, states: (w: number, h: number) => Iterable<[string, (ctx: Ctx) => void]>, ticks?: 'x' | 'y') {
  it(name, () => {
    const bad = new Set<string>();
    for (const [w, h] of SCREENS) for (const [state, paint] of states(w, h)) for (const t of trouble(w, h, paint, ticks)) bad.add(`${w}×${h} ${state}：${t}`);
    expect([...bad]).toEqual([]);
  });
}

check('01 猜多少，「你猜 N%」都讀得到', function* (w, h) {
  c1.stand(crowd, w, h, true);
  for (let g = 0; g <= 100; g++) for (const told of [0, 1]) yield [`猜 ${g}%`, (ctx) => c1.draw(ctx, w, h, { crowd, guess: g / 100, told, pick: null })];
});

check('02 刪不刪、補不補', function* (w, h) {
  for (const filled of [true, false]) {
    for (const dropped of [true, false]) {
      const groups = c2.twins(filled);
      const gone = new Set(dropped ? c2.duplicated(groups).map((p) => p.i) : []);
      const left = PEOPLE.filter((p) => !gone.has(p.i));
      const v: c2.View = { crowd, groups, filled, dropped, gone, shown: { rate: rate(left), rows: left.length }, lines: [], pick: null, hot: -1 };
      c2.arrange(v, w, h);
      yield [`補 ${filled} 刪 ${dropped}`, (ctx) => c2.draw(ctx, w, h, v)];
    }
  }
});

check('03 六張樞紐表', function* (w, h) {
  for (const index of Object.keys(c3.INDEX) as c3.Index[]) {
    for (const byClass of [true, false]) {
      const v: c3.View = { crowd, rooms: c3.pivot(index, byClass), boxes: [], head: { h: 0, stacked: false }, fresh: 1, hot: -1, pick: null };
      c3.arrange(v, w, h);
      yield [`${index} ${byClass ? '分艙等' : ''}`, (ctx) => c3.draw(ctx, w, h, v)];
    }
  }
});

check('04 y 軸拉到哪都一樣', function* (w, h) {
  for (const by of ['class', 'sex', 'embark_town'] as const) {
    const all = c4.bars(by);
    for (const low of [0, 0.1, 0.2, 0.3, 0.44]) for (const high of [0.6, 0.8, 1]) yield [`${by} ${low}～${high}`, (ctx) => void c4.draw(ctx, w, h, { crowd, by, bars: all, low, high, pick: null })];
  }
}, 'y');

check('05 把手停在哪都不壓到字', function* (w, h) {
  for (const parch of [true, false]) {
    const list = c5.islands(parch);
    const v: c5.View = { crowd, list, parch, lo: 1, hi: 11, bars: [0, 0], spots: [], shown: 0, pick: null };
    c5.arrange(v, w, h);
    for (const { size: lo } of list) {
      for (const { size: hi } of list) {
        yield [`parch ${parch} ${lo}～${hi}`, (ctx) => c5.draw(ctx, w, h, { ...v, lo, hi, bars: c5.edges(v, lo, hi), shown: c5.carve(parch, lo, hi).corr })];
      }
    }
  }
}, 'y');

check('06 人多人少，刻度和 p 值都印得完', function* (w, h) {
  const rng = createRng(3);
  const show = (n: number, seed: number, rounds: number): [string, (ctx: Ctx) => void] => {
    const people: Passenger[] = c6.sample(n, seed);
    const actors = people.map((p) => crowd[p.i]);
    const label = people.map((p) => Number(p.alive));
    const pile = Array.from({ length: rounds }, () => c6.gap(people, rng.shuffle(label)));
    const range = c6.reach(n);
    const v: c6.View = { people, actors, label, real: c6.gap(people, label), test: c6.chi2(people), pile, range, grid: c6.grid(people, label, range[1] - range[0]), tallest: 6, flights: [], time: 9 };
    c6.arrange(v, w, h);
    settle(actors);
    return [`${n} 人 seed ${seed} 發 ${rounds} 輪`, (ctx) => c6.draw(ctx, w, h, v)];
  };
  for (const n of [10, 20, 40, 80]) for (let seed = 0; seed < 31; seed++) yield show(n, seed, 0);
  for (const n of [10, 80, 160, 320, 891]) for (const rounds of [1, 100]) yield show(n, 0, rounds);
  yield show(10, 4, 1000);
}, 'x');

it('06 橫軸 0.2 一格；人少的時候 0.5 一格，−1 和 1 一定在，站在那裡的長條也畫得到', () => {
  expect(c6.marks(c6.reach(891))).toEqual([-0.4, -0.2, 0, 0.2, 0.4, 0.6]);
  expect(c6.marks(c6.reach(80))).toEqual([-1, -0.5, 0, 0.5, 1]);
  // 每一輪都要畫得到：長條的高度全部加起來，要和 300 輪疊成一根一樣高
  const rng = createRng(3);
  for (let seed = 0; seed < 31; seed++) {
    const people = c6.sample(10, seed);
    const label = people.map((p) => Number(p.alive));
    const range = c6.reach(10);
    const actors = people.map((p) => crowd[p.i]);
    const total = (pile: number[]) => {
      let sum = 0;
      const { ctx } = recorder();
      Object.assign(ctx, { fillRect: (...[, , , h]: number[]) => (sum += h) });
      const v: c6.View = { people, actors, label, real: 0, test: { chi2: 0, p: 1 }, pile, range, grid: c6.grid(people, label, range[1] - range[0]), tallest: 300, flights: [], time: 9 };
      c6.draw(ctx, 847, 400, v);
      return sum;
    };
    const pile = Array.from({ length: 300 }, () => c6.gap(people, rng.shuffle(label)));
    expect(total(pile), `random_state=${seed}`).toBeCloseTo(total(pile.map(() => 0)), 6);
  }
});

check('07 你是誰都放得下', function* (w, h) {
  for (const pclass of [1, 2, 3]) {
    for (const sex of [0, 1]) {
      for (const age of [0, 28, 80]) {
        for (const fare of [0, 8, 520]) {
          for (const family of [1, 4, 11]) {
            const x = [pclass, sex, age, fare, family];
            const v: c7.View = { crowd, x, at: c7.predict(x), steps: c7.steps(x), pick: null, hot: -1 };
            yield [x.join(), (ctx) => c7.draw(ctx, w, h, v)];
          }
        }
      }
    }
  }
});

check('08 31 種拿法，框和它的字都在', function* (w, h) {
  for (let k = 1; k < 32; k++) {
    const now = k.toString(2).padStart(5, '0');
    const v: c8.View = { crowd, now, shown: c8.score(now), ring: 1, pick: null };
    c8.arrange(v, w, h);
    settle(crowd);
    yield [now, (ctx) => c8.draw(ctx, w, h, v)];
  }
});
