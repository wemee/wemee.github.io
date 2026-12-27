/**
 * 坦克攻堡的造型：桌墊上的紙箱玩具戰場。全是純畫圖函式，不記狀態；時序與特效在 view.ts。
 */
import { createRng } from '@/lib/kit/rng';
import { at, Cell, HOUSE, inside, N, RULES, LAWS, type Law } from './rules';

export type Ctx = CanvasRenderingContext2D;

export const CELL = 32;
/** 場地外留的框 */
export const PAD = 14;
export const N_SPAN = N * CELL;
export const SIZE = N_SPAN + PAD * 2;
/** 格子座標 → 該格中心的世界座標 */
export const mid = (v: number) => PAD + (v + 0.5) * CELL;

const TAU = Math.PI * 2;
export const INK = '#0a1614';
export const TABLE = '#0b1a17';

/**
 * 色弱也要分得出來：除了顏色，砲塔的形狀和明暗也不同（0、2 淺色砲塔，1、3 深色砲塔）。
 */
export const TEAMS = [
  { main: '#3aa0ff', light: '#b4dbff', dark: '#1a5b9b', cap: '#eef7ff', rim: '#1a5b9b' },
  { main: '#ff5a4a', light: '#ffc0b7', dark: '#a32c22', cap: '#470f0a', rim: '#ffc0b7' },
  { main: '#ffcf3f', light: '#ffeeb0', dark: '#a27a0c', cap: '#fffbe8', rim: '#7d5d05' },
  { main: '#a673ff', light: '#dccaff', dark: '#5c33a6', cap: '#251047', rim: '#dccaff' },
] as const;

function poly(ctx: Ctx, points: number[]) {
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.closePath();
}

function round(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function disc(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

const glows = new Map<string, HTMLCanvasElement>();
/** 光暈先畫成小圖再貼；每幀建漸層或用 shadowBlur，手機會掉幀 */
export function glow(ctx: Ctx, x: number, y: number, r: number, color: string) {
  let img = glows.get(color);
  if (!img) {
    img = document.createElement('canvas');
    img.width = img.height = 128;
    const g = img.getContext('2d')!;
    const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    fill.addColorStop(0, color);
    fill.addColorStop(0.35, `${color}88`);
    fill.addColorStop(1, `${color}00`);
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);
    glows.set(color, img);
  }
  ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
}

// ── 地板 ────────────────────────────────────────────────

export function drawFloor(ctx: Ctx) {
  const span = N * CELL;
  round(ctx, PAD - 7, PAD - 7, span + 14, span + 14, 12);
  ctx.fillStyle = '#1f423a';
  ctx.fill();
  round(ctx, PAD - 3, PAD - 3, span + 6, span + 6, 6);
  ctx.fillStyle = '#17352f';
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD, PAD, span, span);
  ctx.clip();
  // 淡淡的棋盤格，走幾格、砲彈會不會打到，用看的就知道
  ctx.fillStyle = '#1b3c35';
  for (let y = 0; y < N; y++) for (let x = y % 2; x < N; x += 2) ctx.fillRect(PAD + x * CELL, PAD + y * CELL, CELL, CELL);
  // 裁切墊的斜線與中央圓
  ctx.strokeStyle = 'rgba(150, 220, 195, 0.07)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of [[0, 0, 1, 1], [1, 0, 0, 1], [0, 0.5, 1, 0.5]]) {
    ctx.moveTo(PAD + x1 * span, PAD + y1 * span);
    ctx.lineTo(PAD + x2 * span, PAD + y2 * span);
  }
  ctx.stroke();
  disc(ctx, SIZE / 2, SIZE / 2, CELL * 3.5);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = 'rgba(150, 220, 195, 0.35)';
  for (let i = 0; i <= N; i++) {
    const long = i % 5 === 0 ? 5 : 3;
    ctx.fillRect(PAD + i * CELL - 0.5, PAD - 3 - long + 3, 1, long - 1);
    ctx.fillRect(PAD - 3 - long + 3, PAD + i * CELL - 0.5, long - 1, 1);
  }
}

export interface Decal { kind: 'scorch' | 'crater' | 'scraps'; x: number; y: number; seed: number; color?: string }

