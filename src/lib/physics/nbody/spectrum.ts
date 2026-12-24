/** 宇宙的顏色。同樣位置疊在一起要剛好是白的，分家才會像稜鏡一樣色散 */
export type Rgb = [number, number, number];

/** 線性光。兩個宇宙：橘＋藍＝白 */
const PAIR: Rgb[] = [
  [1, 0.4, 0.08],
  [0.08, 0.6, 1],
];

const STOPS: [number, Rgb][] = [
  [0, [1, 0.24, 0.05]],
  [0.2, [1, 0.55, 0.06]],
  [0.4, [0.72, 0.9, 0.14]],
  [0.58, [0.12, 0.92, 0.46]],
  [0.78, [0.06, 0.66, 1]],
  [1, [0.24, 0.36, 1]],
];

export function spectrum(copies: number): Rgb[] {
  if (copies === 1) return [[1, 1, 1]];
  if (copies === 2) return PAIR;
  const colors = Array.from({ length: copies }, (_, i): Rgb => {
    const t = i / (copies - 1);
    const k = Math.max(1, STOPS.findIndex(([at]) => at >= t));
    const [a, from] = STOPS[k - 1];
    const [b, to] = STOPS[k];
    const f = (t - a) / (b - a);
    return [0, 1, 2].map((c) => from[c] + (to[c] - from[c]) * f) as Rgb;
  });
  // 整條光譜加起來要是白的
  const mean = [0, 1, 2].map((c) => colors.reduce((sum, rgb) => sum + rgb[c], 0) / copies);
  return colors.map((rgb) => rgb.map((v, c) => (v / mean[c]) * 0.55) as Rgb);
}

/** 給 CSS 與 2D canvas 用 */
export function css([r, g, b]: Rgb, lift = 0): string {
  const to8 = (v: number) => Math.round(255 * Math.min(1, v + lift) ** (1 / 2.2));
  return `rgb(${to8(r)} ${to8(g)} ${to8(b)})`;
}
