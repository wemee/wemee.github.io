/** 第 3 課的接線：剪、推圖釘、對半剪、把紅角補過去。算在 riemann.ts，畫在 riemann.draw.ts */
import { clamp, createParticles, createRng, ease, reducedMotion, sound } from '@/lib/kit';
import { createPaper, light, pin as pinPart, quiz, reveal, sfx, type Pt } from '@/lib/math/paper';
import { LENGTH, bill, even, halve, snip, strips, whale, type Bill } from './riemann';
import { BLOWHOLE, HANDLE, TINTS, drawCollage, drawMeasure, drawPatch, drawPin, drawScissors, drawWhale, viewOf, type Sheet } from './riemann.draw';

/** 挑戰一：只准用這麼多張，貼錯的（多貼＋沒貼到）不能超過這麼多格 */
export const FEW = 8;
export const NEAT = 1.8;
/** 挑戰二：不超過這麼多張，總面積差不到這麼多格 */
export const MANY = 64;
export const CLOSE = 0.01;
/** 再細就變紙屑了 */
const MOST = 128;

/** 差多少：越小位數越多，才看得到它一路變小 */
export const say = (v: number): string => {
  const a = Math.abs(v);
  return a.toFixed(a >= 0.995 ? 2 : a >= 0.0995 ? 3 : 4);
};

