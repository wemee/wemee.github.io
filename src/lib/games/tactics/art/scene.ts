/**
 * 一幀畫面。這裡只管「現在長什麼樣子」，怎麼動由 director.ts 去改 World 裡的數字。
 * 不碰 DOM，所以縮圖與分享圖也用同一個 draw 畫。
 */
import { createRng } from '@/lib/kit/rng';
import { HERO, onStage, type Dir, type Pos, type State } from '../core';
import { GOLD, INK, dot, linear, radial, type G } from './brush';
import { foot, quad, type Layout } from './layout';
import { drawMark, drawTag } from './marks';
import { drawPuppet, rest, type Pose, type Role } from './puppet';
import { doorNames, paintBack, paintFront, rock } from './stage';

export interface Body {
  id: number;
  role: Role;
  pos: Pos;
  dir: Dir;
  pose: Pose;
  /** 0 完全聽導演的，1 自己會呼吸晃動 */
  idle: number;
  visible: boolean;
  /** 已經翻過台邊、在台裙前面 */
  over: boolean;
  /** 掉進活門：只畫洞口以上 */
  sunk: Pos | null;
  /** 被打飛時改用畫面座標 */
  fly: { x: number; y: number; scale: number } | null;
  shadow: number;
  /** 彈簧：頭和飄帶晚半拍才跟上 */
  nod: number;
  nodSpeed: number;
  sway: number;
  swaySpeed: number;
  last: Pos;
}

export interface Effect {
  age: number;
  life: number;
  /** floor：在戲偶腳下；smoke：蓋住台上的人，但飛起來的人在它前面；top：最上面 */
  layer: 'floor' | 'smoke' | 'top';
  draw(g: G, k: number, w: World): void;
}

export interface Guide {
  id: number;
  dir: Dir | null;
  /** 這個方向推得動嗎 */
  ok: boolean;
  /** 點選之後四個方向的箭頭 */
  choices: { dir: Dir; ok: boolean }[] | null;
}

export interface World {
  layout: Layout;
  state: State;
  bodies: Body[];
  time: number;
  /** 標記的濃淡，演出時收掉 */
  marks: number;
  /** 只看這一尊的標記 */
  focus: number | null;
  acting: number | null;
  guide: Guide | null;
  hover: Pos | null;
  effects: Effect[];
  /** 觀眾有多興奮 */
  cheer: number;
  camera: { x: number; y: number; zoom: number };
  shake: { x: number; y: number; angle: number };
  fonts: { hand: string; sign: string };
  /** 教學的手 */
  hand: { x: number; y: number; press: number; alpha: number } | null;
  bubble: { id: number; text: string; alpha: number } | null;
}

export function bodyOf(id: number, role: Role, pos: Pos, dir: Dir): Body {
  return {
    id, role, pos: { ...pos }, dir, pose: rest(role), idle: 1, visible: true, over: false, sunk: null, fly: null, shadow: 1,
    nod: 0, nodSpeed: 0, sway: 0, swaySpeed: 0, last: { ...pos },
  };
}

export function bodiesOf(s: State): Body[] {
  return [
    bodyOf(HERO, 'hero', s.hero, 2),
    ...s.actors.map((a, i) => {
      const b = bodyOf(i, a.kind, a, a.dir);
      b.visible = !a.out;
      return b;
    }),
  ];
}

/** 呼吸、頭的慣性。dt 固定步長 */
export function settle(b: Body, dt: number): void {
  const push = (b.pos.x - b.last.x) / Math.max(dt, 1e-3);
  b.last = { ...b.pos };
  b.nodSpeed += (-b.nod * 170 - b.nodSpeed * 9 - push * 1.5) * dt;
  b.nod += b.nodSpeed * dt;
  b.swaySpeed += (-b.sway * 70 - b.swaySpeed * 4 - push * 9) * dt;
  b.sway = Math.max(-2.4, Math.min(2.4, b.sway + b.swaySpeed * dt));
}

