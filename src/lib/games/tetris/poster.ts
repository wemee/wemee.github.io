/**
 * 海報：把一局對戰畫成一張構成主義海報。純繪圖，吃 Scene，不碰 DOM。
 *
 * 構圖是李西茨基 1919 年「紅楔子打白軍」的骨架：左邊紙色是你，右邊黑底是機器，
 * 紅楔子的尖端就是戰況，誰占上風它就往誰那邊刺。
 */
import { ease, lerp } from '@/lib/kit/juice';
import { CELLS, HIDDEN, type TetrisCore, type TetrominoType } from '../TetrisCore';
import { DISPLAY, drawCell, grain, halftone, INK, LABEL, pieceCells, setBleed, typeFace, typeSize, type Ctx, type Theme } from './ink';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BoardBox extends Box {
  cell: number;
}

export interface Layout {
  width: number;
  height: number;
  /** 直式：手機 */
  tall: boolean;
  /** 基本單位，桌機約等於你的一格 */
  u: number;
  you: BoardBox;
  machine: BoardBox;
  tape: Box & { slot: number; cell: number; count: number };
  hold: Box;
  /** 紙帶旁邊「它慢幾塊」的小旗子 */
  flag: { x: number; w: number };
  machineHold: Box | null;
  headline: Box;
  /** 單人的分數，一定在黑底上：不跟著盤面高度走，也不碰到網點圓 */
  score: Box;
  /** 操作提示 */
  tricks: Box;
  /** 黑底從哪裡開始：上緣與下緣的 x */
  split: [top: number, bottom: number];
  /** 黑底不是一條斜線切到底的時候，直接給形狀 */
  black?: [number, number][];
  wedge: { base: [number, number][]; tip: [number, number]; reach: number };
  circle: { x: number; y: number; r: number };
}

export const BAR = 52;

function fit(box: Box, cols: number, rows: number): BoardBox {
  const cell = Math.floor(Math.min(box.w / cols, box.h / rows));
  const w = cell * cols;
  const h = cell * rows;
  return { x: Math.round(box.x + (box.w - w) / 2), y: Math.round(box.y + box.h - h), w, h, cell };
}

export function layoutFor(width: number, height: number, { cols = 10, rows = 20, solo = false } = {}): Layout {
  return isTall(width, height) ? tall(width, height, cols, rows, solo) : wide(width, height, cols, rows, solo);
}

/** 直式還是橫式。tetris.astro 的 CSS 用同一條線（aspect-ratio 9/10） */
export const isTall = (width: number, height: number) => width / height < 0.9;

/**
 * 橫式的基本單位，和裝字的兩個窄欄。盤面可以跟著螢幕縮，字不行：
 * 手機橫著拿時 u 只有 14，欄寬照比例縮的話「暫放」會剩 8px。
 */
export function unitFor(width: number, height: number, columns: (u: number) => number) {
  let u = Math.floor(Math.min((height - BAR - 36) / 20.5, width / 37));
  while (u > 8 && columns(u) > width) u--;
  return u;
}
const holdWidth = (u: number) => Math.max(Math.round(2.3 * u), 48);
const flagWidth = (u: number) => Math.max(Math.round(1.55 * u), 48);
const nameWidth = (u: number) => Math.max(Math.round(1.9 * u), 28);

function wide(width: number, height: number, cols: number, rows: number, solo: boolean): Layout {
  const total = (u: number) => 31.25 * u + holdWidth(u) + flagWidth(u) + nameWidth(u);
  const u = unitFor(width, height, total);
  const ox = Math.round((width - total(u)) / 2);
  const oy = Math.round(BAR + (height - BAR - 20 * u) / 2);
  const hold = { x: ox + Math.round(6.3 * u), y: oy, w: holdWidth(u), h: holdWidth(u) };
  const area = { x: hold.x + hold.w + Math.round(0.4 * u), y: oy, w: 10 * u, h: 20 * u };
  const you = fit(area, cols, rows);
  const tape = { x: area.x + 11 * u, y: oy - 40, w: 3 * u, h: 20 * u + 80, slot: (20 * u) / 7, cell: Math.round(u * 0.6), count: 6 };
  const flag = { x: tape.x + tape.w - Math.round(0.2 * u), w: flagWidth(u) };
  const m = Math.round(u * 0.79);
  const machine = { x: flag.x + flag.w + Math.round(0.35 * u), y: oy + Math.round(1.5 * u), w: 10 * m, h: 20 * m, cell: m };
  const machineHold = { x: machine.x + machine.w + Math.round(0.5 * u), y: machine.y, w: nameWidth(u), h: nameWidth(u) };
  const scoreX = Math.max(tape.x + tape.w + Math.round(2.2 * u), machine.x);
  const score = { x: scoreX, y: oy, w: width - 64 - scoreX, h: Math.max(10 * u, 186) };
  const circle = solo ? { x: tape.x + 11.5 * u, y: oy + 18.6 * u, r: 7.8 * u } : { x: machine.x + machine.w * 0.52, y: machine.y + machine.h * 0.5, r: 8.7 * u };
  // 字放大之後三個分數會往下長到圓的旁邊，圓就往右讓
  if (solo && score.y + score.h > circle.y - circle.r) circle.x = Math.max(circle.x, score.x + 76 + circle.r);
  // 紅楔子的上緣要從左欄的數字下面過，黑字才不會壓在紅底上。你占上風時它會往前刺、上緣跟著抬高，用刺到底的位置算
  const tip: [number, number] = [machine.x - 0.6 * u, oy + 8.2 * u];
  const left = Math.min(ox - 6 * u, -u);
  const reach = 7 * u;
  const push = Math.atan2(height - 3.25 * u - tip[1], tip[0] - (left + ox + 2 * u) / 2);
  const far = [tip[0] + Math.cos(push) * reach, tip[1] - Math.sin(push) * reach];
  const clear = hold.y + hold.h + statRows(u).bottom + u * 0.3;
  const top = far[1] + ((clear - far[1]) * (far[0] - left)) / (far[0] - area.x);
  // 盤面下面放不下兩排提示就移到最右邊，在暫停鈕下面
  const below = machine.y + machine.h + Math.round(0.7 * u);
  const aside = machineHold.x + machineHold.w + u * 0.5;
  const tricks = height - below < 84 && width - aside > 104 ? { x: aside, y: 164, w: width - aside - 4, h: height - 164 } : { x: machine.x, y: below, w: Math.min(12 * u, width - machine.x - 12), h: height - below };
  return {
    width, height, tall: false, u, you, machine, tape, hold, flag, score, tricks, circle,
    machineHold: solo ? null : machineHold,
    headline: { x: ox + 1.05 * u, y: oy, w: 4.9 * u, h: 20 * u },
    // 導覽列的字是反白的，上緣要讓它整排落在黑底上（窄螢幕的導覽列比較短，讓太多會蓋到你的方塊進場的地方）
    split: [Math.min(machine.x - 0.1 * u, width - (width < 900 ? 310 : 400)), tape.x - 1.6 * u],
    // 再寬的螢幕，紅色都要從紙外面進來
    wedge: { base: [[left, Math.max(height - 11.5 * u, top)], [ox + 2 * u, height + 5 * u]], tip, reach },
  };
}

