import { clamp, damp } from '@/lib/kit';
import { INK, inkOn } from '@/lib/lab/colors';
import { BUTTON_CSS, CREDIT, loadPhoto, photoPicker, raster, ready, style, type Raster } from '@/lib/lab/cv/photo';
import { talker } from '@/lib/lab/cv/talk';
import { defineCell, PyError } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { bitmap, MONO, type Ctx } from '@/lib/lab/plot';

const SIZES = [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768];
const FULL = 768;
/** 一開始對準的地方：紅燈旁邊倒數的「8」 */
const FOCUS = { x: 19, y: 79 };

export type Order = 'permute(1, 2, 0)' | 'permute(2, 1, 0)' | 'reshape' | 'permute(0, 1, 2)';
const ORDERS: Order[] = ['permute(1, 2, 0)', 'permute(2, 1, 0)', 'reshape', 'permute(0, 1, 2)'];

/** [3, n, n] 的張量：先放完整片紅，再放整片綠，再放整片藍 */
export function toTensor(photo: Pick<Raster, 'w' | 'data'>, x0: number, y0: number, n: number): Uint8Array {
  const out = new Uint8Array(3 * n * n);
  for (let c = 0, i = 0; c < 3; c++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) out[i++] = photo.data[((y0 + y) * photo.w + x0 + x) * 4 + c];
  return out;
}

/** 排好之後，第 r 列第 q 欄的三個顏色，各自是從張量的哪一格拿的 */
export function sources(order: Order, n: number, r: number, q: number): [number, number, number] {
  if (order === 'reshape') return [0, 1, 2].map((k) => (r * n + q) * 3 + k) as [number, number, number];
  const [y, x] = order === 'permute(2, 1, 0)' ? [q, r] : [r, q];
  return [0, 1, 2].map((c) => (c * n + y) * n + x) as [number, number, number];
}

/** 照排好的順序上色 */
export const compose = (tensor: Uint8Array, order: Order, n: number) =>
  bitmap(n, n, (r, q) => {
    const [a, b, c] = sources(order, n, r, q);
    return [tensor[a], tensor[b], tensor[c]];
  });

const TINT = [
  [255, 96, 84],
  [120, 226, 96],
  [92, 164, 255],
] as const;
const TINT_CSS = TINT.map((t) => `rgb(${t.join()})`);
const NAMES = ['紅', '綠', '藍'];

/** 三片單色的底片，整張先染好 */
export const plates = (p: Raster) => TINT.map((t, c) => bitmap(p.h, p.w, (y, x) => t.map((v) => (v * p.data[(y * p.w + x) * 4 + c]) / 255) as [number, number, number]));

export interface View {
  photo: Raster;
  plates: CanvasImageSource[];
  /** 正在看的方塊：左上角與邊長，動畫時是小數 */
  win: { x: number; y: number; n: number };
  /** 目標的整數方塊 */
  at: { x: number; y: number; n: number };
  order: Order;
  tensor: Uint8Array;
  /** permute(1, 2, 0) 以外的，要先排好 */
  shuffled: CanvasImageSource | null;
  /** 正在看的那一格 */
  cell: { r: number; q: number };
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const gap = wide ? 14 : 8;
  // 手機：大圖加一排底片剛好填滿寬度
  const size = Math.round(wide ? Math.min(h, w * 0.56) : Math.min(h, (w - 14 + (gap * 2) / 3) * 0.75));
  const plate = (size - gap * 2) / 3;
  const px = size + (wide ? 44 : Math.max(14, w - size - plate));
  return { wide, size, gap, plate, px };
}

