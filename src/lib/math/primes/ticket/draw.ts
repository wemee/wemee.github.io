/** 領號碼牌的畫法：紙帶、棋盤、最下面那一整排燈、大燈。拿到什麼畫什麼 */
import { clamp, ease } from '@/lib/kit';
import { NIGHT, backdrop, box, dot, lamp, person, poly, text, type G } from '../night';
import type { Booth, Run, Ticket } from './booth';
import { bit, cellAt, comma, stepAt, wrap } from './lottery';

/** 還沒亮的格子和棋盤底 */
const OFF = '#2b2942', PIT = '#0c0a15';

/** 寬螢幕上機器站在哪 */
const MACHINE = 100;

export interface Place {
  w: number;
  h: number;
  wide: boolean;
  /** 東西站的地方，也是那一整排燈的上緣 */
  floor: number;
  /** 那一整排燈多高 */
  row: number;
  board: { x: number; y: number; size: number };
  tape: { y: number; h: number; w: number; /** 左邊排隊的到這裡為止 */ from: number; /** 右邊從這裡接出來 */ to: number };
  lamp: { x: number; size: number };
  who: { x: number; size: number };
}

/** top 是標題的下緣，foot 是下面那排字的上緣 */
export function place(w: number, h: number, top: number, foot: number): Place {
  const wide = w >= 1120, row = wide ? 46 : h < 740 ? 34 : 52, floor = Math.round(foot - 12 - row);
  if (wide) {
    const size = Math.round(Math.min(floor - 14 - 66, w - 760)), x = Math.round((w - size) / 2), y = floor - 14 - size;
    const big = Math.min(2.5, (size * 0.86) / 168);
    return { w, h, wide, floor, row, board: { x, y, size }, tape: { y: floor - 176, h: 66, w: 134, from: x - 6, to: x + size + 6 }, lamp: { x: x + size + 80, size: big }, who: { x: x + size + 84 + 20 * big + 40, size: 1.1 } };
  }
  const th = h < 740 ? 50 : 64, size = Math.round(Math.min(w - 76, floor - 10 - top - th - 20));
  const big = Math.min(1.5, (floor - top - th - 24) / 180), x = Math.round((w - 60 - size) / 2) + 2, y = floor - 10 - size;
  return { w, h, wide, floor, row, board: { x, y, size }, tape: { y: y - 12 - th, h: th, w: h < 740 ? 112 : 128, from: w / 2, to: w / 2 }, lamp: { x: Math.min(w - 11 - 20 * big, x + size + 22 + 9 * big), size: big }, who: { x: Math.min(w - 24, x + size + 52), size: 0.62 } };
}

