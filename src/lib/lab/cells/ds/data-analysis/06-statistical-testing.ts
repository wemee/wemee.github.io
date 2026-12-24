import { clamp, ease, lerp } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { INK } from '@/lib/lab/colors';
import { chase } from '@/lib/kit';
import { actor, LIT, pack, paint, place, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { axes, MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { PEOPLE, type Passenger } from '@/lib/lab/titanic';
import { mt19937 } from '@/lib/lab/torch';

/** df.sample(n, random_state=seed)：照 numpy 舊版亂數的洗牌法，抽到的人和 pandas 一樣 */
export function sample(n: number, seed: number): Passenger[] {
  const next = mt19937(seed);
  const order = PEOPLE.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const mask = 2 ** (32 - Math.clz32(i)) - 1;
    let j: number;
    do j = (next() & mask) >>> 0;
    while (j > i);
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.slice(0, n).map((i) => PEOPLE[i]);
}

/** stats.chi2_contingency(pd.crosstab(sex, survived))，2×2 的表預設有 Yates 修正 */
export function chi2(people: Passenger[]): { chi2: number; p: number } {
  const cell = (sex: string, alive: boolean) => people.filter((p) => p.sex === sex && p.alive === alive).length;
  const [a, b, c, d] = [cell('female', false), cell('female', true), cell('male', false), cell('male', true)];
  const n = a + b + c + d;
  // 有一整列或一整欄是空的，crosstab 就不會有那一格，沒有東西可以比
  if (!(a + b) || !(c + d) || !(a + c) || !(b + d)) return { chi2: 0, p: 1 };
  let sum = 0;
  for (const [seen, row, col] of [[a, a + b, a + c], [b, a + b, b + d], [c, c + d, a + c], [d, c + d, b + d]]) {
    const want = (row * col) / n;
    const gap = Math.abs(seen - want);
    sum += (gap - Math.min(0.5, gap)) ** 2 / want;
  }
  return { chi2: sum, p: erfc(Math.sqrt(sum / 2)) };
}

/** 自由度 1 的卡方，尾巴的面積就是 erfc(√(x/2))。連分數算到底，p 小到 1e-58 也還準 */
export function erfc(x: number): number {
  if (x < 2) {
    let term = x;
    let sum = x;
    for (let k = 1; k < 60; k++) {
      term *= (-x * x) / k;
      sum += term / (2 * k + 1);
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * sum;
  }
  let f = x;
  for (let k = 80; k > 0; k--) f = x + k / 2 / f;
  return Math.exp(-x * x) / Math.sqrt(Math.PI) / f;
}

/** 女性生還率減男性生還率。label 是每個人手上那張牌 */
export function gap(people: Passenger[], label: ArrayLike<number>): number {
  const sum = { female: 0, male: 0 };
  const n = { female: 0, male: 0 };
  people.forEach((p, i) => ((n[p.sex] += 1), (sum[p.sex] += label[i])));
  return sum.female / n.female - sum.male / n.male;
}

const SURVIVED = PEOPLE.map((p) => Number(p.alive));

/** random_state 從 0 換到 30，有幾批人的 p 超過 0.05。160 人以上一批都沒有。測試會重算 */
export const MISSED: Record<number, number> = { 10: 31, 20: 13, 40: 4, 80: 0 };

interface Flight {
  from: Actor;
  to: Actor;
  /** 晚多久出發 */
  wait: number;
}
export interface View {
  people: Passenger[];
  actors: Actor[];
  /** 每個人手上的牌，順序同 people */
  label: number[];
  real: number;
  test: { chi2: number; p: number };
  /** 每一輪發完，男女差多少 */
  pile: number[];
  range: [number, number];
  grid: { from: number; width: number };
  tallest: number;
  flights: Flight[];
  time: number;
}

const FLY = 0.62;
const split = (w: number, h: number) => {
  const wide = w >= 640;
  // 圖的右邊留 6px，最後一個刻度的數字才印得完
  return wide
    ? { wide, crowd: [0, 46, w * 0.43, h - 46], plot: [w * 0.47, 0, w * 0.53 - 6, h] }
    : { wide, crowd: [0, 24, w, h * 0.4 - 24], plot: [16, h * 0.4 + 8, w - 22, h * 0.6 - 8] };
};

export function arrange(v: View, w: number, h: number) {
  const { crowd: [x, y, cw, ch], wide } = split(w, h);
  const sides = (['female', 'male'] as const).map((s) => v.actors.filter((a) => a.p.sex === s));
  const gap = wide ? 22 : 16;
  const least = wide ? 84 : 60;
  const share = clamp(sides[0].length / v.actors.length, least / cw, 1 - least / cw);
  const widths = [(cw - gap) * share, (cw - gap) * (1 - share)];
  // 兩邊的人要一樣大
  const size = Math.min(...sides.map((s, k) => pack(s.length, widths[k], ch, wide ? 104 : 40).size));
  sides.forEach((s, k) => {
    const cols = Math.max(1, Math.floor(widths[k] / (size * 0.62) + 1e-6));
    const rows = Math.ceil(s.length / cols);
    const full = rows > 1;
    place(s, { rows, cols, size, width: full ? widths[k] : cols * size * 0.62, height: rows * size }, x + (k ? widths[0] + gap : 0), y, 'down');
  });
}

/**
 * 直方圖的格子。差距只會落在一階一階的值上（換一張牌子就跳一階），
 * 格寬取階距的整數倍，山才不會忽高忽低
 */
export function grid(people: Passenger[], label: ArrayLike<number>, span: number) {
  const women = people.filter((p) => p.sex === 'female').length;
  const men = people.length - women;
  const step = 1 / women + 1 / men;
  const width = step * Math.max(1, Math.round(span / 60 / step));
  return { from: -Array.from(label).reduce((a, b) => a + b, 0) / men - width / 2, width };
}
/** 每一格疊了幾輪：第幾格 → 輪數 */
export function histogram(pile: number[], { from, width }: { from: number; width: number }): Map<number, number> {
  const bins = new Map<number, number>();
  for (const g of pile) {
    const k = Math.floor((g - from) / width + 1e-6);
    bins.set(k, (bins.get(k) ?? 0) + 1);
  }
  return bins;
}
/** 橫軸從哪到哪。人少的時候差距可以到 ±1，兩端再多留一點，站在 ±1 的長條才畫得完 */
export const reach = (n: number): [number, number] => (n <= 80 ? [-1.1, 1.1] : [-0.4, 0.7]);
/** 橫軸的刻度：0.2 或 0.5 一格，印一位小數就是真正的位置。交給 ticks 自己挑，窄的圖會挑到 0.25 */
export function marks([a, b]: [number, number]): number[] {
  const per = b - a > 1.5 ? 2 : 5;
  const out = [];
  for (let k = Math.ceil(a * per - 1e-9); k <= b * per + 1e-9; k++) out.push(k / per);
  return out;
}
/** 1.2e-58 → 1.2 × 10⁻⁵⁸。0.0528 印三位：印成 0.05 就看不出它有沒有過門檻 */
export const science = (p: number) =>
  p >= 0.01 ? p.toFixed(p < 0.1 ? 3 : 2) : p.toExponential(1).replace(/e-(\d+)/, (_, n: string) => ` × 10⁻${[...n].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(d)]).join('')}`);

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, crowd: [cx], plot } = split(w, h);
  paint(ctx, v.actors);

  // 飛在路上的牌
  ctx.fillStyle = LIT;
  ctx.beginPath();
  for (const { from, to, wait } of v.flights) {
    const t = ease.inOutCubic(clamp((v.time - wait) / FLY, 0, 1));
    if (t <= 0 || t >= 1) continue;
    const x = lerp(from.x, to.x, t);
    const y = lerp(from.y - from.h / 2, to.y - to.h / 2, t) - Math.sin(t * Math.PI) * (18 + Math.abs(from.x - to.x) * 0.12);
    const s = Math.max(1.6, from.h * 0.13);
    ctx.moveTo(x + s, y);
    ctx.arc(x, y, s, 0, Math.PI * 2);
  }
  ctx.fill();

  // 兩群人現在的生還率
  const rates = (['female', 'male'] as const).map((s) => {
    const mine = v.label.filter((_, i) => v.people[i].sex === s);
    return mine.reduce((a, b) => a + b, 0) / mine.length;
  });
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  (['female', 'male'] as const).forEach((s, k) => {
    const first = v.actors.filter((a) => a.p.sex === s).reduce((m, a) => Math.min(m, a.to.x - a.to.h * 0.34), Infinity);
    const x = Number.isFinite(first) ? first : cx;
    ctx.font = `700 ${wide ? 26 : 19}px ${MONO}`;
    ctx.fillStyle = INK.white;
    const text = Number.isFinite(rates[k]) ? rates[k].toFixed(2) : 'NaN';
    ctx.fillText(text, x, wide ? 28 : 15);
    const tw = ctx.measureText(text).width;
    ctx.font = `${wide ? 14 : 13}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(k ? '男' : '女', x + tw + 7, wide ? 27 : 14);
  });

  // 運氣堆出來的山，和真的那條線
  const [px, py, pw, ph] = plot;
  const head = wide ? 72 : 52;
  const ax = axes(ctx, { box: [px, py + head, pw, ph - head], x: v.range, y: [0, 1], xticks: marks(v.range), yticks: false, size: wide ? 13 : 12, xlabel: '女性生還率 − 男性生還率' });
  const [ix, iy, iw, ih] = ax.inner;
  const unit = (ih - 6) / Math.max(v.tallest, 1);
  const wideBar = ax.px(v.grid.width) - ax.px(0);
  ctx.fillStyle = INK.blue;
  for (const [k, n] of histogram(v.pile, v.grid)) {
    // 只看 10 個人時一格很寬，站在 ±1 的那根會超出圖：裁掉超出去的，不能整根不畫
    const from = ax.px(v.grid.from + k * v.grid.width);
    const x = Math.max(from, ix) + 0.5;
    const wd = Math.min(from + wideBar, ix + iw) - x - 0.5;
    if (wd <= 0) continue;
    // 不多的時候看得到一輪一塊
    if (unit > 5) for (let i = 0; i < n; i++) ctx.fillRect(x, iy + ih - (i + 1) * unit + 1, wd, unit - 1);
    else ctx.fillRect(x, iy + ih - n * unit, wd, n * unit);
  }
  // 左上角記運氣，線頂上寫真的那一次
  ctx.font = `${wide ? 14 : 13}px ${SANS}`;
  ctx.fillStyle = INK.blue;
  const as = v.pile.filter((g) => Math.abs(g) >= Math.abs(v.real) - 1e-9).length;
  const luck = v.pile.length ? [`純靠運氣，發了 ${v.pile.length} 輪`, `差得一樣多的有 ${as} 輪`] : ['純靠運氣，還沒發過'];
  const lx = wide ? px : 0;
  luck.forEach((s, k) => ctx.fillText(s, lx, py + (wide ? 18 : 13) + k * (wide ? 20 : 17)));
  const taken = lx + Math.max(...luck.map((s) => ctx.measureText(s).width)) + 14;
  if (Number.isFinite(v.real)) {
    const x = ax.px(v.real);
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, iy - 8);
    ctx.lineTo(x, iy + ih);
    ctx.stroke();
    const text = `真的差 ${v.real.toFixed(2).replace('-', '−')}`;
    ctx.font = `900 ${wide ? 28 : 19}px ${SANS}`;
    ctx.fillStyle = INK.white;
    const tw = ctx.measureText(text).width;
    const at = clamp(x - tw / 2, taken, w - tw);
    ctx.fillText(text, at, py + (wide ? 28 : 18));
    ctx.font = `${wide ? 15 : 13}px ${MONO}`;
    ctx.fillStyle = INK.dim;
    const p = `p = ${science(v.test.p)}`;
    ctx.fillText(p, Math.min(at, w - ctx.measureText(p).width), py + (wide ? 51 : 37));
  }
}

export default defineCell({
  ask: '差這麼多，會不會只是剛好？',
  invite: '點一下 `range` 裡的 0：把活與死的牌子全收回來，重發一輪。',
  code: `
    df = df.sample([[n]], random_state=[[seed]])
    table = pd.crosstab(df["sex"], df["survived"])
    chi2, p, dof, _ = stats.chi2_contingency(table)
    print(f"\\nchi2 = {chi2:.1f},  p = {p:.2e}")
    for _ in range([[times]]):
        fake = rng.permutation(df["survived"])  # 牌子收回來，洗一洗，重發
  `,
  params: {
    n: num(891, { values: [10, 20, 40, 80, 160, 320, 891], label: '只看幾個人的資料' }),
    seed: num(0, { min: 0, max: 30, label: '換一批人' }),
    times: num(0, { values: [0, 1, 10, 100, 1000], label: '牌子重發幾輪' }),
  },
  height: 380,
  demo: [
    { set: 'times', to: 1, ms: 400, hold: 1700 },
    { set: 'times', to: 1000, ms: 1200, hold: 2600 },
  ],
  note: '抽到哪些人和 pandas 一樣，卡方與 p 值和 scipy 一樣；重發牌子用的是瀏覽器的亂數，每次不同。點人群可以多發一輪。',
  leaves: '差距是真的。那給你一個沒見過的人，猜得出他活不活得下來嗎？',

  run(out) {
    steady(out);
    const rng = createRng();
    const all = PEOPLE.map(actor);
    const view: View = { people: PEOPLE, actors: all, label: [], real: 0, test: { chi2: 0, p: 1 }, pile: [], range: reach(PEOPLE.length), grid: grid(PEOPLE, SURVIVED, 1.1), tallest: 6, flights: [], time: 0 };
    let truth: number[] = [];
    let goal = 0;
    let since = 0;
    let size = '';
    const lay = () => {
      const now = `${stage.width}x${stage.height}`;
      if (now === size) return;
      size = now;
      arrange(view, stage.width, stage.height);
    };
    const stage = out.canvas({ height: out.thumb ? 410 : [300, 420], label: '重發牌子' }, (ctx, w, h) => {
      lay();
      // 沒被抽到的人淡出去
      paint(ctx, all.filter((a) => a.stay === 0));
      draw(ctx, w, h, view);
    });

    const shuffle = () => {
      const next = rng.shuffle(truth);
      view.pile.push(gap(view.people, next));
      return next;
    };
    const settled = () => {
      view.flights = [];
      view.actors.forEach((a, i) => (a.glow = view.label[i]));
    };
    /** 發一輪，看得到牌子一張一張飛過去 */
    const deal = () => {
      settled();
      const old = view.label;
      view.label = shuffle();
      if (out.reduced || out.thumb) return settled();
      const from = view.actors.filter((_, i) => old[i]);
      const to = rng.shuffle(view.actors.filter((_, i) => view.label[i]));
      view.time = 0;
      view.flights = to.map((a, k) => ({ from: from[k], to: a, wait: rng.next() * 0.35 }));
      view.actors.forEach((a) => (a.glow = 0));
    };

    out.loop((dt) => {
      lay();
      const k = out.reduced ? 1e3 : 7;
      view.time += dt;
      for (const f of view.flights) if (view.time - f.wait > FLY * 0.8) f.to.glow = 1;
      if (view.flights.length && view.time > FLY + 0.4) settled();
      const left = goal - view.pile.length;
      if (left > 0 && !view.flights.length) {
        if (left === 1) deal();
        else {
          // 一開始一輪一輪來，越發越快
          const batch = out.reduced || out.thumb ? left : Math.min(left, 1 + Math.floor(view.pile.length / 22));
          let last = view.label;
          for (let i = 0; i < batch; i++) last = shuffle();
          if ((since += dt) > 0.09 || batch === left) {
            since = 0;
            view.label = last;
            settled();
          }
        }
        report();
      }
      const wide = reach(view.people.length);
      view.range = [chase(view.range[0], wide[0], k, dt, 0.002), chase(view.range[1], wide[1], k, dt, 0.002)];
      const top = Math.max(6, ...histogram(view.pile, view.grid).values()) * 1.12;
      view.tallest = chase(view.tallest, top, k, dt, 0.05);
      const there = view.range[0] === wide[0] && view.range[1] === wide[1] && view.tallest === top;
      if (!walk(all, dt, out.reduced) && there && view.pile.length >= goal && !view.flights.length) return false;
    });
    stage.tap(() => {
      goal = view.pile.length + 1;
      out.say(null);
    });

    const report = () => {
      const { pile, real, people, test } = view;
      const n = people.length;
      const p = science(test.p);
      const most = Math.max(...pile.map(Math.abs));
      const lucky = pile.filter((g) => Math.abs(g) >= Math.abs(real) - 1e-9).length;
      stage.label = `${n} 個人，男女生還率真的差 ${real.toFixed(2)}，卡方檢定 p = ${p}。重發了 ${pile.length} 輪牌子`;
      if (!pile.length) out.say(null);
      else if (pile.length < 10) {
        const last = pile.at(-1)!;
        out.say(`重發一輪，男女只差 ${Math.abs(last).toFixed(2)}。${Math.abs(last) < Math.abs(real) ? `真的那一次差 ${real.toFixed(2)}。` : '這麼少人，運氣就辦得到。'}多發幾輪看看。`);
      } else if (pile.length < goal) return;
      else if (Math.abs(real) < 1e-9) out.say(`這 ${n} 個人裡，男女剛好一樣。換個 \`random_state\`，換一批人看看。`);
      else if (n >= 160 && !lucky) out.say(`發了 ${pile.length} 輪，運氣最多差到 ${most.toFixed(2)}，碰不到真的 ${real.toFixed(2)}。這不是剛好。`);
      else if (test.p > 0.05) {
        const share = lucky / pile.length;
        // 卡方有連續性修正，p 比重發牌子大。93 批裡有 10 批，兩個答案剛好在 0.05 的兩邊
        if (share >= 0.05) out.say(`只看 ${n} 個人，光靠運氣就有 ${Math.round(share * 100)}% 差這麼多。不能說沒差，只能說人太少。`);
        else if (pile.length >= 1000) out.say(`卡方說 p = ${p}，重發說 ${(share * 100).toFixed(1)}%，剛好在 0.05 兩邊。人太少，還不能下結論。`);
        else out.say(`才發 ${pile.length} 輪，碰到 ${lucky} 次。多發一點：卡方說 p = ${p}，靠運氣碰得到。`);
      } else if (n >= 80) out.say(`${n} 個人就夠了，換哪一批都看得出來。差得一樣多的，${pile.length} 輪裡${lucky ? `只有 ${lucky} 輪` : '一次也沒有'}。`);
      else out.say(`只看 ${n} 個人，這批看得出來。31 批裡有 ${MISSED[n]} 批看不出來，換 \`random_state\` 找找看。`);
    };

    return ({ n, seed, times }, changed) => {
      if (changed.includes('n') || changed.includes('seed') || !view.pile.length) {
        view.people = sample(n, seed);
        view.actors = view.people.map((p) => all[p.i]);
        const chosen = new Set(view.actors);
        for (const a of all) a.stay = chosen.has(a) ? 1 : 0;
        truth = view.people.map((p) => Number(p.alive));
        view.label = truth;
        view.real = gap(view.people, truth);
        view.test = chi2(view.people);
        view.pile = [];
        const [a, b] = reach(n);
        view.grid = grid(view.people, truth, b - a);
        settled();
        size = '';
      }
      // 往回拖就重發：少的那幾輪不能從一千輪裡挑。一樣多也重發，不然點了 1 卻沒有發牌
      if (times <= view.pile.length) {
        view.pile = [];
        view.label = truth;
        settled();
      }
      goal = times;
      report();
    };
  },
});
