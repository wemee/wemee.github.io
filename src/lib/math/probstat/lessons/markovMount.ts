/** 第 5 課的主圖：醉漢踩腳印。規則在 markov.ts，畫法在 markovArt.ts，這裡只有接線 */
import { clamp, createRng, damp, debug, ease, onDrag, reducedMotion, sound } from '@/lib/kit';
import { createPaper, num, onLight, quiz, reveal, sfx, type Pt } from '@/lib/math/paper';
import {
  ALL_RULES, POOP, bake, banana, contour, donut, islands, levelFor, patches, poop, step, strokes, within,
  type Box, type Patch, type Rules, type Step, type Terrain,
} from './markov';
import { drawMan, drawStride, headOf, stampPrint, type Man } from './markovArt';

/** 走到這裡他就睡著了 */
export const TOTAL = 8000;
/** 第一題：這麼多步以內要走到每一座山 */
export const SOON = 2000;
const SHORT = 0.15;
const LONG = 4.2;
const PHONE = 600;

interface Sheet {
  land: Terrain;
  /** 用線畫的圖，對答案就直接描線 */
  lines?: Pt[][];
  stride: number;
  start: Pt;
}
const SHEETS: Sheet[] = [
  { land: donut, stride: 0.7, start: [0.1, -0.5] },
  { land: islands, stride: 0.55, start: [0, 0] },
  { land: banana, stride: 0.6, start: [0, 1.2] },
  { land: poop, lines: POOP, stride: 0.5, start: [0, 1] },
];
const TITLES = ['第 1 張', '第 2 張', '第 3 張', '第 4 張'];

interface Print {
  at: Pt;
  heading: number;
  side: 1 | -1;
}