type Sheet = HTMLCanvasElement;
const sheet = (w: number, h: number): Sheet => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** 棋盤先畫在另一張畫布上，亮過的列不用每一幀重畫 */
export function createWall() {
  let run: Run | null = null, face: Sheet | null = null, done = 0, k = 1;
  let row: Sheet | null = null, rowOf: Uint8Array | null = null, rowTint = '';

  /** px 是棋盤在螢幕上實際幾個像素 */
  function catchUp(now: Run, px: number, upTo: number) {
    const cell = Math.max(1, Math.ceil(px / now.cols));
    if (now !== run || cell !== k || !face) { run = now; k = cell; done = 0; face = sheet(now.cols * k, now.rows * k); }
    const g = face.getContext('2d')!, round = k >= 16, gap = k >= 4 ? Math.max(1, Math.round(k * 0.14)) : 0;
    g.fillStyle = NIGHT.cream;
    for (; done < upTo; done++) for (let c = 0; c < now.cols; c++) {
      if (!bit(now.lines[done]!, cellAt(c, now.cols, now.p))) continue;
      if (round) dot(g, (c + 0.5) * k, (done + 0.5) * k, k * 0.4, NIGHT.cream);
      else g.fillRect(c * k, done * k, k - gap, k - gap);
    }
  }

  return {
    draw(g: G, { x, y, size }: Place['board'], now: Run | null, shown: number, look: { warm: number; dim: number }, dpr: number) {
      const height = now ? (size * now.rows) / now.cols : size, top = y + size - height;
      box(g, x - 7, top - 7, size + 14, height + 14, NIGHT.wall);
      box(g, x - 2, top - 2, size + 4, height + 4, PIT);
      if (!now) return;
      const upTo = Math.min(Math.floor(shown), now.lines.length), one = height / now.rows;
      catchUp(now, size * dpr, upTo);
      const base = g.globalAlpha;
      const strip = (from: number, to: number, alpha: number) => {
        from = Math.max(0, from);
        if (to <= from) return;
        g.globalAlpha = base * alpha;
        g.drawImage(face!, 0, from * k, now.cols * k, (to - from) * k, x, top + from * one, size, (to - from) * one);
      };
      // 剛亮的那幾列最亮，舊的暗下去；中了整面再亮回來
      const old = (0.5 + 0.35 * look.warm) * look.dim, near = Math.max(1, Math.round(now.rows * 0.02));
      strip(0, upTo - near * 3, old);
      strip(upTo - near * 3, upTo - near * 2, Math.max(old, 0.65 * look.dim));
      strip(upTo - near * 2, upTo - near, Math.max(old, 0.8 * look.dim));
      strip(upTo - near, upTo, look.dim);
      if (look.warm > 0) {
        // multiply 只染亮的格子，暗的還是暗的
        g.globalAlpha = base * look.warm;
        g.globalCompositeOperation = 'multiply';
        box(g, x, top, size, height, '#ffd65c');
        g.globalCompositeOperation = 'source-over';
      }
      g.globalAlpha = base;
    },

    /** 最下面那一整排：現在這一列，p 格一格都不少 */
    row(g: G, s: Place, p: number, bits: Uint8Array | null, tint: string, dpr: number) {
      box(g, 0, s.floor, s.w, s.row, PIT);
      const { cols, lines, cw, ch } = wrap(p, s.w, s.row - 8), left = (s.w - cols * cw) / 2, top = s.floor + 4;
      if (lines === 1) {
        const gap = cw > 8 ? 2 : cw > 4 ? 1 : 0.7, r = Math.min(4, cw * 0.3);
        for (let i = 0; i < p; i++) {
          g.fillStyle = bits && bit(bits, i) ? tint : OFF;
          if (cw > 5) { g.beginPath(); g.roundRect(left + i * cw + gap / 2, top, cw - gap, ch, r); g.fill(); }
          else g.fillRect(left + i * cw + gap / 2, top, cw - gap, ch);
        }
        return;
      }
      const c = cw * dpr >= 3 ? Math.round(cw * dpr) : 1;
      if (!row || row.width !== cols * c || row.height !== lines * c || rowOf !== bits || rowTint !== tint) {
        row = sheet(cols * c, lines * c);
        rowOf = bits;
        rowTint = tint;
        const paint = row.getContext('2d')!;
        if (c > 1) for (let i = 0; i < p; i++) {
          paint.fillStyle = bits && bit(bits, i) ? tint : OFF;
          paint.fillRect((i % cols) * c, Math.floor(i / cols) * c, c - 1, c - 1);
        } else {
          // 格子比一個像素還小，幾萬格一次塞進去
          const data = paint.createImageData(cols, lines), rgb = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
          const on = rgb(tint), off = rgb(OFF);
          for (let i = 0; i < p; i++) data.data.set([...(bits && bit(bits, i) ? on : off), 255], i * 4);
          paint.putImageData(data, 0, 0);
        }
      }
      g.imageSmoothingEnabled = cw * dpr < 2;
      g.drawImage(row, left, top, cols * cw, lines * ch);
      g.imageSmoothingEnabled = true;
    },
  };
}
export type Wall = ReturnType<typeof createWall>;

/** 一張牌。像撕下來的收據，左右兩邊是打孔線 */
function ticket(g: G, x: number, y: number, w: number, h: number, t: Ticket) {
  const won = t.state === 'win' && !!t.note, out = t.state === 'lose' || t.state === 'kill' || t.state === 'drop';
  box(g, x, y, w, h, won ? NIGHT.yellow : out ? '#b9b4bd' : NIGHT.cream);
  for (let i = y + 5; i < y + h - 3; i += 8) box(g, x + w - 1, i, 2, 4, NIGHT.road);
  text(g, t.p, x + w / 2, t.note ? y + h * 0.36 : y + h / 2 + 1, h * (t.note ? 0.46 : 0.56), NIGHT.ink);
  if (t.note) text(g, t.note, x + w / 2, y + h * 0.76, Math.max(13, h * 0.24), won || t.state === 'drop' ? NIGHT.ink : '#a01508');
}

function tape(g: G, s: Place, booth: Booth) {
  const { y, h, w, from, to } = s.tape;
  g.save();
  if (s.wide) { g.beginPath(); g.rect(MACHINE + 46, 0, s.w, s.h); g.clip(); }
  booth.tape.forEach((t, i) => {
    const d = i - booth.pos;
    if (d < -7 || d > 11) return;
    // 後面排隊的在左邊，跑完的在右邊，中間那一段從棋盤後面穿過去
    const x = d >= 0 ? from - (d + 1) * w - (1 - ease.outCubic(t.out)) * w : d <= -1 ? to + (-d - 1) * w : from - w + (to - from + w) * -d;
    if (x < s.w && x > -w) ticket(g, x, y, w, h, t);
  });
  g.restore();
}

