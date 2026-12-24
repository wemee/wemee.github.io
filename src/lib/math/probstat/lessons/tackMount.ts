/** 第 3 課第二幕：兩百個人各猜各的，丟一次圖釘，跟結果合不來的人改口 */
import { clamp, createRng, debug, ease, lerp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, reveal, sfx, write, type Pt } from '@/lib/math/paper';
import { betaPDF } from '../mathHelpers';
import { PENCIL_MAX, TACK, TOSS_MAX, VOICES, keeps, meanOf, peakOf, shape, stand, type Belief } from './bayes';
import { HAIRS, Sprites, drawTack, drawTally, tackRest, type Look } from './bayesArt';

interface Voice {
  hair: number;
  look: Look;
  x: number;
  y: number;
  to: Pt;
  wait: number;
  step: number;
  hop: number;
}

const FLIGHT = 0.62;
const HOP = 0.3;
/** 紅線畫好幾秒以後，改口的人才開始走 */
const SETTLE = 0.8;

export function mountTack(): void {
  const rng = createRng();
  const sprites = new Sprites();
  const button = document.querySelector<HTMLButtonElement>('#toss')!;
  const wipe = document.querySelector<HTMLButtonElement>('#tack-wipe')!;

  let pencil: Belief = { up: 0, side: 0 };
  let ink: Belief = { up: 0, side: 0 };
  /** 這次丟的，還在空中就先不算 */
  let flying: { up: boolean; t: number; quick: boolean } | null = null;
  let rested = true;
  /** 丟之前的山，和這次的結果，畫紅線用 */
  let before: { a: number; b: number; up: boolean; at: number } | null = null;
  let clock = 0;
  let plans: { at: number; run(): void }[] = [];
  let holding = false;
  let held = 0;

  const voices: Voice[] = Array.from({ length: VOICES }, () => ({ hair: rng.int(0, HAIRS - 1), look: 'plain' as Look, x: 0, y: 0, to: [0, 0] as Pt, wait: 0, step: 0, hop: 0 }));
  /** 每一欄站了誰，從下往上 */
  let columns: number[][] = [];

  const paper = createPaper('#tack', {
    grid: 'dots',
    view: { x: [0, 100], y: [0, 100], free: true },
    pad: { top: 0, bottom: 0, left: 40, right: 34 },
    label: '兩百個小人在 0 到 100% 的線上堆成一座山，每丟一次圖釘，山就往結果那邊移一點',
    draw,
  });
  /** 窄的手機和橫拿的手機都用小的那一套，不然圖釘會疊到山上 */
  const small = () => paper.w < 600 || paper.h < 430;
  const now = () => shape(pencil, ink);
  const tosses = () => ink.up + ink.side;

  function layout() {
    const s = small();
    const [x0, x1] = [paper.px([0, 0])[0], paper.px([100, 0])[0]];
    const w = x1 - x0;
    const axis = paper.h - (s ? 118 : 172);
    const room = axis - (s ? 38 : 54);
    // 山不太尖的時候剛好看得到整個人；再尖就疊擠一點，只露出頭
    const cell = Math.sqrt((room * w) / (VOICES * 1.3 * 3.6));
    const n = Math.round(w / cell);
    return { s, x0, x1, w, axis, room, n, cell: w / n, h: (w / n) * 1.5, rise: (w / n) * 1.3, tally: axis + (s ? 34 : 46), rowGap: s ? 38 : 56 };
  }
  let lay = layout();
  let layKey = '';
  /** 密度 1 有多高（px）：兩百個人疊起來的面積 */
  const scale = () => (VOICES / lay.n) * rise();
  const rise = () => Math.min(lay.rise, lay.room / Math.max(...columns.map((c) => c.length), 1));

  function seat(): void {
    const up = rise();
    columns.forEach((c, k) => c.forEach((i, row) => (voices[i].to = [lay.x0 + (k + 0.5) * lay.cell, lay.axis - row * up])));
  }

  /** 每一欄從上面數，這幾個改口了 */
  const leavers = (up: boolean) => columns.map((c, k) => c.length - Math.round(c.length * keeps((k + 0.5) / lay.n, up)));

  /** 改口的、多出來的人，去補不夠的欄；其他人不動 */
  function settle({ quick = false, leave = [] as number[] } = {}): void {
    const want = stand(now(), lay.n, VOICES);
    const loose: number[] = [];
    columns.forEach((c, k) => loose.push(...c.splice(c.length - (leave[k] ?? 0))));
    if (columns.length !== lay.n) {
      loose.push(...voices.map((_, i) => i));
      columns = want.map(() => []);
    }
    columns.forEach((c, k) => {
      while (c.length > want[k]) loose.push(c.pop()!);
    });
    loose.sort((a, b) => voices[a].x - voices[b].x);
    columns.forEach((c, k) => {
      while (c.length < want[k] && loose.length) {
        const i = loose.shift()!;
        c.push(i);
        voices[i].wait = quick ? 0 : rng.range(0, 0.3);
      }
    });
    for (const v of voices) v.look = 'plain';
    seat();
  }

  function relayout(): void {
    const key = `${paper.w}x${paper.h}x${paper.ox}`;
    if (key === layKey) return;
    layKey = key;
    lay = layout();
    columns = [];
    settle();
    for (const v of voices) {
      [v.x, v.y] = v.to;
      v.wait = v.step = 0;
      v.look = 'plain';
    }
    placeButton();
    queueMicrotask(() => Object.values(grips).forEach((g) => g.put(g.at)));
  }

  /* -------------------------------------------- 丟 */

  /** 圖釘站在山不在的那一邊。0 左、1 右，慢慢滑過去 */
  let side = 0;
  let glide = 0;
  const tackSpot = () => {
    const r = lay.s ? 27 : 54;
    const [a, b] = [lay.x0 + r * 1.9, lay.x1 - r * 1.9];
    return { x: lerp(a, b, ease.inOutCubic(glide)), floor: lay.s ? 104 : 214, r };
  };
  function placeButton(): void {
    const at = tackSpot();
    Object.assign(button.style, { left: `${at.x - at.r * 1.9}px`, top: `${at.floor - at.r * 2.4}px`, width: `${at.r * 3.8}px`, height: `${at.r * 2.4 + (lay.s ? 34 : 46)}px` });
    Object.assign(wipe.style, { left: `${clamp(at.x, lay.x0 + 50, lay.x1 - 50)}px`, top: `${at.floor + (lay.s ? 32 : 50)}px` });
  }

  function toss(quick = false): void {
    if (flying) return;
    if (tosses() >= TOSS_MAX) return wash();
    flying = { up: rng.next() < TACK, t: 0, quick };
    rested = false;
    sound.noise({ attack: 0.02, release: 0.12, gain: 0.05, filter: { type: 'bandpass', freq: 900, to: 2200, q: 1 }, id: 'throw', gap: 120 });
    if (reducedMotion()) land();
  }

  function land(): void {
    const { up, quick } = flying!;
    flying = null;
    rested = true;
    lastUp = up;
    // 針朝上是清脆的一聲，躺著是喀啦一下
    if (up) sound.tone({ freq: 2350, type: 'triangle', attack: 0.001, release: quick ? 0.06 : 0.22, gain: 0.1, id: 'ting', gap: 50 });
    else for (const d of [0, 0.06]) sound.tone({ freq: 1500 - d * 5000, type: 'triangle', attack: 0.001, release: 0.04, gain: 0.09, delay: d, id: `clack${d}`, gap: 50 });
    before = quick ? null : { ...now(), up, at: clock };
    if (quick) {
      ink = add(ink, up);
      settle({ quick: true });
    } else {
      // 紅線以上的先跳一下，再改口
      const leave = leavers(up);
      columns.forEach((c, k) =>
        c.slice(c.length - leave[k]).forEach((i) => {
          voices[i].look = 'faint';
          voices[i].hop = HOP;
        }),
      );
      after(SETTLE, () => {
        ink = add(ink, up);
        settle({ leave });
        count();
        reveal('leave');
      });
    }
    count();
  }
  let lastUp = true;
  const add = (b: Belief, up: boolean): Belief => (up ? { ...b, up: b.up + 1 } : { ...b, side: b.side + 1 });
  const after = (s: number, run: () => void) => (reducedMotion() ? run() : plans.push({ at: clock + s, run }));
  function count(): void {
    wipe.hidden = !tosses() || !paper.touched;
    if (!paper.touched) return;
    if (tosses() >= 4) reveal('beta');
    if (pencil.up + pencil.side >= 10) reveal('stubborn');
    if (tosses() >= 40) reveal('secret');
  }

  function wash(): void {
    plans = [];
    flying = null;
    rested = true;
    before = null;
    ink = { up: 0, side: 0 };
    settle();
    count();
    sfx.scratch(1);
  }

  /* -------------------------------------------- 正字：鉛筆的可以拉長 */

  const rowY = (row: 0 | 1) => lay.tally + row * lay.rowGap;
  const tallyX = () => lay.x0 + (lay.s ? 46 : 62);
  const cellOf = () => {
    const chars = Math.max(...(['up', 'side'] as const).map((k) => Math.ceil(PENCIL_MAX / 5) + Math.ceil(ink[k] / 5)));
    return Math.min(lay.s ? 17 : 28, (lay.w - (lay.s ? 40 + 84 : 62 + 150)) / (chars + 0.6));
  };
  const markOf = (k: keyof Belief): Pt => [tallyX() + (pencil[k] / 5) * cellOf() + (lay.s ? 7 : 10), rowY(k === 'up' ? 0 : 1) + cellOf() * 0.5];
  /** 手正在拉哪一排。方向鍵不算，它一次走一筆 */
  let grabbed: keyof Belief | null = null;
  const grips = {
    up: pencilGrip('up', '心裡先丟過，針朝上的次數'),
    side: pencilGrip('side', '心裡先丟過，躺著的次數'),
  };
  function pencilGrip(k: keyof Belief, label: string) {
    const from = (at: Pt) => clamp(Math.round(((paper.px(at)[0] - tallyX() - (lay.s ? 7 : 10)) / cellOf()) * 5), 0, PENCIL_MAX);
    const grip = paper.grip({
      at: [6, 10],
      label,
      step: 1,
      part: k === 'up' ? 'pa' : 'pb',
      lock: (at) => {
        const n = grabbed === k ? from(at) : pencil[k];
        const [x, y] = markOf(k);
        return paper.inv([x + ((n - pencil[k]) / 5) * cellOf(), y]);
      },
      start: () => (grabbed = k),
      move: (at) => {
        // 方向鍵不會叫 start
        const n = grabbed === k ? from(at) : pencil[k];
        if (n === pencil[k]) return;
        pencil = { ...pencil, [k]: n };
        before = null;
        settle({ quick: true });
        count();
      },
      say: () => `心裡先丟過 ${pencil[k]} 次`,
    });
    // 方向鍵：一次一筆
    grip.el.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!d) return;
      pencil = { ...pencil, [k]: clamp(pencil[k] + d * (e.shiftKey ? 5 : 1), 0, PENCIL_MAX) };
      before = null;
      settle({ quick: true });
      count();
      grip.put(grip.at);
    });
    return grip;
  }
  paper.el.addEventListener('pointerup', () => (grabbed = null), true);

  /* -------------------------------------------- 每一步 */

  paper.play((dt) => {
    clock += dt;
    const due = plans.filter((p) => p.at <= clock);
    plans = plans.filter((p) => p.at > clock);
    due.forEach((p) => p.run());
    const m = meanOf(now());
    if (m < 0.4) side = 1;
    else if (m > 0.5) side = 0;
    if (glide !== side) {
      glide = clamp(glide + Math.sign(side - glide) * (reducedMotion() ? 1 : dt / 0.7), 0, 1);
      placeButton();
    }
    if (flying && (flying.t += dt / (flying.quick ? 0.11 : FLIGHT)) >= 1) land();
    if (holding && (held += dt) > 0.4 && !flying && !plans.length && tosses() < TOSS_MAX) toss(true);
    for (const v of voices) {
      if (v.hop > 0) v.hop -= dt;
      if (v.wait > 0) {
        v.wait -= dt;
        continue;
      }
      const [gx, gy] = [v.to[0] - v.x, v.to[1] - v.y];
      const d = Math.hypot(gx, gy);
      if (d < 0.4 || reducedMotion()) {
        [v.x, v.y] = v.to;
        v.step = 0;
        continue;
      }
      const go = Math.min(Math.max(d * 8, 70) * dt, d);
      v.x += (gx / d) * go;
      v.y += (gy / d) * go;
      v.step = d > lay.cell ? v.step + dt * 18 : 0;
    }
  });

  button.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    paper.touch();
    holding = true;
    held = 0;
    toss();
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) button.addEventListener(type, () => (holding = false));
  // 鍵盤按的 click 沒有座標
  button.addEventListener('click', (e) => {
    if (e.detail) return;
    paper.touch();
    toss();
  });
  button.addEventListener('contextmenu', (e) => e.preventDefault());
  wipe.addEventListener('click', () => {
    paper.touch();
    wash();
  });
  // 第一次有人碰：把示範丟的擦掉
  paper.onTouch(wash);

  /* -------------------------------------------- 畫 */

  const line1 = (text: string, x: number, y: number, o: Parameters<typeof paper.text>[2] = {}) => paper.text(text, paper.inv([x, y]), o);

  function mountain(f: (p: number) => number, o: Parameters<typeof paper.ink>[1]): void {
    const k = scale();
    const pts: Pt[] = [];
    for (let i = 0; i <= 160; i++) {
      const p = clamp(i / 160, 0.0005, 0.9995);
      pts.push([lay.x0 + p * lay.w, Math.max(lay.axis - f(p) * k, 6)]);
    }
    paper.ink(pts, o);
  }

  function draw(): void {
    relayout();
    const { g } = paper;
    const { s, x0, x1, w, axis } = lay;
    const ab = now();

    // 沒有意見的人會怎麼想
    let freeLabel: { a: number; b: number } | null = null;
    if (pencil.up + pencil.side && tosses()) {
      const free = shape({ up: 0, side: 0 }, ink);
      mountain((p) => betaPDF(p, free.a, free.b), { pen: 'pencil', dash: [7, 6], width: 1.8, seed: 5 });
      freeLabel = free;
    }
    // 人。改口的先跳起來變淡
    for (const c of columns) for (let r = c.length - 1; r >= 0; r--) {
      const v = voices[c[r]];
      const lift = v.hop > 0 ? Math.sin((1 - v.hop / HOP) * Math.PI) * lay.h * 0.7 : 0;
      sprites.draw(g, v.x, v.y - lift, lay.h, Math.round(lay.h * 10) / 10, v.look, v.hair, v.step);
    }
    // 舊的山（鉛筆）× 這次的結果（紅線）
    if (before) {
      const age = clock - before.at;
      const fade = clamp(1 - (age - SETTLE) / 0.4, 0, 1);
      if (fade > 0) {
        const old = before;
        mountain((p) => betaPDF(p, old.a, old.b), { pen: 'pencil', width: 1.8, alpha: fade, seed: 6 });
        const k = ease.outCubic(clamp(age / 0.3, 0, 1));
        mountain((p) => betaPDF(p, old.a, old.b) * lerp(1, keeps(p, old.up), k), { pen: 'red', width: 3, alpha: fade, seed: 7 });
      }
    }

    // 尺
    paper.ink([[x0, axis + 1], [x1, axis + 1]], { pen: 'ink', width: 2.4, seed: 71 });
    for (let i = 0; i <= 10; i++) {
      const x = lerp(x0, x1, i / 10);
      paper.ink([[x, axis], [x, axis + (i % 5 ? 7 : 11)]], { pen: 'ink', width: 1.5, wobble: 0, seed: i });
      if (i % (s ? 5 : 2) === 0) line1(`${i * 10}%`, x, axis + (s ? 21 : 25), { pen: 'pencil', size: s ? 15 : 17, align: i === 0 ? 'left' : i === 10 ? 'right' : 'center' });
    }
    if (tosses() >= 40 && paper.touched) {
      const x = x0 + TACK * w;
      g.save();
      g.fillStyle = '#e2321f';
      g.beginPath();
      g.moveTo(x, axis + 2);
      g.lineTo(x - 7, axis + 15);
      g.lineTo(x + 7, axis + 15);
      g.fill();
      g.restore();
    }
    if (freeLabel) {
      // 寫在外側的山腰，才不會跟「平均猜」撞在一起
      const { a, b } = freeLabel;
      const peak = clamp(peakOf(freeLabel), 0.02, 0.98);
      const right = peak > meanOf(ab);
      let p = peak;
      while (betaPDF(p, a, b) > (s ? 0.3 : 0.55) * betaPDF(peak, a, b) && p > 0.03 && p < 0.97) p += right ? 0.01 : -0.01;
      const y = axis - Math.min(betaPDF(p, a, b) * scale(), lay.room);
      line1('沒意見的人', clamp(x0 + p * w + (right ? 10 : -10), x0 + (right ? 0 : 80), x1 - (right ? (s ? 84 : 104) : 0)), y - 10, { pen: 'pencil', size: s ? 15 : 19, align: right ? 'left' : 'right' });
    }
    drawBoard(ab);
    drawToss();
  }

  function drawBoard(ab: { a: number; b: number }): void {
    const { s, x1, x0, w } = lay;
    const cell = cellOf();
    const size = s ? 16 : 21;
    (['up', 'side'] as const).forEach((k, row) => {
      const y = rowY(row as 0 | 1);
      line1(k === 'up' ? '朝上' : '躺著', x0, y + cell * 0.5, { size });
      drawTally(paper, tallyX(), y, pencil[k], cell, 'pencil', k === 'up' ? 'pa' : 'pb');
      // 拉的地方：一支躺著的鉛筆
      const [mx, my] = markOf(k);
      drawPencil(mx, my, s ? 26 : 38);
      const start = tallyX() + (PENCIL_MAX / 5 + (s ? 1.4 : 1.2)) * cell;
      drawTally(paper, Math.max(start, mx + (s ? 34 : 50)), y, ink[k], cell, 'ink', k === 'up' ? 'h' : 't');
      if (!row && !tosses() && !(pencil.up + pencil.side)) line1(s ? '← 先在心裡丟幾次' : '← 往右拉，先在心裡丟幾次', mx + (s ? 30 : 48), y + cell * 0.5, { pen: 'pencil', size: size - 2 });
      line1(`${k === 'up' ? 'α' : 'β'} = ${num(ab[k === 'up' ? 'a' : 'b'], 0)}`, x1, y + cell * 0.5, { size, align: 'right', pen: 'red' });
    });
    // 大家平均猜多少
    const m = meanOf(ab);
    const under = columns.filter((_, k) => Math.abs((k + 0.5) / lay.n - m) * w < (s ? 58 : 84));
    const top = lay.axis - (Math.max(...under.map((c) => c.length), 1) - 1) * rise() - lay.h;
    line1(`平均猜 ${num(m * 100, 0)}%`, clamp(x0 + m * w, x0 + 60, x1 - 60), Math.max(top - (s ? 16 : 22), s ? 16 : 24), { size: s ? 20 : 28, align: 'center' });
  }

  function drawPencil(x: number, y: number, len: number): void {
    const { g } = paper;
    const t = len * 0.2;
    g.save();
    g.translate(x, y);
    g.rotate(-0.5);
    g.lineJoin = 'round';
    g.lineWidth = 1.5;
    g.strokeStyle = '#1f3a6e';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len * 0.26, -t / 2);
    g.lineTo(len, -t / 2);
    g.lineTo(len, t / 2);
    g.lineTo(len * 0.26, t / 2);
    g.closePath();
    g.fillStyle = '#fbfcfe';
    g.fill();
    g.fillStyle = '#ffc61a';
    g.fillRect(len * 0.26, -t / 2, len * 0.6, t);
    g.stroke();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len * 0.1, -t * 0.2);
    g.lineTo(len * 0.1, t * 0.2);
    g.closePath();
    g.fillStyle = '#5c6270';
    g.fill();
    g.restore();
  }

  function drawToss(): void {
    const { g } = paper;
    const { x, floor, r } = tackSpot();
    paper.ink([[x - r * 1.9, floor], [x + r * 1.9, floor]], { pen: 'pencil', width: 1.8, seed: 21 });
    if (flying) {
      const k = flying.t;
      const end = tackRest(flying.up);
      const high = flying.quick ? r * 0.7 : lay.s ? 46 : 92;
      drawTack(g, x + Math.sin(k * Math.PI) * r * 0.3, floor - end.lift * r - Math.sin(k * Math.PI) * high, r, end.turn * k + (flying.quick ? 1 : 2) * Math.PI * 2 * k);
    } else if (rested) {
      const { turn, lift } = tackRest(lastUp);
      drawTack(g, x, floor - lift * r, r, turn);
    }
    const word = tosses() >= TOSS_MAX ? '擦掉重來' : tosses() ? `丟了 ${tosses()} 次` : '點我，丟一次';
    write(g, word, clamp(x, lay.x0 + 50, lay.x1 - 50), floor + (lay.s ? 16 : 25), { size: lay.s ? 17 : 24, align: 'center' });
  }

  const inset = () => {
    paper.pad = { top: 0, bottom: 0, left: small() ? 14 : 68, right: small() ? 14 : 34 };
    paper.refit();
  };
  inset();
  new ResizeObserver(inset).observe(paper.el);

  let next = 1.2;
  paper.attract((t) => {
    if (t < next) return;
    next = t + 1.9;
    if (tosses() >= 14) wash();
    else toss();
  });
  debug(Object.assign((window.__work as object) ?? {}, { tack: { paper, toss, state: () => ({ pencil, ink, ab: now(), mean: meanOf(now()) }), many: (n: number) => { paper.touch(); for (let i = 0; i < n; i++) ink = add(ink, rng.next() < TACK); settle(); count(); }, set: (b: Belief) => { pencil = b; settle(); } } }));
}
