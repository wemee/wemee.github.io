/**
 * 頭在哪裡 → 該裁哪一塊。
 *
 * 兩個座標：`Head` 用原圖的像素；照片上的位置用公釐（左上角是 0,0）。
 * `View` 是中間那座橋：照片正中央對到原圖哪一點、一公釐幾個像素、轉了幾度。
 * 只要 Head 是對的，換用途就只是重算一次 View，不必再裁一次。
 */
import type { Range, Spec } from './specs';

export interface Head {
  /** 頭頂到下巴這條線的中點，原圖像素 */
  x: number;
  y: number;
  /** 頭頂（含頭髮）到下巴 */
  length: number;
  /** 往右歪是正的，弧度 */
  tilt: number;
}

export interface View {
  x: number;
  y: number;
  /** 一公釐等於原圖幾個像素 */
  perMm: number;
  turn: number;
}

export interface Point {
  x: number;
  y: number;
}

const rotate = (x: number, y: number, a: number): Point => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });

export function toImage(view: View, spec: Spec, p: Point): Point {
  const r = rotate((p.x - spec.w / 2) * view.perMm, (p.y - spec.h / 2) * view.perMm, view.turn);
  return { x: view.x + r.x, y: view.y + r.y };
}

export function toPhoto(view: View, spec: Spec, q: Point): Point {
  const r = rotate(q.x - view.x, q.y - view.y, -view.turn);
  return { x: r.x / view.perMm + spec.w / 2, y: r.y / view.perMm + spec.h / 2 };
}

export const crown = (h: Head): Point => add(h, rotate(0, -h.length / 2, h.tilt));
export const chin = (h: Head): Point => add(h, rotate(0, h.length / 2, h.tilt));
const add = (h: Head, d: Point): Point => ({ x: h.x + d.x, y: h.y + d.y });

function place(head: Head, spec: Spec, size: number, top: number): View {
  const perMm = head.length / size;
  const down = rotate(0, (spec.h / 2 - top) * perMm, head.tilt);
  const c = crown(head);
  return { x: c.x + down.x, y: c.y + down.y, perMm, turn: head.tilt };
}

export type Side = 'top' | 'right' | 'bottom' | 'left';
/** 裁切框超出原圖多少公釐：上、右、下、左 */
export function overflow(view: View, spec: Spec, image: { w: number; h: number }): Record<Side, number> {
  const out = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const [x, y] of [[0, 0], [spec.w, 0], [0, spec.h], [spec.w, spec.h]]) {
    const q = toImage(view, spec, { x, y });
    out.left = Math.max(out.left, -q.x / view.perMm);
    out.right = Math.max(out.right, (q.x - image.w) / view.perMm);
    out.top = Math.max(out.top, -q.y / view.perMm);
    out.bottom = Math.max(out.bottom, (q.y - image.h) / view.perMm);
  }
  return out;
}
export const spill = (view: View, spec: Spec, image: { w: number; h: number }): number => Math.max(...Object.values(overflow(view, spec, image)));

/**
 * 把頭放到規定的大小與位置。照片拍得太緊、框會超出去的時候，在規定範圍內放大一點、
 * 往上貼一點，讓框留在照片裡；真的不夠就照建議值放，不夠的地方由畫面去講。
 */
export function fitHead(head: Head, spec: Spec, image: { w: number; h: number }): View {
  const aim = place(head, spec, spec.aim.head, spec.aim.top);
  if (spill(aim, spec, image) < 0.05) return aim;
  const max = spec.head ? spec.head[1] - 0.3 : spec.aim.head * 1.08;
  const near = Math.max(spec.top?.[0] ?? 0, 2);
  let best = aim;
  let least = spill(aim, spec, image);
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 6; j++) {
      const view = place(head, spec, spec.aim.head + ((max - spec.aim.head) * i) / 6, spec.aim.top + ((near - spec.aim.top) * j) / 6);
      const s = spill(view, spec, image);
      if (s < 0.05) return view;
      if (s < least - 0.2) [best, least] = [view, s];
    }
  }
  return best;
}

/** 照片在哪幾邊拍得太近：頭擺到最好的位置，框還是會超出去 */
export function tightSides(head: Head, spec: Spec, image: { w: number; h: number }): Side[] {
  const out = overflow(fitHead(head, spec, image), spec, image);
  return (['top', 'right', 'bottom', 'left'] as const).filter((side) => out[side] >= 0.3);
}

export type Move = 'back' | 'near' | 'left' | 'right' | 'down' | 'up';
/** 坐在鏡頭前該怎麼動，才裁得出合格的一張。null：可以拍了。左右是畫面上的左右 */
export function whereTo(head: Head, spec: Spec, image: { w: number; h: number }): Move | null {
  const size = head.length / cover(spec, image).perMm / spec.aim.head;
  if (size > 1.12) return 'back';
  if (size < 0.55) return 'near';
  const out = overflow(fitHead(head, spec, image), spec, image);
  if (Math.max(...Object.values(out)) < 0.3) return null;
  if (out.top > 0.3 && out.bottom > 0.3) return 'back';
  if (out.top > 0.3) return 'down';
  if (out.bottom > 0.3) return 'up';
  return out.left > out.right ? 'right' : 'left';
}

/** 還不知道頭在哪：照片盡量放滿 */
export function cover(spec: Spec, image: { w: number; h: number }): View {
  return { x: image.w / 2, y: image.h / 2, perMm: Math.min(image.w / spec.w, image.h / spec.h), turn: 0 };
}

export interface Measure {
  /** 印出來頭多長、頭頂離上緣、下巴離下緣，公釐 */
  head: number;
  top: number;
  bottom: number;
  /** 頭的中線離照片中線多遠，右邊是正的 */
  aside: number;
  /** 還歪幾度 */
  tilt: number;
  /** 眼睛離下緣。眼睛大約在頭頂到下巴的正中間 */
  eyes: number;
}

export function measure(head: Head, view: View, spec: Spec): Measure {
  const a = toPhoto(view, spec, crown(head));
  const b = toPhoto(view, spec, chin(head));
  return {
    head: head.length / view.perMm,
    top: a.y,
    bottom: spec.h - b.y,
    aside: (a.x + b.x) / 2 - spec.w / 2,
    tilt: ((head.tilt - view.turn) * 180) / Math.PI,
    eyes: spec.h - (a.y + b.y) / 2,
  };
}

/** 沒有官方規定的，用建議值上下一成當範圍 */
export const headRange = (spec: Spec): Range => spec.head ?? [spec.aim.head * 0.9, spec.aim.head * 1.1];

/** 裁出來的這塊，印成規定大小時是幾 DPI。不到 300 就是把小圖放大 */
export const cropDpi = (view: View): number => view.perMm * 25.4;