// ── 不動的底圖 ──

export interface Backing {
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
  dpr: number;
}
export function paintBacking(l: Layout, dpr: number, holes: Pos[], hand: string): Backing {
  const make = (paint: (g: G) => void) => {
    const c = document.createElement('canvas');
    c.width = Math.round(l.width * dpr);
    c.height = Math.round(l.height * dpr);
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    paint(g);
    return c;
  };
  return {
    dpr,
    back: make((g) => {
      paintBack(g, l, holes);
      doorNames(g, l, hand);
    }),
    front: make((g) => paintFront(g, l)),
  };
}

// ── 每一幀 ──

export function draw(g: G, w: World, backing: Backing): void {
  const { layout: l } = w;
  g.save();
  const cam = w.camera;
  g.translate(l.cx + w.shake.x, l.front + w.shake.y);
  g.rotate(w.shake.angle);
  g.scale(cam.zoom, cam.zoom);
  g.translate(-l.cx - cam.x, -l.front - cam.y);

  g.drawImage(backing.back, 0, 0, l.width, l.height);
  sideLanterns(g, w);

  if (w.hover && !w.acting) spot(g, l, w.hover);
  if (w.marks > 0.01) {
    for (const id of w.state.script) {
      const a = w.state.actors[id];
      if (a.out || a.mute) continue;
      drawMark(g, l, w.state, id, w.time, w.marks * (w.focus === null ? 1 : w.focus === id ? 1 : 0.16));
    }
    heroRing(g, w);
  }
  effects(g, w, 'floor');
  if (w.guide) ghosts(g, w);

  // 由後往前，假山也算一個人
  const stage: { y: number; paint: () => void }[] = w.state.rocks.map((p) => ({ y: p.y, paint: () => rock(g, l, p) }));
  for (const b of w.bodies) if (b.visible && !b.over && !b.fly) stage.push({ y: b.pos.y + (b.id === HERO ? 0.01 : 0), paint: () => puppet(g, w, b, backing.dpr) });
  stage.sort((a, b) => a.y - b.y).forEach((s) => s.paint());
  tags(g, w);
  effects(g, w, 'smoke');

  g.drawImage(backing.front, 0, 0, l.width, l.height);
  for (const b of w.bodies) if (b.visible && (b.over || b.fly)) puppet(g, w, b, backing.dpr);
  if (!l.tall && !l.short) crowd(g, w);
  if (w.guide) arrows(g, w);
  effects(g, w, 'top');
  bubble(g, w);
  if (w.hand) pointer(g, w);
  g.restore();
}

