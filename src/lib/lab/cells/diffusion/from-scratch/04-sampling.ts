import { lerp, sound } from '@/lib/kit';
import { INK, ramp } from '@/lib/lab/colors';
import { FACE_RADIUS, sampler, start, type Run } from '@/lib/lab/denoise/face';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num, snip } from '@/lib/lab/live/params';
import { MONO, type Ctx } from '@/lib/lab/plot';

const POINTS = 400;
/** 這幾個點的路畫粗一點，才看得出直的、彎的還是抖的 */
const STARS = [INK.orange, INK.cyan, INK.green, INK.magenta];

/** 時間往右流：左邊是雪花，右邊是成品，越靠近終點越大 */
export function river(w: number, h: number) {
  const wide = w >= 620;
  // 臉的半徑：桌機幾乎頂到上下，手機留左上角給雪花
  const r = wide ? h / 2 - 12 : Math.min(h * 0.38, w * 0.33);
  const from = wide ? { x: h * 0.5, y: h * 0.5, k: h / 5.8 } : { x: w * 0.25, y: h * 0.32, k: h / 9.5 };
  const to = { x: w - r - 8, y: wide ? h / 2 : h - r - 24, k: r / FACE_RADIUS };
  return {
    wide,
    /** 時間 u 的那一片，畫布上的 x */
    x: (u: number) => lerp(from.x, to.x, u),
    place(u: number, x: number, y: number): [number, number] {
      const k = lerp(from.k, to.k, u);
      return [lerp(from.x, to.x, u) + x * k, lerp(from.y, to.y, u) - y * k];
    },
  };
}

/** 從第 a 站畫到第 b 站的路（可以是小數） */
export function drawTrails(ctx: Ctx, w: number, h: number, run: Run, a: number, b: number) {
  const map = river(w, h);
  const spot = (j: number, k: number) => {
    const i = Math.min(run.stops.length - 1, Math.floor(j));
    const f = j - i;
    const next = Math.min(run.stops.length - 1, i + 1);
    const [p, q] = [run.stops[i], run.stops[next]];
    return map.place(lerp(run.at[i], run.at[next], f), lerp(p[k], q[k], f), lerp(p[k + 1], q[k + 1], f));
  };
  const n = run.stops[0].length / 2;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let j = Math.floor(a); j < b; j++) {
    const [s, e] = [Math.max(a, j), Math.min(b, j + 1)];
    const u = lerp(run.at[j], run.at[Math.min(run.at.length - 1, j + 1)], 0.5);
    ctx.strokeStyle = ramp('dusk', 0.34 + 0.42 * u);
    ctx.globalAlpha = 0.16 + 0.12 * u;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = STARS.length; k < n; k++) {
      ctx.moveTo(...spot(s, k * 2));
      ctx.lineTo(...spot(e, k * 2));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 2;
    STARS.forEach((color, k) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(...spot(s, k * 2));
      ctx.lineTo(...spot(e, k * 2));
      ctx.stroke();
    });
  }
  ctx.restore();
}

