/** 戲單：暖場六幕、每天一齣的今日戲碼、一直演到燈籠熄光的連本戲 */
import { createRng, taipeiDate } from '@/lib/kit/rng';
import { createStore } from '@/lib/kit/store';
import { CARDS, type Card, type Scene } from './core';
import { TOUR, mirror, unpack } from './generator';
import { DAILY, TOUR_POOL } from './pool';
import { numeral, playName } from './words';

export type Mode = 'warm' | 'daily' | 'tour';

export interface Episode {
  mode: Mode;
  /** 第幾幕，從 1 開始；今日戲碼是 0 */
  n: number;
  title: string;
  /** 匾額上面那行小字 */
  label: string;
  scene: Scene;
  /** 還沒動手時的提示，一句話 */
  coach: string;
  /** 推完、可以敲鑼時的提示 */
  ready?: string;
}

// ── 暖場 ──

interface Warmup {
  code: string;
  title: string;
  coach: string;
  ready?: string;
}
/** 一幕只教一件事。每一幕都在測試裡重新求解過 */
export const WARMUPS: readonly Warmup[] = [
  { code: '1ebd1ff2...', title: '代打', coach: '他要劈你站的這格。把鞭炮推過來替你挨刀。', ready: '好了，敲鑼。看他劈誰。' },
  { code: '1frc1ba3...', title: '煞不住', coach: '鐵頭陀衝起來煞不住。給他找個伴。', ready: '敲鑼，讓他衝。' },
  { code: '2fb23dr0f02...', title: '台邊', coach: '台邊沒有欄杆，後面那道才是牆。', ready: '摔下去一個，剩下的自己會解決。' },
  { code: '0grf1bd2...t', title: '回頭', coach: '這幕推不動，不過你可以拍拍他，叫他轉身。', ready: '他面向哪，就衝哪。敲鑼。' },
  { code: '1ep82f02bd1..j.', title: '送客', coach: '白眉仙不打人，只推人。推去哪就看你了。', ready: '敲鑼，看他送誰出門。' },
  { code: '1gbm0df0r32...', title: '順序', coach: '一演完才輪到二，二演完才輪到三。', ready: '先倒的就不用演了。敲鑼。' },
];

export function warmup(n: number): Episode {
  const w = WARMUPS[n - 1];
  return { mode: 'warm', n, title: w.title, label: `暖場　第${numeral(n)}幕`, scene: unpack(w.code), coach: w.coach, ready: w.ready };
}

// ── 今日戲碼 ──

const DAY = 86_400_000;
/** 每 56 週庫存輪完一圈，下一圈左右相反再演一次 */
export function daily(date = taipeiDate()): Episode {
  const time = Date.parse(`${date}T00:00:00Z`);
  const dow = new Date(time).getUTCDay();
  const list = DAILY[dow].split(' ');
  const week = Math.floor((time - Date.UTC(2026, 0, 4)) / DAY / 7);
  const i = ((week % list.length) + list.length) % list.length;
  const scene = unpack(list[i]);
  const flipped = Math.floor(week / list.length) % 2 !== 0;
  const [, m, d] = date.split('-').map(Number);
  return {
    mode: 'daily', n: 0, label: `今日戲碼　${m}月${d}日`,
    title: playName(date, scene),
    scene: flipped ? mirror(scene) : scene,
    coach: ['今天的人最多，慢慢來。', '星期一，手下留情。', '今天要推兩下。', '他們彼此都有仇，幫他們碰面。', '今天多帶了一招。', '四個人不夠，今天五個。', '五個人，外加一招。'][dow],
  };
}

// ── 連本戲 ──

/** 同一趟裡每一幕都不一樣；演到最後一檔就一直洗牌輪下去 */
export function tour(seed: number, n: number): Episode {
  const band = TOUR.findLastIndex((t) => t.from <= n);
  const { from } = TOUR[band];
  const list = TOUR_POOL[band].split(' ');
  const nth = n - from;
  let pick: string;
  if (band < TOUR.length - 1) {
    // 庫存由淺入深排好了，切成跟這一檔幕數一樣多段，每段抽一齣
    const size = list.length / (TOUR[band + 1].from - from);
    pick = createRng(`${seed}:${n}`).pick(list.slice(Math.floor(nth * size), Math.floor((nth + 1) * size)));
  } else {
    const round = Math.floor(nth / list.length);
    pick = createRng(`${seed}:round${round}`).shuffle([...list])[nth % list.length];
  }
  const scene = unpack(pick);
  const flipped = createRng(`${seed}:${n}:flip`).chance(0.5);
  return {
    mode: 'tour', n, label: `連本戲　第${numeral(n)}幕`,
    title: playName(`${seed}:${n}`, scene),
    scene: flipped ? mirror(scene) : scene,
    coach: n === 1 ? '這次是正式的。燈籠熄光就散場。' : '',
  };
}

export const LAMPS_START = 4;
export const LAMPS_MAX = 5;
export const TRUNK = 4;

export interface Run {
  seed: number;
  n: number;
  lamps: number;
  /** 戲箱裡的招，用掉就沒了 */
  cards: Card[];
  /** 剛演完、還沒選獎賞 */
  reward?: boolean;
}
export const newRun = (seed: number): Run => ({ seed, n: 1, lamps: LAMPS_START, cards: [] });

/** 演完一幕可以挑的：兩張招 */
export const offers = (run: Run): Card[] => createRng(`${run.seed}:${run.n}:offer`).shuffle([...CARDS]).slice(0, 2);

// ── 紀錄 ──

export interface DailyLog {
  date: string;
  ng: number;
  hints: number;
  won: boolean;
}
export interface Save {
  /** 暖場演完幾幕 */
  warm: number;
  daily: DailyLog | null;
  /** 今日戲碼總共演完幾天、連續幾天 */
  days: number;
  streak: number;
  lastWon: string;
  run: Run | null;
  best: number;
}
const FRESH: Save = { warm: 0, daily: null, days: 0, streak: 0, lastWon: '', run: null, best: 0 };
export const store = createStore<Save>({ key: 'wemee:tactics', version: 1, fallback: FRESH, migrate: () => FRESH });

/** 舊版（2026 年 5 月那版）打到第幾層。規則不同，只拿來展示，不併進新紀錄 */
export function oldBest(): number {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem('wemee.tactics.bestDepth')) || 0));
  } catch {
    return 0;
  }
}

/** 昨天和今天都沒演完，連續就斷了。存檔裡的數字要到下次演完才會重算 */
export const streakOn = (save: Save, date: string): number => (save.lastWon === date || save.lastWon === previousDay(date) ? save.streak : 0);

const previousDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - DAY).toISOString().slice(0, 10);
export function winDaily(save: Save, date: string): Save {
  if (save.lastWon === date) return save;
  return { ...save, days: save.days + 1, streak: save.lastWon === previousDay(date) ? save.streak + 1 : 1, lastWon: date };
}
