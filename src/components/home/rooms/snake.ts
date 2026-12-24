/** 花磚地上那條青竹絲。點哪塊磚，水果就掉在那裡，牠自己會繞過去吃 */
import { clamp, damp } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { drawSnake, makeSkin, type Pose, type Skin } from '@/lib/games/snake/body';
import { Board, dirBetween, SIZE, xOf, yOf, type Dir } from '@/lib/games/snake/board';
import { makeFloor, makeLight, put, type Layer, type Layout } from '@/lib/games/snake/floor';
import { drawFruit, type Fruit } from '@/lib/games/snake/fruit';
import { Pilot, randomLoop } from '@/lib/games/snake/pilot';
import { onTap, paper, type Room } from '../room';

/** 一秒爬幾塊磚 */
const PACE = 6.5;
const RING = 0.36;

export function mount(box: HTMLElement): Room {
  const rng = createRng();
  let board: Board;
  let pilot: Pilot;
  let intent: Dir = 3;
  let f = 0;
  let clock = 0;
  let gape = 0;
  let drop = 1;
  let eaten = 0;
  /** 吞下去的水果各在第幾步 */
  let swallowed: number[] = [];
  const deal = () => {
    const loop = randomLoop(rng);
    board = new Board(rng, loop.slice(0, 18).reverse());
    pilot = new Pilot(rng);
    swallowed = [];
    f = 0;
    think();
  };
  const think = () => {
    const path = pilot.plan(board)?.path;
    if (path?.length) intent = dirBetween(board.head, path[0]);
  };

  let floor: Layer;
  let light: Layer;
  let skin: Skin;
  let layout: Layout;
  const lay = (w: number, h: number) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const cell = Math.floor((Math.min(w, h) / (SIZE + RING * 2 + 0.16)) * dpr) / dpr;
    const x = Math.round((w - cell * SIZE) / 2);
    const y = Math.round((h - cell * SIZE) / 2);
    const [far, near] = [cell * (SIZE + RING), cell * RING];
    // 花磚外面是磨石子，四邊各嵌一條銅條
    const bars = [
      { x1: 0, y1: y - near - 7, x2: w, y2: y - near - 7 }, { x1: 0, y1: y + far + 7, x2: w, y2: y + far + 7 },
      { x1: x - near - 7, y1: 0, x2: x - near - 7, y2: h }, { x1: x + far + 7, y1: 0, x2: x + far + 7, y2: h },
    ];
    layout = { width: w, height: h, x, y, cell, ring: cell * RING, bars, panels: [] };
    floor = makeFloor(layout, dpr);
    light = makeLight(layout, dpr);
    skin = makeSkin(cell, dpr);
  };

  deal();
  const sheet = paper(box, {
    maxDpr: 2,
    resize: () => lay(box.clientWidth, box.clientHeight),
    update(dt) {
      clock += dt;
      drop = Math.min(1, drop + dt * 3.4);
      const food = board.food;
      const [hx, hy] = [xOf(board.head) + 0.5, yOf(board.head) + 0.5];
      const near = food >= 0 ? Math.hypot(xOf(food) + 0.5 - hx, yOf(food) + 0.5 - hy) : 9;
      gape = damp(gape, near < 2.1 ? 1 : 0, 14, dt);
      f += dt * PACE;
      while (f >= 1) {
        f -= 1;
        const step = board.step(intent);
        if (step === 'eat') {
          swallowed.push(board.at);
          eaten++;
          drop = 0;
          if (audible()) sound.thud({ gain: 0.3 });
        }
        if (step === 'dead' || step === 'full' || board.length > 78) return deal();
        think();
      }
    },
    render(g, alpha) {
      const { x, y, cell } = layout;
      put(g, floor);
      const d = board.at + clamp(f + (alpha / 60) * PACE, 0, 0.999);
      const pose: Pose = { board, d, intent, bend: 1 };
      g.save();
      g.translate(x, y);
      g.scale(cell, cell);
      if (board.food >= 0) {
        const lift = 1 - drop;
        g.save();
        g.translate(xOf(board.food) + 0.5 + lift * 0.35, yOf(board.food) + 0.5 - lift * 0.9);
        drawFruit(g, (eaten % 3) as Fruit, 1.06 * (1 + 0.035 * Math.sin(clock * 4)), lift);
        g.restore();
      }
      const flick = (clock % 2.3) / 0.36;
      const wink = (clock % 3.9) / 0.16;
      drawSnake(g, pose, swallowed.map((at) => d - at).filter((s) => s < board.length), {
        gape,
        tongue: gape < 0.1 && flick < 1 ? Math.sin(flick * Math.PI) : 0,
        blink: wink < 1 ? Math.sin(wink * Math.PI) : 0,
        dizzy: false,
      }, skin);
      g.restore();
      g.globalCompositeOperation = 'multiply';
      put(g, light);
      g.globalCompositeOperation = 'source-over';
    },
  });
  onTap(box, (p) => {
    const at = (v: number) => clamp(Math.floor(v / layout.cell), 0, SIZE - 1);
    const [tx, ty] = [at(p.x - layout.x), at(p.y - layout.y)];
    // 點到蛇身就放在旁邊最近的空磚
    const taken = new Set(board.body());
    const free = Array.from({ length: SIZE * SIZE }, (_, c) => c).filter((c) => !taken.has(c));
    const spot = free.sort((a, b) => Math.hypot(xOf(a) - tx, yOf(a) - ty) - Math.hypot(xOf(b) - tx, yOf(b) - ty))[0];
    if (spot === undefined) return;
    board.foods[board.at] = spot;
    eaten++;
    drop = 0;
    think();
    if (audible()) sound.click({ freq: 700, gain: 0.12 });
  });
  return { destroy: () => sheet.loop.destroy() };
}
