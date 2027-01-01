/**
 * 頁面下方的四格示範：空走道、一個客人、一個店員。瞄準用的就是遊戲裡那條 aim()，走法就是 pick()。
 * 點一格（或按方向鍵）客人就走過去；沒人碰就自己繞。
 */
import { createLoop, fitCanvas, reducedMotion } from '@/lib/kit';
import { aim, pick, SHY } from './orders';
import { STEP, type ClerkId, type Dir, type Order, type Spot } from './types';

const COLS = 17;
const ROWS = 11;
const CELL = 24;
const COLOR: Record<ClerkId, string> = { jerky: '#ff3b47', mochi: '#ff7fe0', milk: '#46a4ff', orange: '#ffa52b' };
const MARK: Record<ClerkId, string> = { jerky: '肉', mochi: '麻', milk: '鮮', orange: '柳' };

/** 橫的直的隔一排一條走道，中間都是櫃子 */
const open = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && (x % 2 === 0 || y % 2 === 0);
const at = (s: Spot) => Math.round(s.y) * COLS + Math.round(s.x);
const grid = {
  xs: Uint8Array.from({ length: COLS * ROWS }, (_, i) => i % COLS),
  ys: Uint8Array.from({ length: COLS * ROWS }, (_, i) => Math.floor(i / COLS)),
  next: Int16Array.from({ length: COLS * ROWS * 4 }, (_, i) => {
    const cell = i >> 2;
    const x = (cell % COLS) + STEP[i & 3].x;
    const y = Math.floor(cell / COLS) + STEP[i & 3].y;
    return open(cell % COLS, Math.floor(cell / COLS)) && open(x, y) ? y * COLS + x : -1;
  }),
};

/** 遊戲載好之後會把店員的大頭照送過來；還沒到就先用一個字代替 */
const faces = new Map<ClerkId, HTMLImageElement>();
window.addEventListener('tasting:face', (e) => {
  const { id, src } = (e as CustomEvent<{ id: ClerkId; src: string }>).detail;
  if (!src) return;
  const img = new Image();
  img.src = src;
  void img.decode().then(() => faces.set(id, img));
});

interface Walker { x: number; y: number; dir: Dir; from: number; go: number }
const walker = (x: number, y: number, dir: Dir, go = 0): Walker => ({ x: x + STEP[dir].x * go, y: y + STEP[dir].y * go, dir, from: y * COLS + x, go });

interface Set { who: ClerkId; order: Order; you: Walker; me: Walker; stall: Spot; loop: Spot[]; /** 繞完一圈就對齊一次，兩個人的步調才不會越走越偏 */ again?: true; mate?: Walker; mateLoop?: Spot[] }
/** 四格各自擺的樣子。loop 是沒人碰時客人繞的路，挑過，看得出那條規則 */
const SETS: Record<Order, () => Set> = {
  chase: () => ({ who: 'jerky', order: 'chase', you: walker(12, 2, 2), me: walker(2, 8, 3), stall: { x: 16, y: 0 }, loop: [{ x: 12, y: 8 }, { x: 4, y: 8 }, { x: 4, y: 2 }, { x: 12, y: 2 }] }),
  // 每圈都在左邊那條直的走道口跟她迎面，她就在你面前轉走
  ahead: () => ({ who: 'mochi', order: 'ahead', you: walker(12, 8, 1), me: walker(11, 4, 3, 0.8), stall: { x: 0, y: 0 }, loop: [{ x: 0, y: 8 }, { x: 0, y: 6 }, { x: 12, y: 6 }, { x: 12, y: 8 }], again: true }),
  flank: () => ({ who: 'milk', order: 'flank', you: walker(8, 4, 3), me: walker(14, 10, 1), stall: { x: 16, y: 10 }, loop: [{ x: 10, y: 4 }, { x: 10, y: 6 }, { x: 6, y: 6 }, { x: 6, y: 4 }], mate: walker(4, 0, 1), mateLoop: [{ x: 2, y: 0 }, { x: 2, y: 10 }, { x: 12, y: 10 }, { x: 12, y: 0 }] }),
  shy: () => ({ who: 'orange', order: 'shy', you: walker(14, 2, 1), me: walker(4, 4, 3), stall: { x: 0, y: 10 }, loop: [{ x: 6, y: 2 }, { x: 6, y: 6 }, { x: 16, y: 6 }, { x: 16, y: 2 }] }),
};

