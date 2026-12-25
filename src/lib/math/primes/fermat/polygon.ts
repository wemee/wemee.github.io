/** 第二間：只用圓規和直尺，正幾邊形畫得出來？點了才知道；點 17 就一筆一筆畫給你看 */
import { clamp, ease, lerp, sound } from '@/lib/kit';
import { NIGHT, box, dot, inView, poly, text, type G } from '../night';
import { $, openRoom, type Room } from '../room';
import { glue } from './numbers';
import { WALK, canDraw, corner, parts, seventeen, type Mark, type P } from './compass';

const BIG = 17;
const plan = seventeen();
/** 一筆幾秒。每一筆有一句話，太快會來不及讀 */
const STROKE = 1.6;
/** 圓規繞圈踩點，一步幾秒 */
const PACE = 0.15;
export const DRAWN = plan.steps.length * STROKE;
export const WALKED = DRAWN + 0.4 + 17 * PACE;
export const DONE = WALKED + 0.8;

/** 沒人碰的時候自己點這兩個，然後等人 */
const DEMO = [[0.9, 6], [3.2, 7]] as const;

const TAU = Math.PI * 2;
const RED = '#ff6a55';

export function verdict(n: number): string {
  if (canDraw(n)) return n === BIG ? '17 畫得出來，它是費馬的第三盞燈。畫給你看。' : `${n} 畫得出來。`;
  const bad = parts(n).find((x) => x.why !== 'ok')!;
  return bad.why === 'twice' ? `${n} 畫不出來，${bad.p} 用了兩次。` : `${n} 畫不出來，${bad.p === n ? `${n} 是質數，可是不在費馬那五個裡` : `裡面有一個 ${bad.p}`}。`;
}

export function polygon(root: HTMLElement) {
  const status = $(root, '.status'), foot = $(root, '.foot'), header = $(root, 'header');
  const buttons = [...root.querySelectorAll<HTMLButtonElement>('.sides button')];
  const known = new Set<number>();
  let n = 0, t = 0, clock = 0, cue = 0, step = -1, floor = 0, top = 0;

  const canvas = $(root, 'canvas');
  const tell = (s: string) => { status.textContent = glue(s); };

  function pick(to: number) {
    // 17 畫到一半再點一次，就直接看結果
    if (to === n && n === BIG && t < WALKED) { t = WALKED; step = plan.steps.length; finish(); return; }
    n = to;
    t = room.calm ? DONE : 0;
    step = -1;
    known.add(n);
    const ok = canDraw(n), b = buttons[n - 3]!;
    b.classList.add(ok ? 'yes' : 'no');
    b.setAttribute('aria-label', `正 ${n} 邊形，${ok ? '畫得出來' : '畫不出來'}`);
    for (const x of buttons) x.toggleAttribute('aria-current', x === b);
    if (ok) sound.chord([392, 494, 587], { strum: 0.04, gain: 0.18 }); else sound.tone({ freq: 170, to: 90, type: 'square', gain: 0.14, release: 0.25 });
    const left = buttons.length - known.size;
    if (n === BIG && room.calm) finish();
    else tell(verdict(n) + (n === BIG ? '' : !room.touched ? '' : left === 0 ? '全部點完了，規則在下面。' : known.size === 7 ? '看出規則了嗎？' : ''));
  }

  function finish() {
    sound.chord([392, 494, 587, 784], { strum: 0.05, gain: 0.25 });
    tell('17 是費馬的第三盞燈，畫得出來。高斯\u00a01796 年發現的，那時還沒滿 19 歲。');
  }

  for (const [i, b] of buttons.entries()) b.addEventListener('click', () => { room.touched = true; pick(i + 3); });
  root.addEventListener('keydown', (e) => {
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement), d = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
    if (i < 0 || !d) return;
    e.preventDefault();
    buttons[(i + d + buttons.length) % buttons.length]!.focus();
  });

  const room: Room = openRoom(root, {
    resize(room) { floor = room.at(foot).y; top = room.at(header).bottom; },
    update(dt, room) {
      // 只露出上半截的時候還沒有人在看，先不演
      if (!room.touched && !room.calm && cue < DEMO.length && inView(canvas) && (clock += dt) > DEMO[cue]![0]) {
        pick(DEMO[cue++]![1]);
        if (cue === DEMO.length) tell('7 畫不出來。換你點，17 呢？');
      }
      if (!n) return;
      const before = t;
      t += dt;
      if (n !== BIG) return;
      const now = Math.floor(t / STROKE);
      if (now !== step && now < plan.steps.length) {
        step = now;
        if (now) tell(plan.steps[now]!.say);
        sound.tone({ freq: 300 + now * 30, to: 520 + now * 30, type: 'triangle', gain: 0.06, release: 0.5 });
      }
      if (before < DRAWN && t >= DRAWN) tell('圓規張成 A 到 3，一路踩過去。三圈，剛好每個角都踩到一次。');
      const hop = (x: number) => clamp(Math.floor((x - DRAWN - 0.2) / PACE), 0, 17);
      if (hop(t) > hop(before)) sound.tone({ freq: 330 + hop(t) * 22, type: 'triangle', gain: 0.1, release: 0.12, id: 'hop' });
      if (before < WALKED && t >= WALKED) finish();
    },
    draw: (room) => figure(room.g, { w: room.w, h: room.h, top, floor }, n, t),
  });

  tell('先點一個你覺得畫得出來的。');
  room.loop.start();
  return { room, debug: { pick, get n() { return n; }, get t() { return t; }, set t(v: number) { t = v; } } };
}

