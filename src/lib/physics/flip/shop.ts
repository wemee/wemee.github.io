/** 每一幕共用的東西：手指、字幕、客人講話、按鈕、換幕。每一幕只管自己的規則和畫面 */
import { reducedMotion, sound } from '@/lib/kit';
import { about, mul, reach, SIZE, slerp, type Quat, type Vec } from './core';
import type { FlipScene } from './scene';

export const FLAT: Quat = [1, 0, 0, 0];
export const REST = SIZE[2] / 2;
export type ActName = 'toss' | 'cut' | 'gravity' | 'tray' | 'bet';

export interface Flick {
  way: 'flip' | 'roll';
  /** 手指歪了幾度，正負是哪一邊 */
  slant: number;
  /** 0～1，甩得多用力 */
  power: number;
  sign: 1 | -1;
}
export interface Act {
  enter(how?: string): void;
  leave(): void;
  /** 手指按下去：甩、拖、還沒決定（橫的算拖、直的算甩），或不理 */
  press(e: PointerEvent): false | 'flick' | 'slide' | 'either';
  flick(f: Flick): void;
  /** 沒甩起來 */
  weak(moved: number): void;
  slide?(dx: number, dy: number, done: boolean, x: number): void;
  key?(code: string): boolean;
  /** 回傳半空中最高的那個有多高，鏡頭跟著；不回就看蛋餅 */
  draw(frame: number): number | void;
}

export const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!;

/** 這一趟做過的事，最後印在結帳單上 */
export const bill = { flips: 0, others: 0, cuts: 0, eaten: 0, gravity: 0 };

export const sfx = {
  whoosh: () => sound.noise({ attack: 0.03, release: 0.32, gain: 0.32, filter: { type: 'bandpass', freq: 500, to: 2400, q: 0.8 } }),
  slow: () => sound.noise({ attack: 0.18, release: 0.5, gain: 0.1, filter: { type: 'bandpass', freq: 260, to: 520, q: 1.2 } }),
  land() {
    sound.thud({ freq: 95, gain: 0.7 });
    sound.noise({ attack: 0.01, release: 1.3, gain: 0.26, filter: { type: 'highpass', freq: 3800 } });
    navigator.vibrate?.(18);
  },
  chop() {
    sound.thud({ freq: 150, gain: 0.8 });
    sound.noise({ attack: 0.001, release: 0.07, gain: 0.4, filter: { type: 'highpass', freq: 2200 } });
    navigator.vibrate?.(24);
  },
  /** 卡滋 */
  bite() {
    for (const [at, freq] of [[0, 2600], [0.13, 2100], [0.27, 2800]] as const) setTimeout(() => sound.noise({ attack: 0.004, release: 0.09, gain: 0.3, filter: { type: 'bandpass', freq, q: 1.6 } }), at * 1000);
  },
  yes: () => sound.chord(['E5', 'G#5', 'B5'], { strum: 0.07, gain: 0.16 }),
  ok: () => sound.pluck('E4', { gain: 0.2 }),
};