/** 盤面左邊那欄的兩個數字：字多大、排在哪（從 Hold 框的下緣算） */
function statRows(u: number) {
  const number = Math.max(24, u * 1.5);
  const label = typeSize(u * 0.56);
  const first = u * 0.85 + number / 2;
  const under = number / 2 + label * 0.75;
  const next = under + label / 2 + u * 0.75 + number / 2;
  return { number, label, first, under, next, bottom: first + next + under + label / 2 };
}

function tall(width: number, height: number, cols: number, rows: number, solo: boolean): Layout {
  const head = Math.max(64, Math.min(120, Math.round(width * 0.15)));
  const u = Math.floor(Math.min((height - BAR - head - 98) / 20, (width - 12) / 14.4));
  // 螢幕夠長就在標題和盤面之間多留一列，方塊進場時才不會躲在字後面
  const spare = height - BAR - head - 20 * u - 152;
  const top = BAR + head + 2 + Math.max(0, Math.min(u + 4, spare));
  // 平板比盤面寬：整組置中
  const left = Math.max(12, Math.round((width - 14.4 * u) / 2));
  const area = { x: left, y: top, w: 10 * u, h: 20 * u };
  const you = fit(area, cols, rows);
  const sideX = area.x + area.w + 14;
  const side = Math.min(width - sideX - 8, 4.4 * u);
  const m = Math.floor(Math.min(side / 10, (7.4 * u) / 20));
  const machine = { x: Math.round(sideX + (side - 10 * m) / 2), y: area.y + area.h - 20 * m, w: 10 * m, h: 20 * m, cell: m };
  const holdH = Math.round(2.1 * u);
  const tapeTop = area.y + holdH + 12;
  const count = 4;
  const tapeH = (solo ? area.y + area.h : machine.y - 26) - tapeTop;
  const tapeW = Math.min(side, 3.1 * u);
  const under = area.y + area.h;
  // 機器那句話印在右邊它的小盤下面。窄螢幕上提示會伸到那裡，往下讓；平板底下沒那麼高，提示也碰不到，貼著底邊就好
  const below = Math.round(Math.min(under + 1.1 * u + 16, height - 78));
  return {
    width, height, tall: true, u, you, machine,
    flag: { x: 0, w: 0 },
    score: { x: width * 0.7, y: under + Math.round(0.9 * u), w: width * 0.3 - 12, h: 90 },
    // 單人時右邊是分數，提示往左收
    tricks: solo
      ? { x: you.x, y: under + 22, w: Math.round(width * 0.66) - 8 - you.x, h: height - under - 22 }
      : { x: you.x, y: below, w: width - 12 - you.x, h: height - below },
    tape: { x: Math.round(sideX + (side - tapeW) / 2), y: tapeTop, w: tapeW, h: tapeH, slot: tapeH / (solo ? 6 : count), cell: Math.round(u * 0.56), count: solo ? 6 : count },
    hold: { x: Math.round(sideX + (side - tapeW) / 2), y: area.y, w: tapeW, h: holdH },
    machineHold: null,
    headline: { x: left, y: BAR, w: width - left - 116, h: head },
    // 右上角的搜尋與靜音是黑字：黑底要從它們下面才開始，海報歪掉時也不能蓋到
    split: [width * 1.14, width * (solo ? 0.48 : 0.54)],
    wedge: {
      base: [[-40, height - 190], [40, height + 60]],
      tip: [machine.x + 4, machine.y + machine.h * 0.45],
      reach: 3 * u,
    },
    circle: { x: machine.x + machine.w * 0.5, y: machine.y + machine.h * 0.5, r: machine.h * 0.62 },
  };
}

