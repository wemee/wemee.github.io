/** 第二張紙：左邊你按的，右邊真骰子，下面一千輪真骰子堆成的山。只畫，不改狀態 */
import { ease, lerp } from '@/lib/kit/juice';
import { PAPER, YELLOW, shade, write, type Pt as Px } from '../paper/pen';
import type { Plot } from '../paper/plot';
import { cell, spot, tally, toward, verdict, weigh, type Corner, type Pt, type Weights } from './chaos';
import { INK, RED, drawFaces } from './die';
import { TRIANGLE, holeOf } from './draw';

/** 兩邊都從正中間出發，才是同一個起點 */
export const CENTRE: Weights = weigh([0, 8.66 / 3], TRIANGLE);

export interface Human {
  mine: readonly Corner[];
  theirs: readonly Corner[];
  /** 剛按的那一下，紅點跳到哪了 0～1 */
  hop: number;
  /** 收攏：0 你的三角形在中間，1 讓到左邊 */
  side: number;
  /** 尖角塗黃、寫上幾點 */
  tips: number;
  /** 山長到哪 */
  hill: number;
  /** 每一輪真骰子連擲幾次 */
  real: readonly number[];
  score: number;
  theirScore: number;
}

export interface Seat {
  x: number;
  y: number;
  /** 邊長，px */
  size: number;
}
export interface Room {
  play: Seat;
  mine: Seat;
  theirs: Seat;
  /** 紅字寫在哪 */
  say: { x: number; y: number; w: number };
  hill: { x: number; y: number; w: number; h: number };
  narrow: boolean;
}

const TALL = Math.sqrt(3) / 2;

/** 每樣東西放哪裡，px。x0～x1 是沒有被紙邊蓋住的那一段；under 是底下按鈕要的高度 */
export function room(x0: number, x1: number, h: number, under: number): Room {
  const w = x1 - x0;
  const narrow = w < 560;
  const mid = (x0 + x1) / 2;
  // 按的時候：角上的按鈕半徑 34，四周都要放得下
  const top = narrow ? 74 : 84;
  const play = Math.min(w - (narrow ? 104 : 200), (h - top - under - 44) / TALL);
  // 比的時候：下面留給字和山
  const say = narrow ? 62 : w < 800 ? 76 : 44;
  const hill = Math.max(Math.min(h * 0.26, 190), narrow ? 116 : 126);
  const label = narrow ? 52 : 58;
  const head = narrow ? 20 : 34;
  const size = Math.min(w / 2 - (narrow ? 22 : 56), (h - under - head - label - say - hill - 34) / TALL);
  const base = head + size * TALL;
  return {
    play: { x: mid, y: top, size: play },
    mine: { x: x0 + w * 0.25, y: head, size },
    theirs: { x: x0 + w * 0.75, y: head, size },
    say: { x: mid, y: base + label, w: Math.min(w - 28, 860) },
    hill: { x: x0 + (narrow ? 16 : w * 0.08), y: base + label + say, w: w - (narrow ? 32 : w * 0.16), h: hill },
    narrow,
  };
}

export const seatNow = (r: Room, side: number): Seat => ({
  x: lerp(r.play.x, r.mine.x, side),
  y: lerp(r.play.y, r.mine.y, side),
  size: lerp(r.play.size, r.mine.size, side),
});
/** 三個角在哪，px */
export const cornersOf = ({ x, y, size }: Seat): Px[] => [[x, y], [x - size / 2, y + size * TALL], [x + size / 2, y + size * TALL]];

function trail(rolls: readonly Corner[]): Weights[] {
  let at = CENTRE;
  return rolls.map((r) => (at = toward(at, r)));
}

/** 一個三角形和它的點 */
function board(p: Plot, seat: Seat, rolls: readonly Corner[], s: { tips: number; hop: number; pen: boolean; narrow: boolean }): void {
  const { g } = p;
  const corners = cornersOf(seat);
  const at = (w: Weights): Px => spot(w, corners as Pt[]);
  const shape = (weights: Weights[]) => {
    g.beginPath();
    weights.forEach((w) => g.lineTo(...at(w)));
    g.closePath();
  };
  const small = Math.min(Math.max(seat.size / 135, 1.9), 3.6);

  // 尖角：最後兩次一樣才進得去
  if (s.tips > 0) {
    g.save();
    g.globalAlpha = s.tips;
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = YELLOW;
    for (const c of [0, 1, 2]) {
      shape(cell([c, c]));
      g.fill();
    }
    g.restore();
    const lines: Weights[][] = [[], [0], [1], [2]].map(holeOf);
    lines.forEach((tri, k) => tri.forEach((w, i) => p.ink([at(w), at(tri[(i + 1) % 3])], { pen: 'print', width: 1, alpha: s.tips * 0.8, seed: k * 9 + i })));
  }
  corners.forEach((c, i) => p.ink([c, corners[(i + 1) % 3]], { pen: 'print', width: 1.4, seed: 200 + i }));

  const points = trail(rolls);
  const moving = s.pen && s.hop < 1;
  g.fillStyle = INK;
  points.forEach((w, i) => {
    if (moving && i === points.length - 1) return;
    const [x, y] = at(w);
    g.beginPath();
    g.arc(x, y, small, 0, 7);
    g.fill();
  });

  if (s.pen && s.tips === 0) {
    const from = points[points.length - 2] ?? CENTRE;
    const to = points[points.length - 1] ?? CENTRE;
    const k = ease.inOutQuad(s.hop);
    const [x0, y0] = at(from);
    const [x1, y1] = at(to);
    if (points.length) p.ink([[x0, y0], [x1, y1]], { pen: 'pencil', width: 1.4, alpha: 0.5, seed: points.length });
    const up = points.length ? Math.sin(Math.PI * k) * Math.min(Math.hypot(x1 - x0, y1 - y0) * 0.3, 40) : 0;
    g.fillStyle = RED;
    g.beginPath();
    g.arc(lerp(x0, x1, k), lerp(y0, y1, k) - up, 6.5, 0, 7);
    g.fill();
  }

  // 九格各幾點，寫在每一格中間的洞裡：洞裡不會有點，字才不會被蓋住
  if (s.tips > 0 && !s.narrow) {
    const n = tally(rolls);
    for (const a of [0, 1, 2]) for (const b of [0, 1, 2]) {
      const [x, y] = at(cell([a, b]).reduce((sum, w) => sum.map((v, i) => v + w[i] / 3) as unknown as Weights, [0, 0, 0, 0] as Weights));
      write(g, String(n[a][b]), x, y - seat.size * 0.016, { size: Math.min(seat.size * 0.052, 21), pen: a === b ? 'red' : 'pencil', align: 'center', halo: false, alpha: s.tips });
    }
  }
}

