/**
 * 看樣子用的假驅動：人會走、會轉彎、會吃，target／path／via 填得像真的，但不是遊戲規則。
 * 網址參數：scene、xray、state（play／haggle／caught）、freeze（跑到第幾秒停）、focus（推近幾倍）、tier、only。
 */
import { createRng } from '@/lib/kit';
import { STEP, type Clerk, type ClerkId, type Dir, type Floor, type Frame, type GameEvent, type Look, type Order, type Scene, type Spot } from '../types';
import { createView, type Tier } from './index';

export const B1: Floor = {
  id: 'b1',
  rows: [
    '###################', '#o.......#.......o#', '#.###.##.#.##.###.#', '#.#...##...##...#.#', '#.#.#.##.#.##.#.#.#', '#...#....#....#...#', '###.####.#.####.###',
    '#.................#', '#.###.###-###.###.#', 'T.....#HHHHH#.....T', '#.###.#######.###.#', '#.................#', '###.#.###.###.#.###', '#...#.........#...#',
    '#.#####.###.#####.#', '#........S........#', '#.##.#.#####.#.##.#', '#o##.#...#...#.##o#', '#.##.###.#.###.##.#', '#.................#', '###################',
  ],
  stalls: { jerky: { x: 17, y: 0 }, mochi: { x: 1, y: 0 }, milk: { x: 17, y: 20 }, orange: { x: 1, y: 20 } },
};
const W = B1.rows[0].length, H = B1.rows.length;
const open = (x: number, y: number) => { const t = B1.rows[y]?.[(x + W) % W]; return !!t && !'#H-'.includes(t); };
const wrap = (x: number) => (x + W) % W;

interface Walker { cx: number; cy: number; dir: Dir; t: number; speed: number }
const where = (w: Walker): Spot => ({ x: w.cx + STEP[w.dir].x * w.t, y: w.cy + STEP[w.dir].y * w.t });
const ways = (x: number, y: number, back: Dir) => ([0, 1, 2, 3] as Dir[]).filter((d) => d !== back && open(x + STEP[d].x, y + STEP[d].y));
/** 離目標直線最近的那一邊；平手照上左下右 */
const greedy = (x: number, y: number, dir: Dir, goal: Spot): Dir => {
  const back = ((dir + 2) % 4) as Dir, list = ways(x, y, back);
  return list.reduce((a, b) => { const d = (k: Dir) => (x + STEP[k].x - goal.x) ** 2 + (y + STEP[k].y - goal.y) ** 2; return d(b) < d(a) ? b : a; }, list[0] ?? back);
};

const ORDERS: Record<ClerkId, Order> = { jerky: 'chase', mochi: 'ahead', milk: 'flank', orange: 'shy' };
const IDS: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];