// ── 會動的部分。都是數字，誰改它、什麼時候改，在 director.ts ──

export interface BoardFx {
  /** 被垃圾頂上來時，盤面從下面彈上來的位移（格） */
  rise: number;
  /** 硬降砸下去的位移（px 比例，1＝四分之一格） */
  thump: number;
  smears: { type: TetrominoType; cells: readonly (readonly [number, number])[]; from: number; age: number }[];
  /** 倒塌：0 還沒，1 塌完 */
  fallen: number;
}

export const boardFx = (): BoardFx => ({ rise: 0, thump: 0, smears: [], fallen: 0 });

export interface Flight {
  from: 'you' | 'machine';
  rows: number;
  /** 0～1 */
  t: number;
}

export interface Chip {
  x: number;
  y: number;
  size: number;
  rotation: number;
  color: string;
}

export interface Headline {
  /** 大字，直排 */
  text: string;
  /** 中間換成巨大的數字：再等／3／塊 */
  count?: number;
  /** 旁邊的小字 */
  note?: string;
  tone: 'black' | 'red';
  /** 出現多久了（秒） */
  age: number;
}

export interface Scene {
  time: number;
  you: TetrisCore;
  machine: TetrisCore | null;
  fx: { you: BoardFx; machine: BoardFx };
  headline: Headline;
  /** 機器那邊的字 */
  machineName: string;
  machineNote: string;
  /** 溝留好了：哪一直行、多深 */
  well: { x: number; rows: number; top: number } | null;
  sent: number;
  level: number;
  /** 單人才有 */
  solo: { score: number; best: number; fours: number; auto: boolean } | null;
  /** 紙帶捲動：還差幾格才到位 */
  tapeSlide: number;
  /** -1 機器占上風～1 你占上風，可以超出一點（剛打中） */
  wedge: number;
  /** 弧度 */
  tilt: number;
  shake: [number, number];
  /** 剛消四行：「四」字蓋下去之後過了幾秒。side 是誰消的 */
  four: { side: 'you' | 'machine'; age: number } | null;
  flights: Flight[];
  chips: Chip[];
  /** 使用者要求減少動態效果 */
  still: boolean;
  scale: number;
}

const RAD = Math.PI / 180;

let art: { key: string; grain: CanvasPattern | null; shade: HTMLCanvasElement } | null = null;
function artFor(g: Ctx, l: Layout, scale: number) {
  const key = `${l.circle.r},${scale}`;
  if (art?.key !== key) {
    const tile = grain();
    art = {
      key,
      grain: g.createPattern(tile, 'repeat'),
      shade: halftone(l.circle.r * 2 * scale, INK.black, l.u * 0.42 * scale, 0.3, 0.04, 0.74),
    };
  }
  return art;
}

export function poly(g: Ctx, points: readonly (readonly [number, number])[], color: string) {
  g.fillStyle = color;
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  g.fill();
}

export function text(g: Ctx, s: string, x: number, y: number, size: number, color: string, font = LABEL, align: CanvasTextAlign = 'left') {
  g.font = typeFace(s, size, font);
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(s, x, y);
}

/** 照實際寬度縮到放得進 max；原本就放得下就不動 */
export function fitSize(g: Ctx, s: string, size: number, max: number, font = LABEL): number {
  g.font = typeFace(s, size, font);
  return Math.min(size, (typeSize(size) * max) / g.measureText(s).width);
}

/** 直排，x 是中線、y 是頂端。回傳排到哪裡 */
export function column(g: Ctx, s: string, x: number, y: number, size: number, color: string, font = LABEL): number {
  const step = typeSize(size) * 1.06;
  [...s].forEach((c, i) => text(g, c, x, y + step * (i + 0.5), size, color, font, 'center'));
  return y + step * s.length;
}

export function drawPoster(g: Ctx, l: Layout, s: Scene) {
  const cx = l.width / 2;
  const cy = l.height / 2;
  g.save();
  g.translate(cx + s.shake[0], cy + s.shake[1]);
  g.rotate(s.tilt);
  g.translate(-cx, -cy);
  setBleed(Math.abs(s.tilt) > 0.0005 ? 0.6 : 0);
  drawBackdrop(g, l, { wedge: s.wedge, machine: !l.tall || s.machine, scale: s.scale });
  if (s.four) drawFour(g, l, s, 'under');
  drawTape(g, l, s);
  drawHold(g, l, s);
  if (s.machine) drawMachineSide(g, l, s);
  if (s.solo) drawSoloSide(g, l, s.solo);
  drawBoard(g, l, l.you, s.you, s.fx.you, 'paper', s);
  drawFlights(g, l, s);
  drawHeadline(g, l, s);
  for (const c of s.chips) {
    g.save();
    g.translate(c.x, c.y);
    g.rotate(c.rotation);
    g.fillStyle = c.color;
    g.fillRect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6);
    g.restore();
  }
  if (s.four) drawFour(g, l, s, 'over');
  g.restore();

  drawGrain(g, l, s.scale);
}

export function drawGrain(g: Ctx, l: Layout, scale: number) {
  const { grain } = artFor(g, l, scale);
  if (!grain) return;
  g.fillStyle = grain;
  g.fillRect(0, 0, l.width, l.height);
}

