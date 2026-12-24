/** 剪紙山水裡的一門砲。點哪裡，砲彈就落在哪裡；點天上，就在天上爆 */
import { buildBackdrop, type Backdrop } from '@/lib/games/artillery/backdrop';
import { buildField, type Field } from '@/lib/games/artillery/field';
import { layoutOf, worldOf, type Layout } from '@/lib/games/artillery/layout';
import { apexOf } from '@/lib/games/artillery/plan';
import { draw, type ActorView, type Boom, type Trace } from '@/lib/games/artillery/renderer';
import { SCENES } from '@/lib/games/artillery/scenes';
import type { Side, Vec2 } from '@/lib/games/artillery/types';
import { Duel, type DuelEvent, type Shot } from '@/lib/home/duel';
import { audible } from '@/lib/home/hush';
import { createParticles, createShake, damp } from '@/lib/kit/juice';
import { sound } from '@/lib/kit/sound';
import { onTap, paper, type Room } from '../room';

/** 上面那條花邊給細條用的，這裡沒有細條，畫面往上推一點 */
const LIFT = 34;
const YOURS = '#ffc61a';
const THEIRS = '#e2321f';

export function mount(box: HTMLElement): Room {
  const duel = new Duel();
  const { core } = duel;
  const state = core.getState();
  const scene = SCENES.tea;
  let layout: Layout;
  let backdrop: Backdrop;
  let field: Field;
  let time = 0;
  let traces: Trace[] = [];
  let booms: Boom[] = [];
  /** 你點的地方，蓋一個記號，砲彈到了才收 */
  let marks: { shot: Shot; age: number }[] = [];
  const bits = createParticles(200);
  const shake = createShake({ max: 8 });
  const actor = (side: Side): ActorView => ({ x: state.turrets[side].x, groundY: core.groundAt(state.turrets[side].x), lift: 0, tilt: 0, angle: 45, stretch: 0, wheel: 0, hp: 1, mood: 'idle', moodTime: 0, look: 0, stare: 0 });
  const actors = { player: actor('player'), enemy: actor('enemy') };
  const hop = { player: 0, enemy: 0 };
  const feel = (side: Side, mood: ActorView['mood']) => Object.assign(actors[side], { mood, moodTime: 0 });
  const blast = (at: Vec2, size: number) => booms.push({ ...at, age: 0, size, seed: Math.floor(Math.random() * 1e6), wet: false });

  const react = (e: DuelEvent) => {
    const { side, aim, yours } = e.shot;
    if (e.type === 'mark') {
      feel(side, 'aim');
      if (!yours) return;
      marks.push({ shot: e.shot, age: 0 });
      if (audible()) sound.click({ freq: 900, gain: 0.16 });
    } else if (e.type === 'cancel') {
      if (e.shot.at < 0) return;
      blast(e.at, 20);
      bits.burst({ ...e.at, count: 8, speed: [40, 180], life: [0.3, 0.7], size: [2, 4], gravity: 300, color: [scene.ink, '#fff4d6'] });
    } else if (e.type === 'fire') {
      const m = aim.points[0];
      const up = aim.angle * (Math.PI / 180);
      actors[side].stretch = 0;
      shake.hit(0.2);
      bits.burst({ ...m, count: 12, angle: side === 'player' ? -up : Math.PI + up, spread: 0.7, speed: [60, 240], life: [0.25, 0.6], size: [2, 4.5], spin: [-9, 9], drag: 3, color: ['#ffc61a', '#e2321f', '#fff4d6'] });
      if (audible()) sound.thud({ freq: 80, gain: 0.45 });
    } else {
      const { at, hurt } = e;
      const foe = side === 'player' ? 'enemy' : 'player';
      marks = marks.filter((m) => m.shot !== e.shot);
      // 還沒飛到頂點就爆的，頂點那個小三角形不要畫（擺到畫面外）
      const top = apexOf(aim.points);
      traces = [{ side, points: aim.points, apex: top === aim.points.at(-1) ? { x: 0, y: -9999 } : top, impact: null, targetX: 0, floor: at.y, label: '', blocked: false, fix: null, rank: 0 } as Trace, ...traces.map((t) => ({ ...t, rank: t.rank + 1 }))].slice(0, 3);
      blast(at, hurt === foe ? 74 : 52);
      bits.burst({ x: at.x, y: at.y - 4, count: hurt ? 34 : 18, angle: -Math.PI / 2, spread: 2.5, speed: [90, 420], life: [0.7, 1.9], size: [2, 6], spin: [-10, 10], gravity: 430, drag: 1.3, color: [scene.ink, scene.ink, '#e2321f', '#ffc61a', scene.carve] });
      shake.hit(hurt ? 1 : 0.5);
      feel(foe, hurt === foe ? 'hurt' : 'happy');
      feel(side, hurt === side ? 'hurt' : hurt ? 'happy' : 'idle');
      if (hurt) hop[hurt] = 1;
      if (audible()) sound.noise({ attack: 0.002, hold: 0.06, release: 0.7, gain: 0.4, filter: { type: 'lowpass', freq: 900, to: 120 } });
    }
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
      for (const m of marks) m.age += dt;
      duel.step(dt);
      duel.events.forEach(react);
      for (const side of ['player', 'enemy'] as Side[]) {
        const a = actors[side];
        a.angle = duel.angle[side];
        const next = duel.shots.find((s) => s.side === side && s.at < 0);
        a.stretch = damp(a.stretch, next ? next.aim.power / 100 : 0, next?.yours ? 30 : 14, dt);
      }
    },
    render(g) {
      const [w, h] = [sheet.width, sheet.height + LIFT];
      const list: Parameters<typeof draw>[1]['bits'] = [];
      bits.each((p, t) => list.push({ x: p.x, y: p.y, size: p.size, rotation: p.rotation, color: p.color, t }));
      g.save();
      g.translate(0, -LIFT);
      draw(g, {
        width: w, height: h, apron: layout.apron, sheet: null, camera: layout.rest, rest: layout.rest, shake, time, backdrop, field,
        enter: () => 1, foe: 'goat', actors, traces, booms, rings: [], bits: list, bubble: null, plates: [], fan: null, ghost: null, flash: 0, preview: [],
        shell: null,
      });
      // 一次可以好幾發在天上，原本的畫法只畫得了一發，所以砲彈自己畫
      g.beginPath();
      g.rect(0, LIFT + 26, w, h);
      g.clip();
      const { zoom, x, y } = layout.rest;
      g.translate(w / 2 + shake.x, h / 2 + shake.y);
      g.scale(zoom, zoom);
      g.translate(-x, -y);
      for (const m of marks) drawMark(g, m.shot.target, m.age, 1 / zoom);
      for (const shot of duel.shots) if (shot.at >= 0) drawShell(g, shot, scene.ink, scene.rim, 1 / zoom);
      g.restore();
    },
  });
  onTap(box, (p) => duel.tap(worldOf({ x: p.x, y: p.y + LIFT }, sheet.width, sheet.height + LIFT, layout.rest)));
  return { destroy: () => sheet.loop.destroy() };
}

