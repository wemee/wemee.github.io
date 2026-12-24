/**
 * 牆上那一塊：貼紙、漆、撕開的角、掃描框、油漆筆，還有貼上來的照片。
 * 全部是 draw(ctx, state) 純函式，不碰 DOM，可以離線出圖。
 * 貼紙上的座標一律 0～1（含白邊），u 往右、v 往下。
 */
import { QUIET, type Qr } from '@/lib/qrcode/encode';
import { runs } from '@/lib/qrcode/output';

export const INK = '#1c1a2b';
export const YELLOW = '#ffc61a';
export const RED = '#e2321f';

export interface Point {
  x: number;
  y: number;
}
export type Quad = [Point, Point, Point, Point];

/** 貼紙擺在畫布的哪裡（中心、邊長、歪幾度） */
export interface Place extends Point {
  side: number;
  angle: number;
}

export interface Pen extends Point {
  angle: number;
  /** 筆尖離牆多遠，0 是貼著畫 */
  lift: number;
  scale: number;
}

export interface Photo {
  image: CanvasImageSource;
  width: number;
  height: number;
  /** 相機畫面不貼膠帶 */
  live: boolean;
}

export interface Scene {
  place: Place;
  /** 黑格，已經畫好的一張（邊長任意，只含格子不含紙） */
  code: CanvasImageSource;
  paint: CanvasImageSource | null;
  /** 擦掉的時候漸漸不見 */
  paintAlpha: number;
  /** 右下角被拉到哪裡 */
  peel: Point;
  photo: Photo | null;
  /** 掃描框的四個角，畫布座標 */
  finders: { quad: Quad; color: string; width: number; edge?: string }[];
  pen: Pen | null;
  /** 貼紙剛貼上去的彈一下，1 是平常大小 */
  pop: number;
}

const RADIUS = 0.035;
/** 漆的畫布比貼紙大一圈：塗出界會留在牆上 */
export const SPILL = 0.16;

/* ---- 幾何 ---- */

export const toWall = ({ x, y, side, angle }: Place, u: number, v: number): Point => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = (u - 0.5) * side;
  const dy = (v - 0.5) * side;
  return { x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos };
};

export const toSticker = ({ x, y, side, angle }: Place, wx: number, wy: number): Point => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = wx - x;
  const dy = wy - y;
  return { x: (dx * cos + dy * sin) / side + 0.5, y: (dy * cos - dx * sin) / side + 0.5 };
};

const OUTLINE: Point[] = (() => {
  const r = RADIUS;
  const points: Point[] = [];
  const corners: [number, number, number][] = [[1 - r, r, -90], [1 - r, 1 - r, 0], [r, 1 - r, 90], [r, r, 180]];
  for (const [cx, cy, from] of corners) {
    for (let i = 0; i <= 6; i++) {
      const a = ((from + i * 15) * Math.PI) / 180;
      points.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
  }
  return points;
})();

export interface Fold {
  /** 還貼在牆上的部分 */
  stuck: Point[];
  /** 被撕起來、露出牆的部分 */
  gone: Point[];
  /** 翻過來蓋在上面的部分 */
  flap: Point[];
  /** 摺線上的一點，和指向被撕那一側的單位向量 */
  crease: Point;
  toward: Point;
  /** 翻起來多寬 */
  depth: number;
}

/** 真的紙怎麼摺：摺線是「原本的角」和「拉到的位置」的垂直平分線，角那一側鏡射過來 */
export function fold(corner: Point): Fold {
  const dx = 1 - corner.x;
  const dy = 1 - corner.y;
  const length = Math.hypot(dx, dy);
  const crease = { x: (1 + corner.x) / 2, y: (1 + corner.y) / 2 };
  if (length < 0.004) return { stuck: OUTLINE, gone: [], flap: [], crease, toward: { x: 0.707, y: 0.707 }, depth: 0 };
  const toward = { x: dx / length, y: dy / length };
  const side = (p: Point) => (p.x - crease.x) * toward.x + (p.y - crease.y) * toward.y;
  const cut = (keep: 1 | -1) => {
    const out: Point[] = [];
    OUTLINE.forEach((p, i) => {
      const q = OUTLINE[(i + 1) % OUTLINE.length];
      const a = side(p) * keep;
      const b = side(q) * keep;
      if (a >= 0) out.push(p);
      if (a >= 0 !== b >= 0) out.push({ x: p.x + ((q.x - p.x) * a) / (a - b), y: p.y + ((q.y - p.y) * a) / (a - b) });
    });
    return out;
  };
  const gone = cut(1);
  const flap = gone.map((p) => {
    const d = side(p) * 2;
    return { x: p.x - toward.x * d, y: p.y - toward.y * d };
  });
  return { stuck: cut(-1), gone, flap, crease, toward, depth: length / 2 };
}

export const trace = (ctx: CanvasRenderingContext2D, points: Point[], scale = 1) => {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x * scale, p.y * scale) : ctx.moveTo(p.x * scale, p.y * scale)));
  ctx.closePath();
};

