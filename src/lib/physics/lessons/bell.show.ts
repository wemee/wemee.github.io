/** 貝爾那一課的現場：亮燈、作答、記分、槌子落下、砝碼衝上去。規則與機率都在 bell.ts。 */
import { button, toggle } from '@/lib/physics/bench/controls';
import { writeNumber } from '@/lib/physics/bench/numeral';
import { createRng } from '@/lib/kit/rng';
import { debug } from '@/lib/kit/debug';
import { onDrag } from '@/lib/kit/input';
import { reducedMotion } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { bringIntoView } from './in-view';
import { allSheets, BEST, chances, Exam, grade, mean, QUANTUM_LIMIT, SHEET_LIMIT, toS, type Angles, type Round, type Say, type Sheet } from './bell';
import { BELL_AT, blankWords, pct, photonWords } from './bell.words';

const SIDES = ['a', 'b'] as const;
const NAMES = { a: '甲', b: '乙' };
const LAMPS = ['藍', '紅'];
const QUESTION = ['都藍', '甲藍乙紅', '甲紅乙藍', '都紅'];

/**
 * 考試的節奏：前三題慢慢來，看得懂在幹嘛；之後愈考愈快。
 * 回傳考完第 n 題之前，這一題要花幾秒。
 */
export function pace(n: number, slow: boolean): number {
  if (n < 3) return slow ? [0.75, 0.5, 0.34][n] : 0.13;
  return 1 / Math.min(280, (slow ? 14 : 45) * Math.exp((n - 3) / 55));
}

type Mode = 'sheet' | 'photon';

