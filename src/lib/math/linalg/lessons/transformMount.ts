/** 矩陣變換第一幕的接線：兩枝箭頭、點一下走過去、在紙上畫、放平、三題 */
import { clamp, ease, onDrag, reducedMotion } from '@/lib/kit';
import { createPaper, num, onLight, quiz, reveal, sfx, type Grip, type Paper } from '../../paper';
import type { Pt } from '../../paper/pen';
import { showQuiz } from './coach';
import type { Box } from './labels';
import { act, det, gap, I, mix, undo, type Mat } from './mat';
import { judge, MIRROR, moodOf, onSheet, READ, settle, tidy } from './transform';
import { drawDesk, EYE, grabSize, type Walk } from './transformDraw';

export function mountTransform(stage: HTMLElement, strokes: Pt[][]) {
  const test = quiz();
  const button = (name: string) => document.querySelector<HTMLButtonElement>(`[data-do="${name}"]`)!;
  const [pencil, flatten, fresh, start] = ['pencil', 'undo', 'fresh', 'start'].map(button);
  const out = (name: string) => document.querySelectorAll<HTMLElement>(`[data-out="${name}"]`);

  let walk: Walk | null = null;
  /** 0、1、2 是第幾題，−1 是自由玩 */
  let step = -1;
  /** 紙的樣子追著箭頭跑，慢半拍才像橡皮 */
  let sheet: Mat = I;
  let speed: [Pt, Pt] = [[0, 0], [0, 0]];
  let line: Pt[] | null = null;
  /** 示範演到第幾秒 */
  let beat = 0;

  const paper = createPaper(stage, {
    view: ({ w }) => (w < 620 ? { x: [-2.6, 2.6], y: [-2.35, 2.15] } : { x: [-2.7, 2.7], y: [-2.3, 2.3] }),
    pad: { top: 16, bottom: 16, left: 12, right: 12 },
    label: '桌上釘著一張方格紙，紙上有一張吐舌頭的臉、一個「勇」字、一隻恐龍和一架紙飛機。圖釘的地方伸出綠色和紅色兩枝箭頭，拉箭頭，整張紙跟著歪',
    draw,
  });

  const now = (): Mat => [grips[0].at, grips[1].at];

  function draw(p: Paper) {
    const small = p.w < 620;
    const [a, b] = grips.map((g) => grabSize(small, g.held || g.el.hasAttribute('data-near'), p.touched ? undefined : beat));
    drawDesk(p, { m: now(), sheet, strokes, line, step, walk, left: edge(), rough: !p.touched, grab: [a, b], taken: walk ? taken() : [] });
  }

  /** 紙邊的右緣，矩陣寫在它旁邊 */
  function edge(): number {
    if (stage.clientWidth < 861) return 0;
    const margin = stage.closest('[data-sheet]')!.querySelector('[data-margin]')!;
    return margin.getBoundingClientRect().right - stage.getBoundingClientRect().left;
  }

  /** 疊在圖上的按鈕：步數要寫在看得到的地方 */
  function taken(): Box[] {
    const s = stage.getBoundingClientRect();
    return [...stage.querySelectorAll('.mute, .stage-tools .math-btn:not([hidden])')].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2, w: r.width, h: r.height };
    });
  }

  /* ---------------------------------------------- 兩枝箭頭 */

  let ticking = false;
  /** 紙追上箭頭，會彈一下 */
  function follow() {
    if (reducedMotion()) return void (sheet = now());
    if (ticking) return;
    ticking = true;
    paper.play((dt) => {
      const to = now();
      let rest = 0;
      const next = sheet.map((v, n) => v.map((x, l) => {
        const s = speed[n] as [number, number];
        s[l] += (1500 * (to[n][l] - x) - 46 * s[l]) * dt;
        rest = Math.max(rest, Math.abs(to[n][l] - x), Math.abs(s[l]) * 0.02);
        return x + s[l] * dt;
      }));
      sheet = next as unknown as Mat;
      if (rest > 0.0015) return;
      [sheet, speed, ticking] = [to, [[0, 0], [0, 0]], false];
      return false;
    });
  }

  let mood = 'rest';
  let dragged = 0;
  function changed() {
    follow();
    const m = now();
    const next = moodOf(m);
    if (paper.touched && next !== mood && ['flat', 'flipped', 'point'].includes(next)) sfx.snap();
    mood = next;
    flatten.classList.toggle('dead', next === 'flat' || next === 'point');
    flatten.setAttribute('aria-label', next === 'flat' || next === 'point' ? '放平：回不去了' : '放平');
    const d = det(m);
    out('det').forEach((el) => (el.textContent = num(d)));
  }

  // lock 在建立當下就會跑，那時候另一枝可能還不在
  const grips: Grip[] = [];
  for (const n of [0, 1] as const) grips.push(paper.grip({
    at: I[n],
    label: n ? '紅箭頭的尖端' : '綠箭頭的尖端',
    part: n ? 'j' : 'i',
    lock: ([x, y]) => settle([clamp(x, -2.4, 2.4), clamp(y, -2.1, 2.1)], grips[1 - n]?.at ?? I[1 - n]),
    start: () => (dragged = 0),
    move: () => {
      dragged++;
      changed();
      const m = moodOf(now());
      if (dragged > 4) reveal('moved');
      if (m === 'flipped' && step < 0) reveal('flip');
    },
    end: () => {
      reveal('moved');
      check();
    },
  }));

  /** 兩枝一起走到某個樣子 */
  let glide = 0;
  async function go(to: Mat, ms = 520) {
    const mine = ++glide;
    const from = now();
    await paper.tween(ms, (k) => {
      if (mine !== glide || grips.some((g) => g.held && 'held' in g.el.dataset)) return;
      const m = mix(from, to, k);
      grips.forEach((g, n) => (g.at = m[n]));
      changed();
    }, { ease: ease.inOutCubic });
    return mine === glide;
  }

  /* ---------------------------------------------- 點一下：走過去　拖著：畫 */

  let drew = false;
  const coarse = matchMedia('(pointer: coarse)');
  let drawing = !coarse.matches;
  const setPencil = (on: boolean) => {
    drawing = on;
    pencil.setAttribute('aria-pressed', String(on));
    stage.classList.toggle('drawing', on);
  };
  setPencil(drawing);
  pencil.addEventListener('click', () => {
    paper.touch();
    setPencil(!drawing);
  });

  onDrag(paper.canvas, {
    point: (e) => {
      const r = stage.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    },
    start: () => {
      drew = false;
      // 按在箭頭旁邊的，已經交給箭頭了
      if (grips.some((g) => 'held' in g.el.dataset) || !drawing) return false;
      const back = undo(now());
      if (!back) return false;
    },
    move: (p) => {
      if (!line && Math.hypot(p.x - p.startX, p.y - p.startY) < 6) return;
      const back = undo(now());
      if (!back) return;
      paper.touch();
      drew = true;
      const v = act(back, paper.inv([p.x, p.y]));
      line ??= [act(back, paper.inv([p.startX, p.startY]))];
      if (onSheet(v)) line.push(v);
      sfx.scratch(Math.hypot(p.dx, p.dy) / 14);
      paper.redraw();
    },
    end: () => {
      if (line && line.length > 1) strokes.push(line);
      line = null;
      syncTools();
      paper.redraw();
    },
  });
  // 剛畫完的那一下放手，瀏覽器還會送一個 click，不要當成點
  stage.addEventListener('click', (e) => {
    if (drew && e.target === paper.canvas) e.stopImmediatePropagation();
    drew = false;
  }, { capture: true });
  paper.canvas.addEventListener('click', (e) => {
    const r = stage.getBoundingClientRect();
    const at: Pt = [e.clientX - r.left, e.clientY - r.top];
    if (['i', 'j'].includes(paper.hit(at, 12) ?? '')) return;
    const back = undo(now());
    const v = back && tidy(act(back, paper.inv(at)));
    if (!v || !onSheet(v)) return;
    sfx.tap();
    walkTo(v);
  });
  function walkTo(v: Pt) {
    walk = { v, k: 0 };
    write();
    const mine = walk;
    void paper.tween(260 + 200 * (Math.abs(v[0]) + Math.abs(v[1])), (k) => (mine.k = k), { ease: (t) => t }).then(() => {
      if (walk !== mine) return;
      sfx.snap();
      reveal('walk');
    });
  }
  // 還沒走過路就點公式裡的 x、y：先走到恐龍的眼睛，圖上才有東西可以亮
  onLight((part) => {
    if (!walk && part && ['x', 'y', 'v'].includes(part)) walkTo(EYE);
  });
  function write() {
    const say = (v: number, c: string) => (Math.abs(v) < 0.05 ? `${c}的不用走` : `${c}的走 ${num(v, 1)} 步`);
    if (!walk) return;
    out('x').forEach((el) => (el.textContent = say(walk!.v[0], '綠')));
    out('y').forEach((el) => (el.textContent = say(walk!.v[1], '紅')));
  }

  /* ---------------------------------------------- 按鈕 */

  const syncTools = () => (fresh.hidden = !strokes.length && mood !== 'flat' && mood !== 'point');
  flatten.addEventListener('click', async () => {
    paper.touch();
    const m = now();
    if (!undo(m)) {
      reveal('flat');
      sfx.scratch(1);
      flatten.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '-3px' }, { translate: '0' }], { duration: 260 });
      return syncTools();
    }
    const skew = gap(m, I) > 0.2;
    sfx.flip();
    if ((await go(I)) && skew && strokes.length) reveal('undo');
  });
  fresh.addEventListener('click', () => {
    strokes.length = 0;
    walk = null;
    sfx.flip();
    void go(I, 300).then(syncTools);
    syncTools();
  });

  /* ---------------------------------------------- 三題 */

  function check() {
    syncTools();
    if (mood === 'flat' && step < 0) reveal('flat');
    if (step < 0) return;
    const m = now();
    const { ok, say } = judge(step, m);
    test.say(say);
    if (say) showQuiz(stage);
    if (!ok) return;
    const right = step === 0 ? MIRROR : step === 1 ? READ : m;
    void go(right, 160);
    sfx.snap();
    test.check(step);
    const done = step;
    if (done === 2) {
      reveal('flat');
      step = -1;
      syncTools();
      return;
    }
    setTimeout(() => {
      if (step !== done) return;
      ask(done + 1);
    }, 1300);
  }
  function ask(n: number) {
    step = n;
    walk = null;
    start.hidden = true;
    void go(I);
    test.say(n === 1 ? '這題沒有虛線，也不給你看箭頭的數字。數格子。' : '');
    showQuiz(stage);
    paper.redraw();
  }
  start.addEventListener('click', () => {
    paper.touch();
    test.reset();
    ask(0);
  });

  /* ---------------------------------------------- 沒人碰的時候 */

  paper.attract((t) => {
    beat = t;
    // 前半秒從端正的樣子開始歪，才看得出是同一張紙
    const k = Math.min(t / 1.6, 1);
    const s = t * 1.15;
    grips[0].at = [1 + k * (0.22 * Math.sin(s * 0.9)), k * 0.42 * Math.sin(s * 0.62)];
    grips[1].at = [k * -0.62 * Math.sin(s * 0.8), 1 + k * 0.24 * Math.sin(s * 1.3)];
    changed();
  }, 1.9);
  paper.onTouch(() => {
    // 示範停在哪裡就從哪裡接手，數字先整理一下
    grips.forEach((g) => (g.at = tidy(g.at)));
    changed();
  });
  syncTools();

  return { paper, grips, ask, go, get state() { return { m: now(), step, walk, strokes: strokes.length, mood }; } };
}
