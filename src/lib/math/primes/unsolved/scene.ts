/** 告示牌後面的那條夜路：天空、地面、一盞從牌子後面探出來的燈、站在旁邊的人 */
import { backdrop, box, lamp, person, NIGHT, type G } from '../night';

export interface Place {
  w: number;
  h: number;
  /** 牌子的框，畫布座標 */
  board: { x: number; y: number; w: number; h: number };
}

/** 燈泡在牌子正上方多高。頁面上 .cone 的起點跟著它 */
const BULB = 34;

export function draw(g: G, { w, h, board }: Place) {
  const ground = h - 64;
  const wide = board.x > 84;
  backdrop(g, { w, h, u: 1.4, ground, step: 74, px: 0 });
  // 牌子的兩隻腳
  for (const at of [0.12, 0.88]) box(g, board.x + board.w * at - 9, board.y + board.h - 4, 18, ground - board.y - board.h + 10, '#5f4732');
  // 桿子一路藏在牌子後面，只露出頭
  const size = 1.5;
  const bulb = board.y - BULB;
  g.save();
  g.beginPath();
  g.rect(0, 0, w, board.y + 20);
  g.clip();
  lamp(g, board.x + board.w / 2, bulb + 164 * size, { size, spread: 120 });
  g.restore();
  g.globalAlpha = 0.22;
  g.beginPath();
  g.ellipse(board.x + board.w / 2, ground + 6, board.w * 0.56, 13, 0, 0, Math.PI * 2);
  g.fillStyle = NIGHT.yellow;
  g.fill();
  g.globalAlpha = 1;
  person(g, wide ? board.x / 2 - 4 : board.x + board.w * 0.5, ground + 8, { size: wide ? Math.min(2, board.x / 52) : 1.25 });
}
