/** 第 1 課的接線：推放大鏡、轉鏡框、填空格、圈答案、嚇貓。算在 slope-tangent.ts，畫在 slope-tangent.draw.ts */
import { clamp, debug, ease, onDrag, reducedMotion, sound } from '@/lib/kit';
import { createPaper, light, num, onReveal, pin, quiz, reveal, sfx, type Pt, type View } from '@/lib/math/paper';
import { CAT, DIGITS, EARS, FLATS, ZOOM_MAX, height, settled, sides, type Glass } from './slope-tangent';
import { TURN, comfy, drawCat, drawGlass, drawRing, frame, stepOf, TILT, type Frame } from './slope-tangent.draw';

const EDGE: Pt = [-4.35, 3.95];
const MAGNETS = [...FLATS, EARS.round, EARS.sharp];
/** 示範的時候輪流停在這幾個地方 */
const SPOTS = [-2.42, 0.95, -0.75];

/** 補滿四位，寬度才不會跳；−0.0000 寫成 0.0000 */
const exact = (v: number) => (Math.abs(v) < 0.00005 ? 0 : v).toFixed(DIGITS).replace('-', '−');

export function mountCat(stage: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const margin = stage.closest('[data-sheet]')!.querySelector<HTMLElement>('[data-margin]')!;
  const s: Glass = { x: SPOTS[0], zoom: 1, fur: 0 };
  let tilt = TILT;
  /** 紙邊蓋住左邊多寬 */
  let left = 0;
  let small = false;
  let f: Frame;
  const test = quiz();
  const rings: { x: number; k: number; alpha: number; seed: number; text: string }[] = [];

  /* ---------------------------------------------- 看哪裡 */

  /** 手機只看得到半隻貓，鏡頭跟著放大鏡走一半 */
  const FOLLOW = 0.5;
  const lookAt = (x: number): View => ({ x: [x * FOLLOW - 3.1, x * FOLLOW + 3.1], y: [-1.35, 4.35] });

  const paper = createPaper(stage, {
    label: '一隻趴著睡覺的貓，牠的輪廓是一條函數曲線。上面蓋著一支放大鏡，鏡框可以轉，轉一格就放大更多',
    view: ({ w }) => ((small = w < 700) ? lookAt(s.x) : { x: [-4.7, 4.4], y: [-2.15, 3.7] }),
    pad: { top: 0, bottom: 0, left: 0, right: 0 },
    draw(p) {
      left = small ? 0 : margin.getBoundingClientRect().width;
      f = frame(p, s, left, tilt);
      const fits = comfy(p, f, left, small ? 56 : 0);
      if (fits !== tilt && !hand.held) f = frame(p, s, left, (tilt = fits));
      // 抓點跟著畫面走，這裡只更新位置，不要叫 put（會一直重畫）
      hand.at = p.inv(f.hand);
      knob.at = p.inv(f.knob);
      const size = (f.r + f.ring) * 2;
      glass.style.cssText = `width:${size}px;height:${size}px;translate:${f.c[0] - size / 2}px ${f.c[1] - size / 2}px`;

      drawCat(p, s.fur);
      for (const r of rings) {
        p.g.save();
        p.g.globalAlpha = r.alpha;
        const at: Pt = [r.x, height(r.x)];
        drawRing(p, at, r.k, r.seed);
        const px = p.px(at)[0];
        const edge = px > p.w - 60;
        if (r.k === 1 && px < p.w) p.text(r.text, at, { pen: 'red', size: 24, dx: edge ? 20 : 0, dy: -40, align: edge ? 'right' : 'center' });
        p.g.restore();
      }
      drawGlass(p, s, f, { measure: clamp(Math.log10(s.zoom) * 2.5, 0, 1) });
    },
  });

  /* ---------------------------------------------- 空格 */

  const cells = [...stage.querySelectorAll<HTMLElement>('[data-cell]')];
  const [zoomed, onLeft, onRight, said] = ['zoom', 'left', 'right', 'said'].map((n) => $(`[data-${n}]`));
  let filled = -1;
  let step = 0;

  /** 狀態變了：重算數字、把該填的格子填上 */
  function sync() {
    if (small) paper.look(lookAt(s.x));
    else paper.redraw();
    zoomed.textContent = s.zoom < 100 ? num(s.zoom, 1) : Math.round(Number(s.zoom.toPrecision(3))).toLocaleString('en-US');
    f ??= frame(paper, s, left, tilt);
    const h = stepOf(paper, s, f);
    const both = sides(s, h);
    onLeft.textContent = exact(both.left);
    onRight.textContent = exact(both.right);

    const n = settled(s, h);
    const m = CAT.slope(s.x);
    // 填的是最後答案的前幾位，所以填上去就不會再改
    const digits = (Math.abs(m) < 0.00005 ? 0 : Math.abs(m)).toFixed(DIGITS).replace('.', '');
    cells[0].textContent = n >= 0 && m <= -0.00005 ? '−' : '';
    for (let i = 0; i <= DIGITS; i++) cells[i + 1].textContent = i <= n ? digits[i] : '';
    if (paper.touched && n > filled) sound.pluck(['C5', 'E5', 'G5', 'B5', 'C6'][n], { gain: 0.34, release: 0.9 });
    filled = n;

    // 鏡框每過一格喀一聲
    const notch = Math.floor(Math.log10(s.zoom) * 9);
    if (paper.touched && notch !== step) sound.click({ freq: 1500 + notch * 22, gain: 0.09, gap: 18 });
    step = notch;
    if (!paper.touched) return;
    if (s.zoom >= 1000 && n >= 0) reveal('straight');
    if (n === DIGITS) reveal('limit');
  }

  /* ---------------------------------------------- 推、轉 */

  let stuck = false;
  const move = (x: number) => {
    x = clamp(x, ...EDGE);
    const reach = Math.min(10 / paper.ux, 0.13);
    const spot = MAGNETS.find((m) => Math.abs(m - x) < reach);
    if (spot !== undefined && !stuck) sfx.snap();
    stuck = spot !== undefined;
    s.x = spot ?? x;
    sync();
  };
  const turn = (decades: number) => {
    const next = clamp(Math.log10(s.zoom) + decades, 0, Math.log10(ZOOM_MAX));
    s.zoom = 10 ** next;
    sync();
  };

  /** 鏡片中心在 x 的時候，會在畫面的哪裡（手機的鏡頭會跟著動） */
  const centre = (x: number): Pt => {
    const [px, py] = paper.px([x, height(x, s.fur)]);
    return [px - (small ? (x - s.x) * FOLLOW * paper.ux : 0), py];
  };
  /** 手拉著柄尾：鏡片在線上、離手一支柄那麼遠。從現在的位置往兩邊找最近的一個 */
  const follow = ([hx, hy]: Pt) => {
    const gap = (x: number) => {
      const [cx, cy] = centre(x);
      return Math.hypot(hx - cx, hy - cy) - f.reach;
    };
    let best = s.x;
    let least = Infinity;
    const now = gap(s.x);
    for (let d = 0; d < 9; d += 0.008) {
      for (const x of [s.x + d, s.x - d]) {
        if (x < EDGE[0] || x > EDGE[1]) continue;
        const v = gap(x);
        if (Math.abs(v) < least) [least, best] = [Math.abs(v), x];
        if (v * now < 0) return x;
      }
      if (d > 1.4 && least < 60) break;
    }
    return best;
  };

  const hand = paper.grip({
    at: [0, 0],
    label: '放大鏡的柄，左右推',
    step: 0.15,
    move(at) {
      const to = paper.px(at);
      if ('held' in hand.el.dataset) {
        const x = follow(to);
        const [cx, cy] = centre(x);
        tilt = Math.atan2(to[1] - cy, to[0] - cx);
        move(x);
      } else move(s.x + (to[0] - f.hand[0]) / paper.ux);
    },
    end: () => sync(),
    say: () => `停在 ${num(s.x)}，斜率 ${filled < 0 ? '還量不出來' : num(CAT.slope(s.x), filled)}`,
  });

  let angle = 0;
  const angleOf = ([x, y]: Pt) => Math.atan2(y - f.c[1], x - f.c[0]);
  const twist = (to: Pt) => {
    const now = angleOf(to);
    let d = now - angle;
    d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    angle = now;
    turn(d / TURN);
  };
  const knob = paper.grip({
    at: [0, 0],
    label: '鏡框上的旋鈕，轉了會放大',
    sound: false,
    start() {
      angle = angleOf(f.knob);
      sfx.tap();
    },
    move: (at) => 'held' in knob.el.dataset && twist(paper.px(at)),
    say: () => `放大 ${zoomed.textContent} 倍`,
  });
  // 轉盤沒有左右，方向鍵改成：上、右放大，下、左縮小
  knob.el.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    paper.touch();
    turn(dir * (e.shiftKey ? 1 : 0.1));
  }, { capture: true });

  // 鏡片和鏡框本身也抓得住：按玻璃是推，按鏡框是轉，兩根手指是捏
  const glass = document.createElement('div');
  glass.className = 'glass';
  stage.append(glass);
  const point = (e: PointerEvent | MouseEvent) => {
    const box = paper.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };
  let rotating = false;
  let want = 0;
  onDrag(glass, {
    point,
    start(p) {
      paper.touch();
      sfx.tap();
      rotating = Math.hypot(p.x - f.c[0], p.y - f.c[1]) > f.r - 2;
      angle = angleOf([p.x, p.y]);
      want = s.x;
      glass.dataset.held = '';
    },
    move(p) {
      if (pinch.size > 1) return;
      if (rotating) return twist([p.x, p.y]);
      want = clamp(want + p.dx / paper.ux / (small ? 1 - FOLLOW : 1), ...EDGE);
      sfx.scratch(Math.hypot(p.dx, p.dy) / 14);
      move(want);
    },
    end: () => delete glass.dataset.held,
  });
  const pinch = new Map<number, Pt>();
  const spread = () => {
    const [a, b] = [...pinch.values()];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  glass.addEventListener('pointerdown', (e) => pinch.set(e.pointerId, [e.clientX, e.clientY]));
  glass.addEventListener('pointermove', (e) => {
    if (!pinch.has(e.pointerId)) {
      // 玻璃蓋在畫布上面，畫布收不到滑鼠：公式連動要自己接
      if (e.pointerType === 'mouse' && !e.buttons) light(paper.hit([point(e).x, point(e).y]));
      return;
    }
    const before = pinch.size > 1 ? spread() : 0;
    pinch.set(e.pointerId, [e.clientX, e.clientY]);
    if (before) turn(Math.log10(spread() / before) * 2);
  });
  for (const type of ['pointerup', 'pointercancel'] as const) glass.addEventListener(type, (e) => pinch.delete(e.pointerId));
  glass.addEventListener('pointerleave', () => light(null));
  glass.addEventListener('click', (e) => {
    const part = paper.hit([point(e).x, point(e).y], 16);
    if (part) pin(part);
  });
  // 觸控板捏合。一般的滾輪留給捲頁，不然滑鼠剛好停在鏡片上就捲不動了
  glass.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    paper.touch();
    turn(-e.deltaY * 0.012);
  }, { passive: false });

  /* ---------------------------------------------- 圈答案 */

  const say = (text: string) => {
    said.textContent = text;
    test.say(text);
  };
  async function circle() {
    paper.touch();
    const m = CAT.slope(s.x);
    const flat = Math.abs(m) < 0.02;
    const sharp = s.x === EARS.sharp;
    const right = flat || (sharp && s.zoom >= 100);
    const mark = { x: s.x, k: 0, alpha: 1, seed: rings.length + 3, text: flat ? '0' : sharp ? '真的尖' : '' };
    if (right && rings.some((r) => r.alpha === 1 && r.x === s.x)) return;
    rings.push(mark);
    sfx.scratch(1);
    say('');
    await paper.tween(340, (k) => (mark.k = k), { ease: ease.outCubic });
    if (right) {
      test.check(flat ? 0 : 1);
      if (test.passed) return say('');
      say(flat ? (Math.abs(s.x) > 4 ? '地板本來就是平的……也算你對' : '對，站在這裡不會滑下去') : '對，放幾倍都是尖的');
      return;
    }
    if (s.fur) say('炸毛的貓沒有一個地方量得出斜率。先摸摸牠');
    else if (sharp) say('用猜的吧？放大 100 倍以上再圈');
    else if (s.x === EARS.round) say(s.zoom < 100 ? '用猜的吧？放大 100 倍以上再圈' : `其實是圓的，斜率 ${num(m)}`);
    else say(`這裡的斜率是 ${num(m)}，${m > 0 ? '還在上坡' : '正在下坡'}`);
    await paper.tween(900, (k) => (mark.alpha = 1 - k));
    rings.splice(rings.indexOf(mark), 1);
  }
  $('[data-circle]').addEventListener('click', circle);

  /* ---------------------------------------------- 嚇貓 */

  const spook = $<HTMLButtonElement>('[data-spook]');
  function fluff(on: boolean) {
    paper.touch();
    spook.setAttribute('aria-pressed', String(on));
    spook.textContent = on ? '摸摸牠' : '嚇牠一下';
    if (on) {
      sound.tone({ freq: 540, to: 830, type: 'sawtooth', attack: 0.03, hold: 0.04, release: 0.12, gain: 0.3, filter: { type: 'bandpass', freq: 900, to: 1900, q: 2 } });
      sound.tone({ freq: 830, to: 430, type: 'sawtooth', attack: 0.02, hold: 0.05, release: 0.42, gain: 0.3, delay: 0.15, filter: { type: 'bandpass', freq: 1900, to: 750, q: 2 }, id: 'meow' });
      if (!reducedMotion()) stage.animate([{ translate: '0 0' }, { translate: '0 -16px' }, { translate: '0 3px' }, { translate: '0 0' }], { duration: 300, easing: 'ease-out' });
    } else for (let i = 0; i < 22; i++) sound.noise({ id: `purr${i}`, delay: i * 0.042, attack: 0.008, release: 0.035, gain: 0.13 + 0.05 * Math.sin(i / 3), filter: { freq: 260 } });
    const start = s.fur;
    const zoom = Math.log10(s.zoom);
    void paper.tween(on ? 420 : 700, (k) => {
      s.fur = start + (Number(on) - start) * k;
      if (on && !knob.held) s.zoom = 10 ** (zoom * (1 - clamp(k, 0, 1)));
      sync();
    }, { ease: on ? ease.outBack : ease.inOutCubic });
  }
  spook.addEventListener('click', () => fluff(!s.fur));
  onReveal('fur', () => {
    spook.hidden = false;
    fluff(true);
  });
  const passed = new MutationObserver(() => {
    if (!test.passed) return;
    passed.disconnect();
    setTimeout(() => (spook.hidden = false), 1200);
  });
  passed.observe(document.querySelector('[data-quiz]')!, { attributes: true });

  /* ---------------------------------------------- 沒人碰的時候 */

  let base = 0;
  paper.attract((t) => {
    const T = 10.5;
    const k = t % T;
    const i = Math.floor(t / T);
    const [a, b] = [SPOTS[i % SPOTS.length], SPOTS[(i + 1) % SPOTS.length]];
    base = 4.2 * (ease.inOutCubic(clamp((k - 0.7) / 5.2, 0, 1)) - ease.inOutCubic(clamp((k - 7.4) / 1.4, 0, 1)));
    s.zoom = 10 ** base;
    s.x = a + (b - a) * ease.inOutCubic(clamp((k - 8.8) / 1.5, 0, 1));
    sync();
  }, 6);
  if (paper.touched || reducedMotion()) sync();

  debug({ s, paper, move, turn, circle, fluff, sync, quiz: test, EARS, FLATS });
}
