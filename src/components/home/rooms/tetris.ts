/** 右邊永遠留著一條溝。平常各種方塊把其他地方填滿，你點一下，長條就來了 */
import { clamp, createParticles, createShake, ease } from '@/lib/kit/juice';
import { createRng, type Rng } from '@/lib/kit/rng';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { CELLS, TETROMINO_TYPES, type Cell, type TetrominoType } from '@/lib/games/TetrisCore';
import { drawCell, forgetSprites, grain, halftone, INK, pieceCells } from '@/lib/games/tetris/ink';
import { drawBits, onTap, paper, type Room } from '../room';

const COLS = 7;
const TALL = 4;
interface Piece { type: TetrominoType; cells: [number, number, Cell][] }

/** 把溝以外的 6×4 剛好鋪滿，不用長條；回傳的順序照著丟就疊得起來 */
export function tile(rng: Rng): Piece[] {
  const grid = Array.from({ length: TALL }, () => new Array<number>(COLS - 1).fill(-1));
  const out: { type: TetrominoType; at: (readonly [number, number])[] }[] = [];
  const fill = (): boolean => {
    // 從最下面一列、最左邊的空格開始補
    for (let y = TALL - 1; y >= 0; y--) for (let x = 0; x < COLS - 1; x++) {
      if (grid[y][x] >= 0) continue;
      const tries = rng.shuffle(TETROMINO_TYPES.filter((t) => t !== 'I').flatMap((type) => CELLS[type].map((cells) => ({ type, cells }))));
      for (const { type, cells } of tries) {
        for (const [ax, ay] of cells) {
          const at = cells.map(([cx, cy]) => [cx - ax + x, cy - ay + y] as const);
          if (!at.every(([cx, cy]) => grid[cy]?.[cx] === -1)) continue;
          for (const [cx, cy] of at) grid[cy][cx] = out.length;
          out.push({ type, at });
          if (fill()) return true;
          out.pop();
          for (const [cx, cy] of at) grid[cy][cx] = -1;
        }
      }
      return false;
    }
    return true;
  };
  fill();
  // 上面壓著誰，誰就要先放
  const order: number[] = [];
  const visit = (i: number) => {
    if (order.includes(i)) return;
    for (const [x, y] of out[i].at) for (let k = y + 1; k < TALL; k++) if (grid[k][x] !== i) visit(grid[k][x]);
    order.push(i);
  };
  out.forEach((_, i) => visit(i));
  return order.map((i) => ({ type: out[i].type, cells: pieceCells(out[i].type, out[i].at) }));
}