/* ---- 格子 ---- */

/** 一格 m 個整數像素，不然轉了角度之後列與列之間會有細縫。grow(i) 是每一格現在多大（0～1），重排時一格一格長出來 */
export function drawCode(ctx: CanvasRenderingContext2D, qr: Qr, m: number, grow?: (i: number) => number) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = INK;
  if (!grow) {
    for (const [x, y, n] of runs(qr)) ctx.fillRect((x + QUIET) * m, (y + QUIET) * m, n * m, m);
    return;
  }
  for (let i = 0; i < qr.dark.length; i++) {
    const s = grow(i);
    if (s <= 0) continue;
    const x = (i % qr.size) + QUIET + (1 - s) / 2;
    const y = Math.floor(i / qr.size) + QUIET + (1 - s) / 2;
    ctx.fillRect(x * m, y * m, m * s, m * s);
  }
}

/* ---- 漆 ---- */

const NIB = 0.038;
const NIB_ANGLE = (-52 * Math.PI) / 180;
/** 筆頭從中心到一端的向量，畫出來的筆畫就是它掃過的地方 */
export const nib = { x: (Math.cos(NIB_ANGLE) * NIB) / 2, y: (Math.sin(NIB_ANGLE) * NIB) / 2 };
/** 斜口筆頭上的刷毛痕：位置、粗細、顏色。不透明，接縫才不會疊出一格一格的深色 */
const HAIRS: [at: number, width: number, color: string][] = [
  [-0.94, 0.005, '#e6ab05'], [-0.62, 0.003, '#ffdf6b'], [-0.32, 0.006, '#ffd147'], [0, 0.0025, '#edb30d'],
  [0.3, 0.004, '#ffda5c'], [0.62, 0.006, '#ffcf3d'], [0.94, 0.005, '#dfa300'],
];

/** 一小段筆畫。ctx 已經縮放成貼紙座標（0～1） */
export function drawStroke(ctx: CanvasRenderingContext2D, from: Point, to: Point) {
  const { x: nx, y: ny } = nib;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.fillStyle = ctx.strokeStyle = YELLOW;
  ctx.lineWidth = 0.011;
  ctx.beginPath();
  ctx.moveTo(from.x - nx, from.y - ny);
  ctx.lineTo(from.x + nx, from.y + ny);
  ctx.lineTo(to.x + nx, to.y + ny);
  ctx.lineTo(to.x - nx, to.y - ny);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (length < 0.0005) return;
  // 往回多畫一點，蓋掉這一段的圓頭在上一段尾巴留下的缺口
  const back = 0.009 / length;
  const start = { x: from.x - (to.x - from.x) * back, y: from.y - (to.y - from.y) * back };
  ctx.lineCap = 'butt';
  for (const [at, width, color] of HAIRS) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(start.x + nx * at, start.y + ny * at);
    ctx.lineTo(to.x + nx * at, to.y + ny * at);
    ctx.stroke();
  }
}

/* ---- 整面牆 ---- */

export function draw(ctx: CanvasRenderingContext2D, scene: Scene) {
  if (scene.photo) drawPhoto(ctx, scene.place, scene.photo, scene.pop);
  else drawSticker(ctx, scene);
  for (const f of scene.finders) drawFinder(ctx, f.quad, f.color, f.width, f.edge);
  if (scene.pen) drawPen(ctx, scene.pen);
}

