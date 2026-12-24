/** 奇異值分解第一張紙的接線：拉夾子疊布、猜圖、自己的照片、自己畫 */
import { clamp, damp, onDrag, reducedMotion, sound } from '@/lib/kit';
import { createPaper, quiz, reveal, sfx, type Paper, type Pt } from '../../paper';
import { stampSize, unstamp } from './passStamp';
import { GRID, lay, stack, svd, twins, type Layers } from './svd';
import { drawScene, hang, plan, ropeAt, weave, type Cloth, type Flight, type Layout, type Rope } from './svdDraw';
import brave from './svdPics/brave.webp?url';
import cake from './svdPics/cake.webp?url';
import maze from './svdPics/maze.webp?url';
import oracle from './svdPics/oracle.webp?url';
import passport from './svdPics/passport.webp?url';

interface Title {
  name: string;
  /** 認出來之後貼在圖上的那一句 */
  say: string;
}
const PICS: (Title & { url: string })[] = [
  { url: brave, name: '挫屎勇', say: '挫屎勇，站長本人' },
  { url: passport, name: '證件照', say: '來拍證件照，墨鏡忘了拿掉' },
  { url: cake, name: '蛋糕', say: '草莓蛋糕，螞蟻正要搬' },
  { url: oracle, name: '神諭', say: '神諭，眼睛會亮的那個' },
  { url: maze, name: '迷宮', say: '迷宮的一角' },
];
/** 圖一律縮成這麼多格寬 */
export const SIDE = 96;

/** 任何圖 → 正中間裁成方的 → 96×96 的黑白，1 是黑 */
export function sample(image: CanvasImageSource, w: number, h: number, stretch = false): Float64Array {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, SIDE, SIDE);
  g.imageSmoothingQuality = 'high';
  const s = Math.min(w, h);
  g.drawImage(image, (w - s) / 2, (h - s) / 2, s, s, 0, 0, SIDE, SIDE);
  const px = g.getImageData(0, 0, SIDE, SIDE).data;
  const gray = Float64Array.from({ length: SIDE * SIDE }, (_, i) => (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255);
  if (!stretch) return gray.map((v) => 1 - v);
  // 照片常常灰灰的，把最暗和最亮的 2% 拉到黑和白
  const sorted = [...gray].sort((a, b) => a - b);
  const [lo, hi] = [sorted[Math.floor(sorted.length * 0.02)], sorted[Math.floor(sorted.length * 0.98)]];
  return gray.map((v) => 1 - clamp((v - lo) / Math.max(hi - lo, 0.05), 0, 1));
}

const load = (url: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const image = new Image();
    image.onload = () => ok(image);
    image.onerror = () => no(new Error('打不開這張圖'));
    image.src = url;
  });

/** 自己畫的第一張：一張笑臉，馬上看得到要幾塊布 */
const FACE = [[4, 4], [4, 5], [5, 4], [5, 5], [4, 10], [4, 11], [5, 10], [5, 11], [10, 3], [10, 12], [11, 4], [11, 11], [12, 5], [12, 6], [12, 7], [12, 8], [12, 9], [12, 10]];

const smile = Float64Array.from({ length: GRID * GRID }, (_, n) => (FACE.some(([i, j]) => i * GRID + j === n) ? 1 : 0));

