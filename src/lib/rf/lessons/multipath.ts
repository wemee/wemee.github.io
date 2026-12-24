/**
 * 第 4 站「多路徑」的規則：同一句話走六條路過來，在你站的地方加在一起。沒有畫面，測試和 check:rf 直接用。
 *
 *   h(x, y) = Σ aᵢ·e^{ −j 2π Lᵢ(x, y)／λ }          先照相位加，再平方，才會有洞
 *
 * 每條路有多長、從哪個方向來，是從歸零山的地形量的；每面山壁反射多少是假設值（真實世界也只能去現場量）。
 * 這塊地只有兩公尺，山壁都在幾十公尺外，所以每條路當成平行的波。座標是公尺，x 往東、y 往南，中間是 0。
 */
import { PLACES } from '../map/places';
import { distanceKm, link, LORA_MHZ } from '../map/sight';
import type { Spot } from '../map/terrain';
import { SPEED_OF_LIGHT, wavelengthM } from '../radio';

const HERE = PLACES.cliff;
const FROM = PLACES.hut;

/** 會把山屋的聲音彈過來的地方（公里座標），和彈回來剩幾成振幅（假設值）。第一個是直接來的 */
const WALLS: { name: string; at: Spot; amp: number }[] = [
  { name: '直接來的', at: FROM, amp: 1 },
  { name: '回音壁', at: { x: HERE.x + 0.026, y: HERE.y - 0.015 }, amp: 0.7 },
  { name: '對岸', at: { x: 6.26, y: 5.22 }, amp: 0.6 },
  { name: '對岸上游', at: { x: 6.24, y: 5.1 }, amp: 0.55 },
  { name: '下游彎', at: { x: 6.3, y: 5.46 }, amp: 0.5 },
  { name: '林子那頭', at: { x: 6.42, y: 5.66 }, amp: 0.4 },
];

export interface Path {
  name: string;
  /** 從哪個方向來（單位向量，指向來的地方） */
  x: number;
  y: number;
  /** 走到這塊地中間總共多遠，公尺 */
  length: number;
  amp: number;
}

export const PATHS: Path[] = WALLS.map(({ name, at, amp }, i) => {
  const last = distanceKm(at, HERE);
  return { name, x: (at.x - HERE.x) / last, y: (at.y - HERE.y) / last, length: (i ? distanceKm(FROM, at) + last : last) * 1000, amp };
});

/** 只有直接來的那條時，還剩幾 dB */
export const DIRECT_DB = link(FROM, HERE).marginDb;
export const WAVE = wavelengthM(LORA_MHZ);
/** 台灣 LoRa 能用的頻道 */
export const BAND = { min: 920, max: 925, start: LORA_MHZ };

/** 每條路開多大聲，0～1；1 是照假設值 */
export type Mix = readonly number[];
export const ALL: Mix = PATHS.map(() => 1);

export interface Arrow {
  re: number;
  im: number;
}

/** 每條路到這裡時是一支箭頭：長度是大小聲，方向是相位 */
export function arrows(x: number, y: number, mhz = BAND.start, mix: Mix = ALL): Arrow[] {
  const k = (2 * Math.PI * mhz * 1e6) / SPEED_OF_LIGHT;
  return PATHS.map((p, i) => {
    const turn = -k * (p.length - p.x * x - p.y * y);
    const a = p.amp * mix[i];
    return { re: a * Math.cos(turn), im: a * Math.sin(turn) };
  });
}

/** 箭頭接龍的一節：尾巴在哪、往哪裡伸多長。x 往右、y 往上，單位是振幅 */
export interface Link {
  x: number;
  y: number;
  dx: number;
  dy: number;
}
/**
 * 六支箭頭頭尾接起來。加法誰先誰後都一樣，所以照方向逆時針接，從背對終點的那邊開始：
 * 這樣和黑箭頭一定圍成一個凸的圈，不會來回打結，抵消的時候看得出是繞一圈回到原點。
 * 整張圖轉到 1 號永遠朝右。links 照路的編號排，order 是接的順序。
 */