function drawSticker(ctx: CanvasRenderingContext2D, { place, code, paint, paintAlpha, peel, pop }: Scene) {
  const { side } = place;
  const { stuck, flap, crease, toward, depth } = fold(peel);
  const spill = SPILL * side;
  ctx.save();
  ctx.translate(place.x, place.y);
  ctx.rotate(place.angle);
  ctx.scale(pop, pop);
  ctx.translate(-side / 2, -side / 2);

  if (paint) {
    // 塗出界的留在牆上：貼紙原本蓋住的地方牆是乾淨的
    ctx.save();
    ctx.beginPath();
    ctx.rect(-spill, -spill, side + spill * 2, side + spill * 2);
    OUTLINE.forEach((p, i) => (i ? ctx.lineTo(p.x * side, p.y * side) : ctx.moveTo(p.x * side, p.y * side)));
    ctx.closePath();
    ctx.clip('evenodd');
    ctx.globalAlpha = paintAlpha;
    ctx.drawImage(paint, -spill, -spill, side + spill * 2, side + spill * 2);
    ctx.restore();
  }

  // 撕開的地方，牆上留一層淡淡的背膠
  if (depth > 0.05) {
    trace(ctx, OUTLINE, side);
    ctx.fillStyle = 'rgba(28,26,43,.045)';
    ctx.fill();
  }

  // 兩層影子：貼著牆的一條、遠一點的一片
  const lift = (pop - 1) * 3;
  trace(ctx, stuck, side);
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(28,26,43,.2)';
  ctx.shadowBlur = side * (0.05 + lift);
  ctx.shadowOffsetX = side * (0.008 + lift);
  ctx.shadowOffsetY = side * (0.022 + lift);
  ctx.fill();
  ctx.shadowColor = 'rgba(28,26,43,.34)';
  ctx.shadowBlur = side * 0.006;
  ctx.shadowOffsetX = side * 0.001;
  ctx.shadowOffsetY = side * 0.004;
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.save();
  trace(ctx, stuck, side);
  ctx.clip();
  const sheen = ctx.createLinearGradient(0, 0, side, side);
  sheen.addColorStop(0, '#ffffff');
  sheen.addColorStop(0.45, '#fdfdfe');
  sheen.addColorStop(1, '#f1f1f5');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, side, side);
  ctx.drawImage(code, 0, 0, side, side);
  if (paint) {
    ctx.globalAlpha = paintAlpha;
    ctx.drawImage(paint, -spill, -spill, side + spill * 2, side + spill * 2);
    ctx.globalAlpha = 1;
  }
  if (flap.length) {
    // 翻起來的角投在貼紙上的影子
    trace(ctx, flap, side);
    ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(28,26,43,.5)';
    ctx.shadowBlur = side * Math.min(0.05, 0.012 + depth * 0.12);
    ctx.shadowOffsetX = -toward.x * side * 0.008;
    ctx.shadowOffsetY = side * 0.012;
    ctx.fill();
  }
  ctx.restore();

  if (flap.length) {
    const shade = ctx.createLinearGradient(
      crease.x * side,
      crease.y * side,
      (crease.x - toward.x * depth) * side,
      (crease.y - toward.y * depth) * side,
    );
    shade.addColorStop(0, '#b9b8c4');
    shade.addColorStop(0.1, '#f6f5f8');
    shade.addColorStop(0.3, '#ffffff');
    shade.addColorStop(0.62, '#dddce5');
    shade.addColorStop(1, '#c9c8d4');
    trace(ctx, flap, side);
    ctx.fillStyle = shade;
    ctx.fill();
  }
  ctx.restore();
}

/** 照片在貼紙的位置裡能放多大 */
export function fitPhoto(place: Place, { width, height, live }: Pick<Photo, 'width' | 'height' | 'live'>) {
  const scale = live ? place.side / Math.min(width, height) : (place.side * 0.96) / Math.max(width, height);
  return { w: width * scale, h: height * scale, scale };
}

function drawPhoto(ctx: CanvasRenderingContext2D, place: Place, photo: Photo, pop: number) {
  const { side } = place;
  const { w, h } = fitPhoto(place, photo);
  ctx.save();
  ctx.translate(place.x, place.y);
  ctx.rotate(place.angle);
  ctx.scale(pop, pop);
  const edge = side * 0.02;
  const boxW = photo.live ? side : w + edge * 2;
  const boxH = photo.live ? side : h + edge * 2;
  ctx.fillStyle = photo.live ? INK : '#fff';
  ctx.shadowColor = 'rgba(28,26,43,.3)';
  ctx.shadowBlur = side * 0.045;
  ctx.shadowOffsetY = side * 0.02;
  ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
  ctx.shadowColor = 'transparent';
  ctx.save();
  ctx.beginPath();
  ctx.rect(-Math.min(w, side) / 2, -Math.min(h, side) / 2, Math.min(w, side), Math.min(h, side));
  ctx.clip();
  ctx.drawImage(photo.image, -w / 2, -h / 2, w, h);
  ctx.restore();
  if (!photo.live) {
    ctx.translate(0, -boxH / 2);
    ctx.rotate(-0.05);
    ctx.fillStyle = 'rgba(255,198,26,.88)';
    ctx.fillRect(-side * 0.1, -side * 0.028, side * 0.2, side * 0.056);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.fillRect(-side * 0.1, -side * 0.028, side * 0.2, side * 0.01);
  }
  ctx.restore();
}

