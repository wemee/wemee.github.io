/**
 * 開關：一百個人輪流去碰一百盞燈。最後亮著的是平方數，剛好被碰兩次的才是質數。
 * 換個派法：燈先全亮，只派 2、3、5、7 號去關，剩下的就是質數。
 */
import { damp, lerp, sound } from '@/lib/kit';
import { lampTone } from '../night';
import type { MakePlay } from '../play';
import { LAMPS, NEXT_SIEVER, SIEVERS, closedBy, closes, litAfterSieve, pace, visitors, whereabouts } from './rules';
import { drawTown, nearest, plan, type Town, type Walker } from './town';

interface Trip { k: number; stops: number[]; t: number; before: number; done: number; crowd: boolean }

/** 剩下的人一起上路：最後一個晚幾秒出發、每個人走幾秒 */
const CROWD_WAIT = 1.8, CROWD_WALK = 1.3;
/** 掃過一百盞要幾秒：翻出「被碰過幾次」、重新點亮時用 */
const SWEEP = 0.9;

export const make: MakePlay = (stage, panel) => {
  const $ = <T extends HTMLElement>(s: string) => panel.querySelector<T>(s)!;
  const foot = $('.foot'), say = $('.say'), lit = $('.lit');
  const who = $('.who'), whoNum = $('.who b'), chips = $('.chips'), whoEnd = $('.who .end'), whoRead = $('.who .read-out');
  const go = $<HTMLButtonElement>('.go'), rest = $<HTMLButtonElement>('.rest'), swap = $<HTMLButtonElement>('.swap');
  const times = $('.times');
  const timeButtons = [...times.querySelectorAll<HTMLButtonElement>('button')];
  const header = panel.closest('.road')!.querySelector<HTMLElement>('header')!;

  let town: Town | undefined;
  let sieve = false;
  /** 一百人派到第幾號；篩的時候是派出去幾個 */
  let sent = 0;
  let trips: Trip[] = [];
  /** 最後一個單獨出門的人，畫他的腳步用 */
  let last: Trip | null = null;
  /** 只看被碰過幾次的；4 是 4 次以上，0 是不篩 */
  let only = 0;
  /** 紅帽子站在哪一盞；bet 是大家上路時他站的那盞 */
  let me = 0, bet = 0;
  /** 開關現在的位置、畫面上該不該亮、燈泡實際多亮 */
  const on = new Uint8Array(LAMPS + 1), shown = new Uint8Array(LAMPS + 1), glow = new Float32Array(LAMPS + 1);
  /** 誰碰過第 n 盞，只記已經走到的 */
  const came: number[][] = Array.from({ length: LAMPS + 1 }, () => []);
  /** 掃到第幾盞、掃了幾秒 */
  let sweep = LAMPS, washT = 0;
  let show = 0, showed = 0;

  const line = () => (sieve ? [...SIEVERS, NEXT_SIEVER] : []);
  const next = () => (sieve ? line()[sent] : sent < LAMPS ? sent + 1 : undefined);
  const done = () => !sieve && sent === LAMPS && !trips.length;

  /** 第 k 號碰到第 n 盞 */
  function touch(k: number, n: number, trip: Trip, quiet: boolean) {
    if (sieve) {
      if (!closes(k, n) || !on[n]) return;
      on[n] = 0;
    } else on[n] ^= 1;
    came[n]!.push(k);
    shown[n] = on[n]!;
    if (n === me) tellWho();
    if (quiet) return;
    // 越走越快就越小聲；一大群人時只留零星幾聲，不然會變成雜訊
    if (trip.crowd) sound.click({ id: 'switch', gap: 85, gain: 0.035, freq: 1200 + ((n * 37) % 700) });
    else sound.click({ id: 'switch', gap: 40, gain: 0.24 / (1 + trip.done * 0.16), freq: on[n] ? 1900 : 1250 });
  }

  function advance(trip: Trip, dt: number, quiet = false) {
    trip.before = trip.t;
    trip.t += dt;
    while (trip.done < trip.stops.length && trip.stops[trip.done]! <= trip.t) {
      trip.done++;
      touch(trip.k, trip.done * trip.k, trip, quiet);
    }
  }

  /** 還在路上的直接走完：不想等的人按下一個就好 */
  function settle() {
    for (const trip of trips) advance(trip, 99, true);
    trips = [];
  }

  function send() {
    settle();
    const k = next();
    if (!k) return;
    sent++;
    last = { k, stops: pace(k), t: 0, before: 0, done: 0, crowd: false };
    trips = [last];
    if (stage.calm) settle();
    tell();
  }

  function sendAll() {
    if (sieve || sent >= LAMPS) return;
    settle();
    last = null;
    bet = me;
    const first = sent + 1;
    for (let k = first; k <= LAMPS; k++) {
      const wait = ((k - first) / LAMPS) * CROWD_WAIT;
      const stops = Array.from({ length: Math.floor(LAMPS / k) }, (_, i) => (((i + 1) * k) / LAMPS) * CROWD_WALK);
      trips.push({ k, stops, t: -wait, before: -wait, done: 0, crowd: true });
    }
    sent = LAMPS;
    if (stage.calm) settle();
    tell();
  }

  const wanted = (n: number) => (only ? Math.min(visitors(n).length, 4) === only : !!on[n]);
  function wash() {
    sweep = washT = 0;
    last = null;
    if (!stage.calm) return;
    for (let n = 1; n <= LAMPS; n++) shown[n] = Number(wanted(n));
    sweep = LAMPS;
  }

  function filter(count: number) {
    if (!done()) return;
    only = only === count ? 0 : count;
    wash();
    tell();
  }

  function reset(toSieve: boolean) {
    trips = [];
    sieve = toSieve;
    sent = only = bet = 0;
    whoRead.textContent = '';
    for (let n = 1; n <= LAMPS; n++) { on[n] = Number(sieve && n > 1); came[n]!.length = 0; }
    wash();
    // 1 號一定是全部打開，不必讓人按這一下
    if (sieve) tell(); else send();
  }

  function stand(n: number) {
    if (n === me) return;
    me = n;
    tellWho();
    if (!trips.length && !sieve && !done()) tell();
    sound.click({ gain: 0.08, freq: 700, id: 'stand' });
  }

  // ── 文字 ──

  const list = (k: number, from = 1) => {
    const all = Array.from({ length: Math.floor(LAMPS / k) }, (_, i) => (i + 1) * k).slice(from - 1);
    return all.slice(0, 3).join('、') + (all.length > 3 ? '…' : '');
  };
  const MORE = ['',
    '只有第 1 盞。1 號就是它自己，來一次就沒有別人了。',
    '25 盞，全部是質數：1 號來開，自己來關，沒有別人。',
    '4、9、25、49，都是質數自己乘自己。',
    '剩下 70 盞都有更多人碰過，最忙的是 60、72、84、90、96，各 12 次。',
  ];

  function words(): string {
    const k = trips.length ? trips[0]!.k : sieve ? line()[sent - 1] : sent;
    if (sieve) {
      if (!k) return '這次先全亮，除了第 1 盞。派去的人只關燈，也不關自己那盞。';
      if (trips.length) return `${k} 號去關 ${list(k, 2)}`;
      if (k === NEXT_SIEVER) return '11 號白跑一趟，一盞都沒關到。輪得到他的第一盞是 11 × 11 = 121，出鎮了。';
      const off = litAfterSieve(SIEVERS.slice(0, sent - 1)).length - litAfterSieve(SIEVERS.slice(0, sent)).length;
      if (k === 7) return `7 號只關到 ${off} 盞。剩下 25 盞全是質數，四個人就夠了。`;
      return k === 2 ? `2 號關掉 ${off} 盞。` : `${k} 號又關了 ${off} 盞，其他的早就暗了。`;
    }
    if (trips[0]?.crowd) return `剩下 ${trips.length} 個一起上路。`;
    // \u2060 是不准在這裡換行，不然 100 會自己掉到下一行
    if (done()) return MORE[only] || `${bet ? (on[bet] ? `${bet} 被你押中了。` : `你押的 ${bet} 暗了。`) : ''}還亮著的是 1、4、9…\u2060100，一盞質數都沒有，那質數被碰過幾次？`;
    if (trips.length || sent < 3) {
      if (k === 1) return '1 號每一盞都碰，全亮了。';
      return `${k} 號只碰 ${list(k!)}${k === 2 ? '，亮的關掉。' : '，亮的關掉，暗的打開。'}`;
    }
    const left = LAMPS - sent;
    return me ? `剩下 ${left} 個走完，你這盞還亮著嗎？` : `剩下 ${left} 個走完，還亮著的是哪幾盞？點一盞，站過去等。`;
  }

  /** 換階段才叫，不是每一幀 */
  function tell() {
    say.textContent = words();
    if (!trips.length) {
      const now = Array.from({ length: LAMPS }, (_, i) => i + 1).filter(wanted);
      lit.textContent = `現在亮著 ${now.length} 盞：${now.join('、')}。`;
    }
    const focused = foot.contains(document.activeElement);
    const k = next(), over = done();
    go.hidden = !k;
    if (k) go.textContent = `${sieve && k === NEXT_SIEVER ? '再派' : '派'} ${k} 號`;
    // 規則看懂了，就把黃色讓給「一起去」；四個人已經夠了，第五個就不催
    go.classList.toggle('main', sieve ? sent < SIEVERS.length : sent < 3);
    rest.hidden = sieve || over;
    // 不用 disabled：鍵盤焦點會跟著不見，等他們走完就接不到下一顆
    rest.setAttribute('aria-disabled', String(sent === LAMPS));
    rest.classList.toggle('main', !sieve && sent >= 3 && sent < LAMPS);
    times.hidden = !over;
    for (const b of timeButtons) b.setAttribute('aria-pressed', String(Number(b.dataset.times) === only));
    swap.hidden = !(over || sieve);
    swap.textContent = sieve ? '換一百個人' : '換個派法';
    // 按過的那顆不見了，鍵盤要接得到下一顆
    if (focused && !foot.contains(document.activeElement)) foot.querySelector<HTMLButtonElement>('button:not([hidden], [hidden] *)')?.focus({ preventScroll: true });
    tellWho();
  }

  function tellWho() {
    who.classList.toggle('on', !!me || done());
    who.classList.toggle('ask', !me);
    if (!me) { whoEnd.textContent = '點一盞，看誰碰過它。'; chips.textContent = whoRead.textContent = ''; return; }
    const ks = [...came[me]!].sort((a, b) => a - b);
    whoNum.textContent = String(me);
    chips.replaceChildren(...ks.map((k, i) => {
      const chip = document.createElement('i');
      chip.textContent = String(k);
      chip.classList.toggle('open', !sieve && i % 2 === 0);
      return chip;
    }));
    let end = '';
    if (sieve) {
      const by = closedBy(me, line().slice(0, sent));
      end = me === 1 ? '這次一開始就不亮' : ks.length ? `${ks[0]} 號關的` : by ? `等 ${by} 號來關` : '沒有人關它';
    } else {
      // 來的人兩兩成對（3 × 12），只有自己乘自己的那個落單，所以最後是亮的
      const alone = done() && me > 1 ? ks.indexOf(Math.sqrt(me)) : -1;
      chips.children[alone]?.classList.add('alone');
      // 只看次數時燈不代表開關，別寫亮暗；10 次以上手機放不下，格子自己會說話
      end = alone >= 0 ? `${ks[alone]} 號落單` : only || ks.length > 9 ? `${ks.length} 次` : `${ks.length} 次，${on[me] ? '亮著' : '暗的'}`;
    }
    whoEnd.textContent = end;
    // 一群人經過時會一直變，等他們走完再念
    if (!trips.length) whoRead.textContent = `第 ${me} 盞：${sieve ? '' : ks.map((k, i) => `${k} 號${i % 2 ? '關' : '開'}`).join('、') + '，'}${end}`;
  }

  go.addEventListener('click', send);
  rest.addEventListener('click', sendAll);
  swap.addEventListener('click', () => reset(!sieve));
  for (const b of timeButtons) b.addEventListener('click', () => filter(Number(b.dataset.times)));

  // ── 沒人碰的時候自己演一遍 ──

  const SHOW: [number, () => void][] = [
    [1.7, send], [3.6, send], [6.7, sendAll], [13, () => filter(2)], [17, () => filter(1)],
    [20.5, () => reset(true)], [23, send], [25, send], [27, send], [28.6, send], [36, () => { reset(false); show = showed = 0; }],
  ];

  function fit() {
    // 高度跟著真的排出來的標題和按鈕走，字換行也不會疊到
    const top = Math.max(header.offsetTop + header.offsetHeight + 8, 118);
    town = plan(stage.scene, top, foot.offsetTop - 6);
  }

  return {
    enter() { fit(); if (!sent && !sieve) reset(false); },
    resize: () => { if (foot.offsetParent) fit(); },
    update(dt) {
      const moving = trips.length;
      for (const trip of trips) advance(trip, dt);
      trips = trips.filter((p) => whereabouts(p.k, p.stops, p.t).pos < LAMPS + 1.5);
      if (moving && !trips.length) {
        tell();
        if (done()) sound.chord([294, 370, 440], { strum: 0.07, gain: 0.16 });
      }
      if (sweep < LAMPS) washT += dt;
      while (sweep < LAMPS && washT >= ((sweep + 1) / LAMPS) * SWEEP) {
        const n = ++sweep;
        const want = Number(wanted(n));
        if (want && !shown[n]) sound.tone({ freq: lampTone(n), gain: only ? 0.09 : 0.04, release: 0.6, id: 'sweep', gap: 45 });
        shown[n] = want;
      }
      for (let n = 1; n <= LAMPS; n++) glow[n] = stage.calm ? shown[n]! : damp(glow[n]!, shown[n]!, 13, dt);
      if (stage.touched || stage.calm) return;
      show += dt;
      if (show > SHOW[showed]![0]) SHOW[showed++]![1]();
    },
    draw(alpha) {
      if (!town) return;
      const walkers: Walker[] = [];
      for (const p of trips) {
        const t = lerp(p.before, p.t, alpha);
        if (t > 0) walkers.push({ k: p.k, crowd: p.crowd, ...whereabouts(p.k, p.stops, t) });
      }
      drawTown(stage.g, town, { glow, me, walkers, trail: last && { k: last.k, reach: last.done * last.k } });
    },
    move(p) { if (town && Math.abs(p.x - p.startX) > 8) stand(nearest(town, p.x, p.y)); },
    up(p, tap) { if (town && tap) stand(nearest(town, p.x, p.y)); },
    key(code, down) {
      const d = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
      if (d) { if (down) stand(Math.min(Math.max(me + d, 1), LAMPS)); return true; }
      if (code !== 'Space' && code !== 'Enter') return false;
      const main = foot.querySelector<HTMLButtonElement>('.main:not([hidden])');
      if (!main) return false;
      if (down) main.click();
      return true;
    },
    debug: {
      send, sendAll, filter, stand, sieve: () => reset(true), settle: () => { settle(); tell(); },
      at: (n: number) => town && { x: town.left + (((n - 1) % town.cols) + 0.5) * town.step, y: town.top + (Math.ceil(n / town.cols) - 0.4) * town.rise },
      get lit() { return [...on.keys()].filter((n) => on[n]); },
      get shown() { return [...shown.keys()].filter((n) => shown[n]); },
      get me() { return me; },
    },
  };
};
