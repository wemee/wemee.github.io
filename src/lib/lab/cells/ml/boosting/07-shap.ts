import { clamp, damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import { three80, VALUES } from '@/lib/lab/boosting/cancer';
import { folk } from '@/lib/lab/boosting/folk';
import { Booster } from '@/lib/lab/boosting/gbdt';
import { ORDERS, shapley, values8, walk } from '@/lib/lab/boosting/treeshap';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num } from '@/lib/lab/live/params';
import { MONO, SANS, type Box, type Ctx } from '@/lib/lab/plot';

export const FEATURES = [
  { name: '凹點', full: 'worst concave points', color: INK.magenta, show: (v: number) => v.toFixed(2) },
  { name: '周長', full: 'worst perimeter', color: INK.blue, show: (v: number) => v.toFixed(0) },
  { name: '紋理', full: 'worst texture', color: INK.green, show: (v: number) => v.toFixed(1) },
] as const;

let ready: { model: Booster; test: ReturnType<typeof three80>['test'] } | undefined;
export function trained() {
  if (!ready) {
    const { train, test } = three80();
    const model = new Booster(train, { eta: 0.3, depth: 3, lambda: 1 });
    for (let i = 0; i < 200; i++) model.step();
    ready = { model, test };
  }
  return ready;
}
export const nodesOf = (row: number) => values8(trained().model, trained().test, row);
const count = (s: number) => (s & 1) + ((s >> 1) & 1) + ((s >> 2) & 1);

export interface View {
  row: number;
  /** 八個組合的分數，正在滑向目標 */
  v: number[];
  /** 現在走過的順序，最多三個 */
  path: number[];
  /** 樹人在第幾段的哪裡（0～path.length） */
  pos: number;
  /** 走完的路線，記的是 ORDERS 的編號 */
  done: number[];
  /** 剛走完在慶祝，還沒回起點 */
  rest: number;
  hot: number;
}

