/** 一張紙：畫一筆，放手就長；長好之後拖轉折，整片一起變。 */
import { debug, ease, onDrag, reducedMotion } from '@/lib/kit';
import { createPaper, num, reveal, sfx, type Grip, type Paper } from '../paper';
import type { Pt } from '../paper/pen';
import { lengthOf } from '../fourier/path';
import { DOODLES, strokeOf } from './doodles';
import { drawShow, type Look } from './draw';
import { dist, mix, type Box } from './rule';
import { Show, turned, type Detail } from './show';
import { createCrumble } from './sounds';
import { MOST, isStroke, reach, read, twins } from './stroke';

type Shape = 'tall' | 'flat' | 'wide';
const shapeOf = (w: number, h: number): Shape => (w > 860 ? 'wide' : h < 420 ? 'flat' : 'tall');
/** 每種紙看得到幾格 */
const VIEW = {
  tall: { x: [-6.5, 6.5], y: [-9, 9] },
  flat: { x: [-8.6, 8.6], y: [-5.6, 5.6] },
  wide: { x: [-12.6, 12.6], y: [-8.8, 8.8] },
} as const;
/** 四周要留多少 px：左上角那一小塊（寬、高）、邊、右上的靜音鈕、下面的字和按鈕。tools 是右上那兩顆按鈕，圖放在它們旁邊的時候要讓開 */
const SPARE = {
  tall: { corner: [142, 122], edge: 18, top: 24, right: 46, tools: 46, bottom: 104 },
  flat: { corner: [142, 118], edge: 18, top: 24, right: 50, tools: 50, bottom: 62 },
  wide: { corner: [224, 196], edge: 48, top: 40, right: 64, tools: 172, bottom: 84 },
} as const;

/** 拖的時候最長的一段能到底線的幾倍 */
const STRETCH = 0.86;
/** 一代一代長的時候、長好的時候，最多畫幾段；手機少一點 */
const CAP = { wide: 60_000, tall: 30_000, flat: 30_000 } as const;

const SAY = {
  demo: '換你，在紙上畫一筆',
  empty: '在紙上畫一筆',
  short: '太短了，畫長一點',
  drag: '拖一個黃點，整片一起動',
  again: '空白的地方再畫一筆，就換一張',
  stuck: '再拉，這一段會比頭尾的距離還長，越換越大',
  over: '超過 2 了：縮小版的面積加起來比整張還大，一定有地方疊在一起',
  closed: '頭尾碰在一起了，我在兩邊各接一截',
  long: '有一段比頭尾的距離還長，越換會越大。兩邊各接一截',
  crowded: '太擠了，換下去會糊成一團。兩邊各接一截',
  straight: '直線換成直線，還是直線。把中間那點拉起來',
};

