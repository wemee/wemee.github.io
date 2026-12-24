import { INK, rampRGB } from '@/lib/lab/colors';
import { loadMnist } from '@/lib/lab/denoise/digits';
import { alike, frame, hiss, pct, picture, qSample, snow, squint } from '@/lib/lab/denoise/paint';
import { ready } from '@/lib/lab/denoise/ready';
import { SIZE } from '@/lib/lab/denoise/unet';
import { schedule } from '@/lib/lab/diffusion';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num, snip } from '@/lib/lab/live/params';
import { bitmap, MONO, type Ctx } from '@/lib/lab/plot';

/** 位置 0～1 → 第幾步。T 換了，還是停在同一個比例的地方 */
export const stepAt = (at: number, T: number) => Math.round(at * (T - 1));
/** 在圓弧上的角度：原圖的係數是 cos，雜訊的係數是 sin，平方加起來永遠是 1 */
export const angle = (ab: number) => Math.acos(Math.sqrt(ab));

/** 論文是 T = 1000、每步 1e-4 → 0.02。步數少了幾倍，fix 就把每一步加重幾倍 */
export const bars = (T: number, fix: boolean) => schedule(T, fix ? 0.1 / T : 1e-4, fix ? 20 / T : 0.02);

/** 平均過的圖對比會變淡，拉回一樣的明暗才好比較 */
export function contrast(values: Float32Array): Float32Array {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) || 1;
  return values.map((v) => ((v - mean) / sd) * 0.6 - 0.35);
}

/** 又粗又圓的 0：瞇著眼最看得出來的一張 */
export const ROUND = 56;
/** 第幾次重抽 → 哪一片雪花。第一片挑過，後面的抽到什麼算什麼 */
export const flakes = (again: number) => snow(`x${again + 20}`);

/** 瞇起眼睛之後，跟瞇著看原圖有多像 */
export const visible = (xt: ArrayLike<number>, x0: ArrayLike<number>) => alike(squint(xt), squint(x0));
/** 低於這個，人就看不出圈圈了 */
export const SEEN = 0.66;

export interface View {
  T: number;
  t: number;
  x0: ArrayLike<number>;
  noise: ArrayLike<number>;
  alphabars: Float64Array;
}

/** 這麼寬就橫著排。1024 寬的筆電，Out 只有 607 */
const WIDE = 560;

/** 兩張一樣大的雪花，和右邊那條弧。(ox, oy) 是圓心：往右是原圖，往上是純雜訊 */
export function layout(w: number, h: number) {
  if (w >= WIDE) {
    const end = 52;
    const r = Math.min(h - 110, w * 0.235);
    const ox = w - r - end - 12;
    const size = Math.min(h - 26, (ox - end / 2 - 24 - 30) / 2);
    return { wide: true, size, bx: size + 24, by: 0, r, ox, oy: r + end + 24, end };
  }
  // 手機：兩張疊起來。弧上面那張雜訊的小圖有一半在圓心左邊，要讓出來
  const end = 36;
  const size = (h - 42) / 2;
  const r = Math.min(h - 100, w - size - end * 1.5 - 20);
  return { wide: false, size, bx: 0, by: size + 21, r, ox: w - r - end - 11, oy: (h + r + end - 14) / 2, end };
}

/** 模糊的圖放大時要跟著糊，一格一格的反而看不出形狀 */
function soft(ctx: Ctx, values: ArrayLike<number>, x: number, y: number, size: number) {
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(bitmap(SIZE, SIZE, (r, c) => rampRGB('dusk', (values[r * SIZE + c] + 1) / 2)), x, y, size, size);
  ctx.restore();
}