export function chain(x: number, y: number, mhz = BAND.start, mix: Mix = ALL): { links: Link[]; order: number[]; end: Spot } {
  const list = arrows(x, y, mhz);
  const first = Math.atan2(list[0].im, list[0].re);
  const [c, s] = [Math.cos(first), Math.sin(first)];
  const way = list.map(({ re, im }, i) => ({ dx: (re * c + im * s) * mix[i], dy: (im * c - re * s) * mix[i] }));
  const end = way.reduce((sum, a) => ({ x: sum.x + a.dx, y: sum.y + a.dy }), { x: 0, y: 0 });
  const back = Math.atan2(-end.y, -end.x);
  const turn = way.map((a) => (Math.atan2(a.dy, a.dx) - back + 4 * Math.PI) % (2 * Math.PI));
  const order = way.map((_, i) => i).sort((a, b) => turn[a] - turn[b]);
  const links: Link[] = [];
  let [tx, ty] = [0, 0];
  for (const i of order) {
    links[i] = { x: tx, y: ty, ...way[i] };
    tx += way[i].dx;
    ty += way[i].dy;
  }
  return { links, order, end };
}

/** 合起來的振幅。整張地要算幾萬點，所以不經過 arrows() 配陣列 */
export function createField(mhz = BAND.start, mix: Mix = ALL): (x: number, y: number) => number {
  const k = (2 * Math.PI * mhz * 1e6) / SPEED_OF_LIGHT;
  const on = PATHS.map((p, i) => ({ kx: k * p.x, ky: k * p.y, from: -((k * p.length) % (2 * Math.PI)), a: p.amp * mix[i] })).filter((p) => p.a > 0.001);
  return (x, y) => {
    let re = 0;
    let im = 0;
    for (const p of on) {
      const turn = p.from + p.kx * x + p.ky * y;
      re += p.a * Math.cos(turn);
      im += p.a * Math.sin(turn);
    }
    return Math.hypot(re, im);
  };
}

/** 一整塊地每格的振幅。旋鈕轉一格就要重畫整片，所以一列一列用旋轉遞推，不叫三角函數 */
export function sheet(x0: number, y0: number, step: number, nx: number, ny: number, mhz = BAND.start, mix: Mix = ALL): Float32Array {
  const k = (2 * Math.PI * mhz * 1e6) / SPEED_OF_LIGHT;
  const re = new Float64Array(nx * ny);
  const im = new Float64Array(nx * ny);
  PATHS.forEach((p, i) => {
    const a = p.amp * mix[i];
    if (a < 0.001) return;
    const from = -((k * p.length) % (2 * Math.PI)) + k * p.x * x0;
    const [c, s] = [Math.cos(k * p.x * step), Math.sin(k * p.x * step)];
    for (let j = 0; j < ny; j++) {
      const turn = from + k * p.y * (y0 + j * step);
      let u = a * Math.cos(turn);
      let v = a * Math.sin(turn);
      for (let q = j * nx, end = q + nx; q < end; q++) {
        re[q] += u;
        im[q] += v;
        const next = u * c - v * s;
        v = u * s + v * c;
        u = next;
      }
    }
  });
  return Float32Array.from(re, (r, q) => Math.hypot(r, im[q]));
}

/** 振幅 → 還剩幾 dB，0 以下收不到 */
export const marginDb = (amplitude: number): number => DIRECT_DB + 20 * Math.log10(Math.max(1e-5, amplitude));
/** 振幅低於這個就是洞 */
export const HOLE = 10 ** (-DIRECT_DB / 20);
/** 平均有多大聲（功率平均開根號） */
export const meanAmp = (mix: Mix = ALL): number => Math.sqrt(PATHS.reduce((sum, p, i) => sum + (p.amp * mix[i]) ** 2, 0));

/** 兩條路造成的條紋隔多遠，公尺；正好反向時是半個波長，越同方向越疏 */
export function stripeGap(a: Path, b: Path, mhz = BAND.start): number {
  return wavelengthM(mhz) / Math.hypot(a.x - b.x, a.y - b.y);
}

// ───────── 這一站的題目 ─────────

/** 一開始站的地方：一個很深的洞的正中間 */
export const PIT: Spot = { x: -0.15, y: -0.31 };
/** 兩面旗子 */
export const FLAGS: { from: Spot; to: Spot } = { from: { x: -0.48, y: -0.52 }, to: { x: 0.5, y: 0.1 } };
/** 回到黃旗時身體往哪邊側，兩支天線才會跨在路的兩邊 */
export const READY = -0.2;
/** 洞裡走超過這麼長就斷了，公尺 */
export const SLIP = 0.012;
/** 兩支天線隔半個波長 */
export const PAIR = WAVE / 2;