/** 桌機：左邊爬山、右邊記帳；手機：上面爬山、下面記帳 */
export function layout(w: number, h: number): { wide: boolean; map: Box; book: Box } {
  const wide = w >= 640;
  if (wide) return { wide, map: [0, 0, w * 0.58, h], book: [w * 0.58 + 40, 0, w * 0.42 - 40, h] };
  const mh = h - 138;
  return { wide, map: [0, 0, w, mh], book: [0, mh + 8, w, 130] };
}
/** 記帳本的三列，也是三顆按鈕 */
export function rowsOf(w: number, h: number): Box[] {
  const { wide, book: [x, y, bw, bh] } = layout(w, h);
  const head = wide ? 30 : 0;
  const rh = (bh - head) / 3;
  return [0, 1, 2].map((f) => [x, y + head + f * rh, bw, rh - (wide ? 12 : 6)]);
}
export function spots(w: number, h: number, v: readonly number[]) {
  const { wide, map: [x, y, mw, mh] } = layout(w, h);
  const top = y + (wide ? 90 : 76);
  const bottom = y + mh - (wide ? 34 : 24);
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const span = Math.max(1.5, hi - lo);
  const mid = (hi + lo) / 2;
  const left = x + (wide ? 34 : 24);
  const right = x + mw - (wide ? 34 : 24);
  const Y = (m: number) => bottom - ((m - mid) / span + 0.5) * (bottom - top);
  return { at: Array.from({ length: 8 }, (_, s) => ({ x: left + ((right - left) * count(s)) / 3, y: Y(v[s]) })), zero: Y(0) };
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const signed = (v: number, d = 2) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(d)}`;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, map, book } = layout(w, h);
  const { at, zero: even } = spots(w, h, v.v);
  const [mx, my, mw, mh] = map;

  // 一半一半的線：在上面偏良性，在下面偏惡性
  if (even > my + 14 && even < my + mh - 6) {
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(mx, Math.round(even) + 0.5);
    ctx.lineTo(mx + mw, Math.round(even) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `${wide ? 13 : 12}px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('偏良性', mx + mw, even - 6);
    ctx.fillText('偏惡性', mx + mw, even + 17);
  }

  // 八個營地之間的十二段路，顏色是「走這段的是誰」
  ctx.lineCap = 'round';
  const walked = new Set(v.path.map((f, k) => `${v.path.slice(0, k).reduce((s, g) => s | (1 << g), 0)}-${f}`));
  const been = new Set(v.done.flatMap((r) => ORDERS[r].map((f, k) => `${ORDERS[r].slice(0, k).reduce((s, g) => s | (1 << g), 0)}-${f}`)));
  for (let s = 0; s < 8; s++) {
    for (let f = 0; f < 3; f++) {
      if (s & (1 << f)) continue;
      const a = at[s];
      const b = at[s | (1 << f)];
      const key = `${s}-${f}`;
      ctx.strokeStyle = FEATURES[f].color;
      ctx.globalAlpha = walked.has(key) ? 1 : been.has(key) ? 0.62 : 0.26;
      ctx.lineWidth = walked.has(key) ? (wide ? 8 : 6) : been.has(key) ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  at.forEach((p, s) => {
    ctx.fillStyle = INK.bg;
    ctx.strokeStyle = s === 0 || s === 7 ? INK.white : '#7d9aa2';
    ctx.lineWidth = s === 0 || s === 7 ? 3 : 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, s === 0 || s === 7 ? 7 : 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  // 樹人站在哪
  const k = Math.min(v.path.length, Math.floor(v.pos));
  const camp = (n: number) => at[v.path.slice(0, n).reduce((s, f) => s | (1 << f), 0)];
  const a = camp(k);
  const b = camp(Math.min(v.path.length, k + 1));
  const t = v.pos - k;
  const px = a.x + (b.x - a.x) * t;
  const py = a.y + (b.y - a.y) * t;
  const moving = v.pos < v.path.length - 0.001;

  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  /** 字壓在路上也讀得到 */
  const label = (p: { x: number; y: number }, text: string, align: CanvasTextAlign, size: number) => {
    ctx.font = `700 ${size}px ${SANS}`;
    ctx.textAlign = align;
    ctx.strokeStyle = INK.bg;
    ctx.lineWidth = 6;
    ctx.strokeText(text, p.x, p.y);
    ctx.fillStyle = INK.white;
    ctx.fillText(text, p.x, p.y);
  };
  const down = v.v[7] < v.v[0];
  const size = wide ? 15 : 13;
  const p1 = sigmoid(v.v[7]);
  const sure = Math.floor(Math.max(p1, 1 - p1) * 1000) / 10;
  label({ x: at[7].x + 7, y: Math.min(my + mh - 2, at[7].y + size + 12) }, `${p1 > 0.5 ? '良性' : '惡性'} ${sure.toFixed(1)}%`, 'right', size);
  // 往下走的時候寫在右上，往上走就寫在腳下，才不會壓到路
  // 樹人剛走開的時候頭上的數字會撞到這幾個字，先不寫
  if (v.pos < 0.04 || v.pos > 0.95) label(down ? { x: at[0].x + (wide ? 36 : 28), y: at[0].y - (wide ? 24 : 20) } : { x: at[0].x - 7, y: Math.min(my + mh - 2, at[0].y + size + 12) }, '什麼都不知道', 'left', size);
  const tall = wide ? 54 : 44;
  folk(ctx, { x: px, y: py - 4, h: tall, look: moving ? 1 : 0, stride: moving ? v.pos * 16 : undefined, mood: v.path.length === 3 && !moving ? 'happy' : 'calm' });
  // 頭上的數字：現在猜到幾分
  const score = a.x === b.x ? v.v[v.path.slice(0, k).reduce((s, f) => s | (1 << f), 0)] : undefined;
  const from = v.v[v.path.slice(0, k).reduce((s, f) => s | (1 << f), 0)];
  const to = v.v[v.path.slice(0, k + 1).reduce((s, f) => s | (1 << f), 0)];
  label({ x: clamp(px, mx + 24, mx + mw - 26), y: py - tall - 13 }, signed(score ?? from + (to - from) * t), 'center', wide ? 22 : 17);

  // 記帳本
  const [bx, by, bw] = book;
  const average = v.done.length ? [0, 1, 2].map((f) => v.done.reduce((s, r) => s + walk(v.v, ORDERS[r])[f], 0) / v.done.length) : null;
  const all = ORDERS.map((o) => walk(v.v, o));
  const most = Math.max(0.5, ...all.flat().map(Math.abs));
  if (wide) {
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'left';
    ctx.fillText('誰先進來？', bx, by + 14);
    ctx.textAlign = 'right';
    ctx.fillText(v.done.length === 6 ? '六條路平均＝SHAP' : `走過 ${v.done.length} / 6 條路，平均`, bx + bw, by + 14);
  }
  const boxes = rowsOf(w, h);
  FEATURES.forEach((f, i) => {
    const [x, y, rw, rh] = boxes[i];
    const open = !v.path.includes(i) || v.path.length === 3;
    const bwid = wide ? 104 : 84;
    // 按鈕：讓這個特徵進場
    ctx.strokeStyle = open ? INK.touch : INK.line;
    ctx.lineWidth = 2;
    ctx.fillStyle = v.hot === i && open ? '#3a3f1c' : INK.well;
    ctx.fillRect(x + 1, y + 1, bwid, rh - 2);
    ctx.strokeRect(x + 1, y + 1, bwid, rh - 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = f.color;
    ctx.font = `700 ${wide ? 18 : 15}px ${SANS}`;
    ctx.fillText(f.name, x + (wide ? 14 : 9), y + rh / 2 - (wide ? 11 : 0));
    ctx.fillStyle = INK.text;
    ctx.font = `${wide ? 14 : 12}px ${MONO}`;
    if (wide) ctx.fillText(f.show(VALUES[v.row][i]), x + 14, y + rh / 2 + 13);
    else {
      ctx.textAlign = 'right';
      ctx.fillText(f.show(VALUES[v.row][i]), x + bwid - 7, y + rh / 2 + 1);
    }
    // 六條路各推了多少
    const gx = x + bwid + (wide ? 18 : 12);
    const gw = rw - bwid - (wide ? 18 + 78 : 12 + 58);
    const zero = y + rh / 2;
    const half = rh / 2 - 3;
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, Math.round(zero) + 0.5);
    ctx.lineTo(gx + gw, Math.round(zero) + 0.5);
    ctx.stroke();
    const step = gw / 6;
    v.done.forEach((r, n) => {
      const p = all[r][i];
      ctx.fillStyle = f.color;
      ctx.globalAlpha = n === v.done.length - 1 ? 1 : 0.62;
      const bar = (-p / most) * half;
      ctx.fillRect(gx + n * step + 2, Math.min(zero, zero + bar), step - 4, Math.max(2, Math.abs(bar)));
    });
    ctx.globalAlpha = 1;
    if (average) {
      const my2 = zero - (average[i] / most) * half;
      ctx.strokeStyle = INK.white;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(gx, my2);
      ctx.lineTo(gx + gw, my2);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillStyle = v.done.length === 6 ? INK.white : INK.dim;
      ctx.font = `900 ${wide ? 24 : 17}px ${SANS}`;
      ctx.fillText(signed(average[i]), x + rw, zero);
    }
  });
}

export default defineCell({
  ask: '三個特徵一起猜，功勞怎麼分？',
  invite: '點黃框，選誰先進來。換個順序再走一次。',
  code: `
    three = [27, 22, 21]  # 只留三個特徵
    model.fit(X_train[:, three], y_train)
    explainer = shap.TreeExplainer(model)
    shap_values = explainer.shap_values(X_test[:, three])
    i = [[i]]  # 解釋測試集第幾筆
    [[all|contrib = shap_values[i]]]
  `,
  params: {
    i: num(0, { min: 0, max: 113, label: '解釋測試集的第幾筆' }),
    all: call({ label: '六條路一次走完' }),
  },
  height: 340,
  demo: [{ set: 'all', to: 1, hold: 3400 }],
  note: '模型的設定跟 notebook 一樣，但只拿三個特徵訓練，所以數字跟 30 個特徵的那個不同。高度是 log-odds，正的偏良性。還沒進場的特徵，就照訓練資料的比例兩邊都走再平均，跟 shap.TreeExplainer 的算法一樣。',
  leaves: '每一分都說得清楚了。可是排第一名的模型，上場真的是第一嗎？',

  run(out) {
    const view: View = { row: 0, v: nodesOf(0), path: [], pos: 0, done: [], rest: 0, hot: -1 };
    let target = view.v;
    /** 自動走：排隊等著走的路線 */
    let queue: number[] = [];
    const stage = out.canvas({ height: (w) => (w >= 640 ? [320, 390] : [330, 370]), label: '六條路到同一個終點' }, (ctx, w, h) => draw(ctx, w, h, view));

    const finish = () => {
      const r = ORDERS.findIndex((o) => o.every((f, k) => f === view.path[k]));
      if (!view.done.includes(r)) view.done.push(r);
      view.rest = queue.length ? 0.16 : 1.5;
      if (view.done.length === 6 && !queue.length) sound.chord(['C5', 'E5', 'G5', 'C6'], { strum: 0.06, gain: 0.06 });
      speak();
    };
    const speak = () => {
      const n = view.done.length;
      const s = shapley(target);
      if (n === 6) return out.say(`六條路平均起來就是 SHAP：${FEATURES.map((f, i) => `${f.name} ${signed(s[i])}`).join('、')}。`);
      if (!n) return out.say(null);
      const last = walk(target, ORDERS[view.done[n - 1]]);
      const first = walk(target, ORDERS[view.done[0]]);
      const gap = [0, 1, 2].reduce((a, b) => (Math.abs(last[b] - first[b]) > Math.abs(last[a] - first[a]) ? b : a));
      if (n === 1) out.say('走到了。換另一個順序再走一次，看同一個人推的量會不會變。');
      else out.say(`終點一樣，可是${FEATURES[gap].name}從 ${signed(first[gap])} 變成 ${signed(last[gap])}。早到晚到，功勞就不同。`);
    };
    const enter = (f: number) => {
      if (view.path.length === 3) {
        view.path = [];
        view.pos = 0;
      }
      if (view.path.includes(f)) return;
      view.pos = view.path.length; // 上一段還沒走完就直接到
      view.path = [...view.path, f];
      view.rest = 0;
      sound.pluck(['C4', 'E4', 'G4'][f], { gain: 0.12 });
    };

    out.loop((dt) => {
      let busy = false;
      view.v = view.v.map((a, i) => {
        const to = damp(a, target[i], out.reduced ? 1e3 : 12, dt);
        busy ||= Math.abs(to - target[i]) > 0.004;
        return to;
      });
      const speed = queue.length ? 7 : 2.4;
      if (view.pos < view.path.length) {
        busy = true;
        view.pos = out.reduced ? view.path.length : Math.min(view.path.length, view.pos + speed * dt);
        if (view.pos >= view.path.length && view.path.length === 3) finish();
      } else if (view.path.length === 3) {
        busy = true;
        if ((view.rest -= dt) <= 0) {
          if (queue.length) {
            view.path = [...ORDERS[queue.shift()!]];
            view.pos = 0;
          } else if (view.done.length < 6) {
            view.path = [];
            view.pos = 0;
          } else return false;
        }
      } else if (queue.length) {
        busy = true;
        view.path = [...ORDERS[queue.shift()!]];
        view.pos = 0;
      }
      if (!busy) return false;
    });

    const hit = (p: { x: number; y: number }) => rowsOf(stage.width, stage.height).findIndex(([x, y, , h]) => p.x >= x - 6 && p.x <= x + 116 && p.y >= y - 5 && p.y <= y + h + 5);
    stage.hover((p) => {
      view.hot = p ? hit(p) : -1;
      stage.canvas.style.cursor = view.hot >= 0 ? 'pointer' : '';
    });
    stage.tap((p) => {
      const f = hit(p);
      if (f < 0) return;
      queue = [];
      enter(f);
      if (view.path.length === 1) out.say(`${FEATURES[f].name}先進來。再點下一個。`);
    });

    return ({ i, all }, changed) => {
      if (changed.includes('i')) {
        view.row = i;
        target = nodesOf(i);
        if (changed.length > 1 || out.reduced) view.v = target;
        // 換了人，山就不同，帳要重記；已經走完六條的話新的平均直接給
        if (view.done.length < 6) {
          view.done = [];
          view.path = [];
          view.pos = 0;
        }
      }
      if (changed.includes('all') && all > 0) {
        view.done = [];
        view.path = [];
        view.pos = 0;
        queue = [0, 1, 2, 3, 4, 5];
      } else if (changed.includes('all')) {
        view.done = [];
        view.path = [];
        view.pos = 0;
        queue = [];
      }
      const s = shapley(target);
      stage.label = `第 ${i} 筆：${FEATURES.map((f, k) => `${f.name} ${signed(s[k])}`).join('、')}，模型猜${target[7] > 0 ? '良性' : '惡性'}`;
      if (changed.includes('i') && i > 0) out.say(sigmoid(target[7]) > 0.5 ? `第 ${i} 位偏良性，路是往上爬的。六條路的終點還是同一個。` : `第 ${i} 位偏惡性，路一路往下。看誰推得最用力。`);
      else speak();
    };
  },
});
