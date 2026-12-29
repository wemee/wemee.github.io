/**
 * 台電「圖號座標」：電線桿牌子上那串 B9560 AD43 怎麼變成經緯度。
 *
 *   B      一塊 80 × 50 公里
 *   95 60  往東第 95 格（每格 800 公尺）、往北第 60 格（每格 500 公尺）
 *   A D    往東第 A 格、往北第 D 格（每格 100 公尺，A–H、A–E）
 *   4 3    往東第 4 格、往北第 3 格（每格 10 公尺）；有的牌子再多兩碼，是 1 公尺
 *
 * 格線畫在舊的 TWD67 上，直接當成現在的座標會偏八百多公尺。每一塊用一組仿射換到 TWD97：
 * 本島與澎湖是通用的四參數換算；金門、馬祖的格線整張轉了約 0.83 與 0.89 度，參數是拿台電
 * 開放資料的實際座標反推的。297 萬根驗過：中位誤差 7.5 公尺，90% 在 20 公尺內（scripts/pole）。
 */
export interface LatLng {
  lat: number;
  lng: number;
}
/** 在一塊裡面的位置，公尺，從西南角往東 u、往北 v */
export interface Rect {
  letter: string;
  u: number;
  v: number;
  w: number;
  h: number;
}

/** x = a·u + b·v + c，y = d·u + e·v + f（TWD97 二度分帶） */
interface Block {
  zone: 119 | 121;
  /** 西邊從哪裡起算。金門的 50–99 是往西邊接的 */
  west: number;
  m: readonly [number, number, number, number, number, number];
}

const A = 0.00001549;
const B = 0.000006521;
const taiwan = (x: number, y: number, zone: 119 | 121 = 121): Block => ({
  zone,
  west: 0,
  m: [1 + A, B, x * (1 + A) + y * B + 807.8, B, 1 + A, y * (1 + A) + x * B - 248.6],
});

export const BLOCKS: Record<string, Block> = {
  A: taiwan(170000, 2750000), B: taiwan(250000, 2750000), C: taiwan(330000, 2750000),
  D: taiwan(170000, 2700000), E: taiwan(250000, 2700000), F: taiwan(330000, 2700000),
  G: taiwan(170000, 2650000), H: taiwan(250000, 2650000),
  J: taiwan(90000, 2600000), K: taiwan(170000, 2600000), L: taiwan(250000, 2600000),
  M: taiwan(90000, 2550000), N: taiwan(170000, 2550000), O: taiwan(250000, 2550000),
  P: taiwan(90000, 2500000), Q: taiwan(170000, 2500000), R: taiwan(250000, 2500000),
  T: taiwan(170000, 2450000), V: taiwan(170000, 2400000), W: taiwan(250000, 2400000),
  X: taiwan(275000, 2614000, 119), Y: taiwan(275000, 2564000, 119),
  Z: { zone: 119, west: -40000, m: [1, 0.01443, 179823, -0.01443, 1, 2676152] },
  S: { zone: 119, west: 0, m: [0.99914, 0.01534, 340396, -0.01551, 0.99921, 2870914] },
};
/** 順序就是 far.bin 裡的順序 */
export const LETTERS = Object.keys(BLOCKS).sort();
export const BLOCK_W = 80000;
export const BLOCK_H = 50000;

/* ---------- TWD97 二度分帶 ⇄ 經緯度（GRS80） ---------- */

const R = 6378137;
const E2 = 0.006694380022900787;
const EP2 = E2 / (1 - E2);
const K0 = 0.9999;
const RAD = Math.PI / 180;

function meridian(p: number): number {
  return R * ((1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256) * p
    - ((3 * E2) / 8 + (3 * E2 ** 2) / 32 + (45 * E2 ** 3) / 1024) * Math.sin(2 * p)
    + ((15 * E2 ** 2) / 256 + (45 * E2 ** 3) / 1024) * Math.sin(4 * p)
    - ((35 * E2 ** 3) / 3072) * Math.sin(6 * p));
}

export function toTM({ lat, lng }: LatLng, zone: number): [number, number] {
  const p = lat * RAD;
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2, k = EP2 * c * c;
  const n = R / Math.sqrt(1 - E2 * s * s), a = (lng - zone) * RAD * c;
  return [
    250000 + K0 * n * (a + ((1 - t + k) * a ** 3) / 6 + ((5 - 18 * t + t * t + 72 * k - 58 * EP2) * a ** 5) / 120),
    K0 * (meridian(p) + n * Math.tan(p) * (a * a / 2 + ((5 - t + 9 * k + 4 * k * k) * a ** 4) / 24 + ((61 - 58 * t + t * t + 600 * k - 330 * EP2) * a ** 6) / 720)),
  ];
}

export function fromTM(x: number, y: number, zone: number): LatLng {
  const mu = y / K0 / (R * (1 - E2 / 4 - (3 * E2 ** 2) / 64 - (5 * E2 ** 3) / 256));
  const e = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const p = mu + ((3 * e) / 2 - (27 * e ** 3) / 32) * Math.sin(2 * mu) + ((21 * e * e) / 16 - (55 * e ** 4) / 32) * Math.sin(4 * mu)
    + ((151 * e ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e ** 4) / 512) * Math.sin(8 * mu);
  const s = Math.sin(p), c = EP2 * Math.cos(p) ** 2, t = Math.tan(p) ** 2;
  const n = R / Math.sqrt(1 - E2 * s * s), r = (R * (1 - E2)) / (1 - E2 * s * s) ** 1.5, d = (x - 250000) / (n * K0);
  return {
    lat: (p - ((n * Math.tan(p)) / r) * (d * d / 2 - ((5 + 3 * t + 10 * c - 4 * c * c - 9 * EP2) * d ** 4) / 24
      + ((61 + 90 * t + 298 * c + 45 * t * t - 252 * EP2 - 3 * c * c) * d ** 6) / 720)) / RAD,
    lng: zone + (d - ((1 + 2 * t + c) * d ** 3) / 6 + ((5 - 2 * c + 28 * t - 3 * c * c + 8 * EP2 + 24 * t * t) * d ** 5) / 120) / Math.cos(p) / RAD,
  };
}

