import { damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import { NAMES, split80 } from '@/lib/lab/boosting/cancer';
import { BARK, folk } from '@/lib/lab/boosting/folk';
import { accuracy, Booster, Follower, weight, type Node, type Tree } from '@/lib/lab/boosting/gbdt';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

const TINT = [INK.orange, INK.cyan];

const TREES = 300;
let tables: ReturnType<typeof split80> | undefined;
/** 一個 reg_lambda 的模型。第一棵樹馬上就有，其他 299 棵邊畫邊種 */
export class Fit {
  readonly model: Booster;
  /** 第一棵樹，和它由左到右的葉子 */
  readonly tree: Tree;
  readonly leaves: Node[] = [];
  private readonly test: Follower;

  constructor(readonly lambda: number) {
    tables ??= split80();
    this.model = new Booster(tables.train, { eta: 0.1, depth: 3, lambda });
    this.test = new Follower(this.model, tables.test);
    this.tree = this.model.step();
    const walk = (k: number) => {
      if (this.tree[k].feature < 0) return void this.leaves.push(this.tree[k]);
      walk(this.tree[k].left);
      walk(this.tree[k].right);
    };
    walk(0);
  }
  get ready() {
    return this.model.trees.length >= TREES;
  }
  /** 目前種到的樹，測試準確率多少 */
  get score() {
    this.test.catchUp();
    return accuracy(this.test.margin, tables!.test.y);
  }
  /** 最多種 ms 毫秒 */
  grow(ms = Infinity) {
    for (const until = performance.now() + ms; !this.ready && performance.now() < until; ) this.model.step();
    return this;
  }
}
const cache = new Map<number, Fit>();
export function fit(lambda: number): Fit {
  if (!cache.has(lambda)) cache.set(lambda, new Fit(lambda));
  return cache.get(lambda)!;
}
export const labels = () => (tables ??= split80()).train.y;

/** 第一棵樹裡每個人的 H 都一樣是 p(1-p)，所以 λ 等於多坐了幾個不表態的人 */
export const ghosts = (lambda: number, leaf: Node) => Math.round((lambda * leaf.rows.length) / leaf.h);
/** 這一格的話還剩幾成音量 */
export const volume = (lambda: number, leaf: Node) => leaf.h / (leaf.h + lambda);

/** 人最少、最多的那兩格 */
const ends = ({ leaves }: Fit) => ({ few: leaves.reduce((a, b) => (b.rows.length < a.rows.length ? b : a)), many: leaves.reduce((a, b) => (b.rows.length > a.rows.length ? b : a)) });
const share = (lambda: number, leaf: Node) => Math.round(volume(lambda, leaf) * 100);
/** 預設就是 1。只有停在 1 的時候才能說「預設」 */
const NORMAL = 1;
export function remark(lambda: number): string {
  const { few, many } = ends(fit(lambda));
  const n = few.rows.length;
  const left = share(lambda, few);
  if (lambda === 0) return `沒有影子，${n} 個人的格子也用全力喊。人越少，越可能只是碰巧。`;
  if (lambda === NORMAL) return `XGBoost 本來就在防這件事：預設的 λ，已經讓 ${n} 人的格子只剩 ${left}%。`;
  if (lambda < NORMAL) return `才多坐 ${ghosts(lambda, few)} 個影子，${n} 人的格子就剩 ${left}%。預設是 ${NORMAL}，壓得更多。`;
  return `每格多坐 ${ghosts(lambda, few)} 個影子：${n} 人的格子剩 ${left}% 音量，${many.rows.length} 人的還有 ${share(lambda, many)}%。`;
}

interface Dot {
  x: number;
  y: number;
  /** 落下的速度感：等多久才動 */
  wait: number;
}
export interface View {
  fit: Fit;
  y: Uint8Array;
  people: Dot[];
  /** 每一格的影子 */
  shades: Dot[][];
  /** 正在變動的葉子值 */
  shown: number[];
}

/** 每一格花盆放哪、球多大。人多的格子寬一點，但沒有成比例，不然五個人的格子會窄到看不見 */
export function pots(w: number, h: number, f: Fit) {
  const wide = w >= 640;
  const top = wide ? 146 : 104;
  const floor = h - (wide ? 78 : 62);
  const gap = wide ? 14 : 6;
  const least = wide ? 58 : 34;
  const n = f.leaves.length;
  const share = f.leaves.map((l) => l.rows.length ** 0.75);
  const rest = w - gap * (n - 1) - least * n;
  const total = share.reduce((a, b) => a + b, 0);
  let x = 0;
  const boxes = f.leaves.map((l, i) => {
    const pw = least + (rest * share[i]) / total;
    const box = { x, w: pw, count: l.rows.length + ghosts(f.lambda, l) };
    x += pw + gap;
    return box;
  });
  // 球的大小全部一樣，挑最擠的那格放得下的
  let pitch = wide ? 13 : 9;
  for (; pitch > 3; pitch -= 0.25) {
    if (boxes.every((b) => Math.ceil(b.count / Math.max(1, Math.floor((b.w - 6) / pitch))) * pitch <= floor - top - 4)) break;
  }
  return { wide, top, floor, pitch, boxes };
}
/** 第 i 格第 k 顆球的位置，從盆底往上堆 */
export function seat(p: ReturnType<typeof pots>, i: number, k: number) {
  const b = p.boxes[i];
  const cols = Math.max(1, Math.floor((b.w - 6) / p.pitch));
  const inRow = Math.min(cols, b.count - Math.floor(k / cols) * cols);
  const left = b.x + (b.w - inRow * p.pitch) / 2;
  return { x: left + ((k % cols) + 0.5) * p.pitch, y: p.floor - 3 - (Math.floor(k / cols) + 0.5) * p.pitch };
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const p = pots(w, h, v.fit);
  const { wide, top, floor, boxes, pitch } = p;
  const { tree, leaves, lambda } = v.fit;
  const mid = (i: number) => boxes[i].x + boxes[i].w / 2;

  // 樹根從樹人腳下往下分岔，一路分到每一個花盆
  const feet = wide ? 66 : 50;
  const at = new Map<number, { x: number; y: number }>();
  const step = (top - 10 - feet) / 3;
  const settle = (k: number): number => {
    const node = tree[k];
    const x = node.feature < 0 ? mid(leaves.indexOf(node)) : (settle(node.left) + settle(node.right)) / 2;
    at.set(k, { x, y: node.feature < 0 ? top - 8 : feet + step * node.depth });
    return x;
  };
  settle(0);
  const root = at.get(0)!;
  ctx.strokeStyle = BARK;
  ctx.lineCap = 'round';
  tree.forEach((node, k) => {
    if (node.feature < 0) return;
    const a = at.get(k)!;
    for (const child of [node.left, node.right]) {
      const b = at.get(child)!;
      ctx.lineWidth = Math.max(2, (wide ? 9 : 7) * Math.sqrt(tree[child].rows.length / 455));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(a.x, a.y + step * 0.7, b.x, a.y + step * 0.1, b.x, Math.max(b.y, a.y + step * 0.8));
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  });
  folk(ctx, { x: root.x, y: feet + 4, h: wide ? 64 : 48, mood: 'calm' });
  ctx.textBaseline = 'middle';
  if (wide) {
    ctx.font = `13px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'left';
    ctx.fillText(`先看 ${NAMES[tree[0].feature]}`, root.x + 38, feet - 22);
  }

  // 左上：人最少的那一格還剩幾成。右上：三百棵種完考幾分
  const few = leaves.reduce((x, y) => (y.rows.length < x.rows.length ? y : x));
  ctx.textBaseline = 'alphabetic';
  const line = wide ? 48 : 30;
  for (const side of [0, 1]) {
    ctx.textAlign = side ? 'right' : 'left';
    ctx.fillStyle = side ? INK.text : INK.white;
    ctx.font = `900 ${wide ? (side ? 30 : 50) : side ? 22 : 32}px ${SANS}`;
    ctx.fillText(side ? v.fit.score.toFixed(3) : `${Math.round(volume(lambda, few) * 100)}%`, side ? w : 0, line);
    ctx.fillStyle = INK.dim;
    ctx.font = `${wide ? 14 : 12}px ${SANS}`;
    const grown = v.fit.model.trees.length;
    ctx.fillText(side ? (v.fit.ready ? '測試準確率' : `種到第 ${grown} 棵`) : `${few.rows.length} 個人的音量`, side ? w : 1, line + (wide ? 22 : 18));
  }

  const r = pitch * 0.4;
  boxes.forEach((b) => {
    ctx.fillStyle = INK.well;
    ctx.fillRect(b.x, top, b.w, floor - top);
    ctx.fillStyle = '#7d5a40';
    ctx.fillRect(b.x, floor, b.w, 4);
  });
  ctx.strokeStyle = '#6f8f97';
  ctx.lineWidth = Math.max(1, pitch * 0.12);
  ctx.beginPath();
  for (const row of v.shades) {
    for (const d of row) {
      ctx.moveTo(d.x + r - 0.5, d.y);
      ctx.arc(d.x, d.y, r - 0.5, 0, Math.PI * 2);
    }
  }
  ctx.stroke();
  for (const kind of [0, 1]) {
    ctx.fillStyle = TINT[kind];
    ctx.beginPath();
    v.people.forEach((d, k) => {
      if (v.y[k] !== kind) return;
      ctx.moveTo(d.x + r, d.y);
      ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
    });
    ctx.fill();
  }

  // 每一格喊多大聲，字就多大
  leaves.forEach((leaf, i) => {
    const value = v.shown[i] ?? 0;
    const loud = Math.min(1, Math.abs(value) / 2.6);
    const size = wide ? 14 + 22 * loud : 12 + 9 * loud;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `900 ${size}px ${SANS}`;
    ctx.fillStyle = Math.abs(value) < 0.05 ? INK.dim : TINT[value > 0 ? 1 : 0];
    const base = floor + (wide ? 40 : 28);
    const text = Math.abs(value).toFixed(wide ? 2 : 1);
    const said = Number(text) ? `${value > 0 ? '+' : '−'}${text}` : '0';
    // 人少又喊得大聲的格子很窄，字縮一點才不會跟隔壁黏在一起
    const room = p.boxes[i].w + (wide ? 4 : 0);
    ctx.font = `900 ${Math.min(size, (size * room) / ctx.measureText(said).width)}px ${SANS}`;
    ctx.fillText(said, mid(i), base);
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText(wide ? `${leaf.rows.length} 人` : `${leaf.rows.length}`, mid(i), base + (wide ? 20 : 17));
    ctx.fillStyle = INK.text;
    ctx.fillText(`${wide ? '音量 ' : ''}${Math.round(volume(lambda, leaf) * 100)}%`, mid(i), base + (wide ? 38 : 32));
  });
}

export default defineCell({
  ask: '五個人說的話，能信幾成？',
  invite: '把 `reg_lambda` 往右拖，每一格就多坐幾個不表態的影子。',
  code: `
    model = XGBClassifier(
        n_estimators=300, learning_rate=0.1, max_depth=3,
        reg_lambda=[[lambda]],  # 沒寫的話就是 1
        eval_metric="logloss", random_state=42,
    )
    model.fit(X_train, y_train)
  `,
  params: {
    lambda: num(NORMAL, { values: [0, 0.5, 1, 2, 4, 8, 16], label: 'L2 正則化 reg_lambda', show: String }),
  },
  height: 350,
  demo: [{ set: 'lambda', to: 16, ms: 1700, hold: 1800 }],
  note: '每拖一格，瀏覽器就真的重新種 300 棵樹；畫出來的是第一棵，數字是還沒乘學習率的葉子值，正的偏良性、負的偏惡性。百分比是 H ÷ (H + λ)，也就是加了 λ 之後剩下的音量。',
  leaves: '小聲音壓下去了，可是樹還一直加。加到第幾棵該喊停？',

  run(out) {
    const y = labels();
    const view: View = { fit: fit(NORMAL), y, people: [], shades: [], shown: [] };
    const stage = out.canvas({ height: [330, 400], label: '第一棵樹的葉子' }, (ctx, w, h) => draw(ctx, w, h, view));

    const describe = () => {
      const { few, many } = ends(view.fit);
      const { lambda } = view.fit;
      stage.label = `reg_lambda ${lambda}：最少人的格子剩 ${share(lambda, few)}% 音量，最多人的剩 ${share(lambda, many)}%，測試準確率 ${view.fit.score.toFixed(3)}`;
    };
    const goals = () => {
      const p = pots(stage.width, stage.height, view.fit);
      const people: { x: number; y: number }[] = [];
      view.fit.leaves.forEach((leaf, i) => {
        // 同一邊的坐一起，看得出這一格是誰說了算
        const rows = [...leaf.rows].sort((a, b) => y[a] - y[b] || a - b);
        rows.forEach((row, k) => (people[row] = seat(p, i, k)));
      });
      return { p, people, shades: view.fit.leaves.map((leaf, i) => Array.from({ length: ghosts(view.fit.lambda, leaf) }, (_, k) => seat(p, i, leaf.rows.length + k))) };
    };

    out.loop((dt) => {
      const { people, shades, p } = goals();
      let busy = !view.fit.ready;
      if (busy) {
        view.fit.grow(out.reduced ? Infinity : 6);
        if (view.fit.ready) describe();
      }
      const move = (d: Dot, to: { x: number; y: number }) => {
        if (d.wait > 0) {
          d.wait -= dt;
          busy = true;
          return;
        }
        const k = out.reduced ? 1e3 : 13;
        d.x = damp(d.x, to.x, k, dt);
        d.y = damp(d.y, to.y, k, dt);
        busy ||= Math.abs(d.x - to.x) + Math.abs(d.y - to.y) > 0.3;
      };
      if (!view.people.length) view.people = people.map((s) => ({ ...s, wait: 0 }));
      view.people.forEach((d, k) => move(d, people[k]));
      shades.forEach((row, i) => {
        const have = (view.shades[i] ??= []);
        while (have.length < row.length) {
          const k = have.length;
          have.push(out.reduced ? { ...row[k], wait: 0 } : { x: row[k].x, y: p.top - 6, wait: (k % 40) * 0.012 });
        }
        have.length = row.length;
        have.forEach((d, k) => move(d, row[k]));
      });
      view.shades.length = shades.length;
      view.fit.leaves.forEach((leaf, i) => {
        const to = weight(leaf.g, leaf.h, view.fit.lambda);
        view.shown[i] = damp(view.shown[i] ?? to, to, out.reduced ? 1e3 : 12, dt);
        busy ||= Math.abs(view.shown[i] - to) > 0.004;
      });
      view.shown.length = view.fit.leaves.length;
      if (busy) return;
      // 停下來的時候要剛好是答案，不能差最後一位
      view.shown = view.fit.leaves.map((leaf) => weight(leaf.g, leaf.h, view.fit.lambda));
      return false;
    });

    return ({ lambda }, changed) => {
      view.fit = fit(lambda);
      if (changed.length === 1) sound.tone({ freq: 660 - lambda * 18, to: 420 - lambda * 12, type: 'sine', attack: 0.002, release: 0.12, gain: 0.08, id: 'shade' });
      if (view.fit.ready) describe();
      out.say(remark(lambda));
    };
  },
});
