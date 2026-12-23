import { damp } from '@/lib/kit/juice';
import { INK } from '@/lib/lab/colors';
import { actor, nameTag, nearest, paint, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell } from '@/lib/lab/live/cell';
import { num, snip } from '@/lib/lab/live/params';
import { MONO, SANS, ticks, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { corr, describe, PEOPLE, rate, type Passenger } from '@/lib/lab/titanic';

const SURVIVED = PEOPLE.map((p) => Number(p.alive));

/** feat["family_size"]。拿掉 parch 就只算手足和配偶 */
export const column = (parch: boolean) => PEOPLE.map((p) => p.sibsp + (parch ? p.parch : 0) + 1);

export interface Island {
  size: number;
  people: Passenger[];
  rate: number;
}
export function islands(parch: boolean): Island[] {
  const values = column(parch);
  return [...new Set(values)]
    .sort((a, b) => a - b)
    .map((size) => {
      const people = PEOPLE.filter((p) => values[p.i] === size);
      return { size, people, rate: rate(people) };
    });
}

/** feat["family_size"].between(lo, hi) 這一欄的本事：兩邊的生還率，和它跟 survived 的相關係數 */
export function carve(parch: boolean, lo: number, hi: number) {
  const inside = column(parch).map((v) => v >= lo && v <= hi);
  const mean = (yes: boolean) => {
    const group = SURVIVED.filter((_, i) => inside[i] === yes);
    return { n: group.length, rate: group.reduce((a, b) => a + b, 0) / group.length };
  };
  return { yes: mean(true), no: mean(false), corr: corr(inside.map(Number), SURVIVED) };
}

/** 用一條直線去猜：每多一個家人，生還率加多少 */
export function straight(parch: boolean) {
  const x = column(parch);
  const mx = x.reduce((a, b) => a + b, 0) / x.length;
  const my = rate(PEOPLE);
  const slope = x.reduce((s, v, i) => s + (v - mx) * (SURVIVED[i] - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0);
  return (v: number) => my + slope * (v - mx);
}

/** n 個人擠成一座圓圓的島，每人一格 cell 高。從最下面一排排起 */
export function disc(n: number, cell: number): { x: number; y: number }[] {
  const dx = cell * 0.62;
  const reach = Math.ceil(Math.sqrt((n * dx * cell) / Math.PI) / dx) + 3;
  const spots = [];
  for (let r = -reach; r <= reach; r++) for (let c = -reach; c <= reach; c++) spots.push({ x: (c + (r % 2 ? 0.5 : 0)) * dx, y: r * cell });
  return spots
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))
    .slice(0, n)
    .sort((a, b) => b.y - a.y || a.x - b.x);
}
const radius = (n: number, cell: number) => Math.sqrt((n * 0.62 * cell * cell) / Math.PI);

export interface View {
  crowd: Actor[];
  list: Island[];
  parch: boolean;
  lo: number;
  hi: number;
  /** 左右兩根把手現在的位置 */
  bars: [number, number];
  /** 每座島的圓心與左右邊界 */
  spots: { x: number; y: number; left: number; right: number; r: number }[];
  shown: number;
  pick: Actor | null;
}

/** 縱軸的範圍。底下多留一點，生還率 0 的島才不會壓到刻度 */
const TOP = 0.86;
const LOW = -0.05;
const area = (w: number, h: number) => {
  const wide = w >= 640;
  return { wide, x0: wide ? 44 : 32, y0: wide ? 66 : 62, x1: w - (wide ? 14 : 12), y1: h - (wide ? 44 : 40) };
};