const two = (v: number) => (v / 255).toFixed(2);

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, size, gap, plate, px } = layout(w, h);
  const { n } = v.at;
  const straight = v.order === 'permute(1, 2, 0)';
  ctx.imageSmoothingEnabled = (straight ? v.win.n : n) > size * 0.7;
  ctx.imageSmoothingQuality = 'high';
  if (straight) ctx.drawImage(v.photo.source, v.win.x, v.win.y, v.win.n, v.win.n, 0, 0, size, size);
  else if (v.shuffled) ctx.drawImage(v.shuffled, 0, 0, size, size);

  const cell = size / n;
  const settled = Math.abs(v.win.n - n) < n * 0.02;
  // 夠大了：每一格直接印出它的三個數字
  if (cell >= 40 && settled) {
    const fs = Math.min(19, cell * 0.25);
    ctx.font = `600 ${fs}px ${MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < n; r++) {
      for (let q = 0; q < n; q++) {
        const rgb = sources(v.order, n, r, q).map((i) => v.tensor[i]);
        ctx.fillStyle = inkOn(rgb);
        rgb.forEach((k, c) => ctx.fillText(two(k).replace(/^0/, ''), (q + 0.5) * cell, (r + 0.5) * cell + (c - 1) * fs * 1.12));
      }
    }
  }
  // 排錯的時候標出每一段是哪一片的
  if (v.order === 'reshape') {
    TINT_CSS.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.fillRect(0, (i * size) / 3, 5, size / 3 - 2);
    });
  }

  // 右邊：張量本人，三片疊著放
  const spots = sources(v.order, n, v.cell.r, v.cell.q);
  const mark = Math.max(wide ? 7 : 5, plate / n);
  const from = { x: (v.cell.q + 0.5) * cell, y: (v.cell.r + 0.5) * cell };
  const ends: { x: number; y: number; c: number }[] = [];
  for (let c = 0; c < 3; c++) {
    const y = c * (plate + gap);
    ctx.imageSmoothingEnabled = v.win.n > plate;
    ctx.drawImage(v.plates[c], v.win.x, v.win.y, v.win.n, v.win.n, px, y, plate, plate);
  }
  spots.forEach((i, k) => {
    const c = Math.floor(i / (n * n));
    const [y, x] = [Math.floor((i % (n * n)) / n), i % n];
    ends.push({ x: px + ((x + 0.5) * plate) / n, y: c * (plate + gap) + ((y + 0.5) * plate) / n, c: k });
  });

  const big = Math.max(11, cell);
  const edge = from.x + big / 2; // 線從格子邊緣拉出去，不要壓到裡面的數字
  ctx.lineWidth = 1.5;
  for (const e of ends) {
    ctx.strokeStyle = INK.white;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(edge, from.y);
    ctx.bezierCurveTo(size + 20, from.y, size - 6, e.y, e.x, e.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  for (const e of ends) {
    ctx.strokeStyle = INK.white;
    ctx.lineWidth = 2;
    ctx.strokeRect(e.x - mark / 2, e.y - mark / 2, mark, mark);
  }
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 4;
  ctx.strokeRect(from.x - big / 2, from.y - big / 2, big, big);
  ctx.strokeStyle = INK.white;
  ctx.lineWidth = 2;
  ctx.strokeRect(from.x - big / 2, from.y - big / 2, big, big);

  // 那一格拿到的三個數字，寫在來源那一片旁邊；reshape 會三個都擠在同一片
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  for (let c = 0; c < 3; c++) {
    const top = c * (plate + gap);
    const mine = spots.filter((i) => Math.floor(i / (n * n)) === c).map((i) => two(v.tensor[i]));
    ctx.fillStyle = TINT_CSS[c];
    if (wide) {
      const tx = px + plate + 20;
      const y = top + plate / 2;
      ctx.font = `14px ${MONO}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(`img[${c}] ${NAMES[c]}`, tx, y - (mine.length > 1 ? 30 : 16));
      ctx.fillStyle = TINT_CSS[c];
      const fs = Math.min(38, plate * 0.34) * (mine.length > 1 ? 0.56 : 1);
      ctx.font = `700 ${fs}px ${MONO}`;
      mine.forEach((t, k) => ctx.fillText(t, tx, mine.length > 1 ? y + (k - 0.25) * fs * 1.1 : y + 22));
    } else if (mine.length) {
      ctx.font = `700 14px ${MONO}`;
      ctx.fillStyle = INK.well;
      ctx.fillRect(px, top + plate - 5 - 16 * mine.length, 44, 5 + 16 * mine.length);
      ctx.fillStyle = TINT_CSS[c];
      mine.forEach((t, k) => ctx.fillText(t, px + 5, top + plate - 6 - 16 * (mine.length - 1 - k)));
    }
  }
}