export function drawBackdrop(g: Ctx, l: Layout, s: { wedge: number; machine: unknown; scale: number }) {
  const a = artFor(g, l, s.scale);
  const { u, width: w, height: h } = l;
  const far = 200;
  g.fillStyle = INK.paper;
  g.fillRect(-far, -far, w + far * 2, h + far * 2);

  // 黑的那一邊
  const lean = s.wedge * u * 0.7;
  const [top, bottom] = l.split;
  const slope = (bottom - top) / h;
  poly(g, l.black ?? [[top + lean - slope * far, -far], [w + far, -far], [w + far, h + far], [bottom + lean + slope * far, h + far]], INK.black);

  if (s.machine) {
    g.fillStyle = INK.paper;
    g.beginPath();
    g.arc(l.circle.x, l.circle.y, l.circle.r, 0, 7);
    g.fill();
    g.drawImage(a.shade, l.circle.x - l.circle.r - 1, l.circle.y - l.circle.r - 1, l.circle.r * 2 + 2, l.circle.r * 2 + 2);
  }

  // 紅楔子
  const [b0, b1] = l.wedge.base;
  const angle = Math.atan2(l.wedge.tip[1] - (b0[1] + b1[1]) / 2, l.wedge.tip[0] - (b0[0] + b1[0]) / 2);
  const push = s.wedge * l.wedge.reach;
  const tip: [number, number] = [l.wedge.tip[0] + Math.cos(angle) * push, l.wedge.tip[1] + Math.sin(angle) * push];
  poly(g, [b0, b1, tip], INK.red);

  // 沿著楔子的幾根線條與木片
  g.save();
  g.translate(b0[0], b0[1]);
  g.rotate(Math.atan2(tip[1] - b0[1], tip[0] - b0[0]));
  const length = Math.hypot(tip[0] - b0[0], tip[1] - b0[1]);
  g.fillStyle = INK.black;
  g.fillRect(length * 0.02, -u * 0.9, length * 0.21, u * 0.42);
  g.restore();
  g.save();
  g.translate(b1[0], b1[1]);
  g.rotate(Math.atan2(tip[1] - b1[1], tip[0] - b1[0]));
  g.fillStyle = INK.black;
  g.fillRect(length * 0.18, u * 0.7, length * 0.34, u * 0.5);
  g.fillStyle = INK.gray;
  g.fillRect(length * 0.3, u * 1.5, length * 0.16, u * 0.16);
  g.restore();
}

// ── 盤面 ──

export const inkOf = (theme: Theme) => (theme === 'paper' ? INK.black : INK.paper);

function drawBoard(g: Ctx, l: Layout, b: BoardBox, core: TetrisCore, fx: BoardFx, theme: Theme, s: Scene) {
  const { cell } = b;
  const ink = inkOf(theme);
  const mine = theme === 'paper';
  g.save();
  g.translate(b.x, b.y + fx.thump * cell * 0.25);

  // 紅框故意沒對準
  const frame = Math.max(2, cell * 0.17);
  g.fillStyle = INK.red;
  if (mine) {
    g.fillRect(-frame + 4, 5, frame, b.h + frame);
    g.fillRect(-frame + 4, b.h + 5, b.w + frame * 2, frame);
  }
  g.fillStyle = mine ? INK.sheet : INK.black;
  g.fillRect(0, 0, b.w, b.h);
  g.fillStyle = ink;
  g.fillRect(-frame, mine ? 0 : -frame, frame, b.h + frame * (mine ? 1 : 2));
  g.fillRect(-frame, b.h, b.w + frame * 2, frame);
  g.fillRect(b.w, mine ? 0 : -frame, frame, b.h + frame * (mine ? 1 : 2));

  // 格點只印小十字，不畫整張方格
  g.fillStyle = mine ? 'rgba(26,22,19,.2)' : 'rgba(235,223,195,.22)';
  const tick = Math.max(1, cell * 0.05);
  for (let y = 1; y < core.rows; y++) {
    for (let x = 1; x < core.cols; x++) {
      g.fillRect(x * cell - tick * 1.5, y * cell - tick / 2, tick * 3, tick);
      g.fillRect(x * cell - tick / 2, y * cell - tick * 1.5, tick, tick * 3);
    }
  }

  if (mine && s.well) drawWell(g, b, s);

  const at = (x: number, y: number): [number, number] => [x * cell, (y - HIDDEN) * cell];
  const lift = fx.rise * cell;
  const clearing = core.clearing;
  const gone = new Set(clearing?.rows);

  // 頂上來的時候，底下還沒進場的部分要被框擋住；上面不擋，方塊本來就從框外進來
  g.save();
  g.beginPath();
  g.rect(-cell, -HIDDEN * cell, b.w + cell * 2, b.h + HIDDEN * cell);
  g.clip();
  core.board.forEach((row, y) => {
    if (gone.has(y)) return;
    row.forEach((c, x) => {
      if (!c) return;
      let [px, py] = at(x, y);
      if (fx.fallen > 0) {
        const wobble = ((x * 7 + y * 13) % 11) / 11;
        const t = Math.max(0, fx.fallen * 1.5 - ((core.height - y) / core.height) * 0.5 - wobble * 0.15);
        py += t * t * b.h * 1.6;
        px += (x - core.cols / 2) * t * cell * (0.4 + wobble);
      }
      drawCell(g, c, px, py + lift, cell, theme, s.scale);
    });
  });

  // 硬降的拖尾：一條一條的墨，不是光
  for (const smear of fx.smears) {
    const t = smear.age / 0.22;
    const columns = new Map<number, number>();
    for (const [x, y] of smear.cells) columns.set(x, Math.min(columns.get(x) ?? 99, y));
    g.fillStyle = smear.type === 'I' ? INK.red : ink;
    for (const [x, y] of columns) {
      const [px, bottom] = at(x, y);
      const topY = lerp(bottom - (smear.from + 1) * cell, bottom, ease.outCubic(t));
      for (let i = 0; i < 4; i++) {
        const thin = cell * 0.09 * (1 - t);
        g.fillRect(px + cell * (0.16 + i * 0.22), topY + ((x * 5 + i * 3) % 4) * cell * 0.3, thin, Math.max(0, bottom - topY));
      }
    }
  }

  if (clearing) drawClear(g, b, core, theme);

  const piece = core.current;
  if (piece && !core.gameOver) {
    const drop = core.ghostY - piece.y;
    if (drop > 0) drawGhost(g, core.cellsOf(piece, drop), cell, piece.type, theme);
    for (const [x, y, c] of pieceCells(piece.type, core.cellsOf(piece))) drawCell(g, c, ...at(x, y), cell, theme, s.scale);
    // 快鎖住了：墨慢慢乾掉，邊框收緊
    if (mine && core.lockRatio < 1) {
      g.globalAlpha = (1 - core.lockRatio) * 0.3;
      g.fillStyle = INK.sheet;
      for (const [x, y] of core.cellsOf(piece)) g.fillRect(...at(x, y), cell, cell);
      g.globalAlpha = 1;
    }
  }
  g.restore();

  drawPending(g, b, core, theme);
  g.restore();
}

