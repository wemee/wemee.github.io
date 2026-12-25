/** 小公寓的樓梯間：下樓梯那棟樓從頂樓到地底畫成一長條，和頁面中間那條是同一棟、同一批踏板。一次畫一層，才不會卡住 */
import { boardX, boardY, createBuilding, STOREY } from '@/lib/games/stairs/building';
import { Pen } from '@/lib/games/stairs/paint/pen';
import { Backdrop, shaftWalls, sky, WALL, type View } from '@/lib/games/stairs/paint/scene';
import { board, chains } from '@/lib/games/stairs/paint/things';

/** 和 rooms/stairs.ts 一樣的樓 */
const STOREYS = 24;
const SEED = 41;
const SKY = 420;
const WIDE = 400 + WALL * 2;
/** 畫布多寬（點） */
const DOTS = 360;

export function* paintShaft(make: (w: number, h: number) => HTMLCanvasElement): Generator<undefined, HTMLCanvasElement> {
  const house = createBuilding(SEED);
  const view: View = { left: -WALL, right: 400 + WALL, scale: DOTS / WIDE };
  const strip = make(DOTS, Math.round((SKY + STOREYS * STOREY) * view.scale));
  const g = strip.getContext('2d')!;
  g.scale(view.scale, view.scale);
  g.translate(WALL, SKY);
  const p = new Pen(g);
  p.narrow = true;
  sky(p, view, -SKY, STOREY, 0);
  const backdrop = new Backdrop();
  for (let n = 0; n < STOREYS; n++) {
    backdrop.draw(g, n, view);
    yield;
  }
  shaftWalls(p, STOREY, STOREYS * STOREY);
  for (let n = 1; n < STOREYS * 3; n++) {
    for (const b of house.row(n)) {
      if (b.kind === 'lift') chains(p, boardX(b, 0), boardY(n), b.width);
      board(p, b, boardX(b, 0), 0);
    }
  }
  return strip;
}
