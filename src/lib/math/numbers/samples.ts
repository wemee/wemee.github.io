/** 格子都擦掉的時候，紙上畫三個小圖：填一個、兩個、三個以上，會變成什麼 */
import { brush, write } from '../paper/pen';
import { Swarm, arrange } from './dots';
import { floorOf, type Tiles } from './floor';

const floor = floorOf(5n, 3n);

export function drawSamples(g: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, tiles: Tiles, dpr = 2): void {
  const phone = box.w < 560;
  const step = Math.min(box.w / 3, 290);
  const s = Math.min(step * 0.62, box.h * 0.5, 170);
  const y = box.y + box.h * 0.42;
  const at = (i: number) => box.x + box.w / 2 + (i - 1) * step;
  ['一個數', '兩個數', '三個以上'].forEach((text, i) => write(g, text, at(i), y + s * 0.4 + (phone ? 24 : 34), { size: phone ? 17 : 22, align: 'center', pen: 'pencil' }));

  const dots = new Swarm();
  dots.aim(arrange([2, 3]), { x: at(0) - s / 2, y: y - s / 2, w: s, h: s });
  dots.step(1);
  dots.draw(g, false, dpr);

  tiles.lay(g, floor, at(1) - s / 2, y - s * 0.3, s, s * 0.6, 1, 1);

  // 短除法：2 去除 4、6、8
  const u = s / 4.2;
  const x = at(2) - u * 1.2;
  brush(g, [[x, y - u * 1.15], [x, y], [x + u * 3.2, y]], 'ink', { seed: 3 });
  write(g, '2', x - u * 0.55, y - u * 0.55, { size: u, align: 'center', pen: 'red' });
  [['4', '6', '8'], ['2', '3', '4']].forEach((row, j) => row.forEach((d, i) => write(g, d, x + u * (0.6 + i), y - u * 0.55 + j * u * 1.15, { size: u, align: 'center' })));
}
