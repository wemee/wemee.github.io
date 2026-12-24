/** 第 1 課的主圖：五台機器、一堆東西、簾子。畫法在 distributionsArt.ts，規則在 distributions.ts */
import { createRng, damp, debug, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, pin, quiz, reveal, sfx, type Grip, type Pt } from '@/lib/math/paper';
import { EDGE, FULL, KINDS, MACHINES, STOUT, lookalike, makeDrop, makePuzzle, packing, stack, whyNot, type Dials, type Drop, type Kind, type Spot } from './distributions';
import { liftStamp } from './liftStamp';
import { airtime, dialsAt, drawBit, drawCurtain, drawIcon, drawMachine, drawPage, flight, gripsOf, type Rig } from './distributionsArt';

interface Actor extends Drop {
  born: number;
  lands: number;
  landed: boolean;
  /** 掉在哪一格刻度 */
  place: number;
  spot: Spot | null;
  /** 已經在地上的，現在畫在哪（追著 spot 跑） */
  x: number;
  y: number;
}

const PARKED = -0.6;

export function mountMachines(): void {
  const rng = createRng();
  const test = quiz();
  const shelf = [...document.querySelectorAll<HTMLButtonElement>('.shelf button')];
  const slip = document.querySelector<HTMLElement>('#why')!;
  const again = document.querySelector<HTMLButtonElement>('#again')!;
  const draw3 = document.querySelector<HTMLButtonElement>('#curtain')!;

  let kind: Kind = 'normal';
  let q: Dials = MACHINES.normal.start;
  let actors: Actor[] = [];
  let leaving: { x: number; y: number; v: number; look: number; place: number }[] = [];
  let clock = 0;
  let limit = FULL;
  /** 紅筆描到哪了，0～1 */
  let traced = 0;
  let tracing = false;
  /** 拉之前的樣子，用鉛筆留著對照 */
  let before: Dials | null = null;
  let mode: 'play' | 'guess' | 'shown' = 'play';
  let curtain = 1;
  let streak = 0;
  let verdict = '';
  /** 猜錯的時候：你猜的那台，和它該有的形狀 */
  let instead: { kind: Kind; q: Dials } | null = null;

  const paper = createPaper('#stage', {
    grid: 'dots',
    view: ({ w }) => (w < 600 ? { x: [-1.4, 20.6], y: [0, 98], free: true } : { x: [-0.9, 20.9], y: [0, 113], free: true }),
    label: '上面是一台會掉東西的機器，掉下來的東西在 0 到 20 的刻度上堆成一座山',
    draw,
  });
  const small = () => paper.w < 600;
  const inset = () => {
    const side = small() ? 8 : 24;
    paper.pad = { top: 0, bottom: (small() ? 88 : 112) + 36, left: side, right: side };
    paper.refit();
  };
  const rig = (): Rig => {
    const top = small() ? 6 : 8;
    const bottom = paper.px([0, small() ? 62 : 64])[1];
    return { p: paper, top, bottom, s: Math.min(Math.max((bottom - top) / (small() ? 198 : 250), 0.5), 1.4) };
  };

  /* -------------------------------------------- 掉、疊 */

  const pack = () => {
    const k = packing(paper.ux, paper.uy);
    return kind === 'poisson' && !hidden() ? { ...k, bead: 0 } : k;
  };
  const hidden = () => mode === 'guess';

  /** 每一粒重新算自己該在哪。先落地的在下面 */
  function arrange(): void {
    const m = MACHINES[kind];
    for (const a of actors) a.place = m.place(a, q);
    const order = actors.slice().sort((a, b) => a.lands - b.lands);
    stack(order.map((a) => a.place), m.whole, pack()).forEach((spot, i) => (order[i].spot = spot));
  }

  function pour(next: Kind, dials: Dials, most = FULL): void {
    leaving = actors.filter((a) => a.landed && a.spot).map((a) => ({ x: a.x, y: a.y, v: rng.range(0, 40), look: a.look, place: a.place }));
    left = kind;
    kind = next;
    q = dials;
    // 上一台的公式收起來了，釘住的螢光筆也要一起收
    pin(null);
    limit = most;
    actors = [];
    clock = 0;
    traced = 0;
    tracing = false;
    before = null;
    gate.put([PARKED, 0]);
    gate.show(false);
    sync();
    if (mode === 'play') tell();
    if (reducedMotion()) {
      while (actors.length < limit) drop();
      for (const a of actors) settle(a);
      leaving = [];
    }
    run();
  }
  let left: Kind = kind;
  /** 紙邊換成這台機器的話。猜的時候不換，不然就洩題了 */
  const tell = () => {
    for (const el of document.querySelectorAll<HTMLElement>('[data-machine]')) el.hidden = el.dataset.machine !== kind;
  };

  function drop(): void {
    const d = makeDrop(rng);
    const place = MACHINES[kind].place(d, q);
    actors.push({ ...d, born: clock, lands: clock + airtime(kind, q, place), landed: false, place, spot: null, x: 0, y: 0 });
    arrange();
  }

  function settle(a: Actor): void {
    a.landed = true;
    if (a.spot) [a.x, a.y] = [a.spot.x, a.spot.y];
  }

  /** 到第 t 秒總共掉了幾個：前幾個慢慢來，看得清楚；猜的時候一直都慢 */
  const due = (t: number) => Math.min(Math.floor(hidden() ? 1 + 4 * t + 0.35 * t * t : 1 + 3 * t + 2.5 * t * t), limit);

  let running = false;
  function run(): void {
    if (running) return;
    running = true;
    paper.play((dt) => {
      clock += dt;
      if (curtain < 0.5 || mode !== 'guess') while (actors.length < due(clock)) drop();
      let moving = actors.length < limit || leaving.length > 0;
      for (const a of actors) {
        if (!a.landed) {
          moving = true;
          if (clock < a.lands) continue;
          settle(a);
          if (a.spot) thump(a);
        } else if (a.spot) {
          a.x = damp(a.x, a.spot.x, 16, dt);
          a.y = damp(a.y, a.spot.y, 16, dt);
          if (Math.abs(a.x - a.spot.x) + Math.abs(a.y - a.spot.y) * 0.1 > 0.003) moving = true;
        }
      }
      for (const l of leaving) l.y -= (l.v += dt * 420) * dt;
      leaving = leaving.filter((l) => l.y > -8);
      if (!moving && mode === 'play' && !tracing) trace();
      // 猜的時候簾子要一直抖，其他時候沒事就停
      if (!moving && mode !== 'guess') return (running = false);
    });
  }

  function trace(): void {
    tracing = true;
    const was = kind;
    gate.show(true);
    void paper.tween(900, (k) => {
      if (kind === was && tracing) traced = k;
    }).then(() => kind === was && traced === 1 && reveal(`${kind}-f`));
  }

  function thump(a: Actor): void {
    const pan = a.place / EDGE - 0.5;
    const what = hidden() ? 'blot' : kind;
    if (what === 'binomial') sound.tone({ freq: 760 + a.place * 45, to: 600 + a.place * 40, type: 'triangle', attack: 0.001, release: 0.05, gain: 0.07, pan, id: 'land', gap: 38 });
    else if (what === 'exponential') sound.tone({ freq: 720 - Math.min(a.place, 18) * 27, to: 640 - Math.min(a.place, 18) * 27, type: 'sine', attack: 0.004, release: 0.09, gain: 0.07, pan, id: 'land', gap: 45 });
    else if (what === 'poisson') sound.noise({ attack: 0.004, release: 0.06, gain: 0.06, filter: { type: 'bandpass', freq: 1500, to: 700, q: 0.8 }, pan, id: 'land', gap: 50 });
    else if (what === 'uniform') sound.noise({ attack: 0.001, release: 0.022, gain: 0.07, filter: { type: 'highpass', freq: 3600 + a.look * 2400 }, pan, id: 'land', gap: 26 });
    else if (what === 'normal') sound.noise({ attack: 0.006, release: 0.05, gain: 0.032, filter: { type: 'bandpass', freq: 4200 + a.look * 2200, q: 1.4 }, pan, id: 'land', gap: 40 });
    else sound.tone({ freq: 240, to: 150, type: 'sine', attack: 0.001, release: 0.06, gain: 0.12, pan, id: 'land', gap: 40 });
  }

  /* -------------------------------------------- 抓得到的東西 */

  const say = () => {
    const m = MACHINES[kind];
    const facts: Record<Kind, () => string> = {
      normal: () => `平均 ${num(q.mu, 1)}，標準差 ${num(q.sigma, 1)}`,
      binomial: () => `${q.n} 排，往右的機率 ${num(q.p)}`,
      poisson: () => `平均錯 ${num(q.lambda, 1)} 個`,
      exponential: () => `平均 ${num(q.gap, 1)} 分鐘一班`,
      uniform: () => `從 ${num(q.a, 1)} 到 ${num(q.b, 1)}`,
    };
    return `${m.name}：${facts[kind]()}`;
  };

  const levers: Grip[] = [0, 1].map((i) =>
    paper.grip({
      at: [10, 60],
      label: i ? '篩子右邊的把手' : '機器上黃色的地方',
      say,
      start: () => (before = q),
      move: (at) => dial(dialsAt(kind, q, i, at, rig(), before ?? q)),
      end: () => reveal(`${kind}-drag`),
    }),
  );
  // 方向鍵直接改參數，不然 y 方向一次只動半個 px
  levers.forEach((lever, i) =>
    lever.el.addEventListener('keydown', (e) => {
      const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (!dir) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      paper.touch();
      before ??= q;
      const [x, y] = dir.map((v) => v * (e.shiftKey ? 4 : 1));
      const { mu = 0, sigma = 0, n = 0, p = 0, lambda = 0, gap = 0, a = 0, b = 0 } = q;
      const next: Record<Kind, Dials> = {
        normal: { mu: mu + x * 0.25, sigma: sigma + y * 0.1 },
        binomial: { n: n - y, p: p + x * 0.02 },
        poisson: { lambda: lambda + (x - y) * 0.25 },
        exponential: { gap: gap + (x + y) * 0.25 },
        uniform: i ? { a, b: b + (x + y) * 0.25 } : { a: a + (x + y) * 0.25, b },
      };
      dial(next[kind]);
      reveal(`${kind}-drag`);
    }, { capture: true }),
  );

  function dial(next: Dials): void {
    q = MACHINES[kind].keep(next);
    arrange();
    sync();
    run();
    paper.redraw();
  }

  /** 黃色抓點貼回機器上 */
  function sync(): void {
    const at = gripsOf(kind, q, rig());
    levers.forEach((lever, i) => {
      if (at[i]) lever.at = at[i];
      lever.show(!!at[i] && mode === 'play');
    });
  }

  const gate = paper.grip({
    at: [PARKED, 0],
    label: '地上的紅桿，掃過去看左邊佔多少',
    step: 0.5,
    lock: ([x]) => [Math.min(Math.max(x, PARKED), EDGE + 0.5), 0],
    say: ([x]) => (x <= -0.5 ? '還沒掃' : `${num(x, 1)} 的左邊佔 ${swept(x).share}%`),
    move: ([x]) => x > 1 && reveal('gate'),
  });
  gate.show(false);

  const swept = (x: number) => {
    const n = actors.filter((a) => a.landed && a.place <= x).length;
    return { share: Math.round((n / Math.max(actors.length, 1)) * 100), ideal: Math.round(MACHINES[kind].upTo(x, q) * 100) };
  };

  /* -------------------------------------------- 猜機器 */

  let last: Kind | undefined;
  async function round(): Promise<void> {
    paper.touch();
    explain('');
    draw3.hidden = true;
    verdict = '';
    mode = 'guess';
    marks();
    levers.forEach((l) => l.show(false));
    gate.show(false);
    const puzzle = makePuzzle(rng, last);
    last = puzzle.kind;
    sound.noise({ attack: 0.05, release: 0.35, gain: 0.1, filter: { type: 'bandpass', freq: 700, to: 1800, q: 0.6 } });
    await paper.tween(reducedMotion() ? 0 : 480 * curtain, (k) => (curtain = Math.min(curtain, 1 - k)));
    pour(puzzle.kind, puzzle.q, streak === 2 ? 40 : FULL);
    test.say(streak === 2 ? '這次只掉 40 個' : '不用等它掉完');
  }

  /** 猜錯了：老師的紙條蓋住架子，寫在圖上一定看得到；紙邊的紅筆在手機上會跑到畫面外 */
  function explain(text: string): void {
    slip.hidden = !text;
    document.querySelector<HTMLElement>('.shelf')!.inert = !!text;
    if (!text) return void (instead = null);
    const end = text.indexOf('。') + 1;
    slip.querySelector('b')!.textContent = text.slice(0, end);
    slip.querySelector('span')!.textContent = text.slice(end);
    again.focus({ preventScroll: true });
  }

  async function answer(guess: Kind): Promise<void> {
    if (mode !== 'guess' || curtain > 0.02 || actors.length < 3) return;
    const seen = actors.filter((a) => a.landed).length;
    const right = guess === kind;
    mode = 'shown';
    arrange();
    marks(guess, kind);
    verdict = right ? `對！只看了 ${seen} 個` : '';
    if (right) sfx.snap();
    else sound.tone({ freq: 210, to: 140, type: 'triangle', attack: 0.004, release: 0.22, gain: 0.16 });
    test.say('');
    if (!right) {
      streak = 0;
      [0, 1, 2].forEach((i) => test.check(i, false));
      draw3.hidden = false;
      draw3.textContent = '再拉上簾子';
      instead = { kind: guess, q: lookalike(guess, { kind, q }) };
      explain(whyNot(kind, guess));
    }
    // 紙條上的按鈕馬上就能按：簾子還在開，手快的人已經要再拉上了，那就聽他的
    await paper.tween(620, (k) => {
      if (mode !== 'guess') curtain = k;
    });
    if (!right || mode !== 'shown') return;
    test.check(streak++);
    if (streak < 3) return void setTimeout(() => mode === 'shown' && round(), 1900);
    test.say('五台機器的脾氣你都認得了。');
    streak = 0;
    setTimeout(play, 1200);
  }

  function play(): void {
    mode = 'play';
    limit = FULL;
    verdict = '';
    explain('');
    draw3.hidden = false;
    draw3.textContent = '再考一次';
    marks();
    tell();
    sync();
    arrange();
    run();
  }

  /** 架子上哪一台亮著。考試的時候全部是答案，不能洩題 */
  function marks(guess?: Kind, truth?: Kind): void {
    for (const b of shelf) {
      const k = b.dataset.kind as Kind;
      b.setAttribute('aria-pressed', String(mode === 'play' ? k === kind : k === truth));
      b.classList.toggle('wrong', !!guess && guess !== truth && k === guess);
    }
    document.querySelector('.shelf')!.classList.toggle('asking', mode === 'guess');
  }

  for (const b of shelf) {
    const k = b.dataset.kind as Kind;
    icon(b.querySelector('canvas')!, k);
    b.addEventListener('click', () => {
      paper.touch();
      if (mode === 'guess') return void answer(k);
      if (mode === 'shown') curtain = 1;
      if (test.passed || mode === 'shown') play();
      streak = 0;
      pour(k, MACHINES[k].start);
      marks();
      sfx.tap();
    });
  }
  again.addEventListener('click', () => void round());
  document.querySelector('#enough')!.addEventListener('click', play);
  draw3.addEventListener('click', () => {
    if (test.passed) test.reset();
    void round();
  });

  /* -------------------------------------------- 畫 */

  function draw(p: typeof paper): void {
    const { g } = p;
    const r = rig();
    const m = MACHINES[kind];
    const busy = actors.length < limit ? 1 : 0;
    const cell = Math.sqrt(p.ux * p.uy);
    const { bead } = pack();
    const [w, h] = !m.whole ? [cell, cell] : bead ? [p.ux * bead, p.ux * bead] : [p.ux * STOUT, p.uy];
    const look = hidden() ? 'blot' : kind;
    const gx = gate.el.hidden ? PARKED : gate.at[0];

    // 簾子全關的時候後面真的沒東西，連邊邊都不會露餡
    if (!hidden() || curtain > 0.02) drawMachine(r, kind, q, clock, busy);

    // 還在空中的
    for (const a of actors) {
      if (a.landed) continue;
      const end = p.px(a.spot ? [a.spot.x, a.spot.y] : [Math.min(a.place, EDGE + 2), -4]);
      const f = flight(kind, q, r, a, a.place, end, clock - a.born);
      if (look === 'poisson') {
        const far = Math.max((a.lands - clock) / 0.85, 0);
        drawPage(g, f.at[0], f.at[1], (20 + 32 * far) * r.s, f.turn, a.place, a.look);
      } else drawBit(g, look, { x: f.at[0], y: f.at[1], w: Math.max(cell, 11), h: Math.max(cell, 11), look: a.look, turn: f.turn, waited: f.waited });
    }
    if (curtain < 1) {
      const [x0, x1] = [p.px([-0.9, 0])[0], p.px([EDGE + 0.9, 0])[0]];
      drawCurtain(r, curtain, x0, x1, clock, hidden() ? busy : 0);
      if (hidden() && curtain < 0.05) sign(r, (x0 + x1) / 2);
    }
    // 掉到地板下面去的上一堆
    for (const l of leaving) {
      const [x, y] = p.px([l.x, l.y]);
      drawBit(g, left, { x, y, w: left === 'poisson' ? p.ux * STOUT : cell, h: left === 'poisson' ? p.uy : cell, look: l.look, waited: l.place });
    }
    for (const a of actors) {
      if (!a.landed || !a.spot) continue;
      const [x, y] = p.px([a.x, a.y]);
      drawBit(g, look, { x, y, w, h, look: a.look, red: a.place <= gx, waited: a.place });
    }

    if (before && mode === 'play') shape(kind, before, 1, true);
    if (traced > 0 && mode === 'play') shape(kind, q, traced, false);
    if (instead) {
      const other = MACHINES[instead.kind];
      shape(instead.kind, instead.q, curtain, true);
      // 寫在形狀的肩膀上，靠紙邊的話換到另一邊
      const [mean, sd] = [other.mean(instead.q), other.sd(instead.q)];
      const flip = mean + sd > EDGE * 0.6;
      const at = Math.round(mean + (flip ? -1.2 : 1.2) * sd);
      const size = small() ? 16 : 20;
      const [x, y] = p.px([at, FULL * other.f(at, instead.q)]);
      const words = `${other.name}會長這樣`;
      const wide = words.length * size;
      const [least, most] = [p.px([-0.9, 0])[0], p.px([EDGE + 0.9, 0])[0] - wide];
      p.text(words, p.inv([Math.min(Math.max(flip ? x - 8 - wide : x + 8, least), most), y - size]), { size, alpha: curtain });
    }
    floor(gx);
    // 寫在比較空的那一邊，東西還在掉。手機窄，拆成兩行才不會壓到正在掉的
    const [size, at] = small() ? [22, 5] : [34, 6];
    const lines = small() ? verdict.replace('！', '！|').split('|') : [verdict];
    if (verdict) lines.forEach((line, i) => p.text(line, p.inv([p.px([m.mean(q) < 10 ? 20 - at : at, 0])[0], r.bottom + (small() ? 43 : 36) + i * 27]), { pen: 'red', size: i || !small() ? size : 30, align: 'center' }));
  }

  /** 理論上的形狀：連續的是一條線，整數的是一截一截 */
  function shape(kind: Kind, dials: Dials, k: number, ghost: boolean): void {
    const m = MACHINES[kind];
    const o = ghost ? ({ pen: 'pencil', width: 2.4, grain: false, alpha: 0.7 } as const) : ({ pen: 'red', width: 3.2, part: 'f' } as const);
    const tall = (x: number) => FULL * m.f(x, dials);
    if (m.whole) {
      const to = Math.min(kind === 'binomial' ? dials.n : EDGE, EDGE);
      for (let i = 0; i <= to * k; i++) if (tall(i) > 0.25) paper.line([i - 0.4, tall(i)], [i + 0.4, tall(i)], { ...o, seed: i + 1, taper: 0 });
    } else if (kind === 'uniform') {
      const { a, b } = dials;
      const top = tall((a + b) / 2);
      const pts: Pt[] = [[a, 0], [a, top], [a + (b - a) * k, top]];
      if (k === 1) pts.push([b, 0]);
      pts.forEach((pt, i) => i && paper.line(pts[i - 1], pt, { ...o, seed: i, taper: 0 }));
    } else {
      const [lo, hi] = kind === 'normal' ? [Math.max(dials.mu - 4 * dials.sigma, -0.9), dials.mu + 4 * dials.sigma] : [0, EDGE + 0.9];
      paper.curve(tall, { ...o, from: lo, to: lo + (hi - lo) * k, seed: 3 });
    }
    if (ghost || k < 1) return;
    if (kind === 'normal') {
      const { mu, sigma } = dials;
      const y = tall(mu + sigma);
      paper.line([mu, tall(mu)], [mu, 0], { pen: 'red', width: 1.8, dash: [7, 6], part: 'mu', seed: 4 });
      paper.arrow([mu, y], [mu + sigma, y], { pen: 'red', width: 2.4, head: 10, part: 'sigma', seed: 5 });
      paper.text('σ', [mu + sigma / 2, y], { pen: 'red', size: 22, dy: -14, align: 'center' });
    }
  }

  function floor(gx: number): void {
    const p = paper;
    const { g } = p;
    p.line([-0.9, 0], [EDGE + 0.9, 0], { pen: 'ink', width: 2.4, seed: 1, part: 'x' });
    const tight = small() || p.ux < 26;
    for (let k = 0; k <= EDGE; k += tight ? 5 : 2) p.text(num(k), [k, 0], { pen: 'pencil', size: tight ? 15 : 16, dy: 23, align: 'center' });
    if (traced === 1 && mode === 'play') {
      // 小三角：整堆在這裡會平衡，就是平均
      const [x, y] = p.px([MACHINES[kind].mean(q), 0]);
      g.fillStyle = '#e2321f';
      g.beginPath();
      g.moveTo(x, y + 2);
      g.lineTo(x + 6.5, y + 12);
      g.lineTo(x - 6.5, y + 12);
      g.fill();
    }
    if (gate.el.hidden) return;
    const [x, y] = p.px([gx, 0]);
    const swung = gx > -0.5;
    p.ink([[x, y + 10], [x, swung ? p.px([0, small() ? 52 : 60])[1] : y - 26]], { pen: 'red', width: 4, seed: 6, taper: 0 });
    if (!swung) return;
    const { share, ideal } = swept(gx);
    // 寫在比較空的那一邊
    const flip = gx > 4 && (gx > 16 || gx < MACHINES[kind].mean(q));
    const at: Pt = [gx, small() ? 52 : 60];
    const o = { pen: 'red', align: flip ? 'right' : 'left', dx: flip ? -10 : 10 } as const;
    p.text(`${share}%`, at, { ...o, size: small() ? 28 : 38, dy: 8 });
    p.text(`理論 ${ideal}%`, at, { ...o, pen: 'pencil', size: small() ? 15 : 17, dy: small() ? 32 : 40 });
  }

  /** 簾子上釘一張紙條 */
  function sign(r: Rig, x: number): void {
    const { g } = paper;
    const { s } = r;
    const y = (r.top + r.bottom) / 2 - 4 * s;
    g.save();
    g.translate(x, y);
    g.rotate(-0.03 + Math.sin(clock * 19) * 0.006);
    g.fillStyle = '#fbfcfe';
    g.fillRect(-112 * s, -42 * s, 224 * s, 84 * s);
    g.restore();
    const c: Pt[] = [[-112, -39], [112, -45], [112, 39], [-112, 45]].map(([dx, dy]) => [x + dx * s, y + dy * s]);
    c.forEach((v, i) => paper.ink([v, c[(i + 1) % 4]], { width: 2.2, seed: 90 + i, taper: 0 }));
    paper.text('這是誰掉的？', paper.inv([x, y - 12 * s]), { pen: 'red', size: 33 * s, align: 'center', rotate: -0.03, halo: false });
    paper.text(limit < FULL ? `只掉 ${limit} 個給你看` : '按下面的機器回答', paper.inv([x, y + 20 * s]), { size: Math.max(17 * s, 13), align: 'center', rotate: -0.03, halo: false });
  }

  /* -------------------------------------------- 開場 */

  new ResizeObserver(() => {
    inset();
    arrange();
    for (const a of actors) if (a.landed) settle(a);
    sync();
    paper.redraw();
  }).observe(paper.el);
  inset();
  pour('normal', MACHINES.normal.start);
  marks();

  for (const type of ['pointerdown', 'keydown']) paper.el.addEventListener(type, () => liftStamp(paper.el), { capture: true });

  // 沒人碰的時候一台一台演：掉完、自己拉幾下、換下一台
  let shown = 0;
  let t0 = 0;
  paper.attract((t) => {
    if (traced < 1) return void (t0 = t);
    const u = t - t0 - 0.8;
    if (u < 0) return;
    if (u < 5.2) {
      const k = Math.sin((u / 5.2) * Math.PI) ** 2;
      const b = MACHINES[kind].start;
      before = b;
      const to: Record<Kind, Dials> = { normal: { mu: 12, sigma: 3.3 }, binomial: { n: 16, p: 0.75 }, poisson: { lambda: 9 }, exponential: { gap: 9 }, uniform: { a: 1, b: 19 } };
      dial(Object.fromEntries(Object.entries(b).map(([key, v]) => [key, v + (to[kind][key] - v) * k])));
    } else if (u > 6) {
      kindNext();
      t0 = t;
    }
  });
  const kindNext = () => {
    shown = (shown + 1) % KINDS.length;
    pour(KINDS[shown], MACHINES[KINDS[shown]].start);
    marks();
  };

  debug({
    paper,
    get state() {
      return { kind, q, mode, streak, landed: actors.filter((a) => a.landed).length, traced };
    },
    answer,
    dial,
    skip: () => {
      while (actors.length < limit) drop();
      clock += 9;
    },
  });
}

function icon(canvas: HTMLCanvasElement, kind: Kind): void {
  const paint = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w) return;
    canvas.width = w * 2;
    canvas.height = h * 2;
    const g = canvas.getContext('2d')!;
    g.scale(2, 2);
    drawIcon(g, kind, w, h);
  };
  new ResizeObserver(paint).observe(canvas);
}
