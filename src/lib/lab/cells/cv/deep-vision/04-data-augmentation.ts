import { createRng } from '@/lib/kit';
import { INK } from '@/lib/lab/colors';
import { augment, hueOf, roll, type Draw, type Recipe, type Tile } from '@/lib/lab/cv/augment';
import { CREDIT, loadPhoto, raster, ready, type Raster } from '@/lib/lab/cv/photo';
import { defineCell } from '@/lib/lab/live/cell';
import { call, num, pick, snip } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';

export type Subject = '紅燈' | '狗';
const N = 24;
/** 每張小圖算幾個像素寬 */
const RES = 96;
/** 照片上切哪一塊：左、上、邊長 */
const CROPS: Record<Subject, [number, number, number]> = { 紅燈: [0, 48, 84], 狗: [388, 262, 286] };
/** 紅燈那顆圓燈的中心、狗的外框，都是小圖裡的比例 */
const LAMP = [39 / 84, (82 - 48) / 84] as const;
const DOG = [(398 - 388) / 286, (318 - 262) / 286, (665 - 388) / 286, (475 - 262) / 286] as const;

export function cut(photo: Pick<Raster, 'source'>, what: Subject): Tile {
  const [x, y, s] = CROPS[what];
  const { data } = raster(photo.source, RES, RES, [x, y, s, s]);
  const rgb = new Uint8ClampedArray(RES * RES * 3);
  for (let i = 0; i < RES * RES; i++) rgb.set(data.subarray(i * 4, i * 4 + 3), i * 3);
  return { n: RES, rgb };
}

/** 這個色相叫什麼燈 */
export const lampName = (h: number) => (h < 0.07 || h > 0.955 ? '紅燈' : h < 0.2 ? '黃燈' : h < 0.47 ? '綠燈' : h < 0.72 ? '藍燈' : '紫燈');

export interface Frame {
  tile: Tile;
  /** 圖上實際是什麼；和標籤一樣就是對的 */
  truth: string;
}

/** 標籤永遠是 what，問題是圖還是不是 */
export function judge(tile: Tile, what: Subject, d: Draw, r: Recipe): string {
  // 內容往反方向移；翻面之後左右再對調
  const move = (x: number) => (r.flip && d.flipped ? 1 - (x - d.dx * r.pad) : x - d.dx * r.pad);
  const down = (y: number) => y - d.dy * r.pad;
  if (what === '狗') {
    const [a, b] = [move(DOG[0]), move(DOG[2])].sort((p, q) => p - q);
    const seen = (lo: number, hi: number) => Math.max(0, Math.min(1, hi) - Math.max(0, lo)) / (hi - lo);
    return seen(a, b) * seen(down(DOG[1]), down(DOG[3])) < 0.5 ? '沒有狗' : '狗';
  }
  const [cx, cy] = [move(LAMP[0]) * tile.n, down(LAMP[1]) * tile.n].map(Math.round);
  if (cx < 3 || cy < 3 || cx >= tile.n - 3 || cy >= tile.n - 3) return '沒有燈';
  let [R, G, B] = [0, 0, 0];
  for (let y = cy - 3; y <= cy + 3; y++) {
    for (let x = cx - 3; x <= cx + 3; x++) {
      const i = (y * tile.n + x) * 3;
      R += tile.rgb[i];
      G += tile.rgb[i + 1];
      B += tile.rgb[i + 2];
    }
  }
  return lampName(hueOf(R, G, B));
}

export const deal = (seed: number): Draw[] => {
  const rng = createRng(`contact-${seed}`);
  return Array.from({ length: N }, () => roll(rng));
};

export function develop(source: Tile, what: Subject, draws: Draw[], recipe: Recipe): Frame[] {
  return draws.map((d) => {
    const tile = augment(source, d, recipe);
    return { tile, truth: judge(tile, what, d, recipe) };
  });
}

export interface View {
  what: Subject;
  source: CanvasImageSource;
  frames: { img: CanvasImageSource; truth: string }[];
  /** 紅筆畫到第幾成，0～1 */
  pen: number;
}