/** 往目的地走：先走直線近的那個方向 */
function toward(w: Walker, goal: Spot): Dir | null {
  const cell = at(w);
  const ways = ([0, 1, 2, 3] as Dir[]).filter((d) => grid.next[cell * 4 + d] >= 0);
  const far = (d: Dir) => Math.abs(grid.xs[grid.next[cell * 4 + d]] - goal.x) + Math.abs(grid.ys[grid.next[cell * 4 + d]] - goal.y);
  if (w.x === goal.x && w.y === goal.y) return null;
  return ways.sort((a, b) => far(a) - far(b) || Number(b === w.dir) - Number(a === w.dir))[0] ?? null;
}
/** 走一步；到了格子正中央才問 next 下一步往哪 */
function walk(w: Walker, step: number, next: () => Dir | null): boolean {
  if (w.go === 0) {
    const d = next();
    if (d === null || grid.next[w.from * 4 + d] < 0) return false;
    w.dir = d;
  }
  w.go += step;
  if (w.go >= 1) {
    w.from = grid.next[w.from * 4 + w.dir];
    w.go = 0;
  }
  w.x = grid.xs[w.from] + STEP[w.dir].x * w.go;
  w.y = grid.ys[w.from] + STEP[w.dir].y * w.go;
  return true;
}