export default defineCell({
  ask: '照片放大到底，裡面是什麼？',
  invite: '把 `768` 往左拖到底，再點 `permute` 換一種排法。',
  code: `
    img, label = train[0]   # img.shape 是 (3, 768, 1024)
    img = img[:, y:y+[[n]], x:x+[[n]]]  # 只留一小塊
    img = img.clamp(0, 1).[[order]].numpy()
    ax.imshow(img)
    ax.axis("off")
  `,
  params: {
    n: num(768, { values: SIZES, label: '看幾個像素寬' }),
    order: pick('permute(1, 2, 0)', ORDERS, {
      label: '把張量排成圖的方法',
      show: (v, all) => (v === 'reshape' ? `reshape(${all.n}, ${all.n}, 3)` : v),
    }),
  },
  height: 400,
  demo: [{ set: 'n', to: 8, ms: 2200, hold: 1500 }],
  note: `${CREDIT}notebook 用的是 32×32 的 CIFAR-10 小圖，算法一樣。你放的照片只在這個瀏覽器裡打開，不會上傳。`,
  leaves: '電腦手上只有這些數字。它怎麼從數字裡看出輪子和狗？',

  run(out) {
    const say = talker(out);
    let view: View | null = null;
    /** 縮放時不動的那個點 */
    let focus = { ...FOCUS };
    let own = false;
    const stage = out.canvas({ height: (w) => (w >= 620 ? [280, 440] : [210, w * 0.75]), label: '一張照片和它的三個顏色通道' }, (ctx, w, h) => view && draw(ctx, w, h, view));

    const place = (n: number) => {
      const { w, h } = view!.photo;
      const at = (f: number, all: number) => clamp(Math.round(f - (f / all) * n * (all / Math.max(all, FULL))), 0, all - n);
      return { x: at(focus.x, w), y: at(focus.y, h), n };
    };
    const refresh = (jump = false) => {
      if (!view) return;
      const { n, order } = out.values;
      const at = place(n);
      view.at = at;
      view.order = order;
      view.tensor = toTensor(view.photo, at.x, at.y, n);
      view.shuffled = order === 'permute(1, 2, 0)' ? null : compose(view.tensor, order, n);
      if (jump || out.reduced) view.win = { ...at };
      // 放大之後指最右邊那一欄：線直接往外走，不要從一整排數字上劃過去
      view.cell = { r: clamp(focus.y - at.y, 0, n - 1), q: n <= 48 ? n - 1 : clamp(focus.x - at.x, 0, n - 1) };
    };
    const load = (photo: Raster) => {
      const { n, order } = out.values;
      view = { photo, plates: plates(photo), win: { x: 0, y: 0, n: FULL }, at: { x: 0, y: 0, n }, order, tensor: new Uint8Array(3 * n * n), shuffled: null, cell: { r: 0, q: 0 } };
      refresh(true);
      stage.draw();
    };

    out.loop((dt) => {
      if (!view) return false;
      const { win, at } = view;
      const ratio = win.n / at.n;
      if (Math.abs(ratio - 1) < 0.004 && Math.abs(win.x - at.x) + Math.abs(win.y - at.y) < 0.05 * at.n) {
        view.win = { ...at };
        return false;
      }
      // 邊長走等比、左上角跟著焦點走，看起來才是一路往裡面鑽
      const n = Math.exp(damp(Math.log(win.n), Math.log(at.n), 7, dt));
      const t = at.n === win.n ? 1 - Math.exp(-7 * dt) : (n - win.n) / (at.n - win.n);
      view.win = { n, x: win.x + (at.x - win.x) * t, y: win.y + (at.y - win.y) * t };
    });

    const hit = (p: { x: number; y: number } | null) => {
      if (!p || !view) return null;
      const { size } = layout(stage.width, stage.height);
      if (p.x < 0 || p.y < 0 || p.x >= size || p.y >= size) return null;
      return { r: Math.floor((p.y / size) * view.at.n), q: Math.floor((p.x / size) * view.at.n) };
    };
    let grab: { x: number; y: number; ax: number; ay: number } | null = null;
    stage.hover((p) => {
      const c = hit(p);
      stage.canvas.style.cursor = c ? (view!.at.n < FULL && view!.order === 'permute(1, 2, 0)' ? 'grab' : 'crosshair') : '';
      if (c && view && !grab) view.cell = c;
    });
    stage.tap((p) => {
      const c = hit(p);
      if (!c || !view || view.order !== 'permute(1, 2, 0)') return;
      if (view.at.n === FULL) focus = { x: view.at.x + c.q, y: view.at.y + c.r };
      view.cell = c;
    });
    stage.drag({
      start(p) {
        if (!hit(p) || !view || view.at.n === FULL || view.order !== 'permute(1, 2, 0)') return false;
        grab = { x: p.x, y: p.y, ax: view.at.x, ay: view.at.y };
        return true;
      },
      move(p) {
        if (!grab || !view) return;
        const { size } = layout(stage.width, stage.height);
        const { n } = view.at;
        const x = clamp(grab.ax - ((p.x - grab.x) / size) * n, 0, view.photo.w - n);
        const y = clamp(grab.ay - ((p.y - grab.y) / size) * n, 0, view.photo.h - n);
        focus = { x: Math.round(x / (1 - n / Math.max(view.photo.w, FULL))), y: Math.round(y / (1 - n / Math.max(view.photo.h, FULL))) };
        refresh();
      },
      end: () => (grab = null),
    });

    /** 換了數字或換了照片，都要重說一次 */
    const tell = () => {
      const { n, order } = out.values;
      stage.label = `${own ? '你的照片' : '等紅燈的機車與狗'}，${n}×${n} 像素，用 ${order} 排成圖`;
      if (order === 'permute(0, 1, 2)') return;
      if (order === 'reshape') say(n >= 24 ? '數字一個都沒少，只是排錯：一張變九張，還掉了色。' : '一格的三個數字全從同一片拿，還是隔壁三格。');
      else if (order === 'permute(2, 1, 0)') say('高和寬對調，整張躺下來。形狀一樣，它不會報錯。');
      else if (n <= 8) say(`${own ? '你的照片' : '一個紅燈'}放大到底就是數字，一格三個：紅、綠、藍。`);
      else if (n <= 48) say('看得到格子了，再往左拖。在圖上拖可以換地方。');
      else say(null);
    };

    if (!out.thumb) {
      const bar = document.createElement('div');
      bar.style.cssText = 'margin: 4px 0 0 -12px';
      bar.append(
        photoPicker(out, '放你的照片（不會上傳）', (img) => {
          const s = Math.min(img.width, img.height);
          own = true;
          focus = { x: FULL / 2, y: FULL / 2 };
          load(raster(img, FULL, FULL, [(img.width - s) / 2, (img.height - s) / 2, s, s]));
          tell();
        }),
      );
      out.el.append(style(BUTTON_CSS), bar);
    }

    return async ({ n, order }) => {
      if (!view) {
        const photo = await ready(out, loadPhoto());
        if (!photo) return;
        if (!view) load(photo);
      }
      refresh();
      tell();
      if (order === 'permute(0, 1, 2)') {
        throw new PyError('TypeError', `Invalid shape (3, ${n}, ${n}) for image data`, 'ax.imshow(img)', 'imshow 要的是高、寬、顏色；你給它的是顏色、高、寬。');
      }
    };
  },
});
