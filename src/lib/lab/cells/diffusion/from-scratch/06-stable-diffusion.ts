import { createRng } from '@/lib/kit/rng';
import { INK, rampRGB } from '@/lib/lab/colors';
import { hiss } from '@/lib/lab/denoise/paint';
import { ready } from '@/lib/lab/denoise/ready';
import { defineCell } from '@/lib/lab/live/cell';
import { pick, snip } from '@/lib/lab/live/params';
import { bitmap, SANS, type Ctx } from '@/lib/lab/plot';
import { loadImage } from '@/lib/lab/thumbs/data';

export const WHO = ['a corgi', 'an astronaut', 'a robot', 'a cat'] as const;
export const WHERE = ['on a beach', 'in a snowy forest', 'on mars', 'in a library'] as const;
export const STYLE = ['photorealistic', 'oil painting', 'pencil sketch', 'pixel art'] as const;

const AXES = { who: WHO, where: WHERE, style: STYLE } as const;
type Axis = keyof typeof AXES;
const NAMES: Record<Axis, string> = { who: '主角', where: '地點', style: '畫法' };

export interface Prompt {
  who: string;
  where: string;
  style: string;
  seed: string;
}

export const src = (p: Prompt, latent = false) =>
  `/lab/diffusion/from-scratch/sd/${p.seed}-${WHO.indexOf(p.who as never)}${WHERE.indexOf(p.where as never)}${STYLE.indexOf(p.style as never)}${latent ? '-latent' : ''}.webp`;

/** 只換這一個詞，四種都列出來 */
export const variants = (p: Prompt, axis: Axis): Prompt[] => AXES[axis].map((value) => ({ ...p, [axis]: value }));

/** 舊圖換成新圖的順序：64×64 格，隨機一格一格換，像雪花把它蓋過去 */
const ORDER = (() => {
  const rng = createRng('dissolve');
  return Float32Array.from({ length: 64 * 64 }, () => rng.next());
})();

export interface View {
  old: CanvasImageSource | null;
  now: CanvasImageSource | null;
  mix: number;
  four: (CanvasImageSource | null)[];
  /** 四格裡哪一格是現在這張、滑鼠在哪一格 */
  on: number;
  over: number;
  axis: Axis;
  latent: boolean;
}

export function layout(w: number, h: number) {
  const wide = w >= 560;
  if (wide) {
    const size = Math.min(h - 26, (w - 28) / 2);
    const cell = (size - 10) / 2;
    return { wide, size, x: (w - size * 2 - 28) / 2, four: [0, 1, 2, 3].map((i) => ({ x: (w - size * 2 - 28) / 2 + size + 28 + (i % 2) * (cell + 10), y: Math.floor(i / 2) * (cell + 10), size: cell })) };
  }
  const cell = (w - 18) / 4;
  const size = Math.min(w, h - cell - 34);
  return { wide, size, x: (w - size) / 2, four: [0, 1, 2, 3].map((i) => ({ x: i * (cell + 6), y: h - cell, size: cell })) };
}

export function draw(ctx: Ctx, w: number, h: number, v: View, scratch?: HTMLCanvasElement) {
  const { wide, size, x, four } = layout(w, h);
  ctx.imageSmoothingEnabled = !v.latent;
  if (v.old && v.mix < 1) ctx.drawImage(v.old, x, 0, size, size);
  if (v.now) {
    if (v.mix >= 1 || !scratch) ctx.drawImage(v.now, x, 0, size, size);
    else {
      // 遮罩：順序比 mix 小的格子換成新的
      scratch.width = scratch.height = 384;
      const s = scratch.getContext('2d')!;
      s.imageSmoothingEnabled = false;
      s.drawImage(bitmap(64, 64, (r, c) => [0, 0, 0, ORDER[r * 64 + c] < v.mix ? 255 : 0]), 0, 0, 384, 384);
      s.globalCompositeOperation = 'source-in';
      s.drawImage(v.now, 0, 0, 384, 384);
      ctx.drawImage(scratch, x, 0, size, size);
    }
  }
  four.forEach((box, i) => {
    if (v.four[i]) ctx.drawImage(v.four[i]!, box.x, box.y, box.size, box.size);
    else {
      ctx.fillStyle = INK.well;
      ctx.fillRect(box.x, box.y, box.size, box.size);
    }
    if (i !== v.on && i !== v.over) return;
    ctx.strokeStyle = i === v.on ? INK.white : INK.text;
    ctx.lineWidth = i === v.on ? 3 : 2;
    ctx.strokeRect(box.x + 1.5, box.y + 1.5, box.size - 3, box.size - 3);
  });
  ctx.font = `${wide ? 15 : 13}px ${SANS}`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = INK.text;
  const tip = `同一團雜訊，只換${NAMES[v.axis]}`;
  if (wide) {
    ctx.fillText(v.latent ? '還沒解碼的底稿：4 張 64×64' : 'sd-turbo 一步畫好的', x, size + 20);
    ctx.fillText(tip, four[0].x, size + 20);
  } else ctx.fillText(tip, 0, four[0].y - 9);
}

