/**
 * 坦克攻堡的畫面。只讀狀態、不改規則：feed() 收這一拍的事件放特效，draw() 每幀畫一次。
 *
 * 圖層由下往上：地板（含焦痕）→ 牆 → 預警 → 主堡 → 坦克 → 草叢 → 草叢裡看得到的人 → 玩家標記 → 砲彈 → 特效。
 */
import { fitCanvas } from '@/lib/kit/canvas';
import { clamp, createParticles, createShake, createSpring, ease, lerp, reducedMotion } from '@/lib/kit/juice';
import {
  CELL, drawBase, drawDecal, drawFloor, drawGrass, drawShell, drawTank, drawWalls, drawWarn, glow, INK, mid, N_SPAN, PAD,
  SIZE, TABLE, TEAMS, type Ctx, type Decal, type TankPose,
} from './art';
import { at, Cell, DX, DY, inside, N, RULES, TICKS } from './rules';
import { bodyOf, canSee, type BattleEvent, type BattleState, type Shell, type Tank } from './TankCore';

export interface DrawOptions {
  /** 這一拍走到哪，0～1；用來把格子移動畫成連續的 */
  sub: number;
  /** 真實經過秒數 */
  frame: number;
  /** 用哪一隊的視線（草叢裡看不到的敵人就完全不畫）；null 全部看得到 */
  viewer: number | null;
  /** 玩家開的坦克 id，要一眼認得出來；null 沒有 */
  me: number | null;
  /** 暫停選車：可以接手的隊友，和現在選中的那台 */
  choose: { ids: number[]; pick: number } | null;
}

export interface View {
  readonly canvas: HTMLCanvasElement;
  /** 新的一局，清掉殘留特效 */
  reset(s: BattleState): void;
  /** 每一拍呼叫一次，觸發特效 */
  feed(events: BattleEvent[], s: BattleState): void;
  /** 每一幀呼叫一次 */
  draw(s: BattleState, o: DrawOptions): void;
  /** 換車的特效：從舊的那台飛一道光到新的這台 */
  possess(s: BattleState, from: number, to: number): void;
  /** 指標在場上的位置（格子座標，可以有小數） */
  point(event: PointerEvent): { x: number; y: number };
  destroy(): void;
}

interface Fx {
  kind: 'glow' | 'ring' | 'shield' | 'text' | 'jump';
  x: number;
  y: number;
  age: number;
  life: number;
  size: number;
  color: string;
  dir?: number;
  text?: string;
  /** jump 的終點 */
  toX?: number;
  toY?: number;
}

const HALF = Math.PI / 2;
/** 開局這幾拍把玩家標得特別明顯 */
const INTRO = 4 * TICKS;
const FONT = 'system-ui, -apple-system, "PingFang TC", "Noto Sans TC", sans-serif';
const CARD = ['#d2a267', '#b4824c', '#ecc992', '#8a6035'];