/** 留在地上的痕跡。用種子畫，改視窗大小重畫時才會長得一樣 */
export function drawDecal(ctx: Ctx, d: Decal) {
  const rng = createRng(d.seed);
  ctx.save();
  ctx.beginPath();
  ctx.rect(PAD, PAD, N * CELL, N * CELL);
  ctx.clip();
  if (d.kind !== 'scraps') {
    const big = d.kind === 'crater';
    const r = big ? 40 : 19;
    ctx.fillStyle = '#050b0a';
    for (let i = 0; i < (big ? 14 : 9); i++) {
      const a = rng.range(0, TAU);
      const far = rng.range(0, r * 0.55);
      ctx.globalAlpha = big ? 0.1 : 0.16;
      disc(ctx, d.x + Math.cos(a) * far, d.y + Math.sin(a) * far, rng.range(r * 0.35, r * 0.75));
      ctx.fill();
    }
    // 放射狀的燻痕
    ctx.strokeStyle = '#050b0a';
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU + rng.range(-0.25, 0.25);
      const end = r * rng.range(0.9, 1.3);
      ctx.lineWidth = rng.range(1.5, 4);
      ctx.beginPath();
      ctx.moveTo(d.x + Math.cos(a) * r * 0.5, d.y + Math.sin(a) * r * 0.5);
      ctx.lineTo(d.x + Math.cos(a) * end, d.y + Math.sin(a) * end);
      ctx.stroke();
    }
  }
  // 碎片壓得很暗，免得被當成還擋得住人的東西
  if (d.color) {
    ctx.fillStyle = d.color;
    ctx.globalAlpha = 0.5;
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.translate(d.x + rng.range(-14, 14), d.y + rng.range(-14, 14));
      ctx.rotate(rng.range(0, TAU));
      const w = rng.range(2.5, 6);
      ctx.fillRect(-w / 2, -1.2, w, 2.4);
      ctx.restore();
    }
  }
  ctx.restore();
}

// ── 牆與草叢 ────────────────────────────────────────────

function drawBrick(ctx: Ctx, x: number, y: number, hp: number, seed: number) {
  const rng = createRng(seed * 7919 + 13);
  const hurt = hp < RULES.brickHp;
  round(ctx, x + 1, y + 6, 30, 25, 2.5);
  ctx.fillStyle = hurt ? '#6b4827' : '#8a6035';
  ctx.fill();
  round(ctx, x + 1, y + 1, 30, 25, 2.5);
  ctx.fillStyle = hurt ? '#b4824c' : ['#d2a267', '#cc9b60', '#d6a86e'][rng.int(0, 2)];
  ctx.fill();
  ctx.strokeStyle = hurt ? '#cf9f69' : '#ecc992';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  if (!hurt) {
    // 封箱膠帶
    const flat = rng.chance(0.5);
    ctx.fillStyle = 'rgba(255, 240, 208, 0.42)';
    if (flat) ctx.fillRect(x + 1, y + 10.5, 30, 6);
    else ctx.fillRect(x + 13, y + 1, 6, 25);
    ctx.fillStyle = 'rgba(110, 70, 30, 0.45)';
    if (flat) ctx.fillRect(x + 1, y + 13, 30, 1);
    else ctx.fillRect(x + 15.5, y + 1, 1, 25);
    return;
  }
  // 剩一發：中間破一個大洞、翻出白色紙邊，手機上也看得出來
  const hole: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const r = i % 2 ? rng.range(5, 7) : rng.range(9.5, 12);
    hole.push(x + 16 + Math.cos(a) * r, y + 13.5 + Math.sin(a) * r * 0.85);
  }
  poly(ctx, hole);
  ctx.fillStyle = '#2c1b0d';
  ctx.fill();
  ctx.strokeStyle = '#f6dfb8';
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawSteel(ctx: Ctx, x: number, y: number) {
  round(ctx, x + 0.5, y + 6, 31, 25.5, 3);
  ctx.fillStyle = '#5b7080';
  ctx.fill();
  round(ctx, x + 0.5, y + 0.5, 31, 26, 3);
  ctx.fillStyle = '#a9bdcb';
  ctx.fill();
  poly(ctx, [x + 9, y + 1, x + 18, y + 1, x + 8, y + 26, x + 1, y + 26, x + 1, y + 21]);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.fill();
  round(ctx, x + 1.5, y + 1.5, 29, 24, 2.5);
  ctx.strokeStyle = '#e4eef5';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#566b7a';
  for (const [dx, dy] of [[6, 6], [26, 6], [6, 21], [26, 21]]) {
    disc(ctx, x + dx, y + dy, 2);
    ctx.fill();
  }
}