/* ------------------------------------------------ 畫 */

export interface Board { w: number; h: number; top: number; floor: number }

export function figure(g: G, { w, h, top, floor }: Board, n: number, t: number) {
  box(g, 0, 0, w, h, NIGHT.ink);
  const high = floor - top, R = Math.min(w * 0.4, (high - 84) / 2), cx = w / 2, cy = top + 18 + R;
  if (!n) return empty(g, cx, cy, R);
  if (n === BIG) heptadecagon(g, { w, h, top, floor }, cx, cy, R, t);
  else plain(g, cx, cy, R, n, t);
  if (n !== BIG || t > WALKED) sum(g, cx, floor - 26, n);
}

function empty(g: G, cx: number, cy: number, R: number) {
  g.setLineDash([3, 9]);
  ring(g, cx, cy, R, NIGHT.steel, 2);
  g.setLineDash([]);
  text(g, '?', cx, cy, R * 0.8, NIGHT.wall2);
}

function ring(g: G, x: number, y: number, r: number, color: string, width: number, from = 0, to = TAU) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.arc(x, y, r, -from, -to, true);
  g.stroke();
}

/** 17 以外的只給結果：畫得出來是黃的實線，畫不出來是紅的虛線（形狀是有的，只是這兩樣工具畫不準） */
function plain(g: G, cx: number, cy: number, R: number, n: number, t: number) {
  const ok = canDraw(n), color = ok ? NIGHT.yellow : NIGHT.red, seen = clamp(t / 0.7, 0, 1);
  const at = (i: number) => { const [x, y] = corner(n, i + n / 4); return [cx + x * R, cy - y * R] as const; };
  ring(g, cx, cy, R, NIGHT.wall, 2);
  const points = Array.from({ length: n }, (_, i) => at(i));
  if (seen === 1) { g.globalAlpha = ok ? 0.22 : 0.08; poly(g, points, color); g.globalAlpha = 1; }
  g.strokeStyle = color;
  g.lineWidth = ok ? 4 : 3;
  g.lineJoin = 'round';
  g.setLineDash(ok ? [] : [7, 8]);
  g.beginPath();
  const far = seen * n;
  for (let i = 0; i < Math.ceil(far); i++) {
    const a = at(i), b = at(i + 1), k = Math.min(1, far - i);
    if (!i) g.moveTo(...a);
    g.lineTo(lerp(a[0], b[0], k), lerp(a[1], b[1], k));
  }
  g.stroke();
  g.setLineDash([]);
  points.forEach(([x, y], i) => { if (i <= far) dot(g, x, y, 5, ok ? NIGHT.cream : RED); });
}

/** 拆開的樣子寫在底下：行的是黃的，不行的那一塊是紅的 */
function sum(g: G, cx: number, y: number, n: number) {
  const list = parts(n), color = (why: string) => (why === 'ok' ? NIGHT.yellow : RED);
  const words: [string, string][] = list.length === 1 ? [[String(n), color(list[0]!.why)], [list[0]!.why === 'ok' ? ' 是費馬的燈' : ' 不是費馬的燈', NIGHT.cream]] : [[`${n} = `, NIGHT.cream]];
  if (list.length > 1) list.forEach(({ p, why }, i) => { if (i) words.push([' × ', NIGHT.cream]); words.push([String(p), color(why)]); });
  text(g, '', 0, 0, 28, NIGHT.cream);
  const sizes = words.map(([s]) => g.measureText(s).width);
  let x = cx - sizes.reduce((a, b) => a + b, 0) / 2;
  words.forEach(([s, color], i) => { text(g, s, x + sizes[i]! / 2, y, 28, color); x += sizes[i]!; });
}

