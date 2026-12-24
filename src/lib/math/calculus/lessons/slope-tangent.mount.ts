/** 第 1 課的接線：推放大鏡、轉鏡框、填空格、圈答案、嚇貓。算在 slope-tangent.ts，畫在 slope-tangent.draw.ts */
import { clamp, debug, ease, onDrag, reducedMotion, sound } from '@/lib/kit';
import { createPaper, hasStamp, light, num, onReveal, pin, quiz, reveal, revealed, sfx, type Pt } from '@/lib/math/paper';
import { CAT, DEMO, DIGITS, EARS, FLATS, SPOTS, ZOOM_MAX, detent, height, settled, sides, undent, type Glass } from './slope-tangent';
import { FOLLOW, REST, TURN, aim, answersOf, comfy, drawAnswer, drawCat, drawGlass, drawMark, frame, gain, lookAt, remarkAt, sealAt, stepOf, type Box, type Busy, type Frame, type Mark } from './slope-tangent.draw';
import { STAY, liftStamp } from './stamp';

const EDGE: Pt = [-4.35, 3.95];
/** 方向鍵一步；停得住的範圍比半步大一點，才不會跨過去 */
const STEP = 0.15;

/** 補滿四位，寬度才不會跳；−0.0000 寫成 0.0000 */
const exact = (v: number) => (Math.abs(v) < 0.00005 ? 0 : v).toFixed(DIGITS).replace('-', '−');

