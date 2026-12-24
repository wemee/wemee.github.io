import { createLoop } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { frame, pct, picture, qSample, snow } from '@/lib/lab/denoise/paint';
import { ready } from '@/lib/lab/denoise/ready';
import { ALPHABARS, walk, type Walk } from '@/lib/lab/denoise/sample';
import { loadUNet, PIXELS, SIZE, type UNet } from '@/lib/lab/denoise/unet';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

const STEPS = 10;
const STRENGTHS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];

/** 「擦掉」要有一個手指高 */
const ROW = 44;

type Stroke = [number, number][];

const arc = (cx: number, cy: number, r: number, from = 0, to = 6.3): Stroke =>
  Array.from({ length: 30 }, (_, i) => {
    const a = from + ((to - from) * i) / 29;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
/** 一進來先放一張笑臉，下筆就清掉。座標是 0～32 */
export const SMILE: Stroke[] = [arc(16, 16, 9.5), arc(12.5, 13, 0.4), arc(19.5, 13, 0.4), arc(16, 16.5, 4.8, 0.35, 2.8)];

/** 筆畫 → 32×32、[-1, 1]。粗細跟 MNIST 差不多，邊緣是軟的 */
export function rasterize(strokes: Stroke[]): Float32Array {
  const near = new Float32Array(PIXELS).fill(Infinity);
  const dab = (x0: number, y0: number, x1: number, y1: number) => {
    const [dx, dy] = [x1 - x0, y1 - y0];
    const len = dx * dx + dy * dy;
    for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - 3)); y < Math.min(SIZE, Math.max(y0, y1) + 3); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - 3)); x < Math.min(SIZE, Math.max(x0, x1) + 3); x++) {
        const t = len ? Math.max(0, Math.min(1, ((x + 0.5 - x0) * dx + (y + 0.5 - y0) * dy) / len)) : 0;
        const d = Math.hypot(x + 0.5 - x0 - t * dx, y + 0.5 - y0 - t * dy);
        if (d < near[y * SIZE + x]) near[y * SIZE + x] = d;
      }
    }
  };
  for (const s of strokes) s.forEach(([x, y], i) => dab(...(s[i - 1] ?? [x, y]), x, y));
  return near.map((d) => Math.max(-1, Math.min(1, 2 * (2.1 - d) - 1)));
}

/** 從第幾步開始往回走（0～999） */
const entry = (strength: number) => Math.round(999 * strength);
/** 蓋上雜訊之後，草稿還剩幾成 */
export const left = (strength: number) => Math.sqrt(ALPHABARS[entry(strength)]);

/** diffusers 的 img2img：總共 steps 步，只走最後 steps × strength 步 */
export function img2img(net: UNet, init: Float32Array, noise: Float32Array, digit: number, strength: number): Walk {
  const steps = Math.round(STEPS * strength);
  const from = entry(strength);
  return walk(net, qSample(init, ALPHABARS[from], noise), { steps, from, digit });
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const gap = wide ? 40 : 14;
  const boards = wide ? 3 : 2;
  const tile = Math.min((w - 9 * 4) / 10, wide ? 62 : 34);
  // 圖底下那一行 ROW 高：左邊是標籤，畫板那格的右邊是「擦掉」，不佔畫板
  const size = Math.min((w - gap * (boards - 1)) / boards, h - tile - ROW - (wide ? 20 : 18));
  return { wide, size, noisy: size + gap, out: (boards - 1) * (size + gap), strip: { y: h - tile - (wide ? 20 : 18), tile, step: wide ? Math.min((w - tile) / 9, tile + 24) : (w - tile) / 9 } };
}

export interface View {
  init: Float32Array;
  noisy: Float32Array;
  out: Float32Array;
  strength: number;
  strip: (Float32Array | null)[];
  /** 左邊那張是他自己畫的，不是一開始放的笑臉 */
  mine: boolean;
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, size, noisy, out, strip } = layout(w, h);
  const put = (values: Float32Array, x: number, label: string, color: string = INK.dim, edge?: string) => {
    picture(ctx, values, x, 0, size);
    frame(ctx, x, 0, size, edge);
    ctx.font = `${wide ? 15 : 13}px ${SANS}`;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(label, x, size + (wide ? 27 : 26));
  };
  put(v.init, 0, v.mine ? '你畫的' : '在這裡畫', INK.text, INK.touch);
  if (wide) put(v.noisy, noisy, `先加雜訊，加到 ${Math.round(v.strength * 100)}% 的地方`);
  put(v.out, out, wide ? '再從那裡去噪回來' : '去噪回來', INK.cyan, INK.cyan);

  STRENGTHS.forEach((s, i) => {
    const x = i * strip.step;
    const on = Math.abs(s - v.strength) < 0.03;
    if (v.strip[i]) picture(ctx, v.strip[i]!, x, strip.y, strip.tile);
    frame(ctx, x, strip.y, strip.tile, on ? INK.white : INK.line);
    ctx.font = `${on ? '700 ' : ''}${wide ? 13 : 12}px ${MONO}`;
    ctx.fillStyle = on ? INK.white : INK.dim;
    ctx.textAlign = 'center';
    ctx.fillText(s.toFixed(1), x + strip.tile / 2, strip.y + strip.tile + 15);
  });
}