function puppet(g: G, w: World, b: Body, dpr: number): void {
  const { layout: l } = w;
  const f = b.fly ?? foot(l, b.pos);
  const s = l.unit * f.scale;
  const danger = b.id !== HERO && w.focus !== null && w.focus !== b.id && w.marks > 0.5;
  g.save();
  if (b.sunk) {
    const q = quad(l, b.sunk, 0.13);
    g.beginPath();
    g.rect(q[0].x - 60, 0, q[2].x - q[0].x + 120, q[2].y);
    g.clip();
  }
  if (!b.fly && b.shadow > 0 && !b.over) {
    g.fillStyle = `rgba(3,18,20,${0.42 * b.shadow})`;
    g.beginPath();
    const shrink = 1 - Math.min(0.5, b.pose.lift / 160);
    g.ellipse(f.x, f.y + 3 * s, 44 * s * shrink, 13 * s * shrink, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.translate(f.x, f.y);
  g.scale(s, s);
  if (danger) g.globalAlpha = 0.72;
  const t = w.time * 1.7 + b.id * 1.9;
  const k = b.idle;
  const tremble = b.role === 'blade' || b.role === 'spear' || b.role === 'dart' || b.role === 'spin' ? Math.sin(w.time * 7 + b.id) * 0.035 * k : 0;
  drawPuppet(g, b.role, b.dir, {
    ...b.pose,
    lean: b.pose.lean + Math.sin(t) * 0.022 * k,
    nod: b.pose.nod + b.nod + Math.sin(t + 0.9) * 0.045 * k,
    sway: b.sway + Math.sin(t * 0.8) * 0.5 * k,
    squash: b.pose.squash + Math.sin(t * 2) * 0.008 * k,
    arm: b.pose.arm + tremble,
    off: b.pose.off + Math.sin(t + 0.4) * 0.05 * k,
  }, s * dpr);
  g.restore();
}

/** 你腳下的黃圈，一眼找得到自己 */
function heroRing(g: G, w: World): void {
  const b = w.bodies[0];
  if (!b.visible || b.fly || b.over) return;
  const f = foot(w.layout, b.pos);
  const s = w.layout.unit * f.scale;
  g.save();
  g.globalAlpha = w.marks;
  g.strokeStyle = '#ffd84a';
  g.lineWidth = 3.4 * s;
  g.beginPath();
  g.ellipse(f.x, f.y + 3 * s, 47 * s, 15 * s, 0, 0, Math.PI * 2);
  g.stroke();
  g.restore();
}

function spot(g: G, l: Layout, p: Pos): void {
  const q = quad(l, p, 0.1);
  g.save();
  g.beginPath();
  q.forEach((c, i) => (i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y)));
  g.closePath();
  g.fillStyle = 'rgba(255,216,74,.2)';
  g.fill();
  g.lineWidth = 2.4 * l.unit;
  g.strokeStyle = '#ffd84a';
  g.stroke();
  g.restore();
}

function tags(g: G, w: World): void {
  const { layout: l } = w;
  for (const b of w.bodies) {
    if (b.id === HERO || !b.visible || b.fly || b.over || b.sunk) continue;
    const order = w.state.script.indexOf(b.id);
    const a = w.state.actors[b.id];
    const f = foot(l, b.pos);
    const s = l.unit * f.scale;
    const tall: Record<Role, number> = { hero: 0, blade: 166, spear: 152, dart: 160, ram: 136, palm: 164, spin: 168, bomb: 124 };
    const size = Math.max(15, 27 * s);
    g.save();
    if (w.focus !== null && w.focus !== b.id && w.marks > 0.5) g.globalAlpha = 0.5;
    const state = w.acting === b.id ? 'now' : a.mute ? 'mute' : 'wait';
    drawTag(g, f.x + (b.dir === 3 ? 1 : -1) * 30 * s, f.y - (tall[b.role] + b.pose.lift) * s + size * 0.9, size, order, state, w.fonts.hand, a.encore);
    g.restore();
  }
}

// ── 推的箭頭與殘影 ──

function ghosts(g: G, w: World): void {
  const guide = w.guide!;
  if (guide.dir === null || !guide.ok) return;
  const a = w.state.actors[guide.id];
  const l = w.layout;
  const [dx, dy] = [[0, 1, 0, -1][guide.dir], [-1, 0, 1, 0][guide.dir]];
  const to = { x: a.x + dx, y: a.y + dy };
  if (!onStage(to)) return;
  const q = quad(l, to, 0.08);
  g.save();
  g.beginPath();
  q.forEach((c, i) => (i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y)));
  g.closePath();
  g.setLineDash([8 * l.unit, 6 * l.unit]);
  g.lineWidth = 3.4 * l.unit;
  g.strokeStyle = '#ffd84a';
  g.stroke();
  g.restore();
}

