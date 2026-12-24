/**
 * 組合這一課的版面，單位全是 px。長頸鹿會躺會站，要的是一塊正方形：
 * 紙又寬又高，章排在下面；手機和矮的視窗，章改到右邊站一排，正方形才不會被上下夾扁。
 */
import { clamp } from '@/lib/kit/juice';
import type { Pt } from '../../paper/pen';
import type { Op } from './composition';
import { sealWidth } from './stampDraw';

export interface Layout {
  /** 章在右邊站一排 */
  side: boolean;
  /** 沒被紙邊蓋住的寬 */
  width: number;
  /** 長頸鹿四周要留多少 */
  pad: { top: number; bottom: number; left: number; right: number };
  /** 長頸鹿的正中間（橫的） */
  cx: number;
  /** 木頭章畫多大，1 是 64 px 寬 */
  scale: number;
  /** 上面那排印：從哪裡到哪裡可以用，中線，印多大，隔多遠 */
  row: { from: number; to: number; y: number; seal: number; gap: number };
  /** 圖上那句紅字：從哪裡到哪裡可以寫、中線、字級 */
  say: { from: number; to: number; y: number; size: number };
  /** 現在這張矩陣：字級、右緣、中線 */
  matrix: { size: number; right: number; y: number };
  /** 架上第 n 顆章（一共 count 顆），橡皮底面的正中間 */
  slot(n: number, count: number): Pt;
}

/** 右邊那排章多寬、上面那排多高、最下面那排（換一隻、紅字、矩陣）多高 */
export const SIDE = { shelf: 74, top: 52, bottom: 52 };
/** 靜音鈕、「黏成一顆」、「換一隻」佔掉的寬 */
const MUTE = 58;
const GLUE = 104;
const FRESH = 88;
/** 架上最多四顆：轉、壓、翻、黏好的 */
const SLOTS = 4;

export function layout(w: number, h: number, covered = 0): Layout {
  const width = w - covered;
  if (w >= 620 && h >= 600) {
    const shelfY = h - 22;
    return {
      side: false,
      width,
      pad: { top: 128, bottom: 174, left: 24, right: 24 },
      cx: width / 2,
      scale: 1.12,
      row: { from: 64, to: width - 190, y: 56, seal: 58, gap: 10 },
      say: { from: width / 2 - 210, to: width / 2 + 210, y: shelfY - 132, size: 25 },
      matrix: { size: 25, right: width - 28, y: 82 },
      slot: (n, count) => [width / 2 + (n - (count - 1) / 2) * 98, shelfY],
    };
  }
  const right = width - SIDE.shelf;
  const [from, to] = [SIDE.top + 2, h - 10];
  const pitch = Math.min((to - from) / SLOTS, 104);
  const scale = Math.min(0.78, pitch / 102);
  return {
    side: true,
    width,
    pad: { top: SIDE.top, bottom: SIDE.bottom, left: 6, right: SIDE.shelf },
    cx: (6 + right) / 2,
    scale,
    row: { from: MUTE, to: width - GLUE, y: 27, seal: 42, gap: 7 },
    say: { from: FRESH, to: right - 4, y: h - 27, size: 18 },
    matrix: { size: 16, right: right - 8, y: h - 27 },
    slot: (n, count) => [width - SIDE.shelf / 2, (from + to) / 2 + (n - (count - 1) / 2) * pitch + 50 * scale],
  };
}

/** 上面那排：長頸鹿在最右邊，先蓋的貼著牠，後蓋的往左加。放不下就整排縮小，還是太小就換短的名字 */
export function sealRow({ row, cx }: Layout, ops: readonly Op[], k = 1) {
  const room = row.to - row.from;
  const units = (names: readonly string[]) => names.reduce((s, n) => s + sealWidth(n, 1), 1);
  const fit = (names: readonly string[], k: number) => Math.min(row.seal * k, (room - row.gap * k * names.length) / units(names));
  let names = ops.map((op) => op.name);
  // 照大的那排決定，紅的小排才會寫一樣的名字
  if (fit(names, 1) < 32) names = ops.map((op) => op.short ?? op.name);
  const size = fit(names, k);
  const gap = row.gap * k;
  const widths = names.map((n) => sealWidth(n, size));
  const whole = widths.reduce((s, w) => s + w + gap, size);
  // 對著長頸鹿的正中間，太長才往旁邊讓
  const middle = clamp(cx, row.from + whole / 2, row.to - whole / 2);
  let x = middle + whole / 2 - size;
  const xs = widths.map((w) => {
    x -= gap + w;
    return x + w / 2;
  });
  return { names, size, xs, icon: middle + whole / 2 - size / 2 };
}
