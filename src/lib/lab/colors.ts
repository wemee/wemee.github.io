/**
 * 顏色。Solarized 的色相，但亮度調過：原版有一半在 #002b36 上對比不到 4.5。
 * 黃（#ffc61a）只留給「你可以動的地方」，畫圖不要用。
 */
export const INK = {
  bg: '#002b36',
  well: '#00212b',
  raise: '#073642',
  line: '#1d4b57',
  faint: '#587a84',
  dim: '#93a1a1',
  text: '#eee8d5',
  white: '#fdf6e3',
  touch: '#ffc61a',
  red: '#f0625e',
  orange: '#ed7a45',
  green: '#a3b51e',
  cyan: '#3db8ae',
  blue: '#4aa3e4',
  violet: '#9a9eec',
  magenta: '#ea6aa8',
} as const;

/** 畫好幾條線時照這個順序拿 */
export const CYCLE = [INK.blue, INK.orange, INK.green, INK.magenta, INK.cyan, INK.violet];

/** matplotlib 的 tab10 */
export const TAB = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'];

/* 從 matplotlib 取 17 個點，中間線性內插 */
const RAMPS = {
  viridis: '44015448186a472d7b4240863b528b33638d2c728e26828e21918c1fa08828ae803fbc735ec96284d44baddc30d8e219fde725',
  magma: '0000040a08221d114736106b51127c6a1c818326819c2e7fb73779d0416fe75263f56b5cfc8961fea772fec488fde2a3fcfdbf',
  coolwarm: '3b4cc04e68d86282ea779af78db0fea3c2feb9d0f9ccd9eddddcdcecd3c5f5c4acf7b093f4987aeb7d62dd5f4bca3b37b40426',
  RdBu_r: '0530611752902a71b23f8ec06bacd19bc9e0c2ddece0ecf3f7f6f6fbe5d8fbccb4f5aa89e48066d05548ba2832930e2667001f',
  gray: '000000ffffff',
  /** 從編輯器的底色亮起來，深色頁面上的熱圖用這個 */
  ember: '00212b1c2b4d47306b84346bc2444fe8703ff7ab5cfdf6e3',
  dusk: '00212b1f2f554f4f9e8f92dcd3d4f6fdf6e3',
  tide: '00212b053c490b5a6612808a2aa1986cc4b4b4e0cefdf6e3',
} as const;
export type Ramp = keyof typeof RAMPS;

export type RGB = [number, number, number];
const TABLES = new Map<Ramp, RGB[]>();

function table(name: Ramp): RGB[] {
  let t = TABLES.get(name);
  if (!t) {
    const hex = RAMPS[name];
    const keys = Array.from({ length: hex.length / 6 }, (_, i) =>
      [0, 2, 4].map((k) => parseInt(hex.slice(i * 6 + k, i * 6 + k + 2), 16)),
    );
    t = Array.from({ length: 256 }, (_, i) => {
      const x = (i / 255) * (keys.length - 1);
      const a = Math.min(keys.length - 2, Math.floor(x));
      return keys[a].map((v, c) => Math.round(v + (keys[a + 1][c] - v) * (x - a))) as RGB;
    });
    TABLES.set(name, t);
  }
  return t;
}

/** 0～1 → [r, g, b] */
export const rampRGB = (name: Ramp, t: number): RGB => table(name)[Math.round(Math.max(0, Math.min(1, t || 0)) * 255)];
export const ramp = (name: Ramp, t: number): string => `rgb(${rampRGB(name, t).join()})`;

/** WCAG 的相對亮度 */
export const luminance = (rgb: ArrayLike<number>): number => {
  const [r, g, b] = Array.from(rgb, (v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * 壓在這個底色上的字用黑的還是白的，挑對比高的那個。
 * 一定要純黑純白：這樣最差也有 4.58:1；換成站上的深藍和米白，中段的紅色只剩 3.9。
 */
export const inkOn = (rgb: ArrayLike<number>): string => (luminance(rgb) > 0.179 ? '#000' : '#fff');
/** 色階上某個值的字色 */
export const onRamp = (name: Ramp, t: number): string => inkOn(rampRGB(name, t));

export const mix = (a: string, b: string, t: number): string => {
  const hex = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const [x, y] = [hex(a), hex(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join()})`;
};
