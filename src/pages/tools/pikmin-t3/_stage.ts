/**
 * 土裡那群菇的動作：掉進去、鑽到定位、每秒往上頂一下、衝出來、被拔走。
 * 該站哪裡由 layout.ts 算，這裡只負責動起來；不記時間也不碰存檔。
 */
import { clamp, createLoop, createParticles, createShake, createSpring, damp, fitCanvas, lerp, reducedMotion } from '@/lib/kit';
import { drawScene, LAYERS, noise, surfaceAt, type Bump, type Land, type Sprite } from '@/lib/pikmin/ground';
import { deepestFor, depthOf, layout, opennessOf, type Guest, type Plan, type Room, type Spot, type Type } from '@/lib/pikmin/layout';
import { heightOf, type Face } from '@/lib/pikmin/mushrooms';
import { HOT } from '@/lib/pikmin/time';

export interface View extends Pick<Room, 'covered' | 'wide' | 'stars' | 'words'> {
  items: Guest[];
  rule: boolean;
}

export interface Placed {
  id: number;
  x: number;
  /** 頭頂 */
  top: number;
  /** 「幾分幾秒」的中心 */
  middle: number;
  height: number;
  size: number;
  out: boolean;
  label: Spot['label'];
  /** 還在動、或太深看不到：字先不出現 */
  quiet: boolean;
  below: boolean;
  text: number;
  /** 字最多可以多寬 */
  room: number;
}

export interface StageOptions {
  read(): View;
  place(placed: Placed[], plan: { type: Type; below: number; limit: number }): void;
  /** 砸到地上，準備往下鑽 */
  onLand(depth: number, seconds: number): void;
  onBurst(id: number): void;
}

type Phase = 'fall' | 'dig' | 'grow' | 'burst' | 'stand' | 'fly';

interface Actor extends Guest {
  x: number;
  /** 埋著的是身體中心，站著的是腳底 */
  y: number;
  size: number;
  open: number;
  phase: Phase;
  t: number;
  from: number;
  stretch: ReturnType<typeof createSpring>;
  /** 往上頂的那一下，幾 px */
  heave: ReturnType<typeof createSpring>;
  /** 頭把地面頂起來多高；冒出來以後土堆在原地塌下去 */
  lift: number;
  hole: number;
  lean: number;
  pull: number;
  vy: number;
  awake: number;
  kicked: number;
}

const DIRT = ['#5d3826', '#4c2d21', '#6b4330', '#7a4f38', '#3d241e'];

