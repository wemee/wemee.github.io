/** 特徵向量第一張紙的接線：撥藍針、響、換鐘、找完了 */
import { ease, onDrag, reducedMotion } from '@/lib/kit';
import { createPaper, quiz, reveal, sfx, type Paper } from '../../paper';
import type { Pt } from '../../paper/pen';
import { angle, apply, CLOCKS, covered, judge, settle, slant, swept, turn, unit, unseen, visit, type Seen } from './eigen';
import { compact, drawCase, drawHand, drawScene, drawSpring } from './eigenDraw';
import { chime, cog, land } from './eigenSound';
import { stampSpot } from './passStamp';

interface Record {
  t: number;
  seen: Seen;
  /** 找到第幾條 → 紅線畫到多長 */
  found: Map<number, number>;
  right: boolean;
}

/** 每個鐘一開始指的地方，都離答案有一段 */
const START = [-0.3, 1.25, 1.9, -0.35];
const STEP = Math.PI / 36;

export function mountEigen(stage: HTMLElement) {
  const test = quiz({ echo: false });
  const shelf = [...stage.querySelectorAll<HTMLButtonElement>('.shelf button')];
  const done = stage.querySelector<HTMLButtonElement>('[data-do="done"]')!;
  const fresh = (n: number): Record => ({ t: START[n], seen: unseen(), found: new Map(), right: false });
  const records = CLOCKS.map((_, n) => fresh(n));

  let pick = 0;
  let on = -1;
  let ring = 0;
  let time = 0;
  let landed = 1;
  let latest = -1;
  let pop = 0;
  let remark = '';

  const now = () => records[pick];
  /** 紙上和題目下面各寫一次：眼睛通常在圖上 */
  const say = (text: string) => {
    test.say(text);
    remark = test.passed ? '' : text;
    paper.redraw();
  };
  const paper = createPaper(stage, {
    grid: 'square',
    view: ({ w }) => (w < 620 ? { x: [-2.42, 2.42], y: [-2.3, 2.3] } : { x: [-2.3, 2.3], y: [-2.3, 2.3] }),
    pad: pads(),
    label: '方格紙上一個鬧鐘。藍針由你撥，紅針是一根彈簧，由鐘裡的矩陣決定指哪裡、伸多長。兩根針疊在同一條線上，鬧鐘就會響',
    draw: (p) => drawScene(p, { clock: CLOCKS[pick], t: now().t, seen: now().seen, found: now().found, ring, time, land: landed, left: edge(), latest, pop, grab: grab(), remark }),
  });

  function small(): boolean {
    return compact(stage.clientWidth, stage.clientHeight);
  }
  function pads() {
    // 手機橫拿：架子和按鈕都在兩邊，鐘可以從頂到底
    if (small() && stage.clientWidth > stage.clientHeight * 1.5) return { top: 8, right: 6, left: 6, bottom: 8 };
    return small() ? { top: 34, right: 6, left: 6, bottom: 70 } : { top: 10, right: 10, left: 10, bottom: 104 };
  }
  /** 沒人碰的時候黃點輕輕呼吸，告訴你這裡可以抓 */
  function grab(): number {
    const base = small() ? 13 : 16;
    if (!paper.touched) return base * (1.12 + 0.24 * Math.sin(performance.now() / 290));
    return base * (tip.held ? 1.45 : tip.el.hasAttribute('data-near') ? 1.25 : 1);
  }
  function edge(): number {
    const margin = stage.closest('[data-sheet]')?.querySelector('[data-margin]');
    if (!margin || stage.clientWidth < 861) return 0;
    return margin.getBoundingClientRect().right - stage.getBoundingClientRect().left;
  }
  addEventListener('resize', () => {
    paper.pad = pads();
    paper.refit();
    shelfDraw();
    aimStamp();
  });

  /** 甲上蓋在鐘旁邊的空地，不然下一步就看不到針 */
  function aimStamp(): void {
    const narrow = stage.clientWidth < 861;
    const spot = stampSpot({
      w: paper.w,
      h: paper.h,
      left: edge(),
      // 架子上還有紅筆寫的條數
      shelf: narrow ? 82 : 116,
      button: narrow ? 62 : 68,
      o: paper.px([0, 0]),
      r: paper.ux,
      red: paper.px(apply(CLOCKS[pick].m, unit(now().t))),
    });
    stage.style.setProperty('--stamp-left', `${spot.x}px`);
    stage.style.setProperty('--stamp-top', `${spot.y}px`);
    stage.style.setProperty('--stamp-size', `${spot.size}px`);
  }

  /* ---------------------------------------------- 撥針 */

  let notch = 0;
  /** 藍針轉到 t。snap：靠近會吸住 */
  function go(to: number, snap = true): void {
    const { lines, m } = CLOCKS[pick];
    const rec = now();
    const from = rec.t;
    const next = snap ? settle(to, lines) : { t: to, on: settle(to, lines, 1e-6).on };
    rec.t = from + turn(from, next.t);
    visit(rec.seen, from, rec.t);
    // 一下子揮過去也算經過
    const hits = swept(from, rec.t, lines).filter((n) => n !== on);
    if (next.on >= 0 && next.on !== on && !hits.includes(next.on)) hits.push(next.on);
    on = next.on;
    if (paper.touched) {
      const cell = Math.floor(rec.t / (Math.PI / 30));
      if (cell !== notch) cog(lines.length ? 1 - Math.min(Math.abs(slant(angle(unit(rec.t)), angle(apply(m, unit(rec.t))))) / 0.9, 1) : 0.4);
      notch = cell;
    }
    if (hits.length) hit(hits);
  }

  function hit(list: number[]): void {
    const rec = now();
    const { kind, lines } = CLOCKS[pick];
    latest = list[list.length - 1];
    if (paper.touched) chime(kind, lines[latest].k);
    shake();
    for (const n of list) if (!rec.found.has(n)) {
      rec.found.set(n, 0.02);
      void paper.tween(620, (k) => rec.found.has(n) && rec.found.set(n, Math.max(k, 0.02)), { ease: ease.outCubic });
    }
    pop = 1;
    void paper.tween(420, (k) => (pop = 1 - k));
    if (!paper.touched) return;
    if (pick === 0) reveal('first');
    if (pick === 0 && rec.found.size === 2) reveal('both');
    if (lines[latest].k < 0) reveal('back');
  }

  let shaking = false;
  function shake(): void {
    if (reducedMotion()) return;
    ring = 1;
    if (shaking) return;
    shaking = true;
    paper.play((dt) => {
      time += dt;
      ring = Math.max(ring - dt * 1.7, 0);
      return (shaking = ring > 0);
    });
  }

  const tip = paper.grip({
    at: unit(START[0]),
    label: '藍針的尖端',
    part: 'v',
    sound: false,
    // 建立的當下就會跑一次，那時候還在 START
    lock: (at: Pt) => unit(settle(angle(at), CLOCKS[pick].lines).t),
    move: follow,
    say: () => {
      const { lines } = CLOCKS[pick];
      const at = `藍針 ${Math.round((((now().t * 180) / Math.PI) % 360 + 360) % 360)} 度`;
      return on >= 0 ? `${at}，兩根針疊在一起，倍數 ${lines[on].k}` : at;
    },
  });
  function follow(at: Pt): void {
    test.lift();
    go(angle(at));
    if (remark) say('');
    reveal('turn');
  }
  // 示範的時候針在動，不好抓：滑鼠按在錶面哪裡，針就過去。手機不這樣做，不然會擋到捲頁
  onDrag(paper.canvas, {
    point: (e) => {
      const r = stage.getBoundingClientRect();
      const [x, y] = paper.inv([e.clientX - r.left, e.clientY - r.top]);
      return { x, y };
    },
    start: (p) => {
      const far = Math.hypot(p.x, p.y);
      if (p.event.pointerType !== 'mouse' || 'held' in tip.el.dataset || landed < 1 || far > 1.2 || far < 0.2) return false;
      paper.touch();
      sweep(p);
    },
    move: sweep,
  });
  function sweep(p: { x: number; y: number }): void {
    follow([p.x, p.y]);
    tip.put(unit(now().t));
    paper.redraw();
  }
  // 在圓上走，方向鍵改成順著轉。比抓點自己的方向鍵先聽到
  tip.el.addEventListener('keydown', (e) => {
    const dir = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    paper.touch();
    test.lift();
    go(now().t + dir * STEP * (e.shiftKey ? 3 : 1));
    tip.put(unit(now().t));
    reveal('turn');
  }, { capture: true });

  /* ---------------------------------------------- 換鐘 */

  async function choose(n: number): Promise<void> {
    paper.touch();
    test.lift();
    if (n === pick) return;
    pick = n;
    shelf[n].removeAttribute('data-next');
    on = settle(now().t, CLOCKS[n].lines, 1e-6).on;
    latest = -1;
    ring = 0;
    say('');
    tip.put(unit(now().t));
    tip.show(false);
    shelfDraw();
    sfx.flip();
    landed = 0;
    await paper.tween(420, (k) => (landed = k), { ease: (k) => (k < 0.72 ? (k / 0.72) ** 2 : 1 - 0.045 * Math.sin(((k - 0.72) / 0.28) * Math.PI)) });
    if (pick !== n) return;
    landed = 1;
    land();
    tip.show(true);
  }
  shelf.forEach((b, n) => b.addEventListener('click', () => void choose(n)));

  /** 架子上的鐘。被拿走的那格只剩灰塵印子 */
  function shelfDraw(): void {
    shelf.forEach((b, n) => {
      b.setAttribute('aria-pressed', String(n === pick));
      const canvas = b.querySelector('canvas')!;
      const [w, h] = [canvas.clientWidth || 64, canvas.clientHeight || 64];
      const dpr = Math.min(devicePixelRatio || 1, 3);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const g = canvas.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (n === pick) g.globalAlpha = 0.16;
      const r = h * 0.265;
      const c: Pt = [w / 2, h - r * { twin: 1.42, cuckoo: 1.98, pocket: 1.15, square: 1.42 }[CLOCKS[n].kind]];
      const s = CLOCKS[n].kind === 'cuckoo' ? 0.86 : 1;
      drawCase(g, { x: c[0], y: c[1] + (s < 1 ? 1 : 0), r: r * s, kind: CLOCKS[n].kind, small: true });
      const v = unit(records[n].t);
      const red = apply(CLOCKS[n].m, v);
      const to = (q: Pt, k: number): Pt => [c[0] + q[0] * r * s * k, c[1] - q[1] * r * s * k];
      drawSpring(g, c, to(red, 0.42), { unit: r * 0.5, width: 1.1 });
      drawHand(g, c, to(v, 0.8), { width: 1.9 });
    });
  }

  /* ---------------------------------------------- 找完了 */

  done.addEventListener('click', () => {
    paper.touch();
    const rec = now();
    const c = CLOCKS[pick];
    const what = judge(c, new Set(rec.found.keys()), rec.seen);
    if (what !== 'right') {
      say(what === 'early' ? (covered(rec.seen) < 0.4 ? '還沒轉幾步就交卷？' : '還有沒轉過的地方，鉛筆線空著的那邊。') : '還有。背對背排成一線的也算。');
      done.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '-3px' }, { translate: '0' }], { duration: 260 });
      return;
    }
    rec.right = true;
    answer(pick, c.lines.length);
    aimStamp();
    test.check(pick);
    if (pick === 3) reveal('none');
    if (pick === 2) reveal('one');
    const next = records.findIndex((r) => !r.right);
    shelf.forEach((b, n) => b.toggleAttribute('data-next', n === next));
    say(next < 0 ? '' : `對，${c.lines.length ? `就${'一兩'[c.lines.length - 1]}條` : '一條都沒有'}。換${CLOCKS[next].name}。`);
  });

  /** 答案用藍筆寫進題目的括號裡，架子上也記一筆 */
  function answer(n: number, count: number): void {
    const slot = document.querySelectorAll<HTMLElement>('[data-goal]')[n]?.querySelector('span:not(.sr)');
    if (slot) slot.textContent = `${CLOCKS[n].name}（ ${count} ）條`;
    shelf[n].dataset.count = String(count);
  }

  /* ---------------------------------------------- 沒人碰的時候 */

  /** 走一段、停一下讓它響，四段剛好一圈 */
  const [walk, rest] = [1.7, 1.15];
  let lap = 0;
  let show = false;
  paper.attract((t) => {
    const all = (walk + rest) * 4;
    const n = Math.floor(t / all);
    if (n !== lap) {
      lap = n;
      now().found.clear();
      now().seen = unseen();
    }
    show = true;
    const u = t % all;
    const leg = Math.floor(u / (walk + rest));
    const k = Math.min((u - leg * (walk + rest)) / walk, 1);
    // 第一站在 45 度，之後每 90 度一站
    const to = Math.PI / 4 + leg * (Math.PI / 2);
    const from = leg || n ? to - Math.PI / 2 : START[0];
    go(k >= 1 ? to : from + (to - from) * ease.inOutQuad(k), false);
    tip.at = unit(now().t);
  }, 1.71);
  paper.onTouch(() => {
    if (!show) return;
    // 示範畫的都擦掉，換你自己找
    now().found.clear();
    now().seen = unseen();
    latest = -1;
    on = settle(now().t, CLOCKS[0].lines, 0.02).on;
  });

  shelfDraw();
  document.fonts?.addEventListener('loadingdone', shelfDraw);

  return { paper: paper as Paper, tip, go, choose, records, get state() { return { pick, on, t: now().t, found: [...now().found.keys()], covered: covered(now().seen), right: records.map((r) => r.right) }; } };
}