/** 天線尖端到身體中心，公尺 */
export const REACH = 0.47;
/** 身體像被手拖著走，再慢慢轉回面向北邊，才不會一直擋住前面。turn 是身體在尖端的哪個方向，0 是正南 */
export function lean(turn: number, from: Spot, to: Spot): number {
  const body = { x: from.x - Math.sin(turn) * REACH, y: from.y + Math.cos(turn) * REACH };
  const pulled = Math.atan2(to.x - body.x, body.y - to.y);
  return Math.max(-1.25, Math.min(1.25, pulled)) * (1 - Math.hypot(to.x - from.x, to.y - from.y) * 0.9);
}
/** 天線的尖端在哪。兩支的話左右手各一支，跟著身體轉 */
export function tips(p: Spot, turn: number, pair: boolean): Spot[] {
  if (!pair) return [p];
  const [dx, dy] = [(Math.cos(turn) * PAIR) / 2, (Math.sin(turn) * PAIR) / 2];
  return [{ x: p.x - dx, y: p.y - dy }, { x: p.x + dx, y: p.y + dy }];
}

/** 每支天線各聽到多大聲，best 是現在聽的那支（大聲的）。無線電、箭頭圖、手上的天線都看這一份，才不會各說各的 */
export function listen(amp: (x: number, y: number) => number, p: Spot, turn: number, pair: boolean): { at: Spot[]; amps: number[]; best: number } {
  const at = tips(p, turn, pair);
  const amps = at.map((t) => amp(t.x, t.y));
  return { at, amps, best: amps.indexOf(Math.max(...amps)) };
}

/** 走一段路，每 4 毫米聽一次。回傳第一個斷掉的地方；都沒斷回傳 null。carry 是上一段最後已經在洞裡走了多長 */
export function stroll(amp: (p: Spot) => number, from: Spot, to: Spot, carry = 0): { broke: Spot | null; carry: number } {
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const n = Math.max(1, Math.ceil(far / 0.004));
  for (let i = 1; i <= n; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n };
    carry = amp(p) < HOLE ? carry + far / n : 0;
    if (carry > SLIP) return { broke: p, carry };
  }
  return { broke: null, carry };
}

// ───────── 背面用的 ─────────

/** 以 kmh 往東走 seconds 秒，每一刻的振幅 */
export function ride(kmh: number, seconds: number, samples: number, mhz = BAND.start): Float32Array {
  const amp = createField(mhz);
  const metres = (kmh / 3.6) * seconds;
  return Float32Array.from({ length: samples }, (_, i) => amp((i / (samples - 1)) * metres, 0.2));
}

/** 這一趟掉進洞裡幾次 */
export function drops(trace: ArrayLike<number>): number {
  let n = 0;
  for (let i = 1; i < trace.length; i++) if (trace[i] < HOLE && trace[i - 1] >= HOLE) n++;
  return n;
}

/** 最大都卜勒頻移 v／λ，Hz */
export const dopplerHz = (kmh: number, mhz = BAND.start): number => kmh / 3.6 / wavelengthM(mhz);

/** 振幅的機率密度，平均功率是 1。k 是最強那條和其他全部加起來的功率比；0 就是 Rayleigh */
export function density(r: number, k = 0): number {
  const z = 2 * r * Math.sqrt(k * (1 + k));
  // I₀(z)·e^(−z)，數值積分；大的 z 才不會爆掉
  let sum = 0;
  for (let i = 0; i < 64; i++) sum += Math.exp(z * (Math.cos(((i + 0.5) / 64) * Math.PI) - 1));
  return 2 * (1 + k) * r * (sum / 64) * Math.exp(-k - (1 + k) * r * r + z);
}

/** 比平均小 db 以上的機會 */
export function chanceBelow(db: number, k = 0): number {
  const top = 10 ** (-db / 20);
  const n = 400;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += density(((i + 0.5) / n) * top, k);
  return (sum * top) / n;
}

/** 隨便站：在 60 公尺見方裡站很多點，看看各有多大聲（1 是平均） */
export function census(bins: number, max: number, mix: Mix = ALL): number[] {
  const side = 240;
  const amp = sheet(-30, -30, 60 / side, side, side, BAND.start, mix);
  const count = new Array<number>(bins).fill(0);
  const mean = meanAmp(mix);
  for (const a of amp) {
    const i = Math.floor((a / mean / max) * bins);
    if (i < bins) count[i]++;
  }
  return count.map((c) => (c / amp.length) * (bins / max));
}
