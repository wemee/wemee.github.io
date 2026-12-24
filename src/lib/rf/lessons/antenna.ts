/**
 * 第 3 站「天線」的規則：一排天線、每根晚一點點、總功率固定。沒有畫面，測試和 check:rf 直接用。
 *
 * 天線沿著稜線由西往東排，正前方朝南。角度 θ 從正南往東量，u = sinθ。
 *   場型  AF(u) = Σ wₙ e^{ j k xₙ (u − u₀) }          每根晚 xₙ·u₀／c 秒，整排就朝 u₀ 對齊
 *   增益  G(u)  = |AF(u)|² ÷ 整個球面的平均            總功率不變，這裡變亮，別處一定變暗
 * 天線當成全向的點，也沒算靠太近會互相影響（互耦）。
 */
import { PLACES } from '../map/places';
import { bearingDeg, link, LORA_MHZ } from '../map/sight';
import type { Spot } from '../map/terrain';
import { SPEED_OF_LIGHT, wavelengthM } from '../radio';

export interface Row {
  /** 幾根 */
  n: number;
  /** 間距，幾個波長 */
  gap: number;
  /** 往哪個方向對齊，度，正南 0、往東為正 */
  aim: number;
  /** 兩邊的小聲一點（漢明窗） */
  soft: boolean;
}

const RAD = Math.PI / 180;
export const LAMBDA = wavelengthM(LORA_MHZ);

/** 方位角（正北 0、順時針）↔ 離正南幾度（往東為正） */
export const toBearing = (aim: number): number => 180 - aim;
export const toAim = (bearing: number): number => 180 - bearing;
export const sinOf = (aim: number): number => Math.sin(aim * RAD);

/** 每根喊多大聲（振幅） */
export function weights({ n, soft }: Row): number[] {
  return Array.from({ length: n }, (_, i) => (soft && n > 1 ? 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1)) : 1));
}

/** 每根的位置，幾個波長，中間是 0、往東為正 */
export const seats = ({ n, gap }: Row): number[] => Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * gap);

/** 隔壁那根要晚幾奈秒才會朝 aim 走 */
export const delayNs = ({ gap, aim }: Row): number => ((gap * LAMBDA * sinOf(aim)) / SPEED_OF_LIGHT) * 1e9;
/** 反過來：晚這麼多會朝哪裡 */
export const aimOfDelay = (ns: number, gap: number): number => Math.asin(Math.max(-1, Math.min(1, (ns * SPEED_OF_LIGHT) / 1e9 / (gap * LAMBDA)))) / RAD;

/** 各方向的振幅，1 是「同樣的電，一根天線往四面八方喊」 */
export function pattern(row: Row): (u: number) => number {
  const w = weights(row);
  const x = seats(row).map((s) => s * 2 * Math.PI);
  const u0 = sinOf(row.aim);
  // 球面平均有封閉解：兩兩之間是 sinc，不用積分
  let power = 0;
  for (let i = 0; i < row.n; i++) {
    for (let j = 0; j < row.n; j++) {
      const z = x[i] - x[j];
      power += w[i] * w[j] * Math.cos(z * u0) * (z ? Math.sin(z) / z : 1);
    }
  }
  const scale = 1 / Math.sqrt(power);
  return (u) => {
    let re = 0;
    let im = 0;
    for (let i = 0; i < row.n; i++) {
      re += w[i] * Math.cos(x[i] * (u - u0));
      im += w[i] * Math.sin(x[i] * (u - u0));
    }
    return Math.hypot(re, im) * scale;
  };
}

const db = (amplitude: number) => 20 * Math.log10(Math.max(1e-5, amplitude));

/** 往某個方位多幾 dB（和一根全向天線比，總功率一樣） */
export const gainDb = (row: Row, bearing: number): number => db(pattern(row)(sinOf(toAim(bearing))));

