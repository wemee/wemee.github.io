/** 錯題本存成一張圖：一塊黑板、十格，上緣是十個數字，錯得最肯定的那個還在喊 */
import { count, ORDER, unpack, type Book } from '@/lib/digits/book';
import { percent, shout, truth } from '@/lib/digits/words';
import { drawBoard } from './_board';
import { CHALK, drawSight, drawTiny, type Grain, type Make } from './_chalk';
import { centerOf, createCrew, drawMember, INK } from './_crew';

const W = 1080;
const H = 1350;
const RED = '#ff8f7d';

export function drawPoster(ctx: CanvasRenderingContext2D, book: Book, hand: string, make: Make, grains: Grain) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  const board = { x: 44, y: 268, w: W - 88, h: H - 268 - 60 };
  const frame = 24;
  const ledge = 62;
  drawBoard(ctx, { board, frame, ledge, slate: null, seams: [] });

  const stand = { floor: board.y + 3, left: board.x + frame, slot: (board.w - frame * 2) / 10, fat: 1.1, squat: 92, tall: 218 };
  const worst = ORDER.filter((n) => book[n]).sort((a, b) => book[b]!.sure - book[a]!.sure)[0];
  const loud = book[worst]!;
  for (const m of createCrew()) {
    const got = book[m.digit];
    const loudest = m.digit === loud.said;
    m.height.value = loudest ? 1 : got ? -0.2 : 0.1;
    m.glow = loudest ? 1 : 0;
    m.lids = loudest ? 1 : got ? 0.45 : 0.9;
    m.lean.value = loudest || !got ? 0 : m.digit % 2 ? 0.05 : -0.05;
    // 被騙的低頭，喊錯的那個看著它喊錯的字，其他人看它
    drawMember(ctx, m, stand, loudest ? { x: 98 + (worst % 5) * 179 + 85, y: 9000 } : { x: centerOf(stand, loud.said), y: got ? 9000 : 100 });
  }
  const right = loud.said < 5;
  const mouth = centerOf(stand, loud.said) + (right ? 50 : -50);
  ctx.fillStyle = INK;
  ctx.textAlign = right ? 'left' : 'right';
  ctx.font = `900 58px 'Noto Sans TC', sans-serif`;
  ctx.fillText(shout(Array.from({ length: 10 }, (_, n) => (n === loud.said ? loud.sure : n === worst ? 1e-6 : 0))), mouth, 108);
  ctx.font = `900 28px 'Noto Sans TC', sans-serif`;
  ctx.fillText(truth(loud.sure, worst), mouth, 152);

  // 粉筆寫的東西先畫在另一張，再用顆粒咬過
  const layer = make(W, H).getContext('2d')!;
  layer.textBaseline = 'alphabetic';
  layer.fillStyle = CHALK;
  layer.font = `700 74px ${hand}`;
  layer.fillText('它的錯題本', 104, 402);
  layer.font = `700 34px ${hand}`;
  layer.textAlign = 'right';
  layer.fillText(`騙到 ${count(book)}/10`, 976, 398);

  const cell = 170;
  for (let i = 0; i < 10; i++) {
    const x = 98 + (i % 5) * 179;
    const y = 462 + Math.floor(i / 5) * 372;
    const got = book[i];
    layer.globalAlpha = got ? 0.6 : 0.25;
    layer.strokeStyle = CHALK;
    layer.lineWidth = 3;
    layer.strokeRect(x, y, cell, cell);
    layer.globalAlpha = 1;
    layer.textAlign = 'center';
    if (!got) {
      layer.globalAlpha = 0.28;
      layer.font = `700 104px ${hand}`;
      layer.fillText(String(i), x + cell / 2, y + 122);
      layer.globalAlpha = 1;
      continue;
    }
    if (got.ink.length) drawTiny(layer, got.ink, x + 18, y + 18, cell - 36);
    else drawSight(layer, unpack(got.seen), x + 4, y + 4, cell - 8, false);
    layer.fillStyle = CHALK;
    layer.font = `700 34px ${hand}`;
    layer.fillText(`我寫 ${i}`, x + cell / 2, y + cell + 48);
    layer.fillStyle = RED;
    layer.font = `700 42px ${hand}`;
    layer.fillText(`它說 ${got.said}`, x + cell / 2, y + cell + 100);
    layer.font = `700 30px ${hand}`;
    layer.fillText(percent(got.sure), x + cell / 2, y + cell + 138);
    layer.fillStyle = CHALK;
  }
  layer.globalCompositeOperation = 'destination-out';
  layer.globalAlpha = 0.7;
  layer.fillStyle = layer.createPattern(grains.soft, 'repeat')!;
  layer.fillRect(0, 0, W, H);
  ctx.drawImage(layer.canvas, 0, 0);

  ctx.fillStyle = INK;
  ctx.font = `800 26px ${hand}`;
  ctx.textAlign = 'center';
  ctx.fillText('wemee.github.io/tools/digit-recognition', W / 2, board.y + board.h - 22);
}
