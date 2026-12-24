/**
 * 把山切開從側面看：夜裡的剖面、兩端之間那顆電波、右邊跟著手走的記錄紙。
 * 全部是純函式，不碰 DOM。座標用 lessons/fresnel.ts 的 d（公里）和 u（比兩端地面連線高幾公尺）。
 *   const cam = wide(cut, box);          // 看得到整條路
 *   drawScene(ctx, { width, height, cam, cut, setup, … });
 */
import { groundAt, radiusAt, raise, sightLine, TAIPEI_101_M, type Cut, type Reading, type Setup } from '@/lib/rf/lessons/fresnel';
import { MAP_FONT } from '@/lib/rf/map/basemap';
import { docked } from '../dock';

export interface Cam {
  /** d = 0、u = 0 在畫面的哪裡 */
  x: number;
  y: number;
  /** px／公里、px／公尺 */
  sx: number;
  sy: number;
}
export const camX = (c: Cam, d: number): number => c.x + d * c.sx;
export const camY = (c: Cam, u: number): number => c.y - u * c.sy;
/** 高度比橫的放大幾倍 */
export const stretch = (c: Cam): number => (c.sy * 1000) / c.sx;

/** 兩個鏡頭之間：比例用等比的方式變，看起來才是等速推近 */
export function mixCam(a: Cam, b: Cam, t: number): Cam {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const mix = (p: number, q: number) => p * (q / p) ** t;
  const [sx, sy] = [mix(a.sx, b.sx), mix(a.sy, b.sy)];
  // 位移跟著比例走，不然會先滑開再放大
  const k = (p: number, q: number, now: number) => (Math.abs(q - p) < 1e-6 ? t : (now - p) / (q - p));
  return { sx, sy, x: a.x + (b.x - a.x) * k(a.sx, b.sx, sx), y: a.y + (b.y - a.y) * k(a.sy, b.sy, sy) };
}

export const NIGHT = '#14212f';
const CREAM = '#fff6e0';
const FLAME = '#ff7a24';
const SIGNAL = '#e8590c';
const RED = '#e5484d';
const INK = '#22292a';
/** 切面由上往下：草、表土、一層一層的紙 */
const LAYERS: [offset: number, fill: string][] = [
  [0, '#7fa05a'],
  [7, '#a9bd7c'],
  [24, '#cfd2a0'],
  [58, '#e6d9ae'],
  [112, '#e2c794'],
  [190, '#d3ab77'],
];

export interface Trace {
  /** 這條是誰，和手機上那張窄紙用的短名字 */
  name: string;
  short: string;
  /** 高度（公尺）→ 收到幾成 */
  points: [u: number, share: number][];
}

export interface Paper {
  left: number;
  right: number;
  /** 紙從哪裡開始；桌機上半截留給大大的數字 */
  top: number;
  bottom: number;
  /** 格線從哪裡開始 */
  graph: number;
}

export interface SceneState {
  width: number;
  height: number;
  cam: Cam;
  cut: Cut;
  setup: Setup;
  reading: Reading;
  /** 秒，電波往前跑 */
  time: number;
  /** 這一刻收到幾成，0～1（畫面用的，已經緩過） */
  share: number;
  paper: Paper;
  traces: Trace[];
  /** 記錄筆在哪個高度；null 是紙還沒開始寫 */
  pen: number | null;
  /** 從哪裡拉水平線過去，px */
  penFrom?: number;
  /** 紙上要標一條橫線的高度：視線在這裡 */
  mark?: number;
  /** 一座一座疊上去的 101，每座離定位還差幾 px 的高度（0 是放好了） */
  towers?: number[];
  /** 兩端的地名 */
  names: [string, string];
  /** 0～1，暈開的程度：電波從你這頭往前長出去 */
  grown?: number;
}

/** 暗下去的感覺不是線性的：剩四分之一看起來大約是一半亮 */
const glow = (share: number) => Math.max(0.1, share ** 0.42);

const STARS = Array.from({ length: 90 }, (_, i) => {
  const r = (k: number) => {
    const v = Math.sin((i + 1) * k) * 43758.5453;
    return v - Math.floor(v);
  };
  return { x: r(12.9898), y: r(78.233) ** 1.5, size: 0.6 + r(37.719) * 1.1, phase: r(93.989) * 6 };
});

