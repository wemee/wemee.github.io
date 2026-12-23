import { damp } from '@/lib/kit/juice';
import { INK } from '@/lib/lab/colors';
import { actor, nameTag, nearest, pack, paint, place, walk, type Actor } from '@/lib/lab/crowd';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { axes, SANS, ticks, type Axes, type Box, type Ctx } from '@/lib/lab/plot';
import { steady } from '@/lib/lab/steady';
import { CLASSES, describe, PEOPLE, rate, TOWNS, type Passenger } from '@/lib/lab/titanic';

/** seaborn 畫類別的順序：class 是有順序的類別，其他照資料裡第一次出現的先後 */
const GROUPS = {
  class: { names: [...CLASSES] as string[], of: (p: Passenger): string | null => CLASSES[p.pclass - 1] },
  sex: { names: ['male', 'female'], of: (p: Passenger): string | null => p.sex },
  embark_town: { names: ['Southampton', 'Cherbourg', 'Queenstown'], of: (p: Passenger): string | null => p.port && TOWNS[p.port] },
};
export type By = keyof typeof GROUPS;

export interface Bar {
  name: string;
  people: Passenger[];
  mean: number;
  /** 95% 信賴區間 */
  ci: [number, number];
}

/** 從 n 個人裡重抽 n 個、算平均，這個平均的 q 分位數。重抽的結果就是二項分布，不必真的抽一千次 */
export function resampled(n: number, p: number, q: number): number {
  if (p <= 0 || p >= 1) return p;
  let log = n * Math.log(1 - p);
  let sum = Math.exp(log);
  let k = 0;
  while (sum < q && k < n) {
    log += Math.log(n - k) - Math.log(k + 1) + Math.log(p) - Math.log(1 - p);
    k++;
    sum += Math.exp(log);
  }
  return k / n;
}

export function bars(by: By): Bar[] {
  const { names, of } = GROUPS[by];
  return names.map((name) => {
    const people = PEOPLE.filter((p) => of(p) === name);
    const mean = rate(people);
    return { name, people, mean, ci: [resampled(people.length, mean, 0.025), resampled(people.length, mean, 0.975)] };
  });
}

/** 最高和最矮的長條，看起來差幾倍。矮的那條整條在圖外就是 Infinity */
export function looks(all: Bar[], low: number, high: number): number {
  const seen = all.map((b) => Math.max(0, Math.min(b.mean, high) - low));
  return Math.max(...seen) / Math.min(...seen);
}

export interface View {
  crowd: Actor[];
  by: By;
  bars: Bar[];
  low: number;
  high: number;
  pick: Actor | null;
}

const boxes = (w: number, h: number) => {
  const wide = w >= 640;
  const top = wide ? 74 : 56;
  const half = w * (wide ? 0.43 : w < 350 ? 0.48 : 0.47);
  return { wide, top, left: [0, top, half, h - top] as Box, right: [w - half, top, half, h - top] as Box };
};
const frame = (ctx: Ctx, box: Box, y: [number, number], names: string[], size: number) =>
  axes(ctx, {
    box,
    x: [-0.5, names.length - 0.5],
    y,
    // 刻度最細到 0.1：再細就要印兩位小數，手機上會把長條擠扁
    yticks: ticks(...y, Math.min(5, Math.round((y[1] - y[0]) * 10))),
    xticks: names.map((_, k) => k),
    xformat: (k) => names[k],
    size,
  });
const short = (names: string[], wide: boolean) => (wide ? names : names.map((n) => (n.length > 6 ? n[0] : n)));
const BAR = 0.8;

/** 左邊那張：每一根長條就是那群人自己，活下來的從底下站起，剛好站到生還率那麼高 */
export function arrange(v: View, w: number, h: number, ctx: Ctx) {
  const { left, wide } = boxes(w, h);
  const ax = frame(ctx, left, [0, 1], short(v.bars.map((b) => b.name), wide), wide ? 13 : 12);
  const inside = new Set<number>();
  v.bars.forEach((b, k) => {
    const x = ax.px(k - BAR / 2);
    const width = ax.px(k + BAR / 2) - x;
    const tall = ax.inner[3];
    const group = [...b.people].sort((p, q) => Number(q.alive) - Number(p.alive)).map((p) => (inside.add(p.i), v.crowd[p.i]));
    place(group, { ...pack(group.length, width, tall), width, height: tall }, x, ax.inner[1], 'up');
  });
  for (const a of v.crowd) a.stay = inside.has(a.p.i) ? 1 : 0;
}