export function mountSvd(stage: HTMLElement) {
  const test = quiz();
  const button = (n: string) => document.querySelector<HTMLButtonElement>(`[data-do="${n}"]`)!;
  const [main, photo, mode, start] = ['main', 'photo', 'mode', 'start'].map(button);
  const file = document.querySelector<HTMLInputElement>('[data-do="file"]')!;
  const tools = stage.querySelector<HTMLElement>('.stage-tools')!;
  const tally = document.querySelector<HTMLElement>('[data-out="tally"]')!;

  let board = false;
  let truth = false;
  let source: Float64Array = new Float64Array(SIDE * SIDE);
  let side = SIDE;
  let layers: Layers = { rows: SIDE, cols: SIDE, s: [], u: [], v: [] };
  let cloths: (Cloth | undefined)[] = [];
  let l: Layout = plan(800, 700);
  let rope: Rope = { hangs: [], stops: [], basket: null };
  let k = 0;
  let flights: Flight[] = [];
  let aim: Float64Array = source;
  let shown: Float64Array = source.slice();
  let sway: number[] = [];
  let caption = '';
  let marks: { row: boolean; at: number }[] = [];
  const wipe = new Set<number>();
  let which = 0;
  /** 紙上這張圖是誰，跟著圖一起換。沒有圖（沒載到、格子紙）就是 null */
  let title: Title | null = null;
  /** 去畫格子之前看到哪：回來直接擺回去，不用再載一次 */
  let paused: { a: Float64Array; k: number; title: Title } | null = null;
  /** 上次畫到一半的格子紙 */
  let sketch = smile;
  /** 換一次圖加一：慢慢才載好的舊圖就不要再貼上來 */
  let ticket = 0;
  let pull = 0;

  const cloth = (n: number): Cloth => (cloths[n] ??= weave(layers, n));

  const paper = createPaper(stage, {
    grid: 'square',
    view: { x: [0, 20], y: [0, 20] },
    label: '左邊一張用墨點排成的圖，右邊一塊紅藍相間的格子布，下面一條曬衣繩，掛著一塊比一塊小的布。把繩子上的木夾子往右拉，就多疊一塊',
    draw: (p) => drawScene(p, { l, layers, cloth, rope, now: shown, n: side, k, pin: p.px(pin.at)[0], grab: grab(), sway, flights, board, marks, wipe, caption }),
  });

  /* ---------------------------------------------- 版面 */

  function free(): { w: number; h: number } {
    const box = stage.getBoundingClientRect();
    const margin = stage.closest('[data-sheet]')?.querySelector('[data-margin]')?.getBoundingClientRect();
    return { w: margin && margin.width < box.width * 0.6 ? box.width - margin.width : box.width, h: box.height };
  }
  function arrange(): void {
    const { w, h } = free();
    l = plan(w, h);
    rope = hang(l, layers.s);
    stage.classList.toggle('tools-row', l.row);
    // 圖貼著左邊，靜音鈕就換到右邊
    stage.classList.toggle('tight', l.small);
    stage.classList.toggle('snug', l.row && l.tools.w < 330);
    stage.style.setProperty('--tool-x', `${l.tools.x}px`);
    stage.style.setProperty('--tool-y', `${l.tools.y}px`);
    stage.style.setProperty('--tool-w', `${l.tools.w}px`);
    aimStamp();
    pinTo(k);
  }
  /** 甲上蓋在格子紙最空的那個角，不要蓋到畫好的東西 */
  function aimStamp(): void {
    if (!board) return;
    const size = Math.min(stampSize(stage.clientWidth), l.art.w * 0.53);
    const n = Math.min(Math.ceil((size / l.art.w) * GRID), GRID);
    const inked = ([right, low]: number[]) => {
      let sum = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) sum += source[(low ? GRID - 1 - i : i) * GRID + (right ? GRID - 1 - j : j)];
      return sum;
    };
    const [right, low] = [[1, 1], [0, 1], [1, 0], [0, 0]].reduce((a, b) => (inked(b) < inked(a) ? b : a));
    stage.style.setProperty('--stamp-x', `${l.art.x + right * (l.art.w - size)}px`);
    stage.style.setProperty('--stamp-y', `${l.art.y + low * (l.art.h - size)}px`);
    stage.style.setProperty('--stamp-w', `${size}px`);
  }
  function grab(): number {
    const base = l.small ? 17 : 21;
    if (!paper.touched) return base * (1.08 + 0.2 * Math.sin(performance.now() / 290));
    return base * (pin.held ? 1.35 : pin.el.hasAttribute('data-near') ? 1.18 : 1);
  }

  /* ---------------------------------------------- 夾子 */

  const pin = paper.grip({
    at: [0, 0],
    label: '曬衣繩上的木夾子，左右拉',
    sound: false,
    lock: (at) => {
      if (!rope.stops.length) return paper.inv([l.rope.x0 + 14, l.rope.y]);
      const x = clamp(paper.px(at)[0], rope.stops[0].x, rope.stops[rope.stops.length - 1].x);
      return paper.inv([x, ropeAt(l, x)]);
    },
    move: follow,
    start: () => (pull = paper.px(pin.at)[0]),
    end: release,
    say: () => (layers.s.length ? `疊了 ${k} 塊布，一共 ${layers.s.length} 塊` : '還沒有布'),
  });
  function follow(at: Pt): void {
    const x = paper.px(at)[0];
    const best = rope.stops.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a), rope.stops[0]);
    if (!best) return;
    unstamp(stage);
    // 夾子經過的布跟著晃
    rope.hangs.forEach((h, i) => {
      if (Math.abs(h.x + h.w / 2 - x) < h.w / 2 + 12) sway[i] = clamp((sway[i] ?? 0) + (x - pull) * -0.012, -0.5, 0.5);
    });
    pull = x;
    setK(best.k);
    run();
  }
  function release(): void {
    glide(k);
    if (board || k < 2) return;
    reveal('one');
    if (k === layers.s.length) reveal('all');
  }
  // 一次走一塊布，不是走幾 px
  pin.el.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!dir || !rope.stops.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    paper.touch();
    unstamp(stage);
    const at = rope.stops.findIndex((s) => s.k === k);
    setK(rope.stops[clamp(at + dir * (e.shiftKey ? 5 : 1), 0, rope.stops.length - 1)].k);
    pinTo(k);
    if (!board && k > 1) reveal('one');
    if (k === layers.s.length && !board) reveal('all');
  }, { capture: true });

  const stopOf = (n: number) => rope.stops.find((s) => s.k >= n) ?? rope.stops[rope.stops.length - 1];
  function pinTo(n: number): void {
    const s = stopOf(n);
    pin.put(paper.inv([s?.x ?? 0, 0]));
  }
  function glide(n: number): void {
    const from = paper.px(pin.at)[0];
    const to = stopOf(n)?.x ?? from;
    void paper.tween(140, (t) => pin.held && 'held' in pin.el.dataset ? undefined : pin.put(paper.inv([from + (to - from) * t, 0])));
  }

  /* ---------------------------------------------- 疊 */

  function setK(next: number): void {
    next = clamp(next, Math.min(1, layers.s.length), layers.s.length);
    if (caption && (title || board)) {
      [truth, caption] = [false, ''];
      label();
      retarget();
      run();
    }
    if (next === k) return;
    const calm = reducedMotion();
    if (next > k) {
      // 一口氣拉很遠的時候，只讓最後幾塊飛，前面的直接到
      for (let n = Math.max(k, next - 4); n < next && n < rope.hangs.length; n++) if (!calm) flights.push({ n, k: 0 });
      if (paper.touched) flap(next);
    } else if (paper.touched) sound.noise({ release: 0.07, gain: 0.05, filter: { type: 'bandpass', freq: 1500, to: 900, q: 0.9 }, id: 'off', gap: 45 });
    flights = flights.filter((f) => f.n < next).slice(-8);
    k = next;
    retarget();
    run();
  }

  /** 布甩上去：越大塊越悶 */
  function flap(n: number): void {
    const size = Math.sqrt(layers.s[n - 1] / layers.s[0]);
    sound.noise({ attack: 0.004, release: 0.05 + 0.12 * size, gain: 0.09 + 0.14 * size, filter: { type: 'bandpass', freq: 1500 - 900 * size, q: 0.7 }, id: 'flap', gap: 45 });
    sound.tone({ freq: 230 - 90 * size, to: 90, attack: 0.002, release: 0.07, gain: 0.1 * size + 0.02, id: 'flap2', gap: 45 });
  }

  /** 還在飛的先不算 */
  function retarget(): void {
    if (truth) return void (aim = source);
    aim = stack(layers, k);
    for (const f of flights) if (f.k < 1) lay(layers, f.n, aim, -1);
  }

  let running = false;
  function run(): void {
    if (running) return;
    running = true;
    paper.play((dt) => {
      let busy = false;
      for (const f of flights) {
        const before = f.k;
        f.k += f.k < 1 ? dt * 4.6 : dt * 1.5;
        if (before < 1 && f.k >= 1 && !truth) lay(layers, f.n, aim);
      }
      flights = flights.filter((f) => f.k < 1.65);
      if (flights.length) busy = true;
      let far = 0;
      for (let i = 0; i < shown.length; i++) {
        shown[i] = damp(shown[i], aim[i], 16, dt);
        far = Math.max(far, Math.abs(shown[i] - aim[i]));
      }
      if (far > 0.004) busy = true;
      else shown.set(aim);
      sway = sway.map((v) => {
        const next = v * Math.exp(-dt * 5);
        if (Math.abs(next) > 0.004) busy = true;
        return Math.abs(next) > 0.004 ? next : 0;
      });
      if (busy) return;
      running = false;
      return false;
    });
  }

  /* ---------------------------------------------- 換圖 */

  function show(a: Float64Array, n: number, first: number, who: Title | null = null): void {
    ticket++;
    unstamp(stage);
    wipe.clear();
    title = who;
    if (side === GRID && n !== GRID) sketch = source;
    source = a;
    if (n !== side) shown = new Float64Array(n * n);
    side = n;
    layers = svd(a, n, n);
    cloths = [];
    flights = [];
    marks = [];
    [truth, caption] = [false, ''];
    k = 0;
    rope = hang(l, layers.s);
    sway = layers.s.slice(0, rope.hangs.length).map((_, i) => 0.16 * (i % 2 ? 1 : -1));
    if (first >= layers.s.length) {
      k = layers.s.length;
      retarget();
      shown.set(aim);
    } else setK(first);
    pinTo(k);
    label();
    run();
    paper.redraw();
  }

  function label(): void {
    main.textContent = board ? '擦乾淨' : truth || !title ? '換一張' : '認出來了';
    mode.textContent = board ? '回去看圖' : '自己畫一張';
    stage.classList.toggle('board', board);
  }

  async function picture(n: number): Promise<void> {
    const mine = ++ticket;
    which = n % PICS.length;
    const image = await load(PICS[which].url).catch(() => null);
    if (mine !== ticket) return;
    // 減少動態效果的人看不到示範，直接給一張看得出來的
    if (image) return show(sample(image, image.naturalWidth, image.naturalHeight), SIDE, reducedMotion() && !paper.touched ? 12 : 1, PICS[which]);
    // 舊圖一起收掉，不然會拿它去配新的答案
    show(new Float64Array(SIDE * SIDE), SIDE, 0);
    caption = '圖沒載到，按換一張';
  }

  const record = new Map<string, number>();
  main.addEventListener('click', () => {
    paper.touch();
    if (board) {
      sound.noise({ attack: 0.02, release: 0.3, gain: 0.12, filter: { type: 'bandpass', freq: 900, q: 0.6 } });
      show(new Float64Array(GRID * GRID), GRID, 0);
      return test.say('');
    }
    if (truth || !title) {
      sfx.flip();
      return void picture(which + 1);
    }
    truth = true;
    caption = title.say;
    // 同一張重看，記最早認出來的那次
    record.set(title.name, Math.min(record.get(title.name) ?? Infinity, k));
    tally.textContent = [...record].map(([name, n]) => `${name} ${n} 塊`).join('、');
    sfx.tick();
    retarget();
    run();
    label();
    reveal('guess');
  });

  photo.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    paper.touch();
    const url = URL.createObjectURL(f);
    try {
      const image = await load(url);
      board = false;
      show(sample(image, image.naturalWidth, image.naturalHeight, true), SIDE, 1, { name: '你的照片', say: '你的照片，沒有傳出去' });
    } catch {
      caption = '這張打不開，換 JPG 或 PNG';
      paper.redraw();
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  /* ---------------------------------------------- 自己畫 */

  function draw(a: Float64Array): void {
    paper.touch();
    if (title) paused = { a: source, k, title };
    board = true;
    sfx.flip();
    show(a, GRID, GRID);
  }
  mode.addEventListener('click', () => {
    if (!board) return draw(sketch);
    board = false;
    paper.touch();
    sfx.flip();
    if (paused) return show(paused.a, SIDE, paused.k, paused.title);
    show(new Float64Array(SIDE * SIDE), SIDE, 0);
    void picture(which);
  });
  start.addEventListener('click', () => {
    if (test.passed) test.reset();
    draw(new Float64Array(GRID * GRID));
    stage.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
  });

  const cellAt = (x: number, y: number): [number, number] => [Math.floor(((y - l.art.y) / l.art.h) * GRID), Math.floor(((x - l.art.x) / l.art.w) * GRID)];
  const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < GRID && j < GRID;
  /** 這一筆在塗。從黑格開始的先不決定：碰到白格是接著塗，一路都在黑格上，放手才擦掉 */
  let painting = false;
  let tries = 0;
  /** 沒抓準夾子，抓到繩子也算 */
  let pulling = false;
  const nearRope = (x: number, y: number) => {
    const [first, last] = [rope.stops[0], rope.stops[rope.stops.length - 1]];
    return !!first && x > first.x - 40 && x < last.x + 30 && Math.abs(y - l.rope.y - 6) < (l.small ? 24 : 32);
  };
  const slideTo = (x: number) => {
    pin.put(paper.inv([x, 0]));
    follow(pin.at);
  };
  onDrag(paper.canvas, {
    point: (e) => {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    },
    start: (p) => {
      if ('held' in pin.el.dataset) return false;
      const [i, j] = cellAt(p.x, p.y);
      pulling = nearRope(p.x, p.y);
      if (!pulling && (!board || !inside(i, j))) return false;
      paper.touch();
      if (pulling) {
        pull = paper.px(pin.at)[0];
        return slideTo(p.x);
      }
      painting = false;
      wipe.clear();
      stroke([[i, j]]);
    },
    move: (p) => {
      if (pulling) return slideTo(p.x);
      // 手太快會跳格，中間補起來
      const steps = Math.max(Math.ceil((Math.hypot(p.dx, p.dy) / l.art.w) * GRID * 2), 1);
      stroke(Array.from({ length: steps }, (_, s) => cellAt(p.x - (p.dx * (steps - 1 - s)) / steps, p.y - (p.dy * (steps - 1 - s)) / steps)));
    },
    end: (_, cancelled) => {
      if (pulling) return release();
      if (!cancelled) dab([...wipe].map((n) => [Math.floor(n / GRID), n % GRID]), 0);
      wipe.clear();
      grade();
    },
  });
  function stroke(cells: [number, number][]): void {
    const on = cells.filter(([i, j]) => inside(i, j));
    if (!painting && on.some(([i, j]) => !source[i * GRID + j])) painting = true;
    if (painting) {
      wipe.clear();
      return dab(on);
    }
    const before = wipe.size;
    for (const [i, j] of on) wipe.add(i * GRID + j);
    if (wipe.size > before) sfx.scratch(0.4);
    paper.redraw();
  }
  function dab(cells: [number, number][], ink = 1): void {
    const fresh = cells.filter(([i, j]) => inside(i, j) && source[i * GRID + j] !== ink);
    if (!fresh.length) return;
    const a = source.slice();
    for (const [i, j] of fresh) a[i * GRID + j] = ink;
    sfx.scratch(0.7);
    const calm = sway;
    show(a, GRID, GRID);
    sway = calm.slice(0, rope.hangs.length);
  }

  /** 每畫完一筆就改一次 */
  function grade(): void {
    const need = layers.s.length;
    const filled = source.reduce((n, v) => n + v, 0);
    if (!need) return test.say('');
    if (filled < 12) return test.say(`才 ${filled} 格，至少塗 12 格。`);
    aimStamp();
    if (need === 1 || need === 2) {
      test.check(need - 1);
      if (need === 1) reveal('rank');
      tries = 0;
      return;
    }
    if (need === GRID) {
      test.check(2);
      reveal('full');
      return;
    }
    const done = [...document.querySelectorAll('[data-goal]')].map((g) => g.classList.contains('done'));
    tries++;
    const same = twins(source);
    if (done[0] && done[1] && same && tries > 1) {
      const kind = same.row ? '橫排' : '直排';
      marks = 'empty' in same ? [{ row: same.row, at: same.empty }] : same.at.map((at) => ({ row: same.row, at }));
      test.say('empty' in same ? `${need} 塊。圈起來的${kind}是空的，省了一塊。` : `${need} 塊。圈起來的兩個${kind}一模一樣，共用一塊就夠了。`);
      paper.redraw();
      return;
    }
    test.say(tries > 3 && !done[0] ? `要 ${need} 塊。想只用 1 塊：有畫的那幾排，每一排都要長得一樣。` : `這張要 ${need} 塊。`);
  }

  /* ---------------------------------------------- 沒人碰的時候 */

  void picture(0);
  arrange();
  new ResizeObserver(() => {
    arrange();
    paper.redraw();
  }).observe(stage);
  tools.hidden = false;

  /** 一塊一塊疊到第 12 塊，停一下，收回去再來 */
  const TOP = 12;
  paper.attract((t) => {
    if (layers.s.length < TOP || board) return;
    const u = t % 9.5;
    const up = clamp((u - 0.5) / 5, 0, 1);
    const at = u < 7.8 ? 1 + (TOP - 1) * up ** 1.15 : TOP - (TOP - 1) * clamp((u - 7.8) / 1.1, 0, 1);
    const n = Math.floor(at + 1e-6);
    setK(n);
    const [a, b] = [stopOf(n), stopOf(Math.min(n + 1, TOP))];
    pin.at = paper.inv([a.x + (b.x - a.x) * (at - n), 0]);
    pin.put(pin.at);
  }, 5.6);

  return {
    paper: paper as Paper,
    pin,
    setK,
    picture,
    dab,
    grade,
    get layout() { return l; },
    get rope() { return rope; },
    get state() { return { board, truth, title: title?.name ?? null, k, which, total: layers.s.length, caption, record: [...record], s: layers.s.slice(0, 6), filled: source.reduce((n, v) => n + v, 0) }; },
  };
}
