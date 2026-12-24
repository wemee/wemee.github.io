import { damp } from '@/lib/kit';
import { sound } from '@/lib/kit/sound';
import data from '@/lib/lab/boosting/data/leafwise.json';
import { BARK } from '@/lib/lab/boosting/folk';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { SANS, type Ctx } from '@/lib/lab/plot';

export interface Bud {
  k: number;
  n: number;
  /** 這片葉子裡還分不清的錯：n·p·(1−p) */
  left: number;
  /** 再切一刀可以少多少 */
  gain: number;
  depth: number;
  kids: [Bud, Bud] | null;
}
function plant(nodes: number[][]): Bud {
  const grow = (k: number, depth: number): Bud => {
    const [n, ones, l, r] = nodes[k];
    const kids: [Bud, Bud] | null = l < 0 ? null : [grow(l, depth + 1), grow(r, depth + 1)];
    const left = (ones * (n - ones)) / n;
    return { k, n, left, depth, kids, gain: kids ? left - kids[0].left - kids[1].left : 0 };
  };
  return grow(0, 0);
}
export const ROOTS: Record<'2' | '15', Bud> = { 2: plant(data['2'].nodes), 15: plant(data['15'].nodes) };

export type Who = 'LGBMClassifier' | 'XGBClassifier' | 'you';
const cuttable = (leaves: Bud[]) => leaves.filter((l) => l.kids);
/** 切開 cuts 裡的節點之後，由左到右有哪些葉子 */
export const leavesOf = (root: Bud, cuts: readonly number[]): Bud[] => (root.kids && cuts.includes(root.k) ? root.kids.flatMap((c) => leavesOf(c, cuts)) : [root]);

/** 照規矩切到有 size 片葉子。回傳切開的順序 */
export function autoCut(root: Bud, who: Exclude<Who, 'you'>, size: number): number[] {
  const cuts: number[] = [];
  while (cuts.length < size - 1) {
    const can = cuttable(leavesOf(root, cuts));
    if (!can.length) break;
    // leaf-wise：哪片切下去賺最多就切哪片。level-wise：這一層由左到右切完才准往下
    const next = can.reduce((a, b) => (who === 'XGBClassifier' ? (b.depth < a.depth ? b : a) : b.gain > a.gain ? b : a));
    cuts.push(next.k);
  }
  return cuts;
}
export const remaining = (root: Bud, cuts: readonly number[]) => leavesOf(root, cuts).reduce((s, l) => s + l.left, 0) / root.left;

interface Spot {
  x: number;
  y: number;
  /** 果子半徑 */
  r: number;
}
export interface View {
  root: Bud;
  who: Who;
  /** 已經切開的節點 */
  cuts: number[];
  size: number;
  at: Map<number, Spot>;
  hot: number;
  record: Record<Who, number | null>;
}

const tidy = (v: number) => `${(v * 100).toFixed(1)}%`;
/** 切完之後那句話 */
export function remark(root: Bud, who: Who, size: number, cuts: readonly number[]): string {
  const [now, best, flat] = [cuts, autoCut(root, 'LGBMClassifier', size), autoCut(root, 'XGBClassifier', size)].map((c) => remaining(root, c));
  if (who === 'you') {
    if (now <= best + 1e-9) return `${tidy(now)}，跟 LightGBM 一模一樣。每次都切最賺的那片，就是 leaf-wise。`;
    if (tidy(now) === tidy(best)) return `你剩 ${tidy(now)}，只比 LightGBM 多一點點。它每次都切亮的部分最大的那顆。`;
    return `你剩 ${tidy(now)}，LightGBM 剩 ${tidy(best)}。它每次都切亮的部分最大的那顆。`;
  }
  if (flat - best < 1e-9) return size < 4 ? `才 ${size} 片葉子，兩種長法切的地方都一樣。多給幾片才分得出來。` : `切成 ${size} 片，兩種長法剛好切在一樣的地方。換個數字再看。`;
  if (root === ROOTS[15]) return `到處都一樣難，兩種長法只差 ${((flat - best) * 100).toFixed(2)} 個百分點。長法不是萬靈丹。`;
  if (who === 'XGBClassifier') return `規矩是這層切完才往下，刀子就花在小果子上：剩 ${tidy(flat)}，不是 ${tidy(best)}。`;
  return `它盯著最賺的切，樹就長歪了：一樣 ${size} 片葉子，只剩 ${tidy(best)} 的錯。`;
}

