/** 有地震嗎：地板 → 樓 → 群組。這裡只搭台面、接手和鍵盤、換幕；每一幕的規則在 acts/。 */
import { createKeys, onDrag } from '@/lib/kit/input';
import { createLoop } from '@/lib/kit/loop';
import { fitCanvas } from '@/lib/kit/canvas';
import { debug } from '@/lib/kit/debug';
import { reducedMotion } from '@/lib/kit/juice';
import { mountMuteButton, sound } from '@/lib/kit/sound';
import { read, write } from '@/lib/kit/store';
import { ball } from './acts/ball';
import { cow } from './acts/cow';
import { hand } from './acts/hand';
import { home, parse } from './acts/home';
import { Chat, type Message } from './chat';
import { Street, type Level } from './core';
import { layout, type Act } from './layout';
import type { Play, Stage } from './stage';
import { createView, type Look } from './view';
import { quake, type Which } from './waves';

const ORDER: Act[] = ['hand', 'cow', 'ball', 'home'];
const KEY = 'quake:reached';

export function start(root: HTMLElement) {
  const $ = <T extends HTMLElement>(q: string) => root.querySelector<T>(q)!;
  const scene = $('.scene'), log = $('.log'), line = $('.say'), next = $<HTMLButtonElement>('.next'), replies = $('.replies'), clock = $('.clock');
  mountMuteButton($<HTMLButtonElement>('.mute'));

  const street = new Street(), chat = new Chat(), calm = reducedMotion();
  const view = fitCanvas(scene, { onResize: () => { place(); loop.step(0); } });
  const painter = createView(view, calm);
  const look: Look = {
    act: 'hand', pose: { x: 0, u: [], swing: [], levels: [] }, cam: 0, px: 40, tags: [], pan: 0, ride: null, rings: null,
    cow: { eye: 0, body: 0, roll: 0, breath: 0 }, mom: { eye: 0, body: 1, roll: 0, breath: 0 },
    cat: { on: 0, held: null, nap: 'sleep', hop: 0 }, car: { away: 0, beep: false }, ball: null, home: null, paper: null, km: null, reveal: null, snoring: false, dawn: 0,
  };
  /** 群組塞在還空著的天空 */
  function place() {
    const { chat: c, wide } = layout(view.width, view.height, look.act, look.home?.floors);
    log.style.height = wide ? '' : `${Math.max(60, c.bottom - 66)}px`;
    log.style.width = wide ? '' : `${c.width}px`;
    root.style.setProperty('--soil', `${view.height - layout(view.width, view.height, look.act).base}px`);
  }

  let shout: { who: number; until: number } | null = null;
  /** on、worst：貓現在趴哪、在那裡最糟到什麼程度；moved：吵醒之後被抱走過 */
  let event: { which: Which; paper: boolean; done?: () => void; on: number; worst: Level; moved: boolean; rest: number; flat: Level } | null = null;
  let slept: 0 | 1 | 2 | 3 = 0;
  const seen = new Set<Act>(), from = parse(location.hash), guest = from && { ...from, told: false };
  /** 公寓在兩種地震裡都是「有一點」。晃過就算，不要一下有一下沒有 */
  const felt = () => street.levels.map((l, k) => (k === 1 && event && event.flat ? Math.max(l, 2) : l)) as Level[];

  const S: Stage = {
    root, $, view, street, chat, look, spots: painter.spots,
    say(text) { if (line.textContent !== text) line.textContent = text; },
    clock(time) { clock.textContent = time; },
    post(m) {
      const li = document.createElement('li');
      li.className = `b${m.who} ${m.mood}`;
      li.innerHTML = '<i></i><div><b></b><p></p></div>';
      li.querySelector('b')!.textContent = m.name;
      li.querySelector('p')!.textContent = m.text;
      log.append(li);
      while (log.children.length > 9) log.firstElementChild!.remove();
      // 眼睛看不清的時候靠耳朵：越高的樓聲音越低
      const freq = [880, 554, 311, 740][m.who], pan = [-0.5, 0, 0.5, 0.2][m.who], loud = m.mood === 'shout';
      sound.tone({ freq, to: freq * 1.02, type: 'triangle', attack: 0.004, release: 0.13, gain: loud ? 0.3 : 0.16, pan });
      if (loud) { for (const d of [0.09, 0.18]) sound.tone({ freq: freq * 1.25, type: 'triangle', release: 0.12, gain: 0.3, delay: d, pan }); shout = { who: m.who, until: street.time + 6 }; }
    },
    talk(shaking) {
      const m = chat.tick(street.time, { levels: felt(), feel: street.feel, fits: street.fits, yells: [0, 1, 2].map((k) => street.yells(k)), shaking });
      if (m) S.post(m);
      return m;
    },
    quake(which, { paper = false, done } = {}) {
      chat.hush(); chat.begin(); shout = null; look.cam = 0;
      street.play(quake(which));
      event = { which, paper, done, on: look.cat.on, worst: 0, moved: false, rest: 0, flat: 0 };
    },
    get cat() { return slept; },
    next(label, press) { next.hidden = !label; if (label) next.textContent = label; next.onclick = press ?? null; },
    reply(texts, pick) {
      replies.classList.toggle('on', !!texts);
      replies.querySelectorAll('button').forEach((b, n) => { if (texts) b.textContent = texts[n]; b.onclick = () => pick?.(n as 0 | 1); });
    },
    go, seen, guest,
  };

  const plays = { hand: hand(S), cow: cow(S), ball: ball(S), home: home(S) };
  let act: Act = 'hand', play: Play = plays.hand;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('.tabs button')];
  tabs.forEach((b, i) => { b.onclick = () => go(ORDER[i]); });
  function go(to: Act) {
    play.leave?.();
    street.calm(); chat.hush(); event = null; shout = null; S.next(null); S.reply(null);
    act = look.act = root.dataset.act = to; play = plays[to];
    seen.add(to);
    const reached = Math.max(read<number>(KEY, 0, Number.isInteger), ORDER.indexOf(to));
    write(KEY, reached);
    root.classList.toggle('open', reached > 0);
    tabs.forEach((b, i) => { b.hidden = i > reached; b.setAttribute('aria-pressed', String(ORDER[i] === to)); });
    play.enter();
    place();
    // 手機橫放放不下整幕：先讓他看到地底那一半，說明和牛都在那裡
    if (root.offsetHeight > innerHeight) root.scrollIntoView({ block: 'end' });
  }

  // ── 手與鍵盤 ──
  onDrag(scene, { point: view.point, start: (p) => play.down?.(p) ?? false, move: (p) => play.move?.(p), end: (p) => play.up?.(p) });
  createKeys({ left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], poke: ['Space', 'Enter'] }, { press: (a) => play.key?.(a, true), release: (a) => play.key?.(a, false) });
  root.addEventListener('resettle', place);

  /** 每晃到一邊響一聲：透天匡啷、公寓鐵窗、大樓嘎吱 */
  const lasts = [0, 0, 0], ways = [0, 0, 0];
  function creak(u: number[], levels: Level[], slow: number) {
    for (const k of [0, 1, 2]) {
      const x = u[k] ?? 0, way = Math.sign(x - lasts[k]);
      lasts[k] = x;
      if (!way || way === ways[k]) continue;
      ways[k] = way;
      const g = [0, 0.05, 0.12, 0.26][levels[k]];
      if (!g) continue;
      const pan = [-0.5, 0, 0.5][k];
      if (k === 0) { sound.noise({ filter: { type: 'bandpass', freq: 3200 * slow, q: 3 }, release: 0.07, gain: g, pan, id: 'rattle', gap: 60 }); sound.tone({ freq: 210 * slow + Math.random() * 40, type: 'square', release: 0.05, gain: g * 0.4, pan, id: 'rattle2', gap: 60 }); }
      else if (k === 1) { sound.tone({ freq: 392 * slow, to: 370 * slow, type: 'sine', release: 0.35, gain: g, pan, id: 'pane', gap: 120 }); sound.tone({ freq: 1057 * slow, type: 'sine', release: 0.2, gain: g * 0.35, pan, id: 'pane2', gap: 120 }); }
      else { sound.tone({ freq: 92 * slow, to: 70 * slow, type: 'sawtooth', attack: 0.12, hold: 0.25, release: 0.5, gain: g * 1.3, filter: { freq: 520, to: 260 }, pan, id: 'creak', gap: 300 }); sound.pluck(way > 0 ? 'E6' : 'B5', { gain: g * 0.35, pan, id: 'glass', gap: 300 }); }
    }
  }

  /** 地震進來到走掉，群組、紀錄紙、貓都跟著 */
  function follow(dt: number) {
    if (!event) return;
    if (street.wave) {
      if (event.paper && look.paper) { look.paper[event.which].push(street.a / 10); look.paper.now = event.which; }
      event.flat = Math.max(event.flat, street.level(1)) as Level;
      if (event.on !== look.cat.on) { event.moved ||= event.worst >= 2; event.on = look.cat.on; event.worst = 0; }
      if (!look.cat.held) event.worst = Math.max(event.worst, street.level(event.on)) as Level;
      slept = event.worst >= 3 ? 2 : event.worst === 2 ? 1 : event.moved ? 3 : 0;
    } else { event.rest += dt; if (look.paper) look.paper.now = null; }
    S.talk(!!street.wave);
    if (!street.wave && event.rest > 1.6 && !chat.busy) { const { done } = event; event = null; done?.(); }
  }
  function nap(dt: number) {
    const { cat } = look, level = street.level(cat.on), t = street.time;
    if (cat.held) return;
    if (level === 3) cat.nap = cat.on === 2 ? 'sick' : 'up';
    else if (level === 2) cat.nap = 'glare';
    else if (cat.nap !== 'sleep' && (nod += dt) > 1.6) cat.nap = 'sleep';
    if (cat.nap === 'sleep' || level >= 2) nod = 0;
    cat.hop = level === 3 && cat.on < 2 && !calm ? Math.abs(Math.sin(t * 9)) * 11 : 0;
  }
  let nod = 0;

  function update(dt: number) {
    street.step(dt);
    play.update(dt);
    follow(dt);
    nap(dt);
    const p = act === 'hand' && plays.hand.replay ? look.pose : null;
    creak(p ? p.u : street.u, p ? p.levels : street.levels, p ? 0.75 : 1);
  }
  function render(_: number, frame: number) {
    look.pose = { x: street.x, u: [...street.u], swing: [...street.swing], levels: felt() };
    play.render?.();
    const { levels } = look.pose, arguing = act !== 'ball' && (!!event || (act === 'hand' && !!plays.hand.replay) || (!!shout && street.time < shout.until)) && levels.includes(3);
    look.tags = levels.map((l, k) => (l === 3 && act !== 'ball' ? '有！！' : !arguing ? null : l === 2 ? '有一點' : k ? '哪有' : '有嗎'));
    if (act === 'home') look.tags[3] = event && levels[3] !== undefined ? ['沒感覺', '好像有', '有一點', '有！！'][levels[3]] : null;
    painter.draw(look, frame);
  }
  const loop = createLoop({ element: scene, update, render });
  const at = new URLSearchParams(location.search).get('at') as Act | null;
  const dev = debug({ S, street, chat, look, loop, plays, go, view, spots: painter.spots, get act() { return act; } });
  // 別人傳來的網址：第一次來的先搖過地板再拉自己家，玩過的直接拉
  go(dev && at && ORDER.includes(at) ? at : guest && read<number>(KEY, 0, Number.isInteger) >= 3 ? 'home' : 'hand');
  loop.start();
}
