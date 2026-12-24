/** 第 3 課的接線：剪、推圖釘、對半剪、把紅角補過去。算在 riemann.ts，畫在 riemann.draw.ts */
import { clamp, createParticles, createRng, ease, reducedMotion, sound } from '@/lib/kit';
import { createPaper, light, pin as pinPart, quiz, reveal, revealed, sfx, type Pt } from '@/lib/math/paper';
import { FEW, LENGTH, aim, bill, even, halve, review, say, slideSeam, snip, strips, whale, type Bill } from './riemann';
import { BLOWHOLE, HANDLE, TINTS, drawCollage, drawGrid, drawMeasure, drawPatch, drawPin, drawScissors, drawWhale, viewOf, type Sheet } from './riemann.draw';

/** 再細就變紙屑了 */
const MOST = 128;
/** 按著刀口超過這麼久（ms）就不是點一下 */
const SLOW = 200;

export function mountWhale(stage: HTMLElement) {
  const $ = <T extends HTMLElement = HTMLElement>(q: string) => stage.querySelector<T>(q)!;
  const test = quiz();
  const s = { cuts: [] as number[], pin: 0, patch: 0 };
  let sheets: Sheet[] = [];
  let sum: Bill;
  let worst: Sheet | null = null;
  /** 正在剪，手先不要插進來 */
  let busy = false;
  /** 按在鯨魚身上的那隻手。點一下一定是剪；拖起來才看有沒有抓到第 seam 道刀口，base 是抓到時的那一疊 */
  let grab: { id: number; seam: number; base: number[]; x0: number; t0: number; moved: boolean } | null = null;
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
  const tally = $('.tally');
  let spouting = 0;

  const paper = createPaper(stage, {
    label: '一隻抹香鯨的輪廓，身上貼滿長方形的色紙。紙超出輪廓的地方是紅色，沒貼到的地方留白',
    view: ({ w, h }) => viewOf(w, h),
    pad: { top: 0, right: 0, bottom: 0, left: 0 },
    draw(p) {
      const wide = p.w >= 700;
      drawGrid(p, sheets);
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
      // 上面放不下的時候，刀尖就往紙裡咬一點，剪刀才不會伸出畫面，也不會被數字那幾行白紙蓋掉一截
      const ceiling = x - size * 0.4 < tally.offsetLeft + tally.offsetWidth ? tally.offsetTop + tally.offsetHeight : 0;
      const top = Math.max(y - 7, ceiling + size * 1.17);
      const tip: Pt = [x, top + cutter.y * (p.px([0, 0])[1] - top)];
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
    const list = [...past, Math.abs(sum.gap)].slice(-3);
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
    }).then(() => id === run && park());
  }

  /** 手指沒有「停在上面」，手一離開（或改成拖刀口）就把剪刀放回尾巴後面。用滑鼠、鍵盤的人要留在原地 */
  function park(): void {
    const cutting = () => busy || (grab && !(grab.seam >= 0 && grab.moved));
    if (mouse || cutting() || document.activeElement === blade.el) return;
    const [id, x] = [run, cutter.x];
    void paper.tween(420, (k) => {
      if (id === run && !cutting()) cutter.x = x + (REST - x) * k;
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
    const at = aim(s.cuts, x, 10 / paper.ux);
    if (at === null || s.cuts.length + 1 >= MOST) {
      tell(at === null ? '這張太窄，剪不下去了。換一張剪' : '再剪就變紙屑了。按「重貼」從頭來');
      return park();
    }
    busy = true;
    const id = ++run;
    await chop(at, 260, () => {
      if (id !== run) return;
      s.cuts = snip(s.cuts, at, 0);
      past = [];
      lay(5);
    });
    if (id !== run) return;
    if (paper.touched) {
      reveal('cut');
      judge(false, true);
    }
    free();
  }

  /** 每一張都從中間剪開：剪刀從頭走到尾，一路喀嚓過去 */
  async function halveAll(ms = 900): Promise<void> {
    if (wait(() => void halveAll(ms))) return;
    if (sum.n * 2 > MOST) return tell(`${sum.n} 張，再剪就變紙屑了。按「重貼」從頭來`);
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
    judge(true);
  }

  /** 第二題做到過了，繼續剪著玩的人不用再聽「超過 64 張」 */
  let settled = false;
  /** 第一題做到過了，多剪幾刀也不用提醒 */
  let neat = false;

  /** 每次動完剪刀或圖釘，老師看一眼 */
  function judge(halved = false, cut = false): void {
    const seen = review(sheets, s.pin, halved);
    if (seen.goal !== undefined) {
      settled ||= seen.goal === 1;
      neat ||= seen.goal === 0;
      test.check(seen.goal);
      tell(seen.text);
      return cheer();
    }
    if (settled && sum.n > FEW) return tell(halved ? `${sum.n} 張，差 ${say(sum.gap)} 格` : '');
    // 沒話說的時候，指給他看接下來玩什麼
    const next = halved && !revealed('edge') ? '再對半剪一次，看誤差剩多少' : !revealed('pin') ? '抓住黃色圖釘，推到紙的正中間'
      : cut && !neat && sum.n < FEW * 2 ? `${sum.n} 張，超過 ${FEW} 張了。拖刀口到隔壁，就黏回去` : '';
    tell(seen.text || next);
    if (!seen.stuck) return;
    worst = seen.ring === undefined ? null : sheets[seen.ring];
    if (!test.passed) test.say(seen.text);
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
    park();
  }

  /* ---------------------------------------------- 手 */

  /** 這裡拖起來會拖到哪一道刀口。左右各留一大半的紙給剪刀 */
  const seamAt = (px: number, type: string): number => {
    let [best, least] = [-1, Infinity];
    s.cuts.forEach((c, i) => {
      const d = Math.abs(paper.px([c, 0])[0] - px);
      const narrow = Math.min(c - (s.cuts[i - 1] ?? 0), (s.cuts[i + 1] ?? LENGTH) - c) * paper.ux;
      if (d < Math.min(type === 'mouse' ? 7 : 18, narrow / 3.2, least)) [best, least] = [i, d];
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
  const follow = (px: number) => {
    cutter.x = clamp(paper.inv([px, 0])[0], 0, LENGTH);
    paper.redraw();
  };
  desk.addEventListener('pointermove', (e) => {
    mouse = e.pointerType === 'mouse';
    const [x, y] = point(e);
    if (!grab) {
      if (e.pointerType !== 'mouse' || busy || !paper.touched) return;
      desk.style.cursor = seamAt(x, e.pointerType) < 0 ? 'crosshair' : 'ew-resize';
      light(paper.hit([x, y], 9));
      return follow(x);
    }
    if (e.pointerId !== grab.id) return;
    // 手指點一下，自己就會滑個幾 px；按著慢慢挪的是在微調刀口，走一點點就算拖
    const slow = grab.seam >= 0 && performance.now() - grab.t0 > SLOW;
    if (!grab.moved && Math.abs(x - grab.x0) > (mouse || slow ? 4 : 9)) {
      grab.moved = true;
      if (grab.seam >= 0) {
        sfx.tap();
        park();
      }
    }
    if (busy) return;
    if (grab.seam < 0 || !grab.moved) return follow(x);
    const n = s.cuts.length;
    s.cuts = slideSeam(grab.base, grab.seam, paper.inv([x, 0])[0], 6 / paper.ux);
    past = [];
    if (s.cuts.length < n) sfx.snap();
    else sfx.scratch(0.4);
    lay();
  });
  desk.addEventListener('pointerleave', () => light(null));
  desk.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    paper.touch();
    mouse = e.pointerType === 'mouse';
    const [x] = point(e);
    // 上一刀還沒剪完，刀口的編號等一下就變了：這次只當作要剪
    grab = { id: e.pointerId, seam: busy ? -1 : seamAt(x, e.pointerType), base: s.cuts, x0: x, t0: performance.now(), moved: false };
    desk.setPointerCapture(e.pointerId);
    if (!busy) follow(x);
  });
  desk.addEventListener('pointerup', (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    const { seam, moved } = grab;
    grab = null;
    if (seam < 0 || !moved) return void cutAt(clamp(paper.inv(point(e))[0], 0, LENGTH));
    judge();
  });
  // 手指往上滑，變成捲頁了
  desk.addEventListener('pointercancel', () => {
    grab = null;
    park();
  });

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
      // 提示寫「點任何地方」，第一下剛好點在圖釘上，就把圖釘那張剪開
      if (s.pin === hold.from && !revealed('cut')) return void cutAt((focus().a + focus().b) / 2);
      if (s.pin === hold.from && s.pin !== 0.5) return tell('圖釘要用拖的。拖到紙的正中間');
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
    // 章是蓋在上一張紙上的
    stage.querySelector('.stage-stamp')?.remove();
    sfx.flip();
    lay();
    tell(`一整張。只准用 ${FEW} 張，也就是 ${FEW - 1} 刀`);
    park();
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
      // 16 張看一眼就好，在 4 張、8 張停久一點：這時候接手，剪一刀看得出差別
      next = sum.n >= 8 ? 2.6 : 2.4;
      void halveAll(1000);
    }
  });
  paper.onTouch(() => {
    run++;
    busy = false;
    cutter.y = 0;
    past = [];
    tell('');
    show();
    // 示範的剪刀可能正走到一半
    park();
  });
  desk.addEventListener('click', (e) => {
    // 點公式亮起來的東西，再點圖就熄掉
    if (!paper.lit) return;
    const [x, y] = point(e as PointerEvent);
    if (paper.hit([x, y], 9) !== paper.lit) pinPart(paper.lit);
  });

  return { s, cutter, paper, cutAt, halveAll, mend, lay, cheer, quiz: test, bill: () => sum, sheets: () => sheets, busy: () => busy, focus };
}