export function createStage(box: HTMLElement, options: StageOptions) {
  const calm = reducedMotion();
  const view2d = fitCanvas(box.querySelector('canvas')!, { onResize: () => loop.step(0) });
  const actors = new Map<number, Actor>();
  const columns = new Map<number, number>();
  const dirt = createParticles(160);
  const shake = createShake({ max: 9 });
  const falling = new Set<number>();
  let land: Land & { row: number } = { width: 0, height: 0, ground: 0, lines: LAYERS.map(() => 0), limit: 0, row: 0 };
  let plan: Plan | undefined;
  let view: View;
  let bumps: Bump[] = [];
  let clock = 0;
  let still = 0;
  let pointer: { x: number; y: number } | null = null;

  const tallOf = (a: Actor) => (heightOf(a.kind, a.open) * a.size) / 100;
  const spray = (x: number, y: number, count: number, power: number, spread = 1.5) =>
    dirt.burst({ x, y, count, angle: -Math.PI / 2, spread, speed: [power * 0.3, power], color: DIRT, size: [2.5, 8], life: [0.5, 1.1], gravity: 1500, spin: [-9, 9] });

  function update(dt: number): void {
    view = options.read();
    const { width, height } = view2d;
    if (!width) return;
    clock += dt;
    const now = (plan = layout(view.items, { ...view, width, height, columns }));
    const fresh = land.width === 0;
    const glide = (from: number, to: number) => (fresh || calm ? to : damp(from, to, 7, dt));
    land = {
      width,
      height,
      ground: glide(land.ground, now.ground),
      row: glide(land.row, now.row),
      lines: land.lines.map((y, i) => glide(y, now.lines[i])),
      limit: now.limit,
    };
    // 地面還在移動的時候，整片土要跟著它走
    const sink = land.ground - now.ground;
    const next = view.items.find((i) => i.left > 0);
    let moving = Math.abs(sink) > 0.5 || land.lines.some((y, i) => Math.abs(y - now.lines[i]) > 0.5);

    const seen = new Set<number>();
    for (const item of view.items) {
      seen.add(item.id);
      const spot = now.spots.get(item.id)!;
      if (spot.column !== undefined) columns.set(item.id, spot.column);
      let a = actors.get(item.id);
      if (!a) {
        const drop = falling.delete(item.id) && !calm;
        a = {
          ...item,
          x: spot.x,
          y: drop ? -40 : spot.y,
          size: drop ? spot.size : 0,
          open: drop ? 0 : opennessOf(item.left),
          phase: drop ? 'fall' : item.left > 0 ? 'grow' : 'stand',
          t: 0,
          from: 0,
          stretch: createSpring({ value: 1, hz: 4.2, damping: 0.28 }),
          heave: createSpring({ hz: 4, damping: 0.35 }),
          lift: 0,
          hole: spot.x,
          lean: 0,
          pull: 0,
          vy: 0,
          awake: 0,
          kicked: 0,
        };
        actors.set(item.id, a);
      }
      a.left = item.left;
      a.kind = item.kind;
      if (a.phase === 'fly') continue;

      if (item.left > 0) {
        const hot = item.left < HOT;
        const y = spot.y + sink;
        if (a.phase === 'burst' || a.phase === 'stand') {
          a.phase = 'grow'; // 重新對時，又埋回去
          a.y -= tallOf(a) / 2;
        }
        if (a.phase === 'fall') {
          a.t += dt;
          const p = Math.min(a.t / 0.34, 1);
          a.x = spot.x;
          a.y = lerp(-40, land.ground, p * p);
          a.lean = (1 - p) * 5;
          if (p === 1) {
            const depth = depthOf(item.left, deepestFor([item.left]));
            a.phase = 'dig';
            a.t = 0;
            a.from = a.y;
            a.vy = 0.32 + depth * 0.55;
            a.lean = 0;
            spray(a.x, land.ground, 16, 420);
            shake.hit(0.34);
            options.onLand(depth, a.vy);
          }
        } else if (a.phase === 'dig') {
          a.t += dt;
          const p = Math.min(a.t / a.vy, 1);
          a.y = lerp(a.from, y, 1 - (1 - p) ** 3);
          a.x = spot.x;
          a.lean = Math.sin(a.t * 40) * 0.16 * (1 - p);
          a.size = damp(a.size, spot.size, 5, dt);
          if (p === 1) {
            a.phase = 'grow';
            a.stretch.kick(-5);
          }
        } else {
          moving ||= Math.abs(a.x - spot.x) > 0.5 || Math.abs(a.y - y) > 0.5 || Math.abs(a.size - spot.size) > 0.5;
          a.x = calm ? spot.x : damp(a.x, spot.x, 5, dt);
          a.y = calm ? y : damp(a.y, y, 7, dt);
          a.size = calm ? spot.size : damp(a.size, spot.size, 7, dt);
          a.lean = damp(a.lean, 0, 10, dt);
        }
        a.open = damp(a.open, opennessOf(item.left), 6, dt);
        // 每秒往上頂一下，剩越少頂得越用力
        const beat = Math.ceil(item.left);
        if ((item === next || spot.zone === 'rise') && beat !== a.kicked && !calm) {
          a.kicked = beat;
          a.stretch.kick(hot ? 3.4 : 1.1);
          if (spot.zone === 'rise') {
            a.heave.kick(70);
            if (item.left < 11) {
              shake.hit(0.3);
              spray(a.x, land.ground - a.lift, 4, 190, 2);
            }
          }
        }
        a.heave.update(dt);
        const lift = a.phase === 'grow' ? Math.max(0, land.ground - (a.y - tallOf(a) / 2 - a.heave.value) + 10) : 0;
        a.lift = calm ? lift : damp(a.lift, lift, 24, dt);
        a.hole = a.x;
      } else {
        if (a.phase !== 'burst' && a.phase !== 'stand') {
          const live = item.left > -3 && !calm;
          a.phase = live ? 'burst' : 'stand';
          a.t = 0;
          if (live) {
            spray(a.x, land.ground, 46, 860, 1.9);
            shake.hit(1);
            a.stretch.value = 1.5;
            a.stretch.kick(9);
            options.onBurst(item.id);
          }
        }
        a.t += dt;
        a.open = damp(a.open, 1, 14, dt);
        const hero = a.phase === 'burst';
        if (hero && a.t > 1.25) a.phase = 'stand';
        a.size = damp(a.size, hero ? spot.hero : spot.size, hero ? 20 : 6, dt);
        const before = a.x;
        a.x = damp(a.x, spot.x, 5, dt);
        a.lean = damp(a.lean, clamp((a.x - before) / dt / 900, -0.3, 0.3), 12, dt);
        a.lift = damp(a.lift, 0, 14, dt);
        // 旁邊有人在頂地面，站著的也會被墊高
        a.y = surfaceAt(a.x, land, bumps) + 5;
      }
      a.stretch.update(dt);
      a.awake = Math.max(0, a.awake - dt);
    }

    for (const [id, a] of actors) {
      if (seen.has(id) && a.phase !== 'fly') continue;
      if (a.phase !== 'fly') {
        // 沒經過 pluck 就不見的（挖掉、示範結束）：縮回去
        columns.delete(id);
        a.size = damp(a.size, 0, 14, dt);
        a.lift = damp(a.lift, 0, 14, dt);
        if (a.size < 1) actors.delete(id);
        continue;
      }
      a.vy += 900 * dt;
      a.y += a.vy * dt;
      a.x += a.pull * dt;
      a.lean += 5 * dt;
      a.stretch.update(dt);
      if (a.y < -200 || a.y > land.ground + 120) actors.delete(id);
    }

    bumps = [...actors.values()].filter((a) => a.lift > 0.5).map((a) => ({ x: a.hole, lift: a.lift, wide: Math.max(44, a.size * 0.8) }));
    dirt.update(dt);

    const busy = moving || dirt.count > 0 || bumps.length > 0 || [...actors.values()].some((a) => a.phase !== 'grow' || Math.abs(a.stretch.velocity) > 0.05);
    still = busy ? 0 : still + 1;

    options.place(
      [...actors.values()].filter((a) => seen.has(a.id) && a.phase !== 'fly').map((a) => {
        const spot = now.spots.get(a.id)!;
        const out = a.phase === 'burst' || a.phase === 'stand';
        const tall = tallOf(a);
        return {
          id: a.id,
          x: a.x,
          top: (out ? a.y - tall : a.y - tall / 2 - a.heave.value) - a.pull * 0.4,
          middle: a.y,
          height: tall,
          size: a.size,
          out,
          label: spot.label,
          quiet: a.phase === 'fall' || a.phase === 'dig' || a.phase === 'burst' || spot.label === 'none',
          below: spot.zone === 'below',
          text: spot.text - spot.x,
          room: spot.room,
        };
      }),
      now,
    );
  }

  const faceOf = (a: Actor): Face => {
    if (a.phase === 'burst') return 'joy';
    if (a.phase === 'stand' || a.phase === 'fly') return a.pull > 14 ? 'push' : (clock * 0.7 + noise(a.id) * 3) % 3 < 0.09 ? 'blink' : 'awake';
    if (a.left < HOT || a.phase === 'dig' || a.phase === 'fall') return 'push';
    return a.awake > 0 ? 'awake' : 'sleep';
  };

  function render(_alpha: number, frame: number): void {
    // 沒事發生的時候一秒畫 20 張就好，這一頁會在路上開很久
    if (still > 30 && Math.round(clock * 60) % 3) return;
    shake.update(frame);
    const g = view2d.ctx;
    view2d.clear();
    if (!land.width) return;
    const sprites: Sprite[] = [...actors.values()]
      .sort((a, b) => Number(a.phase === 'fly') - Number(b.phase === 'fly') || b.left - a.left)
      .filter((a) => a.size > 1)
      .map((a) => {
        const buried = a.phase === 'grow' || a.phase === 'dig';
        const breath = calm ? 1 : 1 + Math.sin(clock * 1.7 + a.id * 1.3) * (buried ? 0.022 : 0.03);
        const stretch = Math.max(0.55, a.stretch.value * breath + a.pull / 170);
        const foot = buried || a.phase === 'fall' ? a.y + tallOf(a) / 2 - a.heave.value : a.y;
        return {
          kind: a.kind,
          x: a.x,
          y: foot - (a.phase === 'fly' ? 0 : a.pull * 0.12),
          size: a.size,
          open: a.open,
          face: faceOf(a),
          look: !buried && pointer ? { x: clamp((pointer.x - a.x) / 160, -1, 1), y: clamp((pointer.y - foot + a.size) / 160, -1, 1) } : { x: 0, y: 0 },
          stretch,
          lean: a.lean + (buried || calm ? 0 : Math.sin(clock * 1.3 + a.id) * 0.025),
          buried,
          seed: (a.id % 97) + 1,
          airborne: a.phase === 'fall' || a.phase === 'fly',
        };
      });
    const clods: { x: number; y: number; size: number; turn: number; color: string; alpha: number }[] = [];
    dirt.each((p, t) => p.y < land.ground + 12 && clods.push({ x: p.x, y: p.y, size: p.size, turn: p.rotation, color: p.color, alpha: 1 - t ** 4 }));
    drawScene(g, {
      land,
      sprites,
      bumps,
      clods,
      shake,
      rule: view.rule,
      ruler: view.wide ? 40 : 8,
      font: "'Noto Sans TC','PingFang TC','Microsoft JhengHei',sans-serif",
    });
  }

  const loop = createLoop({ element: box, update, render });
  box.addEventListener('pointermove', (event) => {
    pointer = view2d.point(event);
    still = 0;
  });
  loop.start();

  return {
    loop,
    actors,
    get land() {
      return land;
    },
    get plan() {
      return plan;
    },
    /** 下次看到這朵的時候，從天上掉下來 */
    dropIn: (id: number) => void falling.add(id),
    poke(id: number) {
      const a = actors.get(id);
      if (!a) return;
      a.awake = 1.4;
      a.stretch.kick(6);
      still = 0;
    },
    /** 只是睜眼看一下 */
    wakeUp(id: number) {
      const a = actors.get(id);
      if (a) a.awake = 1;
      still = 0;
    },
    /** 有人在敲土。敲到空中回 false */
    startle(event: { clientX: number; clientY: number }): boolean {
      const at = view2d.point(event);
      if (at.y < land.ground - 4) return false;
      for (const a of actors.values()) {
        const near = 1 - Math.hypot(a.x - at.x, a.y - at.y) / 230;
        if (near <= 0) continue;
        a.awake = 0.8 + near;
        a.stretch.kick(near * 6);
      }
      still = 0;
      return true;
    },
    /** 手指往上拉了幾 px */
    pull(id: number, px: number) {
      const a = actors.get(id);
      if (a) a.pull = Math.max(0, px);
    },
    pluck(id: number) {
      const a = actors.get(id);
      if (!a) return;
      a.phase = 'fly';
      a.vy = -1150;
      a.pull = (noise(clock) - 0.5) * 260;
      a.stretch.kick(-8);
      spray(a.x, land.ground, 18, 460);
      // 換一個號碼，同一個坑馬上又種下去才不會抓到正在飛的這朵
      actors.delete(id);
      columns.delete(id);
      actors.set(-1 - Math.floor(clock * 1000), a);
    },
    wake: () => (still = 0),
  };
}
