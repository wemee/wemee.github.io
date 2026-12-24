import { clamp, damp } from '@/lib/kit';
import { INK, inkOn } from '@/lib/lab/colors';
import { nms, type Box } from '@/lib/lab/cv/nms';
import { bytes, CREDIT, loadPhoto, once, PHOTO, ready } from '@/lib/lab/cv/photo';
import { talker } from '@/lib/lab/cv/talk';
import { defineCell } from '@/lib/lab/live/cell';
import { num, pick } from '@/lib/lab/live/params';
import { MONO, SANS, type Ctx } from '@/lib/lab/plot';

export type Size = 'n' | 's' | 'm';
const SIZES: Size[] = ['n', 's', 'm'];
/** boxes.bin 裡的類別編號，順序是產生檔案時遇到的先後 */
export const NAMES = ['人', '腳踏車', '機車', '汽車', '紅綠燈', '卡車', '狗', '盆栽', '手提包', '雨傘', '背包', '停車計時器', '電視', '椅子', '冰箱', '書'];
export const DOG = 6;
/** 圖上分成幾行：狗自己一行，零星的都算其他 */
const LANES = [
  { name: '狗', color: INK.white, cls: [DOG] },
  { name: '人', color: INK.blue, cls: [0] },
  { name: '機車', color: INK.orange, cls: [2] },
  { name: '汽車', color: INK.violet, cls: [3, 5] },
  { name: '其他', color: INK.cyan, cls: [1, 4, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
];
const laneOf = NAMES.map((_, c) => LANES.findIndex((l) => l.cls.includes(c)));
const LOW = 0.01;

/** 檔頭三個 uint16 是 n、s、m 各有幾個框；後面每框六個：x1 y1 x2 y2（×60）、信心（×60000）、類別 */
export function parseBoxes(buffer: ArrayBuffer): Record<Size, Box[]> {
  const v = new Uint16Array(buffer);
  let at = 3;
  const read = (n: number) =>
    Array.from({ length: n }, (): Box => {
      const [x1, y1, x2, y2, conf, cls] = v.subarray(at, (at += 6));
      return { x1: x1 / 60, y1: y1 / 60, x2: x2 / 60, y2: y2 / 60, conf: conf / 6e4, cls };
    });
  return { n: read(v[0]), s: read(v[1]), m: read(v[2]) };
}
const loadBoxes = once(async () => parseBoxes(await bytes('/lab/cv/deep-vision/boxes.bin')));

export interface View {
  photo: CanvasImageSource | null;
  boxes: Box[];
  /** nms 的結果：誰吃掉誰。conf 用最低的算，畫的時候再比門檻 */
  owner: Int32Array;
  /** 每個框現在多明顯，0～1 */
  glow: Float32Array;
  conf: number;
  /** 滑到圖上哪個點，亮起那裡的框 */
  hot: number;
}

export function layout(w: number, h: number) {
  const wide = w >= 620;
  const side = wide ? Math.max(230, w - h * (PHOTO.w / PHOTO.h) - 34) : 0;
  const pw = wide ? w - side - 34 : w;
  const ph = Math.min(wide ? h : h - 124, (pw * PHOTO.h) / PHOTO.w);
  // 手機的高度不夠放整張 4:3，就把腳邊的柏油裁掉
  return { wide, pw, ph, crop: (pw * PHOTO.h) / PHOTO.w - ph, chart: wide ? { x: pw + 34 + 40, y: 30, w: side - 40, h: h - 62 } : { x: 34, y: ph + 12, w: w - 40, h: 88 } };
}

const depth = (conf: number) => Math.log(conf / LOW) / Math.log(1 / LOW); // 0.01 → 0，1 → 1

/** 圖上每個留下來的框是一個點：信心用對數軸，才看得到 6% 那邊擠了多少 */
export function dots(v: View, w: number, h: number) {
  const { wide, chart: c } = layout(w, h);
  const lanes = LANES.map(() => [] as number[]);
  v.boxes.forEach((b, i) => v.owner[i] === i && lanes[laneOf[b.cls]].push(i));
  const out: { i: number; x: number; y: number; lane: number }[] = [];
  const pitch = (wide ? c.w : c.h) / LANES.length;
  lanes.forEach((list, k) => {
    const placed: { x: number; y: number }[] = [];
    for (const i of list) {
      const t = depth(v.boxes[i].conf);
      const base = wide ? { x: c.x + (k + 0.5) * pitch, y: c.y + c.h * (1 - t) } : { x: c.x + c.w * t, y: c.y + (k + 0.5) * pitch };
      const gap = wide ? 7 : 4.6;
      // 擠在一起就往兩邊讓
      let p = base;
      for (let s = 0; s < 9; s++) {
        const off = (s % 2 ? 1 : -1) * Math.ceil(s / 2) * gap * (wide ? 0.9 : 0.75);
        p = wide ? { x: base.x + off, y: base.y } : { x: base.x, y: base.y + off };
        if (placed.every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= gap)) break;
      }
      placed.push(p);
      out.push({ i, ...p, lane: k });
    }
  });
  return out;
}

export function lineAt(conf: number, w: number, h: number) {
  const { wide, chart: c } = layout(w, h);
  return wide ? c.y + c.h * (1 - depth(conf)) : c.x + c.w * depth(conf);
}

export function draw(ctx: Ctx, w: number, h: number, v: View) {
  const { wide, pw, ph, chart: c } = layout(w, h);
  const k = pw / PHOTO.w;
  if (v.photo) ctx.drawImage(v.photo, 0, 0, PHOTO.w, ph / k, 0, 0, pw, ph);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, pw, ph);
  ctx.clip();
  const order = v.boxes.map((_, i) => i).filter((i) => v.glow[i] > 0.02);
  // 信心低的先畫，狗最後畫
  order.sort((a, b) => Number(v.boxes[a].cls === DOG) - Number(v.boxes[b].cls === DOG) || v.boxes[a].conf - v.boxes[b].conf);
  if (v.hot >= 0) order.push(v.hot);
  const best = v.boxes.findIndex((b, i) => b.cls === DOG && v.glow[i] > 0.5); // 只有最有把握的那隻狗掛牌子
  const tags: (() => void)[] = [];
  for (const i of order) {
    const b = v.boxes[i];
    const dog = b.cls === DOG;
    const lane = LANES[laneOf[b.cls]];
    const strong = dog || i === v.hot;
    const [x, y, bw, bh] = [b.x1 * k, b.y1 * k, (b.x2 - b.x1) * k, (b.y2 - b.y1) * k];
    ctx.globalAlpha = i === v.hot ? 1 : v.glow[i] * (dog ? 1 : 0.35 + 0.65 * Math.sqrt(b.conf));
    ctx.strokeStyle = '#000';
    ctx.lineWidth = strong ? 5 : 3;
    if (strong) ctx.strokeRect(x, y, bw, bh);
    ctx.strokeStyle = lane.color;
    ctx.lineWidth = strong ? 3 : 1.6;
    ctx.strokeRect(x, y, bw, bh);
    ctx.globalAlpha = 1;
    if (i === best || i === v.hot) {
      tags.push(() => {
        const text = `${NAMES[b.cls]} ${b.conf < 0.1 ? (b.conf * 100).toFixed(1) : Math.round(b.conf * 100)}%`;
        ctx.font = `700 ${wide ? 17 : 14}px ${SANS}`;
        const tw = ctx.measureText(text).width + 14;
        const th = wide ? 26 : 21;
        const tx = clamp(x - 1, 0, pw - tw);
        const ty = y - th < 0 ? y : y - th;
        ctx.fillStyle = lane.color;
        ctx.fillRect(tx, ty, tw, th);
        ctx.fillStyle = inkOn([1, 3, 5].map((q) => parseInt(lane.color.slice(q, q + 2), 16)));
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, tx + 7, ty + th / 2 + 1);
      });
    }
  }
  tags.forEach((t) => t());
  ctx.restore();

  // 右邊（手機在下面）：每個框的信心，和那條門檻
  const line = lineAt(v.conf, w, h);
  const pitch = (wide ? c.w : c.h) / LANES.length;
  ctx.fillStyle = INK.well;
  if (wide) ctx.fillRect(c.x, line, c.w, c.y + c.h - line);
  else ctx.fillRect(c.x, c.y, line - c.x, c.h);
  ctx.font = `12px ${MONO}`;
  ctx.fillStyle = INK.dim;
  ctx.textBaseline = 'middle';
  ctx.textAlign = wide ? 'right' : 'center';
  for (const t of [1, 0.5, 0.1, 0.05, 0.01]) {
    const at = lineAt(t, w, h);
    if (Math.abs(at - line) < 13 && wide) continue;
    if (wide) ctx.fillText(t === 1 ? '1.0' : String(t), c.x - 8, at);
    else if (Math.abs(at - line) > 22) ctx.fillText(t === 1 ? '1.0' : String(t), Math.min(at, w - 11), c.y + c.h + 12);
  }
  if (wide) {
    ctx.font = `13px ${SANS}`;
    ctx.fillText('信心', c.x - 8, 14);
  }
  const count = LANES.map(() => 0);
  for (const d of dots(v, w, h)) {
    const b = v.boxes[d.i];
    const on = b.conf > v.conf;
    if (on) count[d.lane]++;
    const dog = d.lane === 0;
    ctx.fillStyle = on ? LANES[d.lane].color : INK.faint;
    if (dog && !on) ctx.fillStyle = INK.red;
    ctx.beginPath();
    ctx.arc(d.x, d.y, (dog ? 2 : 1) + (wide ? 3.2 : 2) + (d.i === v.hot ? 2 : 0), 0, 7);
    ctx.fill();
  }
  const digits = Math.max(...count) > 99 ? 17 : 24;
  LANES.forEach((l, i) => {
    const mid = (i + 0.5) * pitch;
    const none = i === 0 && !count[0];
    ctx.fillStyle = none ? INK.red : l.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    if (wide) {
      ctx.font = `700 ${digits}px ${MONO}`;
      ctx.fillText(String(count[i]), c.x + mid, 20);
      ctx.font = `${i ? '' : '700 '}14px ${SANS}`;
      ctx.fillText(l.name, c.x + mid, h - 6);
    } else {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `${i ? '' : '700 '}12px ${SANS}`;
      ctx.fillText(l.name, 0, c.y + mid + 1);
    }
  });
  ctx.strokeStyle = INK.touch;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  if (wide) {
    ctx.moveTo(c.x - 4, line);
    ctx.lineTo(c.x + c.w, line);
  } else {
    ctx.moveTo(line, c.y - 4);
    ctx.lineTo(line, c.y + c.h + 3);
  }
  ctx.stroke();
  const text = v.conf.toFixed(2);
  ctx.font = `700 13px ${MONO}`;
  ctx.fillStyle = INK.touch;
  if (wide) {
    ctx.fillRect(c.x - 40, line - 11, 38, 22);
    ctx.fillStyle = INK.well;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, c.x - 21, line + 1);
  } else {
    const x = clamp(line, c.x + 4, w - 20);
    ctx.fillRect(x - 20, c.y + c.h + 3, 40, 20);
    ctx.fillStyle = INK.well;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, c.y + c.h + 14);
  }
}

