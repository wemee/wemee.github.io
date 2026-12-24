/**
 * 土裡那群菇的動作：掉進去、鑽到定位、每秒往上頂一下、衝出來、被拔走。
 * 它只照 app 給的「還剩幾秒」演，不記時間也不碰存檔。
 */
import { clamp, createLoop, createParticles, createShake, createSpring, damp, fitCanvas, lerp, reducedMotion } from '@/lib/kit';
import { arrange, deepestFor, depthOf, drawScene, noise, opennessOf, yOf, type Bump, type Land, type Sprite } from '@/lib/pikmin/ground';
import { heightOf, type Face } from '@/lib/pikmin/mushrooms';
import { HOT } from '@/lib/pikmin/time';

export interface Item {
  id: number;
  kind: number;
  /** 還有幾秒，負的是冒出來多久了 */
  left: number;
}

export interface View {
  /** 照時間排好，已經冒的在前面 */
  items: Item[];
  /** 畫面底下被鍵盤或按鈕蓋住幾 px */
  covered: number;
  wide: boolean;
  /** 天空正在講的那朵（剛冒出來） */
  star: number | null;
  rule: boolean;
}

export interface Placed {
  id: number;
  x: number;
  /** 頭頂 */
  top: number;
  height: number;
  size: number;
  out: boolean;
  /** 正在鑽，或天空已經用大字寫著它：旁邊的字先不出現 */
  quiet: boolean;
  /** 字最多可以多寬 */
  room: number;
}

export interface StageOptions {
  read(): View;
  place(placed: Placed[]): void;
  /** 砸到地上，準備往下鑽 */
  onLand(depth: number, seconds: number): void;
  onBurst(id: number): void;
}

type Phase = 'fall' | 'dig' | 'grow' | 'burst' | 'stand' | 'fly';

interface Actor extends Item {
  x: number;
  top: number;
  size: number;
  open: number;
  phase: Phase;
  t: number;
  from: number;
  column?: number;
  stretch: ReturnType<typeof createSpring>;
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
  const dirt = createParticles(160);
  const shake = createShake({ max: 9 });
  const bulge = createSpring({ hz: 4, damping: 0.35 });
  const falling = new Set<number>();
  let land: Land = { width: 0, height: 0, ground: 0, deepest: 0, floor: 0 };
  let bumps: Bump[] = [];
  let bumpX = 0;
  let clock = 0;
  let still = 0;
  let pointer: { x: number; y: number } | null = null;

  // 手機鍵盤打開時土只剩一小截，天空讓一點給它
  const groundOf = (wide: boolean, height: number, cramped: boolean) =>
    wide ? clamp(height * 0.42, 280, 470) : height < 440 ? height * 0.47 : clamp(height * 0.3, 200, 236) - (cramped ? 18 : 0);

  const spray = (x: number, y: number, count: number, power: number, spread = 1.5) =>
    dirt.burst({ x, y, count, angle: -Math.PI / 2, spread, speed: [power * 0.3, power], color: DIRT, size: [2.5, 8], life: [0.5, 1.1], gravity: 1500, spin: [-9, 9] });

