/**
 * 文字 → QR Code 的格子（ISO/IEC 18004，型 1–40）。純邏輯，不碰畫面。
 * 除了黑白，也記下每一格屬於哪個字碼、哪個區塊：damage.ts 靠它算「還能壞多少」。
 */
export type Level = 'L' | 'M' | 'Q' | 'H';
export const LEVELS: readonly Level[] = ['L', 'M', 'Q', 'H'];

export interface Qr {
  version: number;
  level: Level;
  /** 一邊幾格，不含白邊 */
  size: number;
  mask: number;
  /** 1 是黑，[y * size + x] */
  dark: Uint8Array;
  /** 這一格屬於第幾個字碼；-1 是定位點、時序線這些固定圖樣 */
  codeword: Int16Array;
  /** 第幾個字碼 → 第幾個糾錯區塊 */
  blockOf: Uint8Array;
  /** 每個區塊有幾個字碼、最多救得回幾個 */
  blocks: { total: number; fix: number }[];
}

/** 規格要求四周至少留 4 格白，少了很多掃描器會找不到 */
export const QUIET = 4;

// 每區塊的糾錯字碼數、區塊數，索引是型號（規格 Table 9）
// prettier-ignore
const ECC: Record<Level, number[]> = {
  L: [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [0, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [0, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
// prettier-ignore
const BLOCKS: Record<Level, number[]> = {
  L: [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [0, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [0, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};
const LEVEL_BITS: Record<Level, number> = { L: 1, M: 0, Q: 3, H: 2 };

/* ---- 容量 ---- */

function alignmentCenters(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const centers = [6];
  for (let at = version * 4 + 10; centers.length < count; at -= step) centers.splice(1, 0, at);
  return centers;
}

/** 扣掉固定圖樣，剩下幾個字碼 */
function totalCodewords(version: number): number {
  let bits = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    bits -= (25 * align - 10) * align - 55;
    if (version >= 7) bits -= 36;
  }
  return bits >> 3;
}

const dataCodewords = (version: number, level: Level) =>
  totalCodewords(version) - ECC[level][version] * BLOCKS[level][version];

/* ---- 內容 → 位元 ---- */

const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

interface Segment {
  mode: number;
  count: number;
  /** 長度欄位在三段型號（1–9、10–26、27–40）各占幾位元 */
  lengthBits: [number, number, number];
  bits: number[];
}

const put = (bits: number[], value: number, length: number) => {
  for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
};

function segment(text: string): Segment {
  const bits: number[] = [];
  if (/^\d+$/.test(text)) {
    for (let i = 0; i < text.length; i += 3) {
      const part = text.slice(i, i + 3);
      put(bits, Number(part), part.length * 3 + 1);
    }
    return { mode: 1, count: text.length, lengthBits: [10, 12, 14], bits };
  }
  if ([...text].every((c) => ALNUM.includes(c))) {
    for (let i = 0; i + 1 < text.length; i += 2) put(bits, ALNUM.indexOf(text[i]) * 45 + ALNUM.indexOf(text[i + 1]), 11);
    if (text.length % 2) put(bits, ALNUM.indexOf(text.at(-1)!), 6);
    return { mode: 2, count: text.length, lengthBits: [9, 11, 13], bits };
  }
  // 中文走這裡。一定要是 UTF-8：舊版只取每個字的低 8 位元，掃出來是亂碼
  const bytes = new TextEncoder().encode(text);
  for (const byte of bytes) put(bits, byte, 8);
  return { mode: 4, count: bytes.length, lengthBits: [8, 16, 16], bits };
}

const usedBits = (s: Segment, version: number) => {
  const length = s.lengthBits[version < 10 ? 0 : version < 27 ? 1 : 2];
  return s.count < 2 ** length ? 4 + length + s.bits.length : Infinity;
};

/* ---- 糾錯碼（GF(256)、0x11D） ---- */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}

const generators = new Map<number, number[]>();
/** 生成多項式的係數（對數），最高次省略 */
function generator(degree: number): number[] {
  let known = generators.get(degree);
  if (!known) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = [...poly, 0];
      poly.forEach((c, j) => c && (next[j + 1] ^= EXP[LOG[c] + i]));
      poly = next;
    }
    generators.set(degree, (known = poly.slice(1).map((c) => LOG[c])));
  }
  return known;
}

function remainder(data: number[], degree: number): number[] {
  const gen = generator(degree);
  const rest = new Array<number>(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ rest.shift()!;
    rest.push(0);
    if (factor) gen.forEach((g, i) => (rest[i] ^= EXP[g + LOG[factor]]));
  }
  return rest;
}

/* ---- 遮罩 ---- */

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** 規格的四項扣分，越低越好掃 */
function penalty(dark: Uint8Array, size: number): number {
  let score = 0;
  for (const across of [true, false]) {
    for (let a = 0; a < size; a++) {
      let run = 0;
      let bits = 0;
      for (let b = 0; b < size; b++) {
        const now = across ? dark[a * size + b] : dark[b * size + a];
        run = b && now === (bits & 1) ? run + 1 : 1;
        if (run === 5) score += 3;
        else if (run > 5) score++;
        bits = ((bits << 1) | now) & 0x7ff;
        // 長得像定位點（1:1:3:1:1 加四格白）的假眼睛
        if (b >= 10 && (bits === 0b10111010000 || bits === 0b00001011101)) score += 40;
      }
    }
  }
  let black = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      black += dark[i];
      if (x && y && dark[i] === dark[i - 1] && dark[i] === dark[i - size] && dark[i] === dark[i - size - 1]) score += 3;
    }
  }
  return score + 10 * Math.floor(Math.abs((black * 20) / (size * size) - 10));
}

/* ---- 組起來 ---- */

/** 塞不下（最多約 2953 個位元組）會丟 RangeError */
export function encode(text: string, level: Level): Qr {
  const content = segment(text);
  let version = 1;
  while (version <= 40 && usedBits(content, version) > dataCodewords(version, level) * 8) version++;
  if (version > 40) throw new RangeError('內容太長，QR Code 裝不下');

  // 位元流：模式、長度、內容、收尾，補到滿
  const capacity = dataCodewords(version, level) * 8;
  const bits: number[] = [];
  put(bits, content.mode, 4);
  put(bits, content.count, content.lengthBits[version < 10 ? 0 : version < 27 ? 1 : 2]);
  for (const bit of content.bits) bits.push(bit);
  put(bits, 0, Math.min(4, capacity - bits.length));
  put(bits, 0, -bits.length & 7);
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(bits, pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // 切成區塊各自算糾錯碼，再交錯排列：一塊污漬才會平均分攤給每個區塊
  const total = totalCodewords(version);
  const count = BLOCKS[level][version];
  const ecc = ECC[level][version];
  const shortData = Math.floor(total / count) - ecc;
  const shortCount = count - (total % count);
  const parts: { data: number[]; ecc: number[] }[] = [];
  for (let b = 0, at = 0; b < count; b++) {
    const length = shortData + (b < shortCount ? 0 : 1);
    const slice = data.slice(at, (at += length));
    parts.push({ data: slice, ecc: remainder(slice, ecc) });
  }
  const stream: number[] = [];
  const blockOf = new Uint8Array(total);
  const take = (b: number, value: number | undefined) => {
    if (value === undefined) return;
    blockOf[stream.length] = b;
    stream.push(value);
  };
  for (let i = 0; i <= shortData; i++) parts.forEach((p, b) => take(b, p.data[i]));
  for (let i = 0; i < ecc; i++) parts.forEach((p, b) => take(b, p.ecc[i]));

  // 畫格子
  const size = version * 4 + 17;
  const dark = new Uint8Array(size * size);
  const fixed = new Uint8Array(size * size);
  const codeword = new Int16Array(size * size).fill(-1);
  const set = (x: number, y: number, on: boolean | number) => {
    dark[y * size + x] = Number(on);
    fixed[y * size + x] = 1;
  };
  for (let i = 0; i < size; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const ring = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, ring !== 2 && ring !== 4);
      }
    }
  }
  const centers = alignmentCenters(version);
  const last = centers.length - 1;
  centers.forEach((cx, i) =>
    centers.forEach((cy, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return; // 那裡是定位點
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }),
  );
  const drawFormat = (mask: number) => {
    const value = (LEVEL_BITS[level] << 3) | mask;
    let rest = value;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >>> 9) * 0x537);
    const code = ((value << 10) | rest) ^ 0x5412;
    const bit = (i: number) => (code >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, 1);
  };
  drawFormat(0);
  if (version >= 7) {
    let rest = version;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >>> 11) * 0x1f25);
    const code = (version << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, (code >>> i) & 1);
      set(b, a, (code >>> i) & 1);
    }
  }

  // 從右下角開始，兩欄一組蛇行往左
  let at = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const up = ((right + 1) & 2) === 0;
      const y = up ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        const i = y * size + x;
        if (fixed[i] || at >= total * 8) continue;
        dark[i] = (stream[at >> 3] >>> (7 - (at & 7))) & 1;
        codeword[i] = at >> 3;
        at++;
      }
    }
  }

  const plain = dark.slice();
  let best = { mask: 0, score: Infinity, dark: plain };
  MASKS.forEach((flip, mask) => {
    dark.set(plain);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y * size + x] && flip(x, y)) dark[y * size + x] ^= 1;
    drawFormat(mask);
    const score = penalty(dark, size);
    if (score < best.score) best = { mask, score, dark: dark.slice() };
  });

  return {
    version,
    level,
    size,
    mask: best.mask,
    dark: best.dark,
    codeword,
    blockOf,
    blocks: parts.map((p) => ({ total: p.data.length + ecc, fix: ecc >> 1 })),
  };
}
