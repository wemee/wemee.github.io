/**
 * 第 1 站「登山記帳本」的規則：可以花多少、走多遠花多少、山收多少、背不背得動。
 *   const page = book(1.6, ['antenna']);      // 走到 1.6 公里、塞了大支天線的那一頁帳
 *   page.left                                  // 結餘 dB，負的就是聽不到
 * 可以花的（purse）是「最多能弱掉幾 dB 還聽得見」：喊多大聲（dBm）減掉耳朵的門檻（dBm），再加兩頭天線。
 * dBm 減 dBm 是比值，所以整本帳的單位都是 dB。電波公式全部來自 radio.ts。
 */
import { fsplDb, getRadioPreset, rangeKmForLoss, type RadioPreset } from '../radio';
import type { Coverage } from '../map/coverage';
import type { Spot } from '../map/terrain';

export type GearId = 'antenna' | 'amp' | 'lora';

export interface Gear {
  id: GearId;
  name: string;
  /** 重量是抓的：同類裝備常見的大小，不是哪一款的規格 */
  grams: number;
  /** 加多少 dB。LoRa 是換一台無線電，差在整組設定，不是加法 */
  gainDb: number;
}

export const GEAR: Gear[] = [
  { id: 'antenna', name: '大支天線', grams: 420, gainDb: 6 },
  { id: 'amp', name: '放大器和電池', grams: 650, gainDb: 6 },
  { id: 'lora', name: 'LoRa 小板子', grams: 80, gainDb: 0 },
];
/** 背包只剩一公斤的位子 */
export const LIMIT_G = 1000;
/** 第一座收費站。帳本從這裡開始算「遠一倍」 */
export const FIRST_KM = 0.1;

export const weightOf = (gear: readonly GearId[]): number => GEAR.filter((g) => gear.includes(g.id)).reduce((sum, g) => sum + g.grams, 0);
export const tooHeavy = (gear: readonly GearId[]): boolean => weightOf(gear) > LIMIT_G;

/** 沒帶 LoRa 就是用手機本來的 Wi-Fi 硬喊 */
export const radioOf = (gear: readonly GearId[]): RadioPreset => getRadioPreset(gear.includes('lora') ? 'lora-longfast' : 'wifi');
/** 裝備多給的 dB，交給 coverage()／link() 用 */
export const boostDb = (gear: readonly GearId[]): number => GEAR.filter((g) => gear.includes(g.id)).reduce((sum, g) => sum + g.gainDb, 0);

export interface Page {
  /** 喊出去的功率 dBm，和換算成幾毫瓦 */
  voiceDbm: number;
  milliwatts: number;
  /** 耳朵的門檻 dBm（負的） */
  earDbm: number;
  /** 兩頭天線增益，扣掉接頭和線 */
  antennaDb: number;
  /** 以上加起來：這趟最多能花幾 dB */
  purse: number;
  /** 頭 100 公尺 */
  first: number;
  /** 之後又遠了幾倍（2 的幾次方），和它一共花掉的 */
  doublings: number;
  tolls: number;
  /** 山收的；null 是帳本還不知道有山 */
  mountain: number | null;
  left: number;
  /** 沒有山的話，錢花光時走到幾公里 */
  reachKm: number;
}

export function book(distanceKm: number, gear: readonly GearId[], mountain: number | null = null): Page {
  const { budget: b, freqMHz } = radioOf(gear);
  const has = (id: GearId) => (gear.includes(id) ? GEAR.find((g) => g.id === id)!.gainDb : 0);
  const voiceDbm = b.txPowerDbm + has('amp');
  const antennaDb = b.txGainDbi - b.txLossDb + b.rxGainDbi - b.rxLossDb + has('antenna');
  const purse = voiceDbm - b.sensitivityDbm + antennaDb;
  const d = Math.max(FIRST_KM, distanceKm);
  const first = fsplDb(FIRST_KM, freqMHz);
  const tolls = fsplDb(d, freqMHz) - first;
  return {
    voiceDbm,
    milliwatts: 10 ** (voiceDbm / 10),
    earDbm: b.sensitivityDbm,
    antennaDb,
    purse,
    first,
    doublings: Math.log2(d / FIRST_KM),
    tolls,
    mountain,
    left: purse - first - tolls - (mountain ?? 0),
    reachKm: rangeKmForLoss(purse, freqMHz),
  };
}

/**
 * 帳本上寫的整數。先把每一筆四捨五入再相減，讀的人自己加也對得起來；
 * 剛好在 0 附近、整數會說反的時候，結餘才寫到小數。
 */
export function written(p: Page): { purse: number; first: number; tolls: number; mountain: number | null; left: string } {
  const [purse, first, tolls] = [p.purse, p.first, p.tolls].map(Math.round);
  const mountain = p.mountain === null ? null : Math.round(p.mountain);
  const left = purse - first - tolls - (mountain ?? 0);
  const honest = left !== 0 && left > 0 === p.left >= 0;
  return { purse, first, tolls, mountain, left: (honest ? String(left) : p.left.toFixed(1)).replace('-', '−') };
}

/** 帳本世界的收訊範圍：沒有山，每個方向都一樣，畫出來就是正圓。形狀和 coverage() 相同，drawWaves 直接吃 */
export function flatField(from: Spot, gear: readonly GearId[], { rays = 360, step = 0.06, reach = 12 } = {}): Coverage {
  const { purse } = book(1, gear);
  const { freqMHz } = radioOf(gear);
  const rings = Math.ceil(reach / step);
  const ring = Float32Array.from({ length: rings }, (_, r) => purse - fsplDb((r + 1) * step, freqMHz));
  const margin = new Float32Array(rays * rings);
  for (let a = 0; a < rays; a++) margin.set(ring, a * rings);
  return { ...from, rays, rings, step, margin, at: (p) => purse - fsplDb(Math.hypot(p.x - from.x, p.y - from.y), freqMHz) };
}

/** 踩過的收費站在哪些距離：100、200、400…… */
export const TOLLS_KM = Array.from({ length: 8 }, (_, k) => FIRST_KM * 2 ** k);

/** 100 公尺、1.6 公里 */
export const distanceText = (km: number): string => (km < 0.995 ? `${Math.round(km * 100) * 10} 公尺` : `${km.toFixed(1)} 公里`);

/**
 * 帳上還剩 47，看起來很多，其實很好花。這幾筆都是抓個量級的假設值，
 * 真的遇到時每一次都不一樣，頁面上要這樣寫，不要寫成定律。
 */
export const SURPRISES = [
  { id: 'pack', name: '無線電塞在背包最底下', db: 10 },
  { id: 'lying', name: '天線橫躺，對方的站著', db: 15 },
  { id: 'body', name: '你的身體剛好擋在中間', db: 10 },
  { id: 'trees', name: '對方站在一片濕的樹林裡', db: 15 },
] as const;
