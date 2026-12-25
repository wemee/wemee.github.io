/** 53 那一頁的接線：洗牌、換張數、換成小數 */
import { debug, sound } from '@/lib/kit';
import { factorSmall, isPrime } from '../../numbers/prime';
import { inView, NIGHT, box, text } from '../night';
import { $, grow, openRoom, type Room } from '../room';
import { drawBars, drawDeck, drawDisc, drawTrail, type Area } from './draw';
import { PAUSE, divide, faro, fresh, isFresh, period, seconds, type Mode } from './faro';

const tick = (k: number) => sound.tone({ freq: 240 + ((k * 37) % 400), type: 'triangle', gain: 0.07, release: 0.05, id: 'faro', gap: 45 });
const home = () => sound.chord([392, 494, 587, 784], { strum: 0.07, gain: 0.22 });

/** 標題和下面那排按鈕中間，畫得到東西的地方 */
function between(root: HTMLElement, room: Room): Area {
  const top = room.at($(root, 'header')).bottom + 8, bottom = room.at($(root, '.foot')).y - 8;
  const w = Math.min(room.w - 24, 1220);
  return { x: (room.w - w) / 2, y: top, w, h: Math.max(120, bottom - top) };
}
const sky = (room: Room) => box(room.g, 0, 0, room.w, room.h, NIGHT.ink);

/** 放手時做一次；按住超過 0.3 秒改成連續做，放手就停。按下去就往上滑捲頁的不算 */
function holdable(button: HTMLButtonElement, once: () => void, hold: (on: boolean) => void) {
  let timer = 0;
  /** 按著、還沒到連續做的時間 */
  let armed = false;
  const off = () => { clearTimeout(timer); armed = false; hold(false); };
  button.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    armed = true;
    timer = window.setTimeout(() => { armed = false; once(); hold(true); }, 300);
  });
  button.addEventListener('pointerup', () => { if (armed) once(); off(); });
  for (const type of ['pointercancel', 'pointerleave'] as const) button.addEventListener(type, off);
  // 鍵盤按的沒有 pointerdown
  button.addEventListener('click', (e) => { if (e.detail === 0) once(); });
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}

