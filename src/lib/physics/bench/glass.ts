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

/** 疊到別的字，或貼得太近 */
export const hits = (a: Box, others: Box[], room = 4) =>
  others.some((b) => a.x < b.x + b.w + room && b.x < a.x + a.w + room && a.y < b.y + b.h + room && b.y < a.y + a.h + room);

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

/** 一條線占掉的地方：沿著線每 step px 記一小塊，跟字放在一起避讓。xs、ys 是螢幕上的位置 */
export function lineBoxes({ w: W, h: H }: Glass, xs: ArrayLike<number>, ys: ArrayLike<number>, step = 9): Box[] {
  const out: Box[] = [];
  /** 再走多遠放下一塊 */
  let left = 0;
  for (let i = 1; i < xs.length; i++) {
    const [dx, dy] = [xs[i] - xs[i - 1], ys[i] - ys[i - 1]];
    const length = Math.hypot(dx, dy);
    if (!(length > 0)) continue;
    for (; left < length; left += step) {
      const [x, y] = [xs[i - 1] + (dx * left) / length, ys[i - 1] + (dy * left) / length];
      if (x >= 0 && x <= W && y >= 0 && y <= H) out.push({ x: x - 3, y: y - 6, w: 6, h: 12 });
    }
    left -= length;
  }
  return out;
}

/**
 * 旗子：旗面貼著旗桿，沿著桿子往下滑到看得完整的高度；桿子太靠邊時旗面自己往裡讓。
 * avoid 是螢幕上已經有的字，會再往下滑到不蓋住它們的地方。
 */
export function flagSpot(glass: Glass, pole: number, w: number, h: number, avoid: Box[] = []): Box {
  const middle = { x: 0, y: (glass.h - h) / 2, w, h };
  const [lo, hi] = columnsFor(glass, middle);
  const x = clamp(pole > hi ? pole - w : pole, lo, hi);
  const [top, bottom] = rowsFor(glass, { ...middle, x });
  const flag = { x, y: clamp(INSET, top, bottom), w, h };
  for (let y = flag.y; y <= bottom; y += 4) if (!hits({ ...flag, y }, avoid)) return { ...flag, y };
  return flag;
}

/**
 * 曲線的名字：放在最高點附近，但不壓在線上，也不蓋住螢幕上已經有的字（avoid）。
 * ys 平均分布在整個寬度，真的畫出來的只有 from～to。
 */
export function curveLabelSpot(
  glass: Glass, ys: ArrayLike<number>, w: number, h: number,
  { from = 0, to = ys.length - 1, avoid = [] as Box[], gap = 9 } = {},
): Box {
  const last = ys.length - 1;
  let peak = from;
  for (let i = from + 1; i <= to; i++) if (ys[i] < ys[peak]) peak = i;
  const peakX = (peak / last) * glass.w;
  let best: Box | null = null;
  let cost = Infinity;
  const offer = (x: number, y: number, far: number) => {
    if (far >= cost) return;
    const box = { x, y, w, h };
    if (fits(glass, box) && !hits(box, avoid)) [best, cost] = [box, far];
  };
  const columns = Array.from({ length: 41 }, (_, k) => (k / 40) * (glass.w - w));
  for (const x of columns) {
    let top = Infinity;
    let bottom = -Infinity;
    const start = clamp(Math.floor(((x - 6) / glass.w) * last), from, to);
    const end = clamp(Math.ceil(((x + w + 6) / glass.w) * last), from, to);
    for (let i = start; i <= end; i++) {
      top = Math.min(top, ys[i]);
      bottom = Math.max(bottom, ys[i]);
    }
    // 盡量待在畫到的那一段旁邊：外面沒有他的線，卻常常有量出來的那條
    const outside = Math.max(0, (from / last) * glass.w - x) + Math.max(0, x + w - (to / last) * glass.w);
    const aside = Math.abs(x + w / 2 - peakX) + outside * 2;
    // 緊貼著線最好；那裡有字就再離遠一點
    for (let away = 0; away < glass.h; away += h / 2) {
      offer(x, top - gap - h - away, aside + away);
      offer(x, bottom + gap + away, aside + away + 60);
    }
  }
  if (best) return best;
  // 線把螢幕填滿了：寧可壓在線上，也不要蓋掉字
  for (const x of columns) for (let y = 0; y < glass.h; y += h / 2) offer(x, y, Math.hypot(x + w / 2 - peakX, y - ys[peak]));
  return best ?? keepInside(glass, { x: peakX - w / 2, y: ys[peak] + gap, w, h });
}