const CONFS = [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

export default defineCell({
  ask: '你先看到狗，它呢？',
  invite: '把 `conf` 往左拖，拖到狗的框出現為止。',
  code: `
    model = YOLO("yolov8[[size]].pt")  # n 最小，s、m 大一點
    result = model("red-light.jpg",
            conf=[[conf]], iou=[[iou]])[0]

    for b in result.boxes:
        cls_name = model.names[int(b.cls)]
        conf = float(b.conf)
    plt.imshow(result.plot()[:, :, ::-1])
  `,
  params: {
    size: pick('n', SIZES, { label: '模型大小' }),
    conf: num(0.25, { values: CONFS, digits: 2, label: '信心門檻，低於它的框就丟掉' }),
    iou: num(0.7, { min: 0.1, max: 1, step: 0.05, digits: 2, label: '重疊超過多少就算同一個東西' }),
  },
  height: 400,
  demo: [{ set: 'conf', to: 0.05, ms: 1900, hold: 1700 }],
  note: `${CREDIT}三個 YOLO 先在 Mac 上跑過這張照片，存下信心 1% 以上的框；門檻和去重（NMS）是在你的瀏覽器裡當場算的。0.25 與 0.7 是 ultralytics 的預設值。`,
  leaves: '狗的框裡還夾著人和機車。能不能只要狗，連邊都不要沾到別人？',

  run(out) {
    const say = talker(out);
    let all: Record<Size, Box[]> | null = null;
    /** 都用預設值的時候有幾個框 */
    let usual = 0;
    const view: View = { photo: null, boxes: [], owner: new Int32Array(), glow: new Float32Array(), conf: 0.25, hot: -1 };
    const stage = out.canvas({ height: (w) => (w >= 620 ? [290, Math.min(460, (w - 264) * 0.75)] : [270, w * 0.75 + 124]), label: '照片上的偵測框' }, (ctx, w, h) => draw(ctx, w, h, view));

    out.loop((dt) => {
      let gap = 0;
      view.boxes.forEach((b, i) => {
        const to = view.owner[i] === i && b.conf > view.conf ? 1 : 0;
        const now = out.reduced ? to : damp(view.glow[i], to, 16, dt);
        view.glow[i] = now;
        gap = Math.max(gap, Math.abs(now - to));
      });
      if (gap < 0.01) return false;
    });

    stage.hover((p) => {
      view.hot = -1;
      if (!p) return;
      const near = dots(view, stage.width, stage.height).reduce((a, d) => (Math.hypot(d.x - p.x, d.y - p.y) < Math.hypot(a.x - p.x, a.y - p.y) ? d : a), { i: -1, x: 1e9, y: 0, lane: 0 });
      if (Math.hypot(near.x - p.x, near.y - p.y) < 11) view.hot = near.i;
      else {
        const { pw, ph } = layout(stage.width, stage.height);
        const [x, y] = [(p.x / pw) * PHOTO.w, (p.y / pw) * PHOTO.w];
        if (p.y < ph) {
          // 指著的地方疊了好幾個框，亮最小的那個
          let best = Infinity;
          view.boxes.forEach((b, i) => {
            const area = (b.x2 - b.x1) * (b.y2 - b.y1);
            if (view.owner[i] === i && b.conf > view.conf && x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2 && area < best) [best, view.hot] = [area, i];
          });
        }
      }
      if (view.hot >= 0) view.glow[view.hot] = Math.max(view.glow[view.hot], 0.6);
    });
    /** 直接拖圖上那條黃線 */
    const pull = (p: { x: number; y: number }) => {
      const { wide, chart: c } = layout(stage.width, stage.height);
      const t = wide ? 1 - (p.y - c.y) / c.h : (p.x - c.x) / c.w;
      out.set('conf', LOW * (1 / LOW) ** clamp(t, 0, 1));
    };
    stage.drag({
      start(p) {
        const { wide, chart: c } = layout(stage.width, stage.height);
        const line = lineAt(view.conf, stage.width, stage.height);
        const near = wide ? p.x > c.x - 44 && Math.abs(p.y - line) < 26 : p.y > c.y - 8 && Math.abs(p.x - line) < 34;
        if (near) out.light('conf');
        return near;
      },
      move: pull,
      end: () => out.light(null),
    });

    return async ({ size, conf, iou }, changed) => {
      if (!all) {
        const got = await ready(out, Promise.all([loadPhoto(), loadBoxes()]));
        if (!got) return;
        [view.photo, all] = [got[0].source, got[1]];
        usual = nms(all.n, 0.25, 0.7).filter((o, i) => o === i).length;
      }
      if (view.boxes !== all[size]) {
        view.boxes = all[size];
        view.glow = new Float32Array(view.boxes.length);
      }
      view.owner = nms(view.boxes, LOW, iou);
      view.conf = conf;
      const kept = view.boxes.filter((b, i) => view.owner[i] === i && b.conf > conf);
      const dogs = kept.filter((b) => b.cls === DOG);
      const people = kept.filter((b) => b.cls === 0).length;
      stage.label = `yolov8${size}，門檻 ${conf}：框出 ${kept.length} 樣東西，其中 ${dogs.length} 隻狗`;
      const pct = dogs.length ? Math.round(dogs[0].conf * 100) : 0;
      if (iou >= 0.95) say(`不去重，同一樣東西被框好幾次：${people} 個「人」，${dogs.length} 隻「狗」。`);
      else if (iou <= 0.3) say('疊到一點點就算同一個，前後擠著的人也被併掉了。');
      else if (size === 'n' && dogs.length && conf < 0.1) say(`狗出來了，它只有 ${pct}% 的把握。代價是多收 ${kept.length - usual} 個框。`);
      else if (size === 'n' && conf <= 0.2) say(`框越來越多，還是沒有狗。再往左。`);
      else if (size !== 'n' && dogs.length && conf >= 0.25) say(`換大一號，它有 ${pct}% 的把握說那是狗。門檻不用動。`);
      else if (!dogs.length && conf > 0.25) say(`門檻拉高，剩 ${kept.length} 個框。它越謹慎，漏掉的越多。`);
      else if (dogs.length > 1) say(`門檻太低，一隻狗被框成 ${dogs.length} 隻。`);
      else say(changed.length < 3 ? '它框了人、機車、汽車，就是沒有那隻狗。' : null);
    };
  },
});