export function arrange(v: View, w: number, h: number) {
  const { wide, x0, y0, x1, y1 } = area(w, h);
  const margin = wide ? 10 : 5;
  const least = wide ? 17 : 10;
  const widthOf = (cell: number) => v.list.reduce((sum, i) => sum + 2 * Math.max(least, radius(i.people.length, cell) + margin), 0);
  let cell = wide ? 11 : 7;
  // 最大的島不能掉到海平面以下
  const deep = (c: number) => (y1 - y0) * ((v.list[0].rate - LOW) / (TOP - LOW)) - radius(v.list[0].people.length, c);
  while (cell > 2 && (widthOf(cell) > x1 - x0 || deep(cell) < 2)) cell -= 0.1;
  const slack = (x1 - x0 - widthOf(cell)) / v.list.length;
  let x = x0;
  v.spots = v.list.map((island) => {
    const r = radius(island.people.length, cell);
    const half = Math.max(least, r + margin) + slack / 2;
    const spot = { x: x + half, y: y1 - ((island.rate - LOW) / (TOP - LOW)) * (y1 - y0), left: x, right: x + 2 * half, r };
    x = spot.right;
    const seats = disc(island.people.length, cell);
    [...island.people]
      .sort((a, b) => Number(b.alive) - Number(a.alive))
      .forEach((p, k) => {
        v.crowd[p.i].to = { x: spot.x + seats[k].x, y: spot.y + seats[k].y + cell / 2, h: cell * 0.94 };
      });
    return spot;
  });
}

/** 把手該站在哪兩座島中間 */
export function edges(v: View, lo: number, hi: number): [number, number] {
  const from = v.list.findIndex((i) => i.size >= lo);
  const to = v.list.findLastIndex((i) => i.size <= hi);
  return [from < 0 ? v.spots.at(-1)!.right : v.spots[from].left, to < 0 ? v.spots[0].left : v.spots[to].right];
}

const signed = (v: number) => (Number.isFinite(v) ? v.toFixed(2).replace('-', '−') : 'NaN');

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, x0, y0, x1, y1 } = area(w, h);
  const py = (r: number) => y1 - ((r - LOW) / (TOP - LOW)) * (y1 - y0);
  const [a, b] = v.bars;
  const size = wide ? 13 : 12;

  if (b > a) {
    ctx.fillStyle = '#0a3d4a';
    ctx.fillRect(a, y0, b - a, y1 - y0);
  }
  ctx.font = `${size}px ${MONO}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1;
  for (const t of ticks(0, TOP, 5)) {
    ctx.strokeStyle = '#0f3f4b';
    ctx.beginPath();
    ctx.moveTo(x0, Math.round(py(t)) + 0.5);
    ctx.lineTo(x1, Math.round(py(t)) + 0.5);
    ctx.stroke();
    ctx.fillStyle = INK.dim;
    ctx.fillText(t.toFixed(1), x0 - 7, py(t));
  }

  // 相關係數眼裡的世界：每多一個家人，加減一樣多。
  // 橫軸是一群一群排的，不是等距，直線畫上去會彎，所以畫成一階一階
  const line = straight(v.parch);
  ctx.strokeStyle = INK.cyan;
  ctx.lineWidth = 2;
  ctx.beginPath();
  v.spots.forEach((s, k) => {
    const y = py(line(v.list[k].size));
    ctx.lineTo(s.left, y);
    ctx.lineTo(s.right, y);
  });
  ctx.stroke();
  // 山
  ctx.strokeStyle = INK.green;
  ctx.lineWidth = wide ? 3 : 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  v.spots.forEach((s) => ctx.lineTo(s.x, s.y));
  ctx.stroke();
  // 島底下墊一塊背景，線才不會穿過人
  v.spots.forEach((s, k) => {
    ctx.fillStyle = v.list[k].size >= v.lo && v.list[k].size <= v.hi ? '#0a3d4a' : INK.bg;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r + 3, 0, Math.PI * 2);
    ctx.fill();
  });
  paint(ctx, v.crowd);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  v.spots.forEach((s, k) => {
    const on = v.list[k].size >= v.lo && v.list[k].size <= v.hi;
    ctx.font = `${on ? 700 : 400} ${wide ? 15 : 13}px ${MONO}`;
    ctx.fillStyle = on ? INK.white : INK.dim;
    ctx.fillText(String(v.list[k].size), s.x, y1 + 7);
  });
  // 最底下一排：左邊軸名，右邊說那條青色的線是什麼。把手只到軸為止，怎麼拖都不會壓到字
  const foot = y1 + (wide ? 34 : 31);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `${size}px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.fillText('family_size', x0, foot);
  const flat = Math.abs(line(v.list.at(-1)!.size) - line(1)) < 0.08;
  const guess = wide ? `用一條直線去猜：${flat ? '每座島幾乎一樣高' : '人越多，活得越少'}` : `直線猜：${flat ? '幾乎一樣高' : '越來越低'}`;
  ctx.textAlign = 'right';
  ctx.font = `${size}px ${SANS}`;
  ctx.fillStyle = INK.cyan;
  ctx.fillText(guess, x1, foot);
  ctx.fillRect(x1 - ctx.measureText(guess).width - 24, foot - 1, 17, 2);

  // 兩根把手
  for (const x of [a, b]) {
    ctx.strokeStyle = ctx.fillStyle = INK.touch;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y0 - 4);
    ctx.lineTo(x, y1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y0 - 18);
    ctx.lineTo(x + 9, y0 - 12);
    ctx.lineTo(x + 9, y0 - 3);
    ctx.lineTo(x, y0 + 3);
    ctx.lineTo(x - 9, y0 - 3);
    ctx.lineTo(x - 9, y0 - 12);
    ctx.fill();
  }

  // 新欄位的本事
  const { yes, no } = carve(v.parch, v.lo, v.hi);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.white;
  const big = wide ? 42 : 30;
  ctx.font = `900 ${big}px ${SANS}`;
  const text = signed(v.shown);
  ctx.fillText(text, 0, big * 0.86);
  const x = ctx.measureText(text).width + 12;
  ctx.font = `${wide ? 15 : 13}px ${SANS}`;
  ctx.fillStyle = INK.dim;
  if (wide) {
    ctx.fillText('新欄位和生還的相關係數', x, 18);
    ctx.fillStyle = INK.cyan;
    ctx.fillText(`原本的 family_size 是 ${signed(corr(column(v.parch), SURVIVED))}`, x, 38);
  } else {
    ctx.fillText('和生還的', x, 11);
    ctx.fillText('相關係數', x, 28);
  }
  ctx.textAlign = 'right';
  const lineOf = (g: { n: number; rate: number }, who: string, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.font = `700 ${wide ? 17 : 14}px ${SANS}`;
    ctx.fillText(g.n ? `${who} ${g.n} 人：${g.rate.toFixed(2)}` : `${who} 0 人`, w, y);
  };
  lineOf(yes, wide ? '圈起來的' : '圈起來', wide ? 18 : 11, INK.white);
  lineOf(no, '其他', wide ? 40 : 29, INK.dim);
  if (v.pick) nameTag(ctx, w, h, v.pick, describe(v.pick.p));
}

