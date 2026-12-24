import { clamp, damp, sound } from '@/lib/kit';
import { INK, rampRGB } from '@/lib/lab/colors';
import { bytes, CREDIT, loadPhoto, once, raster, ready } from '@/lib/lab/cv/photo';
import { talker } from '@/lib/lab/cv/talk';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { bitmap, MONO, SANS, type Ctx } from '@/lib/lab/plot';

/** ResNet-50 吃進去的方形：Resize(232) 再 CenterCrop(224)，換算回原圖 */
const CROP: [number, number, number, number] = [141.24, 13.24, 741.52, 741.52];
const SIDE = 224;
/** 便利貼邊長，和可以貼的間距 */
const NOTE = 56;
const STEP = 8;
const SLOTS = (SIDE - NOTE) / STEP + 1;

export const CLASSES = [
  { en: 'malinois', zh: '瑪利諾犬' },
  { en: 'motor scooter', zh: '速克達' },
  { en: 'Great Dane', zh: '大丹狗' },
  { en: 'moped', zh: '輕型機車' },
  { en: 'crash helmet', zh: '安全帽' },
] as const;
const ASK = ['malinois', 'motor scooter', 'crash helmet'] as const;
type Ask = (typeof ASK)[number];

export interface Table {
  /** 第 s 種貼法，五個類別的機率 */
  prob(s: number): number[];
  /** 第 s 種貼法、問第 a 個類別時的 7×7 熱區，0～1 */
  cam(s: number, a: number): Float32Array;
}

export function parseTable(buffer: ArrayBuffer): Table {
  const [states, shown] = new Uint16Array(buffer, 0, 2);
  const p = new Uint16Array(buffer, 4, states * shown);
  const c = new Uint8Array(buffer, 4 + states * shown * 2);
  if (c.length !== states * ASK.length * 49) throw new Error('便利貼的表大小不對');
  return {
    prob: (s) => Array.from(p.subarray(s * shown, (s + 1) * shown), (v) => v / 60000),
    cam: (s, a) => Float32Array.from(c.subarray((s * ASK.length + a) * 49, (s * ASK.length + a + 1) * 49), (v) => v / 255),
  };
}
const percent = (p: number) => (p < 0.0005 ? '<0.1%' : `${(p * 100).toFixed(p < 0.0995 ? 1 : 0)}%`);
/** 便利貼左上角 → 第幾種貼法。0 是沒貼 */
export const stateOf = (row: number, col: number) => 1 + Math.round(row / STEP) * SLOTS + Math.round(col / STEP);

const loadTable = once(async () => parseTable(await bytes('/lab/cv/deep-vision/sticky.bin')));

/** 7×7 放大成一張半透明的圖：冷的地方壓暗照片，熱的地方燒起來 */
export function heat(cam: ArrayLike<number>): HTMLCanvasElement {
  const n = 56;
  const at = (r: number, q: number) => cam[clamp(r, 0, 6) * 7 + clamp(q, 0, 6)];
  return bitmap(n, n, (r, q) => {
    const [y, x] = [((r + 0.5) / n) * 7 - 0.5, ((q + 0.5) / n) * 7 - 0.5];
    const [a, b] = [Math.floor(y), Math.floor(x)];
    const [u, v] = [y - a, x - b];
    const s = at(a, b) * (1 - u) * (1 - v) + at(a, b + 1) * (1 - u) * v + at(a + 1, b) * u * (1 - v) + at(a + 1, b + 1) * u * v;
    if (s < 0.4) return [0, 20, 28, 0.74 - 1.25 * s];
    const t = (s - 0.4) / 0.6;
    const [R, G, B] = rampRGB('ember', 0.45 + 0.4 * t);
    return [R, G, B, 0.24 + 0.34 * t];
  });
}