export function draw(ctx: Ctx, w: number, h: number, { T, t, x0, noise, alphabars }: View) {
  const { wide, size, bx, by, r, ox, oy, end } = layout(w, h);
  const [keep, add] = [Math.sqrt(alphabars[t]), Math.sqrt(1 - alphabars[t])];
  const xt = qSample(x0, alphabars[t], noise);
  const spot = (ab: number): [number, number] => [ox + Math.sqrt(ab) * r, oy - Math.sqrt(1 - ab) * r];

  picture(ctx, xt, 0, 0, size);
  frame(ctx, 0, 0, size);
  soft(ctx, contrast(squint(xt)), bx, by, size);
  frame(ctx, bx, by, size);
  ctx.font = `${wide ? 14 : 13}px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK.dim;
  ctx.fillText(`xt，t = ${t}`, 0, size + 16);
  ctx.fillText('瞇起眼睛', bx, by + size + 16);

  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(ox + 0.5, oy - r - 8);
  ctx.lineTo(ox + 0.5, oy + 0.5);
  ctx.lineTo(ox + r + 8, oy + 0.5);
  ctx.stroke();

  // 一步一個點；走到最後一步還碰不到的那一段用虛線
  ctx.setLineDash([2, 5]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK.red;
  ctx.beginPath();
  ctx.arc(ox, oy, r, -angle(alphabars[T - 1]), -Math.PI / 2, true);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = INK.violet;
  for (let i = 0; i < T; i++) {
    const [x, y] = spot(alphabars[i]);
    ctx.beginPath();
    ctx.arc(x, y, i <= t ? 2.4 : 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // 往兩軸投影，影子的長度就是公式裡的兩個係數
  const [x, y] = spot(alphabars[t]);
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = INK.faint;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, oy);
  ctx.lineTo(x, y);
  ctx.lineTo(ox, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = INK.text;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.fillStyle = INK.white;
  ctx.fillRect(ox, oy - 3, x - ox, 7);
  ctx.fillStyle = INK.violet;
  ctx.fillRect(ox - 3, y, 7, oy - y);

  picture(ctx, x0, ox + r + 10, oy - end + 4, end);
  frame(ctx, ox + r + 10, oy - end + 4, end);
  const top = oy - r - end - 16;
  picture(ctx, noise, ox - end / 2, top, end);
  frame(ctx, ox - end / 2, top, end);

  ctx.fillStyle = INK.touch;
  ctx.beginPath();
  ctx.arc(x, y, wide ? 11 : 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = INK.bg;
  ctx.lineWidth = 3;
  ctx.stroke();

  // 兩個百分比各自跟著自己那條影子的盡頭：雜訊在小圖旁邊，原圖在圓心底下
  ctx.font = `700 ${wide ? 17 : 14}px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.white;
  ctx.textBaseline = 'top';
  ctx.fillText(`原圖 ${pct(keep)}`, ox, oy + 11);
  ctx.fillStyle = INK.violet;
  ctx.textBaseline = 'middle';
  ctx.fillText(`雜訊 ${pct(add)}`, ox + end / 2 + 10, top + end / 2);
}