export function mount(box: HTMLElement): Room {
  const rng = createRng();
  const shake = createShake();
  const bits = createParticles(160);
  let stack = tile(rng);
  /** 已經落地幾塊；正在掉的那塊離地幾格 */
  let laid = stack.length;
  let height = 0;
  let speed = 0;
  let wait = 0;
  /** 長條離地幾格；沒叫它就是 null */
  let long: number | null = null;
  let asked = false;
  let clear = 0;
  let clock = 0;
  let since = 9;
  let red: HTMLCanvasElement;
  let texture: HTMLCanvasElement;
  let cell = 40;
  let left = 0;
  let floor = 0;
  const bar = pieceCells('I', [0, 1, 2, 3].map((y) => [COLS - 1, y] as const));
  const top = () => floor / cell + 1;

  const land = () => {
    laid++;
    height = top();
    speed = 0;
    if (audible()) sound.thud({ freq: 90, gain: 0.22 });
  };

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight];
      cell = Math.floor((w * 0.86) / COLS);
      left = Math.round((w - cell * COLS) / 2);
      floor = Math.round(h - cell * 0.42);
      const dpr = Math.min(devicePixelRatio || 1, 2);
      forgetSprites();
      red = halftone(Math.round(w * 1.05 * dpr), INK.red, 13 * dpr, 0.35, 0.08, 0.92);
      texture = grain();
      height = laid < stack.length ? top() : 0;
    },
    update(dt) {
      clock += dt;
      since += dt;
      shake.update(dt);
      bits.update(dt);
      if (clear) {
        clear += dt;
        if (clear > 0.95) {
          clear = 0;
          stack = tile(rng);
          laid = 0;
          height = top();
          wait = 0;
        }
        return;
      }
      if (laid < stack.length) {
        // 有人在等長條就快一點疊完
        if ((wait -= dt) > 0) return;
        speed += (asked ? 420 : 70) * dt;
        height -= speed * dt;
        if (height <= 0) {
          land();
          wait = asked ? 0.03 : 0.42;
        }
        return;
      }
      if (asked && long === null) {
        long = top() + 1;
        speed = 0;
        if (audible()) sound.sweep(1200, 300, 0.24, { type: 'triangle', gain: 0.1 });
      }
      if (long === null) return;
      speed += 190 * dt;
      long -= speed * dt;
      if (long > 0) return;
      long = null;
      asked = false;
      clear = 0.001;
      since = 0;
      shake.hit(0.9);
      for (let i = 0; i < 46; i++) bits.burst({ x: left + rng.range(0, cell * COLS), y: floor - rng.range(0, cell * TALL), count: 1, speed: [80, 420], life: [0.5, 1.1], size: [3, 9], gravity: 900, spin: [-9, 9], color: [INK.red, INK.black, INK.sheet] });
      if (audible()) {
        sound.thud({ freq: 60, gain: 0.5 });
        sound.sequence(['C4', 'E4', 'G4', 'C5'], { step: 0.07, gain: 0.18 });
      }
    },
    render(g, alpha) {
      const { width: w, height: h } = sheet;
      const dpr = sheet.canvas.width / w;
      g.fillStyle = INK.paper;
      g.fillRect(0, 0, w, h);
      g.drawImage(red, w * 0.2, -w * 0.32 + Math.sin(clock * 0.4) * 8, red.width / dpr, red.height / dpr);
      g.save();
      g.translate(shake.x, shake.y);
      // 紙上的井
      g.fillStyle = INK.sheet;
      g.fillRect(left, -20, cell * COLS, floor + 20);
      g.fillStyle = 'rgba(26,22,19,.16)';
      for (let y = 1; floor - y * cell > 0; y++) for (let x = 1; x < COLS; x++) g.fillRect(left + x * cell - 1.5, floor - y * cell - 1.5, 3, 3);
      // 溝：三個往下的箭頭輪流亮
      const pit = left + (COLS - 1) * cell;
      if (!clear) {
        g.fillStyle = 'rgba(217,48,26,.18)';
        g.fillRect(pit, floor - TALL * cell, cell, TALL * cell);
        for (let i = 0; i < 3; i++) {
          g.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.cos(clock * 5 - i * 1.1));
          g.fillStyle = INK.red;
          const y = floor - TALL * cell + cell * (0.8 + i * 1.1);
          g.beginPath();
          g.moveTo(pit + cell * 0.24, y);
          g.lineTo(pit + cell * 0.76, y);
          g.lineTo(pit + cell * 0.5, y + cell * 0.34);
          g.fill();
        }
        g.globalAlpha = 1;
      }
      const base = floor - TALL * cell;
      const put = (cells: Piece['cells'], up: number) => {
        for (const [x, y, c] of cells) drawCell(g, c, left + x * cell, Math.round(base + (y - up) * cell), cell, 'paper', dpr);
      };
      if (!clear) {
        for (let i = 0; i < laid; i++) put(stack[i].cells, 0);
        if (laid < stack.length) put(stack[laid].cells, Math.max(0, height - (speed * alpha) / 60));
        if (long !== null) put(bar, Math.max(0, long - (speed * alpha) / 60));
      } else {
        // 四行一起：先反白，再從中間往兩邊收掉
        const k = clamp((clear - 0.22) / 0.4, 0, 1);
        const half = (cell * COLS * (1 - ease.inCubic(k))) / 2;
        for (let y = 0; y < TALL; y++) {
          g.fillStyle = clear < 0.22 ? (Math.floor(clear * 26) % 2 ? INK.sheet : INK.red) : y % 2 ? INK.red : INK.black;
          g.fillRect(left + (cell * COLS) / 2 - half, base + y * cell + 1, half * 2, cell - 2);
        }
      }
      g.fillStyle = INK.black;
      g.fillRect(left - 5, -20, 5, floor + 25);
      g.fillRect(left + cell * COLS, -20, 5, floor + 25);
      g.fillRect(left - 5, floor, cell * COLS + 10, 6);
      drawBits(g, bits, (p, t) => {
        g.globalAlpha = Math.min(1, (1 - t) * 2);
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        g.globalAlpha = 1;
      });
      g.restore();
      if (since < 1.5) {
        const pop = since < 0.12 ? 2 - (since / 0.12) * 1 : 1;
        g.save();
        g.translate(w / 2, h * 0.36);
        g.rotate(-0.08);
        g.scale(pop, pop);
        g.globalAlpha = clamp((1.5 - since) / 0.25, 0, 1);
        g.font = `900 ${w * 0.27}px 'Home Black', 'PingFang TC', sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.strokeStyle = INK.sheet;
        g.lineWidth = w * 0.05;
        g.strokeText('四行', 0, 0);
        g.fillStyle = INK.black;
        g.fillText('四行', 0, 0);
        g.restore();
      }
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = g.createPattern(texture, 'repeat')!;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    },
  });
  onTap(box, () => (asked = true));
  return { destroy: () => sheet.loop.destroy() };
}