export function mountCat(stage: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const margin = stage.closest('[data-sheet]')!.querySelector<HTMLElement>('[data-margin]')!;
  const s: Glass = { x: DEMO.spots[0], zoom: 1, fur: 0 };
  const arm = { ...REST };
  /** 拉著柄的手在哪（px）；沒人拉就是 null */
  let pulling: Pt | null = null;
  /** 紙邊蓋住左邊多寬 */
  let left = 0;
  let small = false;
  let f: Frame;
  /** 炸毛中。按下去那一刻就算，不等毛豎起來 */
  let scared = false;
  const test = quiz();
  let marks: Mark[] = [];

  const paper = createPaper(stage, {
    label: '一隻趴著睡覺的貓，牠的輪廓是一條函數曲線。上面蓋著一支放大鏡，鏡框可以轉，轉一格就放大更多',
    view: ({ w, h }) => {
      small = w < 700;
      return lookAt(s.x, w, h);
    },
    pad: { top: 0, bottom: 0, left: 0, right: 0 },
    draw(p) {
      const side = margin.getBoundingClientRect().width;
      left = side > p.w * 0.6 ? 0 : side;
      f = frame(p, s, left, arm);
      if (pulling) f = frame(p, s, left, Object.assign(arm, aim(f, pulling)));
      else settle();
      // 抓點跟著畫面走，這裡只更新位置，不要叫 put（會一直重畫）
      hand.at = p.inv(f.hand);
      if (!pulling) last = hand.at;
      knob.at = p.inv(f.knob);
      const size = (f.r + f.ring) * 2;
      glass.style.cssText = `width:${size}px;height:${size}px;translate:${f.c[0] - size / 2}px ${f.c[1] - size / 2}px`;

      drawCat(p, s.fur);
      for (const m of marks) drawAnswer(p, m, s.fur);
      drawGlass(p, s, f, { measure: clamp(Math.log10(s.zoom) * 2.5, 0, 1) });
      for (const m of marks) drawMark(p, f, m, s.fur);
      if (spoken && wrote !== `${p.w} ${p.h}`) place();
    },
  });

  /** 沒人拉的時候，柄收短、轉到紙上放得下的方向 */
  let swinging = false;
  function settle() {
    if (swinging) return;
    const to = comfy(paper, f, left, busy());
    arm.tilt = to + ((((arm.tilt - to + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    if (Math.abs(arm.tilt - to) < 0.004 && arm.out < 0.5) return;
    if (reducedMotion() || !paper.touched) {
      f = frame(paper, s, left, Object.assign(arm, { tilt: to, out: 0 }));
      return;
    }
    swinging = true;
    paper.play((dt) => {
      const to = comfy(paper, f, left, busy());
      const k = 1 - Math.exp(-dt * 15);
      if (!pulling) {
        arm.tilt += (to - arm.tilt) * k;
        arm.out -= arm.out * k;
      }
      if (!pulling && (Math.abs(arm.tilt - to) > 0.004 || arm.out > 0.5)) return;
      swinging = false;
      return false;
    });
  }
  const tools = $('.stage-tools');
  const boxOf = (el: Element): Box => {
    const [box, stand] = [el.getBoundingClientRect(), stage.getBoundingClientRect()];
    return { l: box.left - stand.left, t: box.top - stand.top, r: box.right - stand.left, b: box.bottom - stand.top };
  };
  const busy = (): Busy => {
    const { l, t } = boxOf(tools);
    return { left: l, top: t };
  };

  /* ---------------------------------------------- 空格 */

  const cells = [...stage.querySelectorAll<HTMLElement>('[data-cell]')];
  const [zoomed, onLeft, onRight, said] = ['zoom', 'left', 'right', 'said'].map((n) => $(`[data-${n}]`));
  let filled = -1;
  let step = 0;

  /** 狀態變了：重算數字、把該填的格子填上 */
  function sync() {
    if (small) paper.look(lookAt(s.x, paper.w, paper.h));
    else paper.redraw();
    // 評語講的是寫下去那一刻的樣子，一推、一轉、貓一換樣子就過期了
    if (spoken && spoken !== now()) say('');
    zoomed.textContent = s.zoom < 100 ? num(s.zoom, 1) : Math.round(Number(s.zoom.toPrecision(3))).toLocaleString('en-US');
    f ??= frame(paper, s, left, arm);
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
    // 紙上寫 1,000 就算，不必真的剛好
    if (s.zoom >= 999 && n >= 0) reveal('straight');
    if (n === DIGITS) reveal('limit');
  }

  /* ---------------------------------------------- 推、轉 */

  let stuck = false;
  const move = (x: number) => {
    s.x = clamp(x, ...EDGE);
    const on = SPOTS.includes(s.x);
    if (on && !stuck) sfx.snap();
    stuck = on;
    sync();
  };
  const turn = (decades: number) => {
    const next = clamp(Math.log10(s.zoom) + decades, 0, Math.log10(ZOOM_MAX));
    s.zoom = 10 ** next;
    sync();
  };

  /** 手往右 dx px，鏡片就往右 dx px。推鏡片和拉柄都走這裡；手機的鏡頭跟著走一半，要補回來 */
  let want = 0;
  const unit = () => paper.ux * (small ? 1 - FOLLOW : 1);
  /** 手離答案 14px 以內就會卡一下 */
  const reach = () => Math.min(14 / unit(), 0.21);
  const push = (dx: number) => {
    want = clamp(want + dx / unit(), ...EDGE);
    move(detent(want, reach()));
  };

  /** 放手的時候停在答案旁邊幾 px，就自己滑過去：眼睛看起來已經對準了，不能算他圈錯 */
  const land = () => {
    const [from, to] = [s.x, SPOTS.find((m) => Math.abs(m - s.x) < reach())];
    if (to === undefined || to === from) return;
    void paper.tween(140, (k) => {
      if (!pulling && !('held' in glass.dataset)) move(k < 1 ? from + (to - from) * k : to);
    }, { ease: ease.outCubic });
  };

  let last: Pt = [0, 0];
  let k = 1;
  const hand = paper.grip({
    at: [0, 0],
    label: '放大鏡的柄，左右推',
    step: STEP,
    start() {
      pulling = f.hand;
      stage.dataset.pulling = '';
      k = gain(paper, f, s.x);
      want = undent(s.x, reach());
    },
    move(at) {
      // 鏡頭會動，所以只看手走了多少
      const [dx, dy] = [(at[0] - last[0]) * paper.ux, (last[1] - at[1]) * paper.uy];
      last = at;
      if (!pulling) {
        const x = s.x + dx / paper.ux;
        return move(SPOTS.find((m) => Math.abs(m - x) < STEP * 0.55) ?? x);
      }
      pulling = [pulling[0] + dx, pulling[1] + dy];
      push(dx * k);
    },
    end() {
      const dragged = pulling;
      pulling = null;
      delete stage.dataset.pulling;
      paper.redraw();
      if (dragged) land();
    },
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
  onDrag(glass, {
    point,
    start(p) {
      paper.touch();
      sfx.tap();
      rotating = Math.hypot(p.x - f.c[0], p.y - f.c[1]) > f.r - 2;
      angle = angleOf([p.x, p.y]);
      want = undent(s.x, reach());
      glass.dataset.held = '';
    },
    move(p) {
      if (pinch.size > 1) return;
      if (rotating) return twist([p.x, p.y]);
      sfx.scratch(Math.hypot(p.dx, p.dy) / 14);
      push(p.dx);
    },
    end() {
      delete glass.dataset.held;
      if (!rotating) land();
    },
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

  const now = () => `${s.x} ${s.zoom} ${scared}`;
  let spoken = '';
  function say(text: string) {
    spoken = text && now();
    said.textContent = text;
    stage.removeAttribute('data-borrow');
    if (text) place();
    test.say(text);
  }
  /** 寫這句的時候紙多大。轉了螢幕就要重找地方 */
  let wrote = '';
  /** 紙上已經有字的地方 */
  const printed = (also = '') => [
    ...[...stage.querySelectorAll(`.blank, .mag, [data-mute]${also}`)].map(boxOf).filter((b) => b.r > b.l),
    ...answersOf(paper, f, marks, s.fur),
  ];
  function place() {
    wrote = `${paper.w} ${paper.h}`;
    said.style.cssText = '';
    const line = parseFloat(getComputedStyle(said).lineHeight);
    const { x, y, w, lines, borrow } = remarkAt(paper, f, said.offsetWidth + 2, line, boxOf(tools), printed(), boxOf($('.both')), left);
    stage.toggleAttribute('data-borrow', borrow);
    said.style.cssText = `left:${x}px;top:${y}px;width:${w}px;white-space:${lines > 1 ? 'normal' : 'nowrap'}`;
  }
  /** 甲上蓋在貓身上、放大鏡的另一邊。評語先寫好，章再找地方 */
  function seal() {
    const middle = left + (paper.w - left) / 2;
    const want: Pt = [middle + (paper.w - left) * (f.c[0] > middle ? -0.24 : 0.24), paper.px([0, -0.45])[1]];
    const { at, scale } = sealAt(paper, f, stage.querySelector<HTMLElement>('.stage-stamp')?.offsetWidth ?? 0, want, printed(', .both, .stage-tools, [data-said]'), left);
    liftStamp(stage, at, scale);
  }
  async function circle() {
    paper.touch();
    const m = CAT.slope(s.x);
    // 毛一豎起來，哪裡都沒有斜率，平地和山頂也不例外
    const flat = !scared && Math.abs(m) < 0.02;
    const sharp = !scared && s.x === EARS.sharp;
    const right = flat || (sharp && s.zoom >= 100);
    const mark: Mark = { x: s.x, k: 0, tick: 0, alpha: 1, seed: marks.length + 3, text: !right ? '' : flat ? '0' : '真的尖' };
    // 圈過的地方再圈一次，就重畫那一個；上一個圈錯的直接擦掉。炸毛的時候，睡著的答案先收著，不要動
    marks = [...marks.filter((v) => v.text && (scared || Math.abs(v.x - mark.x) > 0.05)), mark];
    sfx.scratch(1);
    say('');
    const asked = now();
    /** 圈還沒畫完就推走了，評語就不用講了 */
    const tell = (text: string) => now() === asked && say(text);
    await paper.tween(360, (k) => (mark.k = k), { ease: ease.outCubic });
    if (right) {
      void paper.tween(260, (k) => (mark.tick = k), { ease: ease.outCubic });
      const first = !test.passed;
      test.check(flat ? 0 : 1);
      tell(flat ? (Math.abs(s.x) > 4 ? '地板本來就是平的……也算你對' : '對，站在這裡不會滑下去') : '對，放幾倍都是尖的');
      if (first && test.passed) seal();
      return;
    }
    if (scared) tell(test.passed ? '量不出斜率。換哪裡圈都一樣' : '炸毛的貓量不出斜率。先摸摸牠');
    else if (sharp) tell('用猜的吧？放大 100 倍以上再圈');
    else if (s.x === EARS.round) tell(s.zoom < 100 ? '用猜的吧？放大 100 倍以上再圈' : `其實是圓的，斜率 ${num(m)}`);
    else tell(`這裡的斜率是 ${num(m)}，${m > 0 ? '還在上坡' : '正在下坡'}`);
    // 減少動態的時候 tween 會直接跳到最後一格，圈要自己留一下
    if (reducedMotion()) await new Promise((r) => setTimeout(r, 1300));
    await paper.tween(1300, (k) => (mark.alpha = 1 - clamp(k * 2 - 1, 0, 1)), { ease: (k) => k });
    marks = marks.filter((v) => v !== mark);
  }
  $('[data-circle]').addEventListener('click', circle);

  /* ---------------------------------------------- 嚇貓 */

  const spook = $<HTMLButtonElement>('[data-spook]');
  function fluff(on: boolean) {
    paper.touch();
    scared = on;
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
      // 毛還沒豎完就去摸牠：讓後面那一次做主
      if (scared !== on) return;
      s.fur = start + (Number(on) - start) * k;
      if (on && !knob.held) s.zoom = 10 ** (zoom * (1 - clamp(k, 0, 1)));
      sync();
    }, { ease: on ? ease.outBack : ease.inOutCubic }).then(() => {
      if (on && scared && s.zoom === 1) say('轉鏡框看看，放幾倍都一樣毛');
    });
  }
  // 第一次嚇牠，筆記就寫出來；點筆記的提示也會嚇牠。兩邊都走 onReveal，才不會嚇兩次
  spook.addEventListener('click', () => (revealed('fur') ? fluff(!scared) : reveal('fur')));
  onReveal('fur', () => {
    spook.hidden = false;
    fluff(true);
  });
  // 以前就拿過甲上的人，一回來就可以嚇牠
  if (hasStamp(document.querySelector<HTMLElement>('[data-quiz]')!.dataset.quiz!)) spook.hidden = false;
  const passed = new MutationObserver(() => {
    if (!test.passed) return;
    passed.disconnect();
    // 等章走了再出來，不然評語一讓開就撞上章
    setTimeout(() => {
      spook.hidden = false;
      // 多了一顆按鈕，評語要讓開
      if (spoken) place();
    }, STAY + 500);
  });
  passed.observe(document.querySelector('[data-quiz]')!, { attributes: true });

  /* ---------------------------------------------- 沒人碰的時候 */

  paper.attract((t) => {
    const T = 10.5;
    const k = t % T;
    const i = Math.floor(t / T);
    const { spots, peak } = DEMO;
    const [a, b] = [spots[i % spots.length], spots[(i + 1) % spots.length]];
    const base = peak * (ease.inOutCubic(clamp((k - 0.7) / 5.2, 0, 1)) - ease.inOutCubic(clamp((k - 7.4) / 1.4, 0, 1)));
    s.zoom = 10 ** base;
    s.x = a + (b - a) * ease.inOutCubic(clamp((k - 8.8) / 1.5, 0, 1));
    sync();
  }, 6);
  if (paper.touched || reducedMotion()) sync();

  debug({ s, paper, move, turn, circle, fluff, sync, quiz: test, EARS, FLATS });
}
