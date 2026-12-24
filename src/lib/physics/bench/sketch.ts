/**
 * 訪客在螢幕上畫的那條線。純邏輯，不碰 DOM；畫面在 scope.ts 的 sketch()。
 * 只認他畫到的地方：沒畫到的兩端沿用最近的高度（課程拿去算不會冒出怪數字），
 * 但是不畫出來，compare() 也不比。替他補一段假的猜測，猜對的人就會被判錯。
 */

/** 高度平均分布在整個寬度。from～to 是真的畫到的頭尾（索引，含兩端） */
export type Drawn = Float64Array & { from: number; to: number };

const drawn = (ys: Float64Array, from: number, to: number): Drawn => {
  ys.fill(ys[from], 0, from);
  ys.fill(ys[to], to + 1);
  return Object.assign(ys, { from, to });
};

const ramp = (ys: Float64Array, a: number, ya: number, b: number, yb: number) => {
  const steps = Math.max(1, Math.abs(b - a));
  for (let k = 0; k <= steps; k++) ys[Math.round(a + ((b - a) * k) / steps)] = ya + ((yb - ya) * k) / steps;
};

/** 一條平的線，用鍵盤畫的人從這裡開始抬 */
export const flat = (points: number, y: number): Drawn => drawn(new Float64Array(points).fill(y), 0, points - 1);

/** 手指在哪：at 是橫向的位置，用格數算，可以落在兩格之間 */
export interface Tip {
  at: number;
  y: number;
}

/** 手指碰到螢幕：新的一筆 */
export function press(points: number, { at, y }: Tip): Drawn {
  const i = Math.round(at);
  return drawn(new Float64Array(points).fill(y), i, i);
}

/**
 * 同一筆往下畫。每一格都取手指「經過那一格」時的高度：動得快會跳格，中間照直線補；
 * 動得慢會停在兩格之間，直接四捨五入的話斜線會畫成鋸齒。
 */
export function drag(stroke: Drawn, last: Tip, now: Tip): Drawn {
  const [a, b] = last.at <= now.at ? [last, now] : [now, last];
  let { from, to } = stroke;
  const put = (i: number, y: number) => {
    stroke[i] = y;
    from = Math.min(from, i);
    to = Math.max(to, i);
  };
  for (let i = Math.ceil(a.at); i <= b.at; i++) put(i, a.at === b.at ? now.y : a.y + ((b.y - a.y) * (i - a.at)) / (b.at - a.at));
  // 前面那一格先跟著指尖走，等真的經過再改成準的
  put(now.at < last.at ? Math.floor(now.at) : Math.ceil(now.at), now.y);
  return drawn(stroke, from, to);
}

/** 要畫過半個螢幕才算猜了一條線；點一下、撇一小段都還不算 */
export const isLine = (line: Drawn): boolean => line.to - line.from >= (line.length - 1) / 2;

/**
 * 放手時把這一筆接到原本的線上。
 *   中間空著：用直線連起來（分兩筆畫、一點一點點過去都行）。
 *   這一筆夠長：他在重畫。原本的線接不上的那一端是舊的，擦掉，不然會留下一道懸崖。
 *   這一筆很短：他在修一小段。兩邊都留著，用一小段斜坡接。
 * near 是多近算接得上，和 y 同單位。
 */
export function join(old: Drawn | null, stroke: Drawn, near: number): Drawn {
  if (!old) return stroke;
  // 已經有線了又點到一下，多半是手滑
  if (stroke.to - stroke.from < 2 && isLine(old) && stroke.from >= old.from && stroke.to <= old.to) return old;
  const ys = Float64Array.from(old);
  const blend = Math.round(old.length / 16);
  /** side：-1 看左邊、1 看右邊。回傳接好之後那一側畫到哪 */
  const attach = (side: -1 | 1, edge: number, inner: number, outer: number) => {
    if ((outer - edge) * side <= 0) return edge;
    if ((inner - edge) * side > 0) {
      ramp(ys, edge, stroke[edge], inner, old[inner]);
      return outer;
    }
    const jump = stroke[edge] - old[edge];
    if (isLine(stroke) && Math.abs(jump) > near) return edge;
    for (let k = 1; k <= blend && (outer - edge) * side >= k; k++) ys[edge + side * k] += jump * (1 - k / (blend + 1));
    return outer;
  };
  const from = attach(-1, stroke.from, old.to, old.from);
  const to = attach(1, stroke.to, old.from, old.to);
  ys.set(stroke.subarray(stroke.from, stroke.to + 1), stroke.from);
  return drawn(ys, from, to);
}

/** 鍵盤：把 at 附近抬高 by。一次抬一小片，單獨一根刺沒有意義 */
export function lift(line: Drawn, at: number, by: number, lo: number, hi: number): Drawn {
  const width = line.length / 24;
  for (let i = 0; i < line.length; i++) line[i] = Math.min(Math.max(line[i] + by * Math.exp(-(((i - at) / width) ** 2)), lo), hi);
  return drawn(line, Math.min(line.from, at), Math.max(line.to, at));
}