function drawGhost(g: Ctx, cells: readonly (readonly [number, number])[], cell: number, type: TetrominoType, theme: Theme) {
  const has = (x: number, y: number) => cells.some(([a, b]) => a === x && b === y);
  g.strokeStyle = type === 'I' ? INK.red : theme === 'paper' ? INK.black : INK.paper;
  g.lineWidth = Math.max(1.5, cell * 0.07);
  g.globalAlpha = 0.75;
  const inset = cell * 0.09;
  g.beginPath();
  for (const [x, y] of cells) {
    const px = x * cell;
    const py = (y - HIDDEN) * cell;
    const l = has(x - 1, y) ? 0 : inset;
    const r = has(x + 1, y) ? 0 : inset;
    const t = has(x, y - 1) ? 0 : inset;
    const b = has(x, y + 1) ? 0 : inset;
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      g.moveTo(px + x0, py + y0);
      g.lineTo(px + x1, py + y1);
    };
    if (t) line(l, t, cell - r, t);
    if (b) line(l, cell - b, cell - r, cell - b);
    if (l) line(l, t, l, cell - b);
    if (r) line(cell - r, t, cell - r, cell - b);
  }
  g.stroke();
  g.globalAlpha = 1;
}

/** 溝：留好之後，箭頭在裡面一下一下往下點 */
function drawWell(g: Ctx, b: BoardBox, s: Scene) {
  const { x, rows, top } = s.well!;
  const { cell } = b;
  const px = x * cell;
  const y0 = (top - HIDDEN) * cell;
  const beat = s.still ? 0.5 : (s.time * 1.6) % 1;
  g.fillStyle = 'rgba(217,48,26,.16)';
  g.fillRect(px, y0, cell, rows * cell);
  for (let i = 0; i < 3; i++) {
    const t = (beat + i / 3) % 1;
    const y = y0 + (rows * cell - cell * 0.5) * t;
    g.globalAlpha = Math.sin(t * Math.PI) * 0.9;
    poly(g, [[px + cell * 0.18, y], [px + cell * 0.82, y], [px + cell * 0.5, y + cell * 0.42]], INK.red);
  }
  g.globalAlpha = 1;
}

/**
 * 消一行印「一」、兩行印「二」、三行印「三」：被消掉的那幾列就是筆畫。
 * 四行輪到另一個字，見 drawFour。
 */
function drawClear(g: Ctx, b: BoardBox, core: TetrisCore, theme: Theme) {
  const { rows, left, total } = core.clearing!;
  const { cell } = b;
  const t = 1 - left / total;
  const grow = ease.outExpo(Math.min(1, t * 2.6));
  const leave = Math.max(0, (t - 0.62) / 0.38);
  const lengths = { 1: [1.12], 2: [0.72, 1.14], 3: [0.9, 0.66, 1.16], 4: [1.1, 1.1, 1.1, 1.1] }[rows.length as 1 | 2 | 3 | 4];
  rows.forEach((y, i) => {
    const length = b.w * lengths[i] * grow;
    const thick = cell * lerp(1.06, 0, ease.inCubic(leave));
    const cy = (y - HIDDEN + 0.5) * cell;
    const cx = b.w / 2;
    // 底先蓋掉，看起來是整列變成一筆
    g.fillStyle = theme === 'paper' ? INK.sheet : INK.black;
    g.fillRect(0, cy - cell / 2, b.w, cell);
    poly(
      g,
      [
        [cx - length / 2 - cell * 0.12, cy - thick * 0.42],
        [cx + length / 2 - cell * 0.1, cy - thick * 0.5],
        [cx + length / 2 + cell * 0.16, cy + thick * 0.38],
        [cx - length / 2, cy + thick * 0.46],
      ],
      INK.red,
    );
  });
}

