/** 特徵向量第二張紙：一整面牆的鐘，每個藍針都去追自己的紅針 */
import { createRng, ease, reducedMotion, sound } from '@/lib/kit';
import { createPaper, reveal, type Paper } from '../../paper';
import { PENS, YELLOW, type Pt } from '../../paper/pen';
import { apply, chase, CLOCKS, slant, turn, unit, type Clock } from './eigen';
import { compact, drawCase, drawHand, drawSpring } from './eigenDraw';
import { chime, tock } from './eigenSound';

export interface Watch {
  /** 藍針真正的角度 */
  t: number;
  /** 畫面上藍針、紅針（用哪個藍針算的）走到哪了 */
  blue: number;
  red: number;
  /** 從哪裡走過來、幾秒的時候出發、一趟走幾秒 */
  from: number;
  start: number;
  pace: number;
  ring: number;
}

/** 一牆亂七八糟的時間，其中一個剛好站在倍數小的那條線上 */
export function hang(count: number, clock: Clock, seed: number): Watch[] {
  const rng = createRng(seed);
  const [strong, weak] = clock.lines;
  const odd = weak ? rng.int(0, count - 1) : -1;
  return Array.from({ length: count }, (_, i) => {
    let t = rng.range(0, 2 * Math.PI);
    // 太靠近任何一條線的重抽，不然看不出它是追過去的，也會多一個不動的
    while (strong && (Math.abs(slant(t, strong.t)) < 0.35 || Math.abs(slant(t, weak.t)) < 0.16)) t = rng.range(0, 2 * Math.PI);
    if (i === odd) t = weak.t;
    return { t, blue: t, red: t, from: t, start: 0, pace: 0.3, ring: 0 };
  });
}

/** 除了站在弱線上的，是不是都躺到最強的那條線上了 */
export function settled(wall: readonly Watch[], clock: Clock, eps = 0.02): boolean {
  const [strong, weak] = clock.lines;
  if (!strong) return false;
  return wall.every((w) => Math.abs(slant(w.t, strong.t)) < eps || (weak && Math.abs(slant(w.t, weak.t)) < 1e-9));
}

/** 示範：第幾秒各追一次、第幾秒撥回去、第幾秒重來 */
const HOPS = [0.9, 2, 3.1];
const [BACK, AGAIN] = [4.6, 6];
const TURN = 2 * Math.PI;