/** 樹幹（含腳）有多寬；左下的成績、右下的紀錄各要多寬。樹再歪，樹幹也只能站在中間剩下的地方 */
export const foot = (w: number) => (w >= 640 ? { trunk: 72, score: 162, board: 212, gap: 14 } : { trunk: 56, score: 121, board: 114, gap: 6 });

/**
 * 樹往上長：葉子由左到右排，深度決定多高。
 * 果子的面積要照實畫（亮的部分才能互相比），所以位子跟著果子的大小給；排不下就全部一起縮小。
 */
export function layout(w: number, h: number, v: Pick<View, 'root' | 'cuts'>): Map<number, Spot> {
  const wide = w >= 640;
  const leaves = leavesOf(v.root, v.cuts);
  const ground = h - (wide ? 84 : 86);
  const at = new Map<number, Spot>();
  const big = wide ? 88 : 64;
  if (leaves.length === 1) return at.set(v.root.k, { x: w / 2, y: ground - big * 0.95, r: big });

  // 黃圈和小葉子會超出果子一點，左右各留這麼多
  const edge = wide ? 12 : 7;
  const room = w - edge * 2;
  const gap = wide ? 26 : 13;
  const least = Math.min(wide ? 52 : 34, room / leaves.length);
  const rest = leaves.map((l) => Math.sqrt(l.left / v.root.left));
  let scale = big;
  const width = (k: number) => Math.max(least, Math.max(3, scale * rest[k]) * 2 + gap);
  const total = () => leaves.reduce((s, _, k) => s + width(k), 0);
  while (total() > room && scale > 8) scale *= 0.97;
  const radius = new Map(leaves.map((l, k) => [l.k, Math.max(3, scale * rest[k])]));

  // 每一層多高：最高的那顆果子上面還要放得下黃圈
  const step = Math.min((ground - (wide ? 34 : 24)) / 3.35, ...leaves.map((l) => (ground - 2 * radius.get(l.k)! - 20) / Math.max(1, l.depth - 1)), ...leaves.map((l) => (ground - radius.get(l.k)! - 10) / l.depth));
  const slack = (room - total()) / 2;
  let x = edge + slack;
  leaves.forEach((l, k) => {
    const r = radius.get(l.k)!;
    // 大果子不能垂到它長出來的那根樹枝下面
    at.set(l.k, { x: x + width(k) / 2, y: ground - Math.max(step * l.depth, step * (l.depth - 1) + r + 10), r });
    x += width(k);
  });
  const fork = (b: Bud): number => {
    if (at.has(b.k)) return at.get(b.k)!.x;
    const mid = (fork(b.kids![0]) + fork(b.kids![1])) / 2;
    at.set(b.k, { x: mid, y: ground - step * b.depth, r: 0 });
    return mid;
  };
  const lean = fork(v.root);
  // 樹幹站在兩邊的字中間；樹冠還有空位就整棵一起挪，沒有空位就讓樹幹自己歪
  const f = foot(w);
  const lo = f.score + f.gap + f.trunk / 2;
  const hi = w - f.board - f.gap - f.trunk / 2;
  const stand = lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, lean));
  const shift = Math.max(-slack, Math.min(slack, stand - lean));
  for (const s of at.values()) s.x += shift;
  at.get(v.root.k)!.x = stand;
  return at;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 640;
  const floor = h - 6;
  const trunkTop = h - (wide ? 84 : 86);
  const leaves = leavesOf(v.root, v.cuts);
  const root = v.at.get(v.root.k)!;
  const cx = root.x;
  // 樹幹往樹冠重的那邊歪
  const heavy = leaves.reduce((s, l) => s + l.depth, 0);
  const lean = heavy ? leaves.reduce((s, l) => s + v.at.get(l.k)!.x * l.depth, 0) / heavy - cx : 0;
  const tilt = Math.max(-10, Math.min(10, lean * 0.25));

  // 樹枝：越多人走的越粗
  ctx.strokeStyle = BARK;
  ctx.lineCap = 'round';
  const branch = (b: Bud) => {
    if (!b.kids || !v.cuts.includes(b.k)) return;
    const a = b === v.root ? { x: cx + tilt, y: root.y } : v.at.get(b.k)!;
    for (const c of b.kids) {
      const to = v.at.get(c.k);
      if (!to) continue;
      ctx.lineWidth = Math.max(3, (wide ? 26 : 18) * Math.sqrt(c.n / v.root.n));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.bezierCurveTo(a.x, a.y - (a.y - to.y) * 0.15, to.x, a.y - (a.y - to.y) * 0.25, to.x, to.y);
      ctx.stroke();
      branch(c);
    }
  };
  branch(v.root);

  // 樹幹就是樹人的身體：樹怎麼歪，它都在下面撐著
  const tw = wide ? 60 : 46;
  ctx.fillStyle = BARK;
  ctx.beginPath();
  ctx.moveTo(cx - tw * 0.34 + tilt, trunkTop - 6);
  ctx.quadraticCurveTo(cx - tw * 0.36, trunkTop + 30, cx - tw * 0.52, floor - 12);
  ctx.quadraticCurveTo(cx, floor - 6, cx + tw * 0.52, floor - 12);
  ctx.quadraticCurveTo(cx + tw * 0.36, trunkTop + 30, cx + tw * 0.34 + tilt, trunkTop - 6);
  ctx.ellipse(cx + tilt, trunkTop - 6, tw * 0.34, tw * 0.2, 0, 0, Math.PI, true);
  ctx.fill();
  ctx.lineWidth = wide ? 11 : 9;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(cx + s * tw * 0.26, floor - 14);
    ctx.lineTo(cx + s * tw * 0.3, floor - 3);
    ctx.lineTo(cx + s * tw * 0.48, floor - 3);
  }
  ctx.stroke();
  const fy = trunkTop + (wide ? 34 : 36);
  const uneven = Math.max(...leaves.map((l) => l.depth)) - Math.min(...leaves.map((l) => l.depth));
  ctx.fillStyle = ctx.strokeStyle = '#33201a';
  ctx.beginPath();
  for (const s of [-1, 1]) {
    ctx.moveTo(cx + tilt * 0.5 + s * 9 + 3.4, fy);
    ctx.arc(cx + tilt * 0.5 + s * 9, fy, 3.4, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (uneven >= 2) ctx.ellipse(cx + tilt * 0.5, fy + 14, 4, 5, 0, 0, Math.PI * 2);
  else ctx.arc(cx + tilt * 0.5, fy + 8, 7, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // 果子：整顆的面積是還分不清的錯，亮的部分是切下去會消失的
  leaves.forEach((l) => {
    const s = v.at.get(l.k)!;
    const core = s.r * Math.sqrt(Math.max(0, l.gain / l.left));
    const live = v.who === 'you' && leaves.length < v.size && l.kids;
    // 果子底下兩片小葉子。幾乎沒有錯的葉子，果子縮到剩一點，看到的就是綠葉
    if (l.depth) {
      const size = (wide ? 15 : 11) * (0.75 + 0.25 * Math.sqrt(l.n / v.root.n));
      ctx.fillStyle = INK.green;
      for (const side of [-1, 1]) {
        const ly = s.y + s.r * 0.72;
        ctx.beginPath();
        ctx.moveTo(s.x, ly + 3);
        // 果子再大，葉尖也要露在外面
        const tip = s.r * 0.7 + size * 0.95;
        ctx.quadraticCurveTo(s.x + side * size * 0.35, ly - size * 0.62, s.x + side * tip, ly - size * 0.42);
        ctx.quadraticCurveTo(s.x + side * tip * 0.72, ly + size * 0.42, s.x, ly + 3);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#7c2f35';
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK.red;
    ctx.beginPath();
    ctx.arc(s.x, s.y, core, 0, Math.PI * 2);
    ctx.fill();
    if (s.r > 12) {
      ctx.fillStyle = 'rgba(255,255,255,.28)';
      ctx.beginPath();
      ctx.ellipse(s.x - s.r * 0.42, s.y - s.r * 0.5, s.r * 0.2, s.r * 0.11, -0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    if (live) {
      ctx.strokeStyle = INK.touch;
      ctx.lineWidth = v.hot === l.k ? 4 : 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(s.r, 7) + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  });

  // 左下：現在剩多少。右下：三個人的紀錄
  const base = h - (wide ? 34 : 40);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.white;
  ctx.font = `900 ${wide ? 50 : 32}px ${SANS}`;
  const pct = `${(remaining(v.root, v.cuts) * 100).toFixed(1)}%`;
  ctx.fillText(pct, 0, base);
  ctx.font = `${wide ? 14 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  const spare = v.size - leaves.length;
  ctx.fillText(spare > 0 && v.who === 'you' ? `的錯還在，剩 ${spare} 刀` : `的錯還在，${leaves.length} 片葉子`, 2, base + 22);
  ctx.textAlign = 'right';
  const rows: [Who, string][] = [['XGBClassifier', wide ? 'XGBoost 一層一層切' : 'XGBoost'], ['LGBMClassifier', wide ? 'LightGBM 挑最賺的切' : 'LightGBM'], ['you', '你']];
  rows.forEach(([id, name], i) => {
    const y = h - (wide ? 58 : 48) + i * (wide ? 24 : 19);
    const value = v.record[id];
    ctx.font = `${id === v.who ? 700 : 400} ${wide ? 15 : 13}px ${SANS}`;
    ctx.fillStyle = id === v.who ? INK.white : INK.dim;
    const score = value === null ? '—' : `${(value * 100).toFixed(1)}%`;
    ctx.fillText(score, w - 2, y);
    ctx.fillText(name, w - (wide ? 62 : 52), y);
  });
}

export default defineCell({
  ask: '只能切七刀，你先切哪一片？',
  invite: '點紅果子自己切。亮的部分越大，切下去賺越多。',
  code: `
    X, y = make_classification(n_samples=40000, n_features=50, n_informative=[[info]], random_state=42)
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
    model = [[who]](n_estimators=1, [[size]])
    model.fit(X_train, y_train)
  `,
  params: {
    info: pick('2', ['2', '15'], { label: '50 個欄位裡有幾個真的有用' }),
    who: pick('LGBMClassifier', ['LGBMClassifier', 'XGBClassifier', 'you'], { label: '誰來長這棵樹', show: (o) => (o === 'you' ? '你自己來切' : o) }),
    size: num(8, { min: 2, max: 8, label: '最多幾片葉子', show: (v, all) => `${all.who === 'XGBClassifier' ? 'max_leaves' : 'num_leaves'}=${v}` }),
  },
  height: 350,
  demo: [{ set: 'who', to: 'XGBClassifier', hold: 2600 }],
  note: '果子的面積是那片葉子裡還分不清的人：n·p·(1−p)。每一刀都先在 Mac 上把所有切點試過、找最好的；真的 LightGBM 與 XGBoost 先分箱再找，剩下的錯差不到百分之一。',
  leaves: '樹越長越歪，三百棵疊起來，誰還說得清楚它為什麼這樣猜？',

  run(out) {
    const { who, size, info } = out.values;
    const view: View = { root: ROOTS[info], who, cuts: autoCut(ROOTS[info], 'LGBMClassifier', size), size, at: new Map(), hot: -1, record: { LGBMClassifier: null, XGBClassifier: null, you: null } };
    view.record.LGBMClassifier = remaining(view.root, view.cuts);
    let plan = view.cuts;
    let mine: number[] = [];
    let beat = 0;
    const stage = out.canvas({ height: (w) => (w >= 640 ? [320, 410] : [284, 380]), label: '一棵樹往上長' }, (ctx, w, h) => {
      if (!view.at.size) view.at = layout(w, h, view);
      draw(ctx, w, h, view);
    });

    const describe = (cuts: number[]) => {
      stage.label = `${view.who === 'you' ? '你' : view.who} 切成 ${cuts.length + 1} 片葉子，剩下 ${(remaining(view.root, cuts) * 100).toFixed(1)}% 的錯`;
    };
    const cut = (k: number) => {
      const from = view.at.get(k)!;
      view.cuts = [...view.cuts, k];
      if (view.who === 'you') describe(view.cuts);
      const bud = leavesOf(view.root, view.cuts).filter((l) => !view.at.has(l.k));
      for (const b of bud) view.at.set(b.k, { ...from, r: from.r * 0.7 });
      sound.noise({ release: 0.05, gain: 0.09, filter: { type: 'highpass', freq: 3200 }, id: 'snip' });
      sound.tone({ freq: 230 + view.cuts.length * 26, type: 'triangle', release: 0.09, gain: 0.1, id: 'pop' });
      if (view.cuts.length === view.size - 1 || !cuttable(leavesOf(view.root, view.cuts)).length) finish();
    };
    const finish = () => {
      view.record[view.who] = remaining(view.root, view.cuts);
      out.say(remark(view.root, view.who, view.size, view.cuts));
    };

    out.loop((dt) => {
      let busy = false;
      // 電腦切的時候一刀一刀來，才看得出順序
      if (view.who !== 'you' && view.cuts.length < plan.length) {
        busy = true;
        if ((beat += dt) > (out.reduced ? 0 : 0.26)) {
          beat = 0;
          cut(plan[view.cuts.length]);
        }
      }
      const goal = layout(stage.width, stage.height, view);
      const k = out.reduced ? 1e3 : 12;
      for (const [id, to] of goal) {
        const s = view.at.get(id);
        if (!s) {
          view.at.set(id, { ...to });
          continue;
        }
        s.x = damp(s.x, to.x, k, dt);
        s.y = damp(s.y, to.y, k, dt);
        s.r = damp(s.r, to.r, k, dt);
        busy ||= Math.abs(s.x - to.x) + Math.abs(s.y - to.y) + Math.abs(s.r - to.r) > 0.4;
      }
      for (const id of view.at.keys()) if (!goal.has(id)) view.at.delete(id);
      if (!busy) return false;
    });

    const which = (p: { x: number; y: number }) => {
      let best = { d: 1e9, k: -1 };
      for (const l of cuttable(leavesOf(view.root, view.cuts))) {
        const s = view.at.get(l.k)!;
        const d = Math.hypot(p.x - s.x, p.y - s.y) - s.r;
        if (d < best.d) best = { d, k: l.k };
      }
      return best.d < 18 ? best.k : -1;
    };
    stage.hover((p) => {
      view.hot = p ? which(p) : -1;
      stage.canvas.style.cursor = view.hot >= 0 ? 'pointer' : '';
    });
    stage.tap((p) => {
      // 電腦切好的樹被點到：換你，從一整顆果子重新開始
      if (view.who !== 'you' || view.cuts.length >= view.size - 1) {
        mine = [];
        if (view.who === 'you') begin([]);
        else out.set('who', 'you');
        return;
      }
      const k = which(p);
      if (k < 0) return;
      cut(k);
      mine = view.cuts;
      const l = view.size - 1 - view.cuts.length;
      if (l > 0) out.say(view.cuts.length === 1 ? `好。還有 ${l} 刀，挑亮的部分最大的那顆。` : left(l));
    });
    const left = (l: number) => `剩 ${(remaining(view.root, view.cuts) * 100).toFixed(1)}%，還有 ${l} 刀。`;

    /** 從已經切好的 cuts 開始（沒切過的節點先收掉） */
    const begin = (cuts: number[]) => {
      view.cuts = cuts;
      beat = 0;
      // 換回自己切過的樹時，有些果子現在的圖上沒有，要先給它位置才畫得出來
      if (view.at.size) for (const [id, to] of layout(stage.width, stage.height, view)) if (!view.at.has(id)) view.at.set(id, to);
    };

    return ({ who: now, size: most, info: useful }, changed) => {
      const first = changed.length === 3;
      view.size = most;
      view.who = now;
      if (view.root !== ROOTS[useful]) {
        view.root = ROOTS[useful];
        view.record = { LGBMClassifier: null, XGBClassifier: null, you: null };
        view.at.clear();
        mine = [];
        begin([]);
      }
      if (now === 'you') {
        plan = [];
        begin(mine.slice(0, most - 1));
        if (!mine.length) out.say('換你。先點最大的那顆，把它切成兩半。');
        else if (view.cuts.length < most - 1) out.say(left(most - 1 - view.cuts.length));
        if (view.cuts.length === most - 1) finish();
      } else {
        plan = autoCut(view.root, now, most);
        // 前面幾刀一樣就接著切，不一樣才收回來重切
        let same = 0;
        while (same < view.cuts.length && view.cuts[same] === plan[same]) same++;
        begin(view.cuts.slice(0, first ? plan.length : same));
        if (out.reduced) begin(plan);
        if (view.cuts.length === plan.length) first ? out.say(null) : finish();
      }
      describe(now === 'you' ? view.cuts : plan);
    };
  },
});
