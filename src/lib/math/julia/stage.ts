/** 舞台：火柴在地圖上走，右邊那張跟著燒。畫面在 Furnace，規矩在 Fire，這裡只接線 */
import { createLoop, debug, mountMuteButton, reducedMotion } from '@/lib/kit';
import { measure } from './burn';
import { DUST, Fire, MAP, mapSheet, reach } from './fire';
import { createPainter, Furnace, type Box } from './Furnace';
import type { C } from './plane';
import { createCrackle } from './sounds';
import { LAP, tour } from './tour';
import { COUNT, LINES, PLACES, pieces, type Say } from './words';

/** 手指按著的時候，火柴頭離手指這麼高，才不會被手指蓋住 */
const STICK = 58;
/** 焦痕會暈到框外，畫的時候四邊多畫這麼多，CSS px */
const MARGIN = 72;
/** 放手這麼久沒人理，就自己走 */
const BORED = 24;

export function mountStage(stage: HTMLElement): void {
  const find = <T extends Element = HTMLElement>(s: string) => stage.querySelector<T & HTMLElement>(s)!;
  const [paper, map, view, match] = [find('#paper'), find('#map'), find('#view'), find('#match')];
  const [main, sub, count, unit, steps] = [find('#say .main'), find('#say .sub'), find('#count b'), find('#count i'), find('#count small')];
  const params = new URLSearchParams(location.search);
  const calm = reducedMotion();
  const painter = createPainter(paper, params.has('cpu'));

  let mapBox: Box = { x: 0, y: 0, w: 1, h: 1 };
  let viewBox: Box = mapBox;
  let size = { width: 1, height: 1 };
  /** 一個 CSS px 在地圖上是多長 */
  let unitLength = 1;

  // 減少動態效果：不自己走，先擺一隻兔子
  let auto = !calm;
  let clock = 0;
  /** 自動路線走到第幾秒 */
  let walked = 0;
  let idle = 0;
  let touching = false;
  let hovering = false;
  let clicked: C | null = null;
  /** 停在邊緣上多久了。只是路過就不必說看不準 */
  let doubt = 0;
  let target: C = calm ? { x: PLACES[0].x, y: PLACES[0].y } : tour(0);
  const c: C = { ...target };
  const fire = new Fire(c);
  const crackle = createCrackle();
  /** 跟得多緊，每秒。剛交還給自動的時候要慢慢走過去 */
  let grip = 14;
  let said: Say = 'start';

  const layout = () => {
    const base = stage.getBoundingClientRect();
    const box = (el: HTMLElement): Box => {
      const r = el.getBoundingClientRect();
      return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height };
    };
    size = { width: base.width, height: base.height };
    mapBox = box(map);
    viewBox = box(view);
    unitLength = (MAP.x1 - MAP.x0) / mapBox.w;
  };
  layout();
  new ResizeObserver(() => {
    layout();
    // 這時候這一幀已經畫過了，不補畫會有一瞬間是拉扁的
    loop.step(0);
  }).observe(stage);

  const say = (next: Say) => {
    if (next === said) return;
    said = next;
    main.textContent = LINES[next].main;
    sub.textContent = LINES[next].sub;
    for (const el of [main, sub]) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 350 });
  };

  /** 自己演的時候不要一直唸給報讀軟體聽 */
  const demo = (on: boolean) => {
    auto = on;
    find('#say').setAttribute('aria-live', on ? 'off' : 'polite');
  };
  demo(auto);
  const wake = () => {
    idle = 0;
    grip = 14;
    if (auto) demo(false);
  };
  const goTo = (to: C) => {
    wake();
    target = { x: clamp(to.x, MAP.x0, MAP.x1), y: clamp(to.y, MAP.y0, MAP.y1) };
  };
  const at = (event: { clientX: number; clientY: number }, lift = 0): C => {
    const r = map.getBoundingClientRect();
    return { x: MAP.x0 + (event.clientX - r.left) * unitLength, y: MAP.y1 - (event.clientY - lift - r.top) * unitLength };
  };

  // 滑鼠不用按，走過去就算；手指按住才算，火柴頭在手指上方
  map.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    hovering = true;
    // 剛點了地名，滑鼠抖一下不算要走
    if (clicked && Math.hypot(event.clientX - clicked.x, event.clientY - clicked.y) < 24) return;
    clicked = null;
    goTo(at(event));
  });
  map.addEventListener('pointerleave', () => (hovering = false));
  map.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    touching = true;
    stage.classList.add('held');
    map.setPointerCapture(event.pointerId);
    goTo(at(event, STICK));
  });
  map.addEventListener('pointermove', (event) => {
    if (touching && event.pointerType !== 'mouse') goTo(at(event, STICK));
  });
  for (const end of ['pointerup', 'pointercancel']) {
    map.addEventListener(end, () => {
      touching = false;
      stage.classList.remove('held');
    });
  }

  map.addEventListener('keydown', (event) => {
    const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (!move || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    const by = unitLength * (event.shiftKey ? 0.5 : 4);
    goTo({ x: target.x + move[0] * by, y: target.y + move[1] * by });
  });
  stage.querySelectorAll<HTMLElement>('[data-place]').forEach((button) => {
    button.addEventListener('click', (event) => {
      clicked = { x: event.clientX, y: event.clientY };
      goTo(PLACES[Number(button.dataset.place)]);
      grip = 3.2;
    });
  });

  const show = () => {
    const x = mapBox.x + (c.x - MAP.x0) / unitLength;
    const y = mapBox.y + (MAP.y1 - c.y) / unitLength;
    match.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    match.classList.toggle('out', fire.broken);

    // 張開到剛好放得下，大小跟著 c 慢慢變，不會忽然跳
    const r = reach(c) * 1.06;
    const high = Math.max((2 * r * viewBox.h) / viewBox.w, 2 * Math.min(r, 1.42));
    painter.paint({
      ...size,
      time: calm ? 3 : clock,
      sheets: [
        { sheet: mapSheet(mapBox.h + 2 * MARGIN, mapBox.h), box: grow(mapBox), mood: { heat: 0.3, ash: 0 } },
        { sheet: fire.sheet(high * (1 + (2 * MARGIN) / viewBox.h), viewBox.h + 2 * MARGIN), box: grow(viewBox), mood: fire.mood },
      ],
      spark: { x, y, glow: fire.broken ? 0.75 : 1.1 },
    });

    const { fate } = fire;
    const number = fire.broken ? pieces(fire.k) : '1';
    count.textContent = number || COUNT.forever;
    unit.textContent = number ? COUNT.unit : '';
    steps.textContent = fate.kind === 'dust' ? COUNT.leaves(Math.round(fate.nu)) : COUNT.stays;
  };

  const loop = createLoop({
    element: stage,
    update(dt) {
      clock += dt;
      idle += dt;
      if (!auto && !calm && !touching && idle > (hovering ? BORED * 3 : BORED)) {
        demo(true);
        grip = 1.5;
      }
      if (auto) {
        // 走回路線上之前先等一下，不要一邊追一邊跑
        if (Math.hypot(target.x - c.x, target.y - c.y) < 0.02) walked += dt;
        target = tour(walked);
        grip = Math.min(grip + dt * 3, 30);
      }
      const near = 1 - Math.exp(-grip * dt);
      const [dx, dy] = [target.x - c.x, target.y - c.y];
      // 0.01 個像素以內就算到了。c = i 這種點差一點點都會碎，一定要踩準
      if (Math.hypot(dx, dy) < 1e-4) Object.assign(c, target);
      else {
        c.x += dx * near;
        c.y += dy * near;
      }

      const news = fire.step(dt, c);
      if (calm) fire.settle();
      crackle((Math.hypot(dx, dy) * near) / unitLength, fire, auto);
      const { kind } = fire.fate;
      doubt = kind === 'thread' || kind === 'unsure' ? doubt + dt : 0;
      if (news === 'crack') say('crack');
      else if (news === 'heal') say('heal');
      else if (kind === 'thread' || kind === 'unsure') {
        if (doubt > 0.5) say(kind);
      } else if (fire.broken && fire.k >= DUST) say('dust');
      else if (!fire.broken && !auto && (said === 'start' || said === 'unsure' || said === 'thread' || (said === 'heal' && fire.since > 3))) say('whole');
      else if (!fire.broken && auto && said !== 'start' && fire.since > 3) say('start');
    },
    render: show,
  });
  loop.start();
  mountMuteButton(find<HTMLButtonElement>('.mute'));

  debug({
    loop,
    fire,
    painter,
    c,
    goTo,
    tour: (time: number) => {
      walked = time % LAP;
      demo(true);
      Object.assign(c, tour(walked));
      target = tour(walked);
    },
    /** 著色器和 TypeScript 各量一遍，回傳差多少 */
    compare(w = 200, high = 3) {
      const furnace = new Furnace(document.createElement('div'), () => {});
      const h = Math.round(w * 0.75);
      const sheet = fire.sheet(high, h);
      const result = [sheet, mapSheet(h, h)].map((s) => {
        const seen = furnace.probe(s, w, h);
        const pixel = s.high / h;
        let off = 0;
        let sum = 0;
        for (let j = 0; j < h; j++) {
          for (let i = 0; i < w; i++) {
            const mark = measure(s.center.x + (i + 0.5 - w / 2) * pixel, s.center.y + (j + 0.5 - h / 2) * pixel, s, pixel);
            const worst = Math.max(...mark.map((v, q) => Math.abs(v * 255 - seen[(j * w + i) * 4 + q])));
            sum += worst;
            if (worst > 8) off++;
          }
        }
        return { mean: sum / (w * h), off: off / (w * h) };
      });
      furnace.destroy();
      return result;
    },
  });
}

const grow = ({ x, y, w, h }: Box): Box => ({ x: x - MARGIN, y: y - MARGIN, w: w + 2 * MARGIN, h: h + 2 * MARGIN });
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