export default defineCell({
  ask: '只換一個詞，畫面會變多少？',
  invite: '點 `a corgi` 換一個主角，看哪些東西留在原地。',
  code: `
    torch.manual_seed([[seed]])  # 決定一開始那團雜訊
    prompt = "[[who]] [[where]], [[style]]"
    image = pipe(prompt, num_inference_steps=1, guidance_scale=0.0[[latent|, output_type="latent"]]).images[0]
    plt.figure(figsize=(5, 5)); plt.imshow(image); plt.axis("off")
  `,
  params: {
    seed: pick('1', ['0', '1'], { label: '種子' }),
    who: pick('a corgi', WHO, { label: '主角' }),
    where: pick('on a beach', WHERE, { label: '地點' }),
    style: pick('photorealistic', STYLE, { label: '畫法' }),
    latent: snip(false, { label: '不解碼，直接看它畫的底稿' }),
  },
  height: 360,
  demo: [{ set: 'who', to: 'an astronaut', hold: 1500 }],
  note: '圖是在 Mac 上用 notebook 那個 sd-turbo 真的跑出來的，4×4×4 句話、2 個種子，先存好讓你換。底稿存檔時壓到 0～1 才看得見。',
  leaves: '換詞只能換個大概。想指定構圖，能不能先畫給它看？',

  run(out) {
    const images = new Map<string, HTMLImageElement | Promise<HTMLImageElement | ImageBitmap>>();
    /** 底稿是黑白的，上我們的深藍 → 米白 */
    const tint = (img: HTMLImageElement) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0, 128, 128);
      const { data } = g.getImageData(0, 0, 128, 128);
      return bitmap(128, 128, (r, k) => rampRGB('dusk', data[(r * 128 + k) * 4] / 255));
    };
    const loaded = new Map<string, CanvasImageSource>();
    const load = (p: Prompt, latent: boolean) => {
      const url = src(p, latent);
      if (!images.has(url))
        images.set(
          url,
          loadImage(url).then((img) => {
            loaded.set(url, latent ? (tint(img) as unknown as CanvasImageSource) : img);
            return img;
          }),
        );
      return images.get(url)!;
    };

    const view: View = { old: null, now: null, mix: 1, four: [null, null, null, null], on: 0, over: -1, axis: 'who', latent: false };
    const scratch = document.createElement('canvas');
    const stage = out.canvas({ height: (w) => (w >= 560 ? [270, 400] : [300, 350]), label: 'sd-turbo 畫的圖' }, (ctx, w, h) => draw(ctx, w, h, view, scratch));
    let shown = '';
    let turn = 0;

    const hit = (p: { x: number; y: number }) => layout(stage.width, stage.height).four.findIndex((b) => p.x >= b.x && p.x <= b.x + b.size && p.y >= b.y && p.y <= b.y + b.size);
    stage.hover((p) => {
      view.over = p ? hit(p) : -1;
      stage.canvas.style.cursor = view.over >= 0 ? 'pointer' : '';
      out.light(view.over >= 0 ? view.axis : null);
    });
    stage.tap((p) => {
      const i = hit(p);
      if (i >= 0) out.set(view.axis, AXES[view.axis][i] as never);
    });

    out.loop((dt) => {
      if (view.mix >= 1) return false;
      view.mix = out.reduced ? 1 : Math.min(1, view.mix + dt / 0.55);
    });

    return async (values, changed) => {
      const { latent, ...p } = values;
      const mine = ++turn;
      const moved = (['who', 'where', 'style'] as const).filter((k) => changed.includes(k));
      if (moved.length === 1) view.axis = moved[0];
      const url = src(p, latent);
      if (url !== shown) {
        if (!(await ready(out, load(p, latent))) || mine !== turn) return;
        view.old = view.now;
        view.now = loaded.get(url)!;
        view.mix = view.old ? 0 : 1;
        if (view.old) hiss(0.8);
        shown = url;
      }
      view.latent = latent;
      view.on = AXES[view.axis].indexOf(p[view.axis] as never);
      const row = variants(p, view.axis);
      view.four = row.map((v) => loaded.get(src(v, latent)) ?? null);
      row.forEach((v, i) =>
        load(v, latent).then(
          () => {
            if (mine !== turn) return;
            view.four[i] = loaded.get(src(v, latent))!;
            stage.draw();
          },
          () => {},
        ),
      );
      const prompt = `${p.who} ${p.where}, ${p.style}`;
      stage.label = `${prompt}，種子 ${p.seed}${latent ? '，還沒解碼的底稿' : ''}`;
      if (latent) out.say('它真正畫的是 4 張 64×64 的小底稿，放大成照片是 VAE 的工作。');
      else if (changed.includes('seed') && !changed.includes('who')) out.say('話一個字都沒改，雜訊換了，構圖就整個換了。');
      else if (view.axis === 'who') out.say(p.who === 'a corgi' && moved.length !== 1 ? null : '主角換了，站的位置跟背景幾乎沒動。構圖是那團雜訊決定的。');
      else if (view.axis === 'where') out.say('主角還在原本的位置，換了整個背景。它們是從同一團雜訊來的。');
      else out.say('畫法換了，構圖留著。雜訊管位置，字管內容。');
    };
  },
});