/* ---------- 格子 ⇄ 地面 ---------- */

export function toLatLng(letter: string, u: number, v: number): LatLng {
  const { zone, m } = BLOCKS[letter];
  return fromTM(m[0] * u + m[1] * v + m[2], m[3] * u + m[4] * v + m[5], zone);
}

/** 這個地點用某一塊的塊內公尺怎麼說，在那一塊外面也算得出來 */
export function toUV(letter: string, at: LatLng): { u: number; v: number } {
  const { zone, m } = BLOCKS[letter], [x, y] = toTM(at, zone);
  const [p, q, det] = [x - m[2], y - m[5], m[0] * m[4] - m[1] * m[3]];
  return { u: (m[4] * p - m[1] * q) / det, v: (m[0] * q - m[3] * p) / det };
}

/** 這個地點落在哪一塊、塊內哪裡。不在任何一塊裡就是 undefined */
export function toGrid(at: LatLng): { letter: string; u: number; v: number } | undefined {
  // 澎湖的兩塊和本島最西邊的 J、M、P 在海上重疊，海峽中間以西算澎湖
  const letters = at.lng < 119.9 || at.lat > 25.8 ? 'XYZS' : LETTERS.filter((l) => BLOCKS[l].zone === 121);
  for (const letter of letters) {
    const { west } = BLOCKS[letter], { u, v } = toUV(letter, at);
    if (u >= west && u < west + BLOCK_W && v >= 0 && v < BLOCK_H) return { letter, u, v };
  }
  return undefined;
}

const DIGITS = '0123456789';
/** 下一碼可以是什麼。鍵盤照這個長，打不出不存在的牌子 */
export function nextKeys(code: string): string {
  if (code.length === 0) return LETTERS.join('');
  if (code.length === 5) return 'ABCDEFGH';
  if (code.length === 6) return 'ABCDE';
  return code.length < 11 ? DIGITS : '';
}

/**
 * 使用者打的、貼上的，整理成乾淨的一串；遇到不可能的字就停在那裡。
 * 有的箱子寫 G6227A AE6014，中間那個 A 是圖紙再切四份的編號，和位置無關，拿掉。
 */
export function clean(text: string): string {
  let code = '';
  for (const raw of text.normalize('NFKC').toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/^([A-Z]\d{4})[A-D](?=[A-H][A-E]\d)/, '$1')) {
    const keys = nextKeys(code);
    // 牌子髒了常把 0 看成 O、1 看成 I
    const c = keys === DIGITS ? ({ O: '0', I: '1' }[raw] ?? raw) : raw;
    if (!keys.includes(c)) break;
    code += c;
  }
  return code;
}

/** 打到一半也有對應的範圍：B 是一整塊，B9 是一條 8 公里寬的長條，B95 是 800 公尺寬…… */
export function rectOf(code: string): Rect {
  const letter = code[0];
  const box: Rect = { letter, u: BLOCKS[letter].west, v: 0, w: BLOCK_W, h: BLOCK_H };
  const n = (i: number) => (i < 5 || i > 6 ? Number(code[i]) : code.charCodeAt(i) - 65);
  let u = 0, v = 0;
  if (code.length > 1) { u += n(1) * 8000; box.w = 8000; }
  if (code.length > 2) { u += n(2) * 800; box.w = 800; }
  if (code.length > 3) { v += n(3) * 5000; box.h = 5000; }
  if (code.length > 4) { v += n(4) * 500; box.h = 500; }
  if (code.length > 5) { u += n(5) * 100; box.w = 100; }
  if (code.length > 6) { v += n(6) * 100; box.h = 100; }
  if (code.length > 7) { u += n(7) * 10; box.w = 10; }
  if (code.length > 8) { v += n(8) * 10; box.h = 10; }
  if (code.length > 9) { u += n(9); box.w = 1; }
  if (code.length > 10) { v += n(10); box.h = 1; }
  if (code.length > 1) box.u = u >= box.w && u >= BLOCK_W + BLOCKS[letter].west ? u - BLOCK_W : u;
  box.v = v;
  return box;
}

export const centerOf = (code: string): LatLng => {
  const r = rectOf(code);
  return toLatLng(r.letter, r.u + r.w / 2, r.v + r.h / 2);
};

export function codeAt(letter: string, u: number, v: number, length = 9): string {
  const x = (u + BLOCK_W) % BLOCK_W;
  const two = (n: number) => String(Math.floor(n)).padStart(2, '0');
  const digit = (n: number, size: number) => String(Math.floor(n / size) % 10);
  return (letter + two(x / 800) + two(v / 500)
    + String.fromCharCode(65 + Math.floor((x % 800) / 100), 65 + Math.floor((v % 500) / 100))
    + digit(x % 100, 10) + digit(v % 100, 10) + digit(x, 1) + digit(v, 1)).slice(0, length);
}

/** 牌子上分兩段寫 */
export const pretty = (code: string) => (code.length > 5 ? `${code.slice(0, 5)} ${code.slice(5)}` : code);