export function mountBell(hall: HTMLElement) {
  const rng = createRng();
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(`bl-${id}`) as T;
  const all = <T extends HTMLElement = HTMLElement>(q: string, from: HTMLElement = hall) => [...from.querySelectorAll<T>(q)];
  const booths = SIDES.map((side) => {
    const el = hall.querySelector<HTMLElement>(`[data-booth=${side}]`)!;
    return {
      side, el,
      dome: el.querySelector<HTMLElement>('[data-dome]')!,
      bulbs: all('[data-say]', el),
      cells: all<HTMLButtonElement>('[data-cell]', el),
      discs: all('[data-disc]', el),
      circles: el.querySelector<HTMLElement>('[data-circles]')!,
    };
  });
  const cards = all('[data-q]').map((el) => ({ el, fill: el.querySelector<HTMLElement>('[data-fill]')!, got: el.querySelector<HTMLElement>('[data-got]')! }));
  const photons = all('[data-photon]');
  const puck = $('puck');
  const flag = $('flag');
  const bell = $('bell');
  const mallet = $('mallet');
  const told = $('told');
  const digits = [...$('nixie').querySelectorAll('span')];
  const track = puck.parentElement!;

  const sheet: Sheet = { a: [null, null], b: [null, null] };
  const angles: Angles = { a: [...BEST.a], b: [...BEST.b] };
  let mode: Mode = 'sheet';
  let exam: Exam | null = null;
  let tries = 0;
  let photonTries = 0;
  let photonRang = false;
  let broken = -1;
  let rang = false;

  /**
   * 台上正在演哪一齣：沒人來時自己亂猜、考一場、十六種全試。一次只有一齣，
   * 換下一齣一律走 change()，哪些鍵鎖著也只在那裡決定。
   */
  let playing: 'guess' | 'exam' | 'all' | null = null;
  /** 十六種全試借用了便條紙，這是要還給人家的那一張 */
  let mine: Sheet | null = null;
  /** 看過十六種全試了 */
  let seen = false;
  /** 過幾秒要做的事。跟砝碼同一個鐘：離開畫面一起停，換下一齣就一起作廢 */
  let due: { left: number; run(): void }[] = [];
  const later = (left: number, run: () => void) => void due.push({ left, run });

  /* ---------------- 小零件 ---------------- */

  const say = (text: string) => {
    told.textContent = text;
    if (!reducedMotion()) told.animate([{ clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(-3px 0 -2px 0)' }], { duration: 380, easing: 'steps(8)' });
    // 話長了，紙會變長：正在看機器的人跟著捲，捲下去讀銘牌的不要拉回來
    if (hall.getBoundingClientRect().top >= 0) bringIntoView(hall, told);
  };
  const nixie = (rate: number | null) => {
    const text = rate === null ? '···' : (rate * 100).toFixed(1).replace('.', '').padStart(3, ' ').slice(-3);
    digits.forEach((d, i) => { if (d.textContent !== text[i]) d.textContent = text[i]; });
    $('nixie').setAttribute('aria-label', rate === null ? '答對幾成' : `答對 ${pct(rate)}`);
  };
  const lampOn = (i: number, lamp: number | null) => {
    const { dome, discs } = booths[i];
    if (lamp === null) delete dome.dataset.lit;
    else dome.dataset.lit = String(lamp);
    discs.forEach((d, n) => d.toggleAttribute('data-on', mode === 'photon' && lamp === n));
  };
  const speak = (i: number, says: Say | null) => booths[i].bulbs.forEach((b, n) => b.toggleAttribute('data-lit', says === n));
  const asking = (q: number | null) => cards.forEach((c, i) => c.el.toggleAttribute('data-on', i === q));
  const quiet = () => {
    [0, 1].forEach((i) => { lampOn(i, null); speak(i, null); });
    asking(null);
    photons.forEach((p) => (p.style.opacity = '0'));
  };
  const showRates = (e: Exam | null) => {
    cards.forEach(({ el, fill, got }, i) => {
      const rate = e?.rates[i] ?? null;
      fill.style.transform = `scaleX(${rate ?? 0})`;
      got.textContent = rate === null ? '—' : pct(rate, 0);
      el.toggleAttribute('data-bad', rate !== null && rate < 0.5);
    });
    booths.forEach(({ circles }, i) => (circles.textContent = e?.done ? pct(e.circles[i] / e.done, 0) : '—'));
  };

  /* ---------------- 砝碼 ---------------- */

  /** 0～1 是塔底到鈴 */
  let height = 0;
  let shoot: { peak: number; rate: number; t: number; up: number; hit: boolean; quick: boolean; after?: () => void } | null = null;
  let fall = 0;
  const lift = () => {
    const room = track.clientHeight - puck.offsetHeight;
    puck.style.transform = `translateY(${-height * room}px)`;
  };
  const plant = (rate: number | null) => {
    flag.style.opacity = rate === null ? '0' : '1';
    if (rate !== null) flag.style.bottom = `${Math.min(1, rate / BELL_AT) * (track.clientHeight - puck.offsetHeight) + puck.offsetHeight / 2}px`;
  };
  const ring = () => {
    sound.tone({ id: 'dong', freq: 523, release: 3.4, gain: 0.3 });
    sound.tone({ id: 'dong2', freq: 523 * 2.0, release: 2.4, gain: 0.16 });
    sound.tone({ id: 'dong3', freq: 523 * 2.98, release: 1.5, gain: 0.12 });
    sound.tone({ id: 'dong4', freq: 523 * 5.42, release: 0.6, gain: 0.08 });
    sound.noise({ id: 'dong5', release: 0.05, gain: 0.3, filter: { freq: 5200 } });
    if (reducedMotion()) return;
    // 兩邊的燈一起亂閃
    for (let i = 0; i <= 9; i++) later(i * 0.105, () => [0, 1].forEach((side) => lampOn(side, i === 9 ? null : (i + side) % 2)));
    bell.querySelector('svg')!.animate(
      [0, -13, 10, -7, 4.5, -2, 0].map((deg) => ({ transform: `rotate(${deg}deg)` })),
      { duration: 1500, easing: 'ease-out' },
    );
    bell.querySelector('.rays')!.animate(
      [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1)', offset: 0.14 }, { opacity: 0.9, transform: 'scale(.94)', offset: 0.4 }, { opacity: 1, transform: 'scale(1)', offset: 0.55 }, { opacity: 0, transform: 'scale(1.15)' }],
      { duration: 1500, easing: 'ease-out' },
    );
  };
  const launch = (rate: number, quick: boolean, after?: () => void) => {
    const peak = Math.min(1, rate / BELL_AT);
    shoot = { peak, rate, t: 0, up: quick ? 0.1 : 0.34 + 0.34 * peak, hit: false, quick, after };
    if (quick || playing === 'guess') return;
    sound.thud({ freq: 110, gain: 0.8, release: 0.2 });
    sound.sweep(180, 180 + 900 * peak, shoot.up, { type: 'triangle', gain: 0.13, delay: 0.02 });
  };
  const fly = (dt: number) => {
    if (!shoot) {
      if (height > 0) {
        fall += dt * 5.4;
        height -= fall * dt;
        if (height <= 0) {
          height = 0;
          if (fall > 0.9 && playing !== 'guess') sound.thud({ id: 'land', freq: 80, gain: Math.min(0.4, fall * 0.12), release: 0.12 });
          // 落地彈一下
          fall = fall > 1.6 ? -fall * 0.24 : 0;
          if (fall < 0) height = 0.001;
        }
      }
      return lift();
    }
    const s = shoot;
    s.t += dt;
    // 撞鈴的那一下還帶著速度，其他的剛好在頂點停住
    const rings = s.rate >= BELL_AT;
    const x = Math.min(1, s.t / s.up);
    height = s.peak * (rings ? 1 - (1 - x * 0.72) ** 2 : 1 - (1 - x) ** 2) / (rings ? 1 - 0.28 ** 2 : 1);
    if (!s.quick) nixie(x < 1 ? (height * BELL_AT) : s.rate);
    if (x >= 1 && !s.hit) {
      s.hit = true;
      if (rings) { ring(); rang = true; }
      else if (s.quick) sound.pluck(s.rate > 0.5 ? 'B4' : 'E3', { id: `all${s.rate}`, gap: 0, gain: 0.32, release: 0.5 });
      else if (playing !== 'guess') sound.click({ freq: 640, gain: 0.3 });
      if (!s.quick) plant(s.rate);
    }
    if (s.t > s.up + (s.quick ? 0.05 : rings ? 0.1 : 0.16)) {
      shoot = null;
      fall = rings ? 1.4 : 0;
      s.after?.();
    }
    lift();
  };

  /* ---------------- 考一場 ---------------- */

  let wait = 0;
  let slow = true;
  let card: Round | null = null;
  let part = 0;
  let stage: 'exam' | 'hush' | 'none' = 'none';
  let swing: Animation | undefined;

  /** 不管台上演到哪裡，全部收乾淨，再換下一齣 */
  const change = (next: typeof playing) => {
    delete hall.dataset.idle;
    due = [];
    swing?.cancel();
    stage = 'none';
    shoot = exam = card = null;
    if (mine) write(mine);
    mine = null;
    quiet();
    showRates(null);
    nixie(null);
    plant(null);
    lock(next);
  };
  const lock = (next: typeof playing) => {
    playing = next;
    const busy = next === 'exam' || next === 'all';
    go.disabled = best.disabled = busy;
    // 考到一半按「十六種全試」是可以的：那一場不算，直接換它上場
    everything.disabled = next === 'all';
    booths.forEach(({ cells }) => cells.forEach((cell) => (cell.disabled = busy)));
    hall.toggleAttribute('data-busy', busy);
  };

  const start = (each = 100, showSlow = false) => {
    exam = new Exam(mode === 'photon' ? { kind: 'photon', angles: { a: [...angles.a], b: [...angles.b] } } : { kind: 'sheet', sheet: copy(sheet) }, rng, each);
    slow = showSlow;
    card = null;
    part = 0;
    stage = 'exam';
    nixie(null);
    showRates(null);
  };
  const show = (r: Round) => {
    lampOn(0, r.a); lampOn(1, r.b);
    speak(0, r.says[0]); speak(1, r.says[1]);
    asking(r.q);
    tick(r);
  };
  const tick = (r: Round) => {
    if (playing === 'guess') return;
    sound.click({ id: 'say', gap: 42, freq: r.win ? 1700 : 620, gain: 0.13, pan: exam!.done % 2 ? -0.6 : 0.6 });
  };

  const update = (dt: number) => {
    const now = due.filter((d) => (d.left -= dt) <= 0);
    due = due.filter((d) => d.left > 0);
    now.forEach((d) => d.run());
    fly(dt);
    if (stage === 'hush') {
      wait -= dt;
      if (wait <= 0) strike();
      return;
    }
    if (stage !== 'exam' || !exam) return;
    part += dt;
    if (!card) card = exam.next();
    let need = pace(exam.done - 1, slow);
    if (need > 0.12) {
      // 慢的時候一步一步演：光子出發、燈亮、作答、對答案
      const x = part / need;
      if (mode === 'photon') photons.forEach((p, i) => {
        p.style.opacity = x < 0.36 ? '1' : '0';
        p.style.transform = `translateX(${(i ? 1 : -1) * (x / 0.36) * (p.parentElement!.clientWidth / 2)}px)`;
      });
      const on = x > 0.36;
      lampOn(0, on ? card.a : null); lampOn(1, on ? card.b : null);
      const told = x > 0.6;
      speak(0, told ? card.says[0] : null); speak(1, told ? card.says[1] : null);
      if (told && part - dt <= need * 0.6) { asking(card.q); tick(card); showRates(exam); }
      if (!told) asking(null);
      if (part >= need) { part = 0; card = exam.over ? null : exam.next(); if (!card) finish(); }
      return;
    }
    while (part >= need && stage === 'exam') {
      part -= need;
      if (exam.over) return finish();
      card = exam.next();
      need = pace(exam.done - 1, slow);
    }
    if (mode === 'photon') photons.forEach((p, i) => {
      p.style.opacity = '1';
      p.style.transform = `translateX(${(i ? 1 : -1) * rng.next() * (p.parentElement!.clientWidth / 2)}px)`;
    });
    show(card);
    showRates(exam);
  };
  const finish = () => {
    showRates(exam);
    quiet();
    stage = 'hush';
    wait = 0.42;
    if (reducedMotion()) return;
    swing = mallet.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(74deg)', offset: 0.66, easing: 'cubic-bezier(.7,0,1,.6)' }, { transform: 'rotate(0deg)', offset: 0.86 }, { transform: 'rotate(5deg)', offset: 0.93 }, { transform: 'rotate(0deg)' }],
      { duration: 480, delay: Math.max(0, wait * 1000 - 413) },
    );
  };
  const strike = () => {
    stage = 'none';
    const e = exam!;
    launch(e.rate, false, () => {
      if (playing === 'guess') return later(1.5, attract);
      lock(null);
      verdict(e);
    });
  };

  const attract = () => {
    lock('guess');
    start(10);
  };

  /* ---------------- 說話 ---------------- */

  const verdict = (e: Exam) => {
    $('s').textContent = `S = ${toS(e.rate).toFixed(2)}（答對 ${pct(e.rate)}${e.rate > QUANTUM_LIMIT ? '，多出來的是手氣' : ''}）`;
    if (e.player.kind !== 'sheet') {
      photonTries++;
      say(photonWords(e.rate, e.rates, mean(chances(e.player.angles)), !photonRang));
      photonRang ||= e.rate >= BELL_AT;
      return;
    }
    tries++;
    const used = e.player.sheet;
    const blank = [...used.a, ...used.b].filter((v) => v === null).length;
    if (blank) return say(blankWords(e.rate, blank));
    const marks = grade(used);
    const wrong = marks.indexOf(false);
    if (marks.filter(Boolean).length === 1) {
      broken = -1;
      return say('兩成五，錯三題。把其中一邊的圈叉全部對調，就會變成七成五。');
    }
    const line = broken < 0 ? `七成五，差一口氣。「${QUESTION[wrong]}」那題整題全錯${seen ? '。' : '，補補看？'}`
      : broken === wrong ? `又是七成五，「${QUESTION[wrong]}」還是全錯。`
        : `「${QUESTION[broken]}」補好了，換「${QUESTION[wrong]}」整題全錯。又是七成五。`;
    broken = wrong;
    say(line + (seen ? '小抄就到這裡了，換一對光子。' : tries >= 3 ? '不信的話，十六種全試給你看。' : ''));
    everything.lit = tries >= 3 && !seen;
  };

  /* ---------------- 十六種全試 ---------------- */

  const copy = ({ a, b }: Sheet): Sheet => ({ a: [...a], b: [...b] });
  const runAll = () => {
    change('all');
    bringIntoView(hall, told);
    mine = copy(sheet);
    everything.lit = false;
    say('你那張先收好。十六種寫法，一張一張敲。');
    const pips = all('[data-pips]');
    pips.forEach((p) => p.replaceChildren());
    const list = allSheets();
    const one = (n: number) => {
      if (n === list.length) {
        change(null);
        seen = true;
        $('keys').dataset.hint = '';
        nixie(SHEET_LIMIT);
        say('八張七成五、八張兩成五，沒有第三種，鈴一次都沒響。每個圈叉都被兩題共用，補了這題就破那題。要敲到鈴，得把小抄收走。');
        return;
      }
      write(list[n]);
      const e = new Exam({ kind: 'sheet', sheet: list[n] }, rng, 1).finish();
      showRates(e);
      nixie(e.rate);
      launch(e.rate, true, () => {
        pips.find((p) => p.dataset.pips === String(e.rate * 100))!.append(document.createElement('i'));
        later(0.13, () => one(n + 1));
      });
    };
    one(0);
  };

  /* ---------------- 手 ---------------- */

  const write = (next: Sheet) => {
    SIDES.forEach((side, s) => [0, 1].forEach((lamp) => {
      const v = (sheet[side][lamp] = next[side][lamp]);
      const el = booths[s].cells[lamp];
      if (v === null) delete el.dataset.v;
      else el.dataset.v = String(v);
      el.setAttribute('aria-label', `${NAMES[side]}看到${LAMPS[lamp]}燈時：${v === null ? '還沒寫' : v ? '叉' : '圈'}`);
    }));
  };
  booths.forEach(({ side, cells }) => cells.forEach((cell, lamp) => cell.addEventListener('click', () => {
    if ('idle' in hall.dataset) change(null);
    const now = sheet[side][lamp];
    write({ ...sheet, [side]: sheet[side].map((v, i) => (i === lamp ? (now === null ? 0 : 1 - now) : v)) as [Say | null, Say | null] });
    sound.noise({ id: 'pencil', release: 0.13, gain: 0.16, filter: { type: 'bandpass', freq: 2600 + (now ? 500 : 0), q: 1.4 } });
  })));

  const go = button('bl-go', () => {
    change('exam');
    bringIntoView(hall, told);
    say('四種題目，各一百題。');
    start(100, mode === 'photon' ? photonTries === 0 : tries === 0);
  });
  const everything = button('bl-all', runAll);
  const best = button('bl-best', () => {
    turn({ a: [...BEST.a], b: [...BEST.b] });
  });
  const swap = toggle('bl-mode', (on) => {
    change(null);
    delete $('keys').dataset.hint;
    mode = on ? 'photon' : 'sheet';
    hall.dataset.mode = mode;
    sound.noise({ release: 0.35, gain: 0.22, filter: { type: 'bandpass', freq: on ? 900 : 2200, to: on ? 3000 : 700, q: 0.8 } });
    bringIntoView(hall, told);
    say(on ? '兩邊什麼都沒寫。底下那盒會丟出一對光子，一邊一顆。再考一次。'
      : [...sheet.a, ...sheet.b].every((v) => v === null) ? '小抄發回去了，還是空的。點一下問號，幫他們寫。'
        : '小抄發回去了，上面是你剛剛寫的。');
  });

  const calc = () => writeNumber($('calc'), pct(mean(chances(angles))));
  const turn = (next: Angles) => {
    booths.forEach(({ side, discs }) => discs.forEach((disc, lamp) => {
      const deg = (angles[side][lamp] = next[side][lamp]);
      disc.style.setProperty('--deg', `${deg}deg`);
      disc.setAttribute('aria-valuenow', String(deg));
      disc.setAttribute('aria-valuetext', `${deg} 度`);
      disc.parentElement!.querySelector('[data-deg]')!.textContent = `${deg}°`;
    }));
    calc();
  };
  /** 偏振片轉 180 度就是同一片，所以刻度收在 −90～90 */
  const wrap = (deg: number) => ((((deg + 90) % 180) + 180) % 180) - 90;
  const STEP = 2.5;
  booths.forEach(({ side, discs }) => discs.forEach((disc, lamp) => {
    let raw = 0;
    let angle = 0;
    const set = (deg: number) => {
      // 一根手指還抓著圓盤、另一根按了開考：考試中不能動，評語講的才是眼前這幾個角度
      if (playing) return;
      const snapped = wrap(Math.round(deg / STEP) * STEP);
      if (snapped === angles[side][lamp]) return;
      sound.click({ id: 'disc', gap: 18, freq: 2100 + Math.abs(snapped) * 6, gain: 0.08 });
      turn({ ...angles, [side]: angles[side].map((v, i) => (i === lamp ? snapped : v)) as [number, number] });
    };
    const at = (p: { x: number; y: number }) => (Math.atan2(p.y - disc.offsetHeight / 2, p.x - disc.offsetWidth / 2) * 180) / Math.PI;
    onDrag(disc, {
      start(p) {
        raw = angles[side][lamp];
        angle = at(p);
      },
      move(p) {
        const now = at(p);
        raw += ((now - angle + 540) % 360) - 180;
        angle = now;
        set(raw);
      },
    });
    disc.addEventListener('keydown', (event) => {
      const by = { ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP, PageUp: 22.5, PageDown: -22.5 }[event.key];
      if (!by) return;
      event.preventDefault();
      set(angles[side][lamp] + by);
    });
  }));

  calc();
  lift();
  new ResizeObserver(() => { lift(); }).observe(track);
  const loop = createLoop({ element: hall, update });
  loop.start();
  if (!reducedMotion()) attract();
  debug({ loop, sheet, angles, write, turn, swap, go: go.el, state: () => ({ mode, playing, stage, tries, photonTries, rang, rate: exam?.rate, rates: exam?.rates }) });
}
