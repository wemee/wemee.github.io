/**
 * 螢幕上的字該放哪。圓螢幕的框會切掉四角，方螢幕的邊緣會暗下去，
 * 所以字一律退到玻璃內 14px 以上。純幾何，單位是 CSS px，原點在左上。
 */
export interface Glass {
  w: number;
  h: number;
  round: boolean;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const INSET = 14;

const clamp = (n: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(Math.max(n, lo), hi));

/** 這塊字的左右位置定了，上下還能待在哪（回傳上緣的範圍）。塞不下時兩個數字一樣，是正中間 */
function rowsFor({ w: W, h: H, round }: Glass, { x, w, h }: Box): [number, number] {
  let half = H / 2 - INSET;
  if (round) {
    const reach = (Math.abs(x + w / 2 - W / 2) + w / 2) / (W / 2 - INSET);
    half *= Math.sqrt(Math.max(0, 1 - reach * reach));
  }
  const room = Math.max(0, half - h / 2);
  return [H / 2 - h / 2 - room, H / 2 - h / 2 + room];
}

/** 上下定了，左右還能待在哪（回傳左緣的範圍） */
function columnsFor({ w: W, h: H, round }: Glass, { y, w, h }: Box): [number, number] {
  let half = W / 2 - INSET;
  if (round) {
    const reach = (Math.abs(y + h / 2 - H / 2) + h / 2) / (H / 2 - INSET);
    half *= Math.sqrt(Math.max(0, 1 - reach * reach));
  }
  const room = Math.max(0, half - w / 2);
  return [W / 2 - w / 2 - room, W / 2 - w / 2 + room];
}

/** 四個角都在玻璃裡，而且離邊 INSET 以上 */
export function fits(glass: Glass, box: Box): boolean {
  const { w: W, h: H, round } = glass;
  const slack = 1e-6;
  if (!round) return box.x >= INSET - slack && box.y >= INSET - slack && box.x + box.w <= W - INSET + slack && box.y + box.h <= H - INSET + slack;
  const dx = (Math.abs(box.x + box.w / 2 - W / 2) + box.w / 2) / (W / 2 - INSET);
  const dy = (Math.abs(box.y + box.h / 2 - H / 2) + box.h / 2) / (H / 2 - INSET);
  return dx * dx + dy * dy <= 1 + slack;
}

/** 往正中間退到剛好塞得下為止 */
export function keepInside(glass: Glass, box: Box): Box {
  if (fits(glass, box)) return box;
  const middle = { x: (glass.w - box.w) / 2, y: (glass.h - box.h) / 2 };
  if (!glass.round) return { ...box, x: clamp(box.x, INSET, glass.w - INSET - box.w), y: clamp(box.y, INSET, glass.h - INSET - box.h) };
  let out = 0;
  let inside = 1;
  const at = (t: number) => ({ ...box, x: box.x + (middle.x - box.x) * t, y: box.y + (middle.y - box.y) * t });
  for (let i = 0; i < 18; i++) {
    const t = (out + inside) / 2;
    if (fits(glass, at(t))) inside = t;
    else out = t;
  }
  return at(inside);
}

/** 旗子：旗面貼著旗桿，沿著桿子往下滑到看得完整的高度；桿子太靠邊時旗面自己往裡讓 */
export function flagSpot(glass: Glass, pole: number, w: number, h: number): Box {
  const middle = { x: 0, y: (glass.h - h) / 2, w, h };
  const [lo, hi] = columnsFor(glass, middle);
  const x = clamp(pole > hi ? pole - w : pole, lo, hi);
  const [top, bottom] = rowsFor(glass, { ...middle, x });
  return { x, y: clamp(INSET, top, bottom), w, h };
}

/** 曲線的名字：放在最高點附近，但不壓在線上。ys 平均分布在整個寬度 */
export function curveLabelSpot(glass: Glass, ys: ArrayLike<number>, w: number, h: number, gap = 9): Box {
  const last = ys.length - 1;
  let peak = 0;
  for (let i = 1; i <= last; i++) if (ys[i] < ys[peak]) peak = i;
  const peakX = (peak / last) * glass.w;
  let best: Box | null = null;
  let cost = Infinity;
  for (let k = 0; k <= 40; k++) {
    const x = (k / 40) * (glass.w - w);
    let top = Infinity;
    let bottom = -Infinity;
    const from = Math.max(0, Math.floor(((x - 6) / glass.w) * last));
    const to = Math.min(last, Math.ceil(((x + w + 6) / glass.w) * last));
    for (let i = from; i <= to; i++) {
      top = Math.min(top, ys[i]);
      bottom = Math.max(bottom, ys[i]);
    }
    for (const [y, extra] of [[top - gap - h, 0], [bottom + gap, 60]]) {
      const box = { x, y, w, h };
      const far = Math.abs(x + w / 2 - peakX) + extra;
      if (far < cost && fits(glass, box)) [best, cost] = [box, far];
    }
  }
  return best ?? keepInside(glass, { x: peakX - w / 2, y: ys[peak] + gap, w, h });
}
