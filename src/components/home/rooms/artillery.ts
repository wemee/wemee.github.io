/** 剪紙山水裡的一門砲。點哪裡，砲彈就想辦法落在哪裡 */
import { ArtilleryCore } from '@/lib/games/artillery/ArtilleryCore';
import { buildBackdrop, type Backdrop } from '@/lib/games/artillery/backdrop';
import { buildField, type Field } from '@/lib/games/artillery/field';
import { layoutOf, worldOf, type Layout } from '@/lib/games/artillery/layout';
import { apexOf, shotToward } from '@/lib/games/artillery/plan';
import { draw, type ActorView, type Boom, type Trace } from '@/lib/games/artillery/renderer';
import { SCENES } from '@/lib/games/artillery/scenes';
import type { Side, Vec2 } from '@/lib/games/artillery/types';
import { clamp, createParticles, createShake, damp } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { onTap, paper, type Room } from '../room';

/** 上面那條花邊給細條用的，這裡沒有細條，畫面往上推一點 */
const LIFT = 34;
/** 彈道點的間隔是 1/120 秒，飛快一點 */
const PACE = 120 * 1.15;

export function mount(box: HTMLElement): Room {
  const core = new ArtilleryCore({ seed: 11, terrain: 'tea' });
  const state = core.getState();
  const scene = SCENES.tea;
  let layout: Layout;
  let backdrop: Backdrop;
  let field: Field;
  let time = 0;
  let quiet = 2.2;
  let turn: Side = 'player';
  let aim: { side: Side; x: number; t: number; from: number; to: number; power: number } | null = null;
  let flight: { side: Side; points: Vec2[]; at: number; hit: Side | null; impact: Vec2 | null } | null = null;
  let traces: Trace[] = [];
  let booms: Boom[] = [];
  const bits = createParticles(160);
  const shake = createShake({ max: 8 });
  const actor = (side: Side): ActorView => ({ x: state.turrets[side].x, groundY: core.groundAt(state.turrets[side].x), lift: 0, tilt: 0, angle: 45, stretch: 0, wheel: 0, hp: 1, mood: 'idle', moodTime: 0, look: 0, stare: 0 });
  const actors = { player: actor('player'), enemy: actor('enemy') };
  const hop = { player: 0, enemy: 0 };

  const order = (side: Side, x: number) => {
    if (flight || aim) return;
    const { angle, power } = shotToward(core, side, x);
    aim = { side, x, t: 0, from: actors[side].angle, to: angle, power };
    actors[side].mood = 'aim';
    actors[side].moodTime = 0;
  };
  const fire = () => {
    const { side, to, power } = aim!;
    aim = null;
    const shot = core.simulate(side, to, power);
    flight = { side, points: shot.points, at: 0, hit: shot.hitTurret, impact: shot.impact };
    actors[side].stretch = 0;
    shake.hit(0.2);
    const m = shot.points[0];
    bits.burst({ x: m.x, y: m.y, count: 12, angle: side === 'player' ? -to * (Math.PI / 180) : Math.PI + to * (Math.PI / 180), spread: 0.7, speed: [60, 240], life: [0.25, 0.6], size: [2, 4.5], spin: [-9, 9], drag: 3, color: ['#ffc61a', '#e2321f', '#fff4d6'] });
    if (audible()) sound.thud({ freq: 80, gain: 0.45 });
  };
  const land = () => {
    const { side, points, hit, impact } = flight!;
    flight = null;
    turn = side === 'player' ? 'enemy' : 'player';
    quiet = 2.4;
    if (!impact) return;
    traces = [{ side, points, apex: apexOf(points), impact: null, targetX: 0, floor: impact.y, label: '', blocked: false, fix: null, rank: 0 } as Trace, ...traces.map((t) => ({ ...t, rank: t.rank + 1 }))].slice(0, 3);
    booms.push({ x: impact.x, y: impact.y, age: 0, size: hit ? 74 : 52, seed: Math.floor(Math.random() * 1e6), wet: false });
    bits.burst({ x: impact.x, y: impact.y - 4, count: hit ? 34 : 18, angle: -Math.PI / 2, spread: 2.5, speed: [90, 420], life: [0.7, 1.9], size: [2, 6], spin: [-10, 10], gravity: 430, drag: 1.3, color: [scene.ink, scene.ink, '#e2321f', '#ffc61a', scene.carve] });
    shake.hit(hit ? 1 : 0.5);
    const foe = side === 'player' ? 'enemy' : 'player';
    const near = Math.abs(impact.x - actors[foe].x) < 110;
    actors[foe].mood = near ? 'hurt' : 'happy';
    actors[side].mood = near ? 'happy' : 'idle';
    actors[foe].moodTime = actors[side].moodTime = 0;
    if (near) hop[foe] = 1;
    if (audible()) sound.noise({ attack: 0.002, hold: 0.06, release: 0.7, gain: 0.4, filter: { type: 'lowpass', freq: 900, to: 120 } });
  };

  const sheet = paper(box, {
    maxDpr: 2,
    resize() {
      const [w, h] = [box.clientWidth, box.clientHeight + LIFT];
      const res = Math.min(devicePixelRatio || 1, 2);
      layout = layoutOf(w, h, state);
      if (layout.portrait) {
        // 手機那種直式版面下面留給拇指拉弓，這裡用不到，地面往下放
        layout = layoutOf(w, h, { ...state, turrets: state.turrets });
        const drop = h * 0.26;
        layout.rest.y -= drop / layout.rest.zoom;
        layout.backdrop.horizon += drop;
        layout.apron = h + 60;
      } else layout.apron = h + 60;
      backdrop = buildBackdrop(scene, { ...layout.backdrop, res }, 11);
      field = buildField({ scene, seed: 11, groundAt: (x) => core.groundAt(x), seaY: state.seaY, pads: [state.turrets.player.x, state.turrets.enemy.x], detail: layout.rest.zoom * res * 1.8, light: worldOf(backdrop.light, w, h, layout.rest) });
    },
    update(dt) {
      time += dt;
      shake.update(dt);
      bits.update(dt);
      for (const b of booms) b.age += dt;
      booms = booms.filter((b) => b.age < 1.4);
      for (const side of ['player', 'enemy'] as Side[]) {
        const a = actors[side];
        a.moodTime += dt;
        hop[side] = Math.max(0, hop[side] - dt * 1.7);
        a.lift = Math.sin((1 - hop[side]) * Math.PI) * hop[side] * 46;
        a.tilt = hop[side] * 0.4 * (side === 'player' ? -1 : 1);
        if (a.mood !== 'idle' && a.mood !== 'aim' && a.moodTime > 1.8) a.mood = 'idle';
      }
      if (aim) {
        aim.t += dt;
        const k = clamp(aim.t / 0.42, 0, 1);
        actors[aim.side].angle = aim.from + (aim.to - aim.from) * k;
        actors[aim.side].stretch = damp(actors[aim.side].stretch, aim.power / 100, 14, dt);
        if (aim.t > 0.62) fire();
      } else if (flight) {
        flight.at += dt * PACE;
        if (flight.at >= flight.points.length - 1) land();
      } else if ((quiet -= dt) < 0) {
        // 沒人點就兩邊自己對打，偶爾打偏
        const foe = turn === 'player' ? 'enemy' : 'player';
        order(turn, actors[foe].x + (Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 220));
      }
    },
    render(g) {
      const [w, h] = [sheet.width, sheet.height + LIFT];
      const shell = flight ? flight.points[Math.min(flight.points.length - 1, Math.floor(flight.at))] : null;
      const list: Parameters<typeof draw>[1]['bits'] = [];
      bits.each((p, t) => list.push({ x: p.x, y: p.y, size: p.size, rotation: p.rotation, color: p.color, t }));
      g.save();
      g.translate(0, -LIFT);
      draw(g, {
        width: w, height: h, apron: layout.apron, sheet: null, camera: layout.rest, rest: layout.rest, shake, time, backdrop, field,
        enter: () => 1, foe: 'goat', actors, traces, booms, rings: [], bits: list, bubble: null, plates: [], fan: null, ghost: null, flash: 0, preview: [],
        shell: shell && flight ? { ...shell, side: flight.side, ribbon: flight.points.slice(Math.max(0, Math.floor(flight.at) - 30), Math.floor(flight.at) + 1), slow: 0 } : null,
      });
      g.restore();
    },
  });
  onTap(box, (p) => order('player', clamp(worldOf({ x: p.x, y: p.y + LIFT }, sheet.width, sheet.height + LIFT, layout.rest).x, actors.player.x + 60, state.width + 120)));
  return { destroy: () => sheet.loop.destroy() };
}