export function createView(box: HTMLElement, onResize: () => void): View {
  let stale = true;
  const fit = fitCanvas(box, {
    world: { width: SIZE, height: SIZE },
    onResize: () => {
      stale = true;
      onResize();
    },
  });
  const { canvas, ctx } = fit;

  const layer = () => document.createElement('canvas').getContext('2d')!;
  const floor = layer();
  const walls = layer();
  const grass = layer();
  let knownCells: number[] = [];
  let knownHp: number[] = [];
  let decals: Decal[] = [];

  const chips = createParticles(260);
  const sparks = createParticles(180);
  const fire = createParticles(220);
  const smoke = createParticles(140);
  const shake = createShake({ max: 11, seconds: 0.5 });
  let fxs: Fx[] = [];
  let time = 0;
  let smokeClock = 0;
  let last: Pick<DrawOptions, 'viewer' | 'me'> = { viewer: null, me: null };
  /** 第幾拍開始開現在這台；剛換車時要標得很明顯 */
  let since = 0;

  const poses = new Map<number, TankPose>();
  const births = new Map<number, [number, number]>();
  const friendTip = new Map<number, number>();
  const jolts = Array.from({ length: 4 }, () => createSpring({ value: 1, hz: 5, damping: 0.25 }));

  // ── 位置 ──────────────────────────────────────────────

  const place = (t: Tank, sub: number): [number, number] => {
    const p = t.move ? clamp((RULES.move - t.move + sub) / RULES.move, 0, 1) : 1;
    return [mid(lerp(t.fx, t.x, p)), mid(lerp(t.fy, t.y, p))];
  };

  /** 往下一格飛了幾格（0～1）。會被擋住的停在邊緣，等規則結算那一刻才爆 */
  const flown = (b: Shell, s: BattleState, sub: number): number => {
    const p = ((s.tick % RULES.shell) + sub) / RULES.shell;
    const x = b.x + DX[b.dir];
    const y = b.y + DY[b.dir];
    const cell = inside(x, y) ? s.cells[at(x, y)] : Cell.Steel;
    if (cell !== Cell.Empty && cell !== Cell.Grass) return Math.min(p, 0.4);
    // 迎面對射會在兩格中間撞上，畫面不能先穿過去
    if (s.shells.some((o) => o.x === x && o.y === y && o.team !== b.team && o.dir === (b.dir + 2) % 4)) return Math.min(p, 0.45);
    return p;
  };

  const poseOf = (t: Tank): TankPose => {
    let pose = poses.get(t.id);
    if (!pose) {
      const [x, y] = place(t, 0);
      poses.set(t.id, (pose = { x, y, angle: t.dir * HALF, recoil: 0, roll: 0 }));
    }
    return pose;
  };

  // ── 不常變的圖層 ──────────────────────────────────────

  const addDecal = (d: Decal) => {
    decals.push(d);
    if (decals.length > 150) decals.shift();
    if (!stale) drawDecal(floor, d);
  };

  const syncLayers = (s: BattleState) => {
    if (stale) {
      for (const l of [floor, walls, grass]) {
        l.canvas.width = canvas.width;
        l.canvas.height = canvas.height;
        l.setTransform(ctx.getTransform());
      }
      drawFloor(floor);
      for (const d of decals) drawDecal(floor, d);
      drawWalls(walls, s.cells, s.hp, 0, 0, N - 1, N - 1);
      drawGrass(grass, s.cells, 0, 0, N - 1, N - 1);
      stale = false;
    } else {
      for (let i = 0; i < N * N; i++) {
        if (s.cells[i] === knownCells[i] && s.hp[i] === knownHp[i]) continue;
        const x = i % N;
        const y = Math.floor(i / N);
        if (knownCells[i] === Cell.Grass || s.cells[i] === Cell.Grass) drawGrass(grass, s.cells, x, y, x, y);
        drawWalls(walls, s.cells, s.hp, x, y, x, y);
        knownCells[i] = s.cells[i];
        knownHp[i] = s.hp[i];
      }
      return;
    }
    knownCells = s.cells.slice();
    knownHp = s.hp.slice();
  };

  const stamp = (l: Ctx) => {
    const { x, y, width, height } = fit.bounds;
    ctx.drawImage(l.canvas, x, y, width, height);
  };

  // ── 特效 ──────────────────────────────────────────────

  const amount = (n: number) => (reducedMotion() ? Math.ceil(n / 3) : n);
  const add = (kind: Fx['kind'], x: number, y: number, size: number, life: number, color: string, more: Partial<Fx> = {}) =>
    fxs.push({ kind, x, y, size, life, color, age: 0, ...more });

  const boom = (x: number, y: number, size: number, colors: string[]) => {
    add('glow', x, y, size * 2.4, 0.28, '#ffd27a');
    add('ring', x, y, size * 1.5, 0.4, '#fff1cf');
    fire.burst({ x, y, count: amount(Math.round(size * 0.55)), speed: [size, size * 5.5], drag: 6, life: [0.25, 0.55], size: [size * 0.2, size * 0.45] });
    smoke.burst({ x, y, count: amount(Math.round(size * 0.25)), speed: [6, size * 1.6], drag: 2.5, gravity: -22, life: [0.6, 1.3], size: [size * 0.2, size * 0.45], color: '#26302e' });
    chips.burst({ x, y, count: amount(Math.round(size * 0.4)), speed: [size * 2, size * 7], drag: 4.5, life: [0.35, 0.8], size: [3, 7], spin: [-14, 14], color: colors });
  };

  /** 震動要克制：離玩家越遠越弱；沒有玩家（看電腦打）就只留一點點 */
  const near = (s: BattleState, x: number, y: number) => {
    const t = last.me === null ? undefined : s.tanks[last.me];
    if (!t?.alive) return 0.15;
    const [tx, ty] = place(t, 0);
    return clamp(1.15 - Math.hypot(tx - x, ty - y) / (CELL * 7), 0, 1);
  };

  const tip = (key: number, x: number, y: number) => {
    if (time - (friendTip.get(key) ?? -9) < 1.5) return;
    friendTip.set(key, time);
    add('text', x, y - 18, 13, 0.9, '#ffffff', { text: '擋到隊友' });
  };

  const onEvent = (e: BattleEvent, s: BattleState) => {
    if (e.type === 'fire') {
      const t = s.tanks[e.tank];
      const [cx, cy] = place(t, 0);
      const x = cx + DX[e.dir] * 21;
      const y = cy + DY[e.dir] * 21;
      const a = Math.atan2(DY[e.dir], DX[e.dir]);
      poseOf(t).recoil = 1;
      add('glow', x, y, 24, 0.13, '#ffe08a');
      fire.burst({ x, y, count: 4, angle: a, spread: 0.7, speed: [40, 150], drag: 8, life: [0.08, 0.2], size: [3, 6.5] });
      smoke.burst({ x, y, count: amount(3), angle: a, spread: 1.4, speed: [15, 50], drag: 4, life: [0.25, 0.5], size: [3, 5], color: '#9fb5ad' });
      return;
    }
    if (e.type === 'hit') {
      const x = mid(e.x) - DX[e.dir] * CELL * (e.what === 'shell' ? 0 : 0.45);
      const y = mid(e.y) - DY[e.dir] * CELL * (e.what === 'shell' ? 0 : 0.45);
      const back = Math.atan2(-DY[e.dir], -DX[e.dir]);
      if (e.what === 'brick') {
        const gone = s.cells[at(e.x, e.y)] !== Cell.Brick;
        if (gone) {
          addDecal({ kind: 'scraps', x: mid(e.x), y: mid(e.y), seed: s.tick * 31 + at(e.x, e.y), color: '#a87b48' });
          chips.burst({ x: mid(e.x), y: mid(e.y), count: amount(16), speed: [40, 190], drag: 4, life: [0.35, 0.75], size: [4, 9], spin: [-12, 12], color: CARD });
        } else chips.burst({ x, y, count: amount(8), angle: back, spread: 2.2, speed: [50, 170], drag: 4, life: [0.25, 0.55], size: [3, 6], spin: [-12, 12], color: CARD });
        smoke.burst({ x, y, count: amount(3), speed: [8, 40], drag: 3, life: [0.3, 0.6], size: [4, 7], color: '#c8ab80' });
      } else if (e.what === 'steel' || e.what === 'edge') {
        const steel = e.what === 'steel';
        add('glow', x, y, steel ? 16 : 10, 0.12, '#eaf6ff');
        sparks.burst({ x, y, count: amount(steel ? 12 : 6), angle: back, spread: 2.4, speed: [90, 280], drag: 5, life: [0.12, 0.35], size: [1.5, 2.6], color: ['#ffffff', '#ffe59a', '#bfe4ff'] });
      } else if (e.what === 'shell') {
        add('glow', x, y, 26, 0.18, '#ffffff');
        add('ring', x, y, 20, 0.28, '#ffffff');
        sparks.burst({ x, y, count: amount(16), speed: [90, 260], drag: 5, life: [0.15, 0.4], size: [1.6, 3], color: ['#ffffff', '#ffe59a'] });
      } else if (e.what === 'block') {
        add('glow', mid(e.x), mid(e.y), 40, 0.25, '#9ff0ff');
        add('shield', mid(e.x), mid(e.y), 24, 0.45, '#ffffff', { dir: e.dir });
        sparks.burst({ x, y, count: amount(14), angle: back, spread: 2.2, speed: [90, 260], drag: 5, life: [0.15, 0.4], size: [1.6, 3], color: ['#ffffff', '#9ff0ff'] });
      } else if (e.what === 'friend') {
        const t = s.tanks.find((o) => o.alive && bodyOf(o)[0] === e.x && bodyOf(o)[1] === e.y);
        // 敵隊躲在草叢裡擋到自己人，不提示，免得洩漏位置
        if (!t || (last.viewer !== null && t.team !== last.viewer)) return;
        const [tx, ty] = place(t, 0);
        add('shield', tx, ty, 20, 0.45, TEAMS[t.team].light, { dir: e.dir });
        tip(t.id, tx, ty);
      } else sparks.burst({ x, y, count: amount(5), angle: back, spread: 2, speed: [60, 150], drag: 5, life: [0.12, 0.3], size: [1.5, 2.5], color: '#ffffff' });
      return;
    }
    if (e.type === 'kill') {
      const t = s.tanks[e.tank];
      const c = TEAMS[t.team];
      const [x, y] = place(t, 0);
      boom(x, y, 25, [c.main, c.light, c.dark, '#26302e']);
      addDecal({ kind: 'scorch', x, y, seed: s.tick * 17 + t.id, color: c.dark });
      if (t.id === last.me) shake.hit(0.8);
      else if (last.viewer !== null && t.team === last.viewer) shake.hit(0.45);
    } else if (e.type === 'base') {
      const x = mid(e.x);
      const y = mid(e.y);
      const c = TEAMS[e.team];
      jolts[e.team].kick(7);
      if (e.hp > 0) {
        add('ring', x, y, 40, 0.4, c.light);
        add('glow', x, y, 44, 0.2, c.light);
        chips.burst({ x, y, count: amount(10), speed: [60, 190], drag: 4, life: [0.3, 0.6], size: [3, 6], spin: [-12, 12], color: [c.main, c.light, '#ffffff'] });
        shake.hit(last.viewer === null || last.viewer === e.team ? 0.6 : 0.4);
      } else {
        boom(x, y, 52, [c.main, c.light, c.dark, '#3d4a48']);
        add('ring', x, y, 130, 0.7, c.light);
        addDecal({ kind: 'crater', x, y, seed: s.tick + e.team, color: c.dark });
        shake.hit(1);
      }
    } else if (e.type === 'bomb') {
      const x = mid(e.x);
      const y = mid(e.y);
      boom(x, y, 40, ['#3d4a48', '#26302e', '#8a6035']);
      addDecal({ kind: 'crater', x, y, seed: s.tick * 13 + at(e.x, e.y) });
      shake.hit(0.65 * near(s, x, y));
    }
  };

  const drawFx = () => {
    ctx.save();
    smoke.each((p, t) => {
      ctx.globalAlpha = 0.5 * (1 - t);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.7 + t), 0, 7);
      ctx.fill();
    });
    chips.each((p, t) => {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
      ctx.restore();
    });
    ctx.globalAlpha = 1;
    fire.each((p, t) => {
      ctx.fillStyle = t < 0.18 ? '#fffbe6' : t < 0.45 ? '#ffd257' : t < 0.75 ? '#ff8b38' : '#7a4536';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1 - t * t), 0, 7);
      ctx.fill();
    });
    ctx.lineCap = 'round';
    sparks.each((p, t) => {
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
      ctx.stroke();
    });

    for (const f of fxs) {
      const t = f.age / f.life;
      ctx.globalAlpha = 1 - t;
      if (f.kind === 'glow') {
        ctx.globalCompositeOperation = 'lighter';
        glow(ctx, f.x, f.y, f.size * (0.7 + 0.3 * t), f.color);
        ctx.globalCompositeOperation = 'source-over';
      } else if (f.kind === 'ring') {
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 1 + (1 - t) * f.size * 0.16;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size * ease.outCubic(t), 0, 7);
        ctx.stroke();
      } else if (f.kind === 'shield') {
        // 一道弧擋在砲彈來的那一側
        const a = Math.atan2(-DY[f.dir!], -DX[f.dir!]);
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 4 * (1 - t) + 1;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size + 5 * t, a - 0.85, a + 0.85);
        ctx.stroke();
      } else if (f.kind === 'jump') {
        // 光點帶著尾巴飛過去，後半段在新的車上散開
        const head = ease.outCubic(clamp(t * 1.6, 0, 1));
        const tail = ease.outCubic(clamp(t * 1.6 - 0.35, 0, 1));
        ctx.globalAlpha = clamp((1 - t) * 3, 0, 1);
        ctx.strokeStyle = f.color;
        ctx.lineCap = 'round';
        ctx.lineWidth = f.size;
        ctx.beginPath();
        ctx.moveTo(lerp(f.x, f.toX!, tail), lerp(f.y, f.toY!, tail));
        ctx.lineTo(lerp(f.x, f.toX!, head), lerp(f.y, f.toY!, head));
        ctx.stroke();
        glow(ctx, lerp(f.x, f.toX!, head), lerp(f.y, f.toY!, head), 26, f.color);
      } else label(f.text!, f.x, f.y - 12 * ease.outCubic(t), f.size, f.color);
    }
    ctx.restore();
  };

  /** 手機上場地縮到一半大，字要反過來放大才讀得到 */
  const label = (text: string, x: number, y: number, size: number, color: string) => {
    const px = Math.max(size, 11 / fit.scale);
    ctx.font = `800 ${px}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const half = ctx.measureText(text).width / 2 + 4;
    const tx = clamp(x, half, SIZE - half);
    const ty = clamp(y, px * 0.7, SIZE - px * 0.7);
    ctx.lineJoin = 'round';
    ctx.lineWidth = px * 0.3;
    ctx.strokeStyle = INK;
    ctx.strokeText(text, tx, ty);
    ctx.fillStyle = color;
    ctx.fillText(text, tx, ty);
  };

  const drawMe = (s: BattleState, t: Tank, p: TankPose) => {
    const still = reducedMotion();
    const intro = clamp((INTRO - (s.tick - since)) / TICKS, 0, 1);
    const big = 1 + intro * 0.5;
    ctx.save();
    // 光圈同時是裝填表：繞滿一圈就能再開砲
    const full = s.tick >= RULES.fastAt ? RULES.reloadFast : RULES.reload;
    const ready = 1 - clamp(t.reload / full, 0, 1);
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(5, 14, 12, 0.55)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 21.5, 0, 7);
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = ready < 1 ? '#ffd257' : '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 21.5, -HALF, -HALF + Math.PI * 2 * ready);
    ctx.stroke();
    if (intro && !still) {
      const wave = (time * 0.9) % 1;
      ctx.globalAlpha = intro * wave;
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 24 + (1 - wave) * 46, 0, 7);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // 小箭頭平常在上面；貼著上緣時換到下面
    const side = p.y < PAD + CELL * 1.6 ? 1 : -1;
    const tipY = p.y + side * (26 + (still ? 0 : Math.sin(time * 5) * 2));
    ctx.beginPath();
    ctx.moveTo(p.x, tipY);
    ctx.lineTo(p.x - 7 * big, tipY + side * 9 * big);
    ctx.lineTo(p.x + 7 * big, tipY + side * 9 * big);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    if (intro) {
      ctx.globalAlpha = intro;
      label('你', p.x, tipY + side * (13 + 9 * big), 18, '#ffffff');
    }
    ctx.restore();
  };

  /** 無敵的罩子：外圈是剩多久，快沒了會一閃一閃 */
  const drawBubble = (t: Tank, p: TankPose) => {
    const left = t.shield / RULES.shield;
    const ending = t.shield <= 12 && !reducedMotion();
    ctx.save();
    ctx.globalAlpha = ending ? 0.45 + 0.55 * Math.abs(Math.cos(time * 9)) : 1;
    const r = 27 + (reducedMotion() ? 0 : Math.sin(time * 6));
    const fill = ctx.createRadialGradient(p.x, p.y, r * 0.35, p.x, p.y, r);
    fill.addColorStop(0, 'rgba(120, 232, 255, 0.05)');
    fill.addColorStop(1, 'rgba(120, 232, 255, 0.5)');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 7);
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#9ff0ff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, -HALF, -HALF + Math.PI * 2 * left);
    ctx.stroke();
    ctx.restore();
  };

  /** 選車：其他東西壓暗，能接手的亮著，選中的有框和字 */
  const drawChoose = (s: BattleState, { ids, pick }: NonNullable<DrawOptions['choose']>) => {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 14, 12, 0.62)';
    ctx.fillRect(PAD, PAD, N_SPAN, N_SPAN);
    for (const id of ids) {
      const p = poseOf(s.tanks[id]);
      const on = id === pick;
      if (on) glow(ctx, p.x, p.y, 46, '#ffc61a');
      drawTank(ctx, s.tanks[id].team, p);
      const r = on ? 25 + (reducedMotion() ? 0 : Math.sin(time * 6) * 1.5) : 21;
      ctx.lineWidth = on ? 4 : 2;
      ctx.strokeStyle = on ? '#ffc61a' : 'rgba(255, 255, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, 7);
      ctx.stroke();
      if (on) label('開這台', p.x, p.y + (p.y < PAD + CELL * 2 ? 42 : -42), 17, '#ffc61a');
    }
    ctx.restore();
  };

  // ── 介面 ──────────────────────────────────────────────

  const clearFx = () => {
    for (const pool of [chips, sparks, fire, smoke]) pool.clear();
    fxs = [];
    poses.clear();
    births.clear();
    friendTip.clear();
    for (const j of jolts) Object.assign(j, { value: 1, target: 1, velocity: 0 });
  };

  const advance = (s: BattleState, dt: number) => {
    time += dt;
    for (const pool of [chips, sparks, fire, smoke]) pool.update(dt);
    for (const f of fxs) f.age += dt;
    fxs = fxs.filter((f) => f.age < f.life);
    for (const j of jolts) j.update(dt);
    shake.update(dt);
    smokeClock += dt;
    if (smokeClock < 0.14) return;
    smokeClock = 0;
    for (const t of s.teams) {
      if (t.hp > 2) continue;
      smoke.burst({ x: mid(t.x), y: mid(t.y), count: 1, angle: -HALF, spread: 0.8, speed: [14, 34], life: [0.8, 1.5], size: [5, 9], color: t.hp ? '#8b9a96' : '#1a2220' });
    }
  };

  return {
    canvas,

    point(event) {
      const p = fit.point(event);
      return { x: (p.x - mid(0)) / CELL, y: (p.y - mid(0)) / CELL };
    },

    possess(s, from, to) {
      const a = poseOf(s.tanks[from]);
      const b = poseOf(s.tanks[to]);
      add('jump', a.x, a.y, 7, 0.6, '#9ff0ff', { toX: b.x, toY: b.y });
      add('ring', b.x, b.y, 60, 0.7, '#9ff0ff');
      add('glow', b.x, b.y, 60, 0.5, '#9ff0ff');
      sparks.burst({ x: b.x, y: b.y, count: amount(22), speed: [80, 240], drag: 4, life: [0.25, 0.6], size: [1.6, 3], color: ['#ffffff', '#9ff0ff'] });
    },

    reset(s) {
      clearFx();
      decals = [];
      stale = true;
      for (const t of s.tanks) poseOf(t);
    },

    feed(events, s) {
      for (const e of events) onEvent(e, s);
      const live = new Set(s.shells.map((b) => b.id));
      for (const id of births.keys()) if (!live.has(id)) births.delete(id);
      for (const b of s.shells) if (!births.has(b.id)) births.set(b.id, place(s.tanks[b.owner], 0));
    },

    draw(s, o) {
      if (o.me !== last.me) since = s.tick;
      last = { viewer: o.viewer, me: o.me };
      const dt = Math.min(o.frame, 0.1);
      // 結束後規則不再走，sub 若還在循環，沒走完的坦克和砲彈會原地抖
      const sub = s.over ? 0 : clamp(o.sub, 0, 1);
      advance(s, dt);
      syncLayers(s);

      fit.clear(TABLE);
      ctx.save();
      ctx.translate(shake.x, shake.y);
      stamp(floor);
      stamp(walls);

      // 加快、轟炸階段把場邊換色，不必看計時器也知道
      if (s.tick >= RULES.fastAt) {
        ctx.strokeStyle = s.tick >= RULES.bombAt ? '#ff5b4d' : '#ffb84d';
        ctx.lineWidth = 3;
        ctx.strokeRect(PAD - 3, PAD - 3, N_SPAN + 6, N_SPAN + 6);
      }

      const warns = s.strikes.map((k) => {
        const gone = RULES.bombWarn - k.left + sub;
        const sec = gone / TICKS;
        // 每秒 1.5 下加快到 3 下；再快就會變成刺眼的閃爍
        const beat = reducedMotion() ? 0.5 : 0.5 - 0.5 * Math.cos(Math.PI * 2 * (1.5 * sec + 0.5 * sec * sec));
        return { ...k, t: clamp(gone / RULES.bombWarn, 0, 1), beat };
      });
      for (const k of warns) drawWarn(ctx, k.x, k.y, k.t, k.beat, false);
      // 主堡炸不到，所以不能被預警染紅
      s.teams.forEach((t, i) => drawBase(ctx, i, mid(t.x), mid(t.y), t.hp, t.out, time, jolts[i].value, s.law));

      const seen = s.tanks.filter((t) => t.alive && (o.viewer === null || canSee(s, o.viewer, t)));
      for (const t of s.tanks) {
        if (!t.alive) continue;
        const p = poseOf(t);
        const [x, y] = place(t, sub);
        const went = Math.abs(x - p.x) + Math.abs(y - p.y);
        p.roll += went;
        p.x = x;
        p.y = y;
        // 走最短的那一邊轉；兩拍（0.1 秒）內要大致轉完
        const diff = Math.atan2(Math.sin(t.dir * HALF - p.angle), Math.cos(t.dir * HALF - p.angle));
        p.angle = Math.abs(diff) < 0.01 ? t.dir * HALF : p.angle + diff * (1 - Math.exp(-40 * dt));
        p.recoil *= Math.exp(-11 * dt);
        if (went > 0 && !reducedMotion() && Math.random() < dt * 9 && seen.includes(t)) {
          smoke.burst({ x: x - DX[t.dir] * 13, y: y - DY[t.dir] * 13, count: 1, speed: [4, 14], life: [0.25, 0.5], size: [2.5, 4.5], color: '#6f8f84' });
        }
      }
      for (const t of seen) drawTank(ctx, t.team, poseOf(t));

      stamp(grass);
      const leafy = (x: number, y: number) => s.cells[at(x, y)] === Cell.Grass;
      for (const t of seen) {
        if (!leafy(t.x, t.y) && !leafy(t.fx, t.fy)) continue;
        // 剛開過砲的比較實，等於告訴你「現在露餡了」
        ctx.globalAlpha = t.reveal ? 0.9 : 0.65;
        drawTank(ctx, t.team, poseOf(t));
      }
      ctx.globalAlpha = 1;
      for (const k of warns) drawWarn(ctx, k.x, k.y, k.t, k.beat, true);

      for (const t of seen) if (t.shield) drawBubble(t, poseOf(t));
      if (o.choose) drawChoose(s, o.choose);

      const mine = o.me === null ? undefined : s.tanks[o.me];
      if (mine?.alive) drawMe(s, mine, poseOf(mine));
      // 砲彈壓在草叢和玩家標記上面：往上開砲時才不會被自己的箭頭蓋住
      for (const b of s.shells) {
        const far = flown(b, s, sub) * CELL;
        const x = mid(b.x) + DX[b.dir] * far;
        const y = mid(b.y) + DY[b.dir] * far;
        const from = births.get(b.id);
        const run = from ? Math.abs(x - from[0]) + Math.abs(y - from[1]) - 14 : 30;
        drawShell(ctx, b.team, x, y, DX[b.dir], DY[b.dir], clamp(run, 0, 30));
      }
      drawFx();
      ctx.restore();
    },

    destroy() {
      clearFx();
      fit.destroy();
    },
  };
}
