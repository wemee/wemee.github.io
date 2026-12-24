import { clamp, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { WINE } from '@/lib/lab/sklearn/data';
import { gini, impurity, leafAt, leaves, replay, score, tree, type Cut, type Node, type Pt } from '@/lib/lab/sklearn/models';
import { css, HUE, mark, plane, wide, WORD, type Plane } from '@/lib/lab/sklearn/plane';

const take = (ids: number[]) => ({ X: ids.map((i) => [WINE.alcohol[i], WINE.phenols[i]] as Pt), y: ids.map((i) => WINE.y[i]) });
export const TRAIN = take(WINE.train);
export const TEST = take(WINE.test);
const FEATURE = ['酒精', '總酚'];
const KIND = ['甲', '乙', '丙'];
const RANGE = [
  [10.9, 15],
  [0.8, 4.05],
] as const;
const STEPS = 82;
/** 刻度 → 真的切在哪 */
export const cutAt = (axis: 0 | 1, t: number) => RANGE[axis][0] + (t / STEPS) * (RANGE[axis][1] - RANGE[axis][0]);

/** 樹的第一刀，八棵都一樣 */
export const FIRST: Cut = replay(TRAIN.X, TRAIN.y, WINE.trees[0]).cut!;
export const LEAST = impurity(TRAIN.X, TRAIN.y, FIRST);
/** 每一欄、每一個位置切下去有多雜 */
const VALLEY = ([0, 1] as const).map((axis) => Array.from({ length: STEPS + 1 }, (_, t) => impurity(TRAIN.X, TRAIN.y, { axis, at: cutAt(axis, t) })));
const ROOT = gini(TRAIN.y.reduce((n, k) => (n[k]++, n), [0, 0, 0]));

const grown = new Map<number, { root: Node; train: number; test: number }>();
export function forest(depth: number) {
  let g = grown.get(depth);
  if (!g) {
    const root = replay(TRAIN.X, TRAIN.y, WINE.trees[depth - 1]);
    const m = tree(root);
    grown.set(depth, (g = { root, train: score(m, TRAIN.X, TRAIN.y), test: score(m, TEST.X, TEST.y) }));
  }
  return g;
}

export interface View {
  mode: 'you' | 'tree';
  axis: 0 | 1;
  t: number;
  depth: number;
  /** 樹切到第幾層了，可以是小數：正在切的那一刀 */
  level: number;
  /** 你試過的位置，兩欄各自記 */
  tried: Set<number>[];
  /** 樹把每個位置試過一輪，試到幾成 */
  scan: number;
  /** 指著平面的哪裡 */
  spot: { x: number; y: number } | null;
  hot: boolean;
}
const STRIP = 40;

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const big = wide(w);
  const side = big ? clamp(w * 0.37, 248, 270) : 0; // 右邊那兩個大數字並排要 220
  const foot = big ? 24 : 98;
  const pl = plane([24, STRIP + 6, w - side - STRIP - 32, h - foot - STRIP - 6], RANGE[0], RANGE[1]);
  const [bx, by, bw, bh] = pl.box;
  const mine: Cut = { axis: v.axis, at: cutAt(v.axis, v.t) };
  const { root } = v.mode === 'you' ? { root: replay(TRAIN.X, TRAIN.y, [[mine.axis, mine.at], 0, 0]) } : forest(v.depth);
  const level = v.mode === 'you' ? 9 : v.level;

  const spot = v.spot && v.mode === 'tree' ? leafAt(root, v.spot.x, v.spot.y) : null;
  const rect = ({ box }: Node) => {
    const x0 = Math.max(bx, pl.px(Math.max(box[0], RANGE[0][0])));
    const x1 = Math.min(bx + bw, pl.px(Math.min(box[2], RANGE[0][1])));
    const y1 = Math.max(by, pl.py(Math.min(box[3], RANGE[1][1])));
    const y0 = Math.min(by + bh, pl.py(Math.max(box[1], RANGE[1][0])));
    return [x0, y1, x1 - x0, y0 - y1] as const;
  };
  const knives: { node: Node; p: number }[] = [];
  const paint = (n: Node) => {
    const p = n.cut ? clamp((level - n.depth) * 1.6, 0, 1) : 0;
    if (n.cut && p > 0) knives.push({ node: n, p });
    if (n.low && n.high && p >= 1) return void (paint(n.low), paint(n.high));
    const all = n.counts.reduce((a, b) => a + b, 0);
    // 越雜的塊越暗
    const sure = all ? n.counts[n.label] / all : 0;
    ctx.fillStyle = css(HUE[n.label], spot && spot !== n ? 0.62 : clamp((1 - sure) * 1.1, 0, 0.62));
    ctx.fillRect(...rect(n));
  };
  paint(root);
  for (const { node, p } of knives) {
    const [x, y, rw, rh] = rect(node);
    ctx.strokeStyle = INK.bg;
    ctx.lineWidth = node.depth ? 4 : 7;
    ctx.beginPath();
    if (node.cut!.axis === 0) {
      const at = pl.px(node.cut!.at);
      ctx.moveTo(at, y);
      ctx.lineTo(at, y + rh * p);
    } else {
      const at = pl.py(node.cut!.at);
      ctx.moveTo(x, at);
      ctx.lineTo(x + rw * p, at);
    }
    ctx.stroke();
  }
  const r = big ? 4 : 3.3;
  TRAIN.X.forEach(([a, b], i) => mark(ctx, pl.px(a), pl.py(b), r, TRAIN.y[i]));
  if (spot) {
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 3;
    const [x, y, rw, rh] = rect(spot);
    ctx.strokeRect(x + 2, y + 2, rw - 4, rh - 4);
  }

  // 兩條邊上：每個位置切下去有多雜。你試過的先有，樹會把剩下的補滿
  const deep = (g: number) => clamp((ROOT - g) / (ROOT - LEAST), 0, 1) * (STRIP - 8);
  for (const axis of [0, 1] as const) {
    const place = (t: number, d: number) => (axis === 0 ? ([pl.px(cutAt(0, t)), by - 6 - d] as const) : ([bx + bw + 6 + d, pl.py(cutAt(1, t))] as const));
    ctx.strokeStyle = INK.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(...place(0, 0));
    ctx.lineTo(...place(STEPS, 0));
    ctx.stroke();
    const upto = v.mode === 'tree' ? v.scan * STEPS : -1;
    ctx.lineWidth = Math.max(2, (axis ? bh : bw) / STEPS - 1);
    VALLEY[axis].forEach((g, t) => {
      const known = v.tried[axis].has(t);
      if (!known && t > upto) return;
      ctx.strokeStyle = known ? INK.white : INK.faint;
      ctx.beginPath();
      ctx.moveTo(...place(t, 0));
      ctx.lineTo(...place(t, Math.max(1.5, deep(g))));
      ctx.stroke();
    });
  }
  // 你的刀
  if (v.mode === 'you') knife(ctx, pl, mine, v.hot);

  ctx.font = `13px ${SANS}`;
  ctx.fillStyle = INK.dim;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillText('酒精 →', bx + bw / 2, by + bh + 18);
  ctx.save();
  ctx.translate(12, by + bh / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('總酚 →', 0, 4);
  ctx.restore();

  if (big) aside(ctx, w - side + 26, side - 26, h, v, mine, spot);
  else below(ctx, w, h, v, mine, spot);
  return pl;
}

function knife(ctx: Ctx, pl: Plane, { axis, at }: Cut, hot: boolean) {
  const [bx, by, bw, bh] = pl.box;
  const p = axis === 0 ? pl.px(at) : pl.py(at);
  const ends = axis === 0 ? ([p, by - 5, p, by + bh] as const) : ([bx, p, bx + bw + 5, p] as const);
  for (const [color, width] of [[INK.well, 8], [INK.touch, hot ? 5 : 3.5]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(ends[0], ends[1]);
    ctx.lineTo(ends[2], ends[3]);
    ctx.stroke();
  }
  ctx.fillStyle = INK.touch;
  ctx.strokeStyle = INK.well;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (axis === 0) ctx.roundRect(p - 9, by + bh / 2 - 20, 18, 40, 5);
  else ctx.roundRect(bx + bw / 2 - 20, p - 9, 40, 18, 5);
  ctx.fill();
  ctx.stroke();
}

const fmt = (g: number) => g.toFixed(2);
/** 12.745 要印成 12.75，浮點數直接 toFixed 會變 12.74 */
const cutText = (at: number) => (at + 1e-6).toFixed(2);
/** 從樹頂走到這一塊，回答了哪些問題 */
function why(root: Node, leaf: Node): { text: string; yes: boolean }[] {
  const out: { text: string; yes: boolean }[] = [];
  let n = root;
  while (n !== leaf && n.cut && n.low && n.high) {
    const inside = (k: Node): boolean => k === leaf || (!!k.low && !!k.high && (inside(k.low) || inside(k.high)));
    const yes = inside(n.low);
    out.push({ text: `${FEATURE[n.cut.axis]} ≤ ${cutText(n.cut.at)}？`, yes });
    n = yes ? n.low : n.high;
  }
  return out;
}

function aside(ctx: Ctx, x: number, w: number, h: number, v: View, mine: Cut, spot: Node | null) {
  const small = (text: string, tx: number, ty: number, color: string = INK.dim) => {
    ctx.font = `15px ${SANS}`;
    ctx.fillStyle = color;
    ctx.fillText(text, tx, ty);
  };
  const large = (text: string, tx: number, ty: number, color: string) => {
    ctx.font = `800 44px ${SANS}`;
    ctx.fillStyle = color;
    ctx.fillText(text, tx - 2, ty);
  };
  ctx.textAlign = 'left';
  const { root, train, test } = forest(v.depth);
  const half = w / 2 + 6;
  if (v.mode === 'you') {
    small('切完還有多雜（Gini）', x, 20);
    large(fmt(impurity(TRAIN.X, TRAIN.y, mine)), x, 66, INK.white);
    small('你切的', x, 90);
    large('?', x + half, 66, INK.faint);
    small('樹切的', x + half, 90);
    small('兩邊各是一種酒就是 0，', x, h - 44);
    small(`完全沒切是 ${fmt(ROOT)}。`, x, h - 22);
    return;
  }
  if (v.depth <= 2 && !spot) {
    const own = impurity(TRAIN.X, TRAIN.y, mine);
    small('第一刀，切完還有多雜', x, 20);
    large(fmt(own), x, 66, INK.dim);
    small('你切的', x, 90);
    large(fmt(LEAST), x + half, 66, INK.white);
    small('樹切的', x + half, 90);
  } else {
    small(`看過的 ${TRAIN.X.length} 瓶`, x, 20);
    large(`${Math.round(train * 100)}%`, x, 66, INK.white);
    small(`沒看過的 ${TEST.X.length} 瓶`, x + half, 20);
    large(`${Math.round(test * 100)}%`, x + half, 66, test < 0.8 ? INK.red : INK.white);
  }
  if (!spot) {
    small('指著任何一塊，', x, h - 44);
    small('它都說得出理由。', x, h - 22);
    return;
  }
  const lines = why(root, spot);
  const top = 112;
  const step = Math.min(24, (h - top - 34) / Math.max(1, lines.length));
  lines.forEach(({ text, yes }, i) => {
    ctx.font = `14px ${MONO}`;
    ctx.fillStyle = INK.text;
    ctx.fillText(text, x, top + 12 + i * step);
    ctx.fillStyle = yes ? INK.green : INK.dim;
    ctx.textAlign = 'right';
    ctx.fillText(yes ? '是' : '否', x + w - 8, top + 12 + i * step);
    ctx.textAlign = 'left';
  });
  const all = spot.counts.reduce((a, b) => a + b, 0);
  ctx.font = `700 16px ${SANS}`;
  ctx.fillStyle = WORD[spot.label];
  ctx.fillText(`→ ${KIND[spot.label]}種`, x, top + 20 + lines.length * step);
  small(`（${all} 瓶裡 ${spot.counts[spot.label]} 瓶）`, x + 62, top + 20 + lines.length * step);
}

function below(ctx: Ctx, w: number, h: number, v: View, mine: Cut, spot: Node | null) {
  const { root, train, test } = forest(v.depth);
  const y = h - 34;
  const pair = (label: string, value: string, x: number, color: string) => {
    ctx.textAlign = 'left';
    ctx.font = `800 32px ${SANS}`;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    ctx.font = `13px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(label, x, y + 22);
  };
  if (spot) {
    // 整條都列出來，第一刀在左上角。最深八層，超過四層就排兩欄
    const lines = why(root, spot);
    const rows = lines.length > 4 ? Math.ceil(lines.length / 2) : lines.length;
    const col = Math.min(200, (w - 52) / 2);
    ctx.textAlign = 'left';
    ctx.font = `${w < 340 ? 12 : 13}px ${MONO}`;
    lines.forEach(({ text, yes }, i) => {
      const x = Math.floor(i / rows) * col;
      const line = h - 5 - (rows - 1 - (i % rows)) * 19;
      const ask = `${i + 1} ${text}`;
      ctx.fillStyle = INK.text;
      ctx.fillText(ask, x, line);
      ctx.fillStyle = yes ? INK.green : INK.dim;
      ctx.fillText(yes ? '是' : '否', x + ctx.measureText(ask).width, line);
    });
    ctx.textAlign = 'right';
    ctx.font = `700 22px ${SANS}`;
    ctx.fillStyle = WORD[spot.label];
    ctx.fillText(`${KIND[spot.label]}種`, w, h - 5);
    return;
  }
  if (v.mode === 'tree') {
    ctx.textAlign = 'right';
    ctx.font = `13px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('點一塊，看它的理由', w, h - 80);
  }
  if (v.mode === 'you' || v.depth <= 2) {
    pair('你切完還有多雜（Gini）', fmt(impurity(TRAIN.X, TRAIN.y, mine)), 0, v.mode === 'you' ? INK.white : INK.dim);
    pair('樹的第一刀', v.mode === 'you' ? '?' : fmt(LEAST), w * 0.56, v.mode === 'you' ? INK.faint : INK.white);
  } else {
    pair(`看過的 ${TRAIN.X.length} 瓶`, `${Math.round(train * 100)}%`, 0, INK.white);
    pair(`沒看過的 ${TEST.X.length} 瓶`, `${Math.round(test * 100)}%`, w * 0.56, test < 0.8 ? INK.red : INK.white);
  }
}

export default defineCell({
  ask: '只能切一刀，你會切在哪？',
  invite: '拖圖上的黃刀，盡量讓兩邊各剩一種酒。切好按 `fit`。',
  code: `
    left = X_train[:, [[f]]] <= [[t]]   # 你的第一刀

    tree = DecisionTreeClassifier(max_depth=[[d]], random_state=42)[[go|.fit(X_train, y_train)]]
    print(f"測試準確率: {tree.score(X_test, y_test):.1%}")
  `,
  params: {
    f: pick('1', ['0', '1'], { label: '切哪一欄：0 是酒精，1 是總酚' }),
    t: num(60, { min: 1, max: STEPS - 1, label: '切在哪裡', show: (t, all) => cutAt(Number(all.f) as 0 | 1, t).toFixed(2) }),
    go: call({ label: '換樹來切' }),
    d: num(2, { min: 1, max: 8, label: '樹最多切幾層' }),
  },
  height: 350,
  demo: [{ set: 't', to: 34, ms: 1500, hold: 700 }],
  note: '平面是 notebook 那份酒的兩個欄位（酒精、總酚），切分也一樣。邊上的長條是切在那裡有多乾淨，越長越好；白的是你試過的。',
  leaves: '切越細，看過的考越好、沒看過的考越差。那到底該信哪個分數？',

  run(out) {
    const axis = () => Number(out.values.f) as 0 | 1;
    const view: View = { mode: 'you', axis: axis(), t: out.values.t, depth: out.values.d, level: 0, tried: [new Set(), new Set()], scan: 0, spot: null, hot: false };
    let pl: ReturnType<typeof draw> | undefined;
    const stage = out.canvas({ height: (w) => (wide(w) ? [310, 390] : [340, 440]), label: '酒的平面' }, (ctx, w, h) => (pl = draw(ctx, w, h, view)));
    out.loop((dt) => {
      if (view.mode === 'you') return false;
      if (view.scan < 1) {
        view.scan = out.reduced ? 1 : Math.min(1, view.scan + dt * 2.2);
        return;
      }
      if (view.level >= view.depth) return false;
      const before = Math.floor(view.level);
      view.level = out.reduced ? view.depth : Math.min(view.depth, view.level + dt * (view.level < 1 ? 2.6 : 4.5));
      if (Math.floor(view.level) !== before || before === 0) sound.noise({ release: 0.06, gain: 0.05, filter: { type: 'highpass', freq: 2600 + view.level * 300 }, id: 'knife', gap: 120 });
    });

    /** 抓到刀了沒：垂直的刀看左右，水平的看上下 */
    const on = (p: { x: number; y: number }, reach: number) => {
      if (!pl || view.mode !== 'you') return false;
      const at = cutAt(view.axis, view.t);
      const [bx, by, bw, bh] = pl.box;
      if (p.x < bx - 10 || p.x > bx + bw + STRIP || p.y < by - STRIP || p.y > by + bh + 10) return false;
      return Math.abs(view.axis === 0 ? p.x - pl.px(at) : p.y - pl.py(at)) < reach;
    };
    const slice = (p: { x: number; y: number }) => {
      if (!pl) return;
      const at = pl.at(p);
      const [lo, hi] = RANGE[view.axis];
      out.set('t', (((view.axis === 0 ? at.x : at.y) - lo) / (hi - lo)) * STEPS);
    };
    stage.drag({ start: (p) => on(p, 26), move: slice });
    stage.hover((p) => {
      view.hot = !!p && on(p, 14);
      const inside = !!p && !!pl && p.x >= pl.box[0] && p.x <= pl.box[0] + pl.box[2] && p.y >= pl.box[1] && p.y <= pl.box[1] + pl.box[3];
      view.spot = view.mode === 'tree' && inside ? pl!.at(p!) : p || view.mode === 'you' ? null : view.spot;
      stage.canvas.style.cursor = view.hot ? (view.axis === 0 ? 'ew-resize' : 'ns-resize') : '';
      out.light(view.hot ? 't' : null);
    });

    let first = true;
    return (v, changed) => {
      const cutting = changed.includes('t') || changed.includes('f');
      if (first || (cutting && !(changed.includes('go') && v.go))) {
        view.mode = 'you';
        view.spot = null;
      } else if ((changed.includes('go') && v.go) || changed.includes('d')) {
        if (view.mode === 'you' || changed.includes('go')) (view.level = 0), (view.scan = 0);
        view.mode = 'tree';
      }
      if (changed.includes('go') && !v.go) view.mode = 'you';
      first = false;
      view.axis = axis();
      view.t = v.t;
      view.depth = v.d;
      view.level = Math.min(view.level, v.d);
      if (view.mode === 'you') view.tried[view.axis].add(v.t);

      const own = impurity(TRAIN.X, TRAIN.y, { axis: view.axis, at: cutAt(view.axis, v.t) });
      const { train, test, root } = forest(v.d);
      stage.label = view.mode === 'you' ? `你切在${FEATURE[view.axis]} ${cutAt(view.axis, v.t).toFixed(2)}，Gini ${fmt(own)}` : `深 ${v.d} 層的樹，把平面切成 ${leaves(root).length} 塊，看過的 ${Math.round(train * 100)}%，沒看過的 ${Math.round(test * 100)}%`;
      if (view.mode === 'tree') {
        if (v.d >= 5) out.say(`切成 ${leaves(root).length} 塊，看過的 ${Math.round(train * 100)}%，沒看過的只剩 ${Math.round(test * 100)}%。它在背答案。`);
        else if (v.d >= 3) out.say(`切成 ${leaves(root).length} 塊了。再往右拖，盯著右邊那個數字。`);
        else if (own <= LEAST + 0.004) out.say('你切得跟它一樣好！它把每個位置都試過一遍，你用看的。');
        else out.say(`它兩欄的每個位置都試過，最乾淨的是${FEATURE[FIRST.axis]} ${cutText(FIRST.at)}。用看的很難贏它。`);
      } else if (changed.includes('f')) out.say('換個方向切。樹也只會這兩種：直的，或橫的。');
      else if (cutting && changed.length < 4) out.say(own < 0.5 ? `剩 ${fmt(own)}，不錯。敢按 \`fit\` 跟它比了嗎？` : `剩 ${fmt(own)}，兩邊都還很雜。點 \`X_train\` 後面的 ${v.f}，可以換一欄切。`);
      else out.say(null);
    };
  },
});
