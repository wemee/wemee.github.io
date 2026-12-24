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

/** 樹往上長：葉子由左到右平均排開，深度決定多高 */
export function layout(w: number, h: number, v: Pick<View, 'root' | 'cuts' | 'size'>): Map<number, Spot> {
  const wide = w >= 640;
  const leaves = leavesOf(v.root, v.cuts);
  const n = leaves.length;
  const ground = h - (wide ? 84 : 86);
  const deep = Math.max(3, ...leaves.map((l) => l.depth));
  const big = wide ? 74 : 56;
  const pitch = Math.min(wide ? 98 : 60, w / n);
  const top = wide ? 34 : 24;
  const step = (ground - top - 8) / (deep + 0.35);
  const radius = (b: Bud) => Math.max(3, Math.min(big, pitch * 0.62, big * Math.sqrt(b.left / v.root.left) * (n === 1 ? 1 : 1.12)));
  const at = new Map<number, Spot>();
  const put = (b: Bud): number => {
    const i = leaves.indexOf(b);
    const x = i >= 0 ? w / 2 + (i - (n - 1) / 2) * pitch : (put(b.kids![0]) + put(b.kids![1])) / 2;
    at.set(b.k, { x, y: n === 1 ? ground - big * 0.95 : ground - step * b.depth, r: radius(b) });
    return x;
  };
  put(v.root);
  // 手機右下角要放三行成績，樹幹不能站過去
  const trunk = at.get(v.root.k)!;
  if (!wide) trunk.x = Math.min(trunk.x, w - 146);
  return at;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 640;
  const floor = h - 6;
  const trunkTop = h - (wide ? 84 : 86);
  const leaves = leavesOf(v.root, v.cuts);
  const root = v.at.get(v.root.k)!;
  const cx = root.x;

  // 樹枝：越多人走的越粗
  ctx.strokeStyle = BARK;
  ctx.lineCap = 'round';
  const branch = (b: Bud) => {
    if (!b.kids || !v.cuts.includes(b.k)) return;
    const a = v.at.get(b.k)!;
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
  const lean = leaves.length === 1 ? 0 : leaves.reduce((s, l) => s + v.at.get(l.k)!.x * l.depth, 0) / Math.max(1, leaves.reduce((s, l) => s + l.depth, 0)) - cx;
  const tilt = Math.max(-10, Math.min(10, lean * 0.25));
  ctx.fillStyle = BARK;
  ctx.beginPath();
  ctx.moveTo(cx - tw * 0.34 + tilt, trunkTop - 6);
  ctx.quadraticCurveTo(cx - tw * 0.36, trunkTop + 30, cx - tw * 0.52, floor - 12);
  ctx.quadraticCurveTo(cx, floor - 6, cx + tw * 0.52, floor - 12);
  ctx.quadraticCurveTo(cx + tw * 0.36, trunkTop + 30, cx + tw * 0.34 + tilt, trunkTop - 6);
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
        ctx.quadraticCurveTo(s.x + side * size * 0.35, ly - size * 0.62, s.x + side * (s.r * 0.5 + size), ly - size * 0.42);
        ctx.quadraticCurveTo(s.x + side * (s.r * 0.35 + size * 0.7), ly + size * 0.42, s.x, ly + 3);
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
      verdict();
    };
    const verdict = () => {
      const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
      const now = remaining(view.root, view.cuts);
      const best = remaining(view.root, autoCut(view.root, 'LGBMClassifier', view.size));
      const flat = remaining(view.root, autoCut(view.root, 'XGBClassifier', view.size));
      const even = view.root === ROOTS[15];
      if (view.who === 'you') {
        if (now <= best + 1e-9) out.say(`${pct(now)}，跟 LightGBM 一模一樣。每次都切最賺的那片，就是 leaf-wise。`);
        else out.say(`你剩 ${pct(now)}，LightGBM 剩 ${pct(best)}。它每次都切亮的部分最大的那顆。`);
      } else if (flat - best < 1e-9) out.say(`才 ${view.size} 片葉子，兩種長法切的地方都一樣。多給幾片才分得出來。`);
      else if (even) out.say(`到處都一樣難，兩種長法只差 ${((flat - best) * 100).toFixed(2)} 個百分點。長法不是萬靈丹。`);
      else if (view.who === 'XGBClassifier') out.say(`規矩是這層切完才往下，刀子就花在小果子上：剩 ${pct(flat)}，不是 ${pct(best)}。`);
      else out.say(`它盯著最賺的切，樹就長歪了：一樣 ${view.size} 片葉子，只剩 ${pct(best)} 的錯。`);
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
