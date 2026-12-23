/**
 * 打完之後的海報：同一個盤面印兩次。左邊你放的，右邊它會放的，底下是整局的分歧。
 */
import { lerp } from '@/lib/kit/juice';
import { HIDDEN, type Cell, type Point, type TetrominoType } from '../TetrisCore';
import { drawCell, DISPLAY, INK, LABEL, pieceCells, SMALLEST, typeFace, typeSize, type Ctx, type Theme } from './ink';
import { BAR, drawBackdrop, drawGrain, drawHeadline, drawPiece, fitSize, inkOf, isTall, poly, text, unitFor, type BoardBox, type Box, type Headline, type Layout } from './poster';
import type { Review } from './review';

export interface ProofLayout extends Layout {
  labels: number;
  /** 兩個盤面中間的「第幾塊」。直式沒有這一欄，寫在紙條上 */
  number: Box | null;
  /** 一句話的紙條，中心點 */
  strip: { x: number; y: number; size: number; max: number };
  timeline: Box;
  /** 按鈕放哪裡 */
  panel: Box;
}

export interface Proof {
  review: Review;
  /** 現在看第幾塊（verdicts 的索引） */
  focus: number;
  headline: Headline;
  wedge: number;
  /** 從對戰的位置滑到這裡，0～1 */
  arrive: number;
  from: { you: BoardBox; machine: BoardBox };
  still: boolean;
  scale: number;
  /** 兩個盤面上面的字。預設是你和它；機器代打時兩邊都是它 */
  labels?: readonly [string, string];
}

export function proofLayoutFor(width: number, height: number, cols = 10, rows = 20): ProofLayout {
  return isTall(width, height) ? tall(width, height, cols, rows) : wide(width, height, cols, rows);
}

function boards(cols: number, rows: number, w: number, h: number, left: number, right: number, y: number) {
  const cell = Math.floor(Math.min(w / cols, h / rows));
  const box = (x: number): BoardBox => ({ x: Math.round(x + (w - cell * cols) / 2), y: Math.round(y), w: cell * cols, h: cell * rows, cell });
  return { you: box(left), machine: box(right) };
}

function wide(width: number, height: number, cols: number, rows: number): ProofLayout {
  // 兩個盤面中間要塞得下「第幾塊」
  const middle = (u: number) => Math.max(Math.round(4.1 * u), 68);
  const total = (u: number) => 32.9 * u + middle(u);
  const u = unitFor(width, height, total);
  const ox = Math.round((width - total(u)) / 2);
  const oy = Math.round(BAR + (height - BAR - 20 * u) / 2);
  const left = ox + 8 * u;
  const right = left + 7.4 * u + middle(u);
  const pair = boards(cols, rows, 7.4 * u, 14.4 * u, left, right, oy + 1.4 * u);
  // 單人的矮盤面靠下，貼著底下的紙條；標籤與「第幾塊」跟著盤面走
  for (const b of [pair.you, pair.machine]) b.y = Math.round(oy + 15.8 * u - b.h);
  const none = { x: 0, y: 0, w: 0, h: 0 };
  const strip = { x: left, w: right + 7.4 * u - left };
  const panel = right + 9 * u;
  // 手機橫拿時右邊窄，按鈕改從暫停與靜音的下面開始，才能用到整個寬度（和 CSS 的 max-height: 520px 同一條線）
  const short = height <= 520;
  // 黑底的左緣，標籤和它之間要留得出邊
  const black = pair.machine.x - Math.max(6, 0.35 * u);
  return {
    width, height, tall: false, u, ...pair,
    tape: { ...none, slot: 1, cell: 1, count: 0 }, hold: none, flag: none, machineHold: null, score: none, tricks: none,
    headline: { x: ox + 1.05 * u, y: oy, w: 4.9 * u, h: 20 * u },
    split: [0, 0],
    // 折一下：上面的標籤和下面的盤面都要落在黑底上，中間「第幾塊」要落在紙上
    black: [
      [right + 1.6 * u, -200], [width + 200, -200], [width + 200, height + 200], [right - 4 * u, height + 200],
      [black, oy + 14 * u], [black, oy - 0.5 * u],
    ],
    number: { x: pair.you.x + pair.you.w, y: pair.you.y, w: black - pair.you.x - pair.you.w, h: pair.you.h },
    wedge: { base: [[Math.min(ox - 6 * u, -u), height - 11.5 * u], [ox + 2 * u, height + 5 * u]], tip: [right - u, oy + 11.2 * u], reach: 5 * u },
    circle: { x: panel + 7 * u, y: height + 0.5 * u, r: 7 * u },
    labels: pair.you.y - u,
    strip: { x: strip.x + strip.w / 2, y: oy + 16.9 * u, size: u * 0.92, max: Math.max(strip.w, 2 * (panel - 10 - strip.x) - strip.w) },
    timeline: { x: strip.x, y: oy + 18.1 * u, w: strip.w, h: 2.1 * u },
    panel: short ? { x: panel, y: 162, w: width - panel - 10, h: height - 162 } : { x: panel, y: oy, w: Math.max(8 * u, Math.min(270, width - panel - 64)), h: 20 * u },
  };
}