export function createShop(scene: FlipScene) {
  const stage = $('#stage');
  const say = $('.say');
  const bubble = $('.bubble');
  const hint = $('.hint');
  const next = $<HTMLButtonElement>('[data-next]');
  const calm = reducedMotion();
  let act: Act;
  let timers: number[] = [];
  let talk: { lines: string[]; face: boolean; then: () => void } | null = null;

  const shop = {
    scene, stage, calm,
    pose: FLAT, z: REST, y: 0,
    /** 拿起來輕輕掂一下 */
    lift: 0,
    lean: { x: 0, y: 0, tx: 0, ty: 0 },
    get act() { return act; },
    set act(to: Act) { act = to; },
    /** low：寫在下面的煎台上，不要擋到半空中和客人的臉 */
    tell(text: string, big = false, low = false) {
      say.textContent = text;
      say.classList.toggle('low', low);
      say.classList.toggle('big', big);
    },
    hint(way: 'flip' | 'roll' | 'drag' | null) {
      hint.hidden = !way;
      if (way) hint.dataset.way = way;
    },
    offer(text: string | null, go?: () => void) {
      next.hidden = !text;
      if (text) { next.textContent = text; next.onclick = () => { shop.quiet(); sound.click(); go?.(); }; }
    },
    /** 牌子不要被下面的按鈕蓋住（矮的螢幕） */
    above: (y: number) => Math.min(y, stage.clientHeight - 100),
    /** 過一會再做，手指一碰或換幕就取消 */
    later(seconds: number, run: () => void) { timers.push(window.setTimeout(run, seconds * 1000)); },
    quiet() { timers.forEach(clearTimeout); timers = []; },
    hush() { talk = null; bubble.hidden = true; },
    get talking() { return !!talk; },
    /** 客人講話。face：鏡頭抬起來看他。點一下就跳下一句 */
    guest(lines: string[], then: () => void = () => {}, face = true) {
      shop.quiet();
      shop.tell('');
      shop.hint(null);
      if (face) { $('.film').hidden = true; scene.present(true); scene.look('guest'); shop.offer(null); }
      talk = { lines: [...lines], face, then };
      shop.later(face ? 0.55 : 0, shop.nextLine);
    },
    nextLine() {
      if (!talk) return;
      shop.quiet();
      const line = talk.lines.shift();
      if (line === undefined) { const { then, face } = talk; talk = null; if (face) bubble.hidden = true; then(); return; }
      bubble.textContent = line;
      bubble.classList.toggle('far', !talk.face);
      bubble.hidden = false;
      const seconds = 0.35 + line.length * 0.075;
      scene.guest.talk(seconds);
      if (/[^…。]/.test(line)) for (let i = 0; i < Math.min(line.length, 9); i++) shop.later(i * 0.075, () => sound.tone({ freq: 150 + Math.random() * 55, type: 'triangle', release: 0.06, gain: 0.16 }));
      if (talk.face || talk.lines.length) shop.later(0.95 + line.length * 0.13, shop.nextLine);
      else { const { then } = talk; talk = null; then(); }
    },
    /** 還沒甩：跟著手指微微傾斜 */
    held(frame: number, size: Vec = SIZE) {
      const { lean } = shop;
      const k = 1 - Math.exp(-frame * 18);
      lean.x += (lean.tx - lean.x) * k;
      lean.y += (lean.ty - lean.y) * k;
      shop.lift *= Math.exp(-frame * 7);
      shop.y *= Math.exp(-frame * 12);
      shop.pose = slerp(shop.pose, mul(about([1, 0, 0], lean.y), about([0, 1, 0], lean.x)), 1 - Math.exp(-frame * 16));
      shop.z = reach(shop.pose, size) + shop.lift;
    },
    show() { scene.pose(shop.pose, shop.z, 0, shop.y); },
  };

  // ── 手 ──
  let finger = -1;
  let mode: 'flick' | 'slide' | 'either' = 'flick';
  let path: { x: number; y: number; t: number }[] = [];
  const recent = () => {
    const last = path.at(-1)!;
    // 手機卡一下的時候，整段只會收到一兩點，至少要往前拿一點來比
    const from = path[Math.max(0, Math.min(path.findIndex((p) => last.t - p.t <= 110), path.length - 2))];
    const [dx, dy, dt] = [last.x - from.x, last.y - from.y, Math.max(last.t - from.t, 8)];
    return { dx, dy, far: Math.hypot(dx, dy), speed: Math.hypot(dx, dy) / dt };
  };
  function release(cancel = false) {
    finger = -1;
    shop.lean.tx = shop.lean.ty = 0;
    if (cancel) return;
    let { dx, dy, far, speed } = recent();
    if (far < 26 || speed < 0.28) {
      // 慢慢推也算，只要整段推得夠遠；推出去又拉回來的不算
      const last = path.at(-1)!;
      [dx, dy] = [last.x - path[0].x, last.y - path[0].y];
      far = Math.hypot(dx, dy);
      speed = far / Math.max(last.t - path[0].t, 8);
      if (far < 100 || speed < 0.12) return act.weak(far);
    }
    const flip = Math.abs(dy) >= Math.abs(dx);
    const [main, side] = flip ? [dy, dx] : [dx, dy];
    act.flick({
      way: flip ? 'flip' : 'roll',
      slant: (Math.atan2(side, Math.abs(main)) * 180) / Math.PI,
      power: Math.min(Math.max((speed - 0.4) / 2.4, 0), 1),
      sign: main < 0 ? -1 : 1,
    });
  }
  stage.addEventListener('pointerdown', (e) => {
    if (finger !== -1 || (e.target as HTMLElement).closest('button, input, a') || e.button > 0) return;
    if (talk) { if (talk.face) shop.nextLine(); return; }
    const want = act.press(e);
    if (!want) return;
    shop.quiet();
    mode = want;
    finger = e.pointerId;
    path = [{ x: e.clientX, y: e.clientY, t: e.timeStamp }];
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    const all = e.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e]) path.push({ x: p.clientX, y: p.clientY, t: p.timeStamp });
    const [dx, dy] = [e.clientX - path[0].x, e.clientY - path[0].y];
    if (mode === 'either') {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return;
      mode = Math.abs(dx) > Math.abs(dy) ? 'slide' : 'flick';
    }
    if (mode === 'slide') return act.slide?.(dx, dy, false, e.clientX);
    const soft = (v: number) => Math.atan(v / 160) * 0.34;
    shop.lean.tx = soft(dx);
    shop.lean.ty = soft(dy);
    // 甩得夠快就直接離手，不用等放開
    const f = recent();
    if (f.far > 110 && f.speed > 1.1) release();
  });
  stage.addEventListener('pointerup', (e) => {
    if (e.pointerId !== finger) return;
    if (mode !== 'slide') return release();
    finger = -1;
    act.slide?.(e.clientX - path[0].x, e.clientY - path[0].y, true, e.clientX);
  });
  stage.addEventListener('pointercancel', (e) => e.pointerId === finger && release(true));
  stage.addEventListener('keydown', (e) => {
    if (e.target !== stage || !['Space', 'Enter', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'ArrowDown'].includes(e.code)) return;
    e.preventDefault();
    if (talk) { if (talk.face) shop.nextLine(); return; }
    if (act.key?.(e.code)) return;
    if (!act.press(new PointerEvent('pointerdown'))) return;
    shop.quiet();
    act.flick({ way: /Left|Right/.test(e.code) ? 'roll' : 'flip', slant: 0, power: 0.5, sign: e.code === 'ArrowDown' || e.code === 'ArrowRight' ? 1 : -1 });
  });
  return shop;
}
export type Shop = ReturnType<typeof createShop>;
