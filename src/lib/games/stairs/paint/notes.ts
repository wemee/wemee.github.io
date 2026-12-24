/** 牆上的字放在哪：每層的告示、踏板的黃紙條、「好險」那種大字。只算位置不畫圖，才能掃幾千個門牌測有沒有互相蓋到 */
import { DEBUT, GAP, STOREY, boardX, boardY, type Board, type BoardKind, type Building } from '../building';
import { paperSize } from './props';
import type { WallNote } from './types';

/** x、y 是左上角 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const HINTS: Record<Exclude<BoardKind, 'step' | 'lift'>, string[]> = {
  box: ['紙箱會扁', '別站太久'],
  bed: ['床墊回收', '還很彈'],
  cactus: ['仙人掌', '會痛'],
  treadmill: ['跑步機', '免費自取'],
};
export const HINT_SIZE = 14;
/** 車位會跑，紙條貼牆上會被鐵鍊劃過去，所以吊在板子下面跟著走 */
export const LIFT_HINT = '車位自己會動';
export const PLATE = { w: 104, h: 22, below: 16 };

export const SIGN_SIZE = 19;
/** 樓層字漆在每一層的左上角 */
const LABEL: Rect = { x: 8, y: 2, w: 92, h: 40 };

const THICK: Record<BoardKind, number> = { step: 16, bed: 23, box: 28, cactus: 22, treadmill: 18, lift: 15 };

export const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** 踏板在畫面上佔的地方。仙人掌的刺比踏板高 */
export function boardRect(board: Board, t: number): Rect {
  const spikes = board.kind === 'cactus' ? 26 : 2;
  return { x: boardX(board, t) - 2, y: board.y - spikes, w: board.width + 4, h: THICK[board.kind] + spikes };
}

/** 畫出來的人佔的地方，連垃圾袋 */
const bodyRect = (who: { x: number; y: number }): Rect => ({ x: who.x - 24, y: who.y - 62, w: 48, h: 64 });

/** 在這個高度找一個 x（中心）：最不能蓋到人，再來是 avoid，都沒事才靠近 near */
export function clearX(near: number, y: number, w: number, h: number, avoid: Rect[], who?: { x: number; y: number }): number {
  let best = near;
  let least = Infinity;
  for (let x = w / 2 + 8; x <= 392 - w / 2; x += 2) {
    const spot = { x: x - w / 2, y, w, h };
    const cost = avoid.reduce((sum, r) => sum + overlap(spot, r), 0) * 10 + (who ? overlap(spot, bodyRect(who)) * 200 : 0) + Math.abs(x - near);
    if (cost < least) [best, least] = [x, cost];
  }
  return best;
}

/** 告示佔的地方。y 從這一層的頂算起 */
export function noteRect(note: WallNote, narrow = false): Rect {
  const at = (narrow && note.narrow) || note;
  const { w, h } = note.sign ? { w: [...note.lines[0]].length * SIGN_SIZE + 34, h: 34 } : paperSize(note.lines, 13);
  return { x: at.x - w / 2, y: at.y, w, h };
}

/** 新踏板旁邊的黃紙條。貼在它和上一塊之間的空隙，左右挪到不碰樓層字、也不碰刺的地方 */
export function hintRect(building: Building, kind: keyof typeof HINTS): Rect {
  const row = DEBUT[kind];
  const { w, h } = paperSize(HINTS[kind], HINT_SIZE);
  const y = boardY(row) - 4 - h;
  const main = building.row(row)[0];
  const storey = Math.floor(boardY(row) / STOREY) * STOREY;
  const avoid = [...building.row(row).map((b) => boardRect(b, 0)), { ...LABEL, y: storey + LABEL.y }];
  return { x: clearX(main.x + main.width / 2, y, w, h, avoid) - w / 2, y, w, h };
}

/** 吊在車位下面的牌子 */
export const plateRect = (board: Board, t: number): Rect => ({
  x: boardX(board, t) + board.width / 2 - PLATE.w / 2,
  y: board.y + PLATE.below,
  w: PLATE.w,
  h: PLATE.h,
});

/** 第 row 塊和下一塊中間那條空隙的正中央。再厚的踏板、再高的刺都碰不到這附近 */
export const between = (row: number): number => boardY(row) + 56;

/** 從 y 那條空隙往下找一條沒被占走的：taken 是已經寫了大字的，貼著黃紙條的也不寫 */
export function freeGap(y: number, taken: number[]): number {
  const hints = (Object.keys(HINTS) as (keyof typeof HINTS)[]).map((kind) => between(DEBUT[kind] - 1));
  while ([...taken, ...hints].some((other) => Math.abs(other - y) < 40)) y += GAP;
  return y;
}

/** 大字寫在牆上：避開人和附近的踏板 */
export function shoutX(building: Building, t: number, who: { x: number; y: number }, y: number, w: number, h: number): number {
  const row = Math.floor((y - boardY(0)) / 84);
  const boards = [row, row + 1].filter((n) => n >= 0).flatMap((n) => building.row(n)).map((b) => boardRect(b, t));
  return clearX(200, y - h / 2, w, h, boards, who);
}