function tall(width: number, height: number, cols: number, rows: number): ProofLayout {
  const u = Math.max(16, Math.min(27, Math.floor((height - 330) / 19)));
  const top = BAR + 66 + 26;
  const gap = 22;
  const w = (width - 24 - gap) / 2;
  // 按鈕上面至少留一行，印這一局有幾塊一樣、或單人的分數；螢幕太矮就先顧盤面
  const h = Math.min(w * 2, height - top - (height < 640 ? 296 : 322));
  const pair = boards(cols, rows, w, h, 12, 12 + w + gap, top);
  const none = { x: 0, y: 0, w: 0, h: 0 };
  const bottom = top + pair.you.h;
  const mid = width / 2;
  return {
    width, height, tall: true, u, ...pair,
    tape: { ...none, slot: 1, cell: 1, count: 0 }, hold: none, flag: none, machineHold: null, score: none, tricks: none, number: null,
    headline: { x: 12, y: BAR, w: width - 24 - 92, h: 64 },
    split: [mid, mid],
    black: [[mid + 10, top - 34], [width + 60, top - 42], [width + 60, height + 60], [mid - 34, height + 60]],
    wedge: { base: [[-40, bottom - 40], [30, height + 40]], tip: [mid + 6, top + pair.you.h * 0.62], reach: 60 },
    circle: { x: pair.machine.x + pair.machine.w / 2, y: top + pair.you.h * 0.64, r: pair.you.h * 0.55 },
    labels: top - 15,
    strip: { x: mid, y: bottom + 33, size: 17, max: width - 28 },
    timeline: { x: 14, y: bottom + 62, w: width - 28, h: 40 },
    panel: { x: 12, y: bottom + 114, w: width - 24, h: height - bottom - 126 },
  };
}