/** 正要頂上來的垃圾，一格一列，疊在盤面外側 */
function drawPending(g: Ctx, b: BoardBox, core: TetrisCore, theme: Theme) {
  let n = 0;
  const mine = theme === 'paper';
  const w = b.cell * 0.34;
  const x = mine ? b.w + b.cell * 0.32 : -b.cell * 0.66;
  for (const g1 of core.incoming) {
    for (let i = 0; i < g1.rows && n < core.rows; i++, n++) {
      const y = b.h - (n + 1) * b.cell + 2;
      if (g1.wait > 0) {
        g.strokeStyle = INK.red;
        g.lineWidth = 2;
        g.strokeRect(x + 1, y + 1, w - 2, b.cell - 5);
      } else {
        g.fillStyle = INK.red;
        g.fillRect(x, y, w, b.cell - 3);
      }
    }
  }
}

// ── 中間那條紙帶：兩邊共用的順序 ──

export function drawPiece(g: Ctx, type: TetrominoType, cx: number, cy: number, cell: number, theme: Theme, scale: number) {
  const cells = CELLS[type][0];
  const xs = cells.map(([x]) => x);
  const ys = cells.map(([, y]) => y);
  const w = Math.max(...xs) - Math.min(...xs) + 1;
  const h = Math.max(...ys) - Math.min(...ys) + 1;
  const ox = Math.round(cx - (w / 2 + Math.min(...xs)) * cell);
  const oy = Math.round(cy - (h / 2 + Math.min(...ys)) * cell);
  for (const [x, y, c] of pieceCells(type, cells)) drawCell(g, c, ox + x * cell, oy + y * cell, cell, theme, scale);
}

function drawTape(g: Ctx, l: Layout, s: Scene) {
  const { tape, u } = l;
  g.save();
  g.translate(tape.x, tape.y);
  g.fillStyle = l.tall ? INK.black : 'rgba(26,22,19,.28)';
  g.fillRect(l.tall ? -2 : 5, l.tall ? -2 : 6, tape.w + (l.tall ? 4 : 0), tape.h + (l.tall ? 4 : 0));
  g.fillStyle = INK.sheet;
  g.fillRect(0, 0, tape.w, tape.h);
  g.beginPath();
  g.rect(0, 0, tape.w, tape.h);
  g.clip();

  const slide = s.tapeSlide * tape.slot;
  const pad = l.tall ? 0 : 40;
  if (!l.tall) {
    // 齒孔，跟著紙帶一起走
    g.fillStyle = INK.black;
    const gap = tape.slot / 4;
    for (let y = ((slide % gap) + gap) % gap - gap; y < tape.h; y += gap) {
      g.fillRect(u * 0.16, y + gap * 0.3, u * 0.2, gap * 0.4);
      g.fillRect(tape.w - u * 0.36, y + gap * 0.3, u * 0.2, gap * 0.4);
    }
  }
  const queue = s.you.queue;
  for (let i = -1; i < tape.count + 1; i++) {
    const cy = pad + tape.slot * (i + 0.5) + slide;
    if (i >= 0 && queue[i]) {
      if (queue[i] === 'I') {
        g.fillStyle = 'rgba(217,48,26,.13)';
        g.fillRect(0, cy - tape.slot / 2, tape.w, tape.slot);
      }
      drawPiece(g, queue[i], tape.w / 2, cy, tape.cell, 'paper', s.scale);
    }
    g.fillStyle = 'rgba(26,22,19,.28)';
    g.fillRect(l.tall ? 6 : u * 0.55, cy + tape.slot / 2 - 0.5, tape.w - (l.tall ? 12 : u * 1.1), 1);
  }
  g.restore();

  if (!s.machine || l.tall) return;
  // 機器拿到哪一塊了：慢的話停在最上面，快的話跑到下面去
  const ahead = s.machine.drawn - s.you.drawn;
  const row = Math.max(0, Math.min(tape.count - 0.3, ahead - 0.5 + (ahead > 0 ? s.tapeSlide : 0)));
  const { x, w } = l.flag;
  const y = tape.y + pad + tape.slot * row;
  const big = typeSize(u * 0.76);
  const small = typeSize(u * 0.54);
  const h = ahead === 0 ? big * 1.5 : (big + small) * 1.3;
  poly(g, [[x - u * 0.45, y], [x, y - h / 2], [x + w, y - h / 2], [x + w, y + h / 2], [x, y + h / 2]], INK.black);
  g.strokeStyle = INK.paper;
  g.lineWidth = 1.5;
  g.stroke();
  text(g, '它', x + w * 0.46, ahead === 0 ? y : y - small * 0.62, big, INK.paper, LABEL, 'center');
  if (ahead !== 0) text(g, `${ahead > 0 ? '快' : '慢'}${Math.abs(ahead)}`, x + w * 0.46, y + big * 0.56, small, INK.paper, LABEL, 'center');
}

function drawHold(g: Ctx, l: Layout, s: Scene) {
  const { hold, u } = l;
  g.fillStyle = INK.black;
  g.fillRect(hold.x, hold.y, hold.w, hold.h);
  if (s.you.hold) {
    g.globalAlpha = s.you.canHold ? 1 : 0.4;
    drawPiece(g, s.you.hold, hold.x + hold.w / 2, hold.y + hold.h / 2, Math.round(u * (l.tall ? 0.56 : 0.48)), 'negative', s.scale);
    g.globalAlpha = 1;
  } else {
    text(g, '暫放', hold.x + hold.w / 2, hold.y + hold.h / 2, l.tall ? 18 : u * 0.72, INK.paper, LABEL, 'center');
  }
  if (l.tall) return;
  // 數字疊在下面，沿著盤面左緣
  const x = hold.x + hold.w;
  const at = statRows(u);
  const line = (label: string, value: string, y: number) => {
    text(g, value, x, y, fitSize(g, value, at.number, hold.w * 1.1, DISPLAY), INK.black, DISPLAY, 'right');
    text(g, label, x, y + at.under, at.label, INK.black, LABEL, 'right');
  };
  const y = hold.y + hold.h + at.first;
  line(!s.machine ? '行' : hold.w < at.label * 4 ? '送出' : '送出幾行', String(s.machine ? s.sent : s.you.lines), y);
  line('速度', String(s.level), y + at.next);
}

