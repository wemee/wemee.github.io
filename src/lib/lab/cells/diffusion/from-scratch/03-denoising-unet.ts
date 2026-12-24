import { INK } from '@/lib/lab/colors';
import { loadMnist, type Digit } from '@/lib/lab/denoise/digits';
import LOSS from '@/lib/lab/denoise/loss.json';
import { alike, frame, hiss, pct, picture, qSample, snow } from '@/lib/lab/denoise/paint';
import { ready } from '@/lib/lab/denoise/ready';
import { loadUNet, type UNet } from '@/lib/lab/denoise/unet';
import { schedule } from '@/lib/lab/diffusion';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num, pick } from '@/lib/lab/live/params';
import { axes, MONO, SANS, type Ctx } from '@/lib/lab/plot';

/** notebook 的那三行：linspace(1e-4, 0.02, 200) 再乘 1000 / T，走到底才真的只剩雪花 */
export const ALPHABARS = schedule(200, (1e-4 * 1000) / 200, (0.02 * 1000) / 200);
/** 原圖剩 34%。再往右，模型就開始看不出是誰了 */
export const START = 90;
const TOP = 0.2;

export interface Guess {
  t: number;
  /** 模型真正收到的那張 */
  input: Float32Array;
  /** 扣掉它認為的雜訊之後，它心裡乾淨的樣子 */
  x0: Float32Array;
  loss: number;
}

/** 走到底時 loss 只有萬分之一，三位小數會變成 0 */
const short = (loss: number) => loss.toFixed(loss < 0.0095 ? 4 : 3);

/** 看一眼、猜一次。input 通常是 q_sample(x, t, noise)，也可以整張都是雜訊 */
export function guess(net: UNet, input: Float32Array, noise: ArrayLike<number>, t: number): Guess {
  const ab = ALPHABARS[t];
  const pred = net.predict(input, ab);
  let sum = 0;
  const x0 = input.map((v, i) => {
    sum += (pred[i] - noise[i]) ** 2;
    return (v - Math.sqrt(1 - ab) * pred[i]) / Math.sqrt(ab);
  });
  return { t, input, x0, loss: sum / input.length };
}

export interface View {
  now: Guess;
  /** 原圖；整張都是雜訊的時候沒有原圖 */
  truth: ArrayLike<number> | null;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  if (wide) {
    const size = Math.min(h - 26, (w - 330) / 2);
    const x = size * 2 + 100;
    return { wide, size, second: size + 52, truth: { x, y: 0, size: 84 }, plot: [x, 104, w - x - 12, size - 104 + 26] as [number, number, number, number] };
  }
  const size = Math.min((w - 34) / 2, h - 126);
  const y = size + 34;
  // 平板：兩張圖靠在一起，原圖擺第三，底下整排留給 loss
  if (w >= 480) return { wide, size, second: size + 52, truth: { x: size * 2 + 88, y: 0, size: 84 }, plot: [40, y + 14, w - 40 - 12, h - y - 14] as [number, number, number, number] };
  return { wide, size, second: w - size, truth: { x: 0, y: y + 4, size: 60 }, plot: [98, y + 14, w - 98 - 10, h - y - 14] as [number, number, number, number] };
}