function shuffling(root: HTMLElement) {
  const status = $(root, '.status'), foot = $(root, '.foot'), canvas = $<HTMLCanvasElement>(root, 'canvas');
  const run = $<HTMLButtonElement>(root, '[data-do="run"]');
  const modes = [...root.querySelectorAll<HTMLButtonElement>('button[data-mode]')];
  let mode: Mode = 'out', deck = fresh(52), count = 0, guess = '';
  let anim: { from: number[]; t: number; dur: number } | null = null;
  let auto = false, holding = false, wait = 0, since = 0, returned = false;
  let trail: number[] = [];
  /** 示範只洗兩次 */
  let demo = 2, demoWait = 0.7, invited = false;

  /** 盯會動的那張：外洗頂牌永遠不動，改盯第二張 */
  const mark = () => (mode === 'in' ? 0 : 1);
  const say = (s: string) => { status.textContent = s; };
  const hand = (name: 'guess' | 'play' | 'done') => {
    if (foot.dataset.hand === name) return;
    const held = foot.querySelector('.hands')!.contains(document.activeElement);
    foot.dataset.hand = name;
    if (held) foot.querySelector<HTMLElement>(`[data-in="${name}"] .key`)?.focus({ preventScroll: true });
  };
  const label = () => {
    const stop = auto && !holding;
    run.textContent = stop ? '停' : '一路洗回來';
    // 自己在洗的時候，想按的是「停」
    run.classList.toggle('main', stop);
    $(root, '[data-do="one"]').classList.toggle('main', !stop);
  };

  function reset(next: Mode) {
    mode = next; deck = fresh(52); count = 0; guess = ''; anim = null; auto = holding = returned = false; wait = 0;
    trail = [mark() + 1];
    foot.dataset.mode = mode;
    for (const b of modes) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    hand('guess');
    label();
  }

  function start(dur: number, gone = 0) {
    const from = deck;
    deck = faro(from, mode);
    anim = { from, t: gone / dur, dur };
    if (room.calm) land();
  }

  function land() {
    anim = null;
    count++;
    trail.push(deck.indexOf(mark()) + 1);
    tick(count);
    if (isFresh(deck)) {
      returned = true; auto = holding = false; since = room.now; demo = 0;
      home();
      const bet = guess === 'never' ? '你猜永遠不會，結果會。' : guess && Number(guess) === count ? '你猜中了。' : guess ? `你猜 ${guess}。` : '';
      say(mode === 'out' ? `第 ${count} 次，一張不差。${bet}` : `第 ${count} 次才回來。${bet}因為 53 是質數，而且乘 2 剛好繞完整圈。`);
      label();
    } else if (mode === 'in' && count === 26) {
      wait = PAUSE;
      say('第 26 次：整副牌剛好倒過來。');
    } else if (!auto && demo === 0) say(`第 ${count} 次，還沒回來。`);
  }

  /** 訪客要洗一次 */
  function once() {
    take();
    if (!guess) return say('先猜一個，再洗。');
    if (anim) land();
    if (!returned) start(count ? 0.6 : 0.9);
    room.loop.step(0);
  }
  function take() {
    if (!room.touched) { room.touched = true; demo = 0; }
  }

  const room: Room = openRoom(root, {
    update(dt) {
      if (returned) {
        if (room.now - since > (room.calm ? 0 : 0.7)) hand('done');
      }
      if (anim) {
        anim.t += dt / anim.dur;
        if (anim.t < 1) return;
        const over = (anim.t - 1) * anim.dur;
        land();
        // 連洗的時候多走的時間留給下一次，不然 52 次會多拖一秒
        if (auto && !returned && !wait) start(seconds(count + 1, period(52, mode)), over);
        return;
      }
      if (wait > 0) { wait = Math.max(0, wait - dt); return; }
      if (auto && !returned) return start(seconds(count + 1, period(52, mode)));
      if (demo > 0 && !room.touched && !room.calm && (demoWait -= dt) <= 0) {
        demo--; demoWait = 0.45;
        start(1.3);
      } else if (demo === 0 && !room.touched && !invited && count === 2) {
        invited = true;
        say('換你。洗幾次會回到原樣？猜一個。');
      }
    },
    draw(room) {
      sky(room);
      const a = between(root, room);
      const shown = anim ? count + 1 : count;
      text(room.g, shown ? `第 ${shown} 次` : '全新的一副', room.w / 2, a.y + 18, 30, returned ? NIGHT.yellow : NIGHT.cream);
      const rest = a.h - 42, row = a.w >= 700;
      const deckH = Math.min(row ? 230 : 240, rest * (row ? 0.56 : 0.68));
      const trailH = Math.min(150, rest - deckH - 12);
      const y = a.y + 40 + Math.max(0, (rest - deckH - trailH - 12) / 2);
      drawDeck(room.g, { x: a.x, y, w: a.w, h: deckH }, { deck, from: anim?.from, t: anim?.t, mark: mark(), done: returned });
      if (trailH >= 30) drawTrail(room.g, { x: a.x + 6, y: y + deckH + 12, w: a.w - 12, h: trailH }, trail);
    },
  });

  for (const b of modes) b.addEventListener('click', () => {
    take();
    reset(b.dataset.mode as Mode);
    say(mode === 'in' ? '頂牌換到第二張。這樣洗幾次回原樣？猜。' : '頂牌留在上面。洗幾次回原樣？猜。');
    room.loop.step(0);
  });
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-guess]')) b.addEventListener('click', () => {
    take();
    guess = b.dataset.guess!;
    hand('play');
    say('好，洗洗看。按住可以連洗。');
    room.loop.step(0);
  });
  holdable($<HTMLButtonElement>(root, '[data-do="one"]'), once, (on) => {
    if (on) { if (!returned && guess) { holding = auto = true; say('連洗中。放手就停。'); } }
    else if (holding) holding = auto = false;
  });
  run.addEventListener('click', () => {
    take();
    auto = !auto && !returned;
    holding = false;
    label();
    if (auto) say('一路洗下去。');
    else if (!returned) say(`停在第 ${count + (anim ? 1 : 0)} 次。`);
    // 不要動畫的人直接洗到底
    if (auto && room.calm) { while (!returned) start(0); room.loop.step(0); }
  });
  /** 這排按鈕剛好冒在「洗一次」的位置，連點的人不要一下就把結果按掉 */
  const early = () => returned && !room.calm && room.now - since < 1.4;
  $(root, '[data-do="again"]').addEventListener('click', () => { if (early()) return; reset(mode); say('全新的一副。再猜一次。'); room.loop.step(0); });
  $(root, '[data-do="other"]').addEventListener('click', () => {
    if (early()) return;
    reset('in');
    say('只差一點：頂牌換到第二張。幾次回原樣？猜。');
    room.loop.step(0);
  });
  canvas.addEventListener('click', once);
  addEventListener('keydown', (e) => {
    if ((e.code !== 'Space' && e.code !== 'ArrowRight') || e.ctrlKey || e.metaKey || e.altKey || !inView(canvas)) return;
    if (e.target !== document.body && e.target !== canvas) return;
    e.preventDefault();
    if (!returned) once();
  });

  room.loop.start();
  reset('out');
  say(room.calm ? '洗幾次會回到原樣？先猜一個。' : '先看它洗兩次。');
  return { room, state: () => ({ mode, count, returned, guess, auto }) };
}