function drawSky(ctx: CanvasRenderingContext2D, s: SceneState) {
  const g = ctx.createLinearGradient(0, 0, 0, s.height);
  g.addColorStop(0, '#101a2b');
  g.addColorStop(0.55, '#1c3345');
  g.addColorStop(1, '#2d5058');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s.width, s.height);
  for (const star of STARS) {
    ctx.globalAlpha = 0.35 + 0.3 * Math.sin(s.time * 0.9 + star.phase);
    ctx.fillStyle = CREAM;
    ctx.fillRect(star.x * s.width, star.y * s.height * 0.8, star.size, star.size);
  }
  ctx.globalAlpha = 1;
}

/** 地面的輪廓，左右都畫到畫面外 */
function groundPath(ctx: CanvasRenderingContext2D, s: SceneState, down = 0) {
  const { cam, cut, setup } = s;
  const foot = setup.peak ? groundAt(cut, setup.peak.d) : 0;
  ctx.beginPath();
  ctx.moveTo(-20, s.height + 40);
  // 高程是一格一格的，拉近了會看到折角。前後幾公尺平均一下，差不到二十公分
  const soft = cam.sx > 2000 ? 0.006 : 0;
  const at = (d: number) => (soft ? (groundAt(cut, d - soft) + 2 * groundAt(cut, d) + groundAt(cut, d + soft)) / 4 : groundAt(cut, d));
  for (let x = -20; x <= s.width + 20; x += 3) {
    const d = (x - cam.x) / cam.sx;
    ctx.lineTo(x, Math.min(s.height + 40, camY(cam, raise(at(d), d, setup.peak, foot)) + down));
  }
  ctx.lineTo(s.width + 20, s.height + 40);
  ctx.closePath();
}

function drawGround(ctx: CanvasRenderingContext2D, s: SceneState) {
  for (const [down, fill] of LAYERS) {
    groundPath(ctx, s, down);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = down ? 'rgba(90, 58, 24, 0.28)' : INK;
    ctx.lineWidth = down ? 1 : 2.4;
    ctx.stroke();
  }
}

/** 電波的外框，胖瘦乘上 k */
function eggPath(ctx: CanvasRenderingContext2D, s: SceneState, k = 1) {
  const { cam, cut, setup } = s;
  const n = 96;
  // 兩端收得很急，點要往兩端擠
  const at = (i: number) => (cut.km * (1 - Math.cos((Math.PI * i) / n))) / 2;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) ctx.lineTo(camX(cam, at(i)), camY(cam, sightLine(cut, setup, at(i)) + radiusAt(cut, setup.mhz, at(i)) * k));
  for (let i = n; i >= 0; i--) ctx.lineTo(camX(cam, at(i)), camY(cam, sightLine(cut, setup, at(i)) - radiusAt(cut, setup.mhz, at(i)) * k));
  ctx.closePath();
}