const CLEAR = `
.redraw { position: absolute; translate: -100% 0; height: ${ROW}px; padding: 0 0 0 20px; border: 0; background: none; color: ${INK.text}; font: 15px ${SANS}; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
.redraw:disabled { visibility: hidden; }
.redraw:focus-visible { outline: 3px solid ${INK.touch}; }
@media (hover: hover) { .redraw:hover { color: ${INK.touch}; } }`;

export default defineCell({
  ask: '隨手畫一張，它能改成 6 嗎？',
  invite: '在左邊那格亂畫，再拖 `strength` 找最好看的一格。',
  code: `
    init = load_image("你畫的.png").resize((32, 32))
    out = [[again|pipe]]("[[digit]]", image=init, num_inference_steps=10, strength=[[strength]]).images[0]
    ax[0].imshow(init); ax[0].axis("off")
    ax[1].imshow(out); ax[1].axis("off")
  `,
  params: {
    again: call({ label: '用另一片雜訊再跑一次' }),
    digit: pick('6', ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], { label: '要它改成哪個數字' }),
    strength: num(0.4, { min: 0.1, max: 1, step: 0.1, label: '改多少' }),
  },
  height: 380,
  demo: [{ set: 'digit', to: '3', hold: 2200 }],
  note: 'pipe 換成第 03 堂那種只會畫數字的小模型，整個在你的瀏覽器裡跑，所以咒語只能是 0 到 9。strength 的意思跟 Stable Diffusion 一樣：10 步裡只走最後那幾步。',
  leaves: '你的草稿它看得懂了。怎麼包成一個工具，讓別人也能用？',

  run(out) {
    let net: UNet | null = null;
    let strokes: Stroke[] = SMILE;
    let sample = true;
    /** 訪客自己選過數字了（示範換的不算） */
    let picked = false;
    let pen: Stroke | null = null;
    let noise = snow('ink1');
    const blank = new Float32Array(PIXELS).fill(-1);
    const view: View = { init: rasterize(strokes), noisy: blank, out: blank, strength: out.values.strength, strip: STRENGTHS.map(() => null), mine: false };

    /** 正在算的那一條；自己的算完，再補下面那一排 */
    let job: { walk: Walk; slot: number } | null = null;
    let main: Walk | null = null;
    let stale = false;
    const key = (s: number) => STRENGTHS.findIndex((v) => Math.abs(v - s) < 0.03);

    const stage = out.canvas({ height: (w) => (w >= 620 ? [320, (w - 80) / 3 + ROW + 82] : [256, (w - 14) / 2 + ROW + 52]), label: '左邊是你畫的，右邊是它改的' }, (ctx, w, h) => {
      draw(ctx, w, h, view);
      const { size } = layout(w, h);
      Object.assign(clear.style, { left: `${size}px`, top: `${size}px` });
      clear.disabled = !strokes.length;
    });

    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'redraw';
    clear.textContent = '擦掉';
    clear.addEventListener(
      'click',
      () => {
        strokes = [];
        sample = false;
        view.init = view.noisy = view.out = blank;
        view.strip.fill(null);
        view.mine = false;
        main = job = null;
        stale = false;
        stage.label = '畫板是空的';
        stage.draw();
        out.say(null);
      },
      { signal: out.signal },
    );
    if (!out.thumb) {
      const style = document.createElement('style');
      style.textContent = CLEAR;
      stage.canvas.parentElement!.append(style, clear);
    }

    const redraw = () => {
      view.init = rasterize(strokes);
      view.strip.fill(null);
      restart(true);
    };
    /** 畫的時候不要一直從頭來：這一條跑完再換新的 */
    const restart = (soft = false) => {
      const { digit, strength } = out.values;
      view.strength = strength;
      view.noisy = qSample(view.init, ALPHABARS[entry(strength)], noise);
      if (soft && main && !main.done) stale = true;
      else if (net) {
        main = img2img(net, view.init, noise, Number(digit), strength);
        job = null;
        stale = false;
      }
      loop.start();
    };

    stage.drag({
      start(p) {
        const { size, strip } = layout(stage.width, stage.height);
        if (p.y > strip.y - 6) {
          const i = Math.round((p.x - strip.tile / 2) / strip.step);
          if (STRENGTHS[i]) out.set('strength', STRENGTHS[i]);
          return false;
        }
        // 從框線上起筆也算，手指沒那麼準
        if (p.x > size + 6 || p.y > size + 6) return false;
        if (sample) strokes = [];
        sample = false;
        // 示範到一半就下筆：數字換回標題問的那個
        if (!picked) out.set('digit', '6');
        view.mine = true;
        pen = [[(p.x / size) * SIZE, (p.y / size) * SIZE]];
        strokes = [...strokes, pen];
        redraw();
        return true;
      },
      move(p) {
        const { size } = layout(stage.width, stage.height);
        const [x, y] = [(p.x / size) * SIZE, (p.y / size) * SIZE];
        const last = pen!.at(-1)!;
        if (Math.hypot(x - last[0], y - last[1]) < 0.3) return;
        pen!.push([x, y]);
        redraw();
      },
      end() {
        pen = null;
        const { strength, digit } = out.values;
        if (strength > 0.35 && strength < 0.65) out.say(`右邊是它改的。還不像 \`${digit}\`，就把 \`strength\` 往右拖。`);
        else tell([]);
      },
    });
    stage.hover((p) => {
      const { size } = layout(stage.width, stage.height);
      stage.canvas.style.cursor = p && p.x < size && p.y < size ? 'crosshair' : '';
    });

    /** 算一小段。回傳 false 就是全部算完了 */
    const work = (): void | false => {
      if (!net || !main) return false;
      for (const from = performance.now(); performance.now() - from < 10; ) {
        if (!main.done) {
          main.step();
          // 正在畫的時候只換成品，不要每一筆都從雪花重演
          if (!pen || main.done) view.out = main.done ? main.x : main.x0;
          if (main.done) {
            const slot = key(view.strength);
            if (slot >= 0 && !stale) view.strip[slot] = main.x;
            if (stale) restart();
          }
          continue;
        }
        if (pen) return;
        if (!job || job.walk.done) {
          if (job) view.strip[job.slot] = job.walk.x;
          const slot = view.strip.findIndex((v) => !v);
          if (slot < 0 || out.thumb) return false;
          job = { slot, walk: img2img(net, view.init, noise, Number(out.values.digit), STRENGTHS[slot]) };
        }
        job.walk.step();
      }
    };
    // 不用 out.loop：那個只有值變了、碰了畫布才會醒，這裡每次重算都要自己叫醒它
    const loop = createLoop({
      element: out.el,
      update: () => void (work() === false && loop.pause()),
      render: () => stage.draw(),
    });
    out.signal.addEventListener('abort', () => loop.destroy());

    const tell = (changed: string[]) => {
      const { digit, strength, again } = out.values;
      if (!strokes.length) out.say(strength < 0.45 ? '紙是空的，雜訊又太薄，它沒東西可以改。把 `strength` 往右拖。' : `你什麼都沒畫，它還是寫得出 \`${digit}\`：看著雪花，它自己畫。`);
      else if (strength >= 0.95) out.say('雜訊把你畫的全蓋掉了，它等於從頭自己畫。草稿白畫了。');
      else if (strength <= 0.35) out.say(`只動了最後幾步，幾乎還是你畫的，看不太出是 \`${digit}\`。`);
      else if (strength >= 0.65) out.say(`草稿只剩 ${pct(left(strength))}，右邊幾乎是它自己寫的 \`${digit}\`。往左拖，把你的筆畫找回來。`);
      else if (changed.includes('digit')) out.say(`同一張草稿，叫它當 \`${digit}\`，它就往 \`${digit}\` 修。`);
      else if (changed.includes('again') && again > 0) out.say('草稿沒變，換一片雜訊，修出來又不一樣。');
      else if (changed.includes('strength')) out.say('大的形狀聽你的，筆畫聽它的。再往旁邊一格，天平就倒了。');
      else out.say(null);
    };

    return async ({ digit, strength, again }, changed) => {
      net ??= await ready(out, loadUNet());
      if (!net) return;
      if (changed.includes('digit') && out.el.closest('[data-touched]')) picked = true;
      if (changed.includes('again')) noise = snow(`ink${again + 1}`);
      if (changed.includes('again') || changed.includes('digit')) view.strip.fill(null);
      stage.label = `你的草稿往 ${digit} 改，strength ${strength}`;
      restart();
      tell(changed);
    };
  },
});
