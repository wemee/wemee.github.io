/**
 * 走廊：一條線、五間房間。這裡只管線、時間、手和聲音；每間長什麼樣子在 corners/ 裡。
 * 五間各自動態載入、各自接住錯誤：哪一間壞了，它的底色還在、門還推得開，線退回一條紅毛線照樣穿過去。
 */
import { createLoop, debug, reducedMotion, sound } from '@/lib/kit';
import type { Corner, Room } from './corners/corner';
import { fullPull, Line } from './line';
import { onPull } from './pull';

const LOAD: Record<string, () => Promise<{ default: () => Corner }>> = {
  math: () => import('./corners/math'),
  physics: () => import('./corners/physics'),
  rf: () => import('./corners/rf'),
  lab: () => import('./corners/lab'),
  maze: () => import('./corners/maze'),
};

/** 波經過時每一間的聲音。五個音是同一個五聲音階往上，連起來就是一句 */
const VOICE: Record<string, (force: number, low: boolean) => void> = {
  math: (f, low) => sound.pluck(low ? 'C4' : 'C5', { gain: 0.1 + f * 0.4, pan: -0.7 }),
  physics: (f, low) => sound.tone({ freq: low ? 'D4' : 'D5', type: 'sine', attack: 0.01, hold: 0.09, release: 0.34, gain: 0.05 + f * 0.22, pan: -0.35 }),
  rf(f, low) {
    sound.noise({ release: 0.16, gain: 0.02 + f * 0.09, filter: { type: 'bandpass', freq: 1900, q: 1.6 } });
    for (const i of [0, 1]) sound.tone({ freq: low ? 'E4' : 'E5', type: 'square', attack: 0.004, hold: 0.045, release: 0.03, gain: 0.02 + f * 0.05, delay: 0.05 + i * 0.09, id: `rf${i}` });
  },
  lab(f, low) {
    // 一群人一起「嘿」：幾個差一點點的音疊在一起
    for (const [i, off] of [-14, -5, 0, 6, 13].entries()) sound.tone({ freq: (low ? 392 : 784) + off, to: (low ? 392 : 784) * 0.94 + off, type: 'triangle', attack: 0.02, hold: 0.05, release: 0.13, gain: 0.02 + f * 0.05, pan: 0.35, id: `hey${i}` });
  },
  maze(f, low) {
    sound.noise({ release: 0.3 + f * 0.6, gain: 0.03 + f * 0.17, pan: 0.6, filter: { type: 'bandpass', freq: 1500, to: 420, q: 0.8 } });
    for (let i = 0; i < 3 + f * 6; i++) sound.sweep((low ? 420 : 760) + i * 70, (low ? 700 : 1280) + i * 90, 0.06, { delay: 0.05 + i * 0.07, gain: 0.03 + f * 0.05, pan: 0.6, id: `drip${i}` });
  },
};

const YARN = '#e2321f';
const YARN_DARK = '#a81c0d';

interface Place {
  id: string;
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  corner: Corner | null;
  room: Room;
  /** 在 .rooms 裡的位置，CSS px */
  x: number;
  y: number;
  /** 佔線上的哪一段 */
  from: number;
  size: number;
  /** 找波峰用：上一刻、上上一刻偏了多少 */
  last: number;
  before: number;
  seen: boolean;
}