/** 掃描框：四個角各一個 L */
export function drawFinder(ctx: CanvasRenderingContext2D, quad: Quad, color: string, width: number, edge?: string) {
  const arm = 0.13;
  const path = () => {
    ctx.beginPath();
    quad.forEach((p, i) => {
      const before = quad[(i + 3) % 4];
      const after = quad[(i + 1) % 4];
      ctx.moveTo(p.x + (before.x - p.x) * arm, p.y + (before.y - p.y) * arm);
      ctx.lineTo(p.x, p.y);
      ctx.lineTo(p.x + (after.x - p.x) * arm, p.y + (after.y - p.y) * arm);
    });
  };
  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  if (edge) {
    path();
    ctx.lineCap = 'square';
    ctx.strokeStyle = edge;
    ctx.lineWidth = width * 1.9;
    ctx.stroke();
    ctx.lineCap = 'butt';
  }
  path();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

/** 貼紙外面 gap 遠的一個方框 */
export const around = (place: Place, gap: number): Quad => {
  const g = gap / place.side;
  return [toWall(place, -g, -g), toWall(place, 1 + g, -g), toWall(place, 1 + g, 1 + g), toWall(place, -g, 1 + g)];
};

/* ---- 油漆筆 ---- */

/** 筆尖在 (0,0)，筆身往 -y 長出去 */
function drawPen(ctx: CanvasRenderingContext2D, { x, y, angle, lift, scale }: Pen) {
  const body = (color: string | CanvasGradient, half: number, from: number, to: number, taper = half) => {
    ctx.beginPath();
    ctx.moveTo(-half, -from);
    ctx.lineTo(half, -from);
    ctx.lineTo(taper, -to);
    ctx.lineTo(-taper, -to);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  // 影子先畫，離牆越遠越散
  ctx.save();
  ctx.translate(x + 8 + lift * 26, y + 12 + lift * 34);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.filter = `blur(${4 + lift * 8}px)`;
  ctx.globalAlpha = 0.3 - lift * 0.1;
  body(INK, 7, 8, 30, 12);
  body(INK, 21, 30, 300);
  ctx.restore();

  ctx.save();
  ctx.translate(x - lift * 6, y - lift * 14);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  const round = (light: string, base: string, dark: string, half: number) => {
    const g = ctx.createLinearGradient(-half, 0, half, 0);
    g.addColorStop(0, base);
    g.addColorStop(0.16, base);
    g.addColorStop(0.16, light);
    g.addColorStop(0.34, light);
    g.addColorStop(0.34, base);
    g.addColorStop(0.7, base);
    g.addColorStop(0.7, dark);
    g.addColorStop(1, dark);
    return g;
  };
  // 斜口筆頭，吸飽了漆
  ctx.beginPath();
  ctx.moveTo(-8, -9);
  ctx.lineTo(7, 5);
  ctx.lineTo(9, -26);
  ctx.lineTo(-9, -26);
  ctx.closePath();
  ctx.fillStyle = YELLOW;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(3, 1.2);
  ctx.lineTo(7, 5);
  ctx.lineTo(9, -26);
  ctx.lineTo(3, -26);
  ctx.closePath();
  ctx.fillStyle = '#d79f00';
  ctx.fill();
  body(round('#ffffff', '#d3d6de', '#8b90a0', 13), 12, 24, 44, 15);
  body(round('#55516e', INK, '#0f0e18', 18), 16, 43, 62, 21);
  body(round('#ffe07a', YELLOW, '#d79f00', 21), 21, 61, 258);
  body(round('#55516e', INK, '#0f0e18', 21), 21, 86, 94);
  body(round('#55516e', INK, '#0f0e18', 21), 21, 236, 262);
  body(round('#55516e', INK, '#0f0e18', 16), 15, 261, 292, 14);
  // 筆身的標籤
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = INK;
  ctx.font = '900 25px "PingFang TC","Microsoft JhengHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('油漆筆', 165, -1);
  ctx.restore();
  ctx.restore();
}