function drawMachineSide(g: Ctx, l: Layout, s: Scene) {
  const { machine: b, u } = l;
  drawBoard(g, l, b, s.machine!, s.fx.machine, 'negative', s);
  if (l.tall) {
    text(g, s.machineNote || `機器・${s.machineName}`, b.x + b.w / 2, b.y + b.h + u * 1.1, u * 0.72, INK.paper, LABEL, 'center');
    return;
  }
  const h = l.machineHold!;
  if (s.machine!.hold) {
    g.fillStyle = INK.paper;
    g.fillRect(h.x, h.y, h.w, h.h);
  }
  if (s.machine!.hold) drawPiece(g, s.machine!.hold, h.x + h.w / 2, h.y + h.h / 2, Math.round(u * 0.4), 'paper', s.scale);
  const x = h.x + h.w / 2;
  let y = column(g, '機器', x, h.y + h.h + u * 0.7, u * 1.9, INK.paper, DISPLAY);
  y = column(g, s.machineName, x, y + u * 0.4, u * 1.05, INK.paper, LABEL);
  if (s.machineNote) column(g, s.machineNote, x, y + u * 0.6, u * 0.86, INK.paper, LABEL);
}

function drawSoloSide(g: Ctx, l: Layout, solo: NonNullable<Scene['solo']>) {
  const { u, score: box } = l;
  const top = Math.max(solo.best, solo.auto ? 0 : solo.score);
  const put = (n: number, x: number, y: number, size: number, align: CanvasTextAlign) => {
    const s = n.toLocaleString('zh-TW');
    text(g, s, x, y, fitSize(g, s, size, box.w, DISPLAY), INK.paper, DISPLAY, align);
  };
  if (l.tall) {
    const x = box.x + box.w;
    text(g, '分數', x, box.y + 10, 16, INK.paper, LABEL, 'right');
    put(solo.score, x, box.y + 38, 25, 'right');
    if (top) text(g, `最高 ${top.toLocaleString('zh-TW')}`, x, box.y + 68, 16, INK.paper, LABEL, 'right');
    return;
  }
  const rows = ([['分數', solo.score], ['最高', top], ['四行幾次', solo.fours]] as const).filter(([, n], i) => i !== 1 || n > 0);
  const step = box.h / 3;
  rows.forEach(([label, value], i) => {
    const y = box.y + step * i;
    const size = Math.max(24, u * (i === 0 ? 1.6 : 1.3));
    const name = typeSize(u * 0.72);
    text(g, label, box.x, y + name * 0.6, name, INK.paper);
    put(value, box.x, y + name * 1.35 + size / 2, size, 'left');
  });
}

/** 從這裡開始畫的東西都不准蓋到你的盤面 */
function keepOff(g: Ctx, l: Layout) {
  g.beginPath();
  g.rect(l.you.x + l.you.w + Math.max(2, l.you.cell * 0.17), -l.height, l.width * 2, l.height * 3);
  g.clip();
}

// ── 飛過去的垃圾 ──

function drawFlights(g: Ctx, l: Layout, s: Scene) {
  for (const f of s.flights) {
    const a = f.from === 'you' ? l.you : l.machine;
    const b = f.from === 'you' ? l.machine : l.you;
    const t = ease.inQuad(f.t);
    // 飛過來的疊到你盤面右邊那一條刻度上，不從盤面上飛過去：你的方塊還在掉
    const gauge = f.from === 'machine';
    g.save();
    if (gauge) keepOff(g, l);
    const x0 = a.x + a.w / 2;
    const y0 = a.y + a.h * 0.72;
    const x1 = gauge ? b.x + b.w + b.cell * 0.5 : b.x + b.w / 2;
    for (let i = 0; i < f.rows; i++) {
      const lag = Math.max(0, Math.min(1, t * 1.25 - i * 0.05));
      if (lag <= 0 || lag >= 1) continue;
      const x = lerp(x0, x1, lag);
      const y1 = gauge ? b.y + b.h - (i + 0.5) * b.cell : b.y + b.h * 0.9;
      const y = lerp(y0, y1, lag) - Math.sin(lag * Math.PI) * l.u * (l.tall ? 3 : 4.5) + i * a.cell * 0.7 * (gauge ? 1 - lag : 1);
      const w = lerp(a.w, gauge ? b.cell * 0.34 : b.w, lag) * lerp(0.9, 0.7, Math.sin(lag * Math.PI));
      g.save();
      g.translate(x, y);
      g.rotate(lerp(0, f.from === 'you' ? 0.5 : -0.5, Math.sin(lag * Math.PI)));
      g.fillStyle = f.from === 'you' ? INK.red : INK.black;
      const thick = lerp(a.cell, b.cell, lag) * 0.62;
      g.fillRect(-w / 2, -thick / 2, w, thick);
      if (f.from === 'machine') {
        g.strokeStyle = INK.paper;
        g.lineWidth = 1.5;
        g.strokeRect(-w / 2, -thick / 2, w, thick);
      }
      g.restore();
    }
    g.restore();
  }
}