export function draw(ctx: Ctx, w: number, h: number, { now, truth }: View) {
  const { wide, size, second, truth: small, plot } = layout(w, h);
  picture(ctx, now.input, 0, 0, size);
  frame(ctx, 0, 0, size);
  picture(ctx, now.x0, second, 0, size);
  frame(ctx, second, 0, size, INK.cyan);

  // 中間的箭頭：看一眼，猜一次
  const mid = (size + second) / 2;
  const len = wide ? 15 : 9;
  ctx.strokeStyle = INK.text;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mid - len, size / 2);
  ctx.lineTo(mid + len, size / 2);
  ctx.moveTo(mid + len - 7, size / 2 - 7);
  ctx.lineTo(mid + len, size / 2);
  ctx.lineTo(mid + len - 7, size / 2 + 7);
  ctx.stroke();

  ctx.font = `${wide ? 15 : 13}px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.text;
  ctx.fillText(truth ? '模型看到的' : '模型看到的（全是雜訊）', 0, size + 19);
  ctx.fillStyle = INK.cyan;
  ctx.fillText('它猜原本長這樣', second, size + 19);

  if (truth) picture(ctx, truth, small.x, small.y, small.size);
  frame(ctx, small.x, small.y, small.size, truth ? INK.line : INK.faint);
  if (!truth) {
    ctx.fillStyle = INK.dim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('沒有', small.x + small.size / 2, small.y + small.size / 2);
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (wide) {
    ctx.fillStyle = INK.dim;
    ctx.fillText('原圖', small.x + small.size + 14, small.y + 20);
    ctx.font = `14px ${MONO}`;
    ctx.fillText('loss', small.x + small.size + 14, small.y + 50);
    ctx.font = `700 24px ${MONO}`;
    ctx.fillStyle = INK.orange;
    ctx.fillText(short(now.loss), small.x + small.size + 14, small.y + 77);
  } else {
    ctx.fillStyle = INK.dim;
    ctx.fillText('原圖', small.x, small.y + small.size + 17);
    ctx.textAlign = 'right';
    ctx.font = `700 14px ${MONO}`;
    ctx.fillStyle = INK.orange;
    ctx.fillText(`loss ${short(now.loss)}`, w, plot[1] - 2);
  }

  const ax = axes(ctx, { box: plot, x: [0, 199], y: [0, TOP], xlabel: 't', xticks: [0, 50, 100, 150, 199], yticks: [0, 0.1, 0.2], size: wide ? 13 : 12 });
  ax.line(LOSS.t, LOSS.loss.map((v) => Math.min(TOP, v)), { color: INK.orange, width: 2.5 });
  const y = Math.min(TOP, now.loss);
  ax.vline(now.t, { color: INK.faint, dash: [3, 4] });
  ctx.fillStyle = INK.touch;
  ctx.beginPath();
  ctx.arc(ax.px(now.t), ax.py(y), wide ? 8 : 9, 0, Math.PI * 2);
  ctx.fill();
  return ax;
}

export default defineCell({
  ask: '只看一眼雪花，猜得出底下是誰嗎？',
  invite: '點 `q_sample(x, t, noise)`，把底下的數字抽掉，看它還猜得出什麼。',
  code: `
    x = mnist[[[i]]][0]
    t = [[t]]  # 加到第幾步，最多 199
    noise = [[again|torch.randn_like(x)]]
    pred = model([[seen]], t)
    loss = F.mse_loss(pred, noise)
  `,
  params: {
    i: num(12, { min: 0, max: 99, label: '第幾張圖' }),
    t: num(START, { min: 0, max: 199, label: '加到第幾步' }),
    again: call({ label: '重抽雜訊' }),
    seen: pick('q_sample(x, t, noise)', ['q_sample(x, t, noise)', 'noise'], { label: '給模型看什麼' }),
  },
  height: 340,
  demo: [{ set: 'i', to: 25, ms: 1500, hold: 1200 }],
  note: '加噪的排程跟 notebook 一樣，走到 199 原圖只剩 0.6%。模型是 notebook 那個 TinyUNet 的瘦身版（11 萬 6 千個參數），先訓練好，在你的瀏覽器裡跑。橘線是它在 1000 張測試圖上每個 t 的平均 loss，黃點是現在這一張。',
  leaves: '純雜訊它也猜得出東西，可惜糊糊的。讓它一點一點猜回去，會變清楚嗎？',

  run(out) {
    let net: UNet | null = null;
    let digits: Digit[] = [];
    let view: View | null = null;
    let ax: ReturnType<typeof draw> | null = null;
    const stage = out.canvas({ height: (w) => (w >= 620 ? [270, (w - 330) / 2 + 28] : [270, 310]), label: '一張雪花和模型猜的樣子' }, (ctx, w, h) => {
      if (view) ax = draw(ctx, w, h, view);
    });
    const inPlot = (p: { x: number; y: number }) => {
      const [x, y, w] = layout(stage.width, stage.height).plot;
      return p.x > x - 12 && p.x < x + w + 12 && p.y > y - 12;
    };
    const put = (x: number) => ax && out.set('t', Math.round(Math.max(0, Math.min(199, ax.at({ x, y: 0 }).x))));
    stage.drag({
      start(p) {
        if (!inPlot(p)) return false;
        put(p.x);
        return true;
      },
      move: (p) => put(p.x),
    });
    stage.hover((p) => {
      const on = !!p && inPlot(p);
      out.light(on ? 't' : null);
      stage.canvas.style.cursor = on ? 'ew-resize' : '';
    });

    return async ({ i, t, again, seen }, changed) => {
      if (!net) {
        const got = await ready(out, Promise.all([loadUNet(), loadMnist()]));
        if (!got) return;
        [net, digits] = got;
      }
      const real = seen !== 'noise';
      const noise = snow(`unet/${i}/${again}`);
      const now = guess(net, real ? qSample(digits[i].x, ALPHABARS[t], noise) : noise, noise, t);
      view = { now, truth: real ? digits[i].x : null };
      stage.draw();
      if (changed.length < 4) hiss(real ? 1 - ALPHABARS[t] : 1);
      stage.label = `${real ? `加到第 ${t} 步的 ${digits[i].label}` : '一整片雜訊'}，和模型一次猜出來的樣子，loss ${short(now.loss)}`;
      if (!real && t < 50) out.say('給它全是雜訊的圖，卻騙它只加到這裡，它就猜壞了。`t` 要說實話。');
      else if (!real && t < 135) out.say(`底下什麼都沒有。你說只加到第 ${t} 步，它就硬是看出筆畫來。`);
      else if (!real) out.say('你老實說幾乎全是雜訊，它就只敢猜一團。一步一步問，字才長得出來。');
      else if (t <= 4) out.say('雜訊淡到快看不見，反而最難猜，所以 `loss` 最高。');
      else if (t >= 160) out.say(`原圖只剩 ${pct(Math.sqrt(ALPHABARS[t]))}，看一眼不可能猜到。\`loss\` 卻快要歸零了。`);
      else if (t >= 115) out.say('它認不出來了，只好把可能的數字全部平均，糊成一團。');
      else if (changed.includes('t')) out.say('雪花越濃，`loss` 越低：整張幾乎都是雜訊，當然好猜。圖卻越來越糊。');
      else if (changed.includes('i')) {
        const sure = alike(now.x0, digits[i].x);
        if (sure > 0.8) out.say(`底下是 ${digits[i].label}。只看一眼，它就猜到大概，只是有點糊。`);
        else out.say(`底下是 ${digits[i].label}，這張它猜歪了。只給它看一眼，本來就會這樣。`);
      }
      else if (changed.includes('again')) out.say('數字沒變，換一片雪花，它猜的細節也跟著變。');
      else out.say(null);
    };
  },
});