export function drawHuman(p: Plot, r: Room, s: Human): void {
  const { g } = p;
  const seat = seatNow(r, s.side);
  board(p, seat, s.mine, { tips: s.tips, hop: s.hop, pen: true, narrow: r.narrow });

  if (s.side > 0) {
    g.save();
    g.globalAlpha = s.side;
    board(p, r.theirs, s.theirs, { tips: s.tips, hop: 1, pen: false, narrow: r.narrow });
    const size = r.narrow ? 20 : 26;
    const y = r.mine.y + r.mine.size * TALL + size * 0.95;
    for (const [at, name, score] of [[r.mine, '你', s.score], [r.theirs, '骰子', s.theirScore]] as const) {
      const words = s.tips > 0 ? `${name}：三個尖角 ${score} 點` : name;
      write(g, words, at.x, y, { size: r.narrow ? 17 : size, align: 'center', pen: s.tips > 0 && name === '你' ? 'red' : 'ink' });
    }
    // 骰子放在它的三角形左上角，看得出右邊是誰畫的
    const d = r.narrow ? 22 : 38;
    drawFaces(g, [(s.theirs.length % 6) + 1], r.theirs.x + r.theirs.size * 0.34, r.theirs.y + d * 0.7, d, { lit: true });
    g.restore();
  }
  if (s.hill > 0) drawHill(p, r, s);
}

/** 橫軸從哪到哪：一千輪和你都要看得到 */
export function span(real: readonly number[], mine: number): [number, number] {
  return [Math.min(...real, mine) - 1, Math.max(...real, mine) + 1];
}

function drawHill(p: Plot, r: Room, s: Human): void {
  const { g } = p;
  const { x, y, w, h } = r.hill;
  const [lo, hi] = span(s.real, s.score);
  const col = w / (hi - lo + 1);
  const at = (v: number) => x + (v - lo + 0.5) * col;
  const heap = new Map<number, number>();
  for (const v of s.real) heap.set(v, (heap.get(v) ?? 0) + 1);
  const most = Math.max(...heap.values());
  const foot = y + h - 40;
  const high = h - 40 - 30;
  // 跟你一樣少（一樣多）的那一邊塗紅；分不出來的時候沒有哪一邊好指
  const { side } = verdict(s.score, s.real);
  for (const [v, n] of heap) {
    const tall = (n / most) * high * ease.outCubic(Math.min(s.hill * 1.4, 1));
    const tail = side === 'few' ? v <= s.score : side === 'many' && v >= s.score;
    const box: Px[] = [[at(v) - col * 0.42, foot], [at(v) - col * 0.42, foot - tall], [at(v) + col * 0.42, foot - tall], [at(v) + col * 0.42, foot]];
    shade(g, box, tail ? RED : INK, { seed: v, base: 0.2 });
  }
  p.ink([[x, foot], [x + w, foot]], { pen: 'pencil', seed: 301 });
  const size = r.narrow ? 16 : 18;
  for (let v = Math.ceil(lo / 10) * 10; v <= hi; v += 10) if (at(v) > x + 8 && at(v) < x + w - 8) write(g, String(v), at(v), foot + 12, { pen: 'pencil', size: 15, align: 'center' });
  write(g, `真骰子 ${s.real.length.toLocaleString('en-US')} 輪：每一輪的三個尖角有幾點`, x + w / 2, foot + 32, { pen: 'pencil', size, align: 'center' });

  // 你站在哪裡：從上面落下來
  const drop = ease.outBounce(Math.min(Math.max((s.hill - 0.45) / 0.5, 0), 1));
  if (s.hill > 0.45) {
    const mx = at(s.score);
    const my = lerp(y - 40, foot, drop);
    g.fillStyle = RED;
    g.strokeStyle = PAPER;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(mx, my);
    g.lineTo(mx - 8, my - 15);
    g.lineTo(mx + 8, my - 15);
    g.closePath();
    g.stroke();
    g.fill();
    write(g, `你 ${s.score}`, mx, my - 27, { pen: 'red', size: size + 4, align: 'center' });
  }
}