/** 量主瓣和旁瓣：最亮的方向、剩一半功率的寬度、第二亮的有多亮、和主瓣一樣亮的有幾條 */
export function measure(row: Row): { peakDb: number; widthDeg: number | null; sideDb: number | null; beams: number } {
  const at = pattern(row);
  const step = 0.05;
  const list = Array.from({ length: Math.round(180 / step) + 1 }, (_, i) => at(sinOf(-90 + i * step)));
  const deg = (i: number) => -90 + i * step;
  const main = Math.round((row.aim + 90) / step);
  const peak = list[main];
  const edge = (way: 1 | -1, stop: (i: number) => boolean): number | null => {
    for (let i = main; i >= 0 && i < list.length; i += way) if (stop(i)) return i;
    return null;
  };
  // 掉到一半功率的地方落在兩格中間，要內插，不然寬度會多出 0.1 度
  const half = [-1, 1].map((way) => {
    const i = edge(way as 1 | -1, (j) => list[j] <= peak * Math.SQRT1_2);
    return i === null ? null : i - way * ((peak * Math.SQRT1_2 - list[i]) / (list[i - way] - list[i]));
  });
  /** 從主瓣往外走，走到不再變暗的地方就是第一條暗縫 */
  const dip = [-1, 1].map((way) => edge(way as 1 | -1, (i) => list[i + way] !== undefined && list[i + way] > list[i]));
  let side = 0;
  let beams = 1;
  for (let i = 0; i < list.length; i++) {
    if ((dip[0] === null || i > dip[0]) && (dip[1] === null || i < dip[1])) continue;
    side = Math.max(side, list[i]);
    if (list[i] > peak * 0.995 && !(list[i - 1] > list[i]) && !(list[i + 1] >= list[i])) beams++;
  }
  return {
    peakDb: db(peak),
    widthDeg: half[0] === null || half[1] === null ? null : deg(half[1]) - deg(half[0]),
    sideDb: side ? db(side / peak) : null,
    beams,
  };
}

/** 另一條一樣亮的路（柵瓣）往哪邊；沒有就是 null */
export function ghost({ gap, aim, n }: Row): number | null {
  if (n < 2) return null;
  const u0 = sinOf(aim);
  // 相鄰兩根差一整圈，看起來和沒差一樣
  const u = u0 - Math.sign(u0 || 1) / gap;
  return Math.abs(u) <= 1 ? Math.asin(u) / RAD : null;
}

// ───────── 這一站的題目 ─────────

/** 電快沒了，發射功率只剩百分之一 */
export const SAVE_DB = 20;
/** 假設值：人在鐵皮山屋裡，屋頂吃掉的 */
export const ROOF_DB = 30;
/** 假設值：帳篷裡的人，聲音要小到「一根天線直接喊」的十分之一才睡得著 */
export const HUSH_DB = -10;

/** 鞍部下面那塊平地，海拔兩千四，從稜線看得一清二楚 */
export const TENT: Spot = { x: 6.65, y: 2.4 };
export const HUT_BEARING = bearingDeg(PLACES.you, PLACES.hut);
export const TENT_BEARING = bearingDeg(PLACES.you, TENT);

export const START: Row = { n: 8, gap: 0.5, aim: 0, soft: false };
export const COUNTS = [1, 2, 4, 6, 8, 12];
export const GAP = { min: 0.25, max: 1.2 };
/** 亮路最多轉到這裡，再過去整排天線都側著，不成一束 */
export const AIM_MAX = 75;

/** 一根天線直接喊，山屋裡剩幾 dB：負的，聽不到 */
export const BARE_DB = link(PLACES.you, PLACES.hut).marginDb - SAVE_DB - ROOF_DB;

export interface Verdict {
  /** 山屋剩幾 dB；0 以上聽得到 */
  hutDb: number;
  /** 帳篷聽到的，和一根天線直接喊比 */
  tentDb: number;
  heard: boolean;
  hushed: boolean;
}

export function judge(row: Row): Verdict {
  const hutDb = BARE_DB + gainDb(row, HUT_BEARING);
  const tentDb = gainDb(row, TENT_BEARING);
  return { hutDb, tentDb, heard: hutDb >= 0, hushed: tentDb <= HUSH_DB };
}

/** 對準山屋時是離正南幾度 */
export const HUT_AIM = toAim(HUT_BEARING);
/** 要怎麼做山屋才聽得到。對準了還是不夠大聲，就不是方向的問題，要多插幾根 */
export function advise(row: Row): 'heard' | 'right' | 'left' | 'more' {
  if (judge(row).heard) return 'heard';
  if (!judge({ ...row, aim: HUT_AIM }).heard) return 'more';
  return row.aim < HUT_AIM ? 'right' : 'left';
}

export type Trick = 'turn' | 'count' | 'gap' | 'soft';
export const TRICKS: Record<Trick, string> = { turn: '把亮路轉歪一點點', count: '換幾根天線', gap: '改天線的間距', soft: '讓兩邊小聲一點' };

/** 這次是靠哪一招兩邊都顧到的 */
export function trickOf(row: Row): Trick {
  if (row.soft) return 'soft';
  if (Math.abs(row.gap - START.gap) > 0.02) return 'gap';
  return row.n === START.n ? 'turn' : 'count';
}