function arrows(g: G, w: World): void {
  const guide = w.guide!;
  const l = w.layout;
  const a = w.state.actors[guide.id];
  const list = guide.choices ?? (guide.dir === null ? [] : [{ dir: guide.dir, ok: guide.ok }]);
  for (const { dir, ok } of list) {
    const bold = guide.dir === dir;
    const c = arrowSpot(l, a, dir);
    const size = (bold ? 1.24 : 1) * Math.max(17, 25 * l.unit);
    g.save();
    g.translate(c.x, c.y);
    if (ok) g.translate([0, 1, 0, -1][dir] * Math.sin(w.time * 7) * 2.5, [-1, 0, 1, 0][dir] * Math.sin(w.time * 7) * 2.5);
    dot(g, 0, 0, size, ok ? (bold ? '#ffe88a' : '#ffc61a') : 'rgba(52,44,52,.82)', 2.6, ok ? INK : '#8d8390');
    if (ok) {
      g.rotate((dir - 1) * (Math.PI / 2));
      g.beginPath();
      g.moveTo(-size * 0.5, -size * 0.17);
      g.lineTo(size * 0.02, -size * 0.17);
      g.lineTo(size * 0.02, -size * 0.5);
      g.lineTo(size * 0.62, 0);
      g.lineTo(size * 0.02, size * 0.5);
      g.lineTo(size * 0.02, size * 0.17);
      g.lineTo(-size * 0.5, size * 0.17);
      g.closePath();
      g.fillStyle = INK;
      g.fill();
    } else {
      g.strokeStyle = '#d9ced8';
      g.lineWidth = size * 0.16;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-size * 0.32, -size * 0.32);
      g.lineTo(size * 0.32, size * 0.32);
      g.moveTo(size * 0.32, -size * 0.32);
      g.lineTo(-size * 0.32, size * 0.32);
      g.stroke();
    }
    g.restore();
  }
}
/** 四個方向的箭頭按鈕放在哪（戲偶腰部外圍，手指點得到） */
export function arrowSpot(l: Layout, p: Pos, dir: Dir): { x: number; y: number } {
  const f = foot(l, p);
  const s = l.unit * f.scale;
  const far = Math.max(46, 78 * s);
  return { x: f.x + [0, 1, 0, -1][dir] * far, y: f.y - 46 * s + [-1.32, 0, 1.0, 0][dir] * far };
}

// ── 台詞泡泡 ──

function bubble(g: G, w: World): void {
  const b = w.bubble;
  if (!b || b.alpha <= 0) return;
  const body = w.bodies.find((x) => x.id === b.id);
  if (!body?.visible) return;
  const { layout: l } = w;
  const f = body.fly ?? foot(l, body.pos);
  const s = l.unit * f.scale;
  const size = l.tall ? 16 : Math.max(17, 20 * l.unit);
  g.save();
  g.globalAlpha = b.alpha;
  g.font = `700 ${size}px ${w.fonts.hand}`;
  const width = g.measureText(b.text).width + size * 1.5;
  const height = size * 2;
  const x = Math.min(Math.max(f.x, l.mouth.left + width / 2 + 4), l.mouth.right - width / 2 - 4);
  const y = Math.max(f.y - (176 + body.pose.lift) * s - height / 2, 60 + height / 2);
  const tail = Math.min(Math.max(f.x, x - width / 2 + size), x + width / 2 - size);
  const box = new Path2D();
  box.roundRect(x - width / 2, y - height / 2, width, height, size * 0.5);
  const tip = new Path2D(`M${tail - size * 0.45},${y + height / 2 - 3} L${tail + size * 0.1},${y + height / 2 + size * 0.75} L${tail + size * 0.6},${y + height / 2 - 3} Z`);
  g.lineWidth = 4.5;
  g.strokeStyle = INK;
  g.lineJoin = 'round';
  g.stroke(box);
  g.stroke(tip);
  g.fillStyle = '#fffaf0';
  g.fill(tip);
  g.fill(box);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(b.text, x, y + 1);
  g.restore();
}