export function mountWhale(stage: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const test = quiz();
  const s = { cuts: [] as number[], pin: 0, patch: 0 };
  let sheets: Sheet[] = [];
  let sum: Bill;
  let worst: Sheet | null = null;
  /** 正在剪，手先不要插進來 */
  let busy = false;
  /** 第幾次動作。自己先演到一半有人碰，舊的那次就作廢 */
  let run = 0;
  /** 用滑鼠的人，剪刀跟著滑鼠走 */
  let mouse = false;
  /** 每次對半剪之前差多少：劃掉的數字 */
  let past: number[] = [];
  /** 剪刀沒事的時候停在尾巴後面，不擋圖釘 */
  const REST = 2.35;
  const cutter = { x: REST, y: 0, open: 0.8, blink: 0 };
  const drops = createParticles(160);
  let spouting = 0;

  const paper = createPaper(stage, {
    label: '一隻抹香鯨的輪廓，身上貼滿長方形的色紙。紙超出輪廓的地方是紅色，沒貼到的地方留白',
    view: ({ w, h }) => viewOf(w, h),
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    draw(p) {
      const wide = p.w >= 700;
      drawCollage(p, { sheets, patch: s.patch, worst });
      drawPatch(p, sheets, s.patch);
      // 眼睛跟著剪刀看
      drawWhale(p, cutter.blink > 0 || spouting > 0 ? 0 : 1, clamp((cutter.x - 9.6) / 3, -1, 1));
      const f = focus();
      drawMeasure(p, f);
      for (const q of sheets) if (q !== f && (q.b - q.a) * p.ux > (wide ? 24 : 20)) drawPin(p, [q.at, q.y], wide ? 6 : 4.5, '#eef2f8');
      drawPin(p, [f.at, f.y], wide ? 11 : 9, null);
      drops.each((d, t) => {
        p.g.globalAlpha = 1 - t * t;
        p.g.fillStyle = d.color;
        p.g.beginPath();
        p.g.ellipse(d.x, d.y, d.size * 0.7, d.size, Math.atan2(d.vy, d.vx) + Math.PI / 2, 0, 7);
        p.g.fill();
      });
      p.g.globalAlpha = 1;
      const size = wide ? 126 : 96;
      const [x, y] = p.px([cutter.x, whale(cutter.x)]);
      // 背太高、上面放不下的時候，刀尖就往紙裡咬一點，剪刀才不會伸出畫面
      const tip: Pt = [x, Math.max(y - 7, size * 1.06) + cutter.y * (p.px([0, 0])[1] - y)];
      if (cutter.y) {
        p.g.save();
        p.g.strokeStyle = '#fbfcfe';
        p.g.lineWidth = 3;
        p.g.beginPath();
        p.g.moveTo(x, y);
        p.g.lineTo(...tip);
        p.g.stroke();
        p.g.restore();
      }
      drawScissors(p, tip, size, cutter.open);
      blade.at = p.inv([tip[0], tip[1] - size * HANDLE]);
      knob.at = [f.at, f.y];
    },
  });

  /* ---------------------------------------------- 一疊紙 */

  /** 圖釘可以抓的那一張：背在爬坡的地方，推圖釘時高度變化最大 */
  const focus = () => sheets.find((q) => q.a <= 4.4 && q.b > 4.4) ?? sheets[0];

  /** 照 s 重新排好每一張紙，從原來那張的高度彈到新的高度 */
  function lay(jump = 0): void {
    const old = sheets;
    let last = -1;
    sheets = strips(s).map((q) => {
      const mid = (q.a + q.b) / 2;
      const from = old.find((o) => o.a <= mid && o.b >= mid);
      const split = from && (from.a !== q.a || from.b !== q.b);
      let tint = from ? from.tint : 0;
      if (tint === last) tint = (tint + 1 + (Math.round(q.a * 7) % 3)) % TINTS.length;
      last = tint;
      return { ...q, y: from ? from.y : 0, dx: split ? (from.b === q.b ? jump : from.a === q.a ? -jump : 0) : (from?.dx ?? 0), tint };
    });
    sum = bill(sheets);
    s.patch = 0;
    worst = null;
    show();
    settle();
  }

  const speed = new WeakMap<Sheet, number>();
  let resting = true;
  function settle(): void {
    if (reducedMotion()) {
      for (const q of sheets) [q.y, q.dx] = [q.h, 0];
      paper.redraw();
      return;
    }
    if (!resting) return;
    resting = false;
    paper.play((dt) => {
      let moving = cutter.blink > 0;
      cutter.blink = Math.max(cutter.blink - dt, 0);
      for (const q of sheets) {
        const v = (speed.get(q) ?? 0) + (900 * (q.h - q.y) - 34 * (speed.get(q) ?? 0)) * dt;
        speed.set(q, v);
        q.y += v * dt;
        q.dx *= Math.exp(-14 * dt);
        if (Math.abs(q.h - q.y) > 0.002 || Math.abs(v) > 0.02 || Math.abs(q.dx) > 0.2) moving = true;
        else [q.y, q.dx] = [q.h, 0];
      }
      if (moving) return;
      resting = true;
      return false;
    });
  }

  /* ---------------------------------------------- 紙邊上的數字 */

  const [count, gap, sign, ledger, over, under, said] = ['count', 'gap', 'sign', 'ledger', 'over', 'under', 'said'].map((n) => $(`[data-${n}]`));
  function show(): void {
    count.textContent = `${sum.n} 張紙，貼了 ${sum.pasted.toFixed(2)} 格`;
    gap.textContent = say(sum.gap);
    sign.textContent = sum.gap < 0 ? '少貼' : '多貼';
    over.textContent = sum.over.toFixed(2);
    under.textContent = sum.under.toFixed(2);
    // 每次對半剪都記一筆：舊的劃掉，中間寫誤差變幾分之一
    const list = [...past, Math.abs(sum.gap)].slice(-4);
    ledger.replaceChildren(...(past.length ? list : []).flatMap((v, i) => {
      const last = i === list.length - 1;
      const number = document.createElement(last ? 'b' : 's');
      number.textContent = say(v);
      if (last) return [number];
      const by = document.createElement('i');
      const ratio = v / list[i + 1];
      by.textContent = ratio > 1.15 && ratio < 30 ? `÷${ratio.toFixed(1)}` : '→';
      return [number, by];
    }));
  }
  const tell = (text: string) => {
    said.textContent = text;
  };

  /* ---------------------------------------------- 剪 */

  const crunch = (light = 1) => {
    sound.noise({ id: 'cut1', attack: 0.002, release: 0.05, gain: 0.2 * light, filter: { type: 'bandpass', freq: 3200, to: 5200, q: 1.4 }, gap: 30 });
    sound.tone({ id: 'cut2', freq: 2300, to: 3100, type: 'triangle', attack: 0.001, release: 0.05, delay: 0.045, gain: 0.07 * light, gap: 30 });
    sound.noise({ id: 'cut3', delay: 0.05, release: 0.035, gain: 0.16 * light, filter: { type: 'highpass', freq: 4200 }, gap: 30 });
  };

  /** 剪刀走到 x，喀嚓。ms 是整個動作多久 */
  async function chop(x: number, ms: number, after: () => void): Promise<void> {
    const from = cutter.x;
    await paper.tween(ms * 0.35, (k) => (cutter.x = from + (x - from) * k), { ease: ease.outCubic });
    cutter.x = x;
    cutter.blink = 0.26;
    if (paper.touched) crunch();
    await paper.tween(ms * 0.45, (k) => {
      cutter.y = Math.sin((k * Math.PI) / 2) * 0.82;
      cutter.open = 0.45 + 0.45 * Math.cos(k * Math.PI * 4);
    }, { ease: (k) => k });
    after();
    const id = run;
    void paper.tween(ms * 0.5, (k) => {
      cutter.y = 0.82 * (1 - k);
      cutter.open = 0.3 + 0.5 * k;
    }).then(() => {
      // 手指沒有「停在上面」，剪完就把剪刀放回去，不要擋著數字。用鍵盤的人要留在原地
      const idle = !mouse && document.activeElement !== blade.el;
      if (idle && id === run && !busy) void paper.tween(420, (k) => id === run && !busy && (cutter.x = x + (REST - x) * k));
    });
  }

  /** 手比動畫快：先記住最後一個動作，剪完這刀再做 */
  let later: (() => void) | null = null;
  const wait = (fn: () => void) => busy && !!(later = fn);
  const free = () => {
    busy = false;
    const fn = later;
    later = null;
    fn?.();
  };

  async function cutAt(x: number): Promise<void> {
    if (wait(() => void cutAt(x))) return;
    const next = snip(s.cuts, x, 5 / paper.ux);
    if (next === s.cuts) return;
    if (s.cuts.length + 1 >= MOST) return tell('再剪就變紙屑了');
    busy = true;
    const id = ++run;
    await chop(x, 260, () => {
      if (id !== run) return;
      s.cuts = next;
      past = [];
      lay(5);
    });
    if (id !== run) return;
    if (paper.touched) {
      reveal('cut');
      judge();
    }
    free();
  }

  /** 每一張都從中間剪開：剪刀從頭走到尾，一路喀嚓過去 */
  async function halveAll(ms = 900): Promise<void> {
    if (wait(() => void halveAll(ms))) return;
    if (sum.n * 2 > MOST) return tell('再剪就變紙屑了');
    busy = true;
    const id = ++run;
    const before = Math.abs(sum.gap);
    const kept = past;
    const target = halve(s.cuts);
    const fresh = target.filter((_, i) => i % 2 === 0);
    let done = 0;
    let from = cutter.x;
    await paper.tween(160, (k) => {
      if (id !== run) return;
      cutter.x = from + (-0.1 - from) * k;
      cutter.y = 0.3 * k;
    });
    from = cutter.x;
    const speedy = Math.min(ms, 260 + fresh.length * 120);
    await paper.tween(speedy, (k) => {
      if (id !== run) return;
      cutter.x = clamp(from + (LENGTH - from) * k, 0, LENGTH);
      cutter.open = 0.45 + 0.45 * Math.cos(k * Math.PI * 2 * Math.min(fresh.length, 12));
      cutter.blink = 0.2;
      let changed = false;
      while (done < fresh.length && fresh[done] <= cutter.x + 1e-9) {
        s.cuts = snip(s.cuts, fresh[done++], 0);
        changed = true;
      }
      if (!changed) return;
      if (paper.touched) crunch(0.7);
      past = [];
      lay(4);
    }, { ease: (k) => k });
    if (id !== run) return;
    // 浮點數累積的誤差不要帶進下一輪
    s.cuts = target;
    past = [...kept, before];
    lay();
    void paper.tween(260, (k) => {
      if (id !== run) return;
      cutter.y = 0.3 * (1 - k);
      cutter.open = 0.8;
      cutter.x = LENGTH + (REST - LENGTH) * k;
    });
    if (paper.touched) grade();
    free();
  }

  /** 對半剪完：記一筆、看有沒有過關 */
  function grade(): void {
    if (past.length >= 2 && s.pin === 0.5) reveal('mid');
    else if (past.length >= 2 && (s.pin === 0 || s.pin === 1)) reveal('edge');
    if (sum.n <= MANY && Math.abs(sum.gap) < CLOSE) {
      test.check(1);
      tell(`${sum.n} 張，只差 ${say(sum.gap)} 格`);
      cheer();
    } else judge();
    if (!test.passed && sum.n === MANY && Math.abs(sum.gap) >= CLOSE) {
      const text = `${sum.n} 張了還差 ${say(sum.gap)}。圖釘換個地方釘？`;
      tell(text);
      test.say(text);
    }
  }

  /** 每次動完剪刀，老師看一眼 */
  function judge(): void {
    if (sum.n > FEW) return tell('');
    if (sum.wrong <= NEAT) {
      test.check(0);
      tell(`${sum.n} 張，只貼錯 ${sum.wrong.toFixed(2)} 格`);
      return cheer();
    }
    const left = FEW - sum.n;
    const text = left
      ? `貼錯 ${sum.wrong.toFixed(2)} 格，還能剪 ${left} 刀`
      : `還貼錯 ${sum.wrong.toFixed(2)} 格。圈起來的最爛`;
    tell(text);
    if (left) return;
    worst = sheets.reduce((a, b) => (a.over + a.under > b.over + b.under ? a : b));
    if (!test.passed) test.say(text);
    paper.redraw();
  }

  /* ---------------------------------------------- 把紅的剪下來補 */

  async function mend(): Promise<void> {
    paper.touch();
    if (wait(() => void mend())) return;
    if (s.patch) return lay();
    busy = true;
    const id = ++run;
    worst = null;
    crunch();
    cutter.blink = 1.2;
    let landed = false;
    await paper.tween(1150, (k) => {
      if (id !== run) return;
      s.patch = Math.max(k, 0.001);
      if (k < 0.9 || landed) return;
      landed = true;
      sfx.flip();
      sound.thud({ freq: 150, gain: 0.25 });
    }, { ease: ease.inOutCubic });
    if (id !== run) return;
    cutter.blink = 0;
    const fits = sum.under > 0.02 && sum.over > 0.02;
    tell(!fits
      ? sum.gap < 0 ? '沒有紅的可以剪，缺的只好缺著' : '沒有缺口可以補，紅的全掉到地上'
      : `紅的補進缺的，最後${sum.gap < 0 ? '還缺' : '多出'} ${say(sum.gap)} 格`);
    paper.redraw();
    free();
  }

  /* ---------------------------------------------- 手 */

  /** 最近的刀口。夠近才算抓到 */
  const seamAt = (px: number, reach: number): number => {
    let best = -1;
    s.cuts.forEach((c, i) => {
      const d = Math.abs(paper.px([c, 0])[0] - px);
      if (d < reach) [best, reach] = [i, d];
    });
    return best;
  };
  const desk = document.createElement('div');
  desk.className = 'desk';
  stage.append(desk);
  const point = (e: PointerEvent): Pt => {
    const box = paper.canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  let grab: { id: number; seam: number; x0: number; moved: boolean } | null = null;
  const follow = (px: number) => {
    cutter.x = clamp(paper.inv([px, 0])[0], 0, LENGTH);
    paper.redraw();
  };
  const seamReach = (e: PointerEvent) => {
    const narrow = Math.min(...sheets.map((q) => q.b - q.a)) * paper.ux;
    return Math.min(e.pointerType === 'mouse' ? 7 : 15, narrow / 3.2);
  };
  desk.addEventListener('pointermove', (e) => {
    mouse = e.pointerType === 'mouse';
    const [x, y] = point(e);
    if (!grab) {
      if (e.pointerType !== 'mouse' || busy || !paper.touched) return;
      const seam = seamAt(x, seamReach(e));
      desk.style.cursor = seam < 0 ? 'crosshair' : 'ew-resize';
      light(paper.hit([x, y], 9));
      return follow(x);
    }
    if (e.pointerId !== grab.id) return;
    if (Math.abs(x - grab.x0) > 4) grab.moved = true;
    if (grab.seam < 0) return busy ? undefined : follow(x);
    if (!grab.moved || busy) return;
    const [lo, hi] = [s.cuts[grab.seam - 1] ?? 0, s.cuts[grab.seam + 1] ?? LENGTH];
    const room = 6 / paper.ux;
    s.cuts[grab.seam] = clamp(paper.inv([x, 0])[0], lo + room, hi - room);
    past = [];
    sfx.scratch(0.4);
    lay();
  });
  desk.addEventListener('pointerleave', () => light(null));
  desk.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    paper.touch();
    const [x] = point(e);
    grab = { id: e.pointerId, seam: seamAt(x, seamReach(e)), x0: x, moved: false };
    desk.setPointerCapture(e.pointerId);
    if (grab.seam >= 0) sfx.tap();
    else if (!busy) follow(x);
  });
  desk.addEventListener('pointerup', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const { seam, moved } = grab;
    grab = null;
    if (seam < 0) return void cutAt(clamp(paper.inv(point(e))[0], 0, LENGTH));
    if (moved) return judge();
    // 點一下刀口：兩張黏回一張
    s.cuts = s.cuts.filter((_, i) => i !== seam);
    past = [];
    sfx.snap();
    lay();
    judge();
  });
  desk.addEventListener('pointercancel', () => (grab = null));

  const blade = paper.grip({
    at: [cutter.x, 3],
    label: '剪刀。左右鍵移動，按空白鍵剪下去',
    step: 0.25,
    sound: false,
    move: (at) => {
      if (!busy) cutter.x = clamp(at[0], 0, LENGTH);
    },
    say: () => `剪刀在 ${cutter.x.toFixed(2)}，現在 ${sheets.length} 張紙`,
  });
  blade.el.classList.add('bare');
  blade.el.addEventListener('click', () => void cutAt(cutter.x));

  let hold = { from: 0, x: 0 };
  let notch = 0;
  const slide = (to: number) => {
    let v = clamp(to, 0, 1);
    for (const n of [0, 0.5, 1]) if (Math.abs(v - n) < 0.055) v = n;
    const on = v === 0 || v === 0.5 || v === 1 ? v : -1;
    if (on >= 0 && on !== notch) {
      sfx.snap();
      if (on === 0.5) sound.pluck('E5', { gain: 0.3 });
    }
    notch = on;
    if (v === s.pin) return;
    s.pin = v;
    past = [];
    lay();
  };
  const knob = paper.grip({
    at: [0, 0],
    label: '圖釘：量高度的地方。往右推是紙的右邊',
    part: 'h',
    start: () => (hold = { from: s.pin, x: knob.at[0] }),
    move(at) {
      if (busy) return;
      // 紙太窄的時候，手要能走遠一點，不然一點點就從左邊跳到右邊
      const f = focus();
      if ('held' in knob.el.dataset) slide(hold.from + ((at[0] - hold.x) * paper.ux) / Math.max((f.b - f.a) * paper.ux, 130));
    },
    end() {
      if (!paper.touched || busy) return;
      if (s.pin === 0.5) reveal('pin');
      judge();
    },
    say: () => (s.pin === 0 ? '釘在紙的左邊' : s.pin === 1 ? '釘在紙的右邊' : s.pin === 0.5 ? '釘在正中間' : `釘在 ${Math.round(s.pin * 100)}% 的地方`),
  });
  knob.el.addEventListener('keydown', (e) => {
    const dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!dir) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    paper.touch();
    slide(s.pin + dir * (e.shiftKey ? 0.5 : 0.1));
    if (s.pin === 0.5) reveal('pin');
    judge();
  }, { capture: true });

  $('[data-halve]').addEventListener('click', () => {
    paper.touch();
    void halveAll();
  });
  $('[data-mend]').addEventListener('click', () => void mend());
  $('[data-fresh]').addEventListener('click', () => {
    paper.touch();
    run++;
    [busy, later] = [false, null];
    [cutter.y, cutter.blink] = [0, 0];
    s.cuts = [];
    past = [];
    sfx.flip();
    lay();
    tell(`一整張。只准用 ${FEW} 張，也就是 ${FEW - 1} 刀`);
  });

  /* ---------------------------------------------- 噴水 */

  let cheered = 0;
  function cheer(): void {
    const now = performance.now();
    if (now - cheered < 2500) return;
    cheered = now;
    if (reducedMotion()) return;
    spouting = test.passed ? 2.4 : 1.1;
    sound.noise({ attack: 0.12, hold: spouting * 0.5, release: 0.6, gain: 0.2, filter: { type: 'bandpass', freq: 700, to: 2600, q: 0.7 } });
    if (test.passed) sound.tone({ freq: 220, to: 330, type: 'sine', attack: 0.3, hold: 0.5, release: 0.9, gain: 0.22, delay: 0.5 });
    const rng = createRng(7);
    paper.play((dt) => {
      spouting = Math.max(spouting - dt, 0);
      const [x, y] = paper.px(BLOWHOLE);
      const k = clamp(paper.w / 1280, 0.5, 1.2);
      if (spouting > 0) {
        drops.burst({
          x, y: y - 4, count: 3, angle: -Math.PI / 2 - 0.12, spread: 0.5, speed: [250 * k, 430 * k], gravity: 760 * k, life: [0.7, 1.15],
          size: [3 * k + 1, 8 * k], color: rng.pick(['#58a9b4', '#7dbfc0', '#a9d6d6']),
        });
      }
      drops.update(dt);
      if (spouting > 0 || drops.count) return;
      return false;
    });
  }

  /* ---------------------------------------------- 沒人碰的時候：一張剪成兩張、四張、八張 */

  let shown = 0;
  let next = 1;
  s.cuts = even(reducedMotion() ? 8 : 2);
  lay();
  if (!reducedMotion()) paper.attract((t) => {
    if (t - shown < next || busy) return;
    shown = t;
    if (sum.n >= 16) {
      s.cuts = even(2);
      past = [];
      lay();
      next = 1;
    } else {
      void halveAll(1000);
      next = sum.n >= 8 ? 4.2 : 1.7;
    }
  });
  paper.onTouch(() => {
    run++;
    busy = false;
    cutter.y = 0;
    past = [];
    tell('');
    show();
  });
  desk.addEventListener('click', (e) => {
    // 點公式亮起來的東西，再點圖就熄掉
    if (!paper.lit) return;
    const [x, y] = point(e as PointerEvent);
    if (paper.hit([x, y], 9) !== paper.lit) pinPart(paper.lit);
  });

  return { s, cutter, paper, cutAt, halveAll, mend, lay, cheer, quiz: test, bill: () => sum, sheets: () => sheets, busy: () => busy, focus };
}
