/** 尺：兩頭都踩到燈就得一分。拉長拉短、推著走、一口氣跑完整條路，再換成梳子 */
import { clamp, createShake, damp, lerp, sound } from '@/lib/kit';
import { caseOf } from '@/data/unsolved';
import { lampTone } from '../night';
import { END, isPrime } from '../numbers';
import type { MakePlay } from '../play';
import { heightOf, lengthAt, paint, paintComb, plan, teethAt, wide } from './draw';
import { COMB_END, FULL, MAX, TEETH, TOTAL, count, hit, lit, tooth, verdict } from './measure';

/** 尺最多離開原位這麼遠，再推就是路在動 */
const REACH = 44;
/** 尺會卡在整數上：靠近就吸過去，叮的那一下兩頭才真的對著燈 */
const notch = (x: number) => { const n = Math.round(x), f = x - n; return n + Math.sign(f) * Math.abs(2 * f) ** 2.4 / 2; };
/** 離整數這麼近就算踩到 */
const NEAR = 0.25;
/** 每種長度都跑的時候，一種長度幾秒。剛好是聽得出拍子的速度 */
const BEAT = 0.1;

interface Trip { from: number; to: number; t: number; secs: number; pow: number; done?: () => void }
type Grip = 'body' | 'end' | 'road' | 'city' | 'comb';

