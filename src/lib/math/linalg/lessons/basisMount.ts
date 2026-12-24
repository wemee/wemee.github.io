/** 換基底的接線：戳洞、蓋描圖紙、拉她的箭頭，還有三題 */
import { clamp, createParticles, createSpring, damp, reducedMotion, sound } from '@/lib/kit';
import { createPaper, pin, quiz, reveal, sfx } from '../../paper';
import type { Pt } from '../../paper/pen';
import { ASK, comb, isFlat, isSquare, lined, MINE, ROW, sameSpot, settle, SLIPS, snap, START, TELL, toHers, toMine, type Basis, type Slip } from './basis';
import { drawBoard, type Hole } from './basisDraw';
import { pair } from './basisLabels';
import type { Box } from './spots';

type Phase =
  /** 看著紙條戳第一次 */
  | 'guess'
  /** 描圖紙正在蓋上來、她正在數 */
  | 'count'
  /** 她數完了，再戳一次 */
  | 'again'
  | 'won'
  /** 拉箭頭、搬糖 */
  | 'free'
  | 'ask'
  | 'tell'
  | 'row';

const WIDE = { x: [-4.4, 5.2], y: [-1.5, 5.2] } as const;
const SLIM = { x: [-2.8, 4.4], y: [-1.3, 5.6] } as const;

/** 手指沒事的時候待在哪 */
const PARK: Pt = [3.2, 0.4];

/* ---------------------------------------------- 聲音 */

const pop = () => {
  sound.noise({ id: 'pop', release: 0.1, gain: 0.36, filter: { type: 'bandpass', freq: 1500, to: 380, q: 0.9 } });
  sound.thud({ freq: 150, gain: 0.34 });
  sound.noise({ id: 'tear', delay: 0.03, release: 0.09, gain: 0.07, filter: { type: 'highpass', freq: 4200 } });
};
const hollow = () => sound.tone({ freq: 196, to: 130, type: 'sine', attack: 0.01, release: 0.24, gain: 0.16, delay: 0.14, id: 'hollow' });
const sweet = () => {
  for (let i = 0; i < 6; i++) sound.noise({ id: `wrap${i}`, delay: 0.05 + i * 0.05, release: 0.03, gain: 0.05 + 0.03 * (i % 2), filter: { type: 'highpass', freq: 5000 + 700 * i } });
  sound.chord(['E5', 'G5', 'C6'], { strum: 0.07, delay: 0.1, gain: 0.15 });
};
const footstep = (k: number) => sound.tone({ freq: 440 * 2 ** (k / 6), type: 'triangle', attack: 0.002, release: 0.09, gain: 0.16, id: 'step' });

