/** 投影第一幕的接線：拉迴紋針、搬圖釘、轉尺，還有三題 */
import { clamp, damp, ease, lerp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, quiz, reveal, sfx } from '../../paper';
import type { Pt } from '../../paper/pen';
import { num } from '../../paper/plot';
import { along, apart, BLIND, calm, isTwin, onRuler, slide, stretch, TWINS, ZERO, type Bead } from './projection';
import { drawDesk, holeAt, squareHandle } from './projectionDraw';

const WIDE = { view: { x: [-1.4, 8.2], y: [-1.4, 5.6] }, ruler: [-2, 9.6], legs: [3.5, 2.02], hole: 7.55, pin: [4.1, 4.6], reach: 7.3 } as const;
const SLIM = { view: { x: [-0.75, 5.65], y: [-1.15, 5.35] }, ruler: [-2, 6.5], legs: [2.9, 1.67], hole: 5.25, pin: [2.7, 4.2], reach: 5 } as const;

/** 橡皮筋「嘣」一聲：拉得越長越緊，音越高 */
export function twang(length: number, gain = 1): void {
  const f = 92 + 38 * Math.min(length, 7);
  sound.tone({ freq: f * 1.35, to: f, type: 'triangle', attack: 0.002, release: 0.42, gain: 0.3 * gain, id: 'twang', gap: 70 });
  sound.tone({ freq: f * 2.71, to: f * 2, type: 'sawtooth', attack: 0.002, release: 0.13, gain: 0.07 * gain, filter: { freq: 1500, to: 300 }, id: 'twang2', gap: 70 });
  sound.noise({ release: 0.03, gain: 0.1 * gain, filter: { type: 'bandpass', freq: 1300, q: 1.4 }, id: 'twang3', gap: 70 });
}

/** 三角板靠到迴紋針：塑膠碰鐵 */
function clack(): void {
  sound.tone({ freq: 1900, to: 1500, type: 'square', attack: 0.001, release: 0.025, gain: 0.05, filter: { freq: 4200 }, id: 'clack', gap: 90 });
  sound.thud({ freq: 210, gain: 0.22 });
  sfx.snap();
}

type Mode = 'free' | 'square' | 'zero' | 'twins';

