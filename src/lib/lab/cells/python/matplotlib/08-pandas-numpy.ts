import { damp, ease } from '@/lib/kit';
import { TAB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { comma, frame, isHome, marks, sheet, thumbTall, type Frame } from '@/lib/lab/mpl';
import { PAPER, type Ctx } from '@/lib/lab/plot';
import data from './data.json';

export const NAMES = ['3C', 'Book', 'Food', 'Toy'] as const;
type Name = (typeof NAMES)[number];
export const AGGS = ['sum', 'mean', 'count', 'max'] as const;
export type Agg = (typeof AGGS)[number];

/** [第幾類, 金額] */
export const ORDERS = data.orders as [number, number][];
const PRICIEST = Math.max(...ORDERS.map(([, a]) => a));

/** orders[orders.amount >= low].groupby("category").amount.agg().sort_values(ascending=False) */
export function group(agg: Agg, low = 0) {
  const lists = NAMES.map((_, k) => ORDERS.filter(([c, a]) => c === k && a >= low).map(([, a]) => a));
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const f = { sum, mean: (xs: number[]) => sum(xs) / xs.length, count: (xs: number[]) => xs.length, max: (xs: number[]) => Math.max(...xs) }[agg];
  return NAMES.map((name, k) => ({ name, k, n: lists[k].length, value: lists[k].length ? f(lists[k]) : NaN }))
    .filter((g) => g.n) // 一筆都不剩的類別，groupby 裡就不會有
    .sort((a, b) => b.value - a.value);
}

/** 一筆訂單在紙上佔的位置。x、w 是第幾根長條，y、h 是佔框高的比例 */
interface Block {
  x: number;
  w: number;
  y: number;
  h: number;
}

/** 每筆訂單該站哪。四種算法都是同一疊積木：總和是疊起來，平均是疊起來再除以人數，筆數是每塊一樣厚，最大是全部站在地上 */
export function stack(agg: Agg, low: number, top: number): Block[] {
  const groups = group(agg, low);
  const at = new Map(groups.map((g, i) => [g.k, i]));
  const piled = NAMES.map(() => 0);
  return ORDERS.map(([k, a]) => {
    const i = at.get(k);
    if (i === undefined || a < low) {
      // 被篩掉的：原地變薄
      const y = i === undefined ? 0 : piled[k];
      return { x: i ?? k, w: 0.5, y, h: 0 };
    }
    const n = groups[i].n;
    const h = (agg === 'count' ? 1 : agg === 'mean' ? a / n : a) / top;
    const y = agg === 'max' ? 0 : piled[k];
    piled[k] += agg === 'max' ? 0 : h;
    return { x: i, w: 0.5, y, h };
  });
}

export interface View {
  blocks: Block[];
  /** 名字與數字跟著長條走 */
  bars: { name: Name; k: number; x: number; y: number; value: number }[];
  top: number;
  slots: number;
  who: string;
  /** 0 是散在地上的訂單，1 是疊好的長條 */
  intro: number;
}

/** 還沒分組以前：第幾筆當 x，金額當 y */
const loose = (i: number): Block => ({ x: -0.44 + (i / ORDERS.length) * 3.88, w: 0.012, y: (ORDERS[i][1] / PRICIEST) * 0.94, h: 0.014 });

export function draw(ctx: Ctx, w: number, h: number, v: View, thumb = false): Frame {
  const s = thumb ? 20 : w < 640 ? 12 : 14;
  sheet(ctx, [0, 0, w, h]);
  const box: [number, number, number, number] = [s * 4.4, s * 1.1, w - s * 5.6, h - s * 4.3];
  const ax = frame(ctx, {
    box,
    x: [-0.5, v.slots - 0.5],
    y: [0, v.top],
    xticks: v.bars.map((b) => [b.x, b.name, v.intro]),
    yticks: marks(0, v.top, Math.max(3, Math.floor(box[3] / (s * 3.2)))).map(([at, text]) => [at, text, v.intro]),
    xlabel: 'category', // pandas 會自己把 index 的名字印上去
    size: s,
  });
  const [x0, y0, bw, bh] = ax.box;
  const col = bw / v.slots;
  ax.clip(() => {
    for (const mine of [false, true]) {
      ctx.fillStyle = mine ? TAB[1] : TAB[2];
      const seam = mine ? '#e06c00' : '#268a26';
      ctx.beginPath();
      const lines: [number, number, number][] = [];
      v.blocks.forEach((b, i) => {
        if ((NAMES[ORDERS[i][0]] === v.who) !== mine || b.h * bh < 0.05) return;
        const [x, bot, tall, wide] = [x0 + (b.x + 0.5 - b.w / 2) * col, y0 + bh * (1 - b.y), b.h * bh, b.w * col];
        ctx.rect(x, bot - tall - 0.3, wide, tall + 0.6);
        if (wide > 20) lines.push([x, bot - tall, wide]);
      });
      ctx.fill();
      // 一筆一條細縫，看得出這根柱子是訂單疊的
      ctx.strokeStyle = seam;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (const [x, y, wide] of lines) {
        ctx.moveTo(x, y);
        ctx.lineTo(x + wide, y);
      }
      ctx.stroke();
    }
  });
  ax.edge();
  ctx.globalAlpha = Math.max(0, v.intro * 3 - 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // 手機的柱子比數字窄：不加逗號、不加粗，還是太寬就縮一點
  const slim = 0.5 * col < s * 5;
  for (const b of v.bars) {
    const y = y0 + bh * (1 - b.y);
    const text = slim ? b.value.toFixed(0) : comma(b.value);
    ctx.font = `${slim ? '' : '700 '}${s}px ${PAPER}`;
    const over = ctx.measureText(text).width / (0.5 * col - 3);
    if (slim && over > 1) ctx.font = `${s / over}px ${PAPER}`;
    // 柱子太矮就寫在外面
    const inside = b.y * bh > s * 2.4;
    if (inside) {
      const wide = Math.min(0.5 * col, ctx.measureText(text).width + s);
      ctx.fillStyle = b.name === v.who ? TAB[1] : TAB[2];
      ctx.fillRect(ax.px(b.x) - wide / 2, y + s * 0.4, wide, s * 1.5);
    }
    ctx.fillStyle = '#000';
    ctx.fillText(text, ax.px(b.x), inside ? y + s * 1.55 : y - s * 0.45);
  }
  ctx.globalAlpha = 1;
  return ax;
}

const WORD: Record<Agg, string> = { sum: '總額', mean: '平均', count: '筆數', max: '最大一筆' };

export default defineCell({
  ask: '3C 賣得最差，還是最好？',
  invite: '把 `amount` 後面的黃字換成 mean，盯著橘色那一根。',
  code: `
    big = orders[orders.amount >= [[low]]]

    by_cat = big.groupby("category").amount.[[agg]]()
    by_cat = by_cat.sort_values(ascending=False)

    fig, ax = plt.subplots()
    by_cat.plot.bar(ax=ax, color="tab:green")  # 畫在我給的 ax 上
    ax.patches[by_cat.index.get_loc("[[who]]")].set_color("tab:orange")
    ax.tick_params(axis="x", rotation=0)
    plt.show()
  `,
  params: {
    low: num(0, { min: 0, max: 1000, step: 50, label: '只看多少錢以上的訂單' }),
    agg: pick('sum', AGGS, { label: '每一類怎麼算' }),
    who: pick('3C', NAMES, { label: '哪一類塗成橘色' }),
  },
  height: 330,
  // 不要示範 mean，那是留給你自己點的；也不要換橘色，提示請你盯著它
  demo: [{ set: 'agg', to: 'max', hold: 1300 }, { set: 'agg', to: 'count', hold: 1500 }],
  note: '500 筆訂單和 notebook 同一顆種子，是假資料。柱子裡的細縫是我畫的，一條是一筆訂單；柱子上的數字也是我加的。',

  run(out) {
    const home = { ...out.values };
    const read = () => {
      const { agg, low } = out.values;
      const groups = group(agg, low);
      const top = groups[0].value * 1.05;
      return { groups, top, blocks: stack(agg, low, top) };
    };
    let goal = read();
    const view: View = {
      blocks: ORDERS.map((_, i) => loose(i)),
      bars: goal.groups.map((g, i) => ({ name: g.name, k: g.k, x: i, y: g.value / goal.top, value: g.value })),
      top: goal.top,
      slots: 4,
      who: out.values.who,
      intro: 0,
    };
    if (out.reduced || out.thumb) Object.assign(view, { blocks: goal.blocks.map((b) => ({ ...b })), intro: 1 });
    /** 開場：先看一眼散著的訂單，再各自歸隊 */
    let clock = 0;
    let ax: Frame;
    const stage = out.canvas({ height: (w) => (out.thumb ? thumbTall(out.el) : w < 640 ? [200, 300] : [262, 350]), label: '各類別的長條圖' }, (ctx, w, h) => {
      ax = draw(ctx, w, h, view, out.thumb);
    });

    out.loop((dt) => {
      const { blocks, groups, top } = goal;
      if (view.intro < 1) {
        clock += dt;
        const t = clock - 0.55;
        view.blocks.forEach((b, i) => {
          const from = loose(i);
          const to = blocks[i];
          const k = ease.inOutCubic(Math.max(0, Math.min(1, (t - (i / ORDERS.length) * 0.45) / 0.75)));
          b.x = from.x + (to.x - from.x) * k;
          b.y = from.y + (to.y - from.y) * k;
          b.w = from.w + (to.w - from.w) * k ** 3;
          b.h = from.h + (to.h - from.h) * k;
        });
        view.intro = Math.max(0, Math.min(1, t / 1.2));
        return;
      }
      const rate = out.reduced ? 1e3 : 11;
      let gap = 0;
      const go = (a: number, b: number) => {
        const v = damp(a, b, rate, dt);
        gap = Math.max(gap, Math.abs(v - b));
        return v;
      };
      view.blocks.forEach((b, i) => {
        const to = blocks[i];
        b.x = go(b.x, to.x);
        b.y = go(b.y, to.y);
        b.h = go(b.h, to.h);
        b.w = go(b.w, to.w);
      });
      view.bars = groups.map((g, i) => {
        const now = view.bars.find((b) => b.k === g.k);
        return { name: g.name, k: g.k, value: g.value, x: go(now?.x ?? i, i), y: go(now?.y ?? 0, g.value / top) };
      });
      view.top = top;
      view.slots = go(view.slots, groups.length);
      if (gap < 0.0008) return false;
    });

    const at = (p: { x: number; y: number }) => {
      const i = Math.floor(((p.x - ax.box[0]) / ax.box[2]) * goal.groups.length);
      return p.x < ax.box[0] ? undefined : goal.groups[i];
    };
    stage.hover((p) => {
      const g = p && at(p);
      stage.canvas.style.cursor = g ? 'pointer' : '';
      out.light(g ? 'who' : null);
    });
    stage.tap((p) => {
      const g = at(p);
      if (g) out.set('who', g.name);
    });

    return (v, changed) => {
      goal = read();
      view.who = v.who;
      const { groups } = goal;
      const rank = groups.findIndex((g) => g.name === v.who);
      const mine = groups[rank];
      stage.label = `${WORD[v.agg]}由大到小：${groups.map((g) => `${g.name} ${comma(g.value)}`).join('、')}`;
      if (isHome(v, home)) return out.say(null);
      const place = !mine ? '不見了' : rank === 0 ? '第一名' : rank === groups.length - 1 ? '最後一名' : `第 ${rank + 1} 名`;
      if (changed.includes('low') && v.agg === 'mean') out.say(`${v.low} 元以上，平均的冠軍是 ${groups[0].name}。換個門檻冠軍就換人，這種第一名別太當真。`);
      else if (changed.includes('low')) out.say(`只剩 ${v.low} 元以上的 ${groups.reduce((n, g) => n + g.n, 0)} 筆，${v.who} 是${place}。篩掉誰也是一種選擇。`);
      else if (v.agg === 'count') {
        const same = group('sum', v.low).every((g, i) => g.k === groups[i].k);
        out.say(same ? '名次跟 `sum` 一模一樣。原來總額在比的，只是誰的訂單多。' : `比筆數，${v.who} 是${place}，跟總額的排法又不一樣。`);
      } else if (v.agg === 'mean') {
        const fewest = !!mine && groups.every((g) => g.n >= mine.n);
        out.say(`資料沒動，${v.who} 變${place}。${fewest ? '它單數最少，但' : ''}每筆平均 ${comma(mine?.value ?? 0)}。`);
      } else if (v.agg === 'max') out.say(`只比最大的一筆，第一名是 ${groups[0].name}。一張大單就能決定名次。`);
      else out.say(`看總額，${v.who} 是${place}。`);
    };
  },
});