/** 正十七邊形。中間那幾步的點都擠在圓心旁邊，所以鏡頭先推進去，畫完再退出來 */
function heptadecagon(g: G, { w, top, floor }: Board, cx: number, cy: number, R: number, t: number) {
  const now = t / STROKE, last = plan.steps.length;
  const near = ease.inOutCubic(clamp(Math.min(now - 0.9, last - 1 - now) / 0.5, 0, 1));
  const z = lerp(1, 1.75, near), at = ([x, y]: P) => [cx + (x - 0.4 * near) * R * z, cy - (y - 0.16 * near) * R * z] as const;
  g.save();
  g.beginPath();
  g.rect(0, top, w, floor - top);
  g.clip();

  const done = t >= WALKED, quiet = t > DRAWN ? clamp(1 - (t - DRAWN) / 1.2, 0.25, 1) : 1;
  plan.steps.forEach(({ marks }, s) => {
    const k = clamp(now - s, 0, 1);
    if (k <= 0) return;
    marks.forEach((m, i) => {
      // 同一步的幾筆排隊畫，最後留一點時間看
      const p = clamp((k * 1.25 - i / marks.length) * marks.length, 0, 1);
      if (p <= 0) return;
      g.globalAlpha = s === 0 && m.kind === 'arc' ? 1 : quiet;
      stroke(g, m, at, R * z, p, k < 1, s === 0 ? NIGHT.steel : NIGHT.dim);
    });
  });
  g.globalAlpha = 1;

  // 圓規踩點
  const hops = clamp((t - DRAWN - 0.2) / PACE, 0, 17), full = Math.floor(hops);
  if (hops > 0) {
    if (done) {
      const e = clamp((t - WALKED) / 0.5, 0, 1), all = Array.from({ length: 17 }, (_, i) => at(corner(17, i)));
      g.globalAlpha = 0.25 * e;
      poly(g, all, NIGHT.yellow);
      g.globalAlpha = 1;
      g.strokeStyle = NIGHT.yellow;
      g.lineWidth = 4;
      g.lineJoin = 'round';
      g.beginPath();
      for (let i = 0; i <= Math.ceil(17 * e); i++) { const [x, y] = all[i % 17]!; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = NIGHT.yellow;
    g.globalAlpha = done ? 0.35 : 0.8;
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i <= full; i++) { const [x, y] = at(corner(17, WALK[i]!)); if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.stroke();
    g.globalAlpha = 1;
    for (let i = 0; i <= full; i++) dot(g, ...at(corner(17, WALK[i]!)), 5, NIGHT.yellow);
    if (!done && full < 17) {
      const a = corner(17, WALK[full]!), b = corner(17, WALK[full + 1]!), e = ease.inOutQuad(hops - full);
      const [ax, ay] = at(a), [bx, by] = at(b);
      compass(g, ax, ay, lerp(ax, bx, e), lerp(ay, by, e) - Math.sin(e * Math.PI) * 10, R);
    }
  }
  g.restore();
}

function stroke(g: G, m: Mark, at: (p: P) => readonly [number, number], R: number, p: number, live: boolean, color: string) {
  if (m.kind === 'dot') {
    const [x, y] = at(m.at);
    dot(g, x, y, 5 * p, NIGHT.yellow);
    if (m.name) text(g, m.name, x + (m.name === 'F' ? -13 : 13), y + (m.at[1] ? -13 : 15), 18, NIGHT.yellow);
  } else if (m.kind === 'line') {
    const a = at(m.a), b = at(m.b), x = lerp(a[0], b[0], p), y = lerp(a[1], b[1], p);
    // 尺：沒有刻度，只負責直
    if (live && p < 1) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / long) * 16, ny = ((b[0] - a[0]) / long) * 16;
      g.save();
      g.globalAlpha *= 0.2;
      poly(g, [[a[0], a[1]], [b[0], b[1]], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], NIGHT.cream);
      g.restore();
    }
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(x, y);
    g.stroke();
  } else {
    const [x, y] = at(m.c), r = m.r * R, e = ease.inOutQuad(p), to = lerp(m.from, m.to, e);
    ring(g, x, y, r, color, 2, m.from, to);
    if (live && p < 1) compass(g, x, y, x + Math.cos(to) * r, y - Math.sin(to) * r, R);
  }
}

/** 一支圓規：針腳在 (ax, ay)，筆尖在 (bx, by)，頭永遠在上面 */
function compass(g: G, ax: number, ay: number, bx: number, by: number, R: number) {
  const half = Math.hypot(bx - ax, by - ay) / 2, leg = Math.max(R * 0.62, half * 1.12), up = Math.sqrt(leg * leg - half * half);
  let nx = half ? (by - ay) / (half * 2) : 0, ny = half ? -(bx - ax) / (half * 2) : -1;
  if (ny > 0 || (ny === 0 && nx < 0)) { nx = -nx; ny = -ny; }
  // 筆尖轉到正上方時，頭會左右翻面；拉回上面一點就看不出來
  const hx = (ax + bx) / 2 + nx * up, hy = (ay + by) / 2 + ny * up;
  g.lineCap = 'round';
  for (const [x, y, color] of [[ax, ay, NIGHT.steel], [bx, by, NIGHT.cream]] as const) {
    g.strokeStyle = color;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(hx, hy);
    g.lineTo(x, y);
    g.stroke();
  }
  dot(g, hx, hy, 9, NIGHT.red);
  dot(g, bx, by, 4, NIGHT.yellow);
}