/** 點下去蓋的記號：兩筆叉，外面一圈往內縮，像用紅筆在紙上圈一個地方。px 是一個螢幕像素有多大 */
function drawMark(g: CanvasRenderingContext2D, { x, y }: Vec2, age: number, px: number) {
  const pop = 1 + Math.max(0, 0.14 - age) * 7;
  const r = 9 * px * pop;
  const ring = (17 + Math.max(0, 0.3 - age) * 90 + Math.sin(age * 9) * 1.5) * px;
  g.lineCap = 'round';
  for (const [color, wide] of [['#fff4d6', 7], [THEIRS, 3.6]] as const) {
    g.strokeStyle = color;
    g.lineWidth = wide * px;
    g.beginPath();
    g.moveTo(x - r, y - r);
    g.lineTo(x + r, y + r);
    g.moveTo(x + r, y - r);
    g.lineTo(x - r, y + r);
    g.moveTo(x + ring, y);
    g.arc(x, y, ring, 0, Math.PI * 2);
    g.stroke();
  }
}

/** 砲彈和後面那條紙帶，長相照彈道對決的 renderer */
function drawShell(g: CanvasRenderingContext2D, shot: Shot, ink: string, rim: string, px: number) {
  const now = Math.min(shot.aim.points.length - 1, Math.floor(shot.at));
  const tail = shot.aim.points.slice(Math.max(0, now - 34), now + 1);
  const r = Math.max(5, 4.6 * px);
  g.strokeStyle = shot.side === 'player' ? YOURS : THEIRS;
  g.lineCap = 'butt';
  for (let i = 1; i < tail.length; i++) {
    g.lineWidth = (i / tail.length) * r * 1.6;
    g.beginPath();
    g.moveTo(tail[i - 1].x, tail[i - 1].y);
    g.lineTo(tail[i].x, tail[i].y);
    g.stroke();
  }
  const { x, y } = shot.aim.points[now];
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.strokeStyle = rim;
  g.lineWidth = 2 * Math.max(1, px);
  g.stroke();
  g.fillStyle = ink;
  g.fill();
}
