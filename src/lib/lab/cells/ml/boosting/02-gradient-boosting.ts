import { damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import data from '@/lib/lab/boosting/data/curve.json';
import { folk, leafGreen } from '@/lib/lab/boosting/folk';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { axes, MONO, SANS, type Axes, type Ctx } from '@/lib/lab/plot';

const N = data.y.length;
const XS = Array.from({ length: N }, (_, i) => (10 * i) / (N - 1));
const TRUTH = (x: number) => Math.sin(x) + 0.3 * x;
export const mean = (a: ArrayLike<number>) => Array.from(a).reduce((s, v) => s + v, 0) / a.length;

/** DecisionTreeRegressor：把 [from, to) 切成一段一段，每段填平均。X 只有一欄而且排好了，切點就是切在第幾個 */
export function fitTree(target: ArrayLike<number>, depth: number, out = new Float64Array(target.length), from = 0, to = target.length): Float64Array {
  let total = 0;
  for (let i = from; i < to; i++) total += target[i];
  let best = { gain: (total * total) / (to - from) + 1e-12, at: -1 };
  if (depth > 0) {
    let left = 0;
    for (let i = from + 1; i < to; i++) {
      left += target[i - 1];
      const gain = left ** 2 / (i - from) + (total - left) ** 2 / (to - i);
      if (gain > best.gain) best = { gain, at: i };
    }
  }
  if (best.at < 0) return out.fill(total / (to - from), from, to);
  fitTree(target, depth - 1, out, from, best.at);
  return fitTree(target, depth - 1, out, best.at, to);
}

/** notebook 的那個迴圈。patches[k] 是第 k 棵樹真的補上去的量（已經乘過學習率） */
export function boost(y: number[], n: number, lr: number, depth: number) {
  const pred = new Float64Array(y.length).fill(mean(y));
  const patches: Float64Array[] = [];
  for (let step = 0; step < n; step++) {
    const patch = fitTree(y.map((v, i) => v - pred[i]), depth).map((v) => v * lr);
    patch.forEach((v, i) => (pred[i] += v));
    patches.push(patch);
  }
  return { pred, patches, mse: mean(y.map((v, i) => (v - pred[i]) ** 2)) };
}

/** 雜訊本身的 MSE：notebook 加的是標準差 0.3 的雜訊 */
const NOISE = 0.09;
/** 線已經在跟著雜訊抖了 */
export const memorized = (mse: number) => mse < 0.025;
const tallest = (patch: Float64Array) => Math.max(...patch.map(Math.abs));
/** 換了設定之後那句話 */
export function remark(lr: number, depth: number, { patches, mse }: Pick<ReturnType<typeof boost>, 'patches' | 'mse'>): string | null {
  const n = patches.length;
  const err = mse.toFixed(3);
  if (n === 0) return '一棵樹都沒有，就全部猜平均。紅色的棒子是它欠的。';
  if (memorized(mse)) return `MSE 只剩 ${err}，可是線在抖。它連雜訊都背起來了，虛線才是真的。`;
  if (lr <= 0.1 && n < 30 && n !== 3 && mse > NOISE) return `一次只補 ${Math.round(lr * 100)}%，${n} 棵之後 MSE 還有 ${err}。學得慢，就要種得多。`;
  if (n < 12 && mse < NOISE) return `MSE ${err}，比雜訊本身的 0.09 還低。再補下去，補的就是雜訊了。`;
  if (n >= 12) {
    const [first, last] = [patches[0], patches[n - 1]].map((p) => tallest(p).toFixed(2));
    return `第 1 棵最多補 ${first}，第 ${n} 棵最多補 ${last}。${mse < NOISE ? '補的多半是雜訊了。' : '還沒補完，再加幾棵。'}`;
  }
  if (depth === 1) return '一棵只切一刀，照樣補得起來，只是要多找幾棵。';
  if (n > 3) return `第 ${n} 棵樹沒看過答案，它看的是前面 ${n - 1} 棵剩下的錯。`;
  return null;
}

interface Carrier {
  /** 第幾棵樹（從 0 數） */
  k: number;
  x: number;
  walk: number;
}
export interface View {
  y: number[];
  shown: Float64Array;
  patches: Float64Array[];
  mse: number;
  crew: Carrier[];
  /** 真正的曲線要不要現身 0～1 */
  truth: number;
  /** 指著或抓著哪個點 */
  hot: number;
  moved: boolean;
}

/** 扛板隊伍排得下幾個、每個多寬。first 是永遠留在隊伍最前面的幾棵：有它們在，才看得出後面的板子有多扁 */
export const crewLayout = (w: number) => {
  const [slots, first] = w >= 640 ? [8, 2] : [4, 1];
  return { slots, first, pitch: w / slots, board: w / slots - (w >= 640 ? 18 : 12) };
};
/** 種了 n 棵的時候，隊伍裡站的是哪幾棵 */
export const crewOf = (w: number, n: number): number[] => {
  const { slots, first } = crewLayout(w);
  return Array.from({ length: Math.min(n, slots) }, (_, i) => (i < first || n <= slots ? i : n - slots + i));
};
const crewHeight = (w: number) => (w >= 640 ? 104 : 96);

export function draw(ctx: Ctx, w: number, h: number, v: View): Axes {
  const wide = w >= 640;
  const strip = crewHeight(w);
  const ax = axes(ctx, { box: [0, 0, w, h - strip - 6], x: [-0.15, 10.15], y: [-0.9, 4.6], xticks: false, yticks: [0, 2, 4] });

  // 還沒補好的：每個點到線的距離
  ctx.strokeStyle = INK.red;
  ctx.lineWidth = wide ? 2.5 : 1.8;
  ctx.beginPath();
  v.y.forEach((y, i) => {
    ctx.moveTo(ax.px(XS[i]), ax.py(y));
    ctx.lineTo(ax.px(XS[i]), ax.py(v.shown[i]));
  });
  ctx.stroke();

  if (v.truth > 0.02) {
    ax.curve(TRUTH, { color: INK.white, width: 2, dash: [5, 6], alpha: v.truth });
  }
  const half = 5 / (N - 1);
  ctx.strokeStyle = INK.green;
  ctx.lineWidth = wide ? 4 : 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  v.shown.forEach((y, i) => {
    ctx.lineTo(ax.px(XS[i] - half), ax.py(y));
    ctx.lineTo(ax.px(XS[i] + half), ax.py(y));
  });
  ctx.stroke();
  ax.scatter(XS, v.y, { r: wide ? 3.4 : 2.6, color: INK.text });
  if (v.hot >= 0) {
    ctx.strokeStyle = INK.touch;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ax.px(XS[v.hot]), ax.py(v.y[v.hot]), 9, 0, Math.PI * 2);
    ctx.stroke();
  }

  const n = v.patches.length;
  const left = ax.inner[0] + (wide ? 16 : 10);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.white;
  ctx.font = `900 ${wide ? 52 : 34}px ${SANS}`;
  ctx.fillText(v.mse.toFixed(3), left, wide ? 50 : 36);
  ctx.font = `${wide ? 14 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText(`${n} 棵樹之後的 MSE`, left, wide ? 72 : 56);

  // 扛板隊伍：板子上畫的就是那棵樹補上去的形狀，全部同一個比例，才看得出越來越扁
  const { board } = crewLayout(w);
  const top = h - strip + 4;
  const tall = 38;
  const most = 1.15;
  for (const c of v.crew) {
    const patch = v.patches[c.k];
    if (!patch) continue;
    const x = c.x - board / 2;
    const zero = top + tall / 2;
    folk(ctx, { x: c.x, y: h - 2, h: wide ? 56 : 48, kind: c.k % 4, color: leafGreen(c.k), up: 0.62, both: true, stride: c.walk > 0.02 ? c.x / 9 : undefined, look: c.walk > 0.02 ? -1 : 0, mood: 'happy' });
    ctx.fillStyle = INK.raise;
    ctx.fillRect(x, top, board, tall);
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, Math.round(zero) + 0.5);
    ctx.lineTo(x + board, Math.round(zero) + 0.5);
    ctx.stroke();
    ctx.fillStyle = INK.green;
    ctx.beginPath();
    ctx.moveTo(x, zero);
    patch.forEach((p, i) => {
      const y = zero - Math.max(-1, Math.min(1, p / most)) * (tall / 2 - 1);
      ctx.lineTo(x + (board * i) / N, y);
      ctx.lineTo(x + (board * (i + 1)) / N, y);
    });
    ctx.lineTo(x + board, zero);
    ctx.fill();
    ctx.fillStyle = INK.dim;
    ctx.font = `12px ${MONO}`;
    ctx.textAlign = 'left';
    ctx.fillText(`${c.k + 1}`, x + 2, h - 6);
  }
  return ax;
}

export default defineCell({
  ask: '一棵樹只補一點，補得完嗎？',
  invite: '把 `range(3)` 裡的 3 往右拖，一棵一棵加上去。',
  code: `
    pred = np.full_like(y, y.mean())  # 第 0 步：全部猜平均
    lr = [[lr]]

    for step in range([[n]]):
        residual = y - pred  # 還沒修好的部分
        stump = DecisionTreeRegressor(max_depth=[[depth]]).fit(X, residual)
        pred = pred + lr * stump.predict(X)  # 補上去
  `,
  params: {
    lr: num(0.5, { values: [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], label: '學習率，每棵樹採納幾成', show: String }),
    n: num(3, { min: 0, max: 60, label: '種幾棵樹' }),
    depth: num(2, { min: 1, max: 5, label: '每棵樹最多幾層' }),
  },
  height: 340,
  demo: [{ set: 'n', to: 24, ms: 2200, hold: 1400 }],
  note: '資料就是 notebook 那 120 個點，MSE 也和它印的一樣。每個點都可以直接往上、往下拖。板子上的形狀是那棵樹補上去的量，全部用同一個比例畫。',
  leaves: '每棵樹都追著剩下的錯跑。只有五、六個人喊錯的地方，也要照單全收嗎？',

  run(out) {
    const y = [...data.y];
    const { lr, n, depth } = out.values;
    let now = boost(y, n, lr, depth);
    const view: View = { y, shown: Float64Array.from(now.pred), patches: now.patches, mse: now.mse, crew: [], truth: 0, hot: -1, moved: false };
    let ax: Axes;
    const stage = out.canvas({ height: [300, 380], label: '逐步補上殘差' }, (ctx, w, h) => {
      ax = draw(ctx, w, h, view);
    });
    /** 第 k 棵樹該站在哪 */
    const spot = (k: number) => {
      const at = crewOf(stage.width, view.patches.length).indexOf(k);
      return at < 0 ? -100 : (at + 0.5) * crewLayout(stage.width).pitch;
    };
    let wantTruth = 0;

    out.loop((dt) => {
      let busy = false;
      const k = out.reduced ? 1e3 : 16;
      view.shown.forEach((v, i) => {
        view.shown[i] = damp(v, now.pred[i], k, dt);
        busy ||= Math.abs(view.shown[i] - now.pred[i]) > 0.002;
      });
      for (const c of view.crew) {
        const to = spot(c.k);
        const next = damp(c.x, to, out.reduced ? 1e3 : 9, dt);
        c.walk = Math.min(1, Math.abs(next - c.x) / 1.2);
        c.x = next;
        busy ||= Math.abs(c.x - to) > 0.4;
        if (!busy) c.walk = 0;
      }
      view.crew = view.crew.filter((c) => c.x > -90);
      view.truth = damp(view.truth, wantTruth, 6, dt);
      busy ||= Math.abs(view.truth - wantTruth) > 0.01;
      if (!busy) return false;
    });

    const near = (p: { x: number; y: number }) => {
      let best = { d: 26, i: -1 };
      y.forEach((v, i) => {
        const d = Math.hypot(p.x - ax.px(XS[i]), p.y - ax.py(v));
        if (d < best.d) best = { d, i };
      });
      return best.i;
    };
    let held = -1;
    let pulled = false;
    /** 最近拉歪的是哪個點 */
    let odd = -1;
    /** 圖上改的是資料，不是程式碼，所以話要自己說 */
    const chase = () => {
      const far = Math.abs(y[odd] - data.y[odd]);
      const owed = Math.abs(y[odd] - now.pred[odd]);
      if (far < 0.5) return '再拉遠一點，看後面的樹追不追。';
      if (owed < far * 0.35) return '它追過去了，再離譜的點也照補。點那個點一下就放回去。';
      return `這個點還欠 ${owed.toFixed(1)}。樹種多一點、切深一點，看它們追不追。`;
    };
    const rerun = () => {
      const v = out.values;
      now = boost(y, v.n, v.lr, v.depth);
      view.patches = now.patches;
      view.mse = now.mse;
    };
    stage.drag({
      start: (p) => {
        held = near(p);
        view.hot = held;
        pulled = false;
        return held >= 0;
      },
      move: (p) => {
        const to = Math.max(-0.8, Math.min(4.5, ax.at(p).y));
        if (!pulled && Math.abs(ax.py(to) - ax.py(y[held])) < 4) return; // 手抖不算拉
        pulled = true;
        y[held] = to;
        odd = held;
        view.moved = true;
        rerun();
        out.say(chase());
      },
      end: (_, cancelled) => {
        // 只點一下：拉歪的點放回原位
        if (!pulled && !cancelled && y[held] !== data.y[held]) {
          y[held] = data.y[held];
          view.moved = y.some((v, i) => v !== data.y[i]);
          rerun();
          const { lr, depth } = out.values;
          out.say(view.moved ? '放回去了。' : remark(lr, depth, now));
        }
        held = -1;
        view.hot = -1;
      },
    });
    stage.hover((p) => {
      if (held >= 0) return;
      view.hot = p ? near(p) : -1;
      stage.canvas.style.cursor = view.hot >= 0 ? 'ns-resize' : '';
    });

    return ({ lr, n, depth }) => {
      const before = view.patches.length;
      // 按了復原，拉歪的點也要放回去
      if (view.moved && lr === 0.5 && n === 3 && depth === 2) {
        data.y.forEach((v, i) => (y[i] = v));
        view.moved = false;
      }
      rerun();
      view.crew = view.crew.filter((c) => c.k < n);
      for (const k of crewOf(stage.width, n)) {
        if (view.crew.some((c) => c.k === k)) continue;
        // 第一次畫就已經在位子上，之後加的從右邊走進來
        view.crew.push({ k, x: before === n || out.reduced ? spot(k) : Math.max(spot(k), stage.width + 40 + (k - before) * 30), walk: 1 });
      }
      view.crew.sort((a, b) => a.k - b.k);
      if (n > before) sound.tone({ freq: 150 + (n % 8) * 14, type: 'triangle', attack: 0.001, release: 0.07, gain: 0.12, id: 'plank' });

      wantTruth = memorized(now.mse) ? 0.9 : 0;
      stage.label = `${n} 棵樹、學習率 ${lr}，MSE ${now.mse.toFixed(3)}`;
      out.say(view.moved ? chase() : remark(lr, depth, now));
    };
  },
});
