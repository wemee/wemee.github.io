/** 特徵向量第二張紙：一整面牆的鐘，每個藍針都去追自己的紅針 */
import { createRng, ease, reducedMotion, sound } from '@/lib/kit';
import { createPaper, reveal, type Paper } from '../../paper';
import { PENS, type Pt } from '../../paper/pen';
import { apply, chase, CLOCKS, slant, unit, type Clock } from './eigen';
import { drawCase, drawHand, drawSpring } from './eigenDraw';
import { chime, tock } from './eigenSound';

export interface Watch {
  /** 藍針真正的角度 */
  t: number;
  /** 畫面上藍針、紅針（用哪個藍針算的）走到哪了 */
  blue: number;
  red: number;
  /** 從哪裡走過來 */
  from: number;
  wait: number;
  ring: number;
}

/** 一牆亂七八糟的時間，其中一個剛好站在倍數小的那條線上 */
export function hang(count: number, clock: Clock, seed = 7): Watch[] {
  const rng = createRng(seed);
  const [strong, weak] = clock.lines;
  const odd = weak ? Math.floor(count * 0.62) : -1;
  return Array.from({ length: count }, (_, i) => {
    let t = rng.range(0, 2 * Math.PI);
    // 太靠近任何一條線的重抽，不然看不出它是追過去的，也會多一個不動的
    while (strong && (Math.abs(slant(t, strong.t)) < 0.35 || Math.abs(slant(t, weak.t)) < 0.16)) t = rng.range(0, 2 * Math.PI);
    if (i === odd) t = weak.t;
    return { t, blue: t, red: t, from: t, wait: 0, ring: 0 };
  });
}

/** 除了站在弱線上的，是不是都躺到最強的那條線上了 */
export function settled(wall: readonly Watch[], clock: Clock, eps = 0.02): boolean {
  const [strong, weak] = clock.lines;
  if (!strong) return false;
  return wall.every((w) => Math.abs(slant(w.t, strong.t)) < eps || (weak && Math.abs(slant(w.t, weak.t)) < 1e-9));
}

const MOVE = 0.3;

