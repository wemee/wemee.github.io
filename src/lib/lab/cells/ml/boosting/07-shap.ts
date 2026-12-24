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

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const signed = (v: number, d = 2) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(d)}`;
/** 分數換成「良性 93.1%」的兩截字 */
export function odds(score: number): [string, string] {
  const p = sigmoid(Math.abs(score));
  return [score > 0 ? '良性' : '惡性', p >= 0.9995 ? '>99.9%' : `${(p * 100).toFixed(1)}%`];
}

/** 這麼小的推力在圖上看不出來，不算數 */
const FAINT = 0.05;
/** 換一位病人時的那句話。誰往上推、誰往下拉，照這個人的數字講 */
export function remark(row: number, v: readonly number[]): string {
  const up = v[7] > v[0];
  const toward = up ? 1 : -1;
  const s = shapley(v);
  const names = (want: (push: number) => boolean) => FEATURES.filter((_, f) => want(s[f] * toward)).map((f) => f.name).join('、');
  const [along, against] = [names((x) => x >= FAINT), names((x) => x <= -FAINT)];
  const who = `第 ${row} 位${v[7] > 0 ? '偏良性' : '偏惡性'}`;
  if (against) return `${who}：${along}${up ? '往上推' : '往下拉'}，${against}卻${up ? '往下拉' : '往上推'}。`;
  const straight = ORDERS.every((o) => walk(v, o).every((x) => x * toward > -FAINT));
  if (straight) return `${who}：沒有人唱反調，哪條路都一路往${up ? '上' : '下'}。`;
  return `${who}：平均起來都往${up ? '上推' : '下拉'}，可是有的順序會先繞一段${up ? '下坡' : '上坡'}。`;
}

/** 走完第二條路以後那句話：跟第一條比，誰推的量變最多 */
export function compare(first: readonly number[], now: readonly number[], left: number): string {
  const gap = [0, 1, 2].reduce((a, b) => (Math.abs(now[b] - first[b]) > Math.abs(now[a] - first[a]) ? b : a));
  const [a, b] = [signed(first[gap]), signed(now[gap])];
  // 有的人換了順序也沒差，不能硬說變了
  if (a === b) return `這兩條路，三個人推的量幾乎一樣。還有 ${left} 條沒走，換一條看看。`;
  return `終點一樣，可是${FEATURES[gap].name}從 ${a} 變成 ${b}。早到晚到，功勞就不同。`;
}

/** 桌機：左邊爬山、右邊記帳；手機：上面爬山、下面記帳 */
export function layout(w: number, h: number): { wide: boolean; map: Box; book: Box } {
  const wide = w >= 640;
  if (wide) return { wide, map: [0, 0, w * 0.6, h], book: [w * 0.6 + 32, 0, w * 0.4 - 32, h] };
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

/** 樹人多高、舉的牌子多大。山頂上面要留得下這兩樣 */
const party = (wide: boolean) => (wide ? { tall: 52, sign: [78, 30] } : { tall: 42, sign: [62, 24] });
/** 八個營地。左右各留一條空白給起點、終點的字，路永遠不會走進去 */
export function spots(w: number, h: number, v: readonly number[]) {
  const { wide, map: [x, y, mw, mh] } = layout(w, h);
  const { tall, sign } = party(wide);
  const top = y + tall + sign[1] + 14;
  const bottom = y + mh - (wide ? 26 : 20);
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const span = Math.max(1.5, hi - lo);
  const mid = (hi + lo) / 2;
  const left = x + (wide ? 80 : 66);
  const right = x + mw - (wide ? 92 : 74);
  const Y = (m: number) => bottom - ((m - mid) / span + 0.5) * (bottom - top);
  return { at: Array.from({ length: 8 }, (_, s) => ({ x: left + ((right - left) * count(s)) / 3, y: Y(v[s]) })), zero: Y(0) };
}
/** 圖上所有的字放哪（[x, y, 寬, 高]）。偏良性、偏惡性放在碰不到樹人和起點終點的角落 */
export function signs(w: number, h: number, v: readonly number[]) {
  const { wide, map: [mx, my, mw, mh] } = layout(w, h);
  const { at, zero } = spots(w, h, v);
  const { tall, sign: [sw, sh] } = party(wide);
  const line = wide ? 20 : 17;
  const gap = wide ? 26 : 21;
  const stand = (s: number): Box => [at[s].x - sw / 2 - 12, at[s].y - tall - sh - 8, sw + 24, tall + sh + 14];
  const start: Box = [mx, at[0].y - line - 6, at[0].x - gap - mx, line * 2];
  const end: Box = [at[7].x + gap, at[7].y - line - 6, mx + mw - at[7].x - gap, line * 2];
  /** 樹人站在起點、站在終點時，連牌子佔掉的地方 */
  const folks = [stand(0), stand(7)];
  const taken = [start, end, ...folks];
  const [lw, lh] = wide ? [44, 20] : [40, 18];
  const corner = (y: number): Box => {
    const tries = [mx + mw - lw - 8, mx + 8, mx + (mw - lw) / 2].map((x): Box => [x, y, lw, lh]);
    return tries.find((b) => !taken.some((t) => hits(b, t))) ?? tries[2];
  };
  return {
    start, end, folks,
    good: zero - my >= lh + 8 ? corner(my + 5) : null,
    bad: my + mh - zero >= lh + 8 ? corner(my + mh - lh - 5) : null,
  };
}
export const hits = (a: Box, b: Box) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, map, book } = layout(w, h);
  const { at, zero: even } = spots(w, h, v.v);
  const words = signs(w, h, v.v);
  const [mx, my, mw, mh] = map;

  // 0 以上偏良性、以下偏惡性：底色跟整個模組一樣，青是良性、橘是惡性
  const sea = clamp(even, my, my + mh);
  ctx.fillStyle = '#04363f';
  ctx.fillRect(mx, my, mw, sea - my);
  ctx.fillStyle = '#1b2f31';
  ctx.fillRect(mx, sea, mw, my + mh - sea);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.font = `${wide ? 14 : 12}px ${SANS}`;
  for (const [box, text, color] of [[words.good, '偏良性', INK.cyan], [words.bad, '偏惡性', INK.orange]] as const) {
    if (!box) continue;
    ctx.fillStyle = color;
    ctx.fillText(text, box[0] + box[2] / 2, box[1] + box[3] / 2 + 1);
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
      ctx.globalAlpha = walked.has(key) ? 1 : been.has(key) ? 0.62 : 0.3;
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

  // 起點寫在左邊的空白、終點寫在右邊的空白
  const size = wide ? 15 : 13;
  const pair = (box: Box, align: 'left' | 'right', texts: readonly string[], colors: readonly string[]) => {
    ctx.textAlign = align;
    texts.forEach((text, i) => {
      ctx.font = `700 ${size}px ${SANS}`;
      ctx.fillStyle = colors[i];
      ctx.fillText(text, align === 'left' ? box[0] : box[0] + box[2], box[1] + (box[3] / 2) * (i + 0.5));
    });
  };
  pair(words.start, 'right', ['什麼都', '不知道'], [INK.white, INK.white]);
  pair(words.end, 'left', odds(v.v[7]), [v.v[7] > 0 ? INK.cyan : INK.orange, INK.white]);

  // 樹人站在哪，舉的牌子寫現在猜到幾分
  const k = Math.min(v.path.length, Math.floor(v.pos));
  const camp = (n: number) => v.path.slice(0, n).reduce((s, f) => s | (1 << f), 0);
  const [from, to] = [camp(k), camp(k + 1)];
  const t = v.pos - k;
  const px = at[from].x + (at[to].x - at[from].x) * t;
  const py = at[from].y + (at[to].y - at[from].y) * t;
  const moving = v.pos < v.path.length - 0.001;
  const { tall, sign: [sw, sh] } = party(wide);
  folk(ctx, { x: px, y: py - 4, h: tall, look: moving ? 1 : 0, stride: moving ? v.pos * 16 : undefined, mood: v.path.length === 3 && !moving ? 'happy' : 'calm', up: 1, both: true });
  const board: Box = [px - sw / 2, py - tall - sh - 5, sw, sh];
  ctx.fillStyle = '#f3ead0';
  ctx.beginPath();
  ctx.roundRect(...board, 4);
  ctx.fill();
  ctx.fillStyle = INK.well;
  ctx.textAlign = 'center';
  ctx.font = `900 ${wide ? 21 : 16}px ${SANS}`;
  ctx.fillText(signed(v.v[from] + (v.v[to] - v.v[from]) * t), px, board[1] + sh / 2 + 1);
  ctx.textBaseline = 'alphabetic';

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
    /** 現在這條路是親手點出來的 */
    let byHand = false;
    /** 記帳用的那一下，不是有人按了 contrib */
    let counted = false;
    /** 剛走完的是哪一條，是不是以前走過 */
    let last = { route: 0, again: false };
    const stage = out.canvas({ height: (w) => (w >= 640 ? [320, 390] : [330, 370]), label: '六條路到同一個終點' }, (ctx, w, h) => draw(ctx, w, h, view));

    const finish = () => {
      const route = ORDERS.findIndex((o) => o.every((f, k) => f === view.path[k]));
      last = { route, again: view.done.includes(route) };
      if (!last.again) view.done.push(route);
      view.rest = queue.length ? 0.16 : 1.5;
      if (view.done.length === 6 && !queue.length) sound.chord(['C5', 'E5', 'G5', 'C6'], { strum: 0.06, gain: 0.06 });
      speak();
      // 親手走完一條路也算執行了一次：記下進度，也才有東西可以復原
      if (byHand) {
        byHand = false;
        counted = true;
        out.set('all', out.values.all + 1);
      }
    };
    const speak = () => {
      const n = view.done.length;
      const s = shapley(target);
      if (n === 6) return out.say(`六條路平均起來就是 SHAP：${FEATURES.map((f, i) => `${f.name} ${signed(s[i])}`).join('、')}。`);
      if (!n) return out.say(null);
      if (n === 1) return out.say('走到了。換另一個順序再走一次，看同一個人推的量會不會變。');
      if (last.again) return out.say(`這條走過了。六條路裡還有 ${6 - n} 條沒走。`);
      out.say(compare(walk(target, ORDERS[view.done[0]]), walk(target, ORDERS[last.route]), 6 - n));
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
      byHand = true;
      sound.pluck(['C4', 'E4', 'G4'][f], { gain: 0.12 });
    };
    const home = () => {
      view.path = [];
      view.pos = 0;
    };

    out.loop((dt) => {
      const next = view.v.map((a, i) => damp(a, target[i], out.reduced ? 1e3 : 12, dt));
      const settling = next.some((a, i) => Math.abs(a - target[i]) > 0.004);
      // 停下來的時候要剛好是答案，不能差最後一位
      view.v = settling ? next : target;
      if (view.pos < view.path.length) {
        view.pos = out.reduced ? view.path.length : Math.min(view.path.length, view.pos + (queue.length ? 7 : 2.4) * dt);
        if (view.pos >= view.path.length && view.path.length === 3) finish();
        return;
      }
      const ended = view.path.length === 3;
      if (ended && (view.rest -= dt) > 0) return;
      if (queue.length) {
        view.path = [...ORDERS[queue.shift()!]];
        view.pos = 0;
        byHand = false;
      } else if (ended && view.done.length < 6) home();
      else if (!settling) return false;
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
      const pressed = changed.includes('all') && !counted;
      counted = false;
      if (changed.includes('i')) {
        view.row = i;
        target = nodesOf(i);
        if (changed.length > 1 || out.reduced) view.v = target;
        // 換了人，山就不同，帳要重記；已經走完六條的話新的平均直接給
        if (view.done.length < 6) {
          view.done = [];
          home();
        }
      }
      if (pressed) {
        view.done = [];
        home();
        queue = all ? [0, 1, 2, 3, 4, 5] : [];
      }
      const s = shapley(target);
      stage.label = `第 ${i} 筆：${FEATURES.map((f, k) => `${f.name} ${signed(s[k])}`).join('、')}，模型猜${odds(target[7]).join(' ')}`;
      if (changed.includes('i') && i > 0) out.say(remark(i, target));
      else speak();
    };
  },
});