export function drawProof(g: Ctx, l: ProofLayout, p: Proof) {
  drawBackdrop(g, l, { wedge: p.wedge, machine: true, scale: p.scale });
  drawHeadline(g, l, p);
  const verdict = p.review.verdicts[p.focus];
  if (!verdict) {
    drawGrain(g, l, p.scale);
    return;
  }
  const { decision, its, why } = verdict;
  // 從對帳的第一塊數起。decision.index 連你接手前機器放的也算，會和「幾塊裡有幾塊」對不上
  const nth = p.focus + 1;
  const place = (box: BoardBox, from: BoardBox, theme: Theme, type: TetrominoType, cells: readonly Point[]) => {
    const k = lerp(from.w / box.w, 1, p.arrive);
    g.save();
    g.translate(lerp(from.x, box.x, p.arrive), lerp(from.y, box.y, p.arrive));
    g.scale(k, k);
    drawPlacement(g, box, decision.board, type, cells, theme, p.scale);
    g.restore();
  };
  place(l.you, p.from.you, 'paper', decision.placed, decision.cells);
  place(l.machine, p.from.machine, 'negative', its.type, its.cells);

  const { u } = l;
  g.globalAlpha = p.arrive;
  const [yours, theirs] = p.labels ?? ['你放這裡', '它會放這裡'];
  const label = l.tall ? 17 : u * 0.95;
  text(g, yours, l.you.x, l.labels, label, INK.black);
  text(g, theirs, l.machine.x, l.labels, label, INK.paper);

  if (l.number) {
    const { x: left, y, w } = l.number;
    const x = left + w / 2;
    // 數字照實際寬度縮，兩邊至少各留半格，不會黏到框
    const room = w - Math.max(14, l.you.cell * 1.4);
    const n = String(nth);
    const word = Math.max(18, u * 1.1);
    const size = fitSize(g, n, Math.max(30, u * 2.4), room, DISPLAY);
    let at = y + word * 0.6;
    text(g, '第', x, at, word, INK.black, DISPLAY, 'center');
    text(g, n, x, (at += word * 0.65 + size * 0.55), size, INK.black, DISPLAY, 'center');
    text(g, '塊', x, (at += word * 0.65 + size * 0.55), word, INK.black, DISPLAY, 'center');
    drawPiece(g, decision.current, x, at + word * 0.6 + u * 1.4, Math.round(Math.min(u * 0.5, room / 4)), 'paper', p.scale);
  }

  // 剪下來貼上去的紙條。太長先縮，縮到看不清楚就從逗號折成兩行
  const line = l.tall ? `第${nth}塊　${why}` : why;
  g.save();
  g.translate(l.strip.x, l.strip.y);
  g.rotate(-0.018);
  const widest = (lines: string[], size: number) => {
    g.font = typeFace(line, size, LABEL);
    return Math.max(...lines.map((s) => g.measureText(s).width)) + typeSize(size) * 1.4;
  };
  // 一格一格縮而不是照比例算：縮過 28px 會換成比較寬的小字
  const fit = (lines: string[]) => {
    for (let size = Math.max(SMALLEST, l.strip.size); size >= SMALLEST; size--) if (widest(lines, size) <= l.strip.max) return size;
    return 0;
  };
  let lines = [line];
  let size = fit(lines);
  if (!size && line.includes('，')) {
    lines = line.split(/(?<=，)/);
    size = fit(lines);
  }
  size ||= SMALLEST;
  const w = widest(lines, size);
  const h = typeSize(size) * (0.55 + 1.2 * lines.length);
  poly(g, [[-w / 2 + 5, -h / 2 + 6], [w / 2 + 6, -h / 2 + 5], [w / 2 + 4, h / 2 + 6], [-w / 2 + 6, h / 2 + 5]], INK.red);
  poly(g, [[-w / 2, -h / 2 + 2], [w / 2 + 2, -h / 2], [w / 2 - 2, h / 2], [-w / 2 + 3, h / 2 + 1]], INK.sheet);
  lines.forEach((s, i) => text(g, s, 0, size * (0.03 + 1.2 * (i - (lines.length - 1) / 2)), size, INK.black, LABEL, 'center'));
  g.restore();

  drawTimeline(g, l, p);
  g.globalAlpha = 1;
  drawGrain(g, l, p.scale);
}

