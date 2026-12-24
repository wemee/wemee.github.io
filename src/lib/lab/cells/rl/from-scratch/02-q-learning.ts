import { ease, sound } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { INK, inkOn, rampRGB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { flag, num } from '@/lib/lab/live/params';
import { axes, MONO, type Box, type Ctx } from '@/lib/lab/plot';
import { argmax, GOAL, isHole, isOver, learn, move, MOVES, N, step, value, winRate, type Lesson } from '@/lib/lab/rl/lake';
import { penguin, type Pose } from '@/lib/lab/rl/penguin';

/** 這個種子第 53 回合才第一次走到終點，跟多數種子差不多（中位數 54）；打滑時的成績也是中等的 */
export const SEED = 26;
export const STOPS = [0, 20, 40, 50, 53, 56, 60, 65, 70, 75, 80, 90, 100, 120, 150, 200, 300, 500, 1000, 2000];

/** 一次學完 2000 回合，在每個刻度上各留一張表：拖的時候就不用重學 */
export function album(lesson: Omit<Lesson, 'episodes'>) {
  const pages = new Map<number, Float64Array>([[0, new Float64Array(64)]]);
  const { firstWin } = learn({ ...lesson, episodes: 2000 }, (ep, Q) => STOPS.includes(ep) && pages.set(ep, Q.slice()));
  const tables = STOPS.map((ep) => pages.get(ep)!);
  return { tables, firstWin, rates: tables.map((Q) => winRate(Q, lesson.slippery)) };
}

export interface Knobs {
  slip: boolean;
  alpha: number;
  gamma: number;
  ep: number;
}

/** 圖下面那句話。給的建議都照著做過一遍：rl.test.ts 把每種組合列出來對答案 */
export function verdict({ slip, alpha, gamma, ep }: Knobs, now: { rate: number; start: number; seen: boolean }, justGamma = false): string | null {
  const pct = Math.round(now.rate * 100);
  const last = STOPS[STOPS.length - 1];
  if (slip) {
    if (ep < 500) return '冰面打滑，三次有兩次不照你說的走。多練幾回合再看。';
    if (pct >= 60) return `成功率 ${pct}%，已經很好了。會打滑的湖，最好的走法也只有 74%。`;
    if (gamma < 0.9) return `\`gamma\` 太小，它寧可冒險走快的。算到最準也不到五成。`;
    if (alpha > 0.2 || ep === last) return `會打滑，別太相信單獨一次：\`alpha\` 拖到 0.1，\`episodes\` 拖到底。`;
    return `\`alpha\` 小，學得慢，但比較穩。現在 ${pct}%，\`episodes\` 再往右拖。`;
  }
  if (!now.seen) return ep ? `${ep} 回合，一次都沒走到終點，整張表還是 0。它只會撞牆。` : null;
  if (!now.start) return '踩到終點了！亮的從終點旁邊開始，一次往回傳一格。';
  if (now.rate < 0.99) return '分數傳回起點了，但箭頭還會走到死路。';
  if (justGamma) return `每多走一步就乘 ${gamma}，傳到起點剩 ${now.start < 0.001 ? '不到 0.001' : now.start.toFixed(3)}。`;
  return `分數傳回起點了，照箭頭走，成功率 ${pct}%。沒有人教過它路。`;
}

/**
 * 表換掉以後，從 s 走向 to 的企鵝是不是在一個不可能的地方：表變回全 0，它卻在終點慶祝；
 * 或每次都走得到，它卻在水裡。這時候要回起點重走，不然圖和數字會互相打架。
 */
export function stray(Q: Float64Array, slip: boolean, from: number, s: number, to: number): boolean {
  const wins = winRate(Q, slip, from);
  return wins ? wins === 1 && isHole(to) : s !== from || to !== from;
}

export interface View {
  Q: Float64Array;
  rates: number[];
  /** 現在是第幾個刻度 */
  at: number;
  firstWin: number | null;
  /** 企鵝在哪（格子座標，可以是小數） */
  x: number;
  y: number;
  pose: Pose;
  /** 掉進洞裡多深 0～1 */
  sunk: number;
  /** 頭上冒出來的字 */
  think: string | null;
  t: number;
}

/** 湖面在畫布上的位置 */
export function lake(w: number, h: number): { box: Box; tile: [number, number] } {
  if (w >= 720) {
    const tile = [Math.min(150, (w * 0.62) / N), h / N] as [number, number];
    return { box: [0, 0, tile[0] * N, h], tile };
  }
  const top = 30;
  return { box: [0, top, w, h - top], tile: [w / N, (h - top) / N] };
}

const CREAM = '#fdf6e3';

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { box, tile } = lake(w, h);
  const [bx, by] = box;
  const [tw, th] = tile;
  const wide = w >= 720;
  const gap = 3;

  for (let s = 0; s < N * N; s++) {
    const x = bx + (s % N) * tw;
    const y = by + Math.floor(s / N) * th;
    const [cw, ch] = [tw - gap, th - gap];
    const [cx, cy] = [x + cw / 2, y + ch / 2];
    if (isHole(s)) {
      // 冰洞：黑的水和一圈一圈的波紋
      ctx.fillStyle = '#073642';
      ctx.fillRect(x, y, cw, ch);
      ctx.fillStyle = '#000d12';
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw * 0.4, ch * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.5;
      for (const k of [0, 0.5]) {
        const p = (v.t * 0.35 + k + s * 0.13) % 1;
        ctx.strokeStyle = `rgb(61 184 174 / ${0.5 * (1 - p)})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw * 0.36 * p, ch * 0.32 * p, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      continue;
    }
    if (s === GOAL) {
      ctx.fillStyle = CREAM;
      ctx.fillRect(x, y, cw, ch);
      fish(ctx, cx, cy, Math.min(cw * 0.7, ch * 1.3), v.t);
      continue;
    }
    // 一格切成四塊，一塊是一個動作：這張圖就是整張 Q 表
    const best = argmax(v.Q, s);
    const corner = [[x, y], [x + cw, y], [x + cw, y + ch], [x, y + ch]];
    const edge = [[3, 0], [2, 3], [1, 2], [0, 1]];
    for (let a = 0; a < 4; a++) {
      const q = v.Q[s * 4 + a];
      const rgb = rampRGB('tide', 0.12 + q * 0.88);
      const fill = `rgb(${rgb.join()})`;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (const k of edge[a]) ctx.lineTo(corner[k][0], corner[k][1]);
      ctx.closePath();
      ctx.fillStyle = ctx.strokeStyle = fill;
      ctx.lineWidth = 0.6;
      ctx.fill();
      ctx.stroke();
      const [dx, dy] = MOVES[a];
      if (q > 0 && a === best) {
        ctx.fillStyle = inkOn(rgb);
        arrow(ctx, cx + dx * cw * 0.34, cy + dy * ch * 0.3, a, Math.min(cw, ch) * 0.13);
      } else if (wide && q >= 0.005) {
        ctx.fillStyle = inkOn(rgb);
        ctx.font = `12px ${MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(q.toFixed(2).slice(1), cx + dx * cw * 0.34, cy + dy * ch * 0.33);
      }
    }
    ctx.strokeStyle = 'rgb(0 33 43 / 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + cw, y + ch);
    ctx.moveTo(x + cw, y);
    ctx.lineTo(x, y + ch);
    ctx.stroke();
  }

  // 企鵝
  const px = bx + (v.x + 0.5) * tw - gap / 2;
  const py = by + (v.y + 0.5) * th + th * 0.36;
  const size = Math.min(th * 0.85, tw * 0.9);
  ctx.save();
  if (v.sunk > 0) {
    ctx.beginPath();
    ctx.rect(0, 0, w, py - th * 0.12);
    ctx.clip();
  } else {
    ctx.fillStyle = 'rgb(0 13 18 / 0.35)';
    ctx.beginPath();
    ctx.ellipse(px, py - 1, size * 0.34, size * 0.08, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  penguin(ctx, px, py + v.sunk * size * 1.1, size, v.pose);
  ctx.restore();
  if (v.think) {
    ctx.font = `800 ${wide ? 24 : 19}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK.bg;
    const ty = Math.max(by + 18, py - size + 8);
    ctx.lineJoin = 'round';
    ctx.strokeText(v.think, px + size * 0.42, ty);
    ctx.fillStyle = INK.white;
    ctx.fillText(v.think, px + size * 0.42, ty);
  }

  // 成績
  const rate = v.rates[v.at];
  const pct = `${Math.round(rate * 100)}%`;
  const first = v.firstWin && STOPS[v.at] >= v.firstWin ? `第 ${v.firstWin} 回合第一次走到終點` : v.at ? '到現在一次都沒走到終點' : '還沒開始學，整張表都是 0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (!wide) {
    ctx.fillStyle = INK.white;
    ctx.font = `800 20px ${MONO}`;
    ctx.fillText(pct, 0, 20);
    const at = ctx.measureText(pct).width + 8;
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('成功率', at, 19);
    ctx.textAlign = 'right';
    ctx.fillText(first, w, 19);
    return;
  }
  const x0 = box[2] + 38;
  ctx.fillStyle = INK.white;
  ctx.font = `800 46px ${MONO}`;
  ctx.fillText(pct, x0, 42);
  const at = ctx.measureText(pct).width + 12;
  ctx.font = `15px ${MONO}`;
  ctx.fillText('成功率', x0 + at, 41);
  ctx.fillStyle = INK.dim;
  ctx.font = `14px ${MONO}`;
  ctx.fillText(first, x0, 72);
  const ax = axes(ctx, {
    box: [x0 - 4, 92, w - x0 - 8, h - 92],
    x: [0, STOPS.length - 1],
    y: [0, 1.04],
    yticks: [0, 0.5, 1],
    yformat: (y) => `${y * 100}%`,
    xticks: [0, 53, 100, 300, 2000].map((n) => STOPS.indexOf(n)),
    xformat: (i) => String(STOPS[i]),
    xlabel: 'episodes',
  });
  const xs = STOPS.map((_, i) => i);
  ax.line(xs, v.rates, { color: INK.line, width: 2.5 });
  ax.line(xs.slice(0, v.at + 1), v.rates.slice(0, v.at + 1), { color: INK.cyan, width: 3 });
  ax.scatter([v.at], [rate], { color: INK.white, r: 6 });
}

function arrow(ctx: Ctx, x: number, y: number, a: number, r: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate([Math.PI, Math.PI / 2, 0, -Math.PI / 2][a]);
  ctx.beginPath();
  ctx.moveTo(r * 1.15, 0);
  ctx.lineTo(-r * 0.75, -r);
  ctx.lineTo(-r * 0.75, r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function fish(ctx: Ctx, x: number, y: number, size: number, t: number) {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 2.4) * size * 0.03);
  ctx.rotate(-0.16);
  ctx.scale(size / 100, size / 100);
  ctx.fillStyle = INK.orange;
  ctx.beginPath();
  ctx.moveTo(-42, 0);
  ctx.bezierCurveTo(-24, -26, 14, -24, 26, 0);
  ctx.bezierCurveTo(14, 24, -24, 26, -42, 0);
  ctx.moveTo(18, 0);
  ctx.lineTo(46, -20);
  ctx.quadraticCurveTo(38, 0, 46, 20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#b8481c';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(-22, 0, 13, -0.9, 0.9);
  ctx.moveTo(2, -7);
  ctx.lineTo(2, 7);
  ctx.moveTo(12, -5);
  ctx.lineTo(12, 5);
  ctx.stroke();
  ctx.fillStyle = '#04222b';
  ctx.beginPath();
  ctx.arc(-26, -5, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export default defineCell({
  ask: '沒人教路，它怎麼走到終點？',
  invite: '把 `episodes` 慢慢往右拖，看亮光從哪裡開始。',
  code: `
    env = gym.make("FrozenLake-v1", is_slippery=[[slip]])
    Q = np.zeros((n_states, n_actions))
    alpha, gamma = [[alpha]], [[gamma]]
    epsilon = 1.0  # 一開始全靠亂試
    episodes = [[ep]]
    for ep in range(episodes):
        s2, r, terminated, truncated, _ = env.step(a)
        Q[s, a] += alpha * (r + gamma * np.max(Q[s2]) - Q[s, a])
  `,
  params: {
    slip: flag(false, { label: '冰面會不會打滑' }),
    alpha: num(0.8, { values: [0.1, 0.2, 0.4, 0.6, 0.8, 1], label: '學習率', show: (v) => (v === 1 ? '1.0' : String(v)) }),
    gamma: num(0.95, { values: [0.5, 0.7, 0.8, 0.9, 0.95, 0.99], label: '折扣：每多走一步，分數就乘這個數', show: String }),
    ep: num(40, { values: STOPS, label: '練習幾回合' }),
  },
  height: 340,
  demo: [{ set: 'ep', to: 120, ms: 2600, hold: 2600 }],
  note: '規則照 gymnasium 的 FrozenLake，學習的迴圈照 notebook，亂數種子固定，所以每次拖都是同一段歷史。一格切成上下左右四塊，顏色是 Q[s, a]，箭頭是最大的那個。成功率是照箭頭走的精確機率，不是抽樣。點任何一格，讓企鵝從那裡出發。',
  leaves: '湖只有 16 格，一張表記得完。桿子的角度有無限多種，表要多大？',

  run(out) {
    let book = album({ gamma: 0.95, alpha: 0.8, slippery: false, seed: SEED });
    const rng = createRng(5);
    const view: View = { Q: book.tables[0], rates: book.rates, at: 0, firstWin: null, x: 0, y: 0, pose: {}, sunk: 0, think: null, t: 0 };
    const stage = out.canvas({ height: [250, 400], label: '結冰的湖' }, (ctx, w, h) => draw(ctx, w, h, view));

    let from = 0;
    let s = 0;
    let to = 0;
    let act = 0;
    let slid = false;
    let bumps = 0;
    let clock = 0;
    let mode: 'think' | 'walk' | 'end' = 'think';
    const xy = (k: number) => [k % N, Math.floor(k / N)];
    const restart = (k = from) => {
      s = to = k;
      [view.x, view.y] = xy(s);
      Object.assign(view, { sunk: 0, think: null });
      view.pose = { turn: 0 };
      bumps = 0;
      clock = 0;
      mode = 'think';
    };

    out.loop((dt) => {
      view.t += dt;
      clock += dt;
      if (mode === 'think') {
        if (clock < 0.12) return;
        // 走太久或一直撞牆：看著你，然後從頭來
        if (bumps >= 5) {
          view.pose = { turn: 0, look: 0.4 };
          view.think = '?';
          if (clock > 1.5) restart();
          return;
        }
        act = argmax(view.Q, s);
        to = step(s, act, out.values.slip, rng);
        slid = to !== move(s, act);
        if (to === s) bumps++;
        mode = 'walk';
        clock = 0;
        return;
      }
      if (mode === 'walk') {
        const span = slid ? 0.34 : 0.26;
        const k = Math.min(1, clock / span);
        const [x0, y0] = xy(s);
        const [x1, y1] = xy(to);
        const [dx, dy] = MOVES[act];
        const face: Pose = { turn: dx * 0.9, back: dy < 0 };
        if (to === s && !slid) {
          // 撞牆：往外頂一下彈回來
          const push = Math.sin(k * Math.PI) * 0.16;
          view.x = x0 + dx * push;
          view.y = y0 + dy * push;
          view.pose = { ...face, squash: push * 3, eyes: k > 0.4 ? 'shut' : 'open' };
        } else {
          const e = slid ? ease.outCubic(k) : ease.inOutQuad(k);
          view.x = x0 + (x1 - x0) * e;
          view.y = y0 + (y1 - y0) * e - (slid ? 0 : Math.sin(k * Math.PI) * 0.05);
          view.pose = slid ? { ...face, lean: 0.3 * Math.sin(k * Math.PI), wings: 1.4, eyes: 'wide' } : { ...face, steps: k < 0.5 ? [1, 0] : [0, 1], wings: 0.25 };
        }
        if (k < 1) return;
        s = to;
        clock = 0;
        mode = isOver(s) ? 'end' : 'think';
        return;
      }
      // 掉進洞裡，或拿到魚
      if (isHole(s)) {
        view.sunk = Math.min(1, clock * 2.6);
        view.pose = { wings: 1.7, eyes: 'wide', beak: 1 };
        if (clock > 1) restart();
      } else {
        view.y = xy(s)[1] - Math.abs(Math.sin(clock * 7)) * 0.22;
        view.pose = { eyes: 'happy', wings: 1.5 };
        if (clock > 1.4) restart();
      }
    });

    stage.tap((p) => {
      const { box, tile } = lake(stage.width, stage.height);
      const c = Math.floor((p.x - box[0]) / tile[0]);
      const r = Math.floor((p.y - box[1]) / tile[1]);
      if (c < 0 || c >= N || r < 0 || r >= N || isOver(r * N + c)) return;
      from = r * N + c;
      restart();
      sound.tone({ freq: 420, to: 560, release: 0.06, gain: 0.05 });
    });

    let won = false;
    return (v, changed) => {
      if (changed.some((c) => c !== 'ep')) book = album({ gamma: v.gamma, alpha: v.alpha, slippery: v.slip, seed: SEED });
      view.rates = book.rates;
      view.firstWin = book.firstWin;
      view.at = STOPS.indexOf(v.ep);
      view.Q = book.tables[view.at];
      if (changed.includes('slip') || bumps || stray(view.Q, v.slip, from, s, to)) restart();
      const rate = view.rates[view.at];
      const seen = !!book.firstWin && v.ep >= book.firstWin;
      if (seen && !won && !v.slip) sound.chord(['E5', 'B5'], { strum: 0.07 });
      won = seen && !v.slip;
      stage.label = `4×4 的冰湖，練習 ${v.ep} 回合後，照表走的成功率 ${Math.round(rate * 100)}%`;
      out.say(verdict(v, { rate, seen, start: value(view.Q, 0) }, changed.length === 1 && changed[0] === 'gamma'));
    };
  },
});