/** 走到第 j 站的那群點 */
export function drawDots(ctx: Ctx, w: number, h: number, run: Run, j: number, alpha = 1) {
  const map = river(w, h);
  const i = Math.min(run.stops.length - 1, Math.floor(j));
  const next = Math.min(run.stops.length - 1, i + 1);
  const f = j - i;
  const u = lerp(run.at[i], run.at[next], f);
  const [p, q] = [run.stops[i], run.stops[next]];
  const r = lerp(1.3, map.wide ? 2.5 : 2, u);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = ramp('dusk', lerp(0.6, 1, u));
  ctx.beginPath();
  const stars: [number, number][] = [];
  for (let k = 0; k < p.length; k += 2) {
    const [x, y] = map.place(u, lerp(p[k], q[k], f), lerp(p[k + 1], q[k + 1], f));
    if (k / 2 < STARS.length) stars.push([x, y]);
    else {
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();
  stars.forEach(([x, y], k) => {
    ctx.fillStyle = STARS[k];
    ctx.beginPath();
    ctx.arc(x, y, r + 2.5, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
}

export function drawLabels(ctx: Ctx, w: number, h: number, calls: number) {
  const map = river(w, h);
  ctx.save();
  ctx.font = `${map.wide ? 14 : 13}px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText('t = 199，全是雜訊', map.wide ? 4 : 0, h - 6);
  ctx.textAlign = 'right';
  ctx.fillText('t = 0', w - 4, h - 6);
  ctx.textAlign = map.wide ? 'center' : 'right';
  ctx.fillStyle = INK.text;
  const [x, y] = map.wide ? [map.x(0.46), 18] : [w - 4, 16];
  ctx.font = `${map.wide ? 15 : 14}px ${MONO}`;
  ctx.fillText(`model() 叫了 ${calls} 次`, x, y);
  ctx.restore();
}

export default defineCell({
  ask: '兩百步的路，二十步走得完嗎？',
  invite: '把 `20` 往左拖，看笑臉什麼時候垮掉。',
  code: `
    x = [[again|torch.randn(n, 2)]]  # 一張「圖」只有 2 個數字，就是一個點
    seq = torch.linspace(T - 1, 0, [[steps]])  # 從 199 走到 0，分幾步
    for j, i in enumerate(seq):
        eps = model(x, t)
        x0 = (x - (1 - ab).sqrt() * eps) / ab.sqrt()  # 猜終點在哪
        [[jitter|eps = keep * eps + fresh * torch.randn_like(x)]]  # DDPM 會抖
        x = ab_next.sqrt() * x0 + (1 - ab_next).sqrt() * eps
  `,
  params: {
    again: call({ label: '重抽一批雪花' }),
    steps: num(20, { values: [1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 50, 100, 200], label: '走幾步' }),
    jitter: snip(false, { label: 'DDPM：每一步都加一點新的雜訊' }),
  },
  height: 340,
  demo: [
    { set: 'steps', to: 3, ms: 1300, hold: 1500 },
  ],
  note: 'notebook 的一張圖有 1,024 個數字，畫不出它走的路；這裡換成兩個數字，一張圖就是平面上的一個點，整個資料集排起來是一張笑臉。點這麼少，去噪有精確公式，所以 model 不必訓練。越靠右畫得越大，只是為了看清楚。',
  leaves: '它想畫什麼就畫什麼。能不能用一句話，叫它畫一隻貓？',

  run(out) {
    let run: Run = sampler(start(POINTS), out.values.steps, out.values.jitter);
    /** 目前畫到第幾站 */
    let front = 0;
    let drawn = 0;
    /** 拖的途中直接看結果，停手才從頭流一遍 */
    let quick = out.reduced;
    let idle = 0;
    let last = 0;
    let layer: HTMLCanvasElement | null = null;
    let old: HTMLCanvasElement | null = null;
    let size = '';

    const sheet = (w: number, h: number) => {
      const c = document.createElement('canvas');
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.getContext('2d')!.scale(dpr, dpr);
      return c;
    };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [280, 380] : [280, 330]), label: '一群點從亂流成笑臉' }, (ctx, w, h) => {
      if (size !== `${w}x${h}` || !layer) {
        size = `${w}x${h}`;
        layer = sheet(w, h);
        old = null;
        drawn = 0;
      }
      const g = layer.getContext('2d')!;
      if (!drawn) {
        g.clearRect(0, 0, w, h);
        drawDots(g, w, h, run, 0, 0.55);
      }
      const to = Math.min(front, run.stops.length - 1);
      if (to > drawn) {
        drawTrails(g, w, h, run, drawn, to);
        drawn = to;
      }
      const u = to >= run.steps ? 1 : lerp(run.at[Math.floor(to)], run.at[Math.min(run.at.length - 1, Math.floor(to) + 1)], to % 1);
      if (old && to < run.steps) {
        // 新的還沒流到的地方先留著上一次的，正好可以比
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.rect(river(w, h).x(u), 0, w, h);
        ctx.clip();
        ctx.drawImage(old, 0, 0, w, h);
        ctx.restore();
      }
      ctx.drawImage(layer, 0, 0, w, h);
      drawDots(ctx, w, h, run, to);
      drawLabels(ctx, w, h, Math.min(run.steps, Math.ceil(to)));
    });

    out.loop((dt) => {
      // 200 步要算一陣子，一格只算一小段，畫面才不會卡
      for (const from = performance.now(); !run.done && performance.now() - from < 7; ) run.step();
      if (quick) {
        if (run.done) front = run.steps;
        idle += dt;
        if (out.reduced) return run.done ? false : undefined;
        if (idle > 0.35 && run.done) {
          quick = false;
          snapshot();
          front = drawn = 0;
        }
        return;
      }
      const before = Math.floor(front);
      front = Math.min(front + dt * Math.min(run.steps / 1.1, 28), run.stops.length - 1);
      if (Math.floor(front) > before && run.steps <= 50) sound.tone({ freq: 240 + 520 * (front / run.steps), type: 'sine', release: 0.05, gain: 0.025, id: 'flow', gap: 40 });
      if (front >= run.steps) {
        sound.chord(['C5', 'E5', 'G5'], { gain: 0.03, strum: 0.05 });
        return false;
      }
    });

    const snapshot = () => {
      if (!layer || front < run.steps) return;
      old = sheet(stage.width, stage.height);
      const g = old.getContext('2d')!;
      g.drawImage(layer, 0, 0, stage.width, stage.height);
      drawDots(g, stage.width, stage.height, run, run.steps);
    };

    return ({ again, steps, jitter }, changed) => {
      const now = performance.now();
      const soon = now - last < 260;
      last = now;
      snapshot();
      run = sampler(start(POINTS, `face${again}`), steps, jitter, `jitter${again}`);
      front = drawn = 0;
      idle = 0;
      quick = out.reduced || (soon && changed.includes('steps'));
      stage.label = `${POINTS} 個點從高斯雜訊走到笑臉，走 ${steps} 步${jitter ? '，每一步都抖' : ''}`;
      if (steps <= 3) out.say(`只問 ${steps} 次，每次都猜「大概在中間」，點就擠成一團。`);
      else if (steps < 10) out.say(`${steps} 步，臉還在，可是有些點卡在半路。再多幾步試試。`);
      else if (jitter && steps >= 100) out.say('這就是 DDPM：每一步都抖，路走得歪七扭八，還是排成了笑臉。');
      else if (jitter) out.say('抖過之後，同一片雪花每次落在不同地方。點掉它，落點就固定了。');
      else if (steps >= 100) out.say(`問了模型 ${steps} 次，落點跟 20 步差不多。多走的路，圖上看不出來。`);
      else if (changed.includes('again') && again > 0) out.say('換一批雪花，每個點都落在別的地方，排出來還是同一張臉。');
      else if (steps < 20) out.say(`${steps} 步已經很像了。不抖的路很平滑，一步可以跨很遠。`);
      else out.say(null);
    };
  },
});