/** 只重畫 (x0,y0)～(x1,y1) 這幾格；往外多畫一圈，影子才不會被切掉 */
export function drawWalls(ctx: Ctx, cells: number[], hp: number[], x0: number, y0: number, x1: number, y1: number) {
  patch(ctx, x0, y0, x1, y1, (each) => {
    ctx.fillStyle = 'rgba(3, 12, 10, 0.42)';
    each((x, y) => {
      const c = cells[at(x, y)];
      if (c !== Cell.Brick && c !== Cell.Steel) return;
      round(ctx, PAD + x * CELL + 4, PAD + y * CELL + 7, 32, 29, 4);
      ctx.fill();
    });
    each((x, y) => {
      const i = at(x, y);
      if (cells[i] === Cell.Brick) drawBrick(ctx, PAD + x * CELL, PAD + y * CELL, hp[i], i);
      else if (cells[i] === Cell.Steel) drawSteel(ctx, PAD + x * CELL, PAD + y * CELL);
    });
  });
}

const LEAVES = ['#4fc25a', '#6fdc69', '#8bea74', '#5fd062', '#a6f284'];

export function drawGrass(ctx: Ctx, cells: number[], x0: number, y0: number, x1: number, y1: number) {
  patch(ctx, x0, y0, x1, y1, (each) => {
    const grass = (fn: (x: number, y: number) => void) =>
      each((x, y) => cells[at(x, y)] === Cell.Grass && fn(x, y));
    grass((x, y) => {
      ctx.fillStyle = 'rgba(3, 14, 10, 0.4)';
      round(ctx, PAD + x * CELL, PAD + y * CELL + 3, CELL + 3, CELL + 2, 9);
      ctx.fill();
    });
    grass((x, y) => {
      ctx.fillStyle = '#35a04a';
      round(ctx, PAD + x * CELL - 1, PAD + y * CELL - 1, CELL + 2, CELL + 2, 3);
      ctx.fill();
    });
    grass((x, y) => {
      const rng = createRng(at(x, y) * 104729 + 5);
      for (let i = 0; i < 15; i++) {
        // 四乘四鋪開再抖動，葉子才會均勻蓋滿，不會剛好露出一塊
        const lx = PAD + x * CELL + 4 + (i % 4) * 8 + rng.range(-3, 3);
        const ly = PAD + y * CELL + 4 + (i >> 2) * 8 + rng.range(-3, 3);
        const a = rng.range(-0.9, 0.9) + (rng.chance(0.5) ? Math.PI : 0);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, 6.5);
        ctx.quadraticCurveTo(-5, 0, 0, -7);
        ctx.quadraticCurveTo(5, 0, 0, 6.5);
        ctx.fillStyle = rng.pick(LEAVES);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20, 90, 45, 0.55)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
      }
    });
  });
}

function patch(
  ctx: Ctx, x0: number, y0: number, x1: number, y1: number,
  draw: (each: (fn: (x: number, y: number) => void) => void) => void,
) {
  ctx.save();
  // 裁切邊界對齊實際像素，不然反鋸齒會在接縫留下一條淡線
  const m = ctx.getTransform();
  const left = Math.round(m.e + (PAD + (x0 - 0.5) * CELL) * m.a);
  const top = Math.round(m.f + (PAD + (y0 - 0.5) * CELL) * m.d);
  ctx.resetTransform();
  ctx.beginPath();
  ctx.rect(left, top, Math.round((x1 - x0 + 2) * CELL * m.a), Math.round((y1 - y0 + 2) * CELL * m.d));
  ctx.clip();
  ctx.setTransform(m);
  ctx.clearRect(0, 0, SIZE, SIZE);
  draw((fn) => {
    for (let y = y0 - 2; y <= y1 + 2; y++) for (let x = x0 - 2; x <= x1 + 2; x++) if (inside(x, y)) fn(x, y);
  });
  ctx.restore();
}

// ── 坦克 ────────────────────────────────────────────────

export interface TankPose { x: number; y: number; angle: number; /** 0～1 後座 */ recoil: number; /** 履帶捲了多遠 */ roll: number }

