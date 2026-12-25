/** 四個框一株蕨：接線。示範、拉角、拉邊、整個搬、點一下貼進去、換一株、鏡頭 */
import { clamp, damp, ease, lerp, reducedMotion } from '@/lib/kit';
import { createPaper, num, reveal, type Grip, type Paper, type Pt } from '../paper';
import { drawFern, isSmall, padded } from './draw';
import {
  apply, cornersOf, det, extent, framesBox, full, inFrame, morph, moveBy, pullSide, pullTip, roomy, sideOf, sizeOf, tipOf, union,
  type Affine, type Box, type Plant,
} from './ifs';
import { Ink, type Rgb } from './ink';
import { FERN, KINDS, type Kind } from './plants';
import { drip, sand } from './sounds';

/** 鏡頭：一單位幾 px，中間對著哪裡 */
interface Look { u: number; x: number; y: number }
type What = 'tip' | 'side' | 'body';

const NAMES = ['第一個框', '第二個框', '第三個框', '第四個框'];
/** 一次拖曳，整株最多長到原來的幾倍。再大紙就裝不下了 */
const GROW = 2.2;
/** 每一幀撒點最多花幾毫秒 */
const BUDGET = 6;

export function mountFern(stage: HTMLElement) {
  const ink = new Ink();
  ink.colors(FERN.colors);

  let plant: Plant = FERN;
  let colors: readonly Rgb[] = FERN.colors;
  /** 紙上這株原來是哪一株 */
  let kind: Kind = FERN;
  let on = 1;
  let over = -1;
  let held: What | null = null;
  let stuck = false;
  let paste: { k: number; t: number } | null = null;
  let beat = 0;
  let swinging = false;

  /* ---------------------------------------------- 鏡頭 */

  let look: Look = { u: 1, x: 0, y: 0 };
  /** 鏡頭和外框要慢慢過去的地方 */
  let aim: Look | null = null;
  let boxAim: Box | null = null;
  let grabbed = { u: 1, size: 1 };

  const pad = ({ w }: { w: number }) =>
    isSmall(w) ? { top: 20, bottom: 66, left: 18, right: 18 }
      // 860 以下四顆按鈕排在最下面一整排
      : { top: 30, bottom: w <= 860 ? 70 : 30, left: 24, right: 206 };

  const paper: Paper = createPaper(stage, {
    grid: 'square',
    view: FERN.box,
    pad,
    pins: () => false,
    label: '方格紙上一株細細的蕨葉，上面疊著四個平行四邊形的框：一個幾乎和整株一樣大，兩個套在最下面的左右兩片葉子上，一個扁得只剩一條線，套在莖上。每個框的角上有黃點，拉了就歪',
    draw,
  });

  /** 扣掉紙邊和四周留白，畫得到的那一塊（px） */
  function room() {
    const { top = 0, bottom = 0, left = 0, right = 0 } = paper.pad;
    const [x0, x1] = [left + paper.coveredLeft, paper.w - right - paper.covered];
    return { x0, x1, y0: top, y1: paper.h - bottom, w: x1 - x0, h: paper.h - top - bottom, cx: (x0 + x1) / 2, cy: (top + paper.h - bottom) / 2 };
  }
  function turnTo(next: Look) {
    look = next;
    const r = room();
    const [dx, dy] = [r.w / 2 / next.u, r.h / 2 / next.u];
    paper.look({ x: [next.x - dx, next.x + dx], y: [next.y - dy, next.y + dy] });
  }
  /** 整株加上四個框剛好放進去 */
  function fit(p: Plant): Look {
    const b = union(p.box, framesBox(p));
    const r = room();
    return { u: Math.min(r.w / (b.x[1] - b.x[0]), r.h / (b.y[1] - b.y[0])), x: (b.x[0] + b.x[1]) / 2, y: (b.y[0] + b.y[1]) / 2 };
  }
  /** 現在這樣看得到全部、也不會太小，就不要動 */
  function settled(p: Plant): boolean {
    const b = union(p.box, framesBox(p));
    const [x0, y0] = paper.px([b.x[0], b.y[1]]);
    const [x1, y1] = paper.px([b.x[1], b.y[0]]);
    const r = room();
    return x0 > r.x0 - 12 && x1 < r.x1 + 12 && y0 > r.y0 - 12 && y1 < r.y1 + 12 && fit(p).u < look.u * 1.3;
  }

  /** 拖著的時候：整株快跑出紙外就往後退，手底下那一點不動 */
  function backOff(at: Pt, dt: number) {
    const [fx, fy] = paper.px(at);
    const r = room();
    const b = ink.box;
    // 別讓圖長進右邊的數字；手自己伸過去了，才跟著讓到紙邊
    const right = Math.min(Math.max(r.x1, fx + 60), paper.w - 12);
    const reach: [number, number][] = [
      [right - fx, b.x[1] - at[0]], [fx - (paper.coveredLeft + 12), at[0] - b.x[0]],
      [fy - 12, b.y[1] - at[1]], [r.y1 - fy, at[1] - b.y[0]],
    ];
    const want = reach.reduce((u, [px, units]) => (units > 1e-6 ? Math.min(u, Math.max(px, 0) / units) : u), grabbed.u);
    const u = damp(look.u, Math.max(want, grabbed.u / GROW), 6, dt);
    if (Math.abs(u / look.u - 1) < 1e-4) return;
    turnTo({ u, x: at[0] + (r.cx - fx) / u, y: at[1] - (r.cy - fy) / u });
  }

  /* ---------------------------------------------- 畫 */

  let last: { plant: Plant['maps']; u: number; ox: number; oy: number; dpr: number } | null = null;
  /** 一毫秒撒得了幾點，邊撒邊量 */
  let speed = 40_000;

  function draw(p: Paper) {
    const dpr = p.g.getTransform().a || 1;
    const fresh = !last || last.plant !== plant.maps || last.u !== p.ux || last.ox !== p.ox || last.oy !== p.oy || last.dpr !== dpr;
    if (fresh) {
      ink.size(p.canvas.width, p.canvas.height);
      ink.begin(plant.maps, { scale: p.ux * dpr, ox: p.ox * dpr, oy: p.oy * dpr });
      last = { plant: plant.maps, u: p.ux, ox: p.ox, oy: p.oy, dpr };
    }
    if (ink.total < ink.plenty) {
      const n = Math.round(clamp(speed * BUDGET, 60_000, 900_000));
      const t = performance.now();
      ink.spray(n);
      speed = lerp(speed, n / Math.max(performance.now() - t, 0.3), 0.15);
      if (byHand) sand(n, ink.total / ink.plenty, !!held);
      if (ink.total < ink.plenty) run();
    }
    drawFern(p, { plant, ink, zoom: 1 / dpr, on, over, held: !!held || swinging, stuck, paste, beat: p.touched ? undefined : beat });
  }

  /* ---------------------------------------------- 動 */

  /** 這一輪墨是有人動手才灑的。示範、改視窗大小重灑的不出聲 */
  let byHand = false;
  let running = false;
  function run() {
    if (running) return;
    running = true;
    paper.play((dt) => {
      if (tick(dt)) return;
      running = byHand = false;
      return false;
    });
  }
  /** 回傳還有沒有事要做 */
  function tick(dt: number): boolean {
    if (held) backOff(dotOf(held), dt);
    if (boxAim) {
      const k = reducedMotion() ? 1 : 1 - Math.exp(-10 * dt);
      const step = (a: number, b: number) => lerp(a, b, k);
      const { box } = plant;
      const next: Box = { x: [step(box.x[0], boxAim.x[0]), step(box.x[1], boxAim.x[1])], y: [step(box.y[0], boxAim.y[0]), step(box.y[1], boxAim.y[1])] };
      const far = Math.max(...[0, 1].flatMap((i) => [Math.abs(next.x[i] - boxAim!.x[i]), Math.abs(next.y[i] - boxAim!.y[i])]));
      const done = far < sizeOf(boxAim) * 1e-3;
      plant = { ...plant, box: done ? boxAim : next };
      if (done) boxAim = null;
      sync();
    }
    if (aim) {
      const k = reducedMotion() ? 1 : 1 - Math.exp(-7 * dt);
      const u = Math.exp(lerp(Math.log(look.u), Math.log(aim.u), k));
      const next = { u, x: lerp(look.x, aim.x, k), y: lerp(look.y, aim.y, k) };
      const near = Math.abs(u / aim.u - 1) < 0.001 && Math.hypot(next.x - aim.x, next.y - aim.y) * u < 0.3;
      turnTo(near ? aim : next);
      if (near) aim = null;
    }
    return !!(held || boxAim || aim) || ink.total < ink.plenty;
  }

  /** 放手：框重新貼齊，鏡頭有需要才動 */
  function settle() {
    stuck = false;
    boxAim = roomy(extent(plant.maps));
    const then = { ...plant, box: boxAim };
    aim = settled(then) ? null : fit(then);
    run();
  }

  /* ---------------------------------------------- 拉一個框 */

  const dotOf = (what: What, k = on): Pt =>
    what === 'body' ? mover.at : apply(plant.maps[k], what === 'tip' ? tipOf(plant) : sideOf(plant, k));

  function change(k: number, m: Affine) {
    plant = { ...plant, maps: plant.maps.map((f, i) => (i === k ? m : f)) };
    KINDS.forEach((_, i) => buttons[i].setAttribute('aria-pressed', 'false'));
  }
  /** 照 make 改第 k 個框。整株會長得太大的話，就停在剛好裝得下的地方 */
  function pull(k: number, from: Pt, to: Pt, make: (to: Pt) => Affine) {
    moved++;
    pulls++;
    const fits = (m: Affine) => sizeOf(extent(plant.maps.map((f, i) => (i === k ? m : f)), 30)) <= grabbed.size * GROW;
    let m = make(to);
    stuck = full(m);
    if (!fits(m)) {
      stuck = true;
      let [lo, hi] = [0, 1];
      for (let i = 0; i < 7; i++) {
        const mid = (lo + hi) / 2;
        if (fits(make([lerp(from[0], to[0], mid), lerp(from[1], to[1], mid)]))) lo = mid;
        else hi = mid;
      }
      m = make([lerp(from[0], to[0], lo), lerp(from[1], to[1], lo)]);
    }
    if (full(m)) reveal('limit');
    change(k, m);
  }

  /** 開始拖之前長什麼樣，拿來看轉了多少、有沒有真的動 */
  let before: Affine = plant.maps[1];
  let moved = 0;
  /** 從打開到現在總共拉了幾下 */
  let pulls = 0;
  function start(k: number, what: What) {
    turn++;
    turning = false;
    byHand = true;
    choose(k);
    held = what;
    aim = boxAim = null;
    paste = null;
    moved = 0;
    before = plant.maps[k];
    grabbed = { u: look.u, size: sizeOf(extent(plant.maps)) };
    run();
  }
  function end(k: number) {
    held = null;
    if (pulls > 4) reveal('pulled');
    if (kind === FERN && k === 0 && Math.abs(det(plant.maps[0])) > 0.012) reveal('stem');
    if (kind === FERN && k === 1 && Math.abs(spun(before, plant.maps[1])) + Math.abs(spun(FERN.maps[1], plant.maps[1])) > 0.6) reveal('curl');
    settle();
    sync();
  }
  const step = ([dx, dy]: Pt, big: boolean, grip: Grip): Pt | void => {
    if (!Number.isFinite(dx)) return;
    const d = ((big ? 40 : 6) / look.u);
    return [grip.at[0] + dx * d, grip.at[1] + dy * d];
  };
  /** 點不要拖到紙外面，不然抓不回來 */
  const onPaper = (at: Pt): Pt => {
    const [x, y] = paper.px(at);
    return paper.inv([clamp(x, paper.coveredLeft + 12, paper.w - 12), clamp(y, 12, paper.h - 12)]);
  };

  const buttons = KINDS.map((k) => stage.querySelector<HTMLButtonElement>(`[data-kind="${k.id}"]`)!);

  const tips = plant.maps.map((_, k) =>
    paper.grip({
      at: apply(plant.maps[k], tipOf(plant)),
      label: `${NAMES[k]}角上的點：轉、放大縮小`,
      step,
      say: () => `轉 ${num((Math.atan2(plant.maps[k][3], plant.maps[k][1]) * 180) / Math.PI - 90, 0)} 度，長 ${num(Math.hypot(plant.maps[k][1], plant.maps[k][3]))} 倍`,
      start: () => start(k, 'tip'),
      move: (at, grip) => {
        // 按方向鍵的時候骨架不會叫 start
        if (!held) start(k, 'tip');
        const m = plant.maps[k];
        pull(k, apply(m, tipOf(plant)), onPaper(at), (to) => pullTip(m, plant, to));
        grip.at = dotOf('tip', k);
        sync(grip);
      },
      end: () => end(k),
    }));

  const side = paper.grip({
    at: apply(plant.maps[on], sideOf(plant, on)),
    label: '邊上的點：推歪、變寬變窄',
    step,
    say: () => `面積 ${num(det(plant.maps[on]))} 倍`,
    start: () => start(on, 'side'),
    move: (at, grip) => {
      if (!held) start(on, 'side');
      const m = plant.maps[on];
      pull(on, apply(m, sideOf(plant, on)), onPaper(at), (to) => pullSide(m, plant, on, to));
      grip.at = dotOf('side');
      sync(grip);
    },
    end: () => end(on),
  });

  /** 整個搬走。平常站在框的中間，按在框裡別的地方時，會先跑到手底下 */
  const mover: Grip = paper.grip({
    at: middle(on),
    label: '整個框搬走',
    step,
    say: () => `平移 ${num(plant.maps[on][4])}, ${num(plant.maps[on][5])}`,
    start: () => start(on, 'body'),
    move: (raw, grip) => {
      if (!held) start(on, 'body');
      const at = onPaper(raw);
      const m = plant.maps[on];
      const from = spot;
      pull(on, from, at, (to) => moveBy(m, [to[0] - from[0], to[1] - from[1]]));
      const now = plant.maps[on];
      spot = [from[0] + now[4] - m[4], from[1] + now[5] - m[5]];
      grip.at = spot;
      sync(grip);
    },
    end: () => {
      const k = on;
      end(k);
      if (moved < 3 && !('key' in mover.el.dataset)) stick(k);
    },
  });
  let spot: Pt = mover.at;
  mover.el.classList.add('fern-mover');
  mover.el.addEventListener('keydown', () => (mover.el.dataset.key = ''));
  mover.el.addEventListener('pointerdown', () => {
    delete mover.el.dataset.key;
    spot = mover.at;
  }, { capture: true });

  function middle(k: number): Pt {
    const { x, y } = plant.box;
    return apply(plant.maps[k], [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2]);
  }
  /** 抓點跟著框走，正被抓著的那個除外 */
  function sync(except?: Grip) {
    tips.forEach((g, k) => g !== except && (g.at = dotOf('tip', k)));
    if (side !== except) side.at = dotOf('side');
    if (mover !== except && held !== 'body') spot = mover.at = middle(on);
    paper.redraw();
  }
  function choose(k: number) {
    if (k === on) return;
    on = k;
    sync();
  }

  /** 按在哪一個框裡：疊在一起時拿小的，差不多大就拿正在講的那個 */
  function frameAt(at: Pt): number {
    let best = -1;
    let least = Infinity;
    plant.maps.forEach((m, k) => {
      const flat = cornersOf(m, plant.box).map((c) => paper.px(c));
      const q = padded(flat, 26) ?? flat;
      if (!inFrame(q, at)) return;
      const size = Math.abs(det(m)) * (k === on ? 0.6 : 1);
      if (size < least) [best, least] = [k, size];
    });
    return best;
  }
  const at = (e: MouseEvent): Pt => {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  // 骨架先看有沒有抓到黃點；沒有的話，按在框裡就是搬那個框
  paper.canvas.addEventListener('pointerdown', (e) => {
    if (e.button || held) return;
    const k = frameAt(at(e));
    if (k < 0) return;
    choose(k);
    spot = mover.at = paper.inv(at(e));
    mover.el.dataset.hand = '';
    mover.el.dispatchEvent(new PointerEvent('pointerdown', e));
  });
  paper.canvas.addEventListener('touchstart', (e) => held && e.cancelable && e.preventDefault(), { passive: false });
  paper.canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    const k = frameAt(at(e));
    if (k >= 0) paper.canvas.style.cursor = 'grab';
    if (k === over) return;
    over = k;
    paper.redraw();
  });
  paper.canvas.addEventListener('pointerleave', () => {
    over = -1;
    paper.redraw();
  });

  /* ---------------------------------------------- 點一下：整株縮進去 */

  async function stick(k: number) {
    const mine = (paste = { k, t: 0 });
    await paper.tween(1100, (t) => (mine.t = t), { ease: ease.inOutCubic });
    if (paste !== mine) return;
    paste = null;
    reveal('paste');
    paper.redraw();
  }

  /* ---------------------------------------------- 換一株 */

  /** 正在變的是第幾次。按了別的、或手抓上來，前一次就不算數 */
  let turn = 0;
  let turning = false;
  async function become(next: Kind) {
    const mine = ++turn;
    turning = true;
    paper.touch();
    paste = null;
    held = null;
    boxAim = null;
    kind = next;
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i] === next)));
    const from = plant;
    const tint = colors;
    aim = fit(next);
    run();
    await paper.tween(1500, (k) => {
      if (mine !== turn) return;
      plant = morph(from, next, k);
      // 半路上的樣子常常比頭尾都大，鏡頭看的是現在這一刻
      aim = k < 1 ? fit({ ...plant, box: union(plant.box, extent(plant.maps, 30)) }) : fit(next);
      // 紅直接混綠會變泥巴色，中間先回到藍墨水
      const wash = 0.75 * Math.sin(Math.PI * k);
      colors = next.colors.map((c, i) => c.map((v, l) => lerp(lerp(tint[i][l], v, k), next.colors[0][l], wash)) as unknown as Rgb);
      ink.colors(colors);
      sync();
    }, { ease: ease.inOutCubic });
    if (mine === turn) turning = false;
  }
  buttons.forEach((b, i) => b.addEventListener('click', () => {
    drip();
    byHand = true;
    void become(KINDS[i]);
  }));

  /* ---------------------------------------------- 沒人碰的時候自己演 */

  const LOOP = 15;
  function demo(t: number) {
    beat = t;
    const s = t % LOOP;
    const wave = (from: number, to: number, times: number) => (s < from || s > to ? 0 : Math.sin(((s - from) / (to - from)) * times * 2 * Math.PI));
    const swing = (k: number, a: number, grow = 0): Affine => {
      const [x, y] = apply(FERN.maps[k], FERN.root);
      const [tx, ty] = apply(FERN.maps[k], tipOf(FERN));
      const [c, n] = [Math.cos(a) * (1 + grow), Math.sin(a) * (1 + grow)];
      return pullTip(FERN.maps[k], FERN, [x + (tx - x) * c - (ty - y) * n, y + (tx - x) * n + (ty - y) * c]);
    };
    const now = s < 4.6 ? 1 : s < 8.6 ? 3 : Math.min(Math.floor((s - 9) / 1.35), 3);
    swinging = (s > 0.5 && s < 4.6) || (s >= 4.6 && s < 8.6);
    if (now >= 0 && now !== on) on = now;
    paste = s >= 9 && s < 9 + 4 * 1.35 ? { k: now, t: ease.inOutCubic(clamp((((s - 9) % 1.35) / 1.35) * 1.25, 0, 1)) } : null;
    const maps = FERN.maps.map((m, k) => (k === 1 ? swing(1, -0.13 * wave(0.5, 4.6, 1), 0) : k === 3 ? swing(3, 0.5 * wave(4.6, 8.6, 1), 0) : m));
    plant = s < 8.7 ? { ...FERN, maps } : FERN;
    sync();
  }

  new ResizeObserver(() => {
    aim = null;
    turnTo(fit(plant));
  }).observe(stage);
  turnTo(fit(plant));
  paper.attract(demo, 0);
  paper.onTouch(() => {
    swinging = false;
    paste = null;
    paper.redraw();
    // 點在空白的地方：示範停在一半的話，站好
    requestAnimationFrame(() => {
      if (!held && !turning && plant.maps !== FERN.maps) void become(FERN);
    });
  });
  buttons[0].setAttribute('aria-pressed', 'true');

  return {
    paper,
    ink,
    become,
    get plant() {
      return plant;
    },
    get look() {
      return look;
    },
    get speed() {
      return speed;
    },
  };
}

/** 從 m 到 n，直的那一欄轉了幾弧度 */
function spun(m: Affine, n: Affine): number {
  const t = Math.atan2(n[3], n[1]) - Math.atan2(m[3], m[1]);
  return Math.atan2(Math.sin(t), Math.cos(t));
}