export function mountBasis(stage: HTMLElement) {
  const test = quiz();
  const find = <T extends HTMLElement>(name: string) => document.querySelector<T>(`[data-do="${name}"]`)!;
  const [start, another, send] = [find<HTMLButtonElement>('start'), find<HTMLButtonElement>('another'), find<HTMLButtonElement>('send')];
  const writer = stage.querySelector<HTMLElement>('.writer')!;
  const wheels = [...writer.querySelectorAll<HTMLElement>('[data-wheel]')];
  const small = () => stage.clientWidth < 600;

  let phase: Phase = 'guess';
  let turn = 0;
  let slip: Slip = SLIPS[0];
  let basis: Basis = { b1: slip.b1, b2: slip.b2 };
  let target = toMine(slip, slip.says);
  let showSlip = true;
  let candy: { at: Pt } | null = null;
  const rise = createSpring({ hz: 2.4, damping: 0.32 });
  let holes: (Hole & { spring: ReturnType<typeof createSpring> })[] = [];
  let misses = 0;
  /** 描圖紙、箭頭、標籤：現在與目標 */
  const sheet = { now: 0, to: 0 };
  const arrows = { now: 0, to: 0 };
  const tags = { now: 0, to: 0 };
  let walk: { says: Pt; steps: number; done: (() => void) | null } | null = null;
  let ring: { at: Pt; k: number } | null = null;
  let words = '';
  let about: Pt | null = null;
  let rest: Pt | null = null;
  let hand = { at: PARK, to: PARK, press: 0, alpha: 1 };
  let row = false;
  let clock = 0;
  let sway = 1;
  const says: [number, number] = [0, 0];
  const crumbs = createParticles(60);
  const keep = { tag: -1 };
  /** 疊在紙上的按鈕現在佔掉哪裡 */
  const mute = stage.querySelector<HTMLElement>('[data-mute]');
  const buttons = (): Box[] => {
    const s = stage.getBoundingClientRect();
    return [another, writer, mute].flatMap((el) => {
      if (!el || el.hidden) return [];
      const r = el.getBoundingClientRect();
      return [[r.left - s.left - 6, r.top - s.top - 6, r.right - s.left + 6, r.bottom - s.top + 6] as const];
    });
  };

  const paper = createPaper(stage, {
    view: ({ w }) => (w < 600 ? SLIM : WIDE),
    pad: small() ? { top: 12, right: 8, bottom: 12, left: 8 } : { top: 20, right: 20, bottom: 20, left: 24 },
    label: '方格紙上貼著一張紙條，寫著糖在哪裡。上面可以蓋一張描圖紙，印著另一種斜斜的格子',
    draw(p) {
      drawBoard(p, {
        basis, holes, ring,
        candy: candy && { at: candy.at, rise: rise.value },
        sheet: 1 - (1 - sheet.now) ** 3,
        arrows: arrows.now,
        tags: tags.now,
        walk: walk && { says: walk.says, steps: walk.steps },
        finger: hand.alpha > 0.01 ? hand : null,
        slip: showSlip ? { from: '隔壁傳來的：', text: `糖在 ${pair(slip.says)}`, sway: Math.sin(clock * 5) * sway } : null,
        say: words,
        sayBy: about,
        sayHand: rest,
        taken: buttons(),
        keep,
        sayAt: !writer.hidden ? writer.offsetTop + writer.offsetHeight + 4 : undefined,
        row: row ? ROW : null,
        grabs: [one, two, sugar].filter((g) => !g.el.hidden).map((g) => ({ at: g.at, r: 'held' in g.el.dataset ? 21 : 15 })),
        moving: wiggle >= 0 || [one, two].some((g) => 'held' in g.el.dataset),
        hush: phase === 'tell',
        left: small() ? 10 : 72,
        small: p.w < 600,
      });
      const { g } = p;
      crumbs.each((c, t) => {
        g.save();
        g.translate(c.x, c.y);
        g.rotate(c.rotation);
        g.globalAlpha *= 1 - t * t;
        g.fillStyle = c.color;
        g.strokeStyle = 'rgba(31, 58, 110, 0.6)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(-c.size, -c.size * 0.5);
        g.lineTo(c.size, -c.size * 0.2);
        g.lineTo(-c.size * 0.2, c.size);
        g.closePath();
        g.fill();
        g.stroke();
        g.restore();
      });
    },
  });

  /* ---------------------------------------------- 時間 */

  /** 等一下要做的事。跟著畫面的時鐘走，捲出畫面就一起停 */
  let queue: { left: number; run: () => void; demo: boolean }[] = [];
  let demo = true;
  const later = (seconds: number, run: () => void, onlyDemo = false) => {
    queue.push({ left: reducedMotion() ? Math.min(seconds, 0.4) : seconds, run, demo: onlyDemo });
    wake();
  };

  function tick(dt: number): void {
    clock += dt;
    sway = damp(sway, 0, 1.6, dt);
    const due = queue.filter((q) => (q.left -= dt) <= 0);
    queue = queue.filter((q) => q.left > 0);
    due.forEach((q) => q.run());
    const quick = reducedMotion() ? 1000 : 1;
    sheet.now = sheet.to > sheet.now ? Math.min(sheet.now + dt * 1.7 * quick, 1) : Math.max(sheet.now - dt * 2 * quick, 0);
    arrows.now = damp(arrows.now, arrows.to, 9 * quick, dt);
    tags.now = damp(tags.now, tags.to, 9 * quick, dt);
    for (const h of holes) h.open = h.spring.update(dt);
    rise.update(dt);
    if (ring) ring.k = Math.min(ring.k + dt * 2.6 * quick, 1);
    if (walk?.done) {
      const all = Math.abs(walk.says[0]) + Math.abs(walk.says[1]);
      const before = Math.floor(walk.steps + 1e-6);
      walk.steps = Math.min(walk.steps + dt * 2.9 * quick, all);
      const now = Math.floor(walk.steps + 1e-6);
      if (now > before) footstep(now);
      if (walk.steps >= all) {
        const { done } = walk;
        walk.done = null;
        done();
      }
    }
    hand.at = [damp(hand.at[0], hand.to[0], 13 * quick, dt), damp(hand.at[1], hand.to[1], 13 * quick, dt)];
    hand.press = damp(hand.press, 0, 7, dt);
    hand.alpha = damp(hand.alpha, poking() ? 1 : 0, 10, dt);
    crumbs.update(dt);
  }

  let awake = 0;
  let running = false;
  function wake(): void {
    awake = 1.6;
    if (running || !paper.touched) return;
    running = true;
    paper.play((dt) => {
      tick(dt);
      awake -= dt;
      if (awake > 0 || queue.length || walk?.done) return true;
      running = false;
      return false;
    });
  }

  const say = (text: string, by: Pt | null = null) => {
    words = text;
    about = by;
    rest = poking() ? hand.to : null;
  };
  const poking = () => phase === 'guess' || phase === 'again' || phase === 'ask';

  /* ---------------------------------------------- 戳 */

  const grids = () => (sheet.to || phase === 'ask' ? [MINE, basis] : [MINE]);
  const aim = (at: Pt): Pt => {
    const { x, y } = paper.box;
    return snap([clamp(at[0], x[0], x[1] - paper.covered / paper.ux), clamp(at[1], y[0], y[1])], grids(), 0.45);
  };

  function poke(at: Pt): void {
    if (!poking()) return;
    hand.to = at;
    finger.put(at);
    hand.press = 1;
    if (hand.alpha < 0.3) hand.at = at;
    const hit = sameSpot(at, target, 0.02);
    if (!hit && holes.some((h) => sameSpot(h.at, at, 0.02))) return wake();
    const spring = createSpring({ hz: 6, damping: 0.34 });
    spring.target = 1;
    holes.push({ at, open: 0, seed: holes.length * 7 + 4, spring });
    pop();
    const [x, y] = paper.px(at);
    crumbs.burst({ x, y, count: 12, speed: [70, 230], life: [0.35, 0.75], size: [2.5, 6], spin: [-12, 12], gravity: 620, angle: -Math.PI / 2, spread: 2.6, color: ['#ffffff', '#e3e9f3'] });
    if (hit) win();
    else miss(at);
    wake();
  }

  function miss(at: Pt): void {
    hollow();
    if (phase === 'ask') {
      const c = toHers(basis, at)!;
      return say(sameSpot(at, slip.says, 0.02) ? '空的。那是你的 ' + pair(at) : `空的。這是她的 ${pair(c)}`, at);
    }
    if (phase === 'again') return say('空的。看紅圈圈', at);
    say('空的', at);
    if (sameSpot(at, slip.says, 0.02) || ++misses >= 2) {
      phase = 'count';
      finger.show(false);
      later(0.75, bringSheet);
    } else say('空的。照紙條上的數字戳', at);
  }

  function win(): void {
    candy = { at: target };
    Object.assign(rise, { value: 0, velocity: 11, target: 1 });
    sweet();
    ring = null;
    finger.show(false);
    if (phase === 'ask') {
      phase = 'won';
      say('就是這裡', target);
      test.check(0);
      walk = { says: slip.says, steps: 0, done: () => later(1.3, askTell) };
      return;
    }
    // 第一下就戳中：不知道她怎麼數的，還是要看一次
    if (phase === 'guess') {
      phase = 'count';
      say('矇到了', target);
      later(1.1, bringSheet);
      return;
    }
    phase = 'won';
    say('有糖', target);
    later(0.9, free);
  }

  function bringSheet(): void {
    say('她用的是這張');
    sheet.to = 1;
    sfx.flip();
    later(0.55, () => (arrows.to = 1));
    later(1.05, () => {
      walk = { says: slip.says, steps: 0, done: counted };
    });
  }

  function counted(): void {
    if (candy) return void later(0.5, free);
    ring = { at: target, k: 0 };
    phase = 'again';
    // 手指從旁邊進來，不要站在剛剛戳的洞上，擋住她數的步數
    hand.at = hand.to = PARK;
    say(`她的 ${pair(slip.says)}`, target);
    if (!demo) finger.put(target);
    finger.show(true);
  }

  /** 糖挖到了：箭頭和糖都可以拉 */
  function free(): void {
    phase = 'free';
    say('');
    walk = null;
    tags.to = 1;
    finger.show(false);
    one.put(basis.b1);
    two.put(basis.b2);
    sugar.put(candy!.at);
    for (const g of [one, two, sugar]) g.show(true);
    another.hidden = false;
    if (!demo) reveal('candy');
    if (demo) wiggle = 0;
  }

  /** 收掉所有東西，換一張紙條 */
  function clear(next: Slip): void {
    queue = [];
    slip = next;
    basis = { b1: next.b1, b2: next.b2 };
    target = toMine(next, next.says);
    Object.assign(rise, { value: 0, velocity: 0, target: 0 });
    candy = walk = ring = null;
    holes = [];
    keep.tag = -1;
    misses = 0;
    row = false;
    sway = 1;
    tags.to = arrows.to = sheet.to = 0;
    writer.hidden = true;
    another.hidden = true;
    for (const g of [finger, one, two, sugar]) g.show(false);
  }

  function round(n: number): void {
    turn = n;
    clear(SLIPS[n % SLIPS.length]);
    showSlip = true;
    phase = 'guess';
    say('');
    hand.to = PARK;
    finger.put([3, 0]);
    finger.show(true);
    sfx.flip();
    wake();
  }

  /* ---------------------------------------------- 可以抓的東西 */

  let fingers = false;
  let pokedAt = 0;
  const finger = paper.grip({
    at: [3, 0],
    label: '手指。方向鍵移動，按 Enter 戳破',
    step: 1,
    // 示範的時候跟著手指滑，換手之後才一格一格吸住
    lock: (at) => (demo ? at : snap(at, [MINE], 0.71)),
    say: (at) => pair(at),
    start: () => (fingers = true),
    move: (at) => {
      hand.to = at;
      wake();
    },
    end: (at) => {
      if (!fingers) return;
      fingers = false;
      pokedAt = performance.now();
      // 真的停在她的格子點上，就不要硬拉回方格
      poke(aim(at));
    },
  });
  finger.el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    paper.touch();
    poke(aim(finger.at));
  });
  finger.el.style.cursor = 'pointer';

  // 滑鼠移到哪，手指跟到哪；點哪裡就戳哪裡
  const spot = (e: MouseEvent): Pt => {
    const r = paper.canvas.getBoundingClientRect();
    return aim(paper.inv([e.clientX - r.left, e.clientY - r.top]));
  };
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || e.buttons || !paper.touched || !poking()) return;
    hand.to = spot(e);
    finger.put(hand.to);
    wake();
  });
  paper.canvas.addEventListener('click', (e) => {
    if (performance.now() - pokedAt < 400) return;
    paper.touch();
    if (!poking()) return;
    // 點在她走的路上，骨架會順手把那條路釘亮；這一下是要戳洞，不是要看路
    pin(null);
    poke(spot(e));
  });

  function pulled(): void {
    walk = null;
    if (phase === 'row') say('');
    else if (isFlat(basis)) reveal('flat');
    else {
      reveal('drag');
      if (isSquare(basis)) reveal('square');
    }
    wake();
  }
  const arrow = (key: 'b1' | 'b2', other: 'b1' | 'b2', label: string) =>
    paper.grip({
      at: basis[key],
      label,
      part: key,
      lock: (at) => {
        const r = Math.hypot(...at);
        const k = r > 3.4 ? 3.4 / r : 1;
        const free = settle([at[0] * k, at[1] * k], basis[other]);
        return phase === 'row' ? comb(free) : free;
      },
      say: (at) => {
        const c = candy && toHers(basis, candy.at);
        return `${pair(at)}${c ? `，她說糖在 ${pair(c)}` : ''}`;
      },
      move: (at) => {
        basis = { ...basis, [key]: at };
        if (phase === 'free') wake();
        else checkRow(false);
      },
      end: () => {
        pulled();
        if (phase === 'row') checkRow(true);
      },
    });
  const one = arrow('b1', 'b2', '她的第一枝箭頭');
  const two = arrow('b2', 'b1', '她的第二枝箭頭');
  const sugar = paper.grip({
    at: [1, 3],
    label: '糖',
    part: 'v',
    lock: ([x, y]) => {
      const v = small() ? SLIM : WIDE;
      const at: Pt = [clamp(x, v.x[0] + 0.3, v.x[1] - 0.3), clamp(y, v.y[0] + 0.3, v.y[1] - 0.3)];
      return snap(at, [MINE], 0.09);
    },
    move: (at) => {
      if (candy) candy = { at };
      wake();
    },
  });
  for (const g of [one, two, sugar]) g.show(false);

  another.addEventListener('click', () => {
    paper.touch();
    round(turn + 1);
  });

  /* ---------------------------------------------- 三題 */

  start.addEventListener('click', () => {
    paper.touch();
    test.reset();
    start.textContent = '從第一題再來';
    askFind();
  });

  /** 第一題：只有兩枝箭頭 */
  function askFind(): void {
    clear(ASK);
    showSlip = true;
    phase = 'ask';
    arrows.to = 1;
    say('這次沒有描圖紙，自己數');
    finger.put([1, 0]);
    finger.show(true);
    hand.to = [1, 0];
    sfx.flip();
    wake();
  }

  /** 第二題：換你寫紙條 */
  function askTell(): void {
    clear(TELL);
    showSlip = false;
    phase = 'tell';
    candy = { at: target };
    Object.assign(rise, { value: 0, velocity: 9, target: 1 });
    sheet.to = arrows.to = tags.to = 1;
    writer.hidden = false;
    says[0] = says[1] = 0;
    showSays();
    say('寫給她看的，要用她的格子');
    sfx.flip();
    wake();
  }

  function showSays(): void {
    wheels.forEach((w, i) => (w.querySelector('output')!.textContent = String(says[i]).replace('-', '−')));
  }
  wheels.forEach((w, i) =>
    w.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
      b.addEventListener('click', () => {
        if (phase !== 'tell' || walk?.done) return;
        says[i] = clamp(says[i] + Number(b.dataset.by), -9, 9);
        walk = null;
        say('');
        showSays();
        sfx.tap();
        wake();
      }),
    ),
  );
  send.addEventListener('click', () => {
    if (phase !== 'tell' || walk?.done) return;
    const at = toMine(basis, says);
    say(says[0] || says[1] ? '她照著走……' : '');
    walk = {
      says: [...says],
      steps: 0,
      done: () => {
        if (!sameSpot(at, target)) {
          hollow();
          const { x, y } = small() ? SLIM : WIDE;
          if (at[0] < x[0] || at[0] > x[1] || at[1] < y[0] || at[1] > y[1]) return say('她走到紙外面去了');
          return say(sameSpot(says, target) ? '撲空了。那是你的數字，不是她的' : '她撲空了');
        }
        sweet();
        rise.kick(9);
        test.check(1);
        say('她找到了');
        phase = 'won';
        later(1.9, askRow);
      },
    };
    wake();
  });

  /** 第三題：一排糖，挑一張好用的格子 */
  function askRow(): void {
    clear({ ...START, says: [0, 0] });
    showSlip = false;
    phase = 'row';
    row = true;
    sheet.to = arrows.to = 1;
    one.put(basis.b1);
    two.put(basis.b2);
    later(0.7, () => [one, two].forEach((g) => g.show(true)));
    say(small() ? '紅字是她的第二個數字' : '紅字是她報每顆糖的第二個數字');
    sfx.flip();
    wake();
  }

  function checkRow(done: boolean): void {
    if (phase !== 'row') return;
    wake();
    if (!done) return;
    if (lined(basis, 0)) return say('這樣是第一個數字變成 0，要的是第二個');
    if (!lined(basis)) return;
    phase = 'won';
    for (const g of [one, two]) g.show(false);
    sweet();
    say('全部是 0，不用報了');
    test.check(2);
    reveal('row');
    another.hidden = false;
  }

  /* ---------------------------------------------- 沒人碰的時候，自己把笑話講一遍 */

  let last = 0;
  let wiggle = -1;
  let told = -1;
  /** 這一輪演到哪了，避免同一句台詞排兩次 */
  let cue: Phase | null = null;
  paper.attract((t) => {
    const dt = Math.min(t - last, 0.05);
    last = t;
    if (told < 0) told = 0;
    if (phase !== cue) {
      cue = phase;
      if (phase === 'guess') {
        later(0.5, () => (hand.to = slip.says), true);
        later(1.35, () => poke(slip.says), true);
      }
      if (phase === 'again') {
        later(0.5, () => (hand.to = target), true);
        later(1.3, () => poke(target), true);
      }
      if (phase === 'free') {
        later(5.4, () => {
          wiggle = -1;
          round(++told);
        }, true);
      }
    }
    // 拉一下她的箭頭：糖沒動，數字在變
    if (wiggle >= 0 && phase === 'free') {
      wiggle += dt;
      const k = Math.sin(clamp((wiggle - 1.2) / 3.4, 0, 1) * Math.PI * 2) * 0.55;
      basis = { b1: [slip.b1[0] + k, slip.b1[1] - k * 0.6], b2: slip.b2 };
      one.put(basis.b1);
    }
    tick(dt);
    if (poking()) finger.put(hand.at);
  }, 0);
  if (reducedMotion()) {
    // 不演，直接停在謎底揭曉的那一格
    candy = { at: target };
    Object.assign(rise, { value: 1, target: 1 });
    holes = [slip.says, target].map((at, i) => ({ at, open: 1, seed: i * 7 + 4, spring: Object.assign(createSpring(), { value: 1, target: 1 }) }));
    sheet.now = sheet.to = arrows.now = arrows.to = tags.now = tags.to = 1;
    hand.alpha = 0;
    free();
  }
  paper.onTouch(() => {
    demo = false;
    queue = queue.filter((q) => !q.demo);
    if (poking()) finger.put(finger.at);
    if (phase === 'free') {
      wiggle = -1;
      reveal('candy');
    }
    wake();
  });

  return {
    paper, finger, one, two, sugar, poke, round, askFind, askTell, askRow,
    get state() {
      return { phase, basis, target, says: slip.says, candy: candy?.at ?? null, holes: holes.length, words, hand: hand.at, sheet: sheet.now, demo, wrote: [...says] };
    },
  };
}
