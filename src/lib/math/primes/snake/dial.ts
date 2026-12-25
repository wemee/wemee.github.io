/** 第二間：密碼鎖。四個輪子要一路踩著質數轉到終點，六個輪子那把一格都轉不動 */
import { chase, onDrag, sound } from '@/lib/kit';
import { inView } from '../night';
import { $, openRoom, type Room } from '../room';
import { drawLock, gapFor, notch, type LockLook, type Wheel } from './draw-lock';
import { DEAD, GOAL, START, digits, ok, puzzle, steps, swap } from './lock';
import { pause, tween, type Script } from './script';
import { split } from './species';

const UNDER = 64;
const ALL = 54;
/** 轉了幾格還不行，就給一顆全部幫我試 */
const ENOUGH = 7;
const mod = (n: number) => ((Math.round(n) % 10) + 10) % 10;

interface Dial extends Wheel {
  el: HTMLElement;
  /** 站穩的那一格，pos 的整數 */
  home: number;
  to: number;
  held: boolean;
  /** 停下來之後還要等幾秒才算數。鍵盤一格一格按，要等人按完 */
  wait: number;
  /** 不行的話，紅著停多久才彈回去 */
  back: number;
  rate: number;
  tried: Set<number>;
}

export function dial(root: HTMLElement) {
  const status = $(root, '.status'), foot = $(root, '.foot'), stage = $(root, '.stage'), canvas = $(root, 'canvas'), rule = $(root, '.rule');
  const els = [...root.querySelectorAll<HTMLElement>('.dials > *')];
  let dials: Dial[] = [], n: number = START, goal = GOAL, start = START, far = steps(GOAL), moves = 0, count = 0, script: Script | null = null, clock = 0, demo = 0;
  const look: LockLook = { w: 0, h: 0, top: 0, ground: 0, now: 0, wheels: dials, lit: 1, no: 0, open: 0, hard: false, path: [START], goal: GOAL, slide: 0, trial: null, count: 0 };

  const tell = (s: string) => { status.textContent = s.replace(/(\d) (?=[\u4e00-\u9fff])/g, '$1\u00a0'); };
  const hand = (name: string) => {
    if (foot.dataset.hand === name) return;
    const held = foot.contains(document.activeElement);
    foot.dataset.hand = name;
    if (held) foot.querySelector<HTMLElement>(`[data-in~="${name}"]`)?.focus({ preventScroll: true });
  };

  /** 換一把鎖 */
  function load(hard: boolean) {
    script = null;
    look.hard = hard;
    root.classList.toggle('hard', hard);
    n = hard ? DEAD : start;
    moves = count = 0;
    Object.assign(look, { path: [n], goal, trial: null, open: 0, lit: 1, no: 0, slide: 0, count: 0 });
    const own = digits(n), aim = digits(goal);
    dials = els.slice(0, own.length).map((el, i) => ({
      el, x: 0, y: 0, w: 0, h: 0, pos: own[i]!, own: own[i]!, goal: hard ? null : aim[i]!, tried: new Set<number>(), busy: false,
      home: own[i]!, to: own[i]!, held: false, wait: 0, back: 0, rate: 20,
    }));
    look.wheels = dials;
    els.forEach((el, i) => { el.hidden = i >= own.length; });
    rule.textContent = hard ? '一樣的規則。轉得動一格，就算你贏。' : `一次轉一個輪子，每次停下來都要是質數。從\u00a0${start}\u00a0轉到\u00a0${goal}。`;
    label();
    place();
    hand(hard ? 'hard' : 'play');
  }
  const label = () => { for (const d of dials) { d.el.setAttribute('aria-valuenow', String(d.own)); d.el.setAttribute('aria-valuetext', `${d.own}，整把是 ${n}`); } };

  function place() {
    const s = room.at(stage);
    look.w = room.w;
    look.h = room.h;
    look.top = s.y;
    look.ground = s.bottom - UNDER;
    for (const d of dials) { const { x, y, w, h } = room.at(d.el); Object.assign(d, { x, y, w, h }); }
  }

  /** 輪子停下來了，算數 */
  function judge(d: Dial) {
    d.wait = 0;
    const digit = mod(d.to), i = dials.indexOf(d);
    if (digit === d.own) { d.home = d.to; look.trial = null; return; }
    const next = swap(dials.map((x) => x.own), i, digit), word = dials.map((x, k) => (k === i ? digit : x.own)).join('');
    if (ok(next) && word[0] !== '0') return pass(d, digit, next);
    const again = d.tried.has(digit);
    d.tried.add(digit);
    d.back = room.calm ? 0.01 : 0.34;
    look.no = 1;
    sound.tone({ freq: 150, to: 70, type: 'square', gain: 0.18, release: 0.2 });
    const zero = word[0] === '0' && !look.hard;
    const [p, rest] = split(next);
    look.trial = { n: word, note: zero ? '' : ` = ${p} × ${rest}`, k: 0 };
    if (!look.hard) return tell(zero ? '開頭是 0 就不是四位數了，彈回去。' : `${word} 被 ${p} 除得盡，彈回去。`);
    if (again) return tell(`${word} 試過了，還是不行。`);
    count = dials.reduce((sum, x) => sum + x.tried.size, 0);
    if (count === ALL) return end();
    if (count >= ENOUGH && foot.dataset.hand === 'hard') { hand('auto'); return tell(`${count} 格了，一格都不行。`); }
    tell(`${word} 被 ${p} 除得盡，彈回去。`);
  }

  function pass(d: Dial, digit: number, next: number) {
    n = next;
    d.own = digit;
    d.home = d.to;
    moves++;
    for (const x of dials) x.tried.clear();
    look.path.push(n);
    look.trial = null;
    label();
    const left = far.get(n)!;
    if (left) {
      sound.tone({ freq: 392 * 1.13 ** Math.max(0, 6 - left), gain: 0.22, release: 0.7 });
      return tell(`${n} 是質數，燈亮。走了 ${moves} 步，最快還要 ${left} 步。`);
    }
    const best = far.get(start)!;
    look.open = room.calm ? 1 : 0.01;
    sound.chord([392, 494, 587, 784], { strum: 0.06, gain: 0.25 });
    tell(moves === best ? `開了！${moves} 步，沒有更快的走法。` : `開了！走了 ${moves} 步，最快是 ${best} 步。`);
    hand('won');
  }

  function end() {
    hand('dead');
    sound.tone({ freq: 98, type: 'triangle', gain: 0.25, release: 1.8 });
    tell('五十四種全部試完，一盞都沒亮。294001 自己是質數，可是一格都轉不動。');
  }

  /** 嘩啦啦：每個輪子轉一整圈，沒塗過的順路塗掉 */
  function* sweep(): Script {
    hand('none');
    tell('一格一格來⋯⋯');
    for (const d of dials) {
      for (let k = 1; k <= 9; k++) {
        const digit = mod(d.home + k), fresh = !d.tried.has(digit), from = d.pos;
        d.busy = true;
        yield* tween(fresh ? 0.085 : 0.035, room.calm, (t) => { d.pos = from + (d.home + k - from) * t; });
        d.tried.add(digit);
        if (!fresh) continue;
        const next = swap(dials.map((x) => x.own), dials.indexOf(d), digit), [p, rest] = split(next);
        look.trial = { n: dials.map((x) => (x === d ? digit : x.own)).join(''), note: ` = ${p} × ${rest}`, k: 1 };
        count++;
        sound.tone({ freq: 180 + (count % 9) * 14, to: 90, type: 'square', gain: 0.07, release: 0.05, id: 'sweep' });
      }
      yield* tween(0.05, room.calm, (t) => { d.pos = d.home + 9 + t; });
      d.pos = d.to = d.home += 10;
      d.busy = false;
    }
    look.trial = null;
    // 安靜一下，再說結果
    if (!room.calm) yield* pause(0.9);
    end();
  }

  /** 別的輪子還沒停好就先算完，一次只能動一個 */
  function clear(but: Dial) {
    for (const d of dials) if (d !== but && d.busy) { d.held = false; d.pos = d.to; d.busy = false; if (d.back <= 0) judge(d); }
  }
  const free = () => !script && foot.dataset.hand !== 'won';
  function grab(d: Dial): boolean {
    room.touched = true;
    clear(d);
    // 剛算完的那一格可能就是終點，鎖已經開了
    if (!free()) return false;
    // 正在彈回去的，直接回到原位再開始
    if (d.back > 0) { d.back = 0; d.pos = d.to = d.home; }
    look.trial = null;
    d.busy = true;
    d.rate = 20;
    return true;
  }
  function turn(d: Dial, to: number, wait = 0, rate = 20) {
    Object.assign(d, { to, wait, rate, busy: true, held: false });
  }

  els.forEach((el, i) => {
    onDrag(el, {
      start: () => { const d = dials[i]!; if (!free() || !grab(d)) return false; d.held = true; d.to = Math.round(d.pos); },
      move: ({ dy }) => { const d = dials[i]!; if (!d.held) return; d.pos -= dy / notch(d.h); d.to = Math.round(d.pos); },
      end: ({ y, startY }) => {
        const d = dials[i]!;
        if (!d.held) return;
        // 沒有拖，是點：點上面那個數字就轉過去
        if (Math.abs(y - startY) < 6) { const side = (y - d.h / 2) / d.h; d.to = d.home + (side < -0.2 ? -1 : side > 0.2 ? 1 : 0); }
        d.held = false;
      },
    });
    el.addEventListener('keydown', (e) => {
      const d = dials[i]!, num = /^(?:Digit|Numpad)(\d)$/.exec(e.code), step = { ArrowUp: 1, ArrowDown: -1 }[e.code];
      const side = { ArrowRight: 1, ArrowLeft: -1 }[e.code], go = e.code === 'Enter' || e.code === 'Space';
      if (e.metaKey || e.ctrlKey || e.altKey || !(num || step || side || go)) return;
      e.preventDefault();
      if (side) return dials[(i + side + dials.length) % dials.length]!.el.focus();
      if (!free()) return;
      if (go) { d.wait = 0; return; }
      if (!d.busy && !grab(d)) return;
      if (step) turn(d, d.to + step, 0.7);
      else { let by = Number(num![1]) - mod(d.home); if (by > 5) by -= 10; else if (by < -5) by += 10; turn(d, d.home + by); }
    });
  });

  const act: Record<string, () => void> = {
    new() { ({ start, goal } = puzzle()); far = steps(goal); load(false); tell(`最快 ${far.get(start)} 步。`); },
    hard() { load(true); tell('294001 自己是質數。隨便挑一個輪子，轉一格看看。'); },
    all() { script = sweep(); script.next(0); },
    easy() { act.new!(); },
  };
  for (const b of foot.querySelectorAll<HTMLElement>('[data-do]')) b.addEventListener('click', () => { room.touched = true; if (!script) act[b.dataset.do!]!(); });

  const room: Room = openRoom(root, {
    resize: () => { if (dials.length) place(); },
    update(dt, room) {
      look.now = room.now;
      look.count = count;
      if (script?.next(dt).done) script = null;
      if (!room.touched && !room.calm && demo < 2 && inView(canvas) && (clock += dt) > [0.9, 3.4][demo]!) {
        if (demo++) turn(dials[0]!, 2, 0, 7);
        else turn(dials[1]!, 7, 0, 5);
      }
      for (const d of dials) {
        if (script) break;
        const before = Math.round(d.pos);
        if (d.back > 0 && (d.back -= dt) <= 0) { d.to = d.home; d.rate = 14; }
        if (!d.held && d.back <= 0) d.pos = room.calm ? d.to : chase(d.pos, d.to, d.rate, dt, 0.02);
        if (Math.round(d.pos) !== before) sound.click();
        if (d.held || !d.busy || d.back > 0 || d.pos !== d.to) continue;
        if (d.to === d.home) { d.busy = false; continue; }
        if ((d.wait -= dt) > 0) continue;
        judge(d);
        if (d.back <= 0) d.busy = false;
        if (!room.touched && demo === 2) tell(`2733 被 3 除得盡，彈回去。換你，轉到 ${goal}。`);
      }
      const { calm } = room, quiet = dials.every((d) => !d.busy);
      look.lit = calm ? Number(quiet) : chase(look.lit, quiet ? 1 : 0, 18, dt, 0.02);
      if (!dials.some((d) => d.back > 0)) look.no = Math.max(0, look.no - dt * 3.5);
      if (look.open > 0) look.open = Math.min(1, look.open + dt / 0.5);
      if (look.trial) { look.trial.k = Math.min(1, look.trial.k + dt * 4); }
      const fits = look.w < 700 ? Math.floor((look.w - 68) / gapFor(look.w)) - 1 : 8;
      look.slide = chase(look.slide, Math.max(0, look.path.length - (look.open ? 1 : 0) - fits), 8, dt, 0.01);
    },
    draw: (room) => drawLock(room.g, look),
  });

  load(false);
  tell('輪子可以上下拖，也可以點上下的數字。');
  room.loop.start();
  return { room, look, act, get n() { return n; }, get dials() { return dials; }, turn: (i: number, digit: number) => { if (grab(dials[i]!)) turn(dials[i]!, dials[i]!.home - mod(dials[i]!.home) + digit); } };
}