function cards(root: HTMLElement) {
  const status = $(root, '.status');
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-n]')];
  const seen = new Map<number, number>();
  let now = 0, up = 1, demo = [30, 50], wait = 0.6;

  function sentence(n: number): string {
    const k = period(n, 'in'), m = n + 1;
    if (k === n) return `${n} 張要洗滿 ${n} 次。${m} 是質數。`;
    if (isPrime(BigInt(m)) !== 'no') return `${n} 張只要 ${k} 次。${m} 也是質數，卻沒洗滿：反過來不一定。`;
    const parts = factorSmall(BigInt(m))!.flatMap((f) => Array<string>(f.power).fill(String(f.prime)));
    return `${n} 張只要 ${k} 次。${m} = ${parts.join(' × ')}，不是質數，一定洗不滿。`;
  }
  function ask(n: number) {
    now = n; up = 0;
    seen.set(n, period(n, 'in'));
    status.textContent = '';
    for (const b of buttons) {
      const own = Number(b.dataset.n);
      b.toggleAttribute('data-now', own === n);
      if (seen.has(own)) b.dataset.full = String(seen.get(own) === own);
    }
  }

  const room: Room = openRoom(root, {
    update(dt, room) {
      if (up < 1) {
        up = grow(up, dt, 0.5, room.calm);
        // 字等柱子長好才出來
        if (up >= 1) {
          status.textContent = sentence(now) + (!room.touched && !demo.length ? ' 換你按。' : '');
          sound.tone({ freq: seen.get(now) === now ? 784 : 330, gain: 0.14, release: 0.3 });
        }
      } else if (demo.length && !room.touched && !room.calm && (wait -= dt) <= 0) {
        ask(demo.shift()!);
        wait = 1.6;
      }
    },
    draw(room) { sky(room); drawBars(room.g, between(root, room), { seen, now, up }); },
  });
  for (const b of buttons) b.addEventListener('click', () => { room.touched = true; ask(Number(b.dataset.n)); room.loop.step(1); });
  room.loop.start();
  return { room };
}

