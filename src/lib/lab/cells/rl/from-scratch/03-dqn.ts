import { damp } from '@/lib/kit';
import { createRng } from '@/lib/kit/rng';
import { resetPole, stepPole, type Pole } from '@/lib/lab/cartpole';
import { INK, rampRGB, type RGB } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Box, type Ctx } from '@/lib/lab/plot';
import { BINS, greedy, learnTable, TYPICAL, type Table } from '@/lib/lab/rl/bins';
import { loadNets, NUMBERS, type PoleNet } from '@/lib/lab/rl/nets';
import { between, carAt, drawPole, toppled } from '@/lib/lab/rl/pole';

/** 表練的是第 1 號種子，跟 100 次的平均差不多 */
const SEED = 1;
const FULL = 500;
/** notebook 那個網路 300 回合裡最好的那一刻，平均撐幾步（1,000 回合） */
export const NET_SCORE = 247;
/** 每個數字用 1 px 畫。網路排成 96 欄 */
const NET_COLS = 96;

export interface View {
  who: 'table' | 'net';
  bins: number;
  /** 一個數字一個像素，2·bins² 欄 × bins² 列 */
  sheet: CanvasImageSource | null;
  netSheet: CanvasImageSource | null;
  seen: number;
  state: Pole;
  steps: number;
  fell: number;
  push: -1 | 0 | 1;
  turn: number;
}