export interface View {
  photo: CanvasImageSource | null;
  cam: Float32Array;
  prob: number[];
  /** 便利貼左上角，224 的座標；動畫時是小數 */
  note: { x: number; y: number; lift: number };
  ask: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const size = wide ? Math.min(h, w * 0.6) : Math.min(h, w * 0.64);
  const x = size + (wide ? 36 : 14);
  return { wide, size, x, room: w - x };
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, size, x, room } = layout(w, h);
  const k = size / SIDE;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (v.photo) ctx.drawImage(v.photo, 0, 0, size, size);
  ctx.drawImage(heat(v.cam), 0, 0, size, size);

  // 便利貼：上緣有膠，下緣微微翹起來
  const { lift } = v.note;
  const [nx, ny, s] = [v.note.x * k, v.note.y * k - lift * 6, NOTE * k];
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 8 + lift * 18;
  ctx.shadowOffsetY = 3 + lift * 10;
  ctx.fillStyle = INK.touch;
  ctx.fillRect(nx, ny, s, s);
  ctx.restore();
  ctx.fillStyle = 'rgba(120,70,0,.10)';
  ctx.fillRect(nx, ny, s, s * 0.2);
  if (s > 60) {
    ctx.font = `700 ${s * 0.19}px ${SANS}`;
    ctx.fillStyle = 'rgba(28,26,43,.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('拖我', nx + s / 2, ny + s * 0.6);
  }

  const order = CLASSES.map((_, i) => i).sort((a, b) => v.prob[b] - v.prob[a]);
  const row = Math.min((h - (wide ? 0 : 0)) / CLASSES.length, wide ? 78 : 58);
  const top = (h - row * CLASSES.length) / 2;
  order.forEach((c, i) => {
    const y = top + i * row;
    const p = v.prob[c];
    const asked = CLASSES[c].en === ASK[v.ask];
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const big = i === 0;
    ctx.font = `${big ? '700 ' : ''}${wide ? (big ? 21 : 17) : 14}px ${SANS}`;
    ctx.fillStyle = big ? INK.white : INK.dim;
    const base = y + row * (wide ? 0.42 : 0.4);
    ctx.fillText(CLASSES[c].zh, x, base);
    if (wide) {
      const tw = ctx.measureText(CLASSES[c].zh).width;
      ctx.font = `13px ${MONO}`;
      ctx.fillStyle = INK.dim;
      ctx.fillText(CLASSES[c].en, x + tw + 9, base);
    }
    ctx.textAlign = 'right';
    ctx.font = `${big ? '700 ' : ''}${wide ? (big ? 24 : 17) : 13}px ${MONO}`;
    ctx.fillStyle = big ? INK.white : INK.dim;
    ctx.fillText(percent(p), w, base);
    const bar = wide ? 12 : 9;
    ctx.fillStyle = INK.raise;
    ctx.fillRect(x, base + 9, room, bar);
    ctx.fillStyle = asked ? INK.orange : INK.faint;
    // 刻度到 60%：這張照片沒有任何一種貼法超過它
    ctx.fillRect(x, base + 9, Math.max(2, room * Math.min(1, p / 0.6)), bar);
  });
}

const at = (label: string, value: number) => num(value, { min: 0, max: SIDE - NOTE, step: STEP, label });

