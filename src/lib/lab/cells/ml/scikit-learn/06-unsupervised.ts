import { damp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { axes, SANS, type Ctx } from '@/lib/lab/plot';
import { IRIS } from '@/lib/lab/sklearn/data';
import { kmeans, type Pt, type Walk } from '@/lib/lab/sklearn/models';
import { css, grip, HUE, mark, plane, TINT, wide } from '@/lib/lab/sklearn/plane';

const P = IRIS.pca;
export const BEST = 115.02;
const MOST = 15;

export interface Run {
  walk: Walk;
  /** 第幾步之後就不動了 */
  steps: number;
  /** 每個中心用哪個顏色：最後那群跟哪個品種最像就用誰的，一種顏色只用一次 */
  hue: number[];
  /** 這樣配，跟真的品種對得上幾朵。群的編號沒有意義，所以只能比最好的那種配法 */
  agree: number;
  inertia: number[];
}
/** 三群配三個顏色的六種配法 */
const MATCH = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
export function run(start: readonly number[]): Run {
  const walk = kmeans(P, start.map((i) => P[i]));
  const steps = walk.steps.length - 1;
  const labels = walk.labels(steps);
  const matches = MATCH.map((hue) => ({ hue, agree: labels.filter((c, i) => hue[c] === IRIS.y[i]).length }));
  return { walk, steps, ...matches.reduce((a, b) => (b.agree > a.agree ? b : a)), inertia: walk.steps.map((_, k) => walk.inertia(k)) };
}
export const stuck = (r: Run) => r.inertia[r.steps] > 150;
/** 起點有幾個在左邊那群。剛好兩個的時候，五次有四次會卡（06 的測試數過） */
export const onLeft = (start: readonly number[]) => start.filter((i) => IRIS.y[i] === 0).length;

/** 走完以後那句話。moved：剛換過起點 */
export function verdict(start: readonly number[], r: Run, moved: boolean): string {
  const last = r.inertia[r.steps].toFixed(0);
  if (stuck(r)) return `卡在 ${last}。左邊一群站了兩個叉叉，右邊兩群只剩一個，誰也不想動。`;
  if (!moved && onLeft(start) === 3) return `走到不動了，停在 ${last}。把一個黃圈拖到右邊那群，看它再走一次。`;
  if (onLeft(start) === 2) return `運氣好，走到 ${last}。左邊剛好站兩個黃圈的時候，五次有四次會卡。`;
  return `走到 ${last}，沒卡住。讓左邊那群剛好站兩個黃圈，再看一次。`;
}

export interface View {
  start: number[];
  now: Run;
  /** 走到第幾步，可以是小數 */
  at: number;
  truth: boolean;
  /** 之前試過的起點，inertia 怎麼掉的 */
  past: number[][];
  hot: number | null;
}

/** 每個中心管到哪：整個框被中垂線切三次 */
function cells(centers: readonly Pt[], [bx, by, bw, bh]: readonly number[]): Pt[][] {
  return centers.map((a, i) => {
    let shape: Pt[] = [[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]];
    centers.forEach((b, j) => {
      if (i === j) return;
      // 離 a 比離 b 近的留下
      const side = (p: Pt) => (b[0] - a[0]) * (p[0] - (a[0] + b[0]) / 2) + (b[1] - a[1]) * (p[1] - (a[1] + b[1]) / 2);
      shape = shape.flatMap((p, k) => {
        const q = shape[(k + 1) % shape.length];
        const [s, t] = [side(p), side(q)];
        const keep: Pt[] = s <= 0 ? [p] : [];
        if (s < 0 !== t < 0 && s !== t) keep.push([p[0] + ((q[0] - p[0]) * s) / (s - t), p[1] + ((q[1] - p[1]) * s) / (s - t)]);
        return keep;
      });
    });
    return shape;
  });
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const big = wide(w);
  const pw = big ? w * 0.6 : w;
  const ph = big ? h : h - 58;
  // 兩軸同一把尺，不然「最近」就不準了
  const unit = Math.min(ph / 5.9, pw / 6.9);
  const pl = plane([0, 0, pw, ph], [0.25 - pw / unit / 2, 0.25 + pw / unit / 2], [-0.12 - ph / unit / 2, -0.12 + ph / unit / 2]);
  const { walk, hue, steps } = v.now;
  const k = Math.min(Math.floor(v.at), steps);
  const f = Math.min(1, v.at - k);
  const from = walk.steps[k];
  const to = walk.steps[Math.min(k + 1, steps)];
  const centers = from.map((c, i) => [c[0] + (to[i][0] - c[0]) * f, c[1] + (to[i][1] - c[1]) * f] as Pt);
  const spots = centers.map(([x, y]) => [pl.px(x), pl.py(y)] as Pt);

  ctx.save();
  ctx.beginPath();
  ctx.rect(...pl.box);
  ctx.clip();
  cells(spots, pl.box).forEach((shape, c) => {
    ctx.beginPath();
    shape.forEach((p) => ctx.lineTo(...p));
    ctx.closePath();
    ctx.fillStyle = css(HUE[hue[c]], 0.7);
    ctx.fill();
    ctx.strokeStyle = INK.bg;
    ctx.lineWidth = 5;
    ctx.stroke();
  });

  // 每朵花拉一條線到它的中心：全部線長的平方加起來就是 inertia
  const near = P.map(([x, y]) => centers.reduce((b, [a, d], c) => ((a - x) ** 2 + (d - y) ** 2 < (centers[b][0] - x) ** 2 + (centers[b][1] - y) ** 2 ? c : b), 0));
  centers.forEach((_, c) => {
    ctx.strokeStyle = css(HUE[hue[c]], -0.25);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    P.forEach(([x, y], i) => {
      if (near[i] !== c) return;
      ctx.moveTo(...spots[c]);
      ctx.lineTo(pl.px(x), pl.py(y));
    });
    ctx.stroke();
  });
  P.forEach(([x, y], i) => {
    const kind = v.truth ? IRIS.y[i] : hue[near[i]];
    mark(ctx, pl.px(x), pl.py(y), big ? 4 : 3.3, kind, INK.well, TINT[kind]);
  });

  // 走過的路
  v.start.forEach((s, c) => {
    const path = [...walk.steps.slice(0, k + 1).map((step) => step[c]), centers[c]];
    for (const [color, width] of [[INK.well, 6], [INK.white, 2.5]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      path.forEach(([x, y]) => ctx.lineTo(pl.px(x), pl.py(y)));
      ctx.stroke();
    }
    ctx.fillStyle = INK.white;
    path.slice(1, -1).forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(pl.px(x), pl.py(y), 3, 0, 7);
      ctx.fill();
    });
  });
  spots.forEach(([x, y], c) => {
    ctx.fillStyle = INK.well;
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, 7);
    ctx.fill();
    ctx.strokeStyle = TINT[hue[c]];
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [dx, dy] of [[1, 1], [1, -1]]) {
      ctx.moveTo(x - 6 * dx, y - 6 * dy);
      ctx.lineTo(x + 6 * dx, y + 6 * dy);
    }
    ctx.stroke();
  });
  v.start.forEach((s, c) => grip(ctx, pl.px(P[s][0]), pl.py(P[s][1]), 11, v.hot === c));
  ctx.restore();

  const cost = v.now.inertia[k] + (v.now.inertia[Math.min(k + 1, steps)] - v.now.inertia[k]) * f;
  const over = v.at >= steps - 0.01;
  const bad = over && stuck(v.now);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  if (!big) {
    ctx.font = `800 34px ${SANS}`;
    ctx.fillStyle = bad ? INK.red : INK.white;
    const text = cost.toFixed(0);
    ctx.fillText(text, 0, h - 12);
    const after = ctx.measureText(text).width + 9;
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('所有線的長度平方加起來', after, h - 29);
    ctx.fillText(`最好可以到 ${Math.floor(BEST)}`, after, h - 11);
    return pl;
  }
  const x = pw + 34;
  ctx.font = `800 52px ${SANS}`;
  ctx.fillStyle = bad ? INK.red : INK.white;
  ctx.fillText(cost.toFixed(0), x - 2, 46);
  const after = ctx.measureText(cost.toFixed(0)).width + 12;
  ctx.font = `15px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('inertia', x + after, 24);
  ctx.fillText('線長平方加起來', x + after, 45);

  const ax = axes(ctx, { box: [x - 8, 66, w - x + 8, h - 66], x: [0, MOST], y: [90, 1500], ylog: true, yticks: [115, 200, 500, 1000], xticks: [0, 5, 10, 15], xlabel: '走了幾步' });
  ax.hline(BEST, { color: INK.faint, width: 1.5, dash: [5, 5] });
  const flat = (r: number[]) => Array.from({ length: MOST + 1 }, (_, i) => r[Math.min(i, r.length - 1)]);
  const ts = Array.from({ length: MOST + 1 }, (_, i) => i);
  v.past.forEach((r) => ax.line(ts, flat(r), { color: r.at(-1)! > 150 ? '#8a4a50' : '#4a7480', width: 1.5 }));
  const seen = flat(v.now.inertia).slice(0, k + 1);
  ax.line([...ts.slice(0, k + 1), v.at], [...seen, cost], { color: bad ? INK.red : INK.white, width: 3 });
  ctx.fillStyle = bad ? INK.red : INK.white;
  ctx.beginPath();
  ctx.arc(ax.px(v.at), ax.py(cost), 6, 0, 7);
  ctx.fill();
  return pl;
}

export default defineCell({
  ask: '沒有人給答案，它也會分錯嗎？',
  invite: '把 `max_iter` 往右拖，看三個叉叉自己走。',
  code: `
    pca = PCA(n_components=2)
    X_2d = pca.fit_transform(X)
    start = X_2d[[ [[a]], [[b]], [[c]] ]]   # 從哪三朵花開始

    km = KMeans(3, init=start, n_init=1, max_iter=[[steps]])
    labels = km.fit_predict(X_2d)     # 沒有 y！
    axes[0].scatter(X_2d[:, 0], X_2d[:, 1], c=[[c_by]], cmap="viridis", s=30)
  `,
  params: {
    a: num(48, { min: 0, max: 149, label: '第一個起點是第幾朵花' }),
    b: num(49, { min: 0, max: 149, label: '第二個起點是第幾朵花' }),
    c: num(47, { min: 0, max: 149, label: '第三個起點是第幾朵花' }),
    steps: num(1, { min: 1, max: MOST, label: '最多走幾步' }),
    c_by: pick('labels', ['labels', 'y_true'], { label: '照什麼上色' }),
  },
  height: 340,
  demo: [{ set: 'steps', to: 15, ms: 3000, hold: 1200 }],
  note: '`X` 先標準化過，跟 notebook 一樣。這裡直接在 PCA 壓平的平面上分群，才看得到它怎麼走；notebook 是在四個特徵上分完再壓平。分群本身沒有名字，顏色是看它最後跟哪個品種最像，才配上去的。',
  leaves: '顏色混在一起的地方，還是要有答案才分得開。用問問題的方式切，會怎樣？',

  run(out) {
    const starts = () => [out.values.a, out.values.b, out.values.c];
    const view: View = { start: starts(), now: run(starts()), at: out.values.steps, truth: false, past: [], hot: null };
    let pl: ReturnType<typeof draw> | undefined;
    const stage = out.canvas({ height: (w) => (wide(w) ? [290, 370] : [320, 400]), label: 'KMeans 分群' }, (ctx, w, h) => (pl = draw(ctx, w, h, view)));
    let goal = Math.min(out.values.steps, view.now.steps);
    out.loop((dt) => {
      const gap = goal - view.at;
      // 走的速度有上限，拖太快也看得到它一步一步走
      const move = damp(view.at, goal, 14, dt) - view.at;
      view.at = out.reduced || Math.abs(gap) < 0.004 ? goal : view.at + Math.sign(move) * Math.min(Math.abs(move), 14 * dt);
      if (view.at === goal) return false;
    });

    const NAMES = ['a', 'b', 'c'] as const;
    const grab = (p: { x: number; y: number }, reach: number) => {
      if (!pl) return null;
      let best: number | null = null;
      let least = reach;
      view.start.forEach((s, c) => {
        const d = Math.hypot(pl!.px(P[s][0]) - p.x, pl!.py(P[s][1]) - p.y);
        if (d < least) [best, least] = [c, d];
      });
      return best;
    };
    let held: number | null = null;
    stage.drag({
      start: (p) => ((held = grab(p, 30)), held !== null),
      move(p) {
        if (held === null || !pl) return;
        const at = pl.at(p);
        let best = view.start[held];
        let least = Infinity;
        P.forEach(([x, y], i) => {
          const d = (x - at.x) ** 2 + (y - at.y) ** 2;
          if (d < least && !view.start.some((s, c) => s === i && c !== held)) [best, least] = [i, d];
        });
        out.set(NAMES[held], best);
      },
      end: () => (held = null),
    });
    stage.hover((p) => {
      view.hot = p && grab(p, 18);
      stage.canvas.style.cursor = view.hot === null ? '' : 'grab';
      out.light(view.hot === null ? null : NAMES[view.hot]);
    });

    return (v, changed) => {
      const next = [v.a, v.b, v.c];
      const moved = next.some((s, i) => s !== view.start[i]);
      if (moved) {
        if (view.at >= view.now.steps - 0.01) {
          view.past = view.past.filter((r) => r !== view.now.inertia).slice(-11);
          view.past.push(view.now.inertia);
        }
        view.start = next;
        view.now = run(next);
      }
      view.truth = v.c_by === 'y_true';
      goal = Math.min(v.steps, view.now.steps);
      if (moved) view.at = goal;
      const done = v.steps >= view.now.steps;
      if (done && changed.includes('steps')) sound.pluck(stuck(view.now) ? 'A2' : 'E4', { gain: 0.14, id: 'stop' });
      stage.label = `三個中心走了 ${goal} 步，inertia ${view.now.inertia[goal].toFixed(1)}${done ? (stuck(view.now) ? '，卡住了' : '，走完了') : ''}`;

      if (view.truth) {
        const { agree } = view.now;
        if (!done) out.say('這是真的品種。它還沒走完，先把 `max_iter` 拖到底，再來對答案。');
        else out.say(stuck(view.now) ? `真的品種長這樣。它這次只對上 ${agree} 朵，左邊那種被它切成兩半。` : `真的品種長這樣，150 朵對上 ${agree} 朵。右邊那兩種本來就混在一起。`);
      } else if (done) out.say(verdict(next, view.now, moved));
      else if (changed.includes('steps')) out.say('每一步只做兩件事：花去找最近的叉叉，叉叉走到自己那群的中間。');
      else if (moved) out.say('換好起點了。把 `max_iter` 往右拖，看它走到哪裡。');
      else out.say(null);
    };
  },
});