export function openHall(root: HTMLElement): void {
  const yarn = root.querySelector<HTMLCanvasElement>('.yarn')!;
  const y = yarn.getContext('2d')!;
  const bead = root.querySelector<HTMLButtonElement>('.bead')!;
  const label = bead.querySelector('span')!;
  const grab = root.querySelector<HTMLElement>('.grab')!;
  const still = reducedMotion();
  const line = new Line();

  let tall = false;
  let box = { w: 0, h: 0 };
  /** 線頭、線尾在 .rooms 裡的位置，還有不動時的另一個座標 */
  let start = 0;
  let end = 1;
  let mid = 0;
  let reach = 1;
  let ref = 1;
  /** 珠子旁邊那張牌子多寬 */
  let tag = 0;
  /** 線頭珠子停在哪 */
  let at = 0.2;
  let time = 0;
  let poured = 0;
  let water = 0;
  /** 有人在玩就先別自己演 */
  let idle = 0;
  let ghost = -1;
  let touched = false;
  /** 線上跑的是它自己演的，不是訪客拉的：只動，不出聲 */
  let solo = true;
  /** 手離線多遠（px）。slack：抓到的那一刻手不在線上，這段差距很快補上，線才不會一下子跳過去 */
  let hand: { far: number; slack: number } | null = null;

  const places: Place[] = [...root.querySelectorAll<HTMLElement>('.room')].map((el) => {
    const canvas = el.querySelector('canvas')!;
    return { id: el.dataset.room!, el, canvas, g: canvas.getContext('2d')!, corner: null, room: { w: 1, h: 1, dpr: 1, tall: false, mid: 0, reach: 1 }, x: 0, y: 0, from: 0, size: 0, last: 0, before: 0, seen: false };
  });
  const byEl = new Map<Element, Place>(places.map((p) => [p.canvas, p]));

  /** 出事的那一間關掉，其他四間照常 */
  const broken = (p: Place, error: unknown) => {
    p.corner = null;
    p.el.classList.add('down');
    console.warn(`/learn/ 的「${p.id}」這一角壞了，先關掉`, error);
  };
  const guard = (p: Place, work: (corner: Corner) => void) => {
    if (!p.corner) return;
    try {
      work(p.corner);
    } catch (error) {
      broken(p, error);
    }
  };

  function measure() {
    const base = root.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!base.width) return;
    tall = getComputedStyle(root).getPropertyValue('--tall').trim() === '1';
    box = { w: base.width, h: base.height };
    yarn.width = Math.round(box.w * dpr);
    yarn.height = Math.round(box.h * dpr);
    y.setTransform(dpr, 0, 0, dpr, 0, 0);

    for (const p of places) {
      const r = p.canvas.getBoundingClientRect();
      p.x = r.left - base.left;
      p.y = r.top - base.top;
      const { w, h } = { w: Math.round(r.width), h: Math.round(r.height) };
      mid = tall ? Math.round(box.w * 0.66) : p.y + Math.round(h * 0.575);
      reach = tall ? 88 : Math.round(h * 0.31);
      p.room = { w, h, dpr, tall, mid: tall ? mid - p.x : mid - p.y, reach };
    }
    const first = places[0];
    const lastOne = places[places.length - 1];
    // 桌機釘在左邊牆上，手機釘在第一間的天花板
    start = tall ? first.y : Math.max(first.x - 20, 0);
    end = tall ? lastOne.y + 13 : lastOne.x + 22;
    for (const p of places) {
      p.from = ((tall ? p.y : p.x) - start) / (end - start);
      p.size = (tall ? p.room.h : p.room.w) / (end - start);
      p.canvas.width = Math.round(p.room.w * dpr);
      p.canvas.height = Math.round(p.room.h * dpr);
      p.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      guard(p, (corner) => corner.fit(p.room));
    }
    line.width = (tall ? 34 : 46) / (end - start);
    line.crossing = tall ? 2 : 2.5;
    ref = fullPull(line.width);
    if (!touched) {
      // 珠子一開始掛在前兩間中間的縫裡，看得出它是同一條線
      const gap = places[1];
      at = gap.from - (tall ? 4 : gap.x - first.x - first.room.w) / 2 / (end - start);
    }
    tag = label.offsetWidth;
    grab.style.cssText = tall ? `left:${mid - 36}px;width:72px;top:0;bottom:0` : `top:${mid - 32}px;height:64px;left:0;right:0`;
  }

  /** 線上 s 這一點在 .rooms 裡的位置 */
  const spot = (s: number, u = line.at(s)) => {
    const along = start + s * (end - start);
    return tall ? { x: mid - u * reach, y: along } : { x: along, y: mid - u * reach };
  };

  function drop(force = line.held) {
    line.drop();
    if (!solo && Math.abs(force) > 0.03) sound.pluck(at < 0.5 ? 'G3' : 'A3', { gain: 0.14 + Math.abs(force) * 0.35, id: 'let-go' });
  }

  /* ---------------------------------------------------------------- 時間 */

  function update(dt: number) {
    time += dt;
    line.advance(dt);
    if (hand) {
      hand.slack *= Math.exp(-dt * 22);
      stretch(hand);
    }
    water = (line.poured - poured) / ref;
    poured = line.poured;

    for (const p of places) {
      const u = line.at(p.from + p.size * (p.id === 'maze' ? 0 : 0.5));
      const now = Math.abs(u);
      // 波峰：剛剛還在變大，現在開始變小
      if (!line.held && p.last > now && p.last >= p.before && p.last > 0.035) {
        const force = Math.min(1, p.last * 1.7);
        if (p.seen) guard(p, (corner) => corner.hit?.(force));
        if (p.seen && !solo) VOICE[p.id](force, u < 0);
      }
      p.before = p.last;
      p.last = now;
    }

    if (hand || still) return;
    idle += dt;
    // 自己先演：捏起來、停一下、放掉
    if (ghost < 0 && idle > (touched ? 12 : time < 3 ? 0.6 : 5.4) && line.still) {
      ghost = 0;
      solo = true;
    }
    if (ghost >= 0) {
      ghost += dt;
      const k = Math.min(ghost / 0.55, 1);
      line.hold(at, 0.86 * (1 - (1 - k) ** 3) * (Math.round(time / 6) % 2 ? -1 : 1));
      if (ghost > 0.78) {
        ghost = -1;
        idle = 0;
        drop();
      }
    }
  }

  let waterNow = 0;
  function render(_: number, frame: number) {
    waterNow += water;
    water = 0;
    for (const p of places) {
      if (!p.seen || !p.corner) continue;
      guard(p, (corner) => {
        p.g.save();
        corner.draw({ ...p.room, g: p.g, dt: frame, time, water: p.id === 'maze' ? waterNow : 0, calm: still, u: (t) => line.at(p.from + t * p.size) });
        p.g.restore();
      });
    }
    waterNow = 0;
    drawYarn();
  }

  function drawYarn() {
    y.clearRect(0, 0, box.w, box.h);
    y.lineCap = y.lineJoin = 'round';
    /** 房間以外的地方是紅毛線；房間裡由房間自己畫 */
    const spans: [number, number][] = [];
    let from = 0;
    for (const p of places) {
      if (p.corner) {
        spans.push([from, p.from]);
        from = p.from + p.size;
      }
    }
    if (from < 1) spans.push([from, 1]);
    for (const [a, b] of spans) {
      const n = Math.max(2, Math.ceil(((b - a) * (end - start)) / 4));
      for (const [color, width, off] of [[YARN_DARK, 4.4, 1.2], [YARN, 3.4, 0]] as const) {
        y.strokeStyle = color;
        y.lineWidth = width;
        y.beginPath();
        for (let i = 0; i <= n; i++) {
          const q = spot(a + ((b - a) * i) / n);
          y.lineTo(q.x + (tall ? off : 0), q.y + (tall ? 0 : off));
        }
        y.stroke();
      }
    }
    // 釘子
    const nail = spot(0, 0);
    if (!tall) {
      y.fillStyle = '#1c1a2b';
      y.beginPath();
      y.arc(nail.x, nail.y, 5.5, 0, Math.PI * 2);
      y.fill();
      y.fillStyle = '#ffffff90';
      y.beginPath();
      y.arc(nail.x - 1.6, nail.y - 1.8, 1.6, 0, Math.PI * 2);
      y.fill();
    }
    const q = spot(at);
    bead.style.transform = `translate(${q.x}px, ${q.y}px)`;
    // 手機上牌子掛在珠子右邊；珠子被拉到右邊、快掛出畫面了，就換掛左邊，等珠子回到中間再換回來
    if (!tall || touched) return;
    const fits = (x: number) => x + tag + 36 <= box.w;
    if (!fits(q.x)) bead.classList.add('left');
    else if (q.x < mid + 2 && fits(mid)) bead.classList.remove('left');
  }

  const loop = createLoop({ element: root, update, render });

  /* ---------------------------------------------------------------- 手 */

  const along = (p: { x: number; y: number }) => Math.min(Math.max(((tall ? p.y : p.x) - start) / (end - start), 0.015), 0.985);
  const across = (p: { x: number; y: number }) => (tall ? mid - p.x : mid - p.y);
  const inRoot = (event: { clientX: number; clientY: number }) => {
    const r = root.getBoundingClientRect();
    return { x: event.clientX - r.left, y: event.clientY - r.top };
  };
  const wake = () => {
    idle = 0;
    ghost = -1;
    solo = false;
    if (touched) return;
    touched = true;
    root.classList.add('touched');
  };

  let creak: ReturnType<typeof sound.tone> | null = null;
  /** 越拉越緊，最後怎麼拉都只到 reach */
  function stretch({ far, slack }: NonNullable<typeof hand>) {
    const pull = Math.tanh((far - slack) / (reach * 0.92));
    line.hold(at, pull);
    const force = Math.abs(pull);
    creak?.glide(150 + force * force * 260, 0.04);
    creak?.volume(force * 0.07, 0.04);
  }

  for (const el of [grab, bead]) {
    onPull(el, {
      sideways: () => tall,
      take(event) {
        wake();
        const p = inRoot(event);
        at = along(p);
        hand = { far: across(p), slack: across(p) };
        creak = sound.tone({ freq: 150, type: 'triangle', attack: 0.05, hold: Infinity, gain: 0.001 });
        stretch(hand);
        root.classList.add('pulling');
        if (el === bead) bead.focus({ preventScroll: true });
      },
      move(event) {
        if (!hand) return;
        const p = inRoot(event);
        at = along(p);
        hand.far = across(p);
        stretch(hand);
        if (loop.paused) render(1, 0);
      },
      // 只是點一下：輕輕撥一下就好
      tap: () => line.hold(at, 0.42),
      release() {
        hand = null;
        idle = 0;
        creak?.stop(0.03);
        creak = null;
        root.classList.remove('pulling');
        drop();
      },
    });
  }

  // 滑鼠掃過去就像掃過琴弦，不用按
  let was: { side: number; at: number } | null = null;
  root.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || hand || still) return;
    const p = inRoot(event);
    const side = across(p);
    const now = performance.now();
    if (was && Math.sign(side) !== Math.sign(was.side) && side !== was.side) {
      const speed = Math.abs(side - was.side) / Math.max(now - was.at, 8);
      const s = along(p);
      if (speed > 0.25 && ghost < 0) {
        solo = false;
        line.pluck(s, Math.sign(side - was.side) * Math.min(0.12 + speed * 0.1, 0.4));
        sound.pluck(s < 0.5 ? 'G3' : 'A3', { gain: 0.12, id: 'let-go' });
        idle = 0;
      }
    }
    was = { side, at: now };
  });
  root.addEventListener('pointerleave', () => (was = null));

  bead.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -0.04, ArrowRight: 0.04, ArrowUp: -0.04, ArrowDown: 0.04 }[event.key];
    if (step) at = Math.min(Math.max(at + step, 0.03), 0.96);
    else if (event.key === ' ' || event.key === 'Enter') {
      if (!event.repeat) {
        line.hold(at, 0.8);
        drop();
      }
    } else return;
    event.preventDefault();
    wake();
    if (still) render(1, 0);
  });

  /* ---------------------------------------------------------------- 開門 */

  const watcher = new IntersectionObserver((entries) => {
    for (const e of entries) byEl.get(e.target)!.seen = e.isIntersecting;
  }, { rootMargin: '40px' });
  for (const p of places) watcher.observe(p.canvas);

  measure();
  let queued = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(queued);
    queued = requestAnimationFrame(() => {
      measure();
      render(1, 0);
    });
  }).observe(root);

  const ready = places.map(async (p) => {
    try {
      p.corner = (await LOAD[p.id]()).default();
      p.corner.fit(p.room);
      p.el.classList.add('open');
    } catch (error) {
      broken(p, error);
    }
  });
  // 字體晚到的話，印在底層的字要重印一次
  Promise.all([document.fonts.ready, ...ready]).then(() => {
    for (const p of places) guard(p, (corner) => corner.fit(p.room));
  });
  // 減少動態：不自己演，停在拉開的那一刻，要不要放手由你
  if (still) line.hold(at, 0.8);
  loop.start();

  debug({ line, places, loop, measure, pluck: (s: number, pull: number) => line.pluck(s, pull), ref: () => ref });
}