/** 示範用的手：操偶師的白手套 */
function pointer(g: G, w: World): void {
  const h = w.hand!;
  const s = w.layout.tall ? 0.9 : 1.15;
  g.save();
  g.globalAlpha = h.alpha;
  g.translate(h.x, h.y);
  g.scale(s * (1 - h.press * 0.1), s * (1 - h.press * 0.1));
  if (h.press > 0.1) {
    g.strokeStyle = `rgba(255,216,74,${h.press})`;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, 0, 14 + h.press * 6, 0, Math.PI * 2);
    g.stroke();
  }
  g.rotate(-0.34);
  const p = new Path2D('M-6,0 C-6,-8 6,-8 6,0 L6,24 C8,19 17,19 18,26 C21,22 29,23 29,30 C33,27 39,30 38,37 C38,54 34,62 30,70 L30,78 L2,78 L2,70 C-8,62 -16,50 -20,42 C-23,35 -14,31 -9,37 L-6,41 Z');
  g.fillStyle = '#fffdf6';
  g.strokeStyle = INK;
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.fill(p);
  g.stroke(p);
  g.lineWidth = 2;
  g.stroke(new Path2D('M6,26 L6,40 M18,28 L18,42 M29,32 L29,43'));
  g.fillStyle = '#c22413';
  g.fillRect(0, 74, 32, 12);
  g.strokeRect(0, 74, 32, 12);
  g.restore();
}

// ── 燈籠與觀眾 ──

