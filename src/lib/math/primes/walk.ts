/** 走路：一步一個數，踩到質數燈就亮。路牌說這裡有什麼門 */
import { clamp, lerp, sound } from '@/lib/kit';
import { DOORS, FAKE } from './doors';
import { HOUSES } from './houses';
import { NIGHT, backdrop, lamp, lampTone, person, text } from './night';
import { END, isPrime, lampBefore, spell } from './numbers';
import type { MakePlay } from './play';

/** 沒人碰的時候走到這扇門口停下來等 */
const WAIT_AT = 91;

export const make: MakePlay = (stage, panel) => {
  const num = panel.querySelector<HTMLElement>('.num')!;
  const say = panel.querySelector<HTMLElement>('.say')!;
  const sign = panel.querySelector<HTMLElement>('.sign')!;
  const signSay = sign.querySelector('span')!;
  const enter = sign.querySelector('a')!;
  const notYet = sign.querySelector('small')!;
  const buttons = [...panel.querySelectorAll<HTMLButtonElement>('.doors button')];

  let pos = 1, before = 1;
  /** 走過最遠的地方。只有走過的質數才有燈 */
  let far = 1;
  let vel = 0, speed = 0;
  let face: 1 | -1 = 1;
  let held = 0, holdFor = 0;
  let trip: { from: number; to: number; t: number; len: number } | null = null;
  let hand: { time: number } | null = null;
  let shown = '';
  /** 手正在翻門牌列：走路不要把它捲走，直到又回頭去走路 */
  let browsing = false;
  const litAt = new Map<number, number>();

  const at = Number(new URLSearchParams(location.search).get('at'));
  if (at >= 1 && at <= END) { pos = before = Math.round(at); far = pos + 0.25; }

  function walkTo(p: number) {
    pos = clamp(p, 1, END);
    if (pos <= far) return;
    const a = Math.floor(far) + 1, b = Math.floor(pos + 0.25);
    // 一次跨很多步是在趕路，不要每盞都響
    if (b - a < 60) for (let i = a; i <= b; i++) {
      if (litAt.has(i) || !(isPrime(i) || FAKE.has(i))) continue;
      litAt.set(i, stage.now);
      if (FAKE.has(i)) sound.tone({ freq: 150, to: 60, type: 'sawtooth', gain: 0.1, release: 0.9 });
      else sound.tone({ freq: lampTone(i), gain: 0.12, release: 0.7, id: 'lamp', gap: 40 });
    }
    far = Math.max(far, pos + 0.25);
  }

  function go(to: number) {
    vel = 0;
    to = clamp(to, 1, END);
    if (stage.calm) return walkTo(to);
    trip = { from: pos, to, t: 0, len: clamp(Math.abs(to - pos) / 9, 0.35, 1.4 + Math.abs(Math.log(to / pos)) * 0.45) };
  }
  for (const b of buttons) b.addEventListener('click', () => { browsing = false; go(Number(b.dataset.n)); });

  const strip = panel.querySelector<HTMLElement>('.doors')!;
  const edges = () => {
    strip.classList.toggle('more-left', strip.scrollLeft > 1);
    strip.classList.toggle('more-right', strip.scrollLeft < strip.scrollWidth - strip.clientWidth - 1);
  };
  strip.addEventListener('scroll', edges, { passive: true });
  new ResizeObserver(edges).observe(strip);
  for (const type of ['pointerdown', 'wheel'] as const) strip.addEventListener(type, () => { browsing = true; }, { passive: true });
  /** 把這扇門的牌子捲到中間。不用 scrollIntoView，那會連整頁一起捲 */
  function reveal(b: HTMLElement) {
    const s = strip.getBoundingClientRect(), r = b.getBoundingClientRect();
    strip.scrollTo({ left: strip.scrollLeft + r.left + r.width / 2 - s.left - s.width / 2, behavior: stage.calm ? 'auto' : 'smooth' });
  }

  function hud() {
    const n = Math.round(pos);
    const door = DOORS.find((d) => d.n === n) ?? DOORS.find((d) => Math.abs(d.n - n) === 1 && speed < 1);
    const dark = n - lampBefore(n);
    const what = n === 1 ? '1 不算質數'
      : isPrime(n) ? '質數'
        : n === END ? `${spell(n)}。路到這裡，後面還有燈` : `${spell(n)}${dark >= 8 ? `，已經黑了 ${dark} 步` : ''}`;
    const key = `${n}|${what}|${door?.n}`;
    if (key === shown) return;
    shown = key;
    num.textContent = String(n);
    num.classList.toggle('lit', isPrime(n));
    num.classList.toggle('long', n > 9999);
    say.textContent = what;
    sign.classList.toggle('on', !!door);
    if (door) {
      signSay.textContent = `${door.n}　${door.say}`;
      enter.hidden = !door.href;
      if (door.href) enter.href = door.href;
      notYet.hidden = !!door.href;
    }
    for (const b of buttons) {
      const at = Number(b.dataset.n) === door?.n;
      b.classList.toggle('here', at);
      if (at && !browsing) reveal(b);
    }
  }

  return {
    enter() { shown = ''; },
    leave() { held = 0; hand = null; trip = null; vel = 0; },
    update(dt) {
      before = pos;
      if (trip) {
        trip.t = Math.min(1, trip.t + dt / trip.len);
        const e = trip.t < 0.5 ? 2 * trip.t ** 2 : 1 - (2 - 2 * trip.t) ** 2 / 2;
        // 照比例走：從 91 到 65537 不會前面一眨眼、後面等半天
        walkTo(Math.exp(lerp(Math.log(trip.from), Math.log(trip.to), e)));
        if (trip.t === 1) { walkTo(trip.to); trip = null; }
      } else if (held) {
        holdFor += dt;
        walkTo(pos + held * Math.min(4 + holdFor * 3, 16) * dt);
      } else if (!stage.touched) {
        if (!stage.calm && pos < WAIT_AT) walkTo(Math.min(WAIT_AT, pos + 2.2 * dt));
      } else if (!hand) {
        walkTo(pos + vel * dt);
        vel *= Math.exp(-3.2 * dt);
        if (Math.abs(vel) < 0.8) { vel = 0; walkTo(pos + (Math.round(pos) - pos) * Math.min(1, dt * 9)); }
      }
      speed = Math.abs(pos - before) / dt;
      if (pos !== before) face = pos > before ? 1 : -1;
      hud();
    },
    draw(alpha) {
      const { g, scene } = stage;
      const { w, ground, step, px, u } = scene;
      const here = lerp(before, pos, alpha);
      const x = (n: number) => px + (n - here) * step;
      const a = Math.max(1, Math.floor(here - px / step) - 2), b = Math.min(END, Math.ceil(here + (w - px) / step) + 2);
      // 趕路時一秒閃過幾百盞，整片調暗才不會閃
      const fade = 1 / (1 + (speed / 34) ** 2);
      backdrop(g, scene, Math.min(here, 4000) * step);
      if (fade > 0.02) {
        g.globalAlpha = fade;
        for (const d of DOORS) if (d.n >= a - 2 && d.n <= b + 2) HOUSES[d.n]?.(g, x(d.n), ground, u, stage.calm ? 0 : Math.sin(stage.now * 2.4));
        for (let i = a; i <= b; i++) {
          const seen = i <= far, prime = isPrime(i), nearest = i === Math.round(here), size = i > 9999 ? 17 : 21;
          if (seen && (prime || FAKE.has(i))) {
            const age = stage.now - (litAt.get(i) ?? -1e9);
            const fake = FAKE.has(i);
            // 假燈露餡之後縮回地下，不要擋著後面的招牌
            const up = 1 - (1 - clamp(fake && age > 1.7 ? (2.1 - age) / 0.4 : age / 0.3, 0, 1)) ** 3;
            const glow = !fake ? up : age > 1.5 ? 0 : age > 0.5 && age < 0.8 ? 0.25 : 1;
            lamp(g, x(i), ground, { up, glow, size: u, color: fake ? NIGHT.red : NIGHT.yellow });
          }
          text(g, i, x(i), ground + 32, nearest ? size + 5 : size, seen && prime ? NIGHT.yellow : nearest ? NIGHT.cream : NIGHT.dim);
        }
        g.globalAlpha = 1;
      }
      person(g, px, ground, { stride: speed > 0.4 ? here : undefined, face, size: u * 1.12 });
    },
    down(p) { browsing = false; trip = null; vel = 0; hand = { time: p.time }; },
    move(p) {
      if (!hand) return;
      const d = -p.dx / stage.scene.step;
      vel = vel * 0.6 + (d / Math.max(0.004, (p.time - hand.time) / 1000)) * 0.4;
      hand.time = p.time;
      walkTo(pos + d);
    },
    up(p, tap) {
      if (hand && p.time - hand.time > 90) vel = 0; // 停住才放手，不要滑出去
      vel = clamp(vel, -60, 60);
      hand = null;
      if (tap) go(Math.round(pos + (p.x - stage.scene.px) / stage.scene.step));
    },
    cancel() { hand = null; held = 0; },
    key(code, down) {
      const d = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
      if (!d) return false;
      if (down) { browsing = false; trip = null; vel = 0; held = d; holdFor = 0; } else if (held === d) held = 0;
      return true;
    },
    wheel(dx) { browsing = false; trip = null; vel = clamp(vel + (dx / stage.scene.step) * 2.4, -60, 60); },
    debug: { go: walkTo, get pos() { return pos; } },
  };
};
