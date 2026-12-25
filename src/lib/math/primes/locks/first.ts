/**
 * 展品一：上鎖容易，拆鎖難。
 * 大鎖站在地上讓電腦拆，天花板上每種大小各掛一把：鏈子放多長，就是真的拆了多久。
 */
import { createParticles, createShake, damp, ease, lerp, reducedMotion, sound } from '@/lib/kit';
import { NIGHT, box, person, text } from '../night';
import { crack, type Crack } from './crack';
import { BODY, HOOP, chain, hall, key, lock } from './draw';
import { $, grow, openRoom, type Room } from '../room';
import { clock, doubling, lockOf, makeLock, rough, say, timeMultiply, type Lock, type Run } from './rsa';

// 60 位保證卡得住：48、54 位運氣好會一下就開，示範就少了最重要的那一刻
const SIZES = [18, 24, 30, 36, 42, 48, 54, 60];
/** 最多拆這麼久，不要把別人的電池吃光 */
const CAP = 60_000;
/** 沒人碰的時候自己一把一把加大，有一把拆超過這麼久就停下來等人 */
const SHOW_CAP = 8_000;
/** 打開的鎖連鎖環一共多高，是鎖身寬的幾倍 */
const TALL = BODY + HOOP + 0.16;

export function first(root: HTMLElement) {
  const status = $(root, '.status'), main = $<HTMLButtonElement>(root, '.main');
  const primes = [...root.querySelectorAll<HTMLButtonElement>('.prime')];
  const sizes = [...root.querySelectorAll<HTMLButtonElement>('.sizes button')];
  const sizeRow = $(root, '.sizes'), foot = $(root, '.foot');

  let at = 0;
  let mine: Lock;
  let multiply = 0;
  let state: 'closed' | 'cracking' | 'open' | 'gone' = 'closed';
  let job: Crack | null = null;
  let timer = 0;
  /** 自己演：碰了就不再是 true */
  let show = !reducedMotion();
  let shut = 1, open = 0, waited = 0, longest = 2000, hop = 0;
  const runs: Run[] = [];
  /** 每種大小：平均拆多久；放棄的記成負的 */
  const hung = new Map<number, number>();
  const drops = SIZES.map(() => 0);
  const sparks = createParticles(120), shake = createShake({ max: 7 });
  let slots: number[] = [], beam = 0, floor = 0, small = 30;
  let tried = 0;

  const tell = (s: string) => { status.textContent = s; };

  function make(i: number, fresh?: Lock) {
    job?.stop();
    job = null;
    clearTimeout(timer);
    at = i;
    mine = fresh ?? makeLock(SIZES[i]!);
    multiply = timeMultiply(mine.p, mine.q);
    state = 'closed';
    shut = room.calm ? 1 : 0;
    open = 0;
    waited = 0;
    tell(`${mine.digits} 位的鎖。兩個質數乘起來，只花了 ${say(multiply)}。`);
    face();
  }

  function face() {
    main.textContent = show ? '換我來' : state === 'closed' ? '拆拆看' : state === 'cracking' ? '放棄' : at === SIZES.length - 1 ? '小 6 位，再拆' : '再大 6 位，拆';
    main.classList.toggle('yellow', state !== 'cracking' || show);
    primes.forEach((b, i) => {
      const p = String(i ? mine.q : mine.p);
      if (b.dataset.v !== p) $(b, '.blade').innerHTML = [...p].map((d) => `<i style="--d:${d}">${d}</i>`).join('');
      b.dataset.v = p;
      b.setAttribute('aria-label', `第${i ? '二' : '一'}個質數 ${p}，按一下換一個`);
      b.classList.toggle('found', state === 'open');
    });
    sizes.forEach((b, i) => {
      const ms = hung.get(i);
      b.setAttribute('aria-pressed', String(i === at));
      b.setAttribute('aria-label', `${SIZES[i]} 位${ms === undefined ? '' : ms < 0 ? '，沒拆開' : `，${say(ms)}拆開`}`);
    });
  }

  function start() {
    state = 'cracking';
    tried = 0;
    tell(`電腦在拆了，它只看得到鎖上那 ${mine.digits} 位。`);
    timer = window.setTimeout(() => giveUp(show ? `${mine.digits} 位就卡住了，真的鎖常用 617 位。換你。` : `拆了一分鐘，電腦投降。這把才 ${mine.digits} 位，真的鎖常用 617 位。`), show ? SHOW_CAP : CAP);
    job = crack(mine.n, (_, ms) => {
      clearTimeout(timer);
      job = null;
      state = 'open';
      runs.push({ digits: mine.digits, ms });
      const same = runs.filter((r) => r.digits === mine.digits);
      hung.set(at, same.reduce((s, r) => s + r.ms, 0) / same.length);
      hop = 1;
      waited = 0;
      shake.hit(0.6);
      sparks.burst({ x: hero().x, y: hero().hole, count: 26, speed: [120, 380], life: [0.4, 0.9], size: [3, 7], gravity: 700, color: [NIGHT.yellow, NIGHT.cream] });
      sound.thud({ freq: 110 });
      sound.chord(['G4', 'C5', 'E5'], { strum: 0.05 });
      const each = doubling(runs), smaller = hung.get(at - 1);
      const lucky = !!smaller && smaller > ms;
      tell(`${mine.digits} 位，${say(ms)}拆開，比乘起來久了 ${rough(ms / multiply)}倍。${show ? '' : lucky ? '竟然比小一號的還快。硬拆就是一直碰運氣，多拆幾把就看得出趨勢。' : each ? `照這台電腦量到的，大約每多 ${each.toFixed(1)} 位，時間就翻倍。` : ''}`);
      face();
    });
    face();
  }

  function giveUp(why: string) {
    const ms = job?.ms ?? 0;
    clearTimeout(timer);
    job?.stop();
    job = null;
    state = 'gone';
    if (!hung.has(at) || hung.get(at)! < 0) hung.set(at, -Math.max(ms, 1));
    show = false;
    sound.tone({ freq: 160, to: 80, type: 'triangle', release: 0.5 });
    tell(why);
    face();
  }

  /** 換訪客來：停在現在這把 */
  function take() {
    room.touched = true;
    status.setAttribute('aria-live', 'polite');
    if (!show) return;
    show = false;
    if (state === 'cracking') make(at, mine);
    face();
  }

  main.addEventListener('click', () => {
    if (show) return take();
    if (state === 'cracking') return giveUp(`拆了 ${say(job?.ms ?? 0)}，先放過它。這把才 ${mine.digits} 位，真的鎖常用 617 位。`);
    if (state !== 'closed') make(at === SIZES.length - 1 ? at - 1 : at + 1);
    start();
  });
  primes.forEach((b, i) => b.addEventListener('click', () => {
    take();
    const other = makeLock(mine.digits), [p, q] = i ? [mine.p, other.q] : [other.p, mine.q];
    make(at, p === q ? other : lockOf(p, q));
  }));
  sizes.forEach((b, i) => b.addEventListener('click', () => { take(); make(i); }));

  const size = () => {
    // 頂到天花板那排小鎖的標籤就停，時間要看得到
    const most = Math.min(room.w * 0.5, (floor - beam - 100 - small * TALL) / (BODY + HOOP), 270);
    return most * lerp(0.62, 1, at / (SIZES.length - 1));
  };
  const hero = () => {
    const s = size(), x = room.w * (room.w < 700 ? 0.44 : 0.36);
    return { s, x, top: floor - s * BODY, hole: floor - s * 0.25 };
  };

  const room: Room = openRoom(root, {
    resize(room) {
      const row = room.at(sizeRow);
      beam = row.y;
      slots = sizes.map((b) => room.at(b).cx);
      floor = room.at(foot).y - 14;
      small = room.w < 700 ? 27 : 44;
    },
    update(dt) {
      const before = shut;
      shut = grow(shut, dt, 0.32, room.calm);
      if (shut === 1 && before < 1) { sound.thud({ freq: 80 }); sound.click(); shake.hit(0.35); }
      if (state === 'open') open = grow(open, dt, 0.28, room.calm);
      hop = Math.max(0, hop - dt * 2);
      waited += dt;
      if (show && !job) {
        if (state === 'closed' && waited > 0.7) start();
        else if (state === 'open' && waited > 0.75) at === SIZES.length - 1 ? giveUp('真的鎖常用 617 位。換你做一把。') : make(at + 1);
      }
      if (job && job.tries > tried) {
        tried = job.tries;
        const h = hero();
        sparks.burst({ x: h.x, y: h.hole, count: 3, angle: -Math.PI / 2, spread: 2.4, speed: [90, 240], life: [0.2, 0.5], size: [2, 4], gravity: 600, color: [NIGHT.cream, NIGHT.yellow] });
        shake.hit(0.13);
        sound.tone({ freq: 150 + (tried % 5) * 14, type: 'square', release: 0.05, gain: 0.05, id: 'pick', gap: 110 });
      }
      // 鏈子的長度和時間成正比。最久的那把放到底，其他的照比例縮回去
      const now = job?.ms ?? 0;
      longest = damp(longest, Math.max(2000, now, ...[...hung.values()].map(Math.abs)), 5, dt);
      SIZES.forEach((_, i) => {
        const ms = i === at && job ? now : Math.abs(hung.get(i) ?? 0);
        drops[i] = ms / longest;
      });
      sparks.update(dt);
      shake.update(dt);
    },
    draw(room) {
      const { g, w, h } = room, c = hero();
      hall(g, w, h, floor, [{ x: c.x, r: c.s * 0.86 }]);
      // 天花板的橫桿，字是疊在上面的按鈕
      box(g, 0, beam, w, 44, NIGHT.wall);
      box(g, 0, beam + 44, w, 4, NIGHT.road);
      const full = floor - beam - 48 - small * TALL - 46;
      SIZES.forEach((_, i) => {
        const ms = i === at && job ? job.ms : hung.get(i);
        if (!ms) return;
        const x = slots[i]!, s = small * (0.8 + i * 0.05), end = beam + 58 + full * drops[i]!;
        const live = i === at && !!job, isOpen = !live && ms > 0;
        chain(g, x, beam + 48, end, 0.9);
        const bottom = end + s * (BODY + HOOP + (isOpen ? 0.16 : 0));
        lock(g, x + (isOpen ? s * 0.1 : 0), bottom, s, { open: isOpen ? 1 : 0, metal: isOpen || live ? 'brass' : 'steel' });
        const [value, unit] = clock(Math.abs(ms));
        text(g, value, x, bottom + 14, 16, live ? NIGHT.yellow : NIGHT.cream);
        text(g, ms < 0 ? `${unit}，放棄` : unit, x, bottom + 31, 13, '#b3b0cf');
      });

      const px = Math.max(26, c.x - c.s / 2 - (w < 700 ? 34 : 60));
      person(g, px, floor - Math.sin(hop * Math.PI) * 30, { size: w < 700 ? 0.85 : 1.15 });
      g.save();
      g.translate(shake.x, shake.y);
      const press = shut < 1 ? 1 : ease.outBack(open);
      // 還沒鎖上：兩把鑰匙從兩邊飛進鎖孔
      lock(g, c.x, floor, c.s, { open: press, digits: shut < 1 ? undefined : String(mine.n) });
      const out = shut < 1 ? 1 - ease.inCubic(shut) : state === 'open' ? ease.outCubic(open) : 0;
      if (out > 0) for (const way of [1, -1] as const) {
        const len = c.s * (w < 700 ? 0.4 : 0.62);
        key(g, c.x - way * (len * 0.95 + c.s * 0.52 * out), lerp(c.hole, c.top + c.s * 0.1, out), len, String(way > 0 ? mine.p : mine.q), { way, color: NIGHT.cream });
      }
      if (job?.ms) {
        const [value, unit] = clock(job.ms);
        text(g, value, c.x, c.top - c.s * 0.17, c.s * 0.16, NIGHT.cream);
        text(g, unit, c.x, c.top - c.s * 0.04, c.s * 0.075, '#b3b0cf');
      }
      g.restore();
      sparks.each((p, t) => { g.globalAlpha = 1 - t; box(g, p.x, p.y, p.size, p.size, p.color); g.globalAlpha = 1; });
    },
  });

  make(show ? 1 : 2);
  room.loop.start();
  return {
    room,
    /** 訪客自己做的那把，太大的朋友拆不開就不算 */
    get lock(): Lock | null { return room.touched && mine.digits <= 42 ? mine : null; },
    /** 這種大小平均拆多久，沒拆過是 undefined */
    timeOf: (digits: number): number | undefined => { const ms = hung.get(SIZES.indexOf(digits)); return ms! > 0 ? ms : undefined; },
    debug: { make, start, take, get state() { return state; }, runs, get lock() { return mine; } },
  };
}