export default defineCell({
  ask: '它說這是狗，是看哪裡說的？',
  invite: '把便利貼拖過去蓋住狗，看它改口說什麼。',
  code: `
    row, col = [[row]], [[col]]
    x[:, :, row:row+56, col:col+56] = note   # 貼一張便利貼
    probs = model(x).softmax(1)[0]

    top = categories.index("[[ask]]")   # 問它：哪裡像這個？
    cam = GradCAM(model=model, target_layers=[model.layer4[-1]])
    grayscale = cam(input_tensor=x, targets=[ClassifierOutputTarget(top)])[0]
    vis = show_cam_on_image(rgb, grayscale, use_rgb=True)
  `,
  params: {
    row: at('便利貼離上緣多遠', 8),
    col: at('便利貼離左緣多遠', 160),
    ask: pick('malinois', ASK, { label: '問它哪裡像這個東西' }),
  },
  height: 400,
  demo: [
    { set: 'col', to: 96, ms: 900, hold: 0 },
    { set: 'row', to: 72, ms: 1000, hold: 1600 },
  ],
  note: `${CREDIT}notebook 的 ResNet-50 先在 Mac 上跑過這張照片：便利貼貼 484 個位置，每一次的機率和熱區都是真的算出來的，這裡查表。右邊只列五個類別，ImageNet 一共有 1000 個。`,
  leaves: '看得懂它的理由了。可是遇到它沒學過的東西呢，它會承認嗎？',

  run(out) {
    const say = talker(out);
    let table: Table | null = null;
    let target: Pick<View, 'cam' | 'prob'> = { cam: new Float32Array(49), prob: [0, 0, 0, 0, 0] };
    const view: View = { photo: null, cam: new Float32Array(49), prob: [0, 0, 0, 0, 0], note: { x: 160, y: 8, lift: 0 }, ask: 0 };
    let held: { x: number; y: number } | null = null;
    const stage = out.canvas({ height: (w) => (w >= 620 ? [290, Math.min(460, w * 0.6)] : [215, w * 0.68]), label: '照片、熱區與便利貼' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      const ease = (from: number, to: number, rate: number) => (out.reduced ? to : damp(from, to, rate, dt));
      let gap = 0;
      for (let i = 0; i < 49; i++) {
        view.cam[i] = ease(view.cam[i], target.cam[i], 11);
        gap = Math.max(gap, Math.abs(view.cam[i] - target.cam[i]));
      }
      view.prob = view.prob.map((p, i) => ease(p, target.prob[i], 11));
      gap = Math.max(gap, ...view.prob.map((p, i) => Math.abs(p - target.prob[i]) * 4));
      const n = view.note;
      if (!held) {
        n.x = ease(n.x, out.values.col, 20);
        n.y = ease(n.y, out.values.row, 20);
      }
      n.lift = ease(n.lift, held ? 1 : 0, 16);
      gap = Math.max(gap, Math.abs(n.x - out.values.col) / 50, Math.abs(n.y - out.values.row) / 50, held ? 0 : n.lift);
      if (gap < 0.004) {
        [view.cam, view.prob] = [target.cam.slice(), target.prob];
        return false;
      }
    });

    const inside = (p: { x: number; y: number }) => {
      const k = layout(stage.width, stage.height).size / SIDE;
      const m = 10 / k;
      return p.x / k > view.note.x - m && p.x / k < view.note.x + NOTE + m && p.y / k > view.note.y - m && p.y / k < view.note.y + NOTE + m;
    };
    stage.hover((p) => (stage.canvas.style.cursor = held ? 'grabbing' : p && inside(p) ? 'grab' : ''));
    stage.drag({
      start(p) {
        if (!inside(p)) return false;
        const k = layout(stage.width, stage.height).size / SIDE;
        held = { x: p.x / k - view.note.x, y: p.y / k - view.note.y };
        sound.noise({ release: 0.12, gain: 0.07, filter: { type: 'highpass', freq: 1800, to: 5200 }, id: 'peel' });
        return true;
      },
      move(p) {
        if (!held) return;
        const k = layout(stage.width, stage.height).size / SIDE;
        view.note.x = clamp(p.x / k - held.x, 0, SIDE - NOTE);
        view.note.y = clamp(p.y / k - held.y, 0, SIDE - NOTE);
        out.set('col', Math.round(view.note.x / STEP) * STEP);
        out.set('row', Math.round(view.note.y / STEP) * STEP);
      },
      end() {
        held = null;
        sound.thud({ freq: 150, gain: 0.14 });
      },
    });

    return async ({ row, col, ask }) => {
      if (!table) {
        const got = await ready(out, Promise.all([loadPhoto(), loadTable()]));
        if (!got) return;
        view.photo = raster(got[0].source, 640, 640, CROP).source;
        table = got[1];
        view.prob = table.prob(stateOf(row, col));
        view.cam = table.cam(stateOf(row, col), 0);
      }
      const s = stateOf(out.values.row, out.values.col);
      view.ask = ASK.indexOf(ask as Ask);
      target = { cam: table.cam(s, view.ask), prob: table.prob(s) };
      const best = target.prob.indexOf(Math.max(...target.prob));
      const pct = (i: number) => percent(target.prob[i]);
      stage.label = `便利貼貼在 (${col}, ${row})，第一名是${CLASSES[best].zh} ${pct(best)}；熱區是它覺得像${CLASSES.find((c) => c.en === ask)!.zh}的地方`;
      const covers = col > 70 && col < 150 && row > 45 && row < 120;
      if (best === 1 || best === 3) say(`狗一遮住，它馬上改口說${CLASSES[best].zh}，${pct(best)}。`);
      else if (ask === 'crash helmet') say(`安全帽只有 ${pct(4)}，但你一問，它指得出來在哪裡。`);
      else if (ask === 'motor scooter') say('換個問題，熱區就搬到車尾。答案不同，看的地方也不同。');
      else if (covers && target.prob[0] < 0.12) say(`遮到狗的一部分，把握掉到 ${pct(0)}。再挪一點。`);
      else if (target.prob[0] > 0.33) say(`蓋掉別的東西，它反而更確定是狗，${pct(0)}。`);
      else say('蓋在這裡它不太在意，還是說狗。去蓋它在看的地方。');
    };
  },
});