export function mountLesson(host: HTMLElement): void {
  const make = SETS[host.dataset.order as Order];
  let s = make();
  let goal: Spot | null = null;
  let leg = 0;
  let mateLeg = 0;
  let time = 0;
  /** 碰到了，停一下再重擺 */
  let bump = 0;
  const still = reducedMotion();
  let touched = false;
  /** 你點過之後，走到了就站著等你這麼久，再自己繞 */
  let waiting = 0;

  const canvas = fitCanvas(host, { world: { width: COLS * CELL, height: ROWS * CELL }, onResize: () => draw() });
  canvas.canvas.style.touchAction = 'pan-y';
  const sight = () => {
    const you = { x: Math.round(s.you.x), y: Math.round(s.you.y), dir: s.you.dir };
    const me = { id: s.who, order: s.order, x: Math.round(s.me.x), y: Math.round(s.me.y) };
    const team = s.mate ? [me, { id: 'jerky' as ClerkId, order: 'chase' as Order, x: Math.round(s.mate.x), y: Math.round(s.mate.y) }] : [me];
    return aim(s.order, me, you, team, s.stall);
  };

  function update(dt: number): void {
    time += dt;
    if (bump > 0) {
      if ((bump -= dt) <= 0) {
        s = make();
        goal = null;
        touched = false;
        leg = mateLeg = 0;
      }
      return;
    }
    const moved = walk(s.you, 4.4 * dt, () => toward(s.you, goal ?? s.loop[leg]));
    if (!moved && !goal) {
      leg = (leg + 1) % s.loop.length;
      if (!leg && s.again && !touched) s = make();
    }
    if (!moved && goal && (waiting -= dt) <= 0) goal = null;
    if (s.mate && !walk(s.mate, 2.6 * dt, () => toward(s.mate!, s.mateLoop![mateLeg]))) mateLeg = (mateLeg + 1) % s.mateLoop!.length;
    walk(s.me, 3.1 * dt, () => pick(grid, s.me.from, s.me.dir, sight().target));
    if (Math.hypot(s.me.x - s.you.x, s.me.y - s.you.y) < 0.6) bump = 1;
  }

  function person(x: number, y: number, color: string, text: string, size = 0.72, who?: ClerkId): void {
    const { ctx } = canvas;
    const face = who && faces.get(who);
    if (face) {
      const w = CELL * size * 3;
      ctx.drawImage(face, (x + 0.5) * CELL - w / 2, (y + 0.5) * CELL - w * 0.58, w, w);
      return;
    }
    ctx.beginPath();
    ctx.arc((x + 0.5) * CELL, (y + 0.5) * CELL, CELL * size, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#1b0b3d';
    ctx.font = `900 ${CELL * size * 1.25}px "Tasting Sign", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, (x + 0.5) * CELL, (y + 0.53) * CELL);
  }

  function draw(): void {
    const { ctx } = canvas;
    const mid = (v: number) => (v + 0.5) * CELL;
    canvas.clear('#170a36');
    ctx.fillStyle = '#2f1d63';
    for (let y = 1; y < ROWS; y += 2) for (let x = 1; x < COLS; x += 2) {
      ctx.beginPath();
      ctx.roundRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2, 7);
      ctx.fill();
    }
    const { target, via } = sight();
    const color = COLOR[s.who];
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    if (s.order === 'shy') {
      ctx.setLineDash([9, 9]);
      ctx.beginPath();
      ctx.arc(mid(s.me.x), mid(s.me.y), SHY * CELL, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (s.order === 'ahead') {
      // 一格一格數給你看
      for (let n = 1; n < 4; n++) {
        ctx.beginPath();
        ctx.arc(mid(Math.round(s.you.x) + STEP[s.you.dir].x * n), mid(Math.round(s.you.y) + STEP[s.you.dir].y * n), 4, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
    if (via) {
      ctx.beginPath();
      ctx.moveTo(mid(via.from.x), mid(via.from.y));
      ctx.lineTo(mid(target.x), mid(target.y));
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(mid(via.mid.x), mid(via.mid.y), 6, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
    // 接下來會走的路
    ctx.lineWidth = 5;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(mid(s.me.x), mid(s.me.y));
    let cell = s.me.go ? grid.next[s.me.from * 4 + s.me.dir] : s.me.from;
    let dir = s.me.dir;
    for (let n = 0; n < 12; n++) {
      ctx.lineTo(mid(grid.xs[cell]), mid(grid.ys[cell]));
      if (grid.xs[cell] === target.x && grid.ys[cell] === target.y) break;
      dir = pick(grid, cell, dir, target);
      cell = grid.next[cell * 4 + dir];
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // 他瞄準的那一格
    const r = CELL * (0.72 + (still ? 0 : Math.sin(time * 5) * 0.05));
    ctx.lineWidth = 4;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(mid(target.x) + sx * r, mid(target.y) + sy * r * 0.35);
      ctx.lineTo(mid(target.x) + sx * r, mid(target.y) + sy * r);
      ctx.lineTo(mid(target.x) + sx * r * 0.35, mid(target.y) + sy * r);
      ctx.stroke();
    }
    if (s.mate) person(s.mate.x, s.mate.y, COLOR.jerky, MARK.jerky, 0.6, 'jerky');
    person(s.me.x, s.me.y, color, MARK[s.who], undefined, s.who);
    person(s.you.x, s.you.y, '#ffe14a', bump > 0 ? '！' : '你');
  }

  const loop = createLoop({ element: host, update, render: () => draw() });
  if (still) draw();
  else loop.start();

  const walkTo = (x: number, y: number) => {
    // 點在櫃子上就算旁邊那條走道
    const spot = { x: Math.max(0, Math.min(COLS - 1, Math.round(x))), y: Math.max(0, Math.min(ROWS - 1, Math.round(y))) };
    if (!open(spot.x, spot.y)) spot.x += x > spot.x ? 1 : -1;
    goal = spot;
    touched = true;
    waiting = 5;
    loop.start();
  };
  canvas.canvas.addEventListener('click', (e) => {
    const p = canvas.point(e as PointerEvent);
    walkTo(p.x / CELL - 0.5, p.y / CELL - 0.5);
  });
  // 用滑鼠點的人還要用方向鍵捲網頁；用 Tab 走過來的才讓方向鍵走路
  host.addEventListener('mousedown', (e) => e.preventDefault());
  host.addEventListener('keydown', (e) => {
    const d = { ArrowUp: 0, ArrowLeft: 1, ArrowDown: 2, ArrowRight: 3 }[e.key];
    if (d === undefined) return;
    e.preventDefault();
    const from = goal ?? { x: Math.round(s.you.x), y: Math.round(s.you.y) };
    walkTo(from.x + STEP[d].x * 2, from.y + STEP[d].y * 2);
  });
}