// ── 大字 ──

/** 墨和紅版沒對準 */
export function printed(g: Ctx, s: string, x: number, y: number, size: number, tone: 'black' | 'red', align: CanvasTextAlign = 'center') {
  const off = Math.max(1.5, size * 0.028);
  text(g, s, x + off, y + off, size, tone === 'red' ? INK.black : INK.red, DISPLAY, align);
  text(g, s, x, y, size, tone === 'red' ? INK.red : INK.black, DISPLAY, align);
}

export function drawHeadline(g: Ctx, l: Layout, s: Pick<Scene, 'headline' | 'still'>) {
  const { headline: box, u } = l;
  const head = s.headline;
  const pop = s.still ? 1 : ease.outBack(Math.min(1, head.age / 0.22));
  g.save();
  if (l.tall) {
    g.translate(box.x, box.y + box.h / 2);
    g.rotate(-3.2 * RAD);
    g.scale(lerp(1.25, 1, pop), lerp(1.25, 1, pop));
    const parts = head.count === undefined ? [...head.text].map((c) => [c, 1] as const) : ([['再', 0.78], ['等', 0.78], [String(head.count), 1.25], ['塊', 0.78]] as const);
    const size = Math.min(54, box.w / parts.reduce((n, [, k]) => n + k, 0));
    let x = 0;
    for (const [c, k] of parts) {
      printed(g, c, x + (size * k) / 2, size * (1 - k) * 0.3, size * k, head.tone);
      x += size * k;
    }
  } else {
    g.translate(box.x + box.w / 2, box.y + box.h / 2);
    g.rotate(-7 * RAD);
    g.scale(lerp(1.3, 1, pop), lerp(1.3, 1, pop));
    if (head.count !== undefined) {
      const small = u * 2.3;
      // 直排是歪的，上半截會往左倒，所以往右挪一點才不會掉出紙外
      printed(g, '再', -small * 0.52 + u * 0.35, -u * 6.6, small, head.tone);
      printed(g, '等', small * 0.52 + u * 0.35, -u * 6.6, small, head.tone);
      // 越接近，數字越大
      const big = u * lerp(8.6, 5.4, Math.min(1, (head.count - 1) / 5));
      printed(g, String(head.count), 0, -u * 0.6, big, 'black');
      printed(g, '塊', 0, u * 5.4, small * 1.1, head.tone);
    } else {
      // 直排的「一」只有一橫，照一個字的高度排會開天窗
      const chars = [...head.text];
      const tall = chars.map((c) => (c === '一' ? 0.62 : 1.04));
      const total = tall.reduce((a, b) => a + b, 0);
      const size = Math.min(u * 4.7, (box.h * 0.94) / total);
      let y = (-total / 2) * size;
      chars.forEach((c, i) => {
        printed(g, c, 0, y + (tall[i] * size) / 2, size, head.tone);
        y += tall[i] * size;
      });
    }
  }
  g.restore();
}

/**
 * 消四行：一個字拍上去、停一下、再從盤面後面掉下去。你的蓋過整張海報（那時你的盤面正停著消行）；
 * 機器的只壓在它自己那邊，因為你的方塊還在掉，溝被遮住半秒就會放錯。
 */
export function fourFor(l: Layout, side: 'you' | 'machine') {
  const b = side === 'you' ? l.you : l.machine;
  if (side === 'machine') return { x: b.x + b.w / 2, y: b.y + b.h * 0.46, size: b.w };
  return l.tall
    ? { x: lerp(b.x + b.w / 2, l.width / 2, 0.6), y: b.y + b.h * 0.45, size: l.width * 0.92 }
    : { x: lerp(b.x + b.w / 2, l.width / 2, 0.42), y: l.height * 0.54, size: l.height * 0.84 };
}

function drawFour(g: Ctx, l: Layout, s: Scene, pass: 'over' | 'under') {
  const { side, age } = s.four!;
  // 你的字最後掉到盤面後面。機器的字和它的盤一樣寬，躲到後面就整個不見了，所以從前面掉下去
  const over = side === 'machine' || age < 0.62;
  if (over !== (pass === 'over')) return;
  const { x, y, size } = fourFor(l, side);
  const sink = Math.max(0, age - 0.62);
  const fall = s.still ? 0 : (sink * sink - sink * 0.12) * l.height * 2.6;
  const slam = s.still ? 1 : ease.outExpo(Math.min(1, age / 0.13));
  g.save();
  // 剛拍下來時放得很大，也不能過界
  if (side === 'machine') keepOff(g, l);
  g.translate(x, y + fall);
  g.rotate((side === 'you' ? -9 - sink * 26 : 8 + sink * 26) * RAD);
  g.scale(lerp(1.9, 1, slam), lerp(1.9, 1, slam));
  g.globalAlpha = s.still ? Math.max(0, 1 - sink * 2) : Math.min(1, slam * 1.2);
  const off = size * 0.018;
  // 字的內白要墊紙色，不然透出底下的盤面就認不出是字了
  g.fillStyle = side === 'you' ? INK.sheet : INK.black;
  g.fillRect(-size * 0.4, -size * 0.36, size * 0.8, size * 0.66);
  text(g, '四', off, off, size, side === 'you' ? INK.black : INK.red, DISPLAY, 'center');
  text(g, '四', 0, 0, size, side === 'you' ? INK.red : INK.paper, DISPLAY, 'center');
  g.restore();
}
