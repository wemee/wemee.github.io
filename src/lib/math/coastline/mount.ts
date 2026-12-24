/** 接線：兩腳規、剪尺、換島、鏡頭。量在 walk.ts，畫在 draw.ts */
import { clamp, debug, reducedMotion } from '@/lib/kit';
import { createPaper, reveal, type Pt, type View } from '@/lib/math/paper';
import { marginOf } from '@/lib/math/paper/paper';
import { aim, between, camFor, chartRuler, chartX, drawBar, drawChart, drawDividers, drawInset, drawLabels, drawMap, drawReach, drawWalk, fitOf, hingeOf, homeCam, inner, kmText, layoutOf, viewOf, type Cam, type Dot, type Layout } from './draw';
import type { Place } from './place';
import { blend, lastStep, pace, poseAt, soFar, trackOf, type Pose } from './pose';
import { createSteps } from './sounds';
import { lengthOf, spotAt, walk, type Walk } from './walk';

const FOLD = 0.5;
const WALK = 2.2;
/** 示範量完一次停多久，讓人看清楚答案 */
const REST = 1.1;
/** 示範剪到這裡就從頭來 */
const DEMO_END = 1;

interface Page { ruler: number; from: number; dots: Dot[]; olds: number[]; answer: number | null }

export async function mountCoast(stage: HTMLElement) {
  const { SHORTEST, closest, loadPlaces } = await import('./place');
  const places = loadPlaces();
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => stage.querySelector<T>(`[data-co="${q}"]`)!;
  const fresh = (p: Place): Page => ({ ruler: p.rulers[0], from: p.start, dots: [], olds: [], answer: null });
  const pages = { taiwan: fresh(places.taiwan), penghu: fresh(places.penghu) };

  let place = places.taiwan;
  let page = pages.taiwan;
  let w: Walk = walk(place.ring, page.ruler, page.from);
  let track = trackOf(w);
  /** 上一次量的，用鉛筆留在圖上比 */
  let before: Walk | null = null;
  /** 正在走：t 秒；fold 是收腳要花的時間 */
  let run: { t: number; fold: number; from: Pose } | null = null;
  /** 手正拉著哪裡 */
  let held: 'foot' | 'hinge' | 'chart' | null = null;
  const clack = createSteps();

  let size = '';
  let left = 0;
  let l: Layout = layoutOf(stage.clientWidth, stage.clientHeight, 0);
  let cam: Cam = { x: 0, y: 0, k: 1 };
  let goal: Cam | null = null;
  /** 鏡頭聽誰的：跟著尺、看整座島、手自己拉過 */
  let mode: 'auto' | 'home' | 'free' = 'auto';
  const target = () => (mode === 'home' ? homeCam(place, l) : camFor(place, w, l));

  const [name, olds, now, how, more, said] = ['name', 'olds', 'now', 'how', 'more', 'said'].map((q) => $(q));
  const cut = $<HTMLButtonElement>('cut');
  const range = $<HTMLInputElement>('range');
  const swap = $<HTMLButtonElement>('swap');
  /** 滑鼠在小圖上 */
  let hot = false;

  const base = document.createElement('canvas');
  const scratch = document.createElement('canvas');
  let baked = '';

  const paper = createPaper(stage, {
    label: '一張空白的台灣地圖，一支兩腳規沿著海岸一步一步走，走過的地方連成紅色折線',
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    pins: () => false,
    view,
    draw(p) {
      // 地圖不動的時候不用重畫
      const key = `${place.id} ${p.w} ${p.h} ${p.ox} ${p.oy} ${p.ux}`;
      const scale = p.canvas.width / p.w;
      if (key !== baked) {
        baked = key;
        base.width = p.canvas.width;
        base.height = p.canvas.height;
        const g = base.getContext('2d')!;
        g.setTransform(scale, 0, 0, scale, 0, 0);
        drawMap(Object.assign(Object.create(p) as typeof p, { g }), place, scratch, scale);
      }
      p.g.drawImage(base, 0, 0, p.w, p.h);
      drawLabels(p, place, l.small, [l.chart, l.inset, l.answer]);
      const step = run ? Math.max(run.t - run.fold, 0) / WALK : 1;
      const k = run ? pace(lastStep(w), Math.min(step, 1)) : 0;
      if (before) drawWalk(p, place, before, Infinity, true);
      if (!run || run.t >= run.fold) drawWalk(p, place, w, run ? Math.floor(k) + 1 : Infinity);
      const pose = run && run.t < run.fold ? blend(run.from, stand(), ease(run.t / run.fold)) : stand(k);
      if (held === 'foot') drawReach(p, pose.stay, w.ruler, pose.swing);
      drawDividers(p, pose, l, p.touched || reducedMotion() ? 1 : 1.12 - 0.12 * Math.cos(performance.now() / 260));
      foot.at = pose.swing;
      hinge.at = p.inv(hingeOf(p, pose, l));

      drawBar(p, l);
      const total = run ? soFar(w, k) : w.total;
      drawChart(p, l.chart, { dots: page.dots, now: { ruler: w.ruler, total }, floor: place.floor, small: l.small, busy: !!run });
      const near = dived();
      const other = place.id === 'taiwan' ? places.penghu : places.taiwan;
      drawInset(p.g, l.inset, near ? place : other, near ? '看整座島' : `換量${other.short}`, near
        ? { view: [p.box.x[0] + left / p.ux, p.box.y[0], p.box.x[1], p.box.y[1]], walk: w, upto: run ? Math.floor(k) : Infinity, hot }
        : { hot });
      write(total);
    },
  });

  const stand = (k = 0): Pose => poseAt(track, k, Math.ceil(44 / (w.ruler * cam.k)));
  const dived = () => cam.k > homeCam(place, l).k * 1.15;
  const ease = (s: number) => s * s * (3 - 2 * s);

  /* ---------------------------------------------- 鏡頭 */

  let chasing = false;
  /** 往目標靠過去；拉著尺的時候目標會一直變 */
  function chase(to: Cam | null = target()) {
    goal = to;
    if (!goal || chasing) return;
    if (reducedMotion()) {
      cam = goal;
      goal = null;
      return look();
    }
    chasing = true;
    paper.play((dt) => {
      if (goal) {
        cam = between(l, cam, goal, w.feet[0], 1 - Math.exp(-dt * 5.5));
        if (Math.abs(Math.log(goal.k / cam.k)) < 0.002 && Math.hypot(goal.x - cam.x, goal.y - cam.y) * cam.k < 0.4) {
          cam = goal;
          goal = null;
        }
        look();
      }
      if (!goal) return (chasing = false);
    });
  }
  /** 紙要看的範圍。紙的大小變了，版面和鏡頭跟著重算 */
  function view({ w: width, h }: { w: number; h: number }) {
    left = marginOf(stage).left;
    if (size !== `${width} ${h} ${left}`) {
      size = `${width} ${h} ${left}`;
      l = layoutOf(width, h, left);
      if (mode !== 'free') cam = target();
      goal = null;
      placeButtons();
    }
    return viewOf(cam, width - left, h);
  }
  // look 的型別只寫了 View，但它和建立時的 view 一樣吃函式；給函式，之後改視窗大小才會重算
  const look = () => paper.look(view as unknown as View);
  /** 以畫面上的一點為中心放大 */
  function zoom(by: number, [x, y]: Pt = l.dive) {
    paper.touch();
    const from = goal ?? cam;
    const k = clamp(from.k * by, homeCam(place, l).k, 1200);
    const of: Pt = [from.x + (x - l.mid[0]) / from.k, from.y - (y - l.mid[1]) / from.k];
    mode = 'free';
    return k <= homeCam(place, l).k * 1.001 ? ((mode = 'home'), homeCam(place, l)) : aim(l, of, [x, y], k);
  }

  /* ---------------------------------------------- 量 */

  function measureAt(ruler: number, from = page.from) {
    page.ruler = clamp(ruler, SHORTEST, place.rulers[0]);
    page.from = from;
    w = walk(place.ring, page.ruler, from);
    track = trackOf(w);
    range.value = String(Math.log2(page.ruler));
    cut.textContent = page.ruler < SHORTEST * 1.01 ? '換回長尺' : '尺剪短一半';
  }
  /** 上一個答案劃掉 */
  function cross() {
    if (page.answer !== null) page.olds = [...page.olds, page.answer].slice(-4);
    page.answer = null;
  }
  /** 收腳、從頭走一圈 */
  function go(ruler: number) {
    if (run) settle();
    const from = stand();
    const change = ruler !== page.ruler;
    before = change && page.answer !== null && ruler < page.ruler ? w : null;
    cross();
    measureAt(ruler);
    run = { t: 0, fold: change ? FOLD : 0, from };
    mode = 'auto';
    chase();
    if (reducedMotion()) settle();
  }
  function advance(dt: number): boolean {
    if (!run) return false;
    run.t += dt;
    // 自己示範的時候不出聲
    if (paper.touched && run.t > run.fold) clack.walk(pace(lastStep(w), Math.min((run.t - run.fold) / WALK, 1)), dt, w.ruler);
    if (run.t < run.fold + WALK) return true;
    settle();
    return false;
  }
  function settle() {
    run = null;
    clack.rest();
    // 抓一下又放掉、什麼都沒變：剛才那個答案不用劃掉
    if (page.olds.at(-1) === w.total) page.olds = page.olds.slice(0, -1);
    const last = page.olds.at(-1);
    page.answer = w.total;
    page.dots = [...page.dots.filter((d) => Math.abs(Math.log(d.ruler / w.ruler)) > 0.05), { ruler: w.ruler, total: w.total }];
    if (paper.touched) {
      said.textContent = `尺長 ${kmText(w.ruler)}，${place.name}的海岸線長 ${digits(w.total)} 公里`;
      if (last !== undefined && w.total > last) reveal('cut');
      if (w.ruler <= 1) reveal('again');
      if (w.ruler <= 0.25) reveal('port');
      if (fitOf(page.dots)) reveal('slope');
    }
    paper.redraw();
  }
  const digits = (v: number) => (place.id === 'taiwan' ? Math.round(v).toLocaleString('en-US') : v.toFixed(1));
  const tell = (d: number) => {
    const n = digits(Math.abs(d));
    return Number(n) ? `比剛才${d > 0 ? '多' : '少'} ${n} 公里` : '和剛才一樣';
  };

  /* ---------------------------------------------- 答案欄 */

  let wrote = '';
  function write(total: number) {
    const text = `${place.name}|${digits(total)}|${page.olds.map(digits).join(' ')}|${w.ruler}|${w.steps}|${!!run}|${l.small}`;
    if (text === wrote) return;
    wrote = text;
    name.textContent = place.name;
    now.textContent = digits(total);
    now.classList.toggle('sure', !run);
    const steps = `${w.steps.toLocaleString('en-US')} 步`;
    how.textContent = l.small ? `${kmText(w.ruler)} × ${steps}` : `尺長 ${kmText(w.ruler)}，一圈 ${steps}`;
    olds.replaceChildren(...page.olds.slice(!l.small ? -4 : total < 1000 ? -3 : -2).map((v) => Object.assign(document.createElement('s'), { textContent: digits(v) })));
    const last = page.olds.at(-1);
    more.textContent = run || last === undefined ? '' : tell(total - last);
  }

  /* ---------------------------------------------- 抓得到的東西 */

  const grab = (what: typeof held) => {
    if (run) settle();
    if (held) return;
    held = what;
    before = null;
    cross();
  };
  const drop = () => {
    held = null;
    settle();
    clack.tap(w.ruler, false, 90);
    mode = 'auto';
    chase();
  };
  const state = () => `尺長 ${kmText(w.ruler)}，總長 ${digits(w.total)} 公里`;

  const foot = paper.grip({
    at: w.feet[1],
    label: '兩腳規的前腳，拉開或收短就是換一把尺',
    say: state,
    start: () => grab('foot'),
    move: ([x, y]) => measureAt(Math.hypot(x - w.feet[0][0], y - w.feet[0][1])),
    end: drop,
    step: ([dx, dy], big) => {
      grab('foot');
      measureAt(page.ruler * 2 ** ((dx || dy) * (big ? 1 : 0.25)));
      drop();
    },
  });
  /** 轉軸比踩著的腳偏多少，整支移動時不要變 */
  let off: Pt = [0, 0];
  const hinge = paper.grip({
    at: w.feet[0],
    label: '兩腳規的轉軸，整支搬到海岸的別處',
    say: state,
    start: (grip) => {
      grab('hinge');
      off = [grip.at[0] - w.feet[0][0], grip.at[1] - w.feet[0][1]];
    },
    move: ([x, y]) => measureAt(page.ruler, closest(place, [x - off[0], y - off[1]])),
    end: drop,
    step: ([dx, dy], big) => {
      grab('hinge');
      measureAt(page.ruler, spotAt(place.ring, along(page.from) + (dx || dy) * page.ruler * (big ? 5 : 1)));
      drop();
    },
  });
  const along = (spot: number) => {
    const i = Math.floor(spot);
    const { along: a } = place.ring;
    return a[i] + (a[i + 1] - a[i]) * (spot - i);
  };

  /** 對數圖的橫軸就是一條拉桿，用瀏覽器自己的 range，鍵盤和報讀都不用重做 */
  range.addEventListener('input', () => {
    paper.touch();
    grab('chart');
    measureAt(2 ** Number(range.value));
    range.setAttribute('aria-valuetext', state());
    mode = 'auto';
    chase();
  });
  range.addEventListener('change', () => held === 'chart' && drop());

  cut.addEventListener('click', () => {
    paper.touch();
    const next = page.ruler < SHORTEST * 1.01 ? place.rulers[0] : Math.max(page.ruler / 2, SHORTEST);
    if (next < page.ruler) clack.snip();
    go(next);
    walkOn();
  });
  let walking = false;
  /** 一格一格走完。走到一半又按一次，就換走新的那一圈 */
  function walkOn() {
    if (walking || !run) return;
    walking = true;
    paper.play((dt) => (walking = advance(dt)));
  }
  swap.addEventListener('click', () => {
    paper.touch();
    if (dived()) {
      mode = 'home';
      return chase();
    }
    if (run) settle();
    place = place.id === 'taiwan' ? places.penghu : places.taiwan;
    page = pages[place.id];
    before = null;
    range.max = String(Math.log2(place.rulers[0]));
    const again = page.answer !== null;
    measureAt(page.ruler, page.from);
    mode = 'home';
    const home = homeCam(place, l);
    cam = { ...home, k: home.k * 0.6 };
    chase();
    placeButtons();
    if (place.id === 'penghu') reveal('penghu');
    if (again) return;
    run = { t: 0, fold: 0, from: stand() };
    if (reducedMotion()) settle();
    walkOn();
  });
  for (const type of ['pointerenter', 'focus', 'pointerleave', 'blur'] as const)
    swap.addEventListener(type, () => {
      hot = type === 'pointerenter' ? matchMedia('(hover: hover)').matches : type === 'focus' && swap.matches(':focus-visible');
      paper.redraw();
    });
  $('in').addEventListener('click', () => chase(zoom(2)));
  $('out').addEventListener('click', () => chase(zoom(0.5)));

  /** 疊在畫布上的按鈕跟著版面走 */
  function placeButtons() {
    const { inset, chart } = l;
    Object.assign(swap.style, { left: `${inset.x}px`, top: `${inset.y}px`, width: `${inset.w}px`, height: `${inset.h}px` });
    const i = inner(chart, l.small);
    const [a, b] = [chartX(i, SHORTEST), chartX(i, place.rulers[0])];
    // 拉桿的頭 32px 寬，頭的中心要剛好落在刻度上
    Object.assign(range.style, { left: `${a - 16}px`, width: `${b - a + 32}px`, top: `${i.y + i.h - 22}px` });
  }

  /* ---------------------------------------------- 在紙上拖、捏 */

  const fingers = new Map<number, Pt>();
  const at = (e: PointerEvent): Pt => {
    const box = paper.canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  paper.canvas.style.touchAction = 'pan-y';
  // 兩隻手指是要放大地圖，不是放大整個網頁
  for (const type of ['touchstart', 'touchmove'] as const)
    paper.canvas.addEventListener(type, (e) => e.touches.length > 1 && e.cancelable && e.preventDefault(), { passive: false });
  paper.canvas.addEventListener('pointerdown', (e) => {
    const p = at(e);
    // 按在黃點旁邊的，紙已經轉交給它了
    if (e.button || foot.held || hinge.held) return;
    fingers.set(e.pointerId, p);
    paper.canvas.setPointerCapture(e.pointerId);
  });
  paper.canvas.addEventListener('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    const p = at(e);
    const others = [...fingers].filter(([id]) => id !== e.pointerId).map(([, q]) => q);
    if (!others.length && !dived()) return;
    if (!others.length && !paper.touched && Math.hypot(p[0] - last[0], p[1] - last[1]) < 4) return;
    paper.touch();
    fingers.set(e.pointerId, p);
    goal = null;
    const [q] = others;
    if (q) {
      const by = Math.hypot(p[0] - q[0], p[1] - q[1]) / Math.max(Math.hypot(last[0] - q[0], last[1] - q[1]), 1);
      cam = zoom(by, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
    }
    const slide = q ? 0.5 : 1;
    if (mode !== 'home' || !q) {
      mode = 'free';
      const { box } = place;
      cam = {
        ...cam,
        x: clamp(cam.x - ((p[0] - last[0]) * slide) / cam.k, box.x[0], box.x[1]),
        y: clamp(cam.y + ((p[1] - last[1]) * slide) / cam.k, box.y[0], box.y[1]),
      };
    }
    look();
  });
  for (const type of ['pointerup', 'pointercancel'] as const) paper.canvas.addEventListener(type, (e) => fingers.delete(e.pointerId));
  // 觸控板捏合會變成按著 Ctrl 的滾輪；單純的滾輪留給捲頁
  paper.canvas.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    goal = null;
    const box = paper.canvas.getBoundingClientRect();
    cam = zoom(Math.exp(-clamp(e.deltaY, -60, 60) * 0.012), [e.clientX - box.left, e.clientY - box.top]);
    look();
  }, { passive: false });

  /* ---------------------------------------------- 沒人碰的時候自己量 */

  look();
  placeButtons();
  measureAt(page.ruler);
  if (reducedMotion()) {
    go(32);
  } else {
    let last = 0;
    let wait = 0;
    run = { t: 0, fold: 0.35, from: stand() };
    paper.attract((t) => {
      const dt = t - last;
      last = t;
      if (run) {
        advance(dt);
        wait = REST;
      } else if ((wait -= dt) <= 0) {
        if (page.ruler <= DEMO_END * 1.01) Object.assign(page, fresh(place));
        go(page.answer === null ? place.rulers[0] : page.ruler / 2);
      }
    });
    // 換手：走到一半的直接走完，答案留著，從這裡接著玩
    paper.onTouch(() => run && settle());
  }

  debug({
    paper, places, go: (r: number) => { paper.touch(); go(r); settle(); chase(); },
    get state() { return { place: place.id, ...page, total: w.total, steps: w.steps, cam, mode, run, chart: { ...inner(l.chart, l.small) }, D: fitOf(page.dots) }; },
    spot: () => ({ foot: paper.px(foot.at), hinge: paper.px(hinge.at), at: paper.px(w.feet[0]) }),
    rulerAt: (x: number) => chartRuler(inner(l.chart, l.small), x), length: () => lengthOf(place.ring),
  });
}