export default defineCell({
  ask: '相關係數只有 0.02，這一欄該丟嗎？',
  invite: '把 `between` 的 11 往左拖，只圈住山頂那幾座島。',
  code: `
    feat = df.copy()
    feat["family_size"] = feat["sibsp"] [[parch|+ feat["parch"]]] + 1
    feat["with_family"] = feat["family_size"].between([[lo]], [[hi]])
    print(feat.groupby("with_family")["survived"].mean())
  `,
  params: {
    parch: snip(true, { label: '加上父母和子女的人數' }),
    lo: num(2, { min: 1, max: 11, label: '從幾個人的家庭開始圈' }),
    hi: num(11, { min: 1, max: 11, label: '圈到幾個人的家庭' }),
  },
  height: 400,
  demo: [{ set: 'hi', to: 4, ms: 1800, hold: 2200 }],
  note: '一座島是同樣大小的家庭，島的高度是生還率，亮著的是活下來的人；青色的階梯是用一條直線去猜，每多一個家人就加減一樣多。資料裡沒有 9 人和 10 人的家庭。',
  leaves: '0.58 對 0.29，差了一倍。可是這會不會只是運氣好？',

  run(out) {
    steady(out);
    const crowd = PEOPLE.map(actor);
    const view: View = { crowd, list: islands(true), parch: true, lo: 2, hi: 11, bars: [0, 0], spots: [], shown: carve(true, 2, 11).corr, pick: null };
    let size = '';
    /** 點過的人：手指放開、滑鼠離開，名牌都還留著 */
    let kept: Actor | null = null;
    let held: 'lo' | 'hi' | null = null;
    const lay = () => {
      const now = `${stage.width}x${stage.height}`;
      if (now === size) return;
      const first = !size;
      size = now;
      arrange(view, stage.width, stage.height);
      if (first) view.bars = edges(view, view.lo, view.hi);
    };
    const stage = out.canvas({ height: out.thumb ? 410 : [300, 440], label: '家庭人數與生還率' }, (ctx, w, h) => {
      lay();
      draw(ctx, w, h, view);
    });
    out.loop((dt) => {
      lay();
      const goal = edges(view, view.lo, view.hi);
      const k = out.reduced ? 1e3 : 20;
      let gap = 0;
      view.bars.forEach((x, i) => {
        view.bars[i] = damp(x, goal[i], k, dt);
        gap = Math.max(gap, Math.abs(goal[i] - view.bars[i]));
      });
      const { corr: to } = carve(view.parch, view.lo, view.hi);
      view.shown = Number.isFinite(to) && Number.isFinite(view.shown) ? damp(view.shown, to, k / 2, dt) : to;
      if (!walk(crowd, dt, out.reduced) && gap < 0.3 && !(Math.abs(view.shown - to) > 0.002)) return false;
    });

    const handle = (p: { x: number; y: number }) => {
      const [a, b] = view.bars.map((x) => Math.abs(p.x - x));
      return Math.min(a, b) > 22 ? null : a < b ? 'lo' : 'hi';
    };
    stage.drag({
      start: (p) => (held = handle(p)) !== null,
      move: (p) => {
        if (!held) return;
        // 停在離手指最近的那條縫
        const gaps = [view.spots[0].left, ...view.spots.map((s) => s.right)];
        const k = gaps.reduce((best, x, i) => (Math.abs(x - p.x) < Math.abs(gaps[best] - p.x) ? i : best), 0);
        out.set(held, held === 'lo' ? view.list[Math.min(k, view.list.length - 1)].size : view.list[Math.max(k - 1, 0)].size);
      },
      end: () => (held = null),
    });
    stage.hover((p) => {
      const near = p && handle(p);
      view.pick = p ? (near || held ? null : nearest(crowd, p, 7)) : kept;
      stage.canvas.style.cursor = near ? 'ew-resize' : '';
      out.light(near || null);
    });
    stage.tap(() => (kept = view.pick));

    return ({ parch, lo, hi }) => {
      view.pick = kept = null;
      if (parch !== view.parch) {
        view.parch = parch;
        view.list = islands(parch);
        arrange(view, stage.width, stage.height);
      }
      view.lo = lo;
      view.hi = hi;
      const { yes, no, corr: c } = carve(parch, lo, hi);
      const only = view.list.filter((i) => i.size >= lo && i.size <= hi).map((i) => i.size);
      stage.label = `家庭人數 ${lo} 到 ${hi}：圈起來 ${yes.n} 人，其他 ${no.n} 人，相關係數 ${signed(c)}`;
      if (!yes.n) out.say(`${lo} 到 ${hi} 之間一個人都沒有，整欄都是 \`False\`。`);
      else if (!no.n) out.say('全圈進來了，整欄都是 `True`，等於什麼都沒說。');
      else if (parch && only.join() === '2,3,4') out.say('相關係數從 0.02 變成 0.28。這一欄沒有錯，只是它不是一條直線。');
      else if (parch && only.join() === '1') out.say('獨自上船的 0.30，有伴的 0.51。這就是 notebook 裡的 `is_alone`。');
      else if (!parch) out.say(c > 0.175 ? '0.18，只算手足和配偶，再怎麼圈也就這樣了。兩欄加起來才圈得到 0.28。' : `只算手足和配偶，圈起來是 ${signed(c)}。最多也只圈得到 0.18，要兩欄加起來才行。`);
      else out.say(`圈起來的 ${yes.rate.toFixed(2)}，其他人 ${no.rate.toFixed(2)}。能不能圈得差更多？`);
    };
  },
});