export default defineCell({
  ask: '加了兩百次雜訊，原圖就沒了嗎？',
  invite: '把 `100` 往右拖到底，再看「瞇起眼睛」那張。',
  code: `
    T = [[T]]  # 擴散步數
    betas = torch.linspace(1e-4, 0.02, T)
    [[fix|betas = betas * 1000 / T]]
    alphas = 1.0 - betas
    alphabars = torch.cumprod(alphas, dim=0)
    ab = alphabars[[[at]]]  # 現在是第幾步
    noise = [[again|torch.randn_like(x0)]]
    xt = ab.sqrt() * x0 + (1 - ab).sqrt() * noise  # 不用迴圈，一步到位
  `,
  params: {
    T: num(200, { values: [50, 100, 200, 500, 1000], label: '總共幾步' }),
    fix: snip(false, { label: '步數少了幾倍，每一步就加重幾倍' }),
    at: num(0.5, { min: 0, max: 1, step: 0.005, label: '現在是第幾步', show: (v, all) => String(stepAt(v, all.T)) }),
    again: call({ label: '重抽雜訊' }),
  },
  height: 310,
  demo: [{ set: 'at', to: 1, ms: 1500, hold: 1600 }],
  note: 'x0 是 MNIST 的第 56 張，一個又粗又圓的 0。「瞇起眼睛」是把每個像素跟旁邊的平均，再把對比拉開。兩個百分比是 ab.sqrt() 和 (1 - ab).sqrt()：加起來不是 100%，平方加起來才是 1，所以每一步都落在圓上。',
  leaves: 'x_t 要幾張有幾張了。那誰來看著它，把雜訊猜回去？',

  run(out) {
    let view: View | null = null;
    const stage = out.canvas({ height: (w) => (w >= WIDE ? [270, 312] : [272, 306]), label: '加了雜訊的數字，和它在四分之一圓上的位置' }, (ctx, w, h) => {
      if (view) draw(ctx, w, h, view);
    });

    const aim = (p: { x: number; y: number }) => {
      const { ox, oy } = layout(stage.width, stage.height);
      const a = Math.atan2(oy - p.y, p.x - ox);
      const { alphabars, T } = view!;
      let best = 0;
      for (let i = 1; i < T; i++) if (Math.abs(angle(alphabars[i]) - a) < Math.abs(angle(alphabars[best]) - a)) best = i;
      out.set('at', Math.round((best / (T - 1)) * 200) / 200);
    };
    stage.drag({
      start(p) {
        if (!view) return false;
        const { ox, oy, r } = layout(stage.width, stage.height);
        if (Math.abs(Math.hypot(p.x - ox, p.y - oy) - r) > 34 || p.x < ox - 24 || p.y > oy + 24) return false;
        aim(p);
        return true;
      },
      move: aim,
    });
    stage.hover((p) => {
      if (!p || !view) return out.light(null);
      const { ox, oy, r } = layout(stage.width, stage.height);
      const near = Math.abs(Math.hypot(p.x - ox, p.y - oy) - r) < 24;
      stage.canvas.style.cursor = near ? 'grab' : '';
      out.light(near ? 'at' : null);
    });

    return async ({ T, at, again, fix }, changed) => {
      const digits = await ready(out, loadMnist());
      if (!digits) return;
      const t = stepAt(at, T);
      view = { T, t, x0: digits[ROUND].x, noise: flakes(again), alphabars: bars(T, fix) };
      stage.draw();
      const [keep, add] = [Math.sqrt(view.alphabars[t]), Math.sqrt(1 - view.alphabars[t])];
      stage.label = `第 ${t} 步：原圖 ${pct(keep)}，雜訊 ${pct(add)}`;
      if (changed.length === 1) hiss(add);
      if (at > 0.97) {
        const left = pct(keep);
        if (keep < 0.02) out.say(fix && T < 1000 ? `一樣 ${T} 步，每步加重 ${1000 / T} 倍，走到底只剩 ${left}。圈圈真的不見了。` : `T = ${T}，走到底只剩 ${left}。這次瞇著眼也找不到了。`);
        else if (T <= 200 && visible(qSample(view.x0, view.alphabars[t], view.noise), view.x0) < SEEN) out.say(`原圖還剩 ${left}，只是這片雪花剛好蓋住圈圈。換一片再看。`);
        else if (T <= 200) out.say(`最後一步了，原圖還剩 ${left}，圈圈還在。點 \`betas * 1000 / T\` 那行試試。`);
        else out.say(`T = ${T}，走到底還剩 ${left}，快要看不見了。`);
      } else if (changed.includes('again') && again > 0) out.say('雜訊整片換掉，弧上的位置沒動。混多少只看第幾步。');
      else if (changed.includes('at') || at !== 0.5) out.say(`第 ${t} 步，可是沒有真的加 ${t} 次：一條公式直接跳到這裡。`);
      else out.say(null);
    };
  },
});