function drawPlacement(g: Ctx, b: BoardBox, board: Cell[][], type: TetrominoType, cells: readonly Point[], theme: Theme, scale: number) {
  const { cell } = b;
  const mine = theme === 'paper';
  const frame = Math.max(2, cell * 0.2);
  if (mine) {
    g.fillStyle = INK.red;
    g.fillRect(-frame + 4, b.h + 5, b.w + frame * 2, frame);
  }
  g.fillStyle = inkOf(theme);
  g.fillRect(-frame, 0, b.w + frame * 2, b.h + frame);
  g.fillStyle = mine ? INK.sheet : INK.black;
  g.fillRect(0, 0, b.w, b.h);

  g.globalAlpha *= 0.42;
  board.forEach((row, y) => {
    if (y >= HIDDEN) row.forEach((c, x) => drawCell(g, c, x * cell, (y - HIDDEN) * cell, cell, theme, scale));
  });
  g.globalAlpha /= 0.42;
  for (const [x, y, c] of pieceCells(type, cells)) drawCell(g, c, x * cell, (y - HIDDEN) * cell, cell, theme, scale);

  // 圈出這一塊
  g.strokeStyle = INK.red;
  g.lineWidth = Math.max(2.5, cell * 0.2);
  g.lineJoin = 'miter';
  g.lineCap = 'square';
  g.beginPath();
  const has = (x: number, y: number) => cells.some(([a, c]) => a === x && c === y);
  for (const [x, y] of cells) {
    const px = x * cell;
    const py = (y - HIDDEN) * cell;
    const edge = (x0: number, y0: number, x1: number, y1: number) => {
      g.moveTo(px + x0 * cell, py + y0 * cell);
      g.lineTo(px + x1 * cell, py + y1 * cell);
    };
    if (!has(x, y - 1)) edge(0, 0, 1, 0);
    if (!has(x, y + 1)) edge(0, 1, 1, 1);
    if (!has(x - 1, y)) edge(0, 0, 0, 1);
    if (!has(x + 1, y)) edge(1, 0, 1, 1);
  }
  g.stroke();
}

function drawTimeline(g: Ctx, l: ProofLayout, p: Proof) {
  const { x, y, w, h } = l.timeline;
  const { verdicts, first, worst } = p.review;
  g.fillStyle = INK.black;
  g.fillRect(x - 3, y - 3, w + 6, h + 6);
  g.fillStyle = INK.sheet;
  g.fillRect(x, y, w, h);
  const step = w / verdicts.length;
  const bar = Math.max(1.5, Math.min(step * 0.72, l.u * 0.6));
  const max = Math.max(1, ...verdicts.map((v) => v.gap));
  const head = 9;
  const room = h - head - 8;
  verdicts.forEach((v, i) => {
    const cx = x + step * (i + 0.5);
    if (i === p.focus) {
      g.fillStyle = INK.black;
      g.fillRect(cx - Math.max(bar, 5) / 2 - 2.5, y, Math.max(bar, 5) + 5, h);
    }
    // 開根號：不然一次大失誤會把其他的都壓成看不見
    const tallness = v.same ? 3 : Math.max(5, room * Math.sqrt(v.gap / max));
    g.fillStyle = v.same ? (i === p.focus ? INK.paper : INK.gray) : INK.red;
    g.fillRect(cx - bar / 2, y + h - 4 - tallness, bar, tallness);
  });
  for (const [i, down] of [[first, true], [worst, true]] as const) {
    if (i < 0 || !down) continue;
    const cx = x + step * (i + 0.5);
    poly(g, [[cx - 5, y + 2], [cx + 5, y + 2], [cx, y + 9]], i === p.focus ? INK.paper : INK.black);
  }
}

/** 帶走用的海報，540×675 的座標，最底下印網址 */
export function drawKeepsake(g: Ctx, p: Proof, note: string) {
  const width = 540;
  const height = 675;
  const l = tall(width, height + 150, 10, 20);
  drawProof(g, { ...l, width, height }, { ...p, arrive: 1 });
  // 底下的紅黑白是斜的，字直接印上去會壓到界線：像海報的版權欄一樣留一條黑邊
  g.fillStyle = INK.black;
  g.fillRect(0, height - 44, width, 44);
  text(g, note, 16, height - 22, 17, INK.paper);
  text(g, 'wemee.github.io/game/tetris', width - 16, height - 22, 14, INK.paper, LABEL, 'right');
}