export function mountProjection(stage: HTMLElement) {
  const test = quiz({ echo: false });
  const start = document.querySelector<HTMLButtonElement>('[data-do="start"]')!;

  let look: typeof WIDE | typeof SLIM = stage.clientWidth < 600 ? SLIM : WIDE;
  let mode: Mode = 'free';
  let turn = 0.3;
  let pinAt: Pt = [...look.pin];
  const foot = () => along(pinAt, turn);
  const bead: Bead = { at: foot(), speed: 0 };
  /** 迴紋針現在是被拿著的；fingers：用指標拿的，不是方向鍵 */
  let hand = false;
  let fingers = false;
  let letGo = 0;
  let clipOn = true;
  let hum = { size: 0, t: 0 };
  /** 三角板的直角在哪個刻度、滑過來的速度、有沒有卡進去 */
  let squareAt = bead.at + 1.7;
  let rush = 0;
  let seated = false;
  let still = 0;
  let fan: { s: number; alpha: number; gone: boolean }[] = [];
  let twins: number[] = [];
  let probe = 0;
  let words = '';
  let broken = false;
  /** 出題中場換景，手先不要動 */
  let busy = false;

  const paper = createPaper(stage, {
    grid: 'square',
    view: ({ w }) => (look = w < 600 ? SLIM : WIDE).view,
    pad: stage.clientWidth < 600 ? { top: 14, right: 12, bottom: 12, left: 12 } : { top: 20, right: 20, bottom: 20, left: 24 },
    label: '方格紙上有一把斜放的鐵尺。尺上夾著一枚迴紋針，用橡皮筋拴著紙上的圖釘；迴紋針停在離圖釘最近的地方，三角板剛好卡得進去',
    draw(p) {
      const side = stage.closest('[data-sheet]')?.querySelector('[data-margin]')?.getBoundingClientRect();
      drawDesk(p, {
        turn, pin: pinAt, still, broken, twins, probe, fan,
        ruler: look.ruler, legs: look.legs, hole: look.hole, say: words,
        clip: clipOn ? bead.at : null,
        hum: hum.size * Math.sin(hum.t * 2 * Math.PI * 14),
        square: squareAt,
        goal: mode === 'twins' || twins.length ? TWINS.shadow : undefined,
        left: side && side.width < p.w * 0.6 ? side.width : 0,
      });
    },
  });

  /* ---------------------------------------------- 橡皮筋自己動 */

  let running = false;
  function wake(): void {
    if (running) return;
    running = true;
    paper.play((dt) => {
      const more = step(dt);
      if (!more) running = false;
      return more;
    });
  }

  /** 走一步，回傳還有沒有東西在動 */
  function step(dt: number): boolean {
    const f = foot();
    if (clipOn && !hand) {
      if (reducedMotion()) Object.assign(bead, { at: f, speed: 0 });
      else slide(bead, f, dt);
      if (calm(bead, f) && Math.abs(bead.speed) < 0.05 && Math.abs(bead.at - f) < 0.004) Object.assign(bead, { at: f, speed: 0 });
      clip.put(onRuler(turn, bead.at));
    }
    hum.t += dt;
    hum.size *= Math.exp(-dt * 4.2);
    if (hum.size < 0.15) hum.size = 0;

    // 停穩了，三角板才滑過來卡進去
    const ready = clipOn && Math.abs(bead.at - f) < 0.035 && Math.abs(bead.speed) < 0.4;
    if (ready) {
      if (!seated) {
        rush += 34 * dt;
        squareAt -= rush * dt;
        if (squareAt <= bead.at || reducedMotion()) {
          seated = true;
          clack();
          hum = { size: 3, t: 0 };
          if (paper.touched && mode === 'free') reveal('let');
        }
      }
      if (seated) squareAt = bead.at;
    } else if (clipOn) {
      // 讓到右邊去等，不要擋在橡皮筋和箭頭中間
      seated = false;
      rush = 0;
      squareAt = damp(squareAt, Math.max(bead.at, f) + 1.7, 14, dt);
    }
    const want = ready && seated ? 1 : 0;
    still = damp(still, want, want ? 9 : 16, dt);
    if (Math.abs(still - want) < 0.01) still = want;

    for (const line of fan) line.alpha = damp(line.alpha, line.gone ? 0 : 1, 9, dt);
    if (fan.some((l) => l.gone && l.alpha < 0.02)) fan = fan.filter((l) => !l.gone || l.alpha >= 0.02);
    const fading = fan.some((l) => l.gone || l.alpha < 0.98);
    return hand || (clipOn && (bead.at !== f || bead.speed !== 0 || !seated)) || hum.size > 0 || still !== want || fading;
  }

  /** 拉過的地方留一條鉛筆線 */
  let before = bead.at;
  function leave(s: number): void {
    for (let k = Math.ceil(Math.min(before, s) * 2); k <= Math.floor(Math.max(before, s) * 2); k++) {
      const at = k / 2;
      if (!fan.some((l) => l.s === at && !l.gone)) fan.push({ s: at, alpha: 0, gone: false });
    }
    before = s;
  }
  const wipe = () => fan.forEach((l) => (l.gone = true));

  const limit = (s: number) => clamp(s, look.ruler[0] + 0.3, look.reach);

  const clip = paper.grip({
    at: onRuler(turn, bead.at),
    label: '迴紋針，只能在尺上滑',
    part: 'r',
    lock: (at) => onRuler(turn, limit(along(at, turn))),
    say: () => `刻度 ${num(bead.at, 1)}，橡皮筋長 ${num(stretch(pinAt, turn, bead.at), 1)}`,
    start: () => {
      hand = fingers = true;
      before = bead.at;
    },
    move: (at) => {
      clearTimeout(letGo);
      hand = true;
      bead.at = along(at, turn);
      bead.speed = 0;
      // 靠近最短的地方會被吸住
      if (Math.abs(bead.at - foot()) < 0.07) bead.at = foot();
      leave(bead.at);
      const len = stretch(pinAt, turn, bead.at);
      sound.tone({ freq: 60 + len * 26, type: 'sawtooth', attack: 0.02, release: 0.09, gain: 0.018, filter: { freq: 420 }, id: 'creak', gap: 70 });
      wake();
    },
    end: () => {
      // 方向鍵沒有「放手」，停一下就當作放手
      clearTimeout(letGo);
      if (fingers) release();
      else letGo = window.setTimeout(release, 700);
      fingers = false;
    },
  });
  function release(): void {
    hand = false;
    const far = Math.abs(bead.at - foot());
    if (far > 0.1) {
      twang(stretch(pinAt, turn, bead.at), clamp(far / 2, 0.35, 1));
      hum = { size: clamp(far * 5, 3, 15), t: 0 };
    }
    wake();
  }

  /** 圖釘要在尺的上面、紙的裡面 */
  function keepPin([x, y]: Pt): Pt {
    const { view } = look;
    const v: Pt = [clamp(x, view.x[0] + 0.2, view.x[1] - 0.5), clamp(y, view.y[0], view.y[1] - 0.45)];
    const s = clamp(along(v, turn), look.ruler[0] + 0.6, look.reach);
    return onRuler(turn, s, Math.max(apart(v, turn), 0.6));
  }
  const pin = paper.grip({
    at: pinAt,
    label: '圖釘',
    part: 'v',
    lock: (at) => {
      const v = keepPin(at);
      // 出題的時候，剛好對準的那條線有一點吸力
      const goal = mode === 'zero' ? 0 : mode === 'twins' ? TWINS.shadow : null;
      return goal !== null && Math.abs(along(v, turn) - goal) < 0.09 ? onRuler(turn, goal, apart(v, turn)) : v;
    },
    say: () => `影子 ${num(foot(), 1)}，離尺 ${num(apart(pinAt, turn), 1)}`,
    move: (at) => {
      pinAt = at;
      wipe();
      wake();
    },
    end: () => {
      if (mode === 'free') reveal('pin');
      if (mode === 'zero') checkZero();
      if (mode === 'twins') checkTwin();
    },
  });

  /** 洞在尺邊下面多遠 */
  const rulerDrop = () => -holeAt(paper, 0, 0)[1];
  const tail = paper.grip({
    at: holeAt(paper, turn, look.hole),
    label: '尺的尾巴，抓著它轉尺',
    part: 'a',
    lock: ([x, y]) => {
      const lean = Math.atan2(rulerDrop(), look.hole);
      const most = Math.atan2(pinAt[1], pinAt[0]) - Math.asin(Math.min(0.6 / Math.hypot(...pinAt), 1));
      const t = clamp(Math.atan2(y, x) + lean, -0.12, Math.min(0.62, most));
      return holeAt(paper, t, look.hole);
    },
    say: () => `尺轉了 ${num((turn * 180) / Math.PI, 0)} 度`,
    move: ([x, y]) => {
      turn = Math.atan2(y, x) + Math.atan2(rulerDrop(), look.hole);
      clip.put(onRuler(turn, bead.at));
      wipe();
      wake();
    },
    end: () => reveal('ruler'),
  });
  const square = paper.grip({
    at: squareHandle(turn, squareAt, look.legs),
    label: '三角板，沿著尺滑',
    lock: (at) => squareHandle(turn, clamp(along(at, turn) - look.legs[1] * 0.32, 0, look.reach - 0.3), look.legs),
    say: () => `三角板在刻度 ${num(squareAt, 1)}`,
    move: (at) => {
      squareAt = along(at, turn) - look.legs[1] * 0.32;
      probe = 0;
    },
    end: () => checkSquare(),
  });
  square.show(false);

  // 尺尾巴的位置跟著畫面大小走
  new ResizeObserver(() => {
    tail.put(holeAt(paper, turn, look.hole));
    pinAt = keepPin(pinAt);
    pin.put(pinAt);
    wake();
  }).observe(stage);

  /* ---------------------------------------------- 三題 */

  const wait = (ms: number) => new Promise((done) => setTimeout(done, reducedMotion() ? Math.min(ms, 500) : ms));
  function say(text: string): void {
    words = text;
    paper.redraw();
  }

  /** 換一個擺法：尺和圖釘一起滑過去 */
  async function scene(toTurn: number, toPin: Pt): Promise<void> {
    busy = true;
    for (const g of [clip, pin, tail, square]) g.show(false);
    wipe();
    const [t0, p0, s0] = [turn, pinAt, squareAt];
    wake();
    await paper.tween(700, (k) => {
      turn = lerp(t0, toTurn, k);
      pinAt = [lerp(p0[0], toPin[0], k), lerp(p0[1], toPin[1], k)];
      if (mode === 'square') squareAt = lerp(s0, look.reach - (look === SLIM ? 0.8 : 1.9), k);
    });
    pin.put(pinAt);
    clip.put(onRuler(turn, bead.at));
    tail.put(holeAt(paper, turn, look.hole));
    square.put(squareHandle(turn, squareAt, look.legs));
    busy = false;
  }

  async function askSquare(): Promise<void> {
    paper.touch();
    test.reset();
    twins = [];
    mode = 'square';
    twang(3);
    clipOn = false;
    broken = true;
    still = 0;
    say('橡皮筋斷了。用三角板找');
    await scene(BLIND.turn, BLIND.pin);
    square.show(true);
  }

  async function checkSquare(): Promise<void> {
    if (mode !== 'square' || busy) return;
    const miss = squareAt - foot();
    if (Math.abs(miss) > BLIND.close) {
      // 把三角板的邊接上去給你看差多少
      say(Math.abs(miss) < 0.5 ? '差一點點，看紅線' : '邊要對到圖釘');
      test.say(miss > 0 ? '最近的地方還要往左' : '最近的地方還要往右');
      probe = 1;
      paper.redraw();
      return;
    }
    busy = true;
    square.show(false);
    probe = 0;
    Object.assign(bead, { at: squareAt, speed: 0 });
    clipOn = true;
    broken = false;
    mode = 'zero';
    squareAt += 0.02;
    seated = false;
    twang(4.3, 0.7);
    hum = { size: 9, t: 0 };
    wake();
    test.check(0);
    say('對，直角就是最近');
    await wait(1900);
    askZero();
  }

  async function askZero(): Promise<void> {
    say('讓影子變成 0');
    // 手機的左邊窄，尺躺平一點，站直的箭頭才不會跑到紙外
    await scene(look === SLIM ? 0.12 : 0.3, look === SLIM ? [3.2, 3.6] : [4.4, 3.4]);
    pin.show(true);
  }

  async function checkZero(): Promise<void> {
    if (busy) return;
    if (Math.abs(foot()) > ZERO.close) return say(`影子還有 ${num(foot(), 1)}`);
    if (apart(pinAt, turn) < ZERO.far) return say('躲在原點旁邊不算');
    busy = true;
    pin.show(false);
    test.check(1);
    say('再長的箭頭，站直了就沒有影子');
    await wait(2300);
    mode = 'twins';
    twins = [TWINS.height];
    say('影子都是 4 的圖釘，再找兩根');
    await scene(0.3, look === SLIM ? [1.2, 3.4] : [2, 3.6]);
    pin.show(true);
  }

  function checkTwin(): void {
    if (busy) return;
    const got = isTwin(pinAt, turn, twins);
    if (got === 'shadow') return say(`這根的影子是 ${num(foot(), 1)}`);
    if (got === 'same') return say('太擠了，離遠一點');
    twins.push(apart(pinAt, turn));
    sfx.snap();
    if (twins.length <= TWINS.need) return say('一根了，還差一根');
    test.check(2);
    say('一條線上的，影子全都一樣');
    mode = 'free';
    reveal('same');
    for (const g of [clip, tail]) g.show(true);
    clip.put(onRuler(turn, bead.at));
    start.textContent = '擦掉，再考一次';
  }

  start.addEventListener('click', () => !busy && askSquare());

  /* ---------------------------------------------- 沒人碰的時候 */

  const DEMO = [
    { pin: [0, 0], pull: -3 },
    { pin: [-1.5, -0.6], pull: 3 },
    { pin: [0.9, -1.4], pull: -3.6 },
  ];
  const CYCLE = 6.4;
  let last = 0;
  let act = -1;
  Object.assign(bead, { at: limit(foot() + DEMO[0].pull) });
  paper.attract((t) => {
    const dt = Math.min(t - last, 0.05);
    last = t;
    // 第一次從「已經拉開」開始，打開頁面馬上就會放手
    const now = t + 1.1;
    const n = Math.floor(now / CYCLE);
    const at = now - n * CYCLE;
    const here = DEMO[n % DEMO.length];
    const next = DEMO[(n + 1) % DEMO.length];
    const spot = (d: (typeof DEMO)[number]): Pt => [look.pin[0] + d.pin[0] * 0.8, look.pin[1] + d.pin[1] * 0.8];
    const far = limit(foot() + here.pull);
    if (at < 1.7) {
      hand = true;
      if (n > 0 || at > 1) {
        const k = ease.inOutCubic(clamp(at / 1.05, 0, 1));
        bead.at = lerp(foot(), far, n > 0 ? k : 1);
        leave(bead.at);
      }
    } else if (act !== n) {
      act = n;
      release();
    }
    if (at > 5.1) {
      const k = ease.inOutCubic(clamp((at - 5.1) / 1.2, 0, 1));
      const [a, b] = [spot(here), spot(next)];
      pinAt = [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
      pin.put(pinAt);
      wipe();
    }
    step(dt);
    clip.put(onRuler(turn, bead.at));
  }, 0);
  paper.onTouch(() => {
    hand = false;
    wake();
  });
  if (reducedMotion()) {
    hand = false;
    Object.assign(bead, { at: foot(), speed: 0 });
    for (let s = 1; s <= look.reach; s += 0.5) fan.push({ s, alpha: 1, gone: false });
    squareAt = bead.at;
    seated = true;
    still = 1;
  }

  return {
    paper, clip, pin, tail, square, bead,
    get state() {
      return { mode, turn, pin: pinAt, foot: foot(), seated, still, squareAt, twins, busy, words };
    },
    start: askSquare,
  };
}
