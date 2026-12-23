/**
 * 版面：一副對聯。右柱是上聯（問題），左柱是下聯（擲出來的結果），上面是橫批。
 * 世界座標的牆面在 z=0、地面在 y=0，牆面永遠和螢幕平行，所以 HTML 的輸入框可以準準地蓋在石柱上。
 * 桌機與手機各排各的：直幅本來就是對聯的形狀，手機讓兩柱貼著螢幕邊，地面留多一點給拇指。
 */
import { LAYOUT as FACE } from '@/lib/face/geometry';
import type { Area, Vec3 } from './blocks';

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface Layout {
  width: number;
  height: number;
  portrait: boolean;
  /** 牆面上一個世界單位等於幾個 CSS px */
  unit: number;
  /** 螢幕在牆面上看到的範圍；y0 是負的，那一段看到的是地面 */
  view: Box;
  eye: Vec3;
  /** 頭放大幾倍，與頭頂座標（fy=0）的世界高度 */
  headScale: number;
  headTop: number;
  niche: { half: number; top: number };
  question: Box;
  answers: Box;
  /** 左柱上刻結果的部分。底下永遠留給那顆「允」，蓋下去才不會壓到字 */
  marks: Box;
  /** 印章的中心與邊長 */
  seal: { x: number; y: number; size: number };
  lintel: Box;
  area: Area;
  held: Vec3;
}

export function layoutFor(width: number, height: number): Layout {
  const portrait = width / height < 0.85;
  const bar = 54;
  // 地面占畫面多少
  const floor = portrait ? 0.27 : 0.225;
  const wallPx = height * (1 - floor);
  const unit = portrait ? Math.min(width / 3.9, (wallPx - bar) / 5.35) : Math.min((wallPx - bar) / 4.72, width / 8.4);

  const view = { x0: -width / 2 / unit, x1: width / 2 / unit, y0: (-height * floor) / unit, y1: wallPx / unit };
  const top = view.y1 - bar / unit;

  const sill = portrait ? 0.86 : 0.8; // 橫批的高度
  const lintel: Box = portrait
    ? { x0: -1.24, x1: 1.24, y0: top - sill, y1: top - 0.08 }
    : { x0: -1.7, x1: 1.7, y0: top - sill, y1: top - 0.02 };

  // 下巴埋進地裡一點，像是從地上長出來的
  const chin = portrait ? 0.02 : -0.16;
  const room = lintel.y0 - 0.16 - chin;
  const headScale = Math.min(room / 3.81, portrait ? 1.13 : 1.2);
  const headTop = chin + 4.46 * headScale;

  const inner = portrait ? 1.24 : 1.04 * headScale + 0.62;
  const wide = portrait ? Math.min(view.x1 - 0.06 - inner, 0.72) : 1.22;
  const pillar = { y0: portrait ? 0.5 : 0.3, y1: portrait ? lintel.y0 - 0.1 : top - 0.12 };

  const stamp = Math.min(wide * 0.72, 0.8);
  const seal = { x: -inner - wide / 2, y: pillar.y0 + stamp * 0.78, size: stamp };

  const eye: Vec3 = [0, Math.min(3.7, view.y1 * 0.72), 8];
  // 畫面最下緣往地上打過去是多遠
  const nearest = (-view.y0 * eye[2]) / (eye[1] - view.y0);
  const reach = Math.min(portrait ? 1.06 : 1.9, view.x1 * 0.56);
  // 手機下緣是說明文字和按鈕，筊不要停到那下面去
  const clear = 8 - 8 / (1 - (view.y1 - (height - 126) / unit) / eye[1]);

  return {
    width,
    height,
    portrait,
    unit,
    view,
    eye,
    headScale,
    headTop,
    niche: { half: portrait ? 1.24 : 1.04 * headScale + 0.3, top: lintel.y0 - 0.02 },
    question: { x0: inner, x1: inner + wide, ...pillar },
    answers: { x0: -inner - wide, x1: -inner, ...pillar },
    marks: { x0: -inner - wide, x1: -inner, y0: pillar.y0 + stamp * 1.3, y1: pillar.y1 },
    seal,
    lintel,
    area: { x0: -reach, x1: reach, z0: 0.62, z1: portrait ? Math.max(Math.min(nearest * 0.74, clear), 1.6) : Math.max(nearest * 0.86, 1.7) },
    held: portrait ? [0, 0.42, 1.95] : [0, 0.3, 1.86],
  };
}