/** 橘色的電波：一道一道往前跑，過了最擠的那一點就照剩下的份暗掉 */
function drawEgg(ctx: CanvasRenderingContext2D, s: SceneState) {
  const { cam, cut, setup, reading } = s;
  const [x0, x1] = [camX(cam, 0), camX(cam, cut.km)];
  const left = Math.max(-20, x0);
  const reach = x0 + (x1 - x0) * (s.grown ?? 1);
  const right = Math.min(s.width + 20, x1, reach);
  if (right <= left) return;
  const tight = camX(cam, reading.tight.d);
  const dim = glow(s.share);
  const bright = (x: number) => 1 + (dim - 1) * Math.min(1, Math.max(0, (x - tight + 26) / Math.max(60, (x1 - x0) * 0.09)));

  /** 只畫到電波跑到的地方，前緣是鼓的 */
  const front = () => {
    if (reach >= x1) return;
    const mid = camY(cam, setup.fromM);
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(reach - 60, 0);
    ctx.quadraticCurveTo(reach + 60, mid, reach - 60, s.height);
    ctx.lineTo(-20, s.height);
    ctx.clip();
  };

  ctx.save();
  front();
  eggPath(ctx, s);
  ctx.clip();
  const base = ctx.createLinearGradient(left, 0, right, 0);
  for (let i = 0; i <= 24; i++) {
    const x = left + ((right - left) * i) / 24;
    base.addColorStop(i / 24, `rgba(255, 122, 36, ${(0.42 * bright(x)).toFixed(3)})`);
  }
  ctx.fillStyle = base;
  ctx.fillRect(left, 0, right - left, s.height);

  const gap = 17;
  const shift = (s.time * 46) % gap;
  ctx.lineCap = 'butt';
  for (let x = left - (left - x0) % gap + shift - gap; x < right + gap; x += gap) {
    if (x < left - 2 || x > right) continue;
    const d = (x - cam.x) / cam.sx;
    if (d <= 0 || d >= cut.km) continue;
    const r = radiusAt(cut, setup.mhz, d) * cam.sy;
    const y = camY(cam, sightLine(cut, setup, d));
    const b = bright(x);
    ctx.globalAlpha = 0.25 + 0.75 * b;
    ctx.strokeStyle = b > 0.6 ? FLAME : SIGNAL;
    ctx.lineWidth = 1.2 + 7.4 * b;
    // 波前往前鼓一點，看得出往哪邊跑
    const belly = Math.min(26, 4 + r * 0.16);
    ctx.beginPath();
    ctx.moveTo(x - belly, y - r - 2);
    ctx.quadraticCurveTo(x + belly, y, x - belly, y + r + 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  front();
  eggPath(ctx, s);
  ctx.strokeStyle = 'rgba(255, 214, 170, 0.9)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

/** 山咬進電波裡的那一口：外框在土裡繼續畫，咬掉的地方塗紅 */
function drawBite(ctx: CanvasRenderingContext2D, s: SceneState) {
  ctx.save();
  groundPath(ctx, s);
  ctx.clip();
  eggPath(ctx, s);
  ctx.fillStyle = 'rgba(179, 38, 30, 0.34)';
  ctx.fill();
  ctx.save();
  eggPath(ctx, s);
  ctx.clip();
  ctx.strokeStyle = 'rgba(179, 38, 30, 0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = -s.height; x < s.width; x += 9) {
    ctx.moveTo(x, s.height);
    ctx.lineTo(x + s.height, 0);
  }
  ctx.stroke();
  ctx.restore();
  eggPath(ctx, s);
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = '#8f1d17';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

/** 眼睛看過去的那條直線；碰到地就斷在那裡 */
function drawSight(ctx: CanvasRenderingContext2D, s: SceneState) {
  const { cam, cut, setup, reading } = s;
  const p = (d: number): [number, number] => [camX(cam, d), camY(cam, sightLine(cut, setup, d))];
  const line = (a: [number, number], b: [number, number], color: string, dash: number[]) => {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(16, 26, 43, 0.75)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.setLineDash(dash);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  };
  ctx.save();
  if (reading.clear) line(p(0), p(cut.km), CREAM, [9, 6]);
  else {
    line(p(reading.tight.d), p(cut.km), 'rgba(255, 246, 224, 0.35)', [2, 7]);
    line(p(0), p(reading.tight.d), CREAM, [9, 6]);
    const [x, y] = p(reading.tight.d);
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    for (const [color, width] of [[CREAM, 9], [RED, 5]] as const) {
      ctx.beginPath();
      ctx.moveTo(x - 9, y - 9);
      ctx.lineTo(x + 9, y + 9);
      ctx.moveTo(x + 9, y - 9);
      ctx.lineTo(x - 9, y + 9);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** 桿子：一節一節的，頂上是天線 */
function drawMast(ctx: CanvasRenderingContext2D, s: SceneState, end: 'from' | 'to', base = 0) {
  const { cam, cut, setup } = s;
  const tall = end === 'from' ? setup.fromM : setup.toM;
  const x = camX(cam, end === 'from' ? 0 : cut.km);
  const [foot, top] = [camY(cam, Math.min(base, tall)), camY(cam, tall)];
  if (x < -40 || x > s.width + 40) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x, foot);
  ctx.lineTo(x, top);
  ctx.stroke();
  ctx.strokeStyle = CREAM;
  ctx.lineWidth = 3;
  ctx.stroke();
  // 每一公尺一格，看得出拔了多高
  if (cam.sy > 18) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    for (let m = 1; m < tall; m++) {
      ctx.beginPath();
      ctx.moveTo(x - 5, camY(cam, m));
      ctx.lineTo(x + 5, camY(cam, m));
      ctx.stroke();
    }
  }
  ctx.fillStyle = CREAM;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(x, top, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** 一座台北 101，腳底在 (x, y)，高 h px */
export function draw101(ctx: CanvasRenderingContext2D, x: number, y: number, h: number): void {
  const w = h * 0.2;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#8fb8a8';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'round';
  const block = (bottom: number, top: number, wb: number, wt: number, fill = '#8fb8a8') => {
    ctx.beginPath();
    ctx.moveTo(-wb / 2, -bottom * h);
    ctx.lineTo(-wt / 2, -top * h);
    ctx.lineTo(wt / 2, -top * h);
    ctx.lineTo(wb / 2, -bottom * h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.stroke();
  };
  block(0, 0.21, w * 1.12, w * 0.74, '#a9cbbc');
  // 八節斗，每一節上寬下窄
  for (let i = 0; i < 8; i++) block(0.21 + i * 0.075, 0.21 + (i + 1) * 0.075, w * 0.66, w * 0.9);
  block(0.81, 0.88, w * 0.44, w * 0.34, '#a9cbbc');
  block(0.88, 1, w * 0.12, w * 0.05, CREAM);
  ctx.restore();
}

/** 記錄紙：直的是你手上那個東西的高度，橫的是山屋收到幾成。推過哪裡就寫到哪裡 */
function drawPaper(ctx: CanvasRenderingContext2D, s: SceneState) {
  const { left, right, top, bottom, graph } = s.paper;
  const w = right - left;
  const roomy = w > 120;
  const pad = roomy ? 22 : 11;
  const [a, b] = [left + pad, right - pad];
  const px = (share: number) => a + (b - a) * share;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 14, 24, 0.45)';
  ctx.fillRect(left + 5, top + 6, w, bottom - top);
  ctx.fillStyle = '#fffaf0';
  ctx.fillRect(left, top, w, bottom - top);
  ctx.beginPath();
  ctx.rect(left, top, w, bottom - top);
  ctx.clip();
  ctx.lineWidth = 1;
  // 橫的格線跟著鏡頭走，紙和左邊的剖面是同一把尺
  const every = [1, 5, 10, 50, 100, 500].find((m) => m * s.cam.sy > 26) ?? 500;
  ctx.strokeStyle = 'rgba(86, 128, 142, 0.22)';
  for (let u = Math.ceil((s.cam.y - bottom) / s.cam.sy / every) * every; camY(s.cam, u) > graph; u += every) {
    ctx.beginPath();
    ctx.moveTo(a, camY(s.cam, u));
    ctx.lineTo(b, camY(s.cam, u));
    ctx.stroke();
  }
  for (let i = 0; i <= 4; i++) {
    ctx.strokeStyle = i % 4 ? 'rgba(86, 128, 142, 0.3)' : 'rgba(34, 41, 42, 0.55)';
    ctx.beginPath();
    ctx.moveTo(px(i / 4), graph);
    ctx.lineTo(px(i / 4), bottom);
    ctx.stroke();
  }
  ctx.fillStyle = INK;
  ctx.font = `${roomy ? 13 : 12}px ${MAP_FONT}`;
  ctx.textBaseline = 'alphabetic';
  const marks: [number, string][] = roomy ? [[0, '0'], [0.5, '一半'], [1, '全部']] : [[0, '0'], [1, '全']];
  marks.forEach(([k, text]) => {
    ctx.textAlign = 'center';
    ctx.fillText(text, px(k), graph - 6);
  });

  if (s.mark !== undefined) {
    const y = camY(s.cam, s.mark);
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = 'right';
    ctx.fillText('視線', b - 3, y - 6);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, graph, w, bottom - graph);
  ctx.clip();
  /** 掉到一半的地方，和那裡的畫面座標 */
  const halves = s.traces.map(({ points }) => points.find(([, share]) => share < 0.5));
  s.traces.forEach(({ points }, i) => {
    if (points.length < 2) return;
    const now = i === s.traces.length - 1;
    ctx.beginPath();
    points.forEach(([u, share], k) => (k ? ctx.lineTo(px(share), camY(s.cam, u)) : ctx.moveTo(px(share), camY(s.cam, u))));
    ctx.strokeStyle = now ? SIGNAL : '#4d5750';
    ctx.lineWidth = now ? 3.4 : 2;
    ctx.setLineDash(now ? [] : [5, 3]);
    ctx.lineJoin = 'round';
    ctx.stroke();
  });
  ctx.setLineDash([]);
  if (s.traces.length > 1) {
    // 同樣高度，瘦的那條一定在右邊：名字寫它右邊的空白，胖的寫左邊的空白，兩個名字不會碰在一起
    const thin = (halves[0]?.[0] ?? Infinity) >= (halves[1]?.[0] ?? Infinity) ? 0 : 1;
    ctx.font = `${roomy ? 14 : 12}px ${MAP_FONT}`;
    s.traces.forEach(({ name, short }, i) => {
      const half = halves[i];
      if (!half) return;
      const now = i === s.traces.length - 1;
      const [x, y] = [px(half[1]), camY(s.cam, half[0])];
      ctx.beginPath();
      ctx.arc(x, y, roomy ? 3.4 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = now ? SIGNAL : '#4d5750';
      ctx.fill();
      ctx.textAlign = i === thin ? 'left' : 'right';
      const [tx, ty] = i === thin ? [x + (roomy ? 9 : 5), y + 2] : [x - (roomy ? 9 : 5), y + 13];
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 5;
      ctx.strokeText(roomy ? name : short, tx, ty);
      // 紙上的橘字要深一點才讀得到
      ctx.fillStyle = now ? '#b0400a' : INK;
      ctx.fillText(roomy ? name : short, tx, ty);
    });
  }
  ctx.restore();
  ctx.restore();
  if (s.pen === null) return;
  const y = camY(s.cam, s.pen);
  if (y < graph - 4 || y > bottom) return;
  ctx.save();
  ctx.strokeStyle = '#ffc61a';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([2, 5]);
  ctx.beginPath();
  ctx.moveTo(s.penFrom ?? 0, y);
  ctx.lineTo(left, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = SIGNAL;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px(s.share), y, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function word(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill: string, edge: string) {
  ctx.font = `${size}px ${MAP_FONT}`;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = edge;
  ctx.lineWidth = 5;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/** 兩端的地名。印在風景上，紙蓋在它上面 */
function drawNames(ctx: CanvasRenderingContext2D, s: SceneState) {
  const { cam, cut, paper } = s;
  const size = s.width > 600 ? 17 : 14;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${size}px ${MAP_FONT}`;
  s.names.forEach((name, i) => {
    const x = camX(cam, i ? cut.km : 0);
    // 站定之後名字太長就往左讓幾 px，不要被紙蓋掉半個字；鏡頭還在拉的時候照樣從紙底下過
    const shy = Math.min(12, Math.max(0, x + ctx.measureText(name).width / 2 + 5 - paper.left));
    word(ctx, name, x - shy, camY(cam, 0) + 20, size, INK, 'rgba(230, 226, 178, 0.9)');
  });
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, s: SceneState): void {
  const { cam, cut } = s;
  drawSky(ctx, s);
  drawEgg(ctx, s);
  drawGround(ctx, s);
  drawBite(ctx, s);
  // 六成的那條線：山碰到它才開始收
  ctx.save();
  eggPath(ctx, s, 0.6);
  ctx.setLineDash([3, 5]);
  ctx.strokeStyle = 'rgba(255, 246, 224, 0.5)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();
  if (s.towers) {
    const h = TAIPEI_101_M * cam.sy;
    s.towers.forEach((up, i) => draw101(ctx, camX(cam, 0), camY(cam, 0) - i * h - up, h));
  }
  drawMast(ctx, s, 'from', (s.towers?.length ?? 0) * TAIPEI_101_M);
  drawMast(ctx, s, 'to');
  drawSight(ctx, s);
  drawNames(ctx, s);
  drawPaper(ctx, s);
}

const isSmall = (width: number) => width < 600;
/** 看得到整條路的鏡頭。兩端桿子十公尺高的時候，視線剛好在正中間 */
export function wide(cut: Cut, width: number, height: number): Cam {
  const small = isSmall(width);
  const [a, b] = small ? [38, width - 110] : [Math.max(docked() ? 90 : 182, width * 0.13), paperBox(width, height).left - 66];
  const sy = small ? Math.min(6, height / 84) : Math.min(11, height / 84);
  return { x: a, sx: (b - a) / cut.km, sy, y: height * (small ? 0.52 : 0.515) + 10 * sy };
}

/** 只看腳邊一百多公尺 */
export function close(width: number, height: number): Cam {
  const small = isSmall(width);
  const x = small ? 84 : width * 0.22;
  const right = paperBox(width, height).left;
  const sy = Math.min(small ? 38 : 44, height / 14);
  return { x, sx: (right - x) / (small ? 0.13 : 0.15), sy, y: height * 0.74 };
}

/** 放得下三座 101 */
export function tall(cut: Cut, width: number, height: number): Cam {
  const flat = wide(cut, width, height);
  const x = isSmall(width) ? 56 : 250;
  return { x, sx: (flat.x + flat.sx * cut.km - x) / cut.km, sy: (height * 0.66) / 1700, y: height * 0.92 };
}

/** 直排時數字印在地圖底下那條，紙上不用留位置 */
export function paperBox(width: number, height: number): Paper {
  if (isSmall(width)) return { left: width - 78, right: width - 8, top: 8, bottom: height - 8, graph: 30 };
  if (docked()) return { left: width - 176, right: width - 16, top: 12, bottom: height - 14, graph: 42 };
  return { left: width - 242, right: width - 30, top: 26, bottom: height - 26, graph: 176 };
}