/** 朝上畫，再轉到 angle */
export function drawTank(ctx: Ctx, team: number, p: TankPose) {
  const c = TEAMS[team];
  const heavy = team % 2 === 1;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.save();
  ctx.translate(2, 4);
  ctx.rotate(p.angle);
  round(ctx, -14, -13, 28, 27, 4);
  ctx.fillStyle = 'rgba(3, 12, 10, 0.42)';
  ctx.fill();
  ctx.restore();

  ctx.rotate(p.angle);
  ctx.translate(0, p.recoil * 2.5);

  // 履帶
  ctx.fillStyle = '#26393a';
  round(ctx, -14.5, -14, 8.5, 28, 3);
  ctx.fill();
  round(ctx, 6, -14, 8.5, 28, 3);
  ctx.fill();
  ctx.fillStyle = '#8fa6a2';
  const step = 5.6;
  for (let y = -13 + (((p.roll % step) + step) % step); y < 12.5; y += step) {
    ctx.fillRect(-13.3, y, 6, 2);
    ctx.fillRect(7.3, y, 6, 2);
  }

  // 車身：0、2 圓潤，1、3 切角
  if (heavy) poly(ctx, [-6, -13, 6, -13, 10.5, -8, 10.5, 9, 7, 13, -7, 13, -10.5, 9, -10.5, -8]);
  else round(ctx, -10.5, -12.5, 21, 25.5, 6);
  ctx.fillStyle = c.main;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = c.dark;
  ctx.fillRect(-6.5, 8.5, 13, 2.6);
  ctx.fillStyle = c.light;
  ctx.fillRect(-6, -10.6, 12, 2);

  // 砲管
  const back = p.recoil * 5;
  ctx.fillStyle = INK;
  ctx.fillRect(-3.6, -19 + back, 7.2, 16);
  ctx.fillStyle = c.cap;
  ctx.fillRect(-2.1, -17.8 + back, 4.2, 16);
  ctx.fillStyle = c.rim;
  ctx.fillRect(-3, -18.4 + back, 6, 3.2);

  // 砲塔：圓、方、三角、菱形
  if (team === 0) disc(ctx, 0, 1, 7);
  else if (team === 1) round(ctx, -6.6, -5.6, 13.2, 13.2, 1.5);
  else if (team === 2) poly(ctx, [0, -8, 8, 6.5, -8, 6.5]);
  else poly(ctx, [0, -8, 8, 1, 0, 10, -8, 1]);
  ctx.fillStyle = c.cap;
  ctx.fill();
  ctx.strokeStyle = c.rim;
  ctx.lineWidth = 1.7;
  ctx.stroke();
  drawMark(ctx, team, 0, 1.4, 2.6, c.main);
  ctx.restore();
}

/** 隊徽：圓點、橫條、三角、菱形。砲塔與旗子共用 */
function drawMark(ctx: Ctx, team: number, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  if (team === 0) disc(ctx, x, y, r);
  else if (team === 1) round(ctx, x - r * 1.3, y - r * 0.55, r * 2.6, r * 1.1, 0.5);
  else if (team === 2) poly(ctx, [x, y - r, x + r, y + r * 0.8, x - r, y + r * 0.8]);
  else poly(ctx, [x, y - r * 1.2, x + r, y, x, y + r * 1.2, x - r, y]);
  ctx.fill();
}

// ── 主堡 ────────────────────────────────────────────────

/** 比一格大一點、壓在磚牆上：外圈六段就是血量，中間插旗 */
export function drawBase(ctx: Ctx, team: number, x: number, y: number, hp: number, out: boolean, time: number, scale: number, law: Law = LAWS[HOUSE]) {
  const c = TEAMS[team];
  ctx.save();
  ctx.translate(x, y);
  if (hp <= 0) {
    drawRuin(ctx, team);
    ctx.restore();
    return;
  }
  if (!out) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.3 + 0.08 * Math.sin(time * 2.4);
    glow(ctx, 0, 0, 46, c.main);
    ctx.restore();
  }
  ctx.scale(scale, scale);
  disc(ctx, 0, 0, 20.5);
  ctx.fillStyle = INK;
  ctx.fill();
  disc(ctx, 0, 0, 13);
  ctx.fillStyle = out ? '#33403e' : c.dark;
  ctx.fill();

  // 打不壞的主堡：外圈是一整圈鋼，不分格
  const parts = law.siege ? law.baseHp : 1;
  const gap = law.siege ? Math.min(0.09, 0.6 / parts) : 0;
  const slice = TAU / parts;
  ctx.lineWidth = 4.6;
  // 剩兩格以下慢慢明滅，提醒該回防了
  const weak = hp <= 2 && !out ? 0.65 + 0.35 * Math.sin(time * 7) : 1;
  for (let i = 0; i < parts; i++) {
    const from = -Math.PI / 2 + i * slice + gap;
    ctx.beginPath();
    ctx.arc(0, 0, 16.8, from, from + slice - gap * 2);
    const full = i < hp;
    ctx.globalAlpha = full ? weak : 1;
    ctx.strokeStyle = !full ? '#2b3b38' : out ? '#7c8a87' : law.siege ? c.light : '#dfe8ec';
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // 旗子
  const wave = out ? 0 : Math.sin(time * 4) * 1.4;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-6.4, -10, 2, 20);
  ctx.beginPath();
  ctx.moveTo(-4.4, -9.5);
  ctx.quadraticCurveTo(1, -11 + wave, 9.5, -8.2 - wave);
  ctx.lineTo(9.5, 1.6 - wave);
  ctx.quadraticCurveTo(1, -0.6 + wave, -4.4, 1.4);
  ctx.closePath();
  ctx.fillStyle = out ? '#9aa6a3' : c.main;
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  drawMark(ctx, team, 2.6, -4.1, 2.7, '#ffffff');
  ctx.restore();
}