function sideLanterns(g: G, w: World): void {
  const { layout: l } = w;
  if (l.short || l.tall) return;
  const u = l.unit;
  for (const s of [-1, 1]) {
    const x = l.cx + s * ((l.mouth.right - l.mouth.left) / 2 + 96 * u);
    const y = l.mouth.top - 40 * u;
    const swing = Math.sin(w.time * 0.9 + s) * 0.05;
    g.save();
    g.translate(x, y);
    g.rotate(swing);
    g.strokeStyle = GOLD[1];
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -30 * u);
    g.lineTo(0, 34 * u);
    g.stroke();
    const flicker = 0.85 + Math.sin(w.time * 11 + s * 3) * 0.05 + Math.sin(w.time * 5.3) * 0.05;
    dot(g, 0, 76 * u, 120 * u, radial(g, 0, 76 * u, 120 * u, `rgba(255,150,60,${0.5 * flicker})`, 'rgba(255,90,30,0)'));
    dot(g, 0, 76 * u, 38 * u, radial(g, 0, 84 * u, 46 * u, '#ffe9a0', '#ff7a2e', '#c2210e'), 2.2, INK, 42 * u);
    g.strokeStyle = 'rgba(110,14,4,.55)';
    g.lineWidth = 1.6 * u;
    for (const k of [0.35, 0.75]) {
      g.beginPath();
      g.ellipse(0, 76 * u, 38 * u * k, 42 * u, 0, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = GOLD[2];
    g.strokeStyle = INK;
    for (const [yy, hh] of [[30, 9], [113, 9]]) {
      g.fillRect(-20 * u, yy * u, 40 * u, hh * u);
      g.strokeRect(-20 * u, yy * u, 40 * u, hh * u);
    }
    g.strokeStyle = '#e8482e';
    g.lineWidth = 2 * u;
    g.beginPath();
    for (let i = -3; i <= 3; i++) {
      g.moveTo(i * 4 * u, 122 * u);
      g.lineTo(i * 4 * u + swing * 60, 158 * u);
    }
    g.stroke();
    g.font = `700 ${40 * u}px ${w.fonts.sign}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#5a0d06';
    g.fillText(s < 0 ? '推' : '演', 0, 78 * u);
    g.restore();
  }
}

const seats = createRng(7);
const CROWD = Array.from({ length: 30 }, (_, i) => ({
  x: (i + 0.5) / 30 + seats.range(-0.008, 0.008),
  size: seats.range(0.82, 1.16),
  low: seats.range(0, 13),
  look: [0, 1, 2, 4, 5, 5][seats.int(0, 5)],
  beat: seats.range(0, 6),
})).map((p, i) => (i === 3 || i === 17 || i === 25 ? { ...p, look: 3 } : p));
/** 台下的後腦勺。戲演壞的時候最開心 */
function crowd(g: G, w: World): void {
  const { width, height } = w.layout;
  const u = Math.min(1.2, Math.max(0.8, width / 1280));
  for (const p of CROWD) {
    const jump = w.cheer * Math.abs(Math.sin(w.time * 9 + p.beat)) * 15 * u;
    const x = p.x * width + Math.sin(w.time * 0.7 + p.beat) * 2;
    const y = height + p.low * u - jump;
    const r = 21 * u * p.size;
    g.save();
    g.translate(x, y);
    g.fillStyle = '#100610';
    if (w.cheer > 0.25 && p.look !== 3) {
      // 舉手歡呼
      g.strokeStyle = '#100610';
      g.lineWidth = 9 * u;
      g.lineCap = 'round';
      const up = Math.min(1, w.cheer * 1.4);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(s * r * 1.1, 6);
        g.lineTo(s * r * (1.5 + Math.sin(w.time * 12 + p.beat + s) * 0.2), 6 - r * 2.7 * up);
        g.stroke();
      }
    }
    g.beginPath();
    g.ellipse(0, r * 0.7, r * 1.75, r * 1.1, 0, Math.PI, 0);
    g.fill();
    dot(g, 0, -r * 0.7, r, '#100610', 0, INK, r * 1.1);
    if (p.look === 0) for (let i = 0; i < 7; i++) dot(g, Math.cos((i / 6) * Math.PI) * r * 0.95, -r * 0.9 - Math.sin((i / 6) * Math.PI) * r * 0.85, r * 0.42, '#100610');
    if (p.look === 1) for (const s of [-1, 1]) dot(g, s * r * 1.02, -r * 1.35, r * 0.42, '#100610');
    if (p.look === 2) {
      g.beginPath();
      g.ellipse(0, -r * 1.25, r * 1.1, r * 0.72, 0, Math.PI, 0);
      g.rect(-r * 1.1, -r * 1.3, r * 2.5, r * 0.2);
      g.fill();
    }
    if (p.look === 3) {
      // 有人在錄影
      g.save();
      g.strokeStyle = '#100610';
      g.lineWidth = r * 0.42;
      g.lineCap = 'round';
      for (const k of [-1, 1]) {
        g.beginPath();
        g.moveTo(k * r * 1.2, r * 0.3);
        g.lineTo(k * r * 0.72, -r * 2.3);
        g.stroke();
      }
      g.translate(0, -r * 2.62);
      g.rotate(Math.sin(w.time * 0.6 + p.beat) * 0.04);
      g.fillRect(-r * 0.95, -r * 0.55, r * 1.9, r * 1.1);
      g.fillStyle = linear(g, 0, -r * 0.4, 0, r * 0.4, '#c9502a', '#2f8a80');
      g.fillRect(-r * 0.82, -r * 0.42, r * 1.64, r * 0.84);
      g.fillStyle = '#ffd98a';
      g.fillRect(-r * 0.62, -r * 0.3, r * 1.24, r * 0.14);
      g.restore();
    }
    if (p.look === 4) dot(g, 0, -r * 2, r * 0.46, '#100610');
    // 台上的光照到頭頂
    g.strokeStyle = 'rgba(255,170,90,.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, -r * 0.7, r * 0.98, r * 1.08, 0, Math.PI * 1.22, Math.PI * 1.78);
    g.stroke();
    g.restore();
  }
}

function effects(g: G, w: World, layer: Effect['layer']): void {
  for (const e of w.effects) {
    if (e.layer !== layer) continue;
    g.save();
    e.draw(g, Math.min(1, e.age / e.life), w);
    g.restore();
  }
}