export function mountWall(stage: HTMLElement) {
  const [push, swap, mess] = ['chase', 'swap', 'mess'].map((n) => stage.querySelector<HTMLButtonElement>(`[data-do="${n}"]`)!);
  let clock = CLOCKS[0];
  let wall: Watch[] = [];
  let count = 0;
  let layout = { cols: 1, rows: 1, cell: 100, x: 0, y: 0 };
  let body: HTMLCanvasElement | null = null;
  let time = 0;
  let busy = false;
  let rung = false;
  /** 整面牆響過幾次 */
  let rang = 0;
  let seed = 13;
  /** 示範用的那個鐘，一碰就還回去 */
  let actor = -1;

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
    const small = compact(w, h);
    const [want, foot] = small ? [70, 64] : [98, 76];
    const cols = Math.max(Math.floor((free - 20) / want), 3);
    const cell = (free - (small ? 12 : 36)) / cols;
    const rows = Math.max(Math.floor((h - foot - 6) / cell), 2);
    layout = { cols, rows, cell, x: (free - cols * cell) / 2, y: (h - foot - rows * cell) / 2 + 2 };
    if (wall.length !== cols * rows) {
      wall = hang(cols * rows, clock, seed);
      count = 0;
      rung = false;
      actor = -1;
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
      if (i === actor) {
        g.fillStyle = YELLOW;
        g.fillRect(x + cell * 0.04, y + cell * 0.04, cell * 0.92, cell * 0.92);
      }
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
    const small = compact(p.w, p.h);
    const at = p.h - (small ? 33 : 42);
    const x = small ? 14 : 28;
    p.text(p.w < 380 ? `${count} 次` : `追了 ${count} 次`, p.inv([x, at]), { pen: 'red', size: small ? 20 : 26 });
  }

  /** 撥到 to。還在路上就再撥：直接從終點接下去，不讓人等 */
  function send(w: Watch, to: number, wait = 0, pace = 0.3): void {
    Object.assign(w, { from: w.t, t: to, start: time + wait, pace });
  }
  /** 整面牆一起撥，離按鈕近的先動，一圈一圈傳開 */
  function sendAll(from: HTMLElement, to: (w: Watch, i: number) => number, pace?: number): void {
    const [box, b] = [stage.getBoundingClientRect(), from.getBoundingClientRect()];
    wall.forEach((w, i) => {
      const [x, y] = place(i);
      send(w, to(w, i), reducedMotion() ? 0 : Math.hypot(x + box.left - b.left, y + box.top - b.top) / 2600, pace);
    });
    run();
  }

  /** 每個藍針撥到自己的紅針那裡，紅針再往前跑 */
  function advance(): void {
    count++;
    sendAll(push, (w) => chase(clock.m, w.t, clock.lines));
  }

  function step(): void {
    paper.touch();
    // 響完再按，還有一個不動的：這時候才講它是誰，先讓人自己找
    if (rang && clock.lines.length) reveal('stuck');
    // 按住不放的人，中間沒有停下來的時候，也要聽得到
    party();
    advance();
    for (let i = 0; i < 7; i++) tock(i, (i - 3) / 6, count % 2 > 0);
    if (count >= 6 && !clock.lines.length) reveal('never');
  }

  function run(): void {
    if (busy) return;
    busy = true;
    paper.play((dt) => {
      time += dt;
      let moving = false;
      wall.forEach((w) => {
        w.ring = Math.max(w.ring - dt * 0.75, 0);
        if (w.ring > 0) moving = true;
        const k = Math.min(Math.max((time - w.start) / w.pace, 0), 1);
        const k2 = Math.min(Math.max((time - w.start - w.pace * 0.55) / w.pace, 0), 1);
        w.blue = w.from + (w.t - w.from) * ease.outBack(k);
        w.red = w.from + (w.t - w.from) * ease.inOutQuad(k2);
        if (k2 < 1) moving = true;
      });
      if (moving) return;
      busy = false;
      party();
      return false;
    });
  }

  /** 都躺好了就整面牆一起響，一輪只響一次 */
  function party(): void {
    if (rung || count < 3 || !settled(wall, clock)) return;
    rung = true;
    rang++;
    for (const w of wall) w.ring = 1;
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
    send(w, w.t + 0.1);
    rung = false;
    sound.click();
    if (odd) {
      reveal('stuck');
      reveal('nudge');
    }
    run();
  });

  swap.addEventListener('click', () => {
    paper.touch();
    clock = clock === CLOCKS[0] ? CLOCKS[3] : CLOCKS[0];
    swap.textContent = clock === CLOCKS[0] ? '全換成方鐘' : '換回雙鈴鐘';
    wall = hang(wall.length, clock, ++seed);
    count = 0;
    rung = false;
    body = null;
    sound.thud({ freq: 110, gain: 0.3 });
    paper.redraw();
  });

  /** 打亂：每根針多轉一圈，停在新的時間 */
  mess.addEventListener('click', () => {
    paper.touch();
    const next = hang(wall.length, clock, ++seed);
    for (const w of wall) w.ring = 0;
    count = 0;
    rung = false;
    sendAll(mess, (w, i) => w.t + turn(w.t, next[i].t) + (i % 2 ? TURN : -TURN), 0.75);
    for (let i = 0; i < 12; i++) sound.tone({ freq: 1500 - i * 60, to: 480, type: 'triangle', attack: 0.001, release: 0.025, gain: 0.05, delay: i * 0.055, pan: (i % 5) / 2 - 1, id: `mess${i}`, gap: 100 });
  });

  arrange();
  new ResizeObserver(() => {
    arrange();
    paper.redraw();
  }).observe(stage);

  /** 離「追」最近的幾個裡，要走最遠的那個 */
  function cast(): number {
    const box = stage.getBoundingClientRect();
    const b = push.getBoundingClientRect();
    const far = (i: number) => {
      const [x, y] = place(i);
      return Math.hypot(x + layout.cell / 2 + box.left - b.left - b.width / 2, y + layout.cell / 2 + box.top - b.top);
    };
    const [strong] = clock.lines;
    const near = wall.map((_, i) => i).sort((a, b) => far(a) - far(b)).slice(0, 7);
    return near.filter((i) => chase(clock.m, wall[i].t) !== wall[i].t).sort((a, b) => Math.abs(slant(wall[b].t, strong.t)) - Math.abs(slant(wall[a].t, strong.t)))[0];
  }
  // 示範只借一個鐘，追三次再撥回去。整面牆要留到你自己按
  const mix = (a: number, b: number, k: number) => a + (b - a) * Math.min(Math.max(k, 0), 1);
  if (!reducedMotion()) paper.attract((t) => {
    if (actor < 0) actor = cast();
    const w = wall[actor];
    const u = t % AGAIN;
    push.classList.toggle('pressed', HOPS.some((h) => u > h && u < h + 0.24));
    [w.blue, w.red] = [w.t, w.t];
    if (u >= BACK) {
      const end = HOPS.reduce((x) => chase(clock.m, x), w.t);
      w.blue = w.red = mix(end, w.t, ease.inOutQuad(Math.min((u - BACK) / 0.6, 1)));
      return;
    }
    let from = w.t;
    for (const h of HOPS) {
      if (u < h) break;
      const to = chase(clock.m, from);
      w.blue = mix(from, to, ease.outBack(Math.min((u - h) / 0.3, 1)));
      w.red = mix(from, to, ease.inOutQuad(Math.min(Math.max((u - h - 0.17) / 0.3, 0), 1)));
      from = to;
    }
  });
  paper.onTouch(() => {
    push.classList.remove('pressed');
    if (wall[actor]) [wall[actor].blue, wall[actor].red] = [wall[actor].t, wall[actor].t];
    actor = -1;
  });

  return {
    paper: paper as Paper,
    step,
    place,
    get layout() { return layout; },
    get state() { return { count, rang, wall: wall.map((w) => w.t), settled: settled(wall, clock), odd: wall.findIndex((w) => !!clock.lines[1] && Math.abs(slant(w.t, clock.lines[1].t)) < 1e-9) }; },
  };
}