function drawRuin(ctx: Ctx, team: number) {
  const rng = createRng(team + 41);
  ctx.globalAlpha = 0.75;
  disc(ctx, 0, 0, 23);
  ctx.fillStyle = '#060b0a';
  ctx.fill();
  ctx.globalAlpha = 1;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rng.range(-0.2, 0.2);
    ctx.save();
    ctx.translate(Math.cos(a) * rng.range(7, 15), Math.sin(a) * rng.range(7, 15));
    ctx.rotate(rng.range(0, TAU));
    ctx.fillStyle = i % 3 ? '#3d4a48' : TEAMS[team].dark;
    const w = rng.range(6, 11);
    ctx.fillRect(-w / 2, -2.6, w, 5.2);
    ctx.restore();
  }
  // 折斷的旗桿
  ctx.strokeStyle = '#aebbb8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-4, 8);
  ctx.lineTo(-3, -2);
  ctx.lineTo(7, -6);
  ctx.stroke();
}

// ── 砲彈與轟炸預警 ──────────────────────────────────────

/** (x,y) 是彈頭中心；tail 是曳光多長，剛出膛時要短，才不會從車尾冒出來 */
export function drawShell(ctx: Ctx, team: number, x: number, y: number, dx: number, dy: number, tail: number) {
  const c = TEAMS[team];
  ctx.lineCap = 'round';
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = c.main;
  ctx.lineWidth = 6;
  line(ctx, x, y, x - dx * tail, y - dy * tail);
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = c.light;
  ctx.lineWidth = 3;
  line(ctx, x, y, x - dx * tail * 0.6, y - dy * tail * 0.6);
  ctx.globalAlpha = 1;
  disc(ctx, x, y, 6);
  ctx.fillStyle = c.main;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  disc(ctx, x, y, 3.4);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function line(ctx: Ctx, x1: number, y1: number, x2: number, y2: number) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

/** 炸 3×3 就畫 3×3 的方框，才知道哪一格算安全。t：0 剛亮 → 1 落彈；beat：0～1 明滅 */
export function drawWarn(ctx: Ctx, x: number, y: number, t: number, beat: number, over: boolean) {
  const edge = PAD + N * CELL;
  const left = Math.max(mid(x) - CELL * 1.5, PAD);
  const top = Math.max(mid(y) - CELL * 1.5, PAD);
  const w = Math.min(mid(x) + CELL * 1.5, edge) - left;
  const h = Math.min(mid(y) + CELL * 1.5, edge) - top;
  const heat = 0.35 + 0.65 * t;
  ctx.save();
  round(ctx, left + 1.5, top + 1.5, w - 3, h - 3, 9);
  ctx.fillStyle = '#ff2f2f';
  // 坦克下面鋪滿色，草叢上面只留薄薄一層，兩邊都看得到又不會把坦克染紅
  ctx.globalAlpha = heat * (over ? 0.1 : 0.22 + 0.24 * beat);
  ctx.fill();
  if (over) {
    ctx.globalAlpha = heat * (0.65 + 0.35 * beat);
    ctx.strokeStyle = '#ff5b4d';
    ctx.lineWidth = 2 + 1.5 * t;
    ctx.stroke();
    ctx.clip();
    // 收攏的圓：收到中心就是落彈
    ctx.strokeStyle = '#ffe1d6';
    ctx.lineWidth = 2.4;
    disc(ctx, mid(x), mid(y), 4 + (1 - t) * CELL * 1.45);
    ctx.stroke();
    ctx.lineWidth = 2.4;
    line(ctx, mid(x) - 6, mid(y), mid(x) + 6, mid(y));
    line(ctx, mid(x), mid(y) - 6, mid(x), mid(y) + 6);
  }
  ctx.restore();
}
