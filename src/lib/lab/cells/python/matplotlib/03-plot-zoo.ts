import { damp } from '@/lib/kit';
import { TAB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { frame, grip, marks, sheet, thumbTall, type Frame } from '@/lib/lab/mpl';
import { MONO, PAPER, type Ctx } from '@/lib/lab/plot';
import data from './data.json';

const N = 500;
const HALF = 250;
/** 前一半的平均固定 55，後一半可以拖；兩群的標準差都是 6 */
const FIRST = 55;
const SPREAD = 6;
/** x 軸固定，拖山的時候紙才不會跟著跑 */
const RANGE = [38, 100] as const;

export const scoresAt = (mu: number) => data.scores.map((z, i) => (i < HALF ? FIRST : mu) + SPREAD * z);

/** np.histogram：從最小切到最大，每格含左不含右，最後一格兩邊都含 */
export function histogram(xs: number[], bins: number) {
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const width = (hi - lo) / bins;
  const which = xs.map((x) => {
    let k = Math.min(bins - 1, Math.floor((x - lo) / width));
    // 剛好在邊上時除法會差一點點，照 numpy 的做法回頭比一次
    if (x < lo + k * width) k--;
    else if (k < bins - 1 && x >= lo + (k + 1) * width) k++;
    return k;
  });
  const counts = new Array<number>(bins).fill(0);
  for (const k of which) counts[k]++;
  return { lo, hi, width, which, counts };
}

/** np.percentile 預設的線性內插 */
export function percentile(sorted: number[], p: number) {
  const at = ((sorted.length - 1) * p) / 100;
  const i = Math.floor(at);
  return sorted[i] + (at - i) * ((sorted[i + 1] ?? sorted[i]) - sorted[i]);
}

/** boxplot 畫的五個數字：箱子是中間一半的人，鬚線最遠伸 1.5 個箱子，再外面算離群 */
export function boxStats(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const [q1, med, q3] = [25, 50, 75].map((p) => percentile(s, p));
  const reach = 1.5 * (q3 - q1);
  const inside = s.filter((v) => v >= q1 - reach && v <= q3 + reach);
  return { q1, med, q3, low: inside[0], high: inside[inside.length - 1], out: s.filter((v) => v < q1 - reach || v > q3 + reach) };
}

export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** 四捨五入剛好是這個分數的有幾個人 */
export const howMany = (xs: number[], score: number) => xs.filter((x) => Math.round(x) === score).length;

export interface View {
  /** 每個人站在哪：左緣、寬、第幾層（都是資料座標） */
  people: { x: number; w: number; level: number }[];
  /** 長條已經排好了多少 0～1，排好才畫白邊 */
  still: number;
  bins: number;
  lo: number;
  width: number;
  top: number;
  box: { q1: number; med: number; q3: number; low: number; high: number; out: number[] };
  mu: number;
  /** 手正抓著那座山 */
  held: boolean;
}

export function layout(w: number, h: number, thumb = false) {
  const s = thumb ? 19 : w < 640 ? 12 : 14;
  const strip = Math.round(Math.min(62, h * 0.19));
  const left = s * 4.8;
  const bottom = s * 2;
  const gap = s * 0.9;
  const top = thumb ? s * 2.4 : Math.max(26, s * 1.9);
  return {
    s,
    hist: [left, top, w - left - s * 1.4, h - top - bottom - strip - gap] as [number, number, number, number],
    strip: [left, h - bottom - strip, w - left - s * 1.4, strip] as [number, number, number, number],
  };
}

export function draw(ctx: Ctx, w: number, h: number, v: View, thumb = false): Frame {
  const { s, hist, strip } = layout(w, h, thumb);
  sheet(ctx, [0, 0, w, h]);
  const y0 = [0, v.top] as const;
  const many = Math.max(2, Math.floor(hist[3] / (s * 3)));
  const ax = frame(ctx, { box: hist, x: RANGE, y: y0, xticks: marks(...RANGE, 6).map(([at]) => [at, '']), yticks: marks(...y0, many), ylabel: 'Count', title: thumb ? 'Histogram: distribution' : undefined, size: s });
  const box = frame(ctx, { box: strip, x: RANGE, y: [0, 2], yticks: false, size: s });

  ax.clip(() => {
    const unit = ax.py(0) - ax.py(1);
    // 夠高才留縫，看得出一塊是一個人
    const seam = unit > 3.2 ? 0.6 : 0;
    ctx.fillStyle = TAB[0];
    ctx.beginPath();
    for (const p of v.people) {
      const x = ax.px(p.x);
      ctx.rect(x, ax.py(p.level + 1) + seam, ax.px(p.x + p.w) - x + 0.4, unit - seam + (seam ? 0 : 0.4));
    }
    ctx.fill();
    ctx.globalAlpha = v.still;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let k = 0; k <= v.bins; k++) {
      const x = ax.px(v.lo + k * v.width);
      ctx.moveTo(x, ax.py(0));
      ctx.lineTo(x, ax.py(v.top));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
  ax.edge();

  const mid = box.py(1);
  const tall = strip[3] * 0.5;
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const [a, b] of [[v.box.low, v.box.q1], [v.box.q3, v.box.high]]) {
    ctx.moveTo(box.px(a), mid);
    ctx.lineTo(box.px(b), mid);
  }
  for (const cap of [v.box.low, v.box.high]) {
    ctx.moveTo(box.px(cap), mid - tall / 4);
    ctx.lineTo(box.px(cap), mid + tall / 4);
  }
  ctx.rect(box.px(v.box.q1), mid - tall / 2, box.px(v.box.q3) - box.px(v.box.q1), tall);
  ctx.stroke();
  for (const f of v.box.out) {
    ctx.beginPath();
    ctx.arc(box.px(f), mid, 3, 0, 7);
    ctx.stroke();
  }
  box.edge();

  // 箱子的中線一路往上，看它落在山谷還是山頂
  const mx = box.px(v.box.med);
  ctx.strokeStyle = TAB[1];
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(mx, mid - tall / 2);
  ctx.lineTo(mx, mid + tall / 2);
  ctx.stroke();
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(mx, mid - tall / 2);
  ctx.lineTo(mx, ax.box[1]);
  ctx.stroke();
  ctx.setLineDash([]);
  // 中位數寫在箱子裡，放不下就只寫數字
  ctx.font = `${s}px ${PAPER}`;
  ctx.fillStyle = '#000';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const full = `median ${v.box.med.toFixed(1)}`;
  const room = box.px(v.box.q3) - mx - s;
  ctx.fillText(ctx.measureText(full).width < room ? full : v.box.med.toFixed(1), mx + s * 0.55, mid + 1);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  if (!thumb) {
    // 第二座山的把手：掛在框的上緣
    const gx = ax.px(v.mu);
    const gy = ax.box[1];
    const r = v.held ? 14 : 12;
    grip(ctx, () => {
      ctx.moveTo(gx - r, gy - 21);
      ctx.lineTo(gx + r, gy - 21);
      ctx.lineTo(gx + r, gy - 5);
      ctx.lineTo(gx, gy + 7);
      ctx.lineTo(gx - r, gy - 5);
      ctx.closePath();
    });
    ctx.fillStyle = '#00212b';
    ctx.font = `700 13px ${MONO}`;
    ctx.fillText(String(v.mu), gx, gy - 7);
  }
  return ax;
}

export default defineCell({
  ask: '平均 66 分，有誰真的考 66？',
  invite: '把 `bins` 慢慢往右拖，看這一坨會變成什麼。',
  code: `
    rng = np.random.default_rng(42)  # 固定亂數種子，結果可重現
    scores = np.r_[rng.normal(55, 6, 250), rng.normal([[mu]], 6, 250)]

    fig, (ax, ax2) = plt.subplots(2, 1, sharex=True)
    ax.hist(scores, bins=[[bins]], ec="white")
    ax.set_ylabel("Count")
    ax.set_title("Histogram: distribution")
    ax2.boxplot(scores, orientation="horizontal")
    plt.show()
  `,
  params: {
    mu: num(78, { min: 55, max: 80, label: '後一半人的平均分數' }),
    bins: num(4, { values: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40, 50, 60, 80, 100], label: '切成幾格' }),
  },
  height: 330,
  // 兩座山留給你自己拖出來，這裡只示範人會跟著走
  demo: [
    { set: 'bins', to: 2, ms: 500, hold: 700 },
    { set: 'mu', to: 66, ms: 1200, hold: 1000 },
  ],
  note: '500 個分數是 numpy 用種子 42 真的抽的。每個人是一小塊藍色，換 bins 時你看到的是人在換格子。上面那條虛線是我加的，matplotlib 不會幫你畫；x 軸也先固定住，拖的時候比較好看。',
  leaves: '一份資料要兩張圖才講得清楚。那好幾張圖要怎麼排在同一張紙上？',

  run(out) {
    let scores = scoresAt(out.values.mu);
    let h = histogram(scores, out.values.bins);
    let want: View['people'] = [];
    /** 每個人的腳程差一點點，移動起來才像一群人 */
    const pace = Array.from({ length: N }, (_, i) => 7 + ((i * 7919) % 100) / 11);
    const arrange = () => {
      const level = new Array<number>(h.counts.length).fill(0);
      return h.which.map((k) => ({ x: h.lo + k * h.width, w: h.width, level: level[k]++ }));
    };
    want = arrange();
    const view: View = {
      people: want.map((p) => ({ ...p })),
      still: 1,
      bins: h.counts.length,
      lo: h.lo,
      width: h.width,
      top: Math.max(...h.counts) * 1.05,
      box: boxStats(scores),
      mu: out.values.mu,
      held: false,
    };
    let ax: Frame;
    const stage = out.canvas({ height: (w) => (out.thumb ? thumbTall(out.el) : w < 640 ? [270, 310] : [265, 350]), label: '成績的直方圖和箱型圖' }, (ctx, w, hh) => {
      ax = draw(ctx, w, hh, view, out.thumb);
    });

    out.loop((dt) => {
      const top = Math.max(...h.counts) * 1.05;
      const quick = out.reduced ? 1e3 : 0;
      let gap = Math.abs(view.top - top) / top;
      view.top = damp(view.top, top, quick || 10, dt);
      view.people.forEach((p, i) => {
        const to = want[i];
        const k = quick || pace[i];
        p.x = damp(p.x, to.x, k, dt);
        p.w = damp(p.w, to.w, k, dt);
        p.level = damp(p.level, to.level, k, dt);
        gap = Math.max(gap, Math.abs(p.x - to.x), Math.abs(p.level - to.level) / 4);
      });
      view.still = gap < 0.35 ? damp(view.still, 1, 14, dt) : 0;
      if (gap < 0.01 && view.still > 0.99) return false;
    });

    stage.drag({
      start: (p) => (view.held = Math.abs(p.x - ax.px(out.values.mu)) < 30 && p.y < ax.box[1] + 30),
      move: (p) => out.set('mu', RANGE[0] + ((p.x - ax.box[0]) / ax.box[2]) * (RANGE[1] - RANGE[0])),
      end: () => (view.held = false),
    });
    stage.hover((p) => {
      const on = !!p && Math.abs(p.x - ax.px(out.values.mu)) < 24 && p.y < ax.box[1] + 24;
      stage.canvas.style.cursor = on ? 'ew-resize' : '';
      out.light(on ? 'mu' : null);
    });

    return (v, changed) => {
      scores = scoresAt(v.mu);
      h = histogram(scores, v.bins);
      want = arrange();
      view.bins = v.bins;
      view.lo = h.lo;
      view.width = h.width;
      view.box = boxStats(scores);
      view.mu = v.mu;
      view.still = 0;
      const avg = mean(scores);
      const near = Math.round(avg);
      const there = howMany(scores, near);
      stage.label = `500 個分數切成 ${v.bins} 格，平均 ${avg.toFixed(1)}、中位數 ${view.box.med.toFixed(1)}，考 ${near} 分的有 ${there} 人`;
      if (changed.length > 2) return out.say(null);
      if (v.mu <= 62) out.say(`兩座山黏在一起，考 ${near} 分的有 ${there} 個。這時候平均才代表大家。`);
      else if (v.bins >= 60) out.say('切太細，每格只剩幾個人，山變成雜草。箱型圖還是一臉沒事。');
      else if (v.bins >= 5 && v.mu >= 72) out.say(`兩座山。考 ${near} 分的只有 ${there} 個，箱子的中線卻畫在山谷正中央。`);
      else if (v.bins < 5) out.say('切太粗，什麼都像一坨。再往右拖一點。');
      else out.say('山谷正在填平。箱型圖從頭到尾只說箱子變窄了。');
    };
  },
});