export const make: MakePlay = (stage, panel) => {
  const $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
  const say = $('.say'), link = $<HTMLAnchorElement>('.case'), main = $('.go'), swap = $('.swap');
  const [shorter, longer] = [$('.short'), $('.long')];
  const twin = caseOf('twin');
  link.textContent = `${twin.name}，${twin.state}`;

  let len = 2, wideLen = 2;
  let pos = 1, before = 1, vel = 0;
  let off = 0, face: 1 | -1 = 1;
  let trip: Trip | null = null;
  /** 每種長度都跑：正在跑第幾種 */
  let every: { len: number; t: number } | null = null;
  let grip: Grip | null = null, gripTime = 0, gripAt = 0, pushed = 0;
  let held = 0, holdFor = 0;
  let flash = 0, rush = 0;
  let pops: { n: number; len: number; t: number }[] = [];
  const built = new Set<number>();
  const city = new Float32Array(MAX + 1);
  const shake = createShake({ max: 7, maxAngle: 0.004, seconds: 0.3 });

  let comb = false, combAt = 179, combBefore = 179, combSeen = 179;
  const up = new Float32Array(TEETH);
  /** 十盞全亮的那一刻，燈從左到右一盞一盞亮 */
  let fullAt = -9;

  const tell = (s: string, open = false) => { if (say.textContent !== s) say.textContent = s; link.hidden = !open; };
  const last = () => END - len;
  const finished = () => built.has(len) && pos >= last();
  const all = () => built.size === MAX;

  function buttons() {
    main.textContent = comb ? '讓它自己找' : every ? '正在跑 36 種' : finished() && !all() ? '每種長度都跑' : '跑完整條路';
    swap.textContent = comb ? '換回尺' : '梳子';
    shorter.hidden = longer.hidden = comb;
    // 樓都蓋滿了，下一步是梳子，黃色讓給它
    const next = !comb && all();
    main.classList.toggle('main', !next);
    swap.classList.toggle('main', next);
    stage.ask(comb ? '十根齒，每根隔 210 步。' : null);
  }

  /** 高度就是音高：長 6 是長 2 的兩倍，聽起來剛好高八度 */
  function note(l: number, gain = 0.16) {
    const total = TOTAL[l]!;
    if (total > 1) sound.tone({ freq: total * 0.36, type: 'triangle', gain, release: 0.5 });
    else sound.thud({ freq: 70, gain: gain * 0.6 });
  }

  function ring(n: number) {
    flash = 1;
    pops.push({ n, len, t: 0 });
    if (pops.length > 6) pops.shift();
    sound.tone({ freq: lampTone(n), gain: 0.12, release: 0.8, id: 'left', gap: 60 });
    sound.tone({ freq: lampTone(n + len) * 1.005, type: 'triangle', gain: 0.12, release: 0.8, id: 'right', gap: 60 });
  }

  function walkTo(p: number) {
    p = clamp(p, 1, last());
    const from = pos;
    pos = p;
    if (Math.abs(p - from) > 30) return; // 在狂奔，不要每一對都響
    if (p > from) { for (let i = Math.floor(from + NEAR) + 1; i <= p + NEAR; i++) if (hit(i, len)) ring(i); }
    else for (let i = Math.ceil(from - NEAR) - 1; i >= p - NEAR; i--) if (hit(i, len)) ring(i);
  }

  function combTo(p: number) {
    combAt = clamp(p, 1, COMB_END);
    const n = Math.round(combAt);
    if (n === combSeen) return;
    combSeen = n;
    const k = lit(n);
    if (k === TEETH) {
      vel = 0;
      combAt = n;
      fullAt = stage.now;
      up.fill(0);
      for (let i = 0; i < TEETH; i++) sound.tone({ freq: lampTone(tooth(n, i)) * (i > 4 ? 2 : 1), gain: 0.12, release: 0.9, delay: i * 0.07 });
    } else if (k) for (let i = 0; i < TEETH; i += 3) if (isPrime(tooth(n, i))) sound.tone({ freq: lampTone(tooth(n, i)), gain: 0.05, release: 0.3, id: `t${i}`, gap: 60 });
  }
  function combSay() {
    const n = Math.round(combAt), k = lit(n);
    tell(n === FULL ? '從 199 起每隔 210 步一盞，十盞全亮。第十一根會踩到 2299，拆開是 11 × 11 × 19。'
      : k ? `從 ${n} 起，亮 ${k} 盞。整條路只有一個地方十盞全亮。`
        : `從 ${n} 起，全暗。210 是 2 × 3 × 5 × 7，一根踩空常常就十根一起空。`);
  }

  /** 訪客接手：停掉自己在演的 */
  function take() {
    if (every) tell(`停在長 ${len}。`);
    trip = null;
    every = null;
    demo = [];
    vel = 0;
    buttons();
  }

  function pick(l: number) {
    l = clamp(l, 1, MAX);
    if (l === len) return;
    len = l;
    // 上一把尺已經跑遠了，新的從頭來
    if (pos > 400) { pos = before = 1; off = 0; }
    if (built.has(l)) { note(l); tell(verdict(l), l === 2); }
    else { sound.click({ gain: 0.08 }); tell(`長 ${l} 會得幾分？跑一趟就知道。`); }
    buttons();
  }

  /** 樓只蓋在偶數上。手指粗，靠過去就好 */
  const pickTower = (x: number) => pick(Math.max(2, Math.round(lengthAt(plan(stage.scene), x) / 2) * 2));

  function finish() {
    pos = before = last();
    built.add(len);
    note(len, 0.2);
    if (TOTAL[len]! > 1) sound.tone({ freq: TOTAL[len]! * 0.18, gain: 0.14, release: 0.9 });
    shake.hit(0.6);
    tell(verdict(len), len === 2);
    buttons();
  }
  function run() {
    built.delete(len);
    if (pos > 400) pos = before = 1;
    if (stage.calm) return finish();
    trip = { from: pos, to: last(), t: 0, secs: 1.5, pow: 2.4, done: finish };
    buttons();
  }
  function runEvery() {
    built.clear();
    pos = before = 1;
    if (stage.calm) { for (let l = 1; l <= MAX; l++) built.add(l); len = 30; return everyDone(); }
    every = { len: 0, t: BEAT };
    tell('36 種長度，每一種都從頭跑到尾。');
    buttons();
  }
  function everyDone() {
    every = null;
    pos = before = Math.min(pos, last());
    tell('每隔 6 一座高樓，最高的是 30，奇數長的幾乎全是空地。點一座，看它為什麼高。');
    buttons();
  }

  main.addEventListener('click', () => {
    if ((trip && !demo.length) || every) return; // 連按兩下不要變成兩件事
    const idle = finished() && !all();
    take();
    if (!comb) return idle ? runEvery() : run();
    if (stage.calm) { combTo(FULL); return combSay(); }
    const from = Math.abs(combAt - FULL) < 1 ? 101 : combAt;
    trip = { from, to: FULL, t: 0, secs: clamp(Math.abs(FULL - from) / 16, 1.2, 4), pow: 1, done: combSay };
  });
  shorter.addEventListener('click', () => { take(); pick(len - 1); });
  longer.addEventListener('click', () => { take(); pick(len + 1); });
  swap.addEventListener('click', () => {
    take();
    comb = !comb;
    off = 0;
    if (comb) tell('推推看，哪裡會十盞全亮？');
    else tell(built.has(len) ? verdict(len) : '拉紅色那顆，換尺的長度。', built.has(len) && len === 2);
    buttons();
  });

  /**
   * 自己先演：長 2 推一小段、跑完，再換 4，再換 6。
   * 不看 stage.touched：多半是從走路那邊按「尺」進來的，早就碰過了。一碰尺或按鈕，take() 就會停掉
   */
  let wait = 0.5;
  let demo: { wait: number; act: () => void }[] = stage.calm ? [] : [
    { wait: 0, act: () => { trip = { from: 1, to: 11, t: 0, secs: 1.7, pow: 1.1 }; } },
    { wait: 0.35, act: run },
    { wait: 0.7, act: () => pick(4) }, { wait: 0.3, act: run },
    { wait: 0.7, act: () => pick(6) }, { wait: 0.3, act: run },
  ];
  if (stage.calm) pos = before = 11;
  buttons();

  function stepRuler(dt: number) {
    before = pos;
    if (every) {
      every.t += dt;
      if (every.t >= BEAT) {
        every.t -= BEAT;
        if (every.len) built.add(every.len);
        if (every.len === MAX) { len = 30; everyDone(); } else { len = ++every.len; note(len, 0.15); }
      }
    } else if (trip) {
      trip.t = Math.min(1, trip.t + dt / trip.secs);
      walkTo(lerp(trip.from, trip.to, trip.t ** trip.pow));
      if (trip.secs === 1.5) sound.tone({ freq: 90 + count(len, pos) * 0.36, type: 'triangle', gain: 0.04, release: 0.08, id: 'run', gap: 55 });
      if (trip.t === 1) { const { done } = trip; trip = null; done?.(); }
    } else if (held) {
      holdFor += dt;
      if (holdFor > 0) walkTo(pos + held * Math.min(4 + holdFor * 4, 26) * dt);
    } else if (grip === 'body') {
      // 推到底還不放，就一直往前推
      pushed = Math.abs(off) >= REACH ? pushed + dt : 0;
      if (pushed > 0.15) walkTo(pos + Math.sign(off) * Math.min(3 + pushed * 6, 24) * dt);
    } else if (!grip) {
      walkTo(pos + vel * dt);
      vel *= Math.exp(-3.2 * dt);
      if (Math.abs(vel) < 0.8) { vel = 0; walkTo(pos + (Math.round(pos) - pos) * Math.min(1, dt * 9)); }
    }
    const moved = pos - before;
    if (Math.abs(moved) > 0.001) face = moved > 0 ? 1 : -1;
    rush = damp(rush, every ? 1 : clamp((Math.abs(moved) / dt - 60) / 300, 0, 1), 14, dt);
  }

  function stepComb(dt: number) {
    combBefore = combAt;
    if (trip) {
      trip.t = Math.min(1, trip.t + dt / trip.secs);
      combTo(lerp(trip.from, trip.to, trip.t));
      if (trip.t === 1) { const { done } = trip; trip = null; done?.(); }
    } else if (held) {
      holdFor += dt;
      if (holdFor > 0) combTo(combAt + held * Math.min(3 + holdFor * 4, 26) * dt);
    } else if (!grip && combAt !== Math.round(combAt)) {
      combTo(combAt + (Math.round(combAt) - combAt) * Math.min(1, dt * 14));
      if (Math.abs(combAt - Math.round(combAt)) < 0.01) { combAt = Math.round(combAt); combSay(); }
    }
    const n = Math.round(combAt);
    for (let i = 0; i < TEETH; i++) {
      const on = isPrime(tooth(n, i)) && (n !== FULL || stage.calm || stage.now - fullAt > i * 0.07);
      up[i] = stage.calm ? +on : damp(up[i]!, +on, 22, dt);
    }
  }

  return {
    enter: buttons,
    leave() { take(); grip = null; held = 0; },
    update(dt) {
      if (demo.length && !trip && (wait -= dt) <= 0) {
        demo.shift()!.act();
        wait = demo[0]?.wait ?? 0;
      }
      if (comb) stepComb(dt); else stepRuler(dt);
      if (!grip) off = Math.abs(off) < 0.3 ? 0 : damp(off, 0, 9, dt);
      wideLen = stage.calm ? len : damp(wideLen, len, every ? 40 : 20, dt);
      flash = Math.max(0, flash - dt * 1.6);
      for (const p of pops) p.t += dt * 1.3;
      pops = pops.filter((p) => p.t < 1);
      for (let l = 1; l <= MAX; l++) {
        const to = heightOf(built.has(l) ? TOTAL[l]! : l === len && !every ? count(l, pos + NEAR) : 0);
        city[l] = stage.calm || (trip && l === len) ? to : damp(city[l]!, to, 16, dt);
      }
      shake.update(dt);
    },
    draw(alpha) {
      const { g, scene, now } = stage;
      if (comb) return paintComb(g, scene, { at: notch(lerp(combBefore, combAt, alpha)), up, off, now }, { city, built, pick: len });
      g.translate(shake.x, shake.y);
      const at = notch(lerp(before, pos, alpha)), moving = Math.abs(pos - before) > 0.004;
      paint(g, scene, {
        at, len: wideLen, pick: len, off, rush, city, built, flash, pops, face, now,
        score: every ? '' : (built.has(len) ? TOTAL[len]! : count(len, pos + NEAR)).toLocaleString('en-US'),
        stride: rush > 0.3 ? now * 9 : moving ? at : undefined,
      });
    },
    down(p) {
      const s = stage.scene, q = plan(s);
      take();
      gripTime = p.time;
      pushed = 0;
      if (comb) { grip = 'comb'; return; }
      const x0 = q.left + off, x1 = x0 + wide(q, len);
      const low = p.y > q.ground - 26 && p.y < q.top + q.thick + 40;
      if (low && p.x > x1 - 12 && p.x < x1 + 60) { grip = 'end'; gripAt = p.x - x1; }
      else if (low && p.x > x0 - 60 && p.x < x1) grip = 'body';
      else if (built.size > 3 && p.y > q.horizon - q.tall - 40 && p.y < q.horizon + 24 && p.x > q.left + q.near - 20) grip = 'city';
      else grip = 'road';
    },
    move(p) {
      const s = stage.scene, q = plan(s);
      const dt = Math.max(0.004, (p.time - gripTime) / 1000);
      gripTime = p.time;
      if (grip === 'end') pick(lengthAt(q, p.x - gripAt - off));
      else if (grip === 'city') { if (Math.abs(p.x - p.startX) > 10) pickTower(p.x); } // 直著滑是要捲頁，別動到尺
      else if (grip === 'comb') {
        const xs = teethAt(s), d = p.dx / ((xs[1]! - xs[0]!) * 0.35);
        off = clamp(off + p.dx * 0.12, -14, 14);
        combTo(combAt + d);
      } else if (grip) {
        const step = wide(q, len) / len, d = (grip === 'body' ? p.dx : -p.dx) / step;
        if (grip === 'body') off = clamp(off + p.dx, -REACH, REACH);
        vel = clamp(vel * 0.6 + (d / dt) * 0.4, -40, 40);
        walkTo(pos + d);
      }
    },
    up(p, tap) {
      if (grip === 'city' && tap) pickTower(p.x);
      if (p.time - gripTime > 90 || (grip !== 'road' && grip !== 'body')) vel = 0; // 停住才放手，不要滑出去
      if (grip === 'comb') combSay();
      grip = null;
    },
    cancel() { grip = null; held = 0; vel = 0; },
    key(code, down) {
      const d = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
      if (d) {
        if (down) {
          take();
          held = d;
          holdFor = -0.25; // 按一下剛好一步，按住才連續走
          if (comb) combTo(Math.round(combAt) + d); else walkTo(Math.round(pos) + d);
        } else if (held === d) { held = 0; if (comb) combSay(); }
        return true;
      }
      if (!down) return false;
      if (code === 'Space') { main.click(); return true; }
      if (comb || (code !== 'Minus' && code !== 'Equal')) return false;
      take();
      pick(len + (code === 'Equal' ? 1 : -1));
      return true;
    },
    wheel(dx) {
      take();
      if (comb) { combTo(combAt + dx / 60); return; }
      vel = clamp(vel + dx / 12, -40, 40);
    },
    debug: {
      pick, run, runEvery, walkTo, combTo,
      get state() { return { len, pos, combAt, comb, built: built.size, rush, grip, demo: demo.length }; },
    },
  };
};
