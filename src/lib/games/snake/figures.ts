/** 摺線下面那兩張圖：會走迴路的電腦在想什麼、練出來的模型看到什麼 */
import { createRng } from '@/lib/kit/rng';
import { Board, SIZE, dirBetween } from './board';
import { drawChalk, drawSnake, makeSkin, pointAt, type Look, type Pose } from './body';
import { Net, drawEyes } from './eyes';
import { layer, makeFloor, put, type Layout } from './floor';
import { drawFruit } from './fruit';
import { randomLoop } from './pilot';

const CALM: Look = { gape: 0, tongue: 1, blink: 0, dizzy: false };

function scene(length: number, seed: number) {
  const rng = createRng(seed);
  const loop = randomLoop(rng);
  const board = new Board(rng, loop.slice(0, length).reverse());
  // 往前半步，頭尾都在格子中間，轉彎才順
  const pose: Pose = { board, d: board.at + 0.45, intent: dirBetween(board.head, loop[length]), bend: 1 };
  return { loop, board, pose };
}

function boardOf(size: number, dpr: number) {
  const cell = Math.floor((size / (SIZE + 0.72)) * dpr) / dpr;
  const at = (size - cell * SIZE) / 2;
  const layout: Layout = { width: size, height: size, x: at, y: at, cell, ring: cell * 0.36, bars: [], panels: [] };
  return { layout, floor: makeFloor(layout, dpr) };
}

/** 整圈迴路用粉筆畫出來，蛇壓在其中一段上 */
export function loopFigure(size: number, dpr: number): HTMLCanvasElement {
  const { layout, floor } = boardOf(size, dpr);
  const { loop, board, pose } = scene(34, 21);
  const out = layer(size, size, dpr);
  const { ctx } = out;
  put(ctx, floor);
  ctx.fillStyle = 'rgba(36,20,16,.42)';
  ctx.fillRect(layout.x, layout.y, layout.cell * SIZE, layout.cell * SIZE);
  ctx.translate(layout.x, layout.y);
  ctx.scale(layout.cell, layout.cell);
  // 迴路最後要接回尾巴，所以多畫到蛇身的起點
  drawChalk(ctx, pose, [...loop.slice(34), loop[0]], 1);
  ctx.save();
  ctx.translate((board.food % SIZE) + 0.5, Math.floor(board.food / SIZE) + 0.5);
  drawFruit(ctx, 0, 1.06, 0);
  ctx.restore();
  drawSnake(ctx, pose, [], CALM, makeSkin(layout.cell, dpr));
  return out.canvas;
}

/** 同一種局面，只留下模型真的收到的 28 個數字 */
export function eyesFigure(size: number, dpr: number): HTMLCanvasElement {
  const { layout, floor } = boardOf(size, dpr);
  const { board, pose } = scene(26, 6);
  const net = new Net();
  net.look(board);
  const head = pointAt(pose, pose.d);
  const out = layer(size, size, dpr);
  const { ctx } = out;
  put(ctx, floor);
  ctx.fillStyle = 'rgba(11,10,17,.955)';
  ctx.fillRect(0, 0, size, size);
  ctx.translate(layout.x, layout.y);
  ctx.scale(layout.cell, layout.cell);
  ctx.beginPath();
  ctx.rect(-0.2, -0.2, SIZE + 0.4, SIZE + 0.4);
  ctx.clip();
  drawEyes(ctx, net.seen, board.head, head.x, head.y, 0.3);
  ctx.beginPath();
  ctx.arc(head.x, head.y, 0.66, 0, Math.PI * 2);
  ctx.clip();
  drawSnake(ctx, pose, [], CALM);
  return out.canvas;
}