const fmt = (n: number) => n.toLocaleString('en-US');

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const wide = w >= 720;
  const small = w < 480;
  const field: Box = wide ? [0, 0, w - 344, h] : [0, 126, w, h - 126];
  const [fx, fy, fw, fh] = field;
  const table = v.who === 'table';
  const count = v.bins ** 4 * 2;

  /* 一個數字一個像素 */
  ctx.save();
  ctx.beginPath();
  ctx.rect(fx, fy, fw, fh);
  ctx.clip();
  ctx.fillStyle = INK.well;
  ctx.fillRect(fx, fy, fw, fh);
  // 每多切幾格，表會長到多大：先把框畫出來
  const [mx, my] = [fx + fw / 2, fy + fh / 2];
  ctx.font = `12px ${MONO}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'right';
  for (const b of small ? [8, 10, 12] : [8, 10, 12, 16]) {
    const [bw, bh] = [2 * b * b, b * b];
    if (bw > fw || bh > fh || b <= v.bins) continue;
    ctx.strokeStyle = INK.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(mx - bw / 2) + 0.5, Math.round(my - bh / 2) + 0.5, bw, bh);
    ctx.fillStyle = INK.dim;
    const under = my + bh / 2 + 14;
    ctx.fillText(`${b} 格`, mx + bw / 2 - 3, under < fy + fh ? under : my - bh / 2 + 15);
  }
  const [tw, th] = [2 * v.bins ** 2, v.bins ** 2];
  if (v.sheet) {
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = table ? 1 : 0.35;
    ctx.drawImage(v.sheet, Math.round(mx - tw / 2), Math.round(my - th / 2), tw, th);
    ctx.globalAlpha = 1;
  }
  if (v.netSheet && !table) {
    const [nw, nh] = [NET_COLS, Math.ceil(NUMBERS / NET_COLS)];
    const [nx, ny] = [Math.round(mx - nw / 2), Math.round(my - nh / 2)];
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = INK.well;
    ctx.fillRect(nx - 8, ny - 8, nw + 16, nh + 16);
    ctx.drawImage(v.netSheet, nx, ny, nw, nh);
    ctx.strokeStyle = INK.orange;
    ctx.lineWidth = 2;
    ctx.strokeRect(nx - 5, ny - 5, nw + 10, nh + 10);
    ctx.fillStyle = INK.orange;
    ctx.font = `700 14px ${SANS}`;
    ctx.textAlign = 'center';
    const text = '整個網路就這麼大';
    const wide = ctx.measureText(text).width;
    ctx.fillStyle = INK.well;
    ctx.fillRect(mx - wide / 2 - 8, ny - 34, wide + 16, 24);
    ctx.fillStyle = INK.orange;
    ctx.fillText(text, mx, ny - 17);
  }
  const shown = (Math.min(tw, fw) * Math.min(th, fh)) / (tw * th);
  if (table && shown < 0.999) {
    const text = `畫面只放得下 ${Math.round(shown * 100)}%`;
    ctx.font = `700 ${small ? 14 : 17}px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK.bg;
    ctx.fillRect(fx, fy, ctx.measureText(text).width + 24, small ? 28 : 36);
    ctx.fillStyle = INK.white;
    ctx.fillText(text, fx + 12, fy + (small ? 15 : 19));
  }
  ctx.restore();

  /* 平衡台 */
  const stage: Box = wide ? [w - 310, 0, 310, h * 0.5] : [0, 0, w - 128, 112];
  const [sx, sy, sw, sh] = stage;
  // 台子窄，鏡頭跟著車走一半
  const u = Math.min(sw / 3.3, sh / 1.72);
  ctx.save();
  ctx.beginPath();
  ctx.rect(sx - 4, sy, sw + 8, sh + 2);
  ctx.clip();
  const down = v.fell >= 0;
  const angle = down && v.steps < FULL ? toppled(v.state[2], v.fell) : v.state[2];
  drawPole(ctx, [v.state[0], v.state[1], angle, v.state[3]], {
    cx: sx + sw / 2 + carAt(v.state[0], u, sw / 2, 0.5) - v.state[0] * u,
    floor: sy + sh - 8,
    u,
    pole: down && v.steps < FULL ? INK.red : INK.orange,
    push: down ? 0 : v.push,
    pushColor: table ? INK.cyan : INK.orange,
    pose: { turn: v.turn, wings: down ? 0.2 : [0.95 - angle * 3, 0.95 + angle * 3], eyes: down ? (v.steps < FULL ? 'dizzy' : 'happy') : 'open', look: 0.6 },
  });
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `800 ${wide ? 28 : 20}px ${MONO}`;
  ctx.fillStyle = down && v.steps < FULL ? INK.red : INK.white;
  ctx.fillText(`${v.steps}`, sx, sy + (wide ? 22 : 16));

  /* 兩邊的帳 */
  const rows = [
    { name: '表', on: table, n: count, score: TYPICAL[v.bins], color: INK.cyan },
    { name: '網路', on: !table, n: NUMBERS, score: NET_SCORE, color: INK.orange },
  ];
  if (wide) {
    const y0 = h * 0.5 + 34;
    const step = (h - y0) / 2 + 6;
    rows.forEach((r, i) => {
      const y = y0 + i * step;
      ctx.textAlign = 'left';
      ctx.fillStyle = r.on ? r.color : INK.dim;
      ctx.font = `700 16px ${SANS}`;
      ctx.fillText(r.name, sx, y);
      ctx.font = `800 20px ${MONO}`;
      ctx.fillText(fmt(r.n), sx + 42, y);
      const at = sx + 42 + ctx.measureText(fmt(r.n)).width + 6;
      ctx.font = `14px ${SANS}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText('個數字', at, y);
      const line = i ? `平均撐 ${r.score} 步` : `走過 ${percent(v.seen)} 的格子，平均撐 ${r.score} 步`;
      ctx.fillStyle = r.on ? INK.white : INK.dim;
      ctx.font = `14px ${SANS}`;
      ctx.fillText(line, sx, y + 24);
    });
    return;
  }
  const x = w - 112;
  rows.forEach((r, i) => {
    const y = 14 + i * 40;
    ctx.fillStyle = r.on ? r.color : INK.dim;
    ctx.font = `700 13px ${SANS}`;
    ctx.fillText(r.name, x, y);
    ctx.font = `800 14px ${MONO}`;
    ctx.fillText(fmt(r.n), x + 34, y);
    ctx.font = `12px ${SANS}`;
    ctx.fillStyle = r.on ? INK.white : INK.dim;
    ctx.fillText(`平均 ${r.score} 步`, x, y + 17);
  });
  if (table) {
    ctx.fillStyle = INK.dim;
    ctx.fillText(`走過 ${percent(v.seen)}`, x, 112);
  }
}

const percent = (p: number) => (p >= 0.0995 ? `${Math.round(p * 100)}%` : `${(p * 100).toFixed(1)}%`);

/** 圖下面那句話。說到的比例一律從 seen 算，才會跟圖上寫的「走過幾成」加起來剛好 100% */
export function verdict({ who, bins, seen }: Pick<View, 'who' | 'bins' | 'seen'>): string {
  const n = fmt(bins ** 4 * 2);
  const score = TYPICAL[bins];
  if (who === 'net') return `${fmt(NUMBERS)} 個數字，平均撐 ${NET_SCORE} 步。沒走過的狀態也答得出來。`;
  if (bins >= 24) return `${n} 個數字，${(100 - Number((seen * 100).toFixed(1))).toFixed(1)}% 沒走過，還是 0。平均剩 ${score} 步。`;
  if (bins >= 12) return `切細一倍，數字就多 16 倍，走過的只剩 ${percent(seen)}。沒有比較厲害。`;
  return bins <= 4 ? `切太粗，差很多的狀態被當成同一格，平均 ${score} 步。` : `平均 ${score} 步。切得再細一點看看。`;
}

/** 還沒走過的格子：深淺相間，看得出是一格一格的 */
const EMPTY: RGB[] = [
  [10, 58, 72],
  [15, 74, 90],
];

/** 四個數字攤成平面：直的是位置與角度，橫的是速度、角速度與動作 */
export function sheetOf(t: Table): HTMLCanvasElement {
  const { bins: b, Q, visited } = t;
  const top = Q.reduce((m, q) => Math.max(m, q), 1);
  return bitmap(b * b, b * b * 2, (row, col) => {
    const cell = (Math.floor(row / b) * b + Math.floor(col / 2 / b)) * b * b + (row % b) * b + (Math.floor(col / 2) % b);
    return visited[cell] ? rampRGB('tide', 0.55 + 0.45 * (Q[cell * 2 + (col % 2)] / top)) : EMPTY[(Math.floor(row / b) + Math.floor(col / 2 / b)) % 2];
  });
}

const netSheetOf = (net: PoleNet) => {
  const top = net.w.reduce((m, x) => Math.max(m, Math.abs(x)), 0) * 0.45;
  return bitmap(Math.ceil(NUMBERS / NET_COLS), NET_COLS, (r, c) => {
    const k = r * NET_COLS + c;
    return k < NUMBERS ? rampRGB('ember', 0.35 + 0.65 * Math.min(1, Math.abs(net.w[k]) / top)) : [0, 43, 54];
  });
};

export default defineCell({
  ask: '表切得越細，就越厲害嗎？',
  invite: '把 `bins` 往右拖。一個像素就是表裡的一個數字。',
  code: `
    bins = [[bins]]  # 四個數字，各切成幾格
    table = np.zeros([bins] * 4 + [2])
    q = nn.Sequential(  # 不列表，改用網路
        nn.Linear(n_obs, 64), nn.ReLU(),
        nn.Linear(64, 64), nn.ReLU(),
        nn.Linear(64, n_act),
    )
    a = int([[who]].argmax())
  `,
  params: {
    bins: num(6, { values: BINS, label: '每個數字切成幾格' }),
    who: pick('table', ['table', 'net'], { label: '讓表還是網路決定', show: (o) => (o === 'table' ? 'table[cut(s)]' : 'q(s)') }),
  },
  height: 330,
  demo: [{ set: 'bins', to: 24, ms: 2600, hold: 2400 }],
  note: '表是在你的瀏覽器裡當場練的：和上一課同一條更新式，300 回合，epsilon 的降法跟 notebook 一樣。平均步數是同一種切法練 100 次的平均。網路是先用 notebook 的程式練好、挑 300 回合裡最好的那一刻存下來的，權重壓成 8 位元。',
  leaves: '網路贏了，可是它的訓練很不穩，今天會、明天忘。有沒有現成的、穩一點的？',

  run(out) {
    const view: View = { who: 'table', bins: 6, sheet: null, netSheet: null, seen: 0, state: [0, 0, 0, 0], steps: 0, fell: -1, push: 0, turn: 0 };
    const rng = createRng(7);
    let net: PoleNet | null = null;
    let table: Table | null = null;
    let policy: ((s: Pole) => 0 | 1) | null = null;
    let last: Pole = resetPole(rng);
    let next: Pole = last;
    let owed = 0;
    const stage = out.canvas({ height: [280, 400], label: '表和網路各有幾個數字' }, (ctx, w, h) => draw(ctx, w, h, view));

    const reset = () => {
      last = next = view.state = resetPole(rng);
      Object.assign(view, { steps: 0, fell: -1, push: 0 });
      owed = 0;
    };
    // 表的格子太多時要十幾毫秒，等到下一格動畫才算，拖的時候才不會卡
    const study = () => {
      if (table?.bins !== view.bins) {
        table = learnTable(view.bins, SEED);
        view.sheet = sheetOf(table);
        view.seen = table.seen;
      }
      policy = view.who === 'net' && net ? (s) => net!.act(s) : greedy(table);
    };

    out.loop((dt) => {
      if (!policy) study();
      if (view.fell >= 0) {
        view.fell += dt;
        if (view.fell > 1) reset();
        return;
      }
      owed += dt * (out.reduced ? 25 : 50 * Math.min(4, 1 + Math.max(0, view.steps - 90) / 60));
      while (owed >= 1 && view.fell < 0) {
        owed--;
        const a = policy!(next);
        const r = stepPole(next, a);
        last = next;
        next = r.state;
        view.push = a ? 1 : -1;
        if (++view.steps >= FULL || r.over) view.fell = 0;
      }
      view.state = between(last, next, view.fell >= 0 ? 1 : Math.min(1, owed));
      view.turn = damp(view.turn, view.push * 0.75, 5, dt);
    });

    const speak = () => out.say(view.who === 'net' && !net ? '網路還在下載。' : verdict(view));

    return async ({ bins, who }, changed) => {
      view.bins = bins;
      view.who = who;
      policy = null;
      if (changed.length) reset();
      stage.label = `每個數字切 ${bins} 格，表有 ${fmt(bins ** 4 * 2)} 個數字，平均撐 ${TYPICAL[bins]} 步；網路只有 ${fmt(NUMBERS)} 個數字`;
      if (changed.includes('bins') || !table) study();
      speak();
      if (!net) {
        const nets = await loadNets('/lab/data/rl-dqn.bin', 'relu', out.signal);
        if (!nets) return out.signal.aborted ? undefined : out.say('網路檔沒有下載成功，重新整理再試一次。');
        [net] = nets;
        view.netSheet = netSheetOf(net);
        policy = null;
        if (view.who === 'net') speak();
      }
    };
  },
});