function decimal(root: HTMLElement) {
  const status = $(root, '.status'), foot = $(root, '.foot');
  const primes = [...root.querySelectorAll<HTMLButtonElement>('button[data-p]')], times = [...root.querySelectorAll<HTMLButtonElement>('[data-times]')];
  let p = 7, k = 1, round = divide(1, 7), steps = 0, t = 0, moving = false, auto = false, holding = false, demo = 3, wait = 0.6;

  function pick(nextP: number, nextK: number) {
    p = nextP; k = nextK;
    round = divide(k === p ? 1 : k, p);
    steps = k === p ? round.rest.length : 0;
    t = 0; moving = auto = holding = false;
    foot.dataset.p = String(p);
    for (const b of primes) b.setAttribute('aria-pressed', String(Number(b.dataset.p) === p));
    for (const b of times) b.setAttribute('aria-pressed', String(Number(b.dataset.times) === k));
  }
  function finished() {
    const n = round.rest.length, word = round.digits.join('');
    home();
    status.textContent = n === p - 1
      ? p === 7 ? `${k} ÷ 7 繞滿 6 格：${word}。下面按 ×2 到 ×7 試試。` : `1 ÷ ${p} 繞滿 ${n} 格，盤子亮了。`
      : p === 53 ? '洗牌洗滿的 53，除小數只繞 13 格就回頭。' : `1 ÷ ${p} 只繞 ${n} 格就回頭。不是每個質數都繞滿。`;
  }
  function land() {
    moving = false; t = 0; steps++;
    tick(round.digits[steps - 1]! + 1);
    if (steps >= round.rest.length) { auto = holding = false; finished(); }
    else if (!auto) status.textContent = `吐出 ${round.digits[steps - 1]}，餘數跳到 ${round.rest[steps]}。`;
  }
  function once() {
    room.touched = true;
    if (moving) land();
    if (k === p || steps >= round.rest.length) pick(p, k === p ? 1 : k);
    moving = true;
    if (room.calm) land();
    room.loop.step(0);
  }
  /** 整圈在 4 秒內跳完 */
  const pace = () => Math.min(0.4, 4 / round.rest.length);

  const room: Room = openRoom(root, {
    update(dt, room) {
      if (moving) {
        t += dt / (auto ? pace() : 0.45);
        if (t >= 1) land();
      } else if (auto && steps < round.rest.length) moving = true;
      else if (demo > 0 && !room.touched && !room.calm && (wait -= dt) <= 0) {
        demo--; wait = 0.5;
        moving = true;
      } else if (demo === 0 && !room.touched) { demo = -1; status.textContent = '換你跳。跳滿一圈看看。'; }
    },
    draw(room) { sky(room); drawDisc(room.g, between(root, room), { p, ...round, steps, t: moving ? t : 0, times: k }); },
  });

  for (const b of primes) b.addEventListener('click', () => {
    room.touched = true;
    pick(Number(b.dataset.p), 1);
    status.textContent = `換成 1 ÷ ${p}。`;
    auto = true;
    if (room.calm) { steps = round.rest.length; auto = false; finished(); }
    room.loop.step(0);
  });
  for (const b of times) b.addEventListener('click', () => {
    room.touched = true;
    pick(7, Number(b.dataset.times));
    if (k === 7) status.textContent = '× 7 忽然變成 999999。七份 0.142857… 加起來是 1，也就是 0.999999…';
    else if (room.calm) { steps = 6; finished(); }
    else { auto = true; status.textContent = `142857 × ${k}，換個地方出發。`; }
    room.loop.step(0);
  });
  holdable($<HTMLButtonElement>(root, '[data-do="jump"]'), once, (on) => {
    if (on) holding = auto = true;
    else if (holding) holding = auto = false;
  });
  pick(7, 1);
  status.textContent = '1 ÷ 7：餘數每次乘 10，跳到下一點。';
  room.loop.start();
  return { room };
}

export function start() {
  const root = (id: string) => document.getElementById(id)!;
  const a = shuffling(root('faro')), b = cards(root('cards')), c = decimal(root('decimal'));
  debug({ loop: a.room.loop, state: a.state, cards: b.room.loop, decimal: c.room.loop });
}