export function mountWall(stage: HTMLElement) {
  const [push, swap] = ['chase', 'swap'].map((n) => stage.querySelector<HTMLButtonElement>(`[data-do="${n}"]`)!);
  let clock = CLOCKS[0];
  let wall: Watch[] = [];
  let count = 0;
  let layout = { cols: 1, rows: 1, cell: 100, x: 0, y: 0 };
  let body: HTMLCanvasElement | null = null;
  let time = 0;
  let busy = false;
  let rung = false;

  const paper = createPaper(stage, {
    grid: 'square',
    view: { x: [0, 1], y: [0, 1] },
    label: '一面牆上掛滿一樣的鬧鐘，每個指的時間都不一樣',
    draw,
  });

  function arrange(): void {
    const { width: w, height: h } = stage.getBoundingClientRect();
    const side = stage.closest('[data-sheet]')?.querySelector('[data-margin]')?.getBoundingClientRect();
    const free = side && side.width < w * 0.6 ? w - side.width : w;
    const small = w < 620;
    const [want, foot] = small ? [70, 64] : [98, 76];
    const cols = Math.max(Math.floor((free - 20) / want), 3);
    const cell = (free - (small ? 12 : 36)) / cols;
    const rows = Math.max(Math.floor((h - foot - 6) / cell), 2);
    layout = { cols, rows, cell, x: (free - cols * cell) / 2, y: (h - foot - rows * cell) / 2 + 2 };
    if (wall.length !== cols * rows) {
      wall = hang(cols * rows, clock);
      count = 0;
      rung = false;
    }
    body = null;
  }

  /** 鐘殼只畫一次，貼很多次 */
  function sprite(): HTMLCanvasElement {
    if (body) return body;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    body = document.createElement('canvas');
    body.width = body.height = Math.ceil(layout.cell * dpr);
    const g = body.getContext('2d')!;
    g.scale(dpr, dpr);
    const r = layout.cell * 0.305;
    drawCase(g, { x: layout.cell / 2, y: layout.cell / 2 + r * 0.2, r, kind: clock.kind, small: true });
    return body;
  }

  const place = (i: number): Pt => [layout.x + (i % layout.cols) * layout.cell, layout.y + Math.floor(i / layout.cols) * layout.cell];

  function draw(p: Paper): void {
    const { g } = p;
    const { cell } = layout;
    const image = sprite();
    const r = cell * 0.305;
    wall.forEach((w, i) => {
      const [x, y] = place(i);
      const jolt = w.ring > 0 ? cell * 0.022 * w.ring : 0;
      const dx = Math.sin(time * 95 + i) * jolt;
      const dy = -Math.abs(Math.sin(time * 58 + i)) * jolt * 1.6;
      g.drawImage(image, x + dx, y + dy, cell, cell);
      const c: Pt = [x + dx + cell / 2, y + dy + cell / 2 + r * 0.2];
      const red = apply(clock.m, unit(w.red));
      const blue = unit(w.blue);
      const to = (q: Pt, k: number): Pt => [c[0] + q[0] * k, c[1] - q[1] * k];
      if (w.ring > 0.1) for (const s of [-1, 1]) for (let n = 0; n < 2; n++) {
        const t = unit(Math.PI / 2 - s * (0.42 + n * 0.42));
        const far = r * (1.72 + 0.12 * Math.sin(time * 60 + i + n * 2));
        g.strokeStyle = PENS.ink.color;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(...to(t, far));
        g.lineTo(...to(t, far + r * 0.26));
        g.stroke();
      }
      drawSpring(g, c, to(red, r * 0.5), { unit: r * 0.62, width: 1.7 });
      drawHand(g, c, to(blue, r * 0.9), { width: 3 });
    });
    if (!count) return;
    const small = p.w < 620;
    const at = p.h - (small ? 33 : 42);
    const x = small ? 14 : 28;
    p.text(`追了 ${count} 次`, p.inv([x, at]), { pen: 'red', size: small ? 20 : 26 });
  }

  /** 每個藍針撥到自己的紅針那裡，紅針再往前跑。離按鈕近的先動 */
  function advance(): void {
    count++;
    const box = stage.getBoundingClientRect();
    const from = push.getBoundingClientRect();
    wall.forEach((w, i) => {
      const [x, y] = place(i);
      // 還在路上就再按：直接從終點接下去，不讓人等
      w.from = w.t;
      w.t = chase(clock.m, w.t, clock.lines);
      w.wait = reducedMotion() ? 0 : Math.hypot(x + box.left - from.left, y + box.top - from.top) / 2600;
    });
    run();
  }

  function step(): void {
    paper.touch();
    advance();
    for (let i = 0; i < 7; i++) tock(i, (i - 3) / 6, count % 2 > 0);
    if (count >= 4 && clock.lines.length) reveal('stuck');
    if (count >= 6 && !clock.lines.length) reveal('never');
  }

  let clockwork = 0;
  function run(): void {
    clockwork = 0;
    if (busy) return;
    busy = true;
    paper.play((dt) => {
      clockwork += dt;
      time += dt;
      let moving = false;
      wall.forEach((w) => {
        w.ring = Math.max(w.ring - dt * 0.75, 0);
        if (w.ring > 0) moving = true;
        const k = Math.min(Math.max((clockwork - w.wait) / MOVE, 0), 1);
        const k2 = Math.min(Math.max((clockwork - w.wait - MOVE * 0.55) / MOVE, 0), 1);
        w.blue = w.from + (w.t - w.from) * ease.outBack(k);
        w.red = w.from + (w.t - w.from) * ease.inOutQuad(k2);
        if (k2 < 1) moving = true;
      });
      if (moving) return;
      busy = false;
      if (!rung && count > 2 && settled(wall, clock)) {
        rung = true;
        party();
      }
      return false;
    });
  }

  /** 整面牆一起響 */
  function party(): void {
    for (const w of wall) [w.from, w.ring] = [w.t, 1];
    if (!reducedMotion()) run();
    chime('twin', 3);
    sound.chord(['E5', 'G5', 'B5', 'E6'], { strum: 0.05, gain: 0.08, type: 'triangle' });
    reveal('same');
  }

  /* ---------------------------------------------- 按鈕、碰一下 */

  // 按住就一直追，放手那一下不要再多追一次
  let hold = 0;
  let held = false;
  push.addEventListener('click', () => {
    if (!held) step();
    held = false;
  });
  push.addEventListener('pointerdown', () => {
    clearInterval(hold);
    held = false;
    hold = window.setInterval(() => {
      held = true;
      step();
    }, 420);
  });
  for (const type of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) push.addEventListener(type, () => clearInterval(hold));

  /** 碰歪一點點：站在強線上的會自己走回來，站在弱線上的就回不來了 */
  paper.canvas.addEventListener('click', (e) => {
    const r = stage.getBoundingClientRect();
    const [c, l] = [Math.floor((e.clientX - r.left - layout.x) / layout.cell), Math.floor((e.clientY - r.top - layout.y) / layout.cell)];
    const w = wall[l * layout.cols + c];
    if (!w || c < 0 || c >= layout.cols || l < 0) return;
    const odd = !!clock.lines[1] && Math.abs(slant(w.t, clock.lines[1].t)) < 1e-9;
    w.from = w.t;
    w.t += 0.1;
    w.wait = 0;
    rung = false;
    sound.click();
    if (odd) reveal('nudge');
    run();
  });

  swap.addEventListener('click', () => {
    paper.touch();
    clock = clock === CLOCKS[0] ? CLOCKS[3] : CLOCKS[0];
    swap.textContent = clock === CLOCKS[0] ? '全換成方鐘' : '換回雙鈴鐘';
    wall = hang(wall.length, clock, 11);
    count = 0;
    rung = false;
    body = null;
    sound.thud({ freq: 110, gain: 0.3 });
    paper.redraw();
  });

  arrange();
  new ResizeObserver(() => {
    arrange();
    paper.redraw();
  }).observe(stage);

  // 捲到這裡先自己追兩步，看得出按鈕會做什麼
  paper.attract((t) => {
    if (count < 2 && t > 0.9 + count * 1.1) advance();
  }, 0);

  return {
    paper: paper as Paper,
    step,
    place,
    get layout() { return layout; },
    get state() { return { count, wall: wall.map((w) => w.t), settled: settled(wall, clock), odd: wall.findIndex((w) => !!clock.lines[1] && Math.abs(slant(w.t, clock.lines[1].t)) < 1e-9) }; },
  };
}