  function update(dt: number): void {
    const view = options.read();
    const { width, height } = view2d;
    if (!width) return;
    clock += dt;
    const S = view.wide ? clamp(height * 0.125, 76, 118) : width < 350 || height < 440 ? 48 : width > 600 ? 78 : view.items.length > 6 ? 50 : 60;
    // 手機開著鍵盤時天空矮了一截，站著的菇要縮一點才不會頂到大數字
    const cramped = !view.wide && view.covered > 200;
    const gutter = view.wide ? 116 : width < 350 ? 44 : 52;
    const columns = Math.max(2, Math.floor((width - gutter) / 215));
    const columnWidth = (width - gutter) / columns;

    const buriedNow = view.items.filter((i) => i.left > 0);
    const fresh = land.width === 0;
    const deepest = deepestFor(buriedNow.map((i) => i.left));
    const ground = groundOf(view.wide, height, cramped);
    const floor = Math.max(ground + 90, height - view.covered - S * 0.78 - 14);
    land = {
      width,
      height,
      ground: fresh ? ground : damp(land.ground, ground, 9, dt),
      deepest: fresh ? deepest : Math.exp(damp(Math.log(land.deepest), Math.log(deepest), 5, dt)),
      floor: fresh ? floor : damp(land.floor, floor, 9, dt),
    };

    // 下一朵在最後一分鐘移到天空空著的那一側，才不會頂到字
    const next = buriedNow[0];
    const slots = buriedNow.map((i) => ({ id: i.id, left: i.left, column: i === next && i.left < HOT ? columns - 1 : actors.get(i.id)?.column }));
    const spots = arrange(slots, land, columns, view.wide ? S * 0.98 : Math.max(54, S * 0.94));
    const standing = view.items.filter((i) => i.left <= 0).sort((a, b) => b.left - a.left);

    const seen = new Set<number>();
    for (const item of view.items) {
      seen.add(item.id);
      let a = actors.get(item.id);
      if (!a) {
        const spot = spots.get(item.id);
        const drop = falling.delete(item.id) && !calm;
        a = {
          ...item,
          x: spot ? gutter + spot.column * columnWidth + S * 0.52 : width * 0.76,
          top: drop ? -60 : (spot?.y ?? ground) + 30,
          size: drop ? S * 0.6 : 0,
          open: drop ? 0 : opennessOf(item.left),
          phase: drop ? 'fall' : item.left > 0 ? 'grow' : 'stand',
          t: 0,
          from: 0,
          stretch: createSpring({ value: 1, hz: 4.2, damping: 0.28 }),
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

      const spot = spots.get(item.id);
      if (spot) {
        a.column = spot.column;
        const hot = item.left < HOT;
        const open = opennessOf(item.left);
        const lead = item === next;
        const size = S * (0.62 + 0.38 * open) * (lead ? 1.32 : 1);
        const wobble = (noise(item.id * 5.1) - 0.5) * Math.min(26, columnWidth * 0.1);
        const x = lead && hot ? width * 0.76 : gutter + spot.column * columnWidth + S * 0.52 + wobble;
        const squeeze = hot ? bulge.value * 0.62 : 0;
        const top = Math.max(spot.y + 8, land.ground + 8) - squeeze;

        if (a.phase === 'burst' || a.phase === 'stand') a.phase = 'grow'; // 重新對時，又埋回去
        if (a.phase === 'fall') {
          a.t += dt;
          const p = Math.min(a.t / 0.34, 1);
          a.x = x;
          a.top = lerp(-70, land.ground - a.size * 0.4, p * p);
          a.lean = (1 - p) * 5;
          if (p === 1) {
            const depth = depthOf(item.left, land.deepest);
            a.phase = 'dig';
            a.t = 0;
            a.from = a.top;
            a.vy = 0.32 + depth * 0.55;
            a.lean = 0;
            spray(a.x, land.ground, 16, 420);
            shake.hit(0.34);
            options.onLand(depth, a.vy);
          }
        } else if (a.phase === 'dig') {
          a.t += dt;
          const p = Math.min(a.t / a.vy, 1);
          a.top = lerp(a.from, top, 1 - (1 - p) ** 3);
          a.lean = Math.sin(a.t * 40) * 0.16 * (1 - p);
          a.size = damp(a.size, size, 5, dt);
          if (p === 1) {
            a.phase = 'grow';
            a.stretch.kick(-5);
          }
        } else {
          a.x = damp(a.x, x, 4, dt);
          a.top = a.size < 1 ? top + 24 : damp(a.top, top, 6, dt);
          a.size = damp(a.size, size, 6, dt);
          a.lean = damp(a.lean, 0, 10, dt);
        }
        a.open = damp(a.open, open, 6, dt);
        // 每秒往上頂一下，剩越少頂得越用力
        const beat = Math.ceil(item.left);
        if (lead && beat !== a.kicked && !calm) {
          a.kicked = beat;
          a.stretch.kick(hot ? 3.4 : 1.1);
          if (hot) {
            bulge.kick(70);
            if (item.left < 11) {
              shake.hit(0.3);
              spray(a.x, land.ground - bulge.value, 4, 190, 2);
            }
          }
        }
      } else {
        const rank = standing.findIndex((i) => i.id === item.id);
        const star = view.star === item.id;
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
        const full = hero ? Math.min(land.ground * 0.82, view.wide ? 300 : 152) : S * (star ? (view.wide ? 1.75 : 1.8) : cramped ? 0.78 : 1.12);
        a.size = damp(a.size, full, hero ? 20 : 5, dt);
        const x = width * 0.76 - rank * S * 1.35;
        const before = a.x;
        a.x = damp(a.x, Math.max(S * 0.7, x), 5, dt);
        a.lean = damp(a.lean, clamp((a.x - before) / dt / 900, -0.3, 0.3), 12, dt);
        a.top = land.ground + 5 - (heightOf(a.kind, a.open) * a.size) / 100;
      }
      a.stretch.update(dt);
      a.awake = Math.max(0, a.awake - dt);
    }

    for (const [id, a] of actors) {
      if (seen.has(id) && a.phase !== 'fly') continue;
      if (a.phase !== 'fly') {
        // 沒經過 pluck 就不見的（挖掉、示範結束）：縮回去
        a.size = damp(a.size, 0, 14, dt);
        if (a.size < 1) actors.delete(id);
        continue;
      }
      a.vy += 900 * dt;
      a.top += a.vy * dt;
      a.x += a.pull * dt;
      a.lean += 5 * dt;
      a.stretch.update(dt);
      if (a.top < -260 || a.top > land.ground) actors.delete(id);
    }

    bulge.target = next && next.left < HOT ? lerp(12, view.wide ? 40 : 30, 1 - next.left / HOT) : 0;
    if (calm) bulge.value = bulge.target;
    else bulge.update(dt);
    const lead = next && actors.get(next.id);
    // 冒出來以後土堆在原地塌下去，不能跳到下一朵頭上
    if (lead && next.left < HOT) bumpX = lead.x;
    bumps = [{ x: bumpX, lift: Math.max(0, bulge.value), wide: S * 1.15 }];
    dirt.update(dt);

    const busy = dirt.count > 0 || bulge.target > 0 || [...actors.values()].some((a) => a.phase !== 'grow' || Math.abs(a.stretch.velocity) > 0.05 || a.size < S * 0.4);
    still = busy || Math.abs(land.floor - floor) > 0.5 ? 0 : still + 1;

    options.place(
      [...actors.values()].filter((a) => seen.has(a.id) && a.phase !== 'fly').map((a) => ({
        id: a.id,
        x: a.x,
        top: a.top - a.pull * 0.4,
        height: (heightOf(a.kind, a.open) * a.size) / 100,
        size: a.size,
        out: a.phase === 'burst' || a.phase === 'stand',
        quiet:
          a.phase === 'fall' ||
          a.phase === 'dig' ||
          a.phase === 'burst' ||
          (a.id === next?.id && a.left < HOT) ||
          // 鍵盤開著時：站著的字會疊到土裡的，太深的會被鍵盤切一半
          (cramped && (a.phase === 'stand' || a.top + a.size * 0.5 + 24 > height - view.covered)),
        room: a.column === columns - 1 || a.column === undefined ? width - a.x + a.size * 0.5 : columnWidth + a.size * 0.12,
      })),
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
    const wide = options.read().wide;
    const sprites: Sprite[] = [...actors.values()]
      .sort((a, b) => Number(a.phase === 'fly') - Number(b.phase === 'fly') || b.left - a.left)
      .filter((a) => a.size > 1)
      .map((a) => {
        const buried = a.phase === 'grow' || a.phase === 'dig';
        const breath = calm ? 1 : 1 + Math.sin(clock * 1.7 + a.id * 1.3) * (buried ? 0.022 : 0.03);
        const stretch = Math.max(0.55, a.stretch.value * breath + a.pull / 170);
        const tall = (heightOf(a.kind, a.open) * a.size) / 100;
        return {
          kind: a.kind,
          x: a.x,
          y: a.top + tall - (a.phase === 'fly' ? 0 : a.pull * 0.12),
          size: a.size,
          open: a.open,
          face: faceOf(a),
          look: !buried && pointer ? { x: clamp((pointer.x - a.x) / 160, -1, 1), y: clamp((pointer.y - a.top) / 160, -1, 1) } : { x: 0, y: 0 },
          stretch,
          lean: a.lean + (buried || calm ? 0 : Math.sin(clock * 1.3 + a.id) * 0.025),
          buried,
          seed: a.id % 97 + 1,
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
      rule: options.read().rule,
      ruler: wide ? 40 : 8,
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
        const near = 1 - Math.hypot(a.x - at.x, a.top + a.size * 0.3 - at.y) / 230;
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
      actors.set(-1 - Math.floor(clock * 1000), a);
    },
    wake: () => (still = 0),
  };
}
