/**
 * 八堂共用的那塊平面。底色是一顆一顆網點印出來的：每一顆都真的去問過模型一次，
 * 顏色是它的答案，大小是它的把握。換模型就是重印，從 origin 往外掃開。
 */
import { clamp, ease } from '@/lib/kit';
import { INK, type RGB } from '../colors';
import { dot, type Box, type Ctx } from '../plot';

/** 三個專色。網點用深的，點用淺的，形狀也不同，分不清顏色的人看得懂 */
export const HUE: RGB[] = [
  [92, 98, 214],
  [30, 160, 150],
  [226, 106, 48],
];
/** dim 越大越暗，1 是同色的影子（不是灰掉）；負的是更亮 */
export const css = (rgb: readonly number[], dim = 0): string => `rgb(${rgb.map((v) => Math.round(v * (1 - dim * 0.78))).join()})`;
/** 放得下左右兩欄（圖＋大數字）就用桌機的排法 */
export const wide = (w: number): boolean => w >= 620;
export const TINT = ['#c3c6ff', '#a5f0e5', '#ffc7a3'];
/** 寫字用，在底色上都過 4.5:1 */
export const WORD = [INK.violet, INK.cyan, INK.orange];
const SHAPE = ['o', '^', 's'] as const;

/** 一筆資料。ring 是外面那圈，把它跟網點隔開 */
export function mark(ctx: Ctx, x: number, y: number, r: number, k: number, ring: string | null = INK.well, fill = TINT[k]) {
  if (ring) dot(ctx, x, y, r + 1.8, SHAPE[k], ring);
  dot(ctx, x, y, r, SHAPE[k], fill);
}

/** 資料 → 畫布，沒有軸線的那種：整塊都是平面 */
export interface Plane {
  box: Box;
  px(x: number): number;
  py(y: number): number;
  at(p: { x: number; y: number }): { x: number; y: number };
}
export function plane(box: Box, [x0, x1]: readonly [number, number], [y0, y1]: readonly [number, number]): Plane {
  const [bx, by, bw, bh] = box;
  return {
    box,
    px: (x) => bx + ((x - x0) / (x1 - x0)) * bw,
    py: (y) => by + bh - ((y - y0) / (y1 - y0)) * bh,
    at: (p) => ({ x: x0 + ((p.x - bx) / bw) * (x1 - x0), y: y0 + ((by + bh - p.y) / bh) * (y1 - y0) }),
  };
}

export interface Screen {
  /** 框或網點大小變了就重排，回傳 true 代表要重印 */
  fit(box: Box, pitch: number): boolean;
  /** 每一顆問一次。ask 收畫布座標，回傳 [第幾類, 多有把握 0～1] */
  print(ask: (x: number, y: number) => readonly [number, number], origin?: { x: number; y: number } | null): void;
  /** 回傳 false 代表印完了 */
  step(dt: number): boolean;
  draw(ctx: Ctx, dim?: number): void;
}

const SPREAD = 1500; // 重印往外掃的速度，px／秒
const TURN = 0.26; // 一顆網點換色要幾秒

export function createScreen(): Screen {
  let key = '';
  let pitch = 8;
  let n = 0;
  let xs = new Float32Array(0);
  let ys = xs;
  let wait = xs;
  /** 舊的與新的：第幾類、半徑 */
  let was = { k: new Uint8Array(0), r: xs };
  let now = was;
  let t = 0;
  let end = 0;

  /** 第 i 顆現在長怎樣：換類別的先縮到沒有再長出來 */
  const look = (i: number): [number, number] => {
    const p = clamp((t - wait[i]) / TURN, 0, 1);
    if (was.k[i] === now.k[i]) return [now.k[i], was.r[i] + (now.r[i] - was.r[i]) * ease.outCubic(p)];
    return p < 0.4 ? [was.k[i], was.r[i] * (1 - p / 0.4)] : [now.k[i], now.r[i] * ease.outCubic((p - 0.4) / 0.6)];
  };

  return {
    fit(box, size) {
      const next = [...box, size].map(Math.round).join();
      if (next === key) return false;
      key = next;
      pitch = size;
      const [bx, by, bw, bh] = box;
      const px: number[] = [];
      const py: number[] = [];
      const rise = size * 0.866; // 蜂巢排列，斜著看才不會有一條一條的縫
      const rows = Math.floor((bh - size * 0.4) / rise);
      for (let r = 0; r < rows; r++) {
        for (let x = bx + size * (r % 2 ? 1 : 0.5); x <= bx + bw - size * 0.45; x += size) (px.push(x), py.push(by + (bh - (rows - 1) * rise) / 2 + r * rise));
      }
      n = px.length;
      xs = Float32Array.from(px);
      ys = Float32Array.from(py);
      wait = new Float32Array(n);
      was = now = { k: new Uint8Array(n), r: new Float32Array(n) };
      t = end = 0;
      return true;
    },
    print(ask, origin = null) {
      const next = { k: new Uint8Array(n), r: new Float32Array(n) };
      // 印到一半又改了：從現在的樣子接著印
      const mid = { k: new Uint8Array(n), r: new Float32Array(n) };
      const start = new Float32Array(n);
      end = 0;
      for (let i = 0; i < n; i++) {
        const [k, sure] = ask(xs[i], ys[i]);
        next.k[i] = k;
        // 剛好一半把握是小點，完全確定就幾乎填滿
        next.r[i] = pitch * (0.16 + 0.37 * clamp((sure - 1 / 3) * 1.5, 0, 1));
        [mid.k[i], mid.r[i]] = look(i);
        if (origin && (mid.k[i] !== k || Math.abs(mid.r[i] - next.r[i]) > 0.05)) {
          start[i] = Math.hypot(xs[i] - origin.x, ys[i] - origin.y) / SPREAD;
          end = Math.max(end, start[i] + TURN);
        }
      }
      was = origin ? mid : next;
      now = next;
      wait = start;
      t = 0;
    },
    step(dt) {
      if (t >= end) return false;
      t += dt;
      return true;
    },
    draw(ctx, dim = 0) {
      const now = Array.from({ length: n }, (_, i) => look(i));
      HUE.forEach((hue, k) => {
        ctx.fillStyle = css(hue, dim);
        ctx.beginPath();
        now.forEach(([kind, r], i) => {
          if (kind !== k || r < 0.2) return;
          ctx.moveTo(xs[i] + r, ys[i]);
          ctx.arc(xs[i], ys[i], r, 0, 7);
        });
        ctx.fill();
      });
    },
  };
}

/**
 * 沒人碰時自己示範的那根假手指，往右拖會跑到手機螢幕外面，整頁就被撐寬（02 會變成 481px）。
 * 該擋的地方是共用的 live/mount.ts，那邊修好就可以拿掉這個。
 */
export function keepIn({ el }: { el: HTMLElement }) {
  const cell = el.closest<HTMLElement>('.cell');
  if (cell) cell.style.overflowX = 'clip';
}

/** 可以拖的把手：黃的，全站只有能動的東西是這個顏色 */
export function grip(ctx: Ctx, x: number, y: number, r = 11, hot = false) {
  ctx.save();
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK.well;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.stroke();
  ctx.lineWidth = hot ? 4.5 : 3;
  ctx.strokeStyle = INK.touch;
  ctx.stroke();
  ctx.restore();
}