/** 點到那台機器了沒。牌子上寫著「抽一張」，按下去就要真的吐一張 */
export const onMachine = (s: Place, x: number, y: number): boolean => s.wide && Math.abs(x - MACHINE) <= 66 && y >= s.tape.y - 106 && y <= s.floor;

/** 路上 127 號那台紅色的機器 */
function machine(g: G, x: number, floor: number, slot: number, h: number) {
  const top = slot - 92;
  box(g, x - 58, top, 116, floor - top, NIGHT.red);
  box(g, x - 66, top - 14, 132, 26, NIGHT.cream);
  text(g, '抽一張', x, top, 18, NIGHT.ink);
  box(g, x - 40, top + 28, 80, 42, NIGHT.ink);
  text(g, '2ᵖ − 1', x, top + 50, 22, NIGHT.yellow);
  box(g, x + 46, slot - 5, 14, h + 10, NIGHT.ink);
}

export interface Frame { place: Place; booth: Booth; wall: Wall; dpr: number }

export function draw(g: G, { place: s, booth, wall, dpr }: Frame) {
  const { run, now, glow, since } = booth, { board, floor } = s;
  backdrop(g, { w: s.w, h: s.h, u: 1, ground: floor, step: 74, px: 0 }, 0, floor);
  for (const x of [0.18, 0.82]) box(g, board.x + board.size * x - 4, floor - 20, 8, 20, NIGHT.wall2);

  const upTo = Math.min(Math.floor(booth.shown), run?.lines.length ?? 0), running = !!run && now?.state === 'run' && upTo > 0;
  const height = run ? (board.size * run.rows) / run.cols : 0, line = board.y + board.size - height + (run ? (height * upTo) / run.rows : 0);
  const beam = () => { if (running) { g.globalAlpha = 0.07; poly(g, [[board.x, line], [board.x + board.size, line], [s.w, floor], [0, floor]], NIGHT.cream); g.globalAlpha = 1; } };
  beam();
  if (s.wide) { tape(g, s, booth); machine(g, MACHINE, floor, s.tape.y, s.tape.h); }
  const kill = now?.state === 'kill';
  wall.draw(g, board, run, booth.shown, { warm: glow, dim: now?.state === 'lose' ? 0.75 : 1 }, dpr);
  if (!s.wide) tape(g, s, booth);

  // 剛走完的那一列放大成最下面整排
  const bits = run?.lines[upTo - 1] ?? null, left = board.y + board.size - line;
  if (running) {
    g.globalAlpha = 0.07;
    box(g, board.x, line, board.size, left, NIGHT.cream);
    g.globalAlpha = 1;
    if (left > 34) text(g, `第 ${comma(stepAt(upTo - 1, run.rows, run.p) + 1)} 列／${comma(run.p - 1)}`, board.x + board.size / 2, line + 20, s.wide ? 18 : 15, NIGHT.cream);
  }
  // 有小因數的：2^p − 1 自己就是一整排全亮，拆得掉所以是紅的
  if (run) wall.row(g, s, run.p, kill ? new Uint8Array(Math.ceil(run.p / 8)).fill(255) : bits, kill ? NIGHT.red : NIGHT.cream, dpr);

  if (kill) {
    const t = booth.calm ? 1 : clamp(since / 0.16, 0, 1), size = board.size * 0.105;
    g.save();
    g.translate(board.x + board.size / 2, board.y + board.size / 2);
    g.rotate(-0.13);
    g.scale(2 - t, 2 - t);
    g.globalAlpha = t;
    box(g, -board.size * 0.42, -size, board.size * 0.84, size * 2, NIGHT.red);
    g.strokeStyle = NIGHT.cream;
    g.lineWidth = 3;
    g.strokeRect(-board.size * 0.42 + 6, -size + 6, board.size * 0.84 - 12, size * 2 - 12);
    text(g, now!.note, 0, 2, size, NIGHT.cream);
    g.restore();
  }

  g.save();
  g.translate(s.lamp.x, 0);
  g.scale(-1, 1);
  lamp(g, 0, floor, { size: s.lamp.size, glow, spread: s.wide ? 330 : 190 });
  g.restore();
  const hop = glow && !booth.calm && since < 2.4 ? Math.abs(Math.sin(since * 7)) * 16 * s.who.size : 0;
  person(g, s.who.x, floor - hop, { size: s.who.size, face: -1 });
}
