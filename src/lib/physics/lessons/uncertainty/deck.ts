/**
 * 不確定性原理的錄音機：剪磁帶、按琴鍵、考耳朵、換成電子。
 * 畫面在 pages/physics/uncertainty.astro 與 components/physics/uncertainty/。
 */
import { clamp, createLoop, createRng, damp, debug, fitCanvas, onDrag, reducedMotion, sound } from '@/lib/kit';
import { BEAM, GUESS, bet, button, scope, toggle, type Beam } from '@/lib/physics/bench';
import { EarTest, need, RUNGS, verdict } from './ear';
import { nameOf } from './keys';
import { claimed, hzOf, NM_PER_MS, overlap, samples, shapeOf, speedOf, type Cut } from './packet';
import { drawPeek, SECOND } from './peek';
import { drawTape, WINDOW } from './tape';

const LONG = 200;
const SHORT = 2.4;
/** 換成電子之後，螢幕左右兩邊是每秒幾公里 */
const VMAX = 1200;
/** 考完攤開來講的那兩個音：La 和高半音的 La♯ */
const A4: [number, number] = [69, 70];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export function deck() {
  const root = $('un');
  const still = reducedMotion();
  const rng = createRng();
  const shapes = { slant: shapeOf('slant'), square: shapeOf('square'), double: shapeOf('double') };

  /** 山的面積 ÷ 山高（單位是 q）：把疊起來的顆數換算成山的高度要用 */
  const peakWidth = Object.fromEntries(Object.entries(shapes).map(([c, shape]) => {
    let area = 0;
    for (let q = -12; q < 12; q += 0.01) area += shape.bright(q) * 0.01;
    return [c, area];
  })) as Record<Cut, number>;

  let cut: Cut = 'slant';
  let ms = LONG;
  let midi = 69;
  let electron = false;
  /** 還沒有人碰：刀自己往中間靠 */
  let idle = true;
  let clock = 0;
  /** 帶子還會轉幾秒；沒人碰就自己停，不會一直嘟下去 */
  let rolling = 8;
  let lit = 0;
  /** 正在考的兩個音；考完攤在螢幕上的那兩個 */
  let pair: [number, number] | null = null;

  // ---------- 聲音 ----------
  const play = (note = midi, length = ms, delay = 0) => {
    const { ctx, out } = sound;
    if (!ctx || !out) return;
    const data = samples(cut, length, hzOf(note), ctx.sampleRate);
    const buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buffer.copyToChannel(data, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const amp = ctx.createGain();
    // 越短聽起來越小聲，補回來一些才不會變成在考音量
    amp.gain.value = 0.3 * clamp((60 / length) ** 0.32, 0.8, 2.4);
    source.connect(amp).connect(out);
    source.start(ctx.currentTime + delay);
  };
  let next = 0;
  /** 拖著刀的時候，每動一下就放一次現在的樣子 */
  let mute = 0;
  const preview = () => {
    rolling = 7;
    if (electron || clock < mute) return;
    play();
    lit = 1;
    mute = clock + Math.max(0.13, (ms * 1.2) / 1000);
    next = clock + 0.85;
  };

  // ---------- 刀 ----------
  const block = $('un-tape');
  const cutter = $('un-cutter');
  const tape = fitCanvas(block, { onResize: () => paintTape() });
  const paintTape = () => drawTape(tape.ctx, tape.width, tape.height, { cut, ms, hz: hzOf(midi), lit });
  const setLength = (value: number) => {
    ms = clamp(value, SHORT, LONG);
    show();
  };
  const take = () => {
    if (idle) {
      idle = false;
      root.dataset.touched = '';
    }
    rolling = 7;
  };
  let side = 1;
  let grab = 0;
  onDrag(cutter, {
    start(p) {
      if (testing) return false;
      const x = p.x - cutter.clientWidth / 2;
      side = x < 0 ? -1 : 1;
      // 抓到哪裡就從哪裡推，刀不會跳過來
      grab = Math.abs(x) - (ms / 2 / WINDOW) * cutter.clientWidth;
      take();
      cutter.dataset.held = '';
    },
    move(p) {
      const x = (p.x - cutter.clientWidth / 2) * side - grab;
      setLength((Math.max(0, x) * 2 * WINDOW) / cutter.clientWidth);
      preview();
    },
    end() {
      delete cutter.dataset.held;
      mute = 0;
      preview();
    },
  });
  cutter.addEventListener('keydown', (event) => {
    const by = { ArrowLeft: 0.92, ArrowDown: 0.92, ArrowRight: 1.087, ArrowUp: 1.087, PageDown: 0.7, PageUp: 1.4 }[event.key];
    if (testing || (!by && event.key !== 'Home' && event.key !== 'End')) return;
    event.preventDefault();
    take();
    setLength(event.key === 'Home' ? SHORT : event.key === 'End' ? LONG : ms * by!);
    preview();
  });

  // ---------- 琴鍵 ----------
  const pianos = [...root.querySelectorAll<HTMLElement>('.piano')];
  const keys = pianos.flatMap((p) => [...p.querySelectorAll<HTMLButtonElement>('.key')]);
  const piano = () => pianos.find((p) => p.offsetParent) ?? pianos[0];
  const range = () => {
    const { from, to } = piano().dataset;
    return [Number(from) - 0.5, Number(to) + 0.5] as const;
  };
  const press = (key: HTMLButtonElement | null) => {
    if (!key || testing || electron) return;
    const note = Number(key.dataset.midi);
    if (note === midi && key.dataset.down !== undefined) return;
    for (const k of keys) delete k.dataset.down;
    key.dataset.down = '';
    take();
    midi = note;
    pair = null;
    show();
    mute = 0;
    preview();
  };
  for (const p of pianos) {
    const under = (event: PointerEvent) => document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('.key') ?? null;
    // 手指可以一路滑過去
    onDrag(p, { start: (e) => press(under(e.event)), move: (e) => press(under(e.event)), end: () => keys.forEach((k) => delete k.dataset.down) });
    p.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      press(event.target as HTMLButtonElement);
      keys.forEach((k) => delete k.dataset.down);
    });
  }

  // ---------- 讀數 ----------
  const time = $('un-time');
  const blur = $('un-blur');
  const meter = $('un-meter');
  const ladder = $('un-ladder');
  /** 小數點包一層，等寬字的點太空，樣式裡收窄 */
  const write = (el: HTMLElement, v: number) => {
    const text = v.toFixed(v < 10 ? 1 : 0);
    if (el.textContent !== text) el.innerHTML = text.replace('.', '<b>.</b>');
  };
  const show = () => {
    const shape = shapes[cut];
    const half = (ms / 2 / WINDOW) * 100;
    root.style.setProperty('--half', `${half}%`);
    const hz = (shape.sigmaF * 1000) / ms;
    const [a, b] = electron ? [ms * NM_PER_MS, speedOf(shape.sigmaF, ms * NM_PER_MS)] : [ms, hz];
    write(time, a);
    write(blur, b);
    cutter.setAttribute('aria-valuenow', ms.toFixed(1));
    cutter.setAttribute('aria-valuetext', electron ? `剩下 ${a.toFixed(1)} 奈米，速度糊掉正負每秒 ${b.toFixed(0)} 公里` : `剩下 ${ms.toFixed(1)} 毫秒，音高糊掉正負 ${hz.toFixed(0)} 赫茲`);
    // 考完攤開兩座山的時候，下面也是兩個鍵一起標
    const on = testing || electron ? [] : (pair ?? [midi]);
    for (const k of keys) {
      const note = Number(k.dataset.midi);
      k.style.setProperty('--lit', Math.max(0, ...on.map((m) => shape.bright(((hzOf(note) - hzOf(m)) * ms) / 1000) ** 0.8)).toFixed(3));
      k.toggleAttribute('data-now', on.includes(note));
      k.toggleAttribute('data-second', on[1] === note);
    }
    paintTape();
  };

  // ---------- 螢幕 ----------
  const crt = scope('un-crt', { x: [0, 1], y: [0, 1], grid: [12, 4], persist: 0.35, label: '頻譜：這一聲裡有哪些音' });
  /** 一座山。連最窄的時候山頂都要取到，不然針會忽高忽低 */
  const hill = (beam: Beam, note: number, color: string) => {
    const shape = shapes[cut];
    const [lo, hi] = range();
    const n = Math.ceil(beam.width / 2);
    const xs: number[] = [];
    for (let i = 0; i <= n; i++) xs.push(i / n);
    const peak = electron ? 0.5 : (note - lo) / (hi - lo);
    for (let d = -12; d <= 12; d++) xs.push(peak + d / 12 / beam.width * 6);
    xs.sort((a, b) => a - b);
    const ys = xs.map((x) => {
      const q = electron ? ((x - 0.5) * 2 * VMAX) / speedOf(1, ms * NM_PER_MS) : ((hzOf(lo + x * (hi - lo)) - hzOf(note)) * ms) / 1000;
      // 兩座山並排時矮一點，中間上方要留給「疊了幾成」
      return 0.05 + (pair ? 0.6 : 0.72) * shape.bright(q);
    });
    const { g } = beam;
    g.save();
    g.globalAlpha = 0.17;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, beam.height);
    xs.forEach((x, i) => g.lineTo(beam.px(x), beam.py(ys[i])));
    g.lineTo(beam.width, beam.height);
    g.fill();
    g.restore();
    beam.line(ys, { color, width: 2.4 }, xs);
  };
  crt.draw((beam) => {
    if (testing) return;
    hill(beam, pair ? pair[0] : midi, BEAM);
    if (pair) hill(beam, pair[1], SECOND);
    if (!landed) return;
    // 疊到和山一樣高：顆數少的時候一顆就是一顆，多了就照比例縮
    const unit = Math.min(0.045, 0.72 / ((measured - falling.length) * tallest()));
    const { g } = beam;
    g.fillStyle = '#fff';
    const r = Math.min(2.6, beam.width / BINS / 2.1);
    g.beginPath();
    for (const [bin, n] of piles) for (let i = 0; i < n; i++) {
      const x = beam.px((bin + 0.5) / BINS);
      const y = beam.py(0.05 + (i + 0.5) * unit);
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, 7);
    }
    g.fill();
  });
  crt.overlay((beam) => {
    if (testing) return beam.text('考試中，不能看頻譜', 0.5, 0.5, { anchor: 'center', size: beam.width < 480 ? 17 : 22 });
    if (pair) {
      const [a, b] = pair.map((m) => `${nameOf(m)} ${hzOf(m).toFixed(0)}`);
      beam.text(a, 0.02, 0.9, { color: BEAM });
      beam.text(`${b} Hz`, 0.98, 0.9, { color: SECOND, anchor: 'right' });
      // 刀還可以拉：拉開一點，看它們什麼時候分開
      beam.text(`疊了 ${Math.round(blurred(pair) * 100)}%`, 0.5, 0.9, { color: GUESS, anchor: 'center' });
      return;
    }
    if (electron) {
      beam.text(`速度，每秒幾公里`, 0.02, 0.9);
      if (measured) beam.text(`量了 ${measured} 顆`, 0.98, 0.9, { anchor: 'right', color: '#ffffff' });
    } else {
      const n = claimed(shapes[cut], midi, ms);
      beam.text(`${nameOf(midi)} ${hzOf(midi).toFixed(0)} Hz`, 0.02, 0.9);
      beam.text(n === 1 ? '1 個鍵認領' : `${n} 個鍵都說是自己`, 0.98, 0.9, { anchor: 'right', color: n > 1 ? GUESS : BEAM });
    }
    for (const d of falling) if (d.t > 0) beam.dot(d.x, 1 - 0.93 * d.t ** 2, 3.4, { color: '#ffffff' });
  });

  // ---------- 剪法 ----------
  const setCut = (to: Cut) => {
    cut = to;
    for (const [c, b] of cuts) {
      b.lit = c === cut;
      b.el.setAttribute('aria-pressed', String(c === cut));
    }
    root.dataset.cut = cut;
  };
  const cuts = (['slant', 'square', 'double'] as const).map((c) => [c, button(`un-cut-${c}`, () => {
    if (testing) return;
    take();
    setCut(c);
    pair = null;
    show();
    mute = 0;
    preview();
  })] as const);

  // ---------- 考耳朵 ----------
  let testing = false;
  let looking = false;
  let asking = false;
  let playing = 0;
  let flag: number | null = null;
  let answer: ((higher: boolean) => void) | null = null;
  const rungs = [...ladder.querySelectorAll<HTMLButtonElement>('button')];
  const low = button('un-low', () => answer?.(false));
  const high = button('un-high', () => answer?.(true));
  const again = button('un-again', () => asking && void ring());

  const peek = fitCanvas($('un-window'));
  /** 考完的那一格是幾毫秒。成績單不跟著刀動，才會一直和紙條上寫的一樣 */
  let graded: number | null = null;
  const blurred = ([a, b]: [number, number], length = ms) => overlap(hzOf(b) - hzOf(a), length, shapes.slant.sigmaF);
  const paintPeek = () => {
    peek.clear();
    drawPeek(peek.ctx, peek.width, peek.height,
      graded ? { kind: 'graded', notes: A4, ms: graded, shape: shapes.slant, overlapped: blurred(A4, graded) }
      : !testing || !pair ? { kind: 'idle' }
      : looking ? { kind: 'look', notes: pair, ms, asking }
      : { kind: 'listen', playing, asking });
  };
  const ring = async () => {
    asking = false;
    low.disabled = high.disabled = again.disabled = true;
    for (const i of [0, 1]) {
      playing = i + 1;
      play(pair![i]);
      lit = 1;
      await wait(Math.max(240, ms * 1.6));
      playing = 0;
      await wait(260);
    }
    asking = true;
    low.disabled = high.disabled = again.disabled = false;
  };
  const marks = (ear: EarTest | null) => rungs.forEach((el, i) => {
    el.dataset.state = !ear ? '' : i < ear.rung ? 'pass' : i === ear.rung && !ear.over ? 'now' : ear.over && i === ear.rung ? 'fail' : '';
    el.disabled = testing;
    el.toggleAttribute('data-half', !!ear && i === ear.rung && ear.streak > 0 && ear.streak < need(i));
    el.toggleAttribute('data-flag', flag === i);
    el.setAttribute('aria-pressed', String(flag === i));
  });
  const lives = $('un-lives');
  const hearts = (wrong: number) => [...lives.children].forEach((el, i) => el.toggleAttribute('data-lost', i < wrong));

  const game = bet<number, EarTest>('un-bet', {
    guess: () => flag,
    async measure() {
      take();
      const ear = new EarTest();
      testing = true;
      root.dataset.testing = '';
      setCut('slant');
      graded = null;
      while (!ear.over) {
        marks(ear);
        hearts(ear.wrong);
        const first = rng.int(67, 73);
        const up = rng.chance(0.5);
        pair = [first, first + (up ? 1 : -1)];
        await slide(ear.ms);
        await wait(260);
        await ring();
        const higher = await new Promise<boolean>((done) => (answer = done));
        answer = null;
        asking = false;
        low.disabled = high.disabled = again.disabled = true;
        const right = higher === up;
        ear.answer(right);
        hearts(ear.wrong);
        root.dataset.last = right ? 'right' : 'wrong';
        if (right) sound.chord(['E5', 'A5'], { strum: 0.05, gain: 0.12, type: 'triangle' });
        else sound.tone({ freq: 150, to: 110, type: 'square', release: 0.22, gain: 0.1 });
        await wait(420);
        delete root.dataset.last;
      }
      testing = false;
      delete root.dataset.testing;
      marks(ear);
      low.disabled = high.disabled = again.disabled = true;
      // 攤開第一次開始分不清楚的那一格
      const stuck = RUNGS[Math.min(ear.rung, RUNGS.length - 1)];
      pair = A4;
      midi = A4[0];
      crt.wipe();
      await slide(stuck);
      graded = stuck;
      // 紙條吐出來會把小窗往下推；手機上推到畫面外面就看不到那兩座山了，等它吐完再捲回來
      setTimeout(() => peek.canvas.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }), 520);
      return ear;
    },
    verdict: (guess, ear) => verdict(guess, ear.reached, blurred(A4, graded!), looking),
    reset() {
      pair = null;
      graded = null;
      hearts(0);
      marks(null);
      show();
    },
  });
  rungs.forEach((el, i) => el.addEventListener('click', () => {
    if (testing || game.state === 'told') return;
    flag = i;
    sound.click({ freq: 1400, gain: 0.16 });
    marks(null);
    game.arm();
  }));
  window.addEventListener('keydown', (event) => {
    if (!answer || !asking || event.repeat) return;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      event.preventDefault();
      (event.key === 'ArrowUp' ? high : low).el.click();
    }
  });
  const look = toggle('un-look', (on) => see(on));
  const see = (on: boolean) => {
    looking = on;
    root.toggleAttribute('data-looking', on);
  };
  see(look.on);
  const unmute = $<HTMLButtonElement>('un-unmute');
  const deaf = () => (unmute.hidden = !sound.muted);
  unmute.addEventListener('click', () => (sound.muted = false));
  sound.onChange(deaf);
  deaf();

  /** 刀自己走到指定的長度 */
  const slide = async (to: number) => {
    const from = ms;
    const steps = still ? 1 : 14;
    for (let i = 1; i <= steps; i++) {
      setLength(from * (to / from) ** (i / steps));
      await wait(16);
    }
  };

  // ---------- 換成電子 ----------
  const BINS = 75;
  /** 每一格疊了幾顆 */
  const piles = new Map<number, number>();
  const falling: { x: number; bin: number; t: number }[] = [];
  /** 量了幾顆、落在螢幕裡而且已經落定的有幾顆 */
  let measured = 0;
  let landed = 0;
  /** 山頂那一格佔幾成 */
  const tallest = () => Math.min(1, (2 * VMAX) / BINS / speedOf(peakWidth[cut], ms * NM_PER_MS));
  const last = $('un-last');
  const measure = (n: number) => {
    take();
    for (let i = 0; i < n; i++) {
      const v = speedOf(shapes[cut].draw(rng.next()), ms * NM_PER_MS);
      const bin = Math.floor((0.5 + v / VMAX / 2) * BINS);
      measured++;
      if (i === n - 1) last.textContent = `這一顆：每秒 ${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(0)} 公里${Math.abs(v) > VMAX ? '，掉到螢幕外面' : ''}`;
      if (bin >= 0 && bin < BINS) falling.push({ x: (bin + 0.5) / BINS, bin, t: still ? 1 : -i / 200 });
    }
    sound.click({ freq: 2400, gain: 0.2 });
  };
  const forget = () => {
    falling.length = measured = landed = 0;
    piles.clear();
    last.textContent = '';
  };
  button('un-one', () => measure(1));
  button('un-many', () => measure(500));
  const swap = toggle('un-electron', (on) => {
    if (testing) return void (swap.on = !on);
    take();
    electron = on;
    pair = null;
    root.toggleAttribute('data-electron', on);
    crt.wipe();
    forget();
    show();
  });

  // ---------- 每一幀 ----------
  const spins = [...root.querySelectorAll<SVGElement>('.reel')];
  let turn = 0;
  let speed = 1;
  let needle = 0;
  let shownMs = ms;
  let shownCut = cut;
  const loop = createLoop({
    element: root,
    update(dt) {
      clock += dt;
      if (idle) {
        // 一輪 8 秒：長 → 短 → 長，短的那頭多停一下
        const c = 0.5 - 0.5 * Math.cos((clock / 8) * Math.PI * 2);
        setLength(LONG * (3.2 / LONG) ** (c ** 0.8));
      } else rolling = Math.max(0, rolling - dt);
      const on = idle || rolling > 0 || testing;
      speed = damp(speed, on ? 1 : 0, 4, dt);
      turn += dt * 88 * speed;
      if (on && !testing && !electron && !pair && clock >= next && cutter.dataset.held === undefined) {
        next = clock + 0.85;
        lit = 1;
        // 還沒有人碰就不出聲
        if (!idle) play();
      }
      lit = Math.max(0, lit - dt * 5);
      if (shownMs !== ms || shownCut !== cut) {
        // 長度或剪法一變，之前量的電子就不算數了
        [shownMs, shownCut] = [ms, cut];
        if (measured) forget();
      }
      for (const d of falling) d.t += dt * 2.6;
      while (falling[0]?.t >= 1) {
        const { bin } = falling.shift()!;
        piles.set(bin, (piles.get(bin) ?? 0) + 1);
        landed++;
        sound.click({ id: 'un-land', gap: 22, freq: 1500 + bin * 22, gain: 0.05 });
      }
      // 指針有一點重量，一直頂著那根釘子抖
      needle = damp(needle, shapes[cut].times, 7, dt);
      const shake = still || needle > 1.02 ? 0 : 0.012 * Math.max(0, Math.sin(clock * 43)) * speed;
      meter.style.setProperty('--at', Math.max(1, needle + shake).toFixed(3));
    },
    render() {
      spins.forEach((el, i) => el.style.setProperty('--spin', `${(turn * (i ? 1.28 : 0.92)).toFixed(1)}deg`));
      if (lit > 0) paintTape();
      paintPeek();
    },
  });
  marks(null);
  show();
  loop.start();

  debug({
    crt, loop, game, setLength: (v: number) => { take(); setLength(v); },
    /** 自動作答：strong 毫秒以上全對，再短就猜 */
    sit: async (strong = 12) => {
      while (testing) {
        if (answer && asking) answer(ms >= strong ? pair![1] > pair![0] : rng.chance(0.5));
        await wait(30);
      }
    },
  });
}