export function mountFractal(stage: HTMLElement): Paper {
  const find = <T extends HTMLElement>(name: string) => stage.querySelector<T>(`[data-fr="${name}"]`)!;
  const pad = find('pad');
  const hint = find('hint');
  const button = { ring: find<HTMLButtonElement>('ring'), wipe: find<HTMLButtonElement>('wipe') };
  const still = reducedMotion();

  let show: Show | null = null;
  /** 演到第幾筆；null 是有人動手了，不再自己換 */
  let demo: number | null = 0;
  /** 示範長好之後過了幾秒 */
  let rest = 0;
  /** 示範拉轉折之前的樣子 */
  let calm: Pt[] = [];
  /** 上一張，正在淡出 */
  let leaving: { show: Show; look: Look; alpha: number } | null = null;
  /** 正在畫的這一筆 */
  let live: Pt[] = [];
  let wantRing = false;
  let held: number | null = null;
  let piece: number | null = null;
  let parts: Float64Array[] = [];
  let bent = false;
  /** 這一筆剛長好的時候是幾維，拖出差別才講維度 */
  let was = 1;
  /** 正在移到新位置；數字換了就是被打斷 */
  let moving = 0;
  const box = { x: 0, w: 0, h: 0, shape: shapeOf(stage.clientWidth, stage.clientHeight) };

  const paper: Paper = createPaper(stage, {
    grid: 'square',
    view: ({ w, h }) => {
      const { x, y } = VIEW[shapeOf(w, h)];
      return { x: [...x], y: [...y] };
    },
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    label: '一張格子紙。畫一筆，每一小段都會換成整筆的縮小版，一代一代長成碎形',
    pins: () => false,
    draw,
  });

  /* ------------------------------------------------ 版面 */

  const room = (l: number, t: number, r: number, b: number): Box => {
    const [x0, y1] = paper.inv([l, t]);
    const [x1, y0] = paper.inv([r, b]);
    return { x: [x0, x1], y: [y0, y1] };
  };
  /** 可以放圖的兩塊空地：左上角那一小塊的右邊，或下面 */
  function rooms(): Box[] {
    const { corner, edge, top, right, tools, bottom } = SPARE[box.shape];
    const [l, r, b] = [box.x, box.w, box.h - bottom];
    return [room(l + corner[0], top, r - tools, b), room(l + edge, corner[1], r - Math.max(edge, right), b)];
  }
  function detail(quick = false): Detail {
    const cap = CAP[box.shape] / (show?.ring || wantRing ? 3 : 1);
    return quick ? { tiny: 2.2 / paper.ux, cap: cap / 3 } : { tiny: 1.3 / paper.ux, cap };
  }

  function layout(p: Paper): void {
    const x = p.coveredLeft;
    if (box.w === p.w && box.h === p.h && box.x === x) return;
    Object.assign(box, { x, w: p.w, h: p.h, shape: shapeOf(p.w, p.h) });
    stage.style.setProperty('--fr-left', `${x}px`);
    leaving = null;
    moving++;
    if (!show) return;
    // 示範正拉到一半：先放回原來的樣子再擺，不然會越拉越歪
    if (demo !== null && held !== null) show.bend(calm);
    held = null;
    show.place(rooms());
    calm = show.rule;
    settle();
  }

  const look = (): Look => ({
    corner: { x: box.x + (box.shape === 'wide' ? 28 : 12), y: box.shape === 'wide' ? 20 : 8, small: box.shape !== 'wide' },
    name: demo === null ? undefined : DOODLES[demo % DOODLES.length].name,
    dots: show?.phase === 'done',
    held,
    piece,
  });

  function draw(p: Paper): void {
    layout(p);
    if (leaving) drawShow(p, leaving.show, { ...leaving.look, alpha: leaving.alpha });
    if (show) drawShow(p, show, look());
    if (live.length > 1) p.curve(live, { pen: 'ink', width: 4.6, seed: 5 });
  }

  /* ------------------------------------------------ 時間：有事才跑，長好就停 */

  const crumble = createCrumble();
  let running = false;
  function wake(): void {
    if (running) return void paper.redraw();
    running = true;
    paper.play((dt) => (running = tick(dt)));
  }
  function tick(dt: number): boolean {
    if (leaving && (leaving.alpha -= dt * 3.5) <= 0) leaving = null;
    if (!show) return !!leaving;
    if (show.phase !== 'done') {
      show.step(dt);
      // 示範不出聲，你畫的才有
      if (demo === null) crumble(show);
      if ((show.phase as string) === 'done') ripe();
      return true;
    }
    if (demo === null || still) return !!leaving;
    rest += dt;
    perform(rest);
    return true;
  }

  /** 示範：長好了先看一眼，再自己拉一個轉折，然後換下一筆 */
  function perform(t: number): void {
    if (!show || demo === null) return;
    const { sway } = DOODLES[demo % DOODLES.length];
    const s = Math.min(Math.max((t - 1) / 4.4, 0), 1);
    if (s > 0 && s < 1) {
      const span = dist(calm[0], calm[calm.length - 1]) * 0.13 * Math.sin(Math.PI * s);
      const turn = s * 2 * Math.PI * 1.5;
      const to: Pt = [calm[sway][0] + Math.cos(turn) * span, calm[sway][1] + Math.sin(turn) * span];
      held = sway;
      swap(calm, sway, to);
      show.count(detail(true));
    } else if (s === 1 && held !== null) {
      held = null;
      show.bend(calm);
      settle();
    }
    if (t > 7) next();
  }
  function next(): void {
    demo = (demo ?? -1) + 1;
    leave();
    play();
  }
  function play(): void {
    const doodle = DOODLES[(demo ?? 0) % DOODLES.length];
    show = new Show(strokeOf(doodle), { ring: doodle.ring, rooms: rooms(), detail: detail(), draw: true });
    start();
  }
  function start(): void {
    rest = 0;
    held = null;
    unpick();
    was = show?.dimension ?? 1;
    button.ring.setAttribute('aria-pressed', String(!!show?.ring));
    if (still) show?.finish();
    if (show?.phase === 'done') ripe();
    grips();
    wake();
  }

  /** 長好了 */
  function ripe(): void {
    if (!show) return;
    settle();
    calm = show.rule;
    if (demo !== null) return;
    reveal('grown');
    if (show.kind === 'straight') tell(SAY.straight, true);
    else tell(bent ? SAY.again : SAY.drag);
  }
  /** 停下來了，補上細節 */
  function settle(): void {
    if (!show) return;
    show.count(detail());
    parts = show.phase === 'done' ? show.rule.slice(1).map((_, i) => show!.part(i)) : [];
    grips();
    paper.redraw();
  }
  function leave(): void {
    moving++;
    if (show && show.phase !== 'draw') leaving = { show, look: { ...look(), dots: false }, alpha: 0.8 };
    show = null;
    unpick();
    grips();
  }

  function tell(text: string, teacher = false): void {
    if (hint.textContent !== text) hint.textContent = text;
    hint.hidden = !text;
    hint.classList.toggle('teacher', teacher);
  }

  /* ------------------------------------------------ 轉折 */

  /** 第 j 個轉折換到 to，踩在同一點的跟著走 */
  function swap(rule: readonly Pt[], j: number, to: Pt): void {
    const mine = twins(rule, j);
    show!.bend(rule.map((p, i) => (mine.includes(i) ? to : p)));
    grips();
  }

  let stuck = false;
  const points: Grip[] = Array.from({ length: MOST + 3 }, (_, j) => paper.grip({
    at: [0, 0],
    label: `第 ${j + 1} 個轉折`,
    lock: (at, by) => {
      if (by === 'put' || !show) return at;
      // 離紙邊留一點：點貼著邊的話，它外側長出來的東西沒地方去，整張圖就得縮到看不見
      const gap = box.shape === 'wide' ? 56 : 30;
      const { x, y } = room(box.x + gap, gap, box.w - gap, box.h - gap);
      const inside: Pt = [Math.min(Math.max(at[0], x[0]), x[1]), Math.min(Math.max(at[1], y[0]), y[1])];
      const to = reach(show.rule, j, inside, STRETCH);
      stuck = dist(to, inside) > 0.15;
      return to;
    },
    start: () => {
      if (!show) return;
      moving++;
      // 示範拉到一半被接手，就從那個樣子接著拉
      demo = null;
      held = j;
      shrunk = 1;
      unpick();
      buttons();
    },
    move: (at) => {
      if (!show) return;
      if (demo !== null) demo = null;
      swap(show.rule, j, at);
      show.count(detail(true));
      crowd(at);
      tell(stuck ? SAY.stuck : show.dimension > 2.005 ? SAY.over : '', true);
      if (Math.abs(show.dimension - was) > 0.12) reveal('dim');
    },
    end: (_, grip) => {
      // 按方向鍵也會走到這裡，那時候還算抓著
      if (!grip.held) sfx.tap();
      held = null;
      shrunk = 1;
      if (!show) return;
      bent = true;
      reveal('bent');
      buttons();
      settle();
      if (!stuck && show.dimension <= 2.005) tell(SAY.again);
      roomy();
    },
    say: () => (show ? `維度 ${show.dimension.toFixed(2)}` : ''),
  }));
  function grips(): void {
    points.forEach((grip, j) => {
      const at = show?.rule[j];
      // 踩在同一點的只留一個，不然會搶
      const on = !!at && show?.phase === 'done' && twins(show.rule, j)[0] === j;
      grip.show(on);
      if (on && !(held === j && grip.held)) grip.put(at);
    });
  }

  /**
   * 拖的時候長出紙外：以手底下那一點為中心縮小，點不會從手裡滑走；拖回來就再放大。
   * 最多縮到一半，再多就先讓它出去一點，放手會重新擺好。
   */
  let shrunk = 1;
  function crowd(q: Pt): void {
    if (!show) return;
    const { x, y } = show.extent();
    const out = room(box.x + 8, 8, box.w - 8, box.h - 8);
    const fits = Math.min(
      (out.x[1] - q[0]) / Math.max(x[1] - q[0], 1e-9),
      (q[0] - out.x[0]) / Math.max(q[0] - x[0], 1e-9),
      (out.y[1] - q[1]) / Math.max(y[1] - q[1], 1e-9),
      (q[1] - out.y[0]) / Math.max(q[1] - y[0], 1e-9),
    );
    const k = Math.max(Math.min(fits, 1 / shrunk), 0.5 / shrunk);
    if (Math.abs(k - 1) < 1e-3) return;
    shrunk *= k;
    show.bend(show.rule.map((p) => mix(q, p, k)));
    grips();
  }
  /** 放手之後太小、或壓到旁邊的字，就重新擺好；差不多就不要動它 */
  function roomy(): void {
    if (!show) return;
    const to = show.fit(rooms());
    const k = dist(to[0], to[to.length - 1]) / dist(show.rule[0], show.rule[show.pieces]);
    if (k < 0.96 || k > 1.2 || astray()) travel(to, show.fan);
  }
  /** 圖有一截在紙外面，或蓋到左上角那一小塊 */
  function astray(): boolean {
    const { x, y } = show!.extent();
    const out = room(box.x, 0, box.w, box.h);
    if (x[0] < out.x[0] || x[1] > out.x[1] || y[0] < out.y[0] || y[1] > out.y[1]) return true;
    const { corner } = SPARE[box.shape];
    const [cx, cy] = [paper.inv([box.x + corner[0] - 40, 0])[0], paper.inv([0, corner[1] - 40])[1]];
    const main = show!.main();
    return show!.sides().some((turn) => {
      const line = turned(main, turn);
      for (let i = 0; i < line.length; i += 2) if (line[i] < cx && line[i + 1] > cy) return true;
      return false;
    });
  }
  /** 平移、放大到新位置，三條同時展開或收起來 */
  async function travel(to: Pt[], fan: number, after?: () => void): Promise<void> {
    if (!show) return;
    const mine = ++moving;
    const [target, from, open] = [show, show.rule, show.fan];
    target.count(detail(true));
    await paper.tween(650, (k) => {
      if (mine !== moving) return;
      target.fan = open + (fan - open) * k;
      target.bend(from.map((p, i) => mix(p, to[i], k)));
      grips();
    }, { ease: ease.inOutCubic });
    if (mine !== moving) return;
    after?.();
    settle();
  }

  /* ------------------------------------------------ 你畫 */

  let started = false;
  let rect = stage.getBoundingClientRect();
  onDrag(pad, {
    start: (p) => {
      rect = pad.getBoundingClientRect();
      started = false;
      live = [paper.inv([p.x, p.y])];
    },
    move: (p) => {
      // 一幀裡可能有好幾個點，全部拿來用，畫快的時候才不會漏掉轉折
      const events = p.event.getCoalescedEvents?.() ?? [];
      for (const e of events.length ? events : [p.event]) live.push(paper.inv([e.clientX - rect.left, e.clientY - rect.top]));
      if (!started && lengthOf(live) > 0.25) {
        started = true;
        demo = null;
        paper.touch();
        leave();
        tell('');
        wake();
      }
      if (started) paper.redraw();
    },
    end: () => {
      const raw = live;
      live = [];
      if (!started) {
        // 等不及的人點一下，直接看長好的樣子
        if (demo === null && show && show.phase !== 'done') {
          show.finish();
          ripe();
        }
        return;
      }
      if (!isStroke(raw)) {
        tell(SAY.short);
        return paper.redraw();
      }
      const stroke = read(raw);
      show = null;
      show = new Show(stroke, { ring: wantRing, rooms: rooms(), detail: detail() });
      tell(stroke.tails ? SAY[stroke.kind as 'closed' | 'long' | 'crowded'] : '', true);
      buttons();
      start();
    },
  });

  /* ------------------------------------------------ 指著哪一塊，那一塊就是整條 */

  pad.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons || show?.phase !== 'done' || held !== null || demo !== null) return;
    const { left, top } = pad.getBoundingClientRect();
    const [x, y] = paper.inv([e.clientX - left, e.clientY - top]);
    let [best, near]: [number | null, number] = [null, (22 / paper.ux) ** 2];
    parts.forEach((line, i) => {
      for (let k = 0; k < line.length; k += 2) {
        const d = (line[k] - x) ** 2 + (line[k + 1] - y) ** 2;
        if (d < near) [best, near] = [i, d];
      }
    });
    if (best === piece) return;
    if (best === null) return unpick();
    piece = best;
    tell(`這一塊，就是整條縮成 ${num(show.ratios[best])} 倍`);
    paper.redraw();
  });
  pad.addEventListener('pointerleave', () => unpick());
  function unpick(): void {
    if (piece === null) return;
    piece = null;
    if (show?.phase === 'done' && held === null) tell(bent ? SAY.again : SAY.drag);
    paper.redraw();
  }

  /* ------------------------------------------------ 按鈕 */

  function buttons(): void {
    button.wipe.hidden = false;
  }
  button.ring.addEventListener('click', () => {
    paper.touch();
    demo = null;
    wantRing = button.ring.getAttribute('aria-pressed') !== 'true';
    button.ring.setAttribute('aria-pressed', String(wantRing));
    tell(show ? (bent ? SAY.again : SAY.drag) : SAY.empty);
    if (!show) return;
    buttons();
    held = null;
    if (show.phase !== 'done') {
      show.finish();
      ripe();
    }
    const on = wantRing;
    const target = show;
    const to = target.circle(on, rooms());
    // 收起來的時候，最後才算回一條，裡面的顏色才會慢慢淡掉
    if (!on) target.ring = true;
    void travel(to, on ? 1 : 0, () => (target.ring = on));
  });
  button.wipe.addEventListener('click', () => {
    paper.touch();
    demo = null;
    held = null;
    leave();
    button.wipe.hidden = true;
    tell(SAY.empty);
    wake();
  });

  /* ------------------------------------------------ 開場 */

  paper.refit();
  tell(SAY.demo);
  play();

  debug({
    paper,
    get show() {
      return show;
    },
    skip: () => {
      show?.finish();
      ripe();
    },
  });
  return paper;
}
