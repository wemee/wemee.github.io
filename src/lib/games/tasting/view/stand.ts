/**
 * 看樣子用的頁面：真的規則、真的電腦客人、固定 seed，想看哪一刻就快轉到哪一刻。
 * 網址參數：
 *   scene=day|sale|closing、seed、freeze=秒（跑到那一秒停住）
 *   until=事件名（caught、coupon、deal、special、cleared…，state= 也可以）、nth=第幾次、after=之後幾秒停住
 *   xray、only=店員、focus=倍率（fx、fy 指定看哪一格）、full=0..1（硬把客人撐圓）、bags、tier、hold、bare（不留介面的位置）
 */
import { createCustomer, HABITS } from '../customer';
import { FLOORS } from '../maps';
import { TICKS } from '../rules';
import { TastingCore } from '../TastingCore';
import type { ClerkId, GameEvent, Look, PlayFrame, Scene } from '../types';
import { createView, type Tier } from './index';

const LEVEL: Record<Scene, number> = { day: 0, sale: 1, closing: 2 };
/** 快轉時最後這幾秒要真的畫，動畫與特效才接得上 */
const WARM = 1.6;

export async function mountStand(host: HTMLElement) {
  const q = new URLSearchParams(location.search), num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
  const scene = (q.get('scene') ?? 'day') as Scene, level = LEVEL[scene], seed = num('seed', 4), zoom = num('focus', 0);
  const state = q.get('until') ?? q.get('state'), until = state === 'haggle' ? 'coupon' : state === 'play' ? null : state;
  const view = createView(host); view.load(FLOORS[level], scene);
  if (q.has('tier')) { view.tier = num('tier', 0) as Tier; view.auto = false; }
  if (q.has('freeze') || until || q.has('hold')) view.auto = false;
  const inset = () => view.frame(q.has('bare') ? { top: 0, right: 0, bottom: 0, left: 0 } : host.clientWidth < host.clientHeight ? { top: 64, right: 0, bottom: 150, left: 0 } : { top: 56, right: 0, bottom: 80, left: 0 });

  const core = new TastingCore({ seed, level });
  let customer = createCustomer(seed, HABITS.demo), now = core.getState(), before = now, rest = 0, run = 0;
  const shape = (f: PlayFrame): PlayFrame => (q.has('full') || q.has('bags') ? { ...f, shopper: { ...f.shopper, full: num('full', f.shopper.full), bags: num('bags', f.shopper.bags ?? 0) } } : f);
  /** 走一步。被攔下、清光之後停一下再接著玩；錢花完就換一個 seed 重來 */
  const step = (): GameEvent[] => {
    before = now;
    const { observation, info } = core.step(customer.act(core.peek()));
    now = shape(observation);
    if (now.phase !== 'ready' && now.phase !== 'play' && ++rest > 3 * TICKS) {
      rest = 0;
      if (core.done) { core.setSeed(seed + ++run); core.reset(); customer = createCustomer(seed + run, HABITS.demo); } else core.next();
      now = before = shape(core.getState());
    }
    return info!.events as GameEvent[];
  };

  const look: Look = { xray: num('xray', 0), focus: null, only: q.has('only') ? (q.get('only')!.split(',') as ClerkId[]) : null };
  const aim = () => { if (zoom) look.focus = { x: num('fx', now.shopper.x), y: num('fy', now.shopper.y), zoom }; };
  await view.ready; inset(); addEventListener('resize', () => { view.resize(); inset(); });

  const frozen = q.has('freeze') || !!until;
  if (frozen) {
    // 先空跑一遍找出停在第幾步，再重來一次只畫最後那一小段
    let stop = Math.round(num('freeze', 0) * TICKS), nth = num('nth', 1);
    if (until && until !== 'cleared') {
      let t = 0;
      while (t < 240 * TICKS && nth > 0) { t++; for (const e of step()) if (e.type === until && t >= stop) nth--; }
      stop = t + Math.round(num('after', 0.6) * TICKS); rest = run = 0; core.setSeed(seed); core.reset(); customer = createCustomer(seed, HABITS.demo); now = before = shape(core.getState());
    }
    for (let i = 1; i <= stop; i++) {
      const events = step();
      if (i > stop - WARM * TICKS) { events.forEach((e) => view.play(e)); aim(); view.draw(before, now, 1, 1 / TICKS, { ...look, cut: i <= stop - WARM * TICKS + 1 }); }
    }
    if (until === 'cleared') {
      now = before = { ...now, phase: 'cleared', food: new Uint8Array(now.food.length), left: 0, shopper: { ...now.shopper, moving: false, full: 1 } };
      view.play({ type: 'cleared' }); for (let i = 0; i < num('after', 0.6) * TICKS; i++) { aim(); view.draw(now, now, 1, 1 / TICKS, look); }
    }
  }
  let last = performance.now(), owed = 0, manual = frozen;
  const loop = (t: number) => {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (manual) view.draw(now, now, 1, 0, look);
    else { owed += dt; while (owed >= 1 / TICKS) { step().forEach((e) => view.play(e)); owed -= 1 / TICKS; } aim(); view.draw(before, now, owed * TICKS, dt, look); }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  host.dataset.ready = '1';

  /** 手動往前幾步（連拍用） */
  const advance = (n: number) => { manual = true; for (let i = 0; i < n; i++) { step().forEach((e) => view.play(e)); aim(); view.draw(before, now, 1, 1 / TICKS, look); } };
  const gl = view.renderer.getContext(), px = new Uint8Array(4);
  /** 每畫一張就讀一個像素逼 GPU 做完，量到的是整張真正的時間 */
  const bench = (n = 120) => {
    const ms: number[] = [];
    for (let i = 0; i < n; i++) { const t = performance.now(); advance(1); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(performance.now() - t); }
    ms.sort((a, b) => a - b); const r = view.renderer.info.render;
    return { avg: +(ms.reduce((a, b) => a + b) / n).toFixed(2), p95: +ms[Math.floor(n * 0.95)].toFixed(2), calls: r.calls, triangles: r.triangles, programs: view.renderer.info.programs?.length, tier: view.tier };
  };
  Object.assign(window, { __work: { view, look, core, bench, advance, step, frame: () => now, /** 硬塞一張畫面（試特賣、表情這些等不到的時刻） */ swap: (f: PlayFrame) => { now = before = f; } } });
}