export const print = (t: Tile) => bitmap(t.n, t.n, (y, x) => [t.rgb[(y * t.n + x) * 3], t.rgb[(y * t.n + x) * 3 + 1], t.rgb[(y * t.n + x) * 3 + 2]]);

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const cols = wide ? 8 : 6;
  const rows = N / cols;
  const side = wide ? 150 : 0;
  const head = wide ? 0 : 42;
  const gap = 5;
  const strip = (h - head - gap * (rows - 1)) / rows;
  /** 上緣放齒孔，下緣印標籤 */
  const edge = wide ? 15 : 9;
  const foot = wide ? 19 : 15;
  const pitch = (w - side) / cols;
  const size = Math.min(strip - edge - foot, pitch - 6);
  return { wide, cols, rows, side, head, gap, strip, edge, foot, pitch, size };
}

/** 蠟筆圈：每一格的手勢都不一樣，但同一格永遠一樣 */
function circle(ctx: Ctx, x: number, y: number, r: number, t: number, seed: number) {
  const rng = createRng(`pen${seed}`);
  const [start, wob, lean] = [rng.range(-2.4, -1.6), rng.range(0.03, 0.09), rng.range(-0.15, 0.15)];
  ctx.beginPath();
  for (let i = 0; i <= 40 * t; i++) {
    const a = start + (i / 40) * 6.9;
    const k = 1 + wob * Math.sin(a * 2 + seed) - (i / 40) * 0.06;
    ctx.lineTo(x + Math.cos(a + lean) * r * k * 1.04, y + Math.sin(a) * r * k);
  }
  ctx.stroke();
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, cols, rows, side, head, gap, strip, edge, foot, pitch, size } = layout(w, h);
  const right = w - side;
  const wrong = v.frames.filter((f) => f.truth !== v.what).length;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (let r = 0; r < rows; r++) {
    const y = head + r * (strip + gap);
    ctx.fillStyle = '#05090c';
    ctx.fillRect(0, y, right, strip);
    // 齒孔
    ctx.fillStyle = INK.bg;
    const holes = Math.round(right / (wide ? 15.6 : 14));
    for (let k = 0; k < holes; k++) {
      ctx.beginPath();
      ctx.roundRect(((k + 0.28) * right) / holes, y + edge * 0.26, (right / holes) * 0.44, edge * 0.42, 1.5);
      ctx.fill();
    }
  }
  v.frames.forEach((f, i) => {
    const [r, c] = [Math.floor(i / cols), i % cols];
    const y = head + r * (strip + gap);
    const x = c * pitch + (pitch - size) / 2;
    const top = y + edge + (strip - edge - foot - size) / 2;
    const bad = f.truth !== v.what;
    ctx.drawImage(f.img, x, top, size, size);
    // 片邊印的是交給模型的標籤：永遠是同一個字
    ctx.font = `${bad ? '700 ' : ''}12px ${SANS}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = bad ? INK.red : INK.dim;
    ctx.fillText(v.what, x, y + strip - 3);
    if (bad && v.pen > 0) {
      ctx.strokeStyle = '#ff4a3d';
      ctx.lineWidth = wide ? 3.5 : 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      circle(ctx, x + size / 2, top + size / 2, size * 0.46, Math.min(1, Math.max(0, v.pen * 1.8 - (i / N) * 0.8)), i);
    }
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (wide) {
    const x = right + 26;
    const s = Math.min(side - 26, 96);
    ctx.drawImage(v.source, x, 0, s, s);
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('原圖，標籤', x, s + 22);
    ctx.font = `700 20px ${SANS}`;
    ctx.fillStyle = INK.white;
    ctx.fillText(v.what, x, s + 48);
    ctx.font = `700 ${h < 330 ? 58 : 68}px ${MONO}`;
    ctx.fillStyle = wrong ? INK.red : INK.faint;
    ctx.fillText(String(wrong), x - 3, h - 28);
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = wrong ? INK.text : INK.dim;
    ctx.fillText('張標籤是錯的', x, h - 4);
  } else {
    ctx.drawImage(v.source, 0, 0, 36, 36);
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = INK.dim;
    ctx.fillText('原圖，標籤「' + v.what + '」', 46, 24);
    ctx.textAlign = 'right';
    ctx.fillStyle = wrong ? INK.text : INK.dim;
    ctx.fillText('張標籤是錯的', w, 24);
    const tw = ctx.measureText('張標籤是錯的').width;
    ctx.font = `700 28px ${MONO}`;
    ctx.fillStyle = wrong ? INK.red : INK.faint;
    ctx.fillText(String(wrong), w - tw - 6, 28);
  }
}

export default defineCell({
  ask: '翻一翻、調個色，它還是紅燈嗎？',
  invite: '把 `hue=0.00` 往右拖，看紅燈變成什麼。',
  code: `
    train_aug = transforms.Compose([
        transforms.RandomCrop(32, padding=[[pad]]),  # 補邊再隨機裁回來
        [[flip|transforms.RandomHorizontalFlip(),]]  # 隨機左右翻
        transforms.ColorJitter(.2, .2, .2, hue=[[hue]]),
        transforms.ToTensor(),
    ])
    img, label = raw["[[what]]"]
    variants = [[[again|train_aug]](img) for _ in range(24)]
  `,
  params: {
    what: pick('紅燈', ['紅燈', '狗'], { label: '要增強哪一張' }),
    pad: num(4, { min: 0, max: 24, step: 2, label: '裁切前四周補幾個像素，原圖寬 32' }),
    flip: snip(true, { label: '隨機左右翻' }),
    hue: num(0, { min: 0, max: 0.5, step: 0.05, label: '色相最多轉多少，0.5 是半圈' }),
    again: call({ label: '重抽一次 24 張' }),
  },
  height: 350,
  demo: [{ set: 'hue', to: 0.4, ms: 1700, hold: 1500 }],
  note: `${CREDIT}小圖用 96×96 算，比較看得清楚；補邊照 32 的比例放大。燈算哪一色看它的色相，狗露出不到一半就算沒有狗。`,
  leaves: '一張圖一個標籤，夠用了嗎？這個路口可不只有一隻狗。',

  run(out) {
    let photo: Raster | null = null;
    let draws = deal(0);
    let frames: Frame[] = [];
    let tile: Tile | null = null;
    let last = '';
    const view: View = { what: '紅燈', source: document.createElement('canvas'), frames: [], pen: 1 };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [300, 400] : [290, 360]), label: '24 張隨機變體' }, (ctx, w, h) => view.frames.length && draw(ctx, w, h, view));

    // 停手才圈：拖的時候畫面已經夠熱鬧了
    out.loop((dt) => {
      if (view.pen >= 1) return false;
      view.pen = out.reduced ? 1 : Math.min(1, view.pen + dt / 0.55);
    });

    return async ({ what, pad, flip, hue, again }, changed) => {
      if (!photo) photo = await ready(out, loadPhoto());
      if (!photo) return;
      if (changed.includes('again')) draws = deal(again);
      if (!tile || view.what !== what) {
        tile = cut(photo, what);
        view.what = what;
        view.source = print(tile);
      }
      frames = develop(tile, what, draws, { pad: pad / 32, flip, hue });
      const now = frames.map((f) => (f.truth === what ? '.' : 'x')).join('');
      if (now !== last) view.pen = Math.min(view.pen, 0.25);
      last = now;
      view.frames = frames.map((f) => ({ img: print(f.tile), truth: f.truth }));
      const wrong = frames.filter((f) => f.truth !== what);
      const n = wrong.length;
      const lost = wrong.filter((f) => f.truth.startsWith('沒有')).length;
      stage.label = `${what}的 24 張隨機變體，其中 ${n} 張的標籤是錯的`;
      const green = frames.filter((f) => f.truth === '綠燈').length;
      if (n && lost > n / 2) out.say(`${lost} 張裡的${what === '狗' ? '狗' : '燈'}被裁掉了，標籤還寫著「${what}」。`);
      else if (what === '紅燈' && n) out.say(green ? `${green} 張變成綠燈，標籤還是「紅燈」。你在教它闖紅燈。` : `${n} 張已經不是紅燈，標籤卻沒跟著改。`);
      else if (what === '狗' && hue >= 0.2) out.say('一樣亂調，綠色的狗還是狗。能不能調，要看答案是什麼。');
      else if (what === '狗') out.say('怎麼翻、怎麼裁，都還是同一隻狗。這種增強才是白送的資料。');
      else out.say(changed.includes('again') ? '每次都不一樣，可是紅燈都還是紅燈。這 24 張可以放心用。' : null);
    };
  },
});