/** 世界 → 螢幕 CSS px。dx、dy 是眼睛偏移（視差） */
export function project(l: Layout, p: Vec3, dx = 0, dy = 0): { x: number; y: number; scale: number } {
  const ex = l.eye[0] + dx;
  const ey = l.eye[1] + dy;
  const k = l.eye[2] / (l.eye[2] - p[2]);
  return { x: (ex + (p[0] - ex) * k - l.view.x0) * l.unit, y: (l.view.y1 - (ey + (p[1] - ey) * k)) * l.unit, scale: k * l.unit };
}

/** 螢幕 px → 牆面上的點 */
export const onWall = (l: Layout, x: number, y: number) => ({ x: l.view.x0 + x / l.unit, y: l.view.y1 - y / l.unit });

/** 螢幕 px 打出去的視線，交到 z 平面上 */
export function atDepth(l: Layout, x: number, y: number, z: number): Vec3 {
  const w = onWall(l, x, y);
  const k = z / l.eye[2];
  return [w.x + (l.eye[0] - w.x) * k, w.y + (l.eye[1] - w.y) * k, z];
}

/** 臉的 SVG 座標 → 牆面 */
export const faceToWall = (l: Layout, fx: number, fy: number) => ({
  x: ((fx - FACE.centerX) / 100) * l.headScale,
  y: l.headTop - (fy / 100) * l.headScale,
});
export const wallToFace = (l: Layout, x: number, y: number) => ({
  x: FACE.centerX + (x / l.headScale) * 100,
  y: ((l.headTop - y) / l.headScale) * 100,
});

/**
 * 沒人拿的時候燈待在哪：臉的座標與離牆多遠。都量過亮度，整張臉照得亮，又不擋眼睛、嘴巴和柱子上的字。
 * high 平常；low 從下巴往上照，生氣才兇；write 靠近上聯，寫字的時候用。
 */
export const beside = (portrait: boolean) =>
  portrait
    ? ({ high: [128, 126, 2], low: [120, 335, 1.75], write: [262, 118, 2] } as const)
    : ({ high: [110, 200, 1.9], low: [110, 330, 1.75], write: [292, 205, 1.9] } as const);

/** 看起來在臉的座標 (fx, fy)、離牆 z 的那一點 */
export function besideFace(l: Layout, fx: number, fy: number, z: number): Vec3 {
  const w = faceToWall(l, fx, fy);
  return [w.x, w.y, z];
}

export interface Cell {
  /** 左上角與邊長，世界座標 */
  x: number;
  y: number;
  size: number;
}

/**
 * 把 n 個字排進石柱：直書、由右往左，字盡量大。
 * 字少的時候也不要大到失控，所以有上限。
 */
export function columns(box: Box, n: number, max = 0.86, fromTop = true): Cell[] {
  const pad = 0.1;
  const w = box.x1 - box.x0 - pad * 2;
  const h = box.y1 - box.y0 - pad * 2.6;
  let best = { size: 0, rows: 1, cols: 1 };
  for (let cols = 1; cols <= 3; cols++) {
    const rows = Math.max(Math.ceil(n / cols), 1);
    const size = Math.min(w / cols, h / rows, max);
    if (size > best.size + 1e-6) best = { size, rows, cols };
  }
  const { size, rows, cols } = best;
  const right = (box.x0 + box.x1) / 2 + (cols * size) / 2;
  const used = cols === 1 ? n * size : rows * size;
  const top = fromTop ? box.y1 - pad * 1.3 - Math.max(0, Math.min((h - used) * 0.32, 0.5)) : box.y1 - pad * 1.3;
  return Array.from({ length: n }, (_, i) => ({
    x: right - (Math.floor(i / rows) + 1) * size,
    y: top - (i % rows) * size,
    size,
  }));
}

/** 橫批：四個字，由右往左 */
export function across(box: Box, n = 4): Cell[] {
  const h = box.y1 - box.y0 - 0.12;
  const pitch = Math.min((box.x1 - box.x0 - 0.16) / n, h * 1.12);
  const size = Math.min(pitch, h);
  const right = (box.x0 + box.x1) / 2 + (pitch * n) / 2;
  const top = (box.y0 + box.y1) / 2 + size / 2;
  return Array.from({ length: n }, (_, i) => ({ x: right - (i + 1) * pitch + (pitch - size) / 2, y: top, size }));
}