export function mountMarkov(): void {
  const rng = createRng();
  const test = quiz();
  const $ = <T extends HTMLElement>(id: string) => document.querySelector<T>(id)!;
  const [slowBtn, answerBtn, nextBtn, hideBtn, doneBtn, eraseBtn] = ['#slow', '#answer', '#next', '#hide', '#done', '#erase'].map((id) => $<HTMLButtonElement>(id));
  const ruleBtns = [...document.querySelectorAll<HTMLElement>('[data-rule]')];
  const pad = $('#pad');

  /* -------------------------------------------- 狀態 */

  let page = 0;
  let sheet = SHEETS[0];
  let rules: Rules = { ...ALL_RULES };
  let box: Box = { x: [-4, 4], y: [-4, 4] };
  let land: Terrain = sheet.land;
  let stride = sheet.stride;
  let home: Pt = sheet.start;
  let at: Pt = home;
  let prints: Print[] = [];
  let tries = 0;
  let back = 0;
  let clock = 0;
  let phase = 0;
  let pending: Step | null = null;
  let warm = false;
  let slow = false;
  let peek = false;
  let mode: 'walk' | 'asleep' | 'hiding' = 'walk';
  let held = false;
  /** 對答案：0 沒有，1 紅筆描完了 */
  let answer = 0;
  let asked = false;
  let rings: { line: Pt[]; bold: boolean }[] = [];
  let levels: [number, number] = [1, 1];
  let inside: [number, number] = [0, 0];
  let found: Patch[] = [];
  let drawn: Pt[][] = [];
  let fade = 1;
  let slide = 0;
  let quiet = 0;

  const man: Man = { foot: [0, 0], free: [0, 0], lift: 0, mood: 'walk', t: 0, scale: 1, face: 1 };
  /** 畫面上的他：走快的時候身體跟不上腳，慢慢滑過去 */
  let shown: Pt = at;
  let kick: Pt = [stride, 0];

  /* -------------------------------------------- 紙 */

  const layer = document.createElement('canvas');
  const ink = layer.getContext('2d')!;
  const old = document.createElement('canvas');
  let size = '';
  let left = 0;
  let shelf = 0;

  const paper = createPaper('#stage', {
    grid: 'dots',
    view: { x: [-3.95, 3.95], y: [-3.6, 3.75] },
    pad: { top: 20, right: 16, bottom: 100, left: 16 },
    label: '白紙上一個喝醉的人亂走，走過的地方留下鞋印，越踩越黑，慢慢浮出一張圖',
    draw,
  });
  const phone = () => paper.w < PHONE;
  /** 下緣放不下「一隻拉到底的鞋」加四顆按鈕，就疊成兩排 */
  const stacked = () => paper.w - left < 860;

  function layout(): void {
    const now = [paper.w, paper.h, paper.ox, paper.oy, paper.ux].join();
    if (now === size) return;
    size = now;
    // 紙邊筆記蓋住左邊多少，從置中的位置反推
    left = Math.max(2 * paper.ox - paper.w, 0);
    shelf = stacked() ? 130 : 86;
    if (paper.pad.bottom !== shelf + 14) {
      paper.pad = { ...paper.pad, bottom: shelf + 14 };
      return paper.refit();
    }
    const inset = 12;
    const [x0, y1] = paper.inv([left + inset, inset]);
    const [x1, y0] = paper.inv([paper.w - inset, paper.h - shelf - inset]);
    box = { x: [x0, x1], y: [y0, y1] };
    land = bake(sheet.land, box, 200);
    man.scale = phone() ? 0.68 : 1;
    layer.width = paper.canvas.width;
    layer.height = paper.canvas.height;
    replay();
    study();
    seat();
    at = keep(at);
    home = keep(home);
    pending = null;
  }

  const keep = ([x, y]: Pt): Pt => [clamp(x, ...box.x), clamp(y, ...box.y)];

  function press({ at: spot, heading, side }: Print): void {
    // 手機的紙小，鞋印不能等比例縮，不然只剩灰塵
    stampPrint(ink, paper.px(spot), heading, side, Math.max(paper.ux * 0.2, 11), phone() ? 0.15 : 0.17);
  }

  function replay(): void {
    const dpr = layer.width / Math.max(paper.w, 1);
    ink.setTransform(dpr, 0, 0, dpr, 0, 0);
    ink.clearRect(0, 0, paper.w, paper.h);
    prints.forEach(press);
  }

  /** 換了圖或紙的大小：重算答案的兩圈 */
  function study(): void {
    levels = [levelFor(land, box, 0.5), levelFor(land, box, 0.95)];
    rings = sheet.lines
      ? sheet.lines.map((line) => ({ line, bold: true }))
      : levels.flatMap((level, i) => contour(land, box, level).map((line) => ({ line, bold: i === 0 })));
    inside = [0, 0];
    for (const p of prints) tally(p.at);
    found = patches(land, box, prints.map((p) => p.at));
  }

  function tally(p: Pt): void {
    const h = land(...p);
    if (h >= levels[0]) inside[0]++;
    if (h >= levels[1]) inside[1]++;
  }

  /* -------------------------------------------- 走 */

  function restart(from: Pt = home): void {
    home = keep(from);
    at = home;
    shown = at;
    prints = [];
    inside = [0, 0];
    found = [];
    tries = back = 0;
    clock = phase = 0;
    pending = null;
    answer = 0;
    asked = false;
    quiet = 0;
    mode = 'walk';
    ink.clearRect(0, 0, paper.w, paper.h);
    label();
    if (reducedMotion() && !slow) run(TOTAL);
    paper.redraw();
  }

  function open(next: number, own?: Sheet): void {
    old.width = layer.width;
    old.height = layer.height;
    old.getContext('2d')!.drawImage(layer, 0, 0);
    page = next;
    sheet = own ?? SHEETS[next];
    stride = sheet.stride;
    land = bake(sheet.land, box, 200);
    restart(sheet.start);
    study();
    seat();
    sfx.flip();
    paper.tween(420, (k) => (slide = k < 1 ? k : 0), { ease: ease.inOutCubic });
  }

  /** 一秒幾步。前幾步慢到看得出他在幹嘛，然後越走越快 */
  function pace(): number {
    if (slow || peek) return 1.05;
    return warm ? Math.min(5 * Math.exp(1.9 * clock), 560) : Math.min(1.7 * Math.exp(Math.max(clock - 2.6, 0) * 1.35), 560);
  }

  const jitter = () => (rng.next() - 0.5) * 0.7;

  function finish(s: Step): void {
    tries++;
    const last = prints[prints.length - 1];
    if (s.moved) {
      const [a, b] = [paper.px(s.from), paper.px(s.to)];
      at = s.to;
      add({ at, heading: Math.atan2(b[1] - a[1], b[0] - a[0]), side: last?.side === 1 ? -1 : 1 });
    } else {
      back++;
      // 沒走成也要算一次，漏掉它，最後的比例就錯了
      if (rules.stamp) add({ at, heading: (last?.heading ?? -1.57) + jitter(), side: last?.side ?? 1 });
    }
    kick = [s.to[0] - s.from[0], s.to[1] - s.from[1]];
    foot(s.moved ? 0.5 : 0.3);
  }

  function add(p: Print): void {
    prints.push(p);
    press(p);
    tally(p.at);
    if (prints.length === SOON) judgeSoon();
    if (prints.length >= TOTAL) sleep();
  }

  /** 腳步聲：腳下越高，聲音越高，所以聽得到他爬上去 */
  function foot(loud: number): void {
    const top = levels[0] || 1;
    sound.tone({ freq: 150 + 330 * Math.min(land(...at) / top, 1.6), type: 'triangle', attack: 0.002, release: 0.06, gain: 0.1 * loud, id: 'foot', gap: 85 });
    sound.noise({ release: 0.03, gain: 0.05 * loud, filter: { type: 'lowpass', freq: 700 }, id: 'sole', gap: 85 });
  }

  function run(n: number): void {
    // 「沒走成不算」的時候 prints 不會長，用 tries 擋住
    const stop = tries + n * 6;
    for (let i = 0; i < n && mode === 'walk' && tries < stop; i++) {
      finish(pending ?? step(at, stride, land, box, rng.next, rules));
      pending = null;
    }
  }

  function sleep(): void {
    mode = 'asleep';
    quiet = 0;
    found = patches(land, box, prints.map((p) => p.at));
    sound.sweep(240, 90, 0.5, { gain: 0.12 });
    reveal('walked');
    judgeMissed();
    label();
  }

  paper.play((dt) => {
    man.t += dt;
    if (mode === 'walk' && !held && !shoe.held) {
      clock += dt;
      const rate = pace();
      phase += rate * dt;
      if (rate < 9) {
        pending ??= step(at, stride, land, box, rng.next, rules);
        if (phase >= 1) {
          finish(pending);
          pending = null;
          phase = 0;
        }
      } else {
        const n = Math.floor(phase);
        phase -= n;
        run(n);
      }
    }
    if (mode === 'asleep' && !paper.touched) {
      // 沒有人碰：自己對答案、自己換下一張
      quiet += dt;
      if (quiet > 1.6 && !asked) check();
      if (quiet > 7) open((page + 1) % SHEETS.length);
    }
    if (asked && mode === 'walk' && man.t % 0.4 < dt) found = patches(land, box, prints.map((p) => p.at));
    posture(dt);
  });

  /** 決定這一格的他站在哪、哪隻腳在空中 */
  function posture(dt: number): void {
    man.mood = held ? 'held' : mode === 'asleep' ? 'asleep' : mode === 'hiding' ? 'blind' : 'walk';
    const calm = pending && pace() < 9;
    let from = at;
    let to: Pt = at;
    man.lift = 0;
    if (shoe.held) {
      // 拉鞋子的時候，他的腿跟著一起被拉開
      to = [at[0] + stride, at[1]];
      shown = at;
      from = at;
      man.face = 1;
    } else if (calm && pending) {
      const k = phase;
      const s = pending;
      const go = ease.outCubic(clamp(k / 0.36, 0, 1));
      const end = ease.inOutCubic(clamp((k - 0.66) / 0.34, 0, 1));
      if (Math.abs(s.to[0] - s.from[0]) * paper.ux > 5) man.face = s.to[0] > s.from[0] ? 1 : -1;
      if (s.moved) {
        from = mix(s.from, s.to, k < 0.66 ? 0 : end);
        to = mix(s.from, s.to, go);
        man.lift = Math.sin(Math.PI * clamp(k / 0.36, 0, 1));
      } else {
        to = mix(s.from, s.to, go * (1 - end));
        man.lift = Math.sin(Math.PI * clamp(k / 0.36, 0, 1)) + Math.sin(Math.PI * end);
      }
      shown = from;
    } else if (mode === 'walk' && !held) {
      shown = [damp(shown[0], at[0], 9, dt), damp(shown[1], at[1], 9, dt)];
      const dx = at[0] - shown[0];
      if (Math.abs(dx) > 0.12) man.face = dx > 0 ? 1 : -1;
      const beat = Math.sin(man.t * 17);
      from = shown;
      const reach = Math.min(Math.hypot(...kick), 2.2) * 0.7;
      to = [shown[0] + man.face * Math.max(beat, 0) * Math.max(reach, 0.18), shown[1] + kick[1] * 0.25 * Math.max(beat, 0)];
      man.lift = Math.abs(beat);
    } else {
      from = to = shown = mode === 'hiding' ? home : at;
    }
    man.foot = paper.px(from);
    man.free = paper.px(to);
    if (Math.abs(man.free[0] - man.foot[0]) < 6 && mode !== 'asleep') man.free = [man.foot[0] + 9 * man.scale * man.face, man.foot[1] + 1];
    if (held) {
      man.free = [man.foot[0] + 11 * man.scale, man.foot[1] + 5 * man.scale + 5 * Math.sin(man.t * 13)];
      man.foot = [man.foot[0] - 3 * man.scale, man.foot[1] + 5 * Math.sin(man.t * 13 + 2)];
    } else tie.put(paper.inv(mode === 'asleep' ? [man.foot[0] + 40 * man.scale * man.face, man.foot[1] - 16 * man.scale] : headOf(man)));
  }

  const mix = (a: Pt, b: Pt, k: number): Pt => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

  /* -------------------------------------------- 抓點：他的領帶、右邊那隻鞋 */

  /** 頭到腳底，px */
  const tall = () => 107 * man.scale;

  const tie = paper.grip({
    at: home,
    label: '醉漢。拎起來可以放到紙上別的地方',
    step: 0.25,
    lock: ([x, y]) => [clamp(x, ...box.x), clamp(y, box.y[0], box.y[1] + tall() / paper.ux)],
    start: () => {
      if (mode === 'hiding') return;
      held = true;
      pending = null;
      if (mode === 'asleep') restart(at);
      sound.sweep(320, 620, 0.12, { gain: 0.12 });
    },
    move: (head) => {
      if (mode === 'hiding') return;
      const [x, y] = paper.px(head);
      at = shown = keep(paper.inv([x, y + tall()]));
      // 用方向鍵搬的時候沒有「拎起來」，一步就是一次放下
      if (!held) drop();
    },
    end: () => held && drop(),
    say: () => (mode === 'asleep' ? '睡著了' : `走了 ${prints.length} 步`),
    sound: false,
  });
  // 黃色的領帶就是「可以抓」的記號，不用再墊一個圓
  (tie.el.nextElementSibling as HTMLElement).style.display = 'none';

  function drop(): void {
    held = false;
    home = at;
    pending = null;
    phase = 0;
    // 放下來先慢慢走幾步，看得到他從那裡出發
    clock = warm ? 0 : clock;
    warm = true;
    sound.thud({ freq: 120, gain: 0.3 });
    if (land(...at) < levels[1] * 0.2) reveal('drop');
  }

  /** 左邊那隻鞋釘在這裡，px */
  const anchor = (): Pt => [left + (phone() ? 34 : 46), paper.h - shelf + (stacked() ? 30 : 34)];

  const shoe = paper.grip({
    at: [0, 0],
    label: '右腳的鞋。左右移動決定一步多大',
    step: 0.1,
    lock: ([x]) => {
      if (!size) return [0, 0];
      const [x0, y] = paper.inv(anchor());
      return [clamp(x, x0 + SHORT, x0 + LONG), y];
    },
    move: ([x]) => {
      stride = x - paper.inv(anchor())[0];
      paper.touch();
    },
    end: () => {
      warm = true;
      restart(home);
      reveal('stride');
    },
    say: () => `一步 ${num(stride, 1)} 格`,
  });

  /** 把鞋子擺回 stride 該在的地方 */
  function seat(): void {
    const [x, y] = paper.inv(anchor());
    shoe.put([x + stride, y]);
  }

  /* -------------------------------------------- 按鈕 */

  function label(): void {
    const hiding = mode === 'hiding';
    for (const b of [slowBtn, answerBtn, nextBtn, hideBtn]) b.hidden = hiding;
    doneBtn.hidden = eraseBtn.hidden = !hiding;
    pad.hidden = !hiding;
    shoe.show(!hiding);
    answerBtn.setAttribute('aria-pressed', String(asked));
    answerBtn.toggleAttribute('data-ready', mode === 'asleep' && !asked);
    slowBtn.setAttribute('aria-pressed', String(slow));
    ruleBtns.forEach((b) => b.setAttribute('aria-pressed', String(!rules[b.dataset.rule as keyof Rules])));
  }

  function check(): void {
    asked = !asked;
    if (asked) {
      found = patches(land, box, prints.map((p) => p.at));
      paper.tween(1100, (k) => {
        answer = k;
        if (k < 1) sfx.scratch(0.7);
      }, { ease: (k) => k });
      reveal('walked');
      judgeMissed();
    } else answer = 0;
    label();
    paper.redraw();
  }

  slowBtn.onclick = () => {
    paper.touch();
    slow = !slow;
    phase = 0;
    if (!slow) [warm, clock] = [true, 0];
    if (slow && mode === 'asleep') restart(home);
    label();
  };
  answerBtn.onclick = () => {
    paper.touch();
    check();
  };
  nextBtn.onclick = () => {
    paper.touch();
    warm = true;
    open(page < 0 ? 0 : (page + 1) % SHEETS.length);
  };

  ruleBtns.forEach((b) => {
    b.onclick = () => {
      const key = b.dataset.rule as keyof Rules;
      paper.touch();
      warm = true;
      rules = { ...rules, [key]: !rules[key] };
      if (!rules[key]) reveal(key);
      sfx.scratch(1);
      if (mode !== 'hiding') restart(sheet.start);
      label();
    };
  });

  /* -------------------------------------------- 換你藏 */

  hideBtn.onclick = () => {
    paper.touch();
    page = -1;
    drawn = [];
    fade = 1;
    prints = [];
    asked = false;
    answer = 0;
    ink.clearRect(0, 0, paper.w, paper.h);
    mode = 'hiding';
    pending = null;
    home = keep([box.x[1] - 0.6, box.y[0] + 0.15]);
    at = home;
    man.face = -1;
    sfx.flip();
    label();
    pen.show(true);
    paper.redraw();
  };
  eraseBtn.onclick = () => {
    drawn = [];
    paper.redraw();
  };
  doneBtn.onclick = async () => {
    const lines = drawn.filter((l) => l.length > 1);
    const long = lines.reduce((sum, l) => sum + l.slice(1).reduce((d, p, i) => d + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0), 0);
    if (long < 1.2) return test.say('先畫點東西再藏');
    test.say('');
    pen.show(false);
    pad.hidden = doneBtn.hidden = eraseBtn.hidden = true;
    await paper.tween(700, (k) => (fade = 1 - k));
    warm = true;
    const start = lines[0][0];
    open(-1, { land: strokes(lines, 0.17), lines, stride: 0.5, start: [start[0] + 0.4, start[1] + 0.4] });
  };

  onDrag(pad, {
    point: (e) => {
      const r = paper.canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    },
    start: (p) => {
      drawn.push([keep(paper.inv([p.x, p.y]))]);
      sfx.tap();
    },
    move: (p) => {
      const line = drawn[drawn.length - 1];
      const to = keep(paper.inv([p.x, p.y]));
      const [x, y] = line[line.length - 1];
      if (Math.hypot(to[0] - x, to[1] - y) < 0.06) return;
      line.push(to);
      sfx.scratch(0.6);
      paper.redraw();
    },
  });

  // 沒有滑鼠也能畫：方向鍵走筆，空白鍵提筆、下筆
  let down = true;
  const pen = paper.grip({
    at: [0, 0],
    label: '鉛筆。方向鍵畫線，空白鍵提筆或下筆',
    step: 0.15,
    lock: (p) => (size ? keep(p) : p),
    move: (to) => {
      if (mode !== 'hiding' || !down) return;
      if (!drawn.length) drawn.push([to]);
      drawn[drawn.length - 1].push(to);
    },
    say: () => (down ? '下筆' : '提筆'),
    sound: false,
  });
  pen.show(false);
  // 用滑鼠畫的人看不到它，免得以為那顆黃點有什麼用
  const nib = pen.el.nextElementSibling as HTMLElement;
  nib.style.display = 'none';
  pen.el.addEventListener('focus', () => (nib.style.display = pen.el.matches(':focus-visible') ? 'block' : 'none'));
  pen.el.addEventListener('blur', () => (nib.style.display = 'none'));
  pen.el.addEventListener('keydown', (e) => {
    if (e.key !== ' ') return;
    e.preventDefault();
    down = !down;
    if (down) drawn.push([pen.at]);
    paper.redraw();
  });

  /* -------------------------------------------- 批改 */

  const whole = () => rules.gamble && rules.stamp;

  function judgeSoon(): void {
    if (page !== 1 || !paper.touched || !whole()) return;
    const now = patches(land, box, prints.map((p) => p.at));
    if (now.every((p) => p.walked >= p.real / 2)) test.check(0);
    else if (now.some((p) => p.walked < 0.02)) test.say('兩千步了。你確定這張紙上只有這一塊嗎？');
    else test.say('另一塊有踩到，可是踩得太少，再快一點');
  }

  function judgeMissed(): void {
    if (page !== -1 || !paper.touched || !whole() || prints.length < SOON) return;
    const lost = found.find((p) => p.real >= 0.2 && p.walked < p.real / 10);
    if (lost && stride < 0.4) test.say('腳步縮成這樣不算。0.4 格以上，正常走');
    else if (lost) test.check(1);
    else if (mode === 'asleep') test.say(found.length > 1 ? '他都找到了。藏得再開一點' : '全連在一起，他走得到。分成兩堆試試');
  }

  /* -------------------------------------------- 慢慢走的時候，公式和規則跟著亮 */

  onLight((part) => {
    const want = part === 'new' || part === 'old' || part === 'alpha';
    if (want === peek) return;
    peek = want;
    phase = 0;
    if (!peek) [warm, clock] = [true, 0];
    if (peek && mode === 'asleep') restart(home);
  });

  let lit = -1;
  function lightRule(i: number): void {
    if (i === lit) return;
    lit = i;
    document.querySelectorAll('.rules li').forEach((li, k) => li.toggleAttribute('data-now', k === i));
  }

  /** 他現在在想什麼 */
  function thought(s: Step, k: number): string {
    if (k < 0.3) return '';
    if (!within(s.to, box)) return '沒有紙了';
    if (s.ratio >= 1) return '那邊高，走';
    if (!rules.gamble) return '比較低，不要';
    const tenth = Math.round(s.ratio * 10);
    const how = tenth >= 10 ? '差不多高' : tenth >= 1 ? `只有${'零一二三四五六七八九'[tenth]}成高` : '低超多';
    if (k < 0.58) return `${how}，賭`;
    return s.moved ? `${how}，賭贏了，走` : `${how}，賭輸了，回來`;
  }

  /* -------------------------------------------- 畫 */

  function draw(p: typeof paper): void {
    layout();
    const { g } = p;
    if (slide > 0) {
      g.globalAlpha = 1 - slide;
      g.drawImage(old, slide * p.w * 0.5, 0, p.w, p.h);
      g.globalAlpha = 1;
    } else g.drawImage(layer, 0, 0, p.w, p.h);

    if (mode === 'hiding') drawn.forEach((line, i) => line.length > 1 && p.curve(line, { pen: 'pencil', width: 4, seed: 40 + i, alpha: fade }));
    if (answer > 0) drawAnswer(p);

    // 下面那一條：鞋子和按鈕放的地方
    p.ink([[left, p.h - shelf], [p.w, p.h - shelf]], { pen: 'print', seed: 9, width: 2 });
    if (mode !== 'hiding') {
      const [x, y] = anchor();
      drawStride(g, [x, y], [x + stride * p.ux, y], stacked() ? 31 : 36, shoe.held);
      const word = shoe.held ? `一步 ${num(stride, 1)} 格` : paper.touched ? '一步' : '拉開看看';
      p.text(word, p.inv([x + stride * p.ux + 26, y]), { pen: shoe.held ? 'ink' : 'pencil', size: 18, halo: false });
    }

    const calm = mode === 'walk' && pending && pace() < 9 && !held && !shoe.held;
    if (calm && pending) aim(p, pending, phase);
    else lightRule(-1);

    drawMan(g, man);
    if (calm && pending) {
      const [x, y] = headOf(man);
      const say = thought(pending, phase);
      if (say) balloon(p, say, x, y - 46 * man.scale);
    }
    if (held) balloon(p, '欸欸欸', headOf(man)[0], headOf(man)[1] - 46 * man.scale);
    if (mode === 'asleep') {
      const [x, y] = [man.foot[0] + 66 * man.scale * man.face, man.foot[1] - 40 * man.scale];
      for (const i of [0, 1, 2]) {
        const k = (man.t * 0.45 + i / 3) % 1;
        p.text('z', p.inv([x + 26 * k * man.face, y - 46 * k]), { size: 14 + 14 * k, alpha: Math.sin(Math.PI * k), align: 'center' });
      }
    }
    // 字最後才寫：圖藏在左上角的時候，步數不能被腳印和人蓋掉；他也常常睡在答案上
    header(p);
    if (answer >= 1 && prints.length) words(p);
    // 不管停在哪一格，鞋子都釘在紙的下緣
    if (!shoe.held && mode !== 'hiding') seatQuiet();
  }

  let seated = '';
  function seatQuiet(): void {
    const key = size + stride;
    if (key === seated) return;
    seated = key;
    seat();
  }

  function balloon(p: typeof paper, text: string, x: number, y: number): void {
    const s = phone() ? 17 : 21;
    const half = (text.length * s) / 2;
    p.text(text, p.inv([clamp(x, left + half + 12, p.w - half - 12), Math.max(y, 22)]), { size: s, align: 'center' });
  }

  /** 站著的腳、伸出去的腳各畫一圈，公式亮起來時就是這兩圈 */
  function aim(p: typeof paper, s: Step, k: number): void {
    const [a, b] = [p.px(s.from), p.px(s.to)];
    const ring = ([x, y]: Pt, r: number): Pt[] => Array.from({ length: 19 }, (_, i) => [x + Math.cos((i / 18) * 6.283) * r, y + Math.sin((i / 18) * 6.283) * r * 0.55]);
    const r = 22 * man.scale;
    p.ink(ring(a, r), { part: 'old', pen: 'pencil', width: 1.6, seed: 61 });
    if (k > 0.2) {
      p.ink(ring(b, r), { part: 'new', pen: s.ratio >= 1 ? 'ink' : 'red', width: 1.8, seed: 62 });
      p.ink([a, b], { part: 'alpha', pen: 'pencil', width: 1.4, dash: [6, 6], seed: 63 });
    }
    lightRule(k < 0.36 ? 0 : s.ratio >= 1 ? 1 : k < 0.64 || s.moved ? 2 : 3);
  }

  function header(p: typeof paper): void {
    const x = left + (phone() ? 12 : 26);
    if (mode === 'hiding') {
      p.text(drawn.length ? '分成幾堆，他就慘了' : '畫什麼都行，他不會偷看', p.inv([x, phone() ? 26 : 36]), { size: phone() ? 20 : 24 });
      return;
    }
    const big = phone() ? 24 : 32;
    p.text(page < 0 ? '你藏的' : TITLES[page], p.inv([x, phone() ? 18 : 28]), { pen: 'pencil', size: phone() ? 16 : 18 });
    p.text(`${prints.length.toLocaleString('en-US')} 步`, p.inv([x, phone() ? 42 : 60]), { size: big });
    if (tries > 60) p.text(`${Math.round((back / tries) * 100)}% 被退回來`, p.inv([x, phone() ? 64 : 88]), { pen: 'pencil', size: phone() ? 15 : 18 });
  }

  /** 這一塊的圈從多高到多低，px */
  function extent(f: Patch): [number, number] {
    const near = (q: Pt) => found.reduce((best, o) => (Math.hypot(o.at[0] - q[0], o.at[1] - q[1]) < Math.hypot(best.at[0] - q[0], best.at[1] - q[1]) ? o : best));
    const ys = rings.filter(({ line }) => near(line[line.length >> 1]) === f).flatMap(({ line }) => line.map((q) => paper.px(q)[1]));
    return ys.length ? [Math.min(...ys), Math.max(...ys)] : [paper.px(f.at)[1], paper.px(f.at)[1]];
  }

  function drawAnswer(p: typeof paper): void {
    const total = rings.reduce((n, r) => n + r.line.length, 0);
    let budget = answer * total;
    rings.forEach(({ line, bold }, i) => {
      if (budget > 2) p.curve(line.slice(0, Math.ceil(budget)), { pen: 'red', width: bold ? 3.6 : 2, seed: 70 + i });
      budget -= line.length;
    });
  }

  function words(p: typeof paper): void {
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const size = phone() ? 16 : 20;
    const labelled = sheet.lines ? found.filter((f) => f.real >= 0.2 && f.walked < f.real * 0.1) : found.length > 1 ? found : [];
    if (labelled.length) {
      for (const f of labelled) {
        const lost = f.walked < f.real * 0.1;
        const [top, end] = extent(f);
        // 寫在圈的下面；下面沒有紙了就寫上面
        const y = end + size * 2.6 + 12 < p.h - shelf ? end + size + 2 : top - size * 2 - 8;
        const x = clamp(p.px(f.at)[0], left + 72, p.w - 72);
        p.text(lost ? '這裡沒走到' : `走出 ${pct(f.walked)}`, p.inv([x, y]), { pen: 'red', size: size + 3, align: 'center' });
        p.text(`該有 ${pct(f.real)}`, p.inv([x, y + size + 8]), { pen: 'red', size, align: 'center' });
      }
      return;
    }
    const lines = sheet.lines
      ? ['紅筆描的，是本來藏的圖', '']
      : ['粗線裡該有 50%', `走出來 ${pct(inside[0] / prints.length)}`];
    const x = p.w - (phone() ? 12 : 72);
    const y = p.h - shelf - (phone() ? 46 : 66);
    lines.forEach((l, i) => p.text(l, p.inv([x, y + i * (size + 9)]), { pen: 'red', size: i ? size + 3 : size, align: 'right' }));
  }

  label();
  study();
  restart(home);
  debug({ jump: (n = TOTAL) => run(n), state: () => ({ page, stride, n: prints.length, back, tries, mode, found, at, asked }), goal: (i: number) => test.check(i) });
}