export function draw(ctx: Ctx, w: number, h: number, v: View): { left: Axes; right: Axes } {
  const { wide, left: a, right: b } = boxes(w, h);
  const names = short(v.bars.map((x) => x.name), wide);
  const size = wide ? 13 : 12;
  const { low, high } = v;

  // 左邊：整群人
  const left = frame(ctx, a, [0, 1], names, size);
  paint(ctx, v.crowd);
  const [lx, ly, lw, lh] = left.inner;
  ctx.fillStyle = 'rgba(0, 43, 54, 0.72)';
  ctx.fillRect(lx + 1, ly - 2, lw + 6, left.py(high) - ly + 2);
  ctx.fillRect(lx + 1, left.py(low), lw + 6, ly + lh - left.py(low) - 1);

  // 右邊：只有框起來的那一段，拉高到一樣大
  const right = frame(ctx, b, [low, high], names, size);
  const [rx, ry, rw, rh] = right.inner;
  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();
  v.bars.forEach((g, k) => {
    const x = right.px(k - BAR / 2);
    ctx.fillStyle = INK.blue;
    ctx.fillRect(x, right.py(g.mean), right.px(k + BAR / 2) - x, right.py(low) - right.py(g.mean));
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = wide ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(right.px(k), right.py(g.ci[0]));
    ctx.lineTo(right.px(k), right.py(g.ci[1]));
    ctx.stroke();
  });
  ctx.restore();

  // 左邊的框和右邊的圖之間，拉兩條線
  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.moveTo(lx + lw + 15, left.py(high));
  ctx.lineTo(rx - (wide ? 40 : 30), ry);
  ctx.moveTo(lx + lw + 15, left.py(low));
  ctx.lineTo(rx - (wide ? 40 : 30), ry + rh);
  ctx.stroke();
  ctx.setLineDash([]);

  // 可以直接拖的上下兩條邊
  for (const y of [left.py(high), left.py(low)]) {
    ctx.strokeStyle = ctx.fillStyle = INK.touch;
    ctx.lineWidth = 3;
    const end = lx + lw + 4;
    ctx.beginPath();
    ctx.moveTo(lx, y);
    ctx.lineTo(end, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(end - 9, y);
    ctx.lineTo(end - 3, y - 11);
    ctx.lineTo(end + 5, y - 11);
    ctx.lineTo(end + 11, y);
    ctx.lineTo(end + 5, y + 11);
    ctx.lineTo(end - 3, y + 11);
    ctx.fill();
  }

  // 差幾倍
  const real = looks(v.bars, 0, 1);
  const seen = looks(v.bars, low, high);
  const top = v.bars.reduce((m, x) => (x.mean > m.mean ? x : m));
  const end = v.bars.reduce((m, x) => (x.mean < m.mean ? x : m));
  const says = (x: number, limit: number, value: string, notes: string[], color: string) => {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    ctx.font = `900 ${wide ? 40 : 27}px ${SANS}`;
    ctx.fillText(value, x, wide ? 34 : 24);
    const after = x + ctx.measureText(value).width + 10;
    ctx.fillStyle = INK.dim;
    ctx.font = `${wide ? 15 : 13}px ${SANS}`;
    // 放得下就說仔細一點
    if (wide) ctx.fillText(notes.find((s) => after + ctx.measureText(s).width <= limit) ?? '', after, 34);
    else ctx.fillText(notes[1], x, 43);
  };
  says(lx, b[0] - 8, `${real.toFixed(1)} 倍`, [`${top.name} 是 ${end.name} 的幾倍`, '真的差這麼多'], INK.white);
  const off = Math.abs(seen / real - 1) > 0.02;
  const gone = seen > 99;
  says(rx, w, gone ? '不見了' : `${seen.toFixed(1)} 倍`, gone ? [`${end.name} 整條在圖的外面`, '矮的在圖的外面', ''] : ['報告上看起來差這麼多', '看起來差這麼多', '看起來'], off ? INK.orange : INK.white);
  if (v.pick) nameTag(ctx, w, h, v.pick, describe(v.pick.p));
  return { left, right };
}

export default defineCell({
  ask: '數字都是真的，圖還能騙人嗎？',
  invite: '把 `set_ylim` 的第一個數字往右拖，盯著右邊那張圖。',
  code: `
    fig, axes = plt.subplots(1, 2, figsize=(11, 4))
    sns.barplot(data=df, x="[[by]]", y="survived", ax=axes[0])
    sns.barplot(data=df, x="[[by]]", y="survived", ax=axes[1])
    axes[1].set_ylim([[low]], [[high]])  # 只動右邊那張的 y 軸
  `,
  params: {
    by: pick('class', ['class', 'sex', 'embark_town'], { label: '長條照什麼分' }),
    low: num(0, { min: 0, max: 0.44, step: 0.01, label: 'y 軸從哪裡開始' }),
    high: num(1, { min: 0.6, max: 1, step: 0.05, label: 'y 軸到哪裡結束' }),
  },
  height: 380,
  demo: [{ set: 'low', to: 0.2, ms: 1800, hold: 1800 }],
  note: '左邊把長條畫成那群人自己，亮著的是活下來的；真的 barplot 兩張都是右邊那樣。白線是 95% 信賴區間，seaborn 用重抽一千次估，這裡直接用公式算。',
  leaves: '圖會看了。可是有些規律藏在兩個欄位中間，要自己算一欄出來才看得到。',

  run(out) {
    steady(out);
    const crowd = PEOPLE.map(actor);
    const view: View = { crowd, by: 'class', bars: bars('class'), low: 0, high: 1, pick: null };
    let size = '';
    /** 點過的人：手指放開、滑鼠離開，名牌都還留著 */
    let kept: Actor | null = null;
    let plots: ReturnType<typeof draw>;
    const stage = out.canvas({ height: out.thumb ? 410 : [290, 420], label: '兩張長條圖' }, (ctx, w, h) => {
      lay();
      plots = draw(ctx, w, h, view);
    });
    function lay() {
      const now = `${stage.width}x${stage.height}`;
      if (now === size) return;
      size = now;
      // 排人要知道座標軸在哪，借一張看不到的紙來量
      const c = document.createElement('canvas').getContext('2d');
      if (c) arrange(view, stage.width, stage.height, c);
    }
    out.loop((dt) => {
      lay();
      const k = out.reduced ? 1e3 : 26;
      view.low = damp(view.low, out.values.low, k, dt);
      view.high = damp(view.high, out.values.high, k, dt);
      const still = Math.abs(view.low - out.values.low) + Math.abs(view.high - out.values.high) < 0.0005;
      // 停在剛剛好的值上：分母很小，差 0.0005 就會讓圖上寫 10.0 倍、那句話說 10.1 倍
      if (still) ((view.low = out.values.low), (view.high = out.values.high));
      if (!walk(crowd, dt, out.reduced) && still) return false;
    });

    /** 手指離哪條邊近 */
    const edge = (p: { x: number; y: number }) => {
      const { left } = plots;
      if (p.x < left.inner[0] - 12 || p.x > left.inner[0] + left.inner[2] + 16) return null;
      const [a, b] = [Math.abs(p.y - left.py(view.low)), Math.abs(p.y - left.py(view.high))];
      return Math.min(a, b) > 24 ? null : a <= b ? 'low' : 'high';
    };
    let held: 'low' | 'high' | null = null;
    stage.drag({
      start: (p) => (held = edge(p)) !== null,
      move: (p) => held && out.set(held, plots.left.at(p).y),
      end: () => (held = null),
    });
    stage.hover((p) => {
      const near = p && edge(p);
      view.pick = p ? (near || held ? null : nearest(crowd, p, 8)) : kept;
      stage.canvas.style.cursor = near ? 'ns-resize' : '';
      out.light(near || null);
    });
    stage.tap(() => (kept = view.pick));

    return ({ by, low, high }) => {
      view.pick = kept = null;
      if (by !== view.by) {
        view.by = by;
        view.bars = bars(by);
        size = '';
      }
      const real = looks(view.bars, 0, 1);
      const seen = looks(view.bars, low, high);
      const end = view.bars.reduce((m, x) => (x.mean < m.mean ? x : m));
      const saved = end.people.filter((p) => p.alive).length;
      stage.label = `${view.bars.map((b) => `${b.name} ${b.mean.toFixed(2)}`).join('，')}。實際差 ${real.toFixed(1)} 倍，右圖看起來差 ${Number.isFinite(seen) ? `${seen.toFixed(1)} 倍` : '無限多倍'}`;
      if (!Number.isFinite(seen)) out.say(`${end.name} 那 ${saved} 個活下來的人，在右邊的圖上不存在了。`);
      else if (seen > real * 1.25) out.say(`差 ${real.toFixed(1)} 倍，看起來像 ${seen.toFixed(1)} 倍。數字一個都沒改，只是沒從 0 開始。`);
      else if (high < 1 && low === 0) out.say('只動上限，長條一起變高，倍數沒變。從 0 開始，長度才能比。');
      else out.say(null);
    };
  },
});