export async function mountStand(host: HTMLElement) {
  const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
  const scene = (q.get('scene') ?? 'day') as Scene, state = q.get('state') ?? 'play', freeze = num('freeze', 0), zoom = num('focus', 0);
  const view = createView(host); view.load(B1, scene);
  if (q.has('tier')) { view.tier = num('tier', 0) as Tier; view.auto = false; }
  if (freeze || q.has('hold')) view.auto = false;
  const inset = () => view.frame(host.clientWidth < host.clientHeight ? { top: 96, right: 0, bottom: 190, left: 0 } : { top: 8, right: 0, bottom: 8, left: 0 });

  const rng = createRng(num('seed', 4)), food = new Uint8Array(W * H); let total = 0;
  B1.rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '.' || c === 'o') { food[y * W + x] = c === 'o' ? 2 : 1; total++; } }));
  const me: Walker = { cx: 9, cy: 15, dir: 1, t: 0, speed: 5.4 }; let chew = 0, left = total, tick = 0, held = false;
  const staff: Record<ClerkId, Walker> = { jerky: { cx: 9, cy: 7, dir: 1, t: 0, speed: 5 }, mochi: { cx: 3, cy: 11, dir: 3, t: 0, speed: 4.9 }, milk: { cx: 13, cy: 13, dir: 1, t: 0, speed: 4.8 }, orange: { cx: 2, cy: 19, dir: 3, t: 0, speed: 4.7 } };
  const events: GameEvent[] = [];
  const advance = (w: Walker, dt: number, choose: () => Dir, arrive?: () => void) => {
    w.t += w.speed * dt;
    while (w.t >= 1) { w.t -= 1; w.cx = wrap(w.cx + STEP[w.dir].x); w.cy += STEP[w.dir].y; arrive?.(); w.dir = choose(); }
  };
  const goal = (id: ClerkId): { target: Spot; via: Clerk['via'] } => {
    const p = { x: me.cx, y: me.cy }, d = STEP[me.dir], s = staff[id];
    if (id === 'jerky') return { target: p, via: null };
    if (id === 'mochi') return { target: { x: p.x + d.x * 4, y: p.y + d.y * 4 }, via: null };
    if (id === 'milk') { const mid = { x: p.x + d.x * 2, y: p.y + d.y * 2 }, j = where(staff.jerky); return { target: { x: Math.round(mid.x * 2 - j.x), y: Math.round(mid.y * 2 - j.y) }, via: { from: j, mid } }; }
    return { target: Math.hypot(s.cx - p.x, s.cy - p.y) > 8 ? p : B1.stalls.orange, via: null };
  };
  const near = () => {
    // 往最近還有東西吃的方向走，碰到店員就先避開
    const back = ((me.dir + 2) % 4) as Dir, list = ways(me.cx, me.cy, back), score = (d: Dir) => {
      let x = me.cx, y = me.cy, v = rng.range(0, 0.4);
      for (let i = 1; i < 9; i++) { x = wrap(x + STEP[d].x); y += STEP[d].y; if (!open(x, y)) break; if (food[y * W + x]) v += 1.4 / i; for (const id of IDS) if (Math.hypot(staff[id].cx - x, staff[id].cy - y) < 2) v -= 2.2 / i; }
      return v;
    };
    return list.length ? list.map((d) => [score(d), d] as const).reduce((a, b) => (b[0] > a[0] ? b : a))[1] : back;
  };
  /** 被攔下來的樣子：肉乾姐站到客人正前方 */
  const stop = () => { const d = STEP[me.dir], s = staff.jerky, free = open(me.cx + d.x, me.cy + d.y); me.t = 0; s.cx = me.cx + d.x * (free ? 1 : -1); s.cy = me.cy + d.y * (free ? 1 : -1); s.t = 0; s.dir = (free ? (me.dir + 2) % 4 : me.dir) as Dir; };
  const snapshot = (): Frame => ({
    tick, phase: held ? 'caught' : 'play', scene, food: food.slice(), left, total, haggle: state === 'haggle' ? 4 : 0, haggleFull: 7, caughtBy: null, special: null, resting: false,
    shopper: { ...where(me), dir: me.dir, moving: true, chew, full: Math.min(1, num('full', 0) + (total - left) / total) },
    clerks: IDS.map((id, i) => {
      const s = staff[id], g = goal(id), scared = state === 'haggle', path: Spot[] = []; let x = wrap(s.cx + STEP[s.dir].x), y = s.cy + STEP[s.dir].y, d = s.dir;
      for (let k = 0; k < 12; k++) { path.push({ x, y }); if (x === g.target.x && y === g.target.y) break; d = greedy(x, y, d, g.target); x = wrap(x + STEP[d].x); y += STEP[d].y; }
      return { id, order: ORDERS[id], ...where(s), dir: s.dir, mood: scared ? (i === 1 && q.has('ask') ? 'ask' : 'scared') : 'work', target: g.target, via: g.via, path } as Clerk;
    }),
  });
  const step = (dt: number) => {
    if (held) return;
    tick++; chew = Math.max(0, chew - dt * 2.6);
    advance(me, dt, near, () => { const i = me.cy * W + me.cx, f = food[i]; if (f) { food[i] = 0; left--; chew = 1; events.push({ type: f === 2 ? 'coupon' : 'eat', at: { x: me.cx, y: me.cy } }); } });
    for (const id of IDS) { const s = staff[id]; advance(s, dt * (state === 'haggle' ? 0.6 : 1), () => (state === 'haggle' ? rng.pick(ways(s.cx, s.cy, ((s.dir + 2) % 4) as Dir)) ?? s.dir : greedy(s.cx, s.cy, s.dir, goal(id).target))); }
    if (!left) { B1.rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === '.' || c === 'o') { food[y * W + x] = c === 'o' ? 2 : 1; } })); left = total; }
  };

  const look: Look = { xray: num('xray', 0), focus: null, only: q.has('only') ? (q.get('only')!.split(',') as ClerkId[]) : null };
  await view.ready; inset(); addEventListener('resize', () => { view.resize(); inset(); });
  let before = snapshot(), now = before;
  const aim = () => { const s = now.shopper; if (zoom) look.focus = { x: q.has('fx') ? num('fx', 0) : s.x, y: q.has('fy') ? num('fy', 0) : s.y, zoom }; };
  const run = (dt: number) => { before = now; step(dt); now = snapshot(); events.splice(0).forEach((e) => view.play(e)); };
  if (freeze) {
    const n = Math.round(freeze * 60);
    for (let i = 0; i < n; i++) { run(1 / 60); if (state === 'caught' && i === n - 40) { stop(); before = now = snapshot(); held = true; view.play({ type: 'caught', at: now.shopper, clerk: 'jerky' }); } if (i > n - 75) { aim(); view.draw(before, now, 1, 1 / 60, look); } }
    if (q.has('pop')) { view.play({ type: q.get('pop') as 'coupon', at: now.shopper } as GameEvent); for (let i = 0; i < 9; i++) view.draw(now, now, 1, 1 / 60, look); }
  }
  let last = performance.now(), owed = 0, manual = false;
  const loop = (t: number) => {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (freeze || manual) view.draw(now, now, 1, 0, look);
    else { owed += dt; while (owed >= 1 / 60) { run(1 / 60); owed -= 1 / 60; } aim(); view.draw(before, now, owed * 60, dt, look); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  host.dataset.ready = '1';

  const gl = view.renderer.getContext(), px = new Uint8Array(4);
  /** 每畫一張就讀一個像素逼 GPU 做完，量到的是整張真正的時間 */
  const bench = (n = 120) => {
    const ms: number[] = [];
    for (let i = 0; i < n; i++) { const t = performance.now(); run(1 / 60); view.draw(before, now, 1, 1 / 60, look); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(performance.now() - t); }
    ms.sort((a, b) => a - b); const r = view.renderer.info.render;
    return { avg: +(ms.reduce((a, b) => a + b) / n).toFixed(2), p95: +ms[Math.floor(n * 0.95)].toFixed(2), calls: r.calls, triangles: r.triangles, programs: view.renderer.info.programs?.length, tier: view.tier };
  };
  /** 手動往前幾步（連拍用） */
  const forward = (n: number) => { manual = true; for (let i = 0; i < n; i++) { run(1 / 60); aim(); view.draw(before, now, 1, 1 / 60, look); } };
  Object.assign(window, { __work: { view, look, bench, advance: forward, frame: () => now } });
}
