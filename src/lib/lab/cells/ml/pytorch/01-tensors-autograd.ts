import { clamp, ease, sound } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num, snip } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';
import { BACKWARD, comet, FORWARD, show } from '@/lib/lab/pytorch/flow';
import { giveBack } from '@/lib/lab/pytorch/handoff';

/** y = x ** p（＋ 2 * x）在 x 這一點，每一關各把晃動放大幾倍 */
export function grads(x: number, p: number, more: boolean) {
  const power = p * x ** (p - 1);
  const line = more ? 2 : 0;
  return { power, line, total: power + line };
}

/** x 晃一格代表多少 */
const SWING = 0.01;
/** 晃多快（弧度／秒） */
const PACE = 8;
/** 一整趟倒流花幾秒 */
const TRIP = 1.5;

export interface View {
  x: number;
  p: number;
  more: boolean;
  /** age 秒之前，x 被推離原位多遠（−1～1） */
  u: (age: number) => number;
  /** 倒流走到哪裡；null 是還沒按過 */
  trip: number | null;
}

/** 回傳 x 那顆珠子在哪，拖曳要用 */
export function draw(ctx: Ctx, w: number, h: number, { x, p, more, u, trip }: View) {
  const wide = w >= 600;
  const g = grads(x, p, more);
  const size = wide ? 15 : 13;
  const xl = wide ? 46 : 20;
  const xr = w - (wide ? 46 : 20);
  const at = (t: number) => xl + (xr - xl) * t;
  const lane = h - (wide ? 40 : 38); // 橘色那條回程
  const top = wide ? 30 : 26;
  const half = (lane - (wide ? 40 : 36) - top) / 2;
  const cy = top + half;
  // 一格多高：讓這條算式最陡的地方剛好不出畫面，拖 x 的時候才看得出誰大誰小
  const most = Math.max(...[-3, 3].map((v) => Math.abs(grads(v, p, more).total)));
  const steep = grads(3, p, more).power;
  const [upper, lower] = more ? [-half * 0.24, half * 0.72] : [0, 0];
  const A = Math.min(wide ? 13 : 11, (half - 5) / most, (half + upper - 5) / steep);
  const speed = (xr - xl) / 1.15;
  const wave = (s: number) => u((s - xl) / speed) * A;

  const [split, op, join] = more ? [0.14, 0.42, 0.7] : [0, 0.5, 1];

  /** 一段管子：粗細就是放大幾倍。lift 是離中線多遠 */
  const pipe = (t0: number, t1: number, gain: (t: number) => number, lift: (t: number) => number) => {
    const n = Math.max(8, Math.round((at(t1) - at(t0)) / 3));
    const s = Array.from({ length: n + 1 }, (_, i) => t0 + ((t1 - t0) * i) / n);
    const wall = (side: number) => s.map((t) => [at(t), cy + lift(t) + side * (Math.abs(gain(t)) * A + 5)] as const);
    const trace = (pts: readonly (readonly [number, number])[]) => pts.forEach(([a, b], i) => (i ? ctx.lineTo(a, b) : ctx.moveTo(a, b)));
    const [up, down] = [wall(-1), wall(1)];
    ctx.beginPath();
    trace(up);
    [...down].reverse().forEach(([a, b]) => ctx.lineTo(a, b));
    ctx.fillStyle = INK.well;
    ctx.fill();
    ctx.strokeStyle = INK.line;
    ctx.lineWidth = 1.5;
    for (const side of [up, down]) {
      ctx.beginPath();
      trace(side);
      ctx.stroke();
    }
    const line = s.map((t) => [at(t), cy + lift(t) - gain(t) * wave(at(t))] as const);
    ctx.beginPath();
    trace(line);
    [...s].reverse().forEach((t) => ctx.lineTo(at(t), cy + lift(t)));
    ctx.fillStyle = FORWARD;
    ctx.globalAlpha = 0.24;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    trace(line);
    ctx.strokeStyle = FORWARD;
    ctx.lineWidth = wide ? 3 : 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const ramp = (t: number, a: number, b: number) => smooth(clamp((t - a) / (b - a), 0, 1));
  const flare = wide ? 0.05 : 0.09;
  const lift = (t: number) => ramp(t, split, split + 0.13) - ramp(t, join - 0.12, join);
  if (more) {
    pipe(0, split, () => 1, () => 0);
    pipe(split, join, (t) => 1 + (g.power - 1) * ramp(t, op, op + flare), (t) => upper * lift(t));
    pipe(split, join, (t) => 1 + (g.line - 1) * ramp(t, op, op + flare), (t) => lower * lift(t));
    pipe(join, 1, (t) => g.power + (g.total - g.power) * ramp(t, join, join + flare), () => 0);
  } else pipe(0, 1, (t) => 1 + (g.power - 1) * ramp(t, op, op + flare), () => 0);

  // 每一關
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const gate = (t: number, y: number, label: string) => {
    ctx.font = `600 ${size + 2}px ${MONO}`;
    const half = ctx.measureText(label).width / 2 + 9;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(at(t) - half, y - 17, half * 2, 34);
    ctx.strokeStyle = INK.dim;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(at(t) - half, y - 17, half * 2, 34);
    ctx.fillStyle = INK.white;
    ctx.fillText(label, at(t), y + 1);
  };
  gate(op, cy + upper, `** ${p}`);
  if (more) {
    gate(op, cy + lower, '* 2');
    gate(join, cy, '+');
  }

  // 兩端的珠子，和它們晃多大
  const bead = (px: number, amp: number, y: number, color: string) => {
    ctx.strokeStyle = INK.faint;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const e of [-1, 1]) {
      ctx.moveTo(px - 7, cy + e * amp);
      ctx.lineTo(px + 7, cy + e * amp);
    }
    ctx.moveTo(px, cy - amp);
    ctx.lineTo(px, cy + amp);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(px, y, wide ? 9 : 8, 0, Math.PI * 2);
    ctx.fill();
  };
  const beadY = cy - u(0) * A;
  bead(xl, A, beadY, INK.touch);
  bead(xr, Math.abs(g.total) * A, cy - g.total * wave(xr), FORWARD);
  ctx.font = `${size}px ${SANS}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.text;
  ctx.textAlign = 'left';
  ctx.fillText(`x 晃 ±${SWING}`, xl - 9, size);
  ctx.textAlign = 'right';
  ctx.fillText(`y 晃 ±${show(Math.abs(g.total) * SWING, 4)}`, xr + 9, size);

  // 回程：從 y 倒著走
  const done = trip === null ? 0 : trip;
    const fork = more ? 11 : 0;
  const home = wide ? 0.13 : 0.24;
  const road = (t0: number, t1: number, dy: number) => {
    ctx.moveTo(at(t0), lane + dy);
    ctx.lineTo(at(t1), lane + dy);
  };
  ctx.lineWidth = 2;
  ctx.strokeStyle = trip === null ? INK.line : INK.faint;
  ctx.setLineDash(trip === null ? [4, 6] : []);
  ctx.beginPath();
  if (more) {
    road(home, 0.27, 0);
    for (const e of [-1, 1]) {
      ctx.moveTo(at(0.27), lane);
      ctx.lineTo(at(0.27) + fork, lane + e * fork);
      ctx.lineTo(at(join) - fork, lane + e * fork);
      ctx.lineTo(at(join), lane);
    }
    road(join, 1, 0);
  } else road(home, 1, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textBaseline = 'middle';
  if (trip !== null) {
    const passed = (t: number) => 1 - done * (1 - home) <= t;
    ctx.fillStyle = BACKWARD;
    ctx.font = `700 ${size + 3}px ${MONO}`;
    const tag = (t: number, dy: number, label: string) => {
      const half = ctx.measureText(label).width / 2 + 6;
      ctx.fillStyle = INK.bg;
      ctx.fillRect(at(t) - half, lane + dy - 11, half * 2, 22);
      ctx.fillStyle = BACKWARD;
      ctx.textAlign = 'center';
      ctx.fillText(label, at(t), lane + dy + 1);
    };
    if (passed(1)) tag(more ? 0.86 : 0.8, 0, '1');
    if (passed(op)) {
      tag(op, -fork, `× ${show(g.power)}`);
      if (more) tag(op, fork, '× 2');
    }
    if (done < 1) {
      const head = 1 - done * (1 - home);
      for (const e of more ? [-1, 1] : [0]) {
        comet(
          ctx,
          (t) => {
            const s = Math.min(1, head + (1 - t) * 0.09);
            return [at(s), lane + (s < join - 0.01 && s > 0.28 ? e * fork : 0)];
          },
          wide ? 7 : 6,
        );
      }
    }
  }
  ctx.textAlign = 'left';
  const landed = trip !== null && done >= 1;
  ctx.fillStyle = INK.dim;
  ctx.font = `${size}px ${MONO}`;
  ctx.fillText('x.grad', xl - 9, lane - (wide ? 17 : 16));
  ctx.fillStyle = landed ? BACKWARD : INK.dim;
  ctx.font = `700 ${landed ? size + 11 : size + 3}px ${MONO}`;
  ctx.fillText(landed ? show(g.total) : 'None', xl - 9, lane + 8);
  return { x: xl, y: beadY, amp: A };
}

export default defineCell({
  ask: 'x 晃一下，y 會晃多大？',
  invite: '先把 `x` 往左拖，再按 `y.backward()`，讓它倒著走回來。',
  code: `
    x = torch.tensor([[x]], requires_grad=True)
    y = x ** [[p]] [[more|+ 2 * x]]
    [[back|y.backward()]]  # 反向傳播，算 dy/dx
    x.grad
  `,
  params: {
    x: num(3, { min: -3, max: 3, step: 0.5, label: 'x 的值' }),
    p: num(2, { min: 1, max: 3, label: '幾次方' }),
    more: snip(false, { label: '再加一條路：加上 2 乘 x' }),
    back: call({ label: '執行 y.backward()，從 y 倒著算梯度' }),
  },
  height: 340,
  demo: [
    { set: 'x', to: 1, ms: 900, hold: 700 },
    { set: 'x', to: 3, ms: 700, hold: 300 },
    { set: 'back', to: 1, hold: 2600 },
  ],
  note: '波浪放大的倍率是真的：左右兩邊用同一把尺，只是把 0.01 畫大了。左邊那顆珠子可以抓起來自己晃。',
  leaves: '一個 x 會算了。那幾千個數字疊在一起，能拿來做什麼？',

  run(out) {
    giveBack(out);
    let trip: number | null = null;
    // 記下 x 最近兩秒怎麼晃的，管子裡每一點看到的是比較早的那一刻
    const RATE = 120;
    const past = new Float32Array(RATE * 2);
    let head = 0;
    let clock = 0;
    let hand: number | null = null;
    const push = (v: number) => (past[(head = (head + 1) % past.length)] = v);
    for (let i = past.length; i--; ) push(Math.sin(((past.length - i) / RATE) * PACE));
    const u = (age: number) => {
      const k = clamp(age * RATE, 0, past.length - 2);
      const i = Math.floor(k);
      const a = past[(head - i + past.length * 2) % past.length];
      const b = past[(head - i - 1 + past.length * 2) % past.length];
      return a + (b - a) * (k - i);
    };

    let grip = { x: 0, y: 0, amp: 1 };
    const stage = out.canvas({ height: [270, 340], label: 'x 的晃動經過每一格運算' }, (ctx, w, h) => {
      grip = draw(ctx, w, h, { ...out.values, u, trip });
    });
    out.loop((dt) => {
      if (!out.reduced || hand !== null) {
        clock += dt;
        const next = hand ?? Math.sin(clock * PACE + past.length);
        const now = u(0);
        for (let i = 1; i <= RATE * dt; i++) push(now + (next - now) * (i / (RATE * dt)));
      }
      if (trip !== null && trip < 1) trip = Math.min(1, trip + dt / (out.reduced ? 0.01 : TRIP));
    });
    stage.drag({
      start: (p) => Math.hypot(p.x - grip.x, p.y - grip.y) < 34 && ((hand = u(0)), true),
      move: (p) => (hand = clamp((hand ?? 0) - p.dy / Math.max(8, grip.amp * 1.6), -1, 1)),
      end: () => {
        // 放手後從它停的地方接著自己晃
        clock = (Math.asin(clamp(hand ?? 0, -1, 1)) - past.length) / PACE;
        hand = null;
      },
    });

    return ({ x, p, more, back }, changed) => {
      const g = grads(x, p, more);
      if (!back) trip = null;
      else if (changed.includes('back')) {
        trip = 0;
        // 一路往下的三個音，時間對著畫面上的站
        const tune = [
          ['C6', 0],
          [more ? 'A5' : 'G5', (more ? 0.67 : 0.57) * TRIP],
          ['C5', TRIP],
        ] as const;
        if (!out.thumb) for (const [freq, delay] of tune) sound.pluck(freq, { delay, gain: 0.22, id: `back${freq}` });
      } else trip ??= 1;
      stage.label = `x 是 ${x}，y 晃動的幅度是 x 的 ${show(g.total)} 倍`;

      const size = show(Math.abs(g.total) * SWING, 4);
      if (back && more) out.say(`兩條路各自倒著走，回到 x 再加起來：${show(g.power)} + 2 = ${show(g.total)}。`);
      else if (g.total === 0) out.say('x 在 0，怎麼晃 y 都不動。這裡是平的，梯度就是 0。');
      else if (back) out.say(`從 1 出發往回走，過這一關乘 ${show(g.power)}，回到 x 就是 ${show(g.total)}。`);
      else if (g.total < 0) out.say(`x 往上晃 0.01，y 反而往下晃 ${size}。梯度是負的，就是這個意思。`);
      else out.say(`x 晃 0.01，y 晃 ${size}，${show(g.total)} 倍。這個倍率就叫梯度。`);
    };
  },
});
