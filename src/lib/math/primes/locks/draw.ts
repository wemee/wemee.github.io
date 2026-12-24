/** 展覽館的畫法：鎖、鑰匙、鏈條、牆。全部是純函式，不記狀態 */
import { NIGHT, box, dot, poly, text, type G } from '../night';

const METAL = {
  brass: { face: NIGHT.yellow, edge: '#c98f10', deep: '#8f6408', shine: '#ffe28f', ink: NIGHT.ink },
  steel: { face: '#57547f', edge: '#403d60', deep: '#2b2842', shine: '#8d8ab0', ink: NIGHT.cream },
} as const;
export type Metal = keyof typeof METAL;

/** 鎖身的高、鎖環露出來的高，都是鎖身寬的幾倍 */
export const BODY = 0.88;
export const HOOP = 0.5;
/** 打開時鎖環往上跳多少 */
const LIFT = 0.16;

export interface LockLook {
  metal?: Metal;
  /** 0 鎖著 ～ 1 彈開 */
  open?: number;
  /** 刻在鎖身上的數。不給就是光面，給遠遠的小鎖用 */
  digits?: string;
}

/** 刻一塊數字，自己挑最大的字級把它填滿 */
export function engrave(g: G, s: string, x: number, y: number, w: number, h: number, fill: string, biggest = 40) {
  let best = 0, rows = 1;
  for (let r = 1; r <= 40; r++) {
    const f = Math.min(w / (Math.ceil(s.length / r) * 0.6), h / (r * 1.16), biggest);
    if (f > best + 0.01) { best = f; rows = r; }
  }
  const cols = Math.ceil(s.length / rows), line = best * 1.16;
  g.font = `${best}px Huninn, sans-serif`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = fill;
  for (let r = 0; r < rows; r++) g.fillText(s.slice(r * cols, (r + 1) * cols), x - (cols * best * 0.6) / 2, y + (r - (rows - 1) / 2) * line);
}

/** 一把鎖。(x, y) 是鎖身底部的正中間，s 是鎖身的寬 */
export function lock(g: G, x: number, y: number, s: number, { metal = 'brass', open = 0, digits }: LockLook = {}) {
  const m = METAL[metal], h = s * BODY, top = y - h, leg = s * 0.27, thick = s * 0.13;
  // 鎖環：彈開時左腳還插在鎖身裡，繞著它往外歪
  g.save();
  g.translate(x - leg, top - s * LIFT * open);
  g.rotate(-0.3 * open);
  g.lineCap = 'butt';
  for (const [color, width, shift] of [['#8d8ab0', thick, 0], ['#c9c6e0', thick * 0.28, -thick * 0.2]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(shift, s * 0.3);
    g.lineTo(shift, -s * (HOOP - 0.27) + thick / 2);
    g.arc(leg, -s * (HOOP - 0.27) + thick / 2, leg - shift, Math.PI, 0);
    g.lineTo(leg * 2 - shift, s * 0.08);
    g.stroke();
  }
  g.restore();

  const r = s * 0.09, side = s * 0.075;
  const slab = (dx: number, dy: number, w: number, hh: number, fill: string) => { g.beginPath(); g.roundRect(x - s / 2 + dx, top + dy, w, hh, r); g.fillStyle = fill; g.fill(); };
  slab(0, 0, s, h, m.deep);
  slab(0, 0, s, h - side, m.edge);
  slab(0, 0, s - side, h - side, m.face);
  box(g, x - s / 2 + r, top + s * 0.018, s - side - r * 2, s * 0.016, m.shine);
  const mid = x - side / 2;
  if (digits) {
    const tight = digits.length > 100;
    engrave(g, digits, mid, top + s * (tight ? 0.28 : 0.27), s * (tight ? 0.84 : 0.76), s * (tight ? 0.46 : 0.36), m.ink, s * 0.17);
  }
  const hole = top + s * (digits ? 0.63 : 0.36);
  const k = digits ? 1 : 1.5;
  dot(g, mid, hole, s * 0.1 * k, m.edge);
  dot(g, mid, hole - s * 0.018 * k, s * 0.042 * k, NIGHT.ink);
  poly(g, [[mid - s * 0.018 * k, hole], [mid + s * 0.018 * k, hole], [mid + s * 0.034 * k, hole + s * 0.066 * k], [mid - s * 0.034 * k, hole + s * 0.066 * k]], NIGHT.ink);
  if (digits) {
    // 65537 分在鎖孔兩邊會看不懂，所以整個刻在右邊
    g.globalAlpha *= metal === 'steel' ? 0.85 : 0.8;
    text(g, '65537', mid + s * 0.27, hole + s * 0.004, s * 0.085, m.ink);
    g.globalAlpha /= metal === 'steel' ? 0.85 : 0.8;
  }
}

/** 一條往下垂的鏈子 */
export function chain(g: G, x: number, y0: number, y1: number, size = 1, color: string = NIGHT.steel) {
  const gap = 11 * size;
  g.save();
  g.beginPath();
  g.rect(x - 10, y0, 20, y1 - y0 + gap);
  g.clip();
  g.strokeStyle = color;
  for (let y = y1, i = 0; y > y0 - gap; y -= gap, i++) {
    g.lineWidth = 2.6 * size;
    g.beginPath();
    if (i % 2) { g.moveTo(x, y - gap * 0.9); g.lineTo(x, y + gap * 0.1); } else g.ellipse(x, y - gap / 2, 3.6 * size, gap * 0.62, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
}

/** 一把鑰匙，齒就是那個質數的每一位數。(x, y) 是柄的圓心，齒尖朝 way */
export function key(g: G, x: number, y: number, len: number, digits: string, { color = NIGHT.yellow as string, way = 1, angle = 0 } = {}) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(way, 1);
  const r = len * 0.13;
  g.strokeStyle = color;
  g.lineWidth = r * 0.55;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.stroke();
  const from = r * 1.2, blade = len - from, w = blade / Math.max(digits.length, 1);
  box(g, from, -r * 0.35, blade, r * 0.6, color);
  [...digits].forEach((d, i) => box(g, from + i * w, r * 0.2, w * 0.86, r * (0.15 + Number(d) * 0.1), color));
  g.restore();
}

/** 一團往外淡掉的光，襯在被挑中的東西後面 */
export function halo(g: G, x: number, y: number, r: number, strength: number) {
  const fade = g.createRadialGradient(x, y, 0, x, y, r);
  fade.addColorStop(0, `rgba(255, 198, 26, ${0.5 * strength})`);
  fade.addColorStop(1, 'rgba(255, 198, 26, 0)');
  g.fillStyle = fade;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

/** 牆、地板，和打在 spot 上的燈 */
export function hall(g: G, w: number, h: number, floor: number, spots: { x: number; r: number; glow?: number }[] = []) {
  box(g, 0, 0, w, h, NIGHT.ink);
  box(g, 0, floor, w, h - floor, NIGHT.road);
  // 腰板，讓人知道這是室內
  box(g, 0, floor - 34, w, 34, NIGHT.hill);
  box(g, 0, floor - 36, w, 2, NIGHT.wall);
  for (const { x, r, glow = 1 } of spots) {
    g.save();
    g.globalAlpha = 0.1 * glow;
    poly(g, [[x - 24, 0], [x + 24, 0], [x + r, floor], [x - r, floor]], NIGHT.yellow);
    g.globalAlpha = 0.3 * glow;
    g.beginPath();
    g.ellipse(x, floor + 3, r, 11, 0, 0, Math.PI * 2);
    g.fillStyle = NIGHT.yellow;
    g.fill();
    g.restore();
  }
}
