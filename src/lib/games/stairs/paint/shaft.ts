/** 樓梯間的背牆：上半白、下半漆一截，雙折樓梯，紅色塑膠扶手，門和鐵窗花 */
import { STOREY } from '../building';
import { INK, type Pen, alpha, mix, noise } from './pen';

export interface Wall {
  wall: string;
  band: string;
  /** 扶手與樓梯的顏色，預設照牆色調 */
  rail?: string;
}

/** 牆漆到這個高度（離這一層的頂） */
const BAND = 146;
const LEFT = 128;
const RIGHT = 318;
const MID = 114;
const STEPS = 8;

export function stairwell(p: Pen, storey: number, { wall, band, rail = '#d2402c' }: Wall): void {
  p.box(0, 0, 400, STOREY, p.fade(0, BAND, mix(wall, '#ffffff', 0.35), wall));
  p.box(0, BAND, 400, STOREY - BAND, p.fade(BAND, STOREY, mix(band, '#ffffff', 0.12), band)).box(0, BAND - 3, 400, 3, mix(band, INK, 0.28));
  // 潮氣：老公寓的牆一定有
  p.each(5, (i) => {
    const x = noise(storey * 7 + i) * 380;
    p.box(x, 0, 6 + noise(i + storey) * 12, 20 + noise(i * 3 + storey) * 60, alpha(mix(wall, INK, 0.5), 0.05));
  });

  const back = mix(wall, '#6b5a78', 0.2);
  const front = mix(wall, '#6b5a78', 0.34);
  flight(p, LEFT, -12, RIGHT, MID, back);
  p.box(RIGHT, MID, 400 - RIGHT, 11, front).box(RIGHT, MID, 400 - RIGHT, 2.5, mix(front, '#ffffff', 0.45));
  balusters(p, LEFT, -12, RIGHT, MID, back);
  p.line(alpha(rail, 0.55), 5, LEFT - 6, -50, RIGHT + 4, MID - 36);
  flight(p, RIGHT, MID, LEFT, 240, front);
  p.box(0, 240, LEFT, 12, front).box(0, 240, LEFT, 2.5, mix(front, '#ffffff', 0.45));
  balusters(p, RIGHT, MID, LEFT, 240, front);
  p.line(rail, 6, RIGHT + 4, MID - 36, LEFT - 6, 240 - 38).line(mix(rail, '#ffffff', 0.4), 1.6, RIGHT + 2, MID - 38, LEFT - 6, 240 - 40);
  p.disc(RIGHT + 4, MID - 36, 5, rail).disc(LEFT - 6, 240 - 38, 5, rail);
}

function flight(p: Pen, x1: number, y1: number, x2: number, y2: number, c: string) {
  const dx = (x2 - x1) / STEPS;
  const dy = (y2 - y1) / STEPS;
  const pts = [x1, y1 + 13, x1, y1];
  for (let i = 0; i < STEPS; i++) pts.push(x1 + dx * (i + 1), y1 + dy * i, x1 + dx * (i + 1), y1 + dy * (i + 1));
  pts.push(x2, y2 + 13);
  p.poly(c, ...pts);
  for (let i = 0; i < STEPS; i++) p.box(Math.min(x1 + dx * i, x1 + dx * (i + 1)), y1 + dy * i, Math.abs(dx), 2, mix(c, '#ffffff', 0.45));
}

function balusters(p: Pen, x1: number, y1: number, x2: number, y2: number, c: string) {
  for (let i = 0; i < STEPS; i++) {
    const x = x1 + ((x2 - x1) * (i + 0.5)) / STEPS;
    const y = y1 + ((y2 - y1) * i) / STEPS;
    p.line(mix(c, INK, 0.3), 1.3, x, y, x, y - 30);
  }
}

/** 樓層字：漆在門的上面，每一層最先看到的東西 */
export function storeyNumber(p: Pen, c: string, caption = '', y = 22, size = 40) {
  // 踏板永遠在每層的 42、126、210，字要寫在它們中間才不會被擋住
  p.text(p.label, 14, y, size, c, { align: 'left' });
  if (caption) p.text(caption, 16, 76, 14, c, { align: 'left' });
}

/** 鐵門外面再一扇綠紗門 */
export function door(p: Pen, x: number, y: number, o: { frame?: string; screen?: string; couplets?: boolean; no?: string; w?: number; h?: number } = {}) {
  const { frame = '#3f7f68', screen = '#7fb79c', couplets = false, no, w = 66, h = 136 } = o;
  p.box(x - 5, y - h - 5, w + 10, h + 5, mix(frame, INK, 0.45)).box(x, y - h, w, h, frame);
  const mesh = p.g.createLinearGradient(x, y - h, x + w, y);
  mesh.addColorStop(0, mix(screen, '#ffffff', 0.22));
  mesh.addColorStop(1, screen);
  p.box(x + 6, y - h + 6, w - 12, h * 0.5, mesh).box(x + 6, y - h * 0.42, w - 12, h * 0.38, mix(frame, '#ffffff', 0.12));
  for (let i = 0; i < 7; i++) p.line(alpha(INK, 0.16), 0.7, x + 6 + i * 8, y - h + 6, x + 6 + i * 8, y - h * 0.44);
  p.line(frame, 4, x + 6, y - h * 0.72, x + w - 6, y - h * 0.72);
  p.path(`M${x + w / 2 - 12} ${y - h * 0.24}q12 -16 24 0q-12 16 -24 0`, null, alpha(INK, 0.35), 2);
  p.disc(x + w - 9, y - h * 0.47, 3, '#e8b53c');
  if (couplets) {
    p.box(x - 16, y - h + 8, 10, 74, '#cf2e1f').box(x + w + 6, y - h + 8, 10, 74, '#cf2e1f').box(x + 10, y - h - 18, w - 20, 12, '#cf2e1f');
    p.column('平安出入', x - 11, y - h + 14, 9, INK, 15).column('事事如意', x + w + 11, y - h + 14, 9, INK, 15).text('福氣滿門', x + w / 2, y - h - 12, 8.5, INK);
  }
  if (no) p.box(x + w / 2 - 13, y - h + 12, 26, 13, '#25507c', 2).text(no, x + w / 2, y - h + 19, 9, '#ffffff');
}

export type Grille = 'flower' | 'fan' | 'diamond' | 'music' | 'mountain';

/** 鐵窗花。每一層不同花樣，外面是天色 */
export function ironWindow(p: Pen, x: number, y: number, w: number, h: number, sky: string[], pattern: Grille) {
  p.box(x - 4, y - 4, w + 8, h + 10, '#b9a88e').box(x, y, w, h, p.fade(y, y + h, ...sky));
  p.clip(x, y, w, h, () => {
    // 對面那棟
    p.box(x, y + h * 0.62, w * 0.42, h, mix(sky[sky.length - 1], INK, 0.62)).box(x + w * 0.55, y + h * 0.5, w * 0.5, h, mix(sky[sky.length - 1], INK, 0.7));
    p.box(x + w * 0.64, y + h * 0.6, 5, 6, '#ffd97a').box(x + w * 0.8, y + h * 0.74, 5, 6, '#ffd97a').box(x + w * 0.12, y + h * 0.75, 5, 6, '#ffd97a');
    const c = '#f3ecd8';
    const [cx, cy] = [x + w / 2, y + h / 2];
    if (pattern === 'flower') {
      for (let i = 0; i < 6; i++) p.ring(cx + Math.cos(i * 1.047) * 11, cy + Math.sin(i * 1.047) * 11, 9, c, 2);
      p.disc(cx, cy, 4, c);
    } else if (pattern === 'fan') {
      for (let r = 12; r < 60; r += 12) p.ring(cx, y + h, r, c, 2, r, Math.PI, Math.PI * 2);
      for (let i = 1; i < 6; i++) p.line(c, 2, cx, y + h, cx - Math.cos((i * Math.PI) / 6) * 60, y + h - Math.sin((i * Math.PI) / 6) * 60);
    } else if (pattern === 'diamond') {
      for (let i = -4; i < 6; i++) p.line(c, 1.8, x + i * 16, y, x + i * 16 + h, y + h).line(c, 1.8, x + i * 16, y + h, x + i * 16 + h, y);
    } else if (pattern === 'music') {
      for (let i = 0; i < 5; i++) p.line(c, 1.8, x, cy - 14 + i * 7, x + w, cy - 14 + i * 7);
      p.disc(cx - 10, cy + 9, 5, c, 4).line(c, 2.4, cx - 5.5, cy + 8, cx - 5.5, cy - 16).disc(cx + 14, cy + 4, 5, c, 4).line(c, 2.4, cx + 18.5, cy + 3, cx + 18.5, cy - 20).line(c, 3, cx - 5.5, cy - 16, cx + 18.5, cy - 20);
    } else {
      p.line(c, 2.4, x, y + h - 8, x + 18, y + 24, x + 32, y + 42, x + 46, y + 18, x + w, y + h - 10).ring(x + w - 16, y + 14, 7, c, 2);
    }
    for (let i = 1; i < 4; i++) if (pattern !== 'diamond') p.line(c, 1.6, x + (w * i) / 4, y, x + (w * i) / 4, y + h);
    p.ring(cx, cy, 0.1, c, 0);
  });
  p.g.strokeStyle = '#f3ecd8';
  p.g.lineWidth = 3;
  p.g.strokeRect(x, y, w, h);
}

/** 門口的鞋 */
export function shoes(p: Pen, x: number, y: number, seed: number) {
  const colors = ['#c8452f', '#2f3a5c', '#e8b53c', '#f3ecd8', '#6a4a86'];
  for (let i = 0; i < 4; i++) {
    const c = colors[Math.floor(noise(seed + i) * colors.length)];
    p.at(x + i * 11 + noise(i + seed) * 3, y, () => p.path('M0 0Q0 -5 4 -5Q8 -4 11 -2V0Z', c), { flip: noise(seed * 3 + i) > 0.6 });
  }
}

/** 電表箱 */
export function meters(p: Pen, x: number, y: number) {
  p.box(x, y, 58, 40, '#8f9a95', 2).box(x + 3, y + 3, 52, 34, '#a9b3ac');
  for (let i = 0; i < 2; i++) p.disc(x + 16 + i * 26, y + 17, 10, '#e9efe6').ring(x + 16 + i * 26, y + 17, 10, INK, 1.5).box(x + 10 + i * 26, y + 13, 12, 4, INK).line('#c8321f', 1.4, x + 16 + i * 26, y + 23, x + 21 + i * 26, y + 20);
  p.line('#6b5a78', 2, x + 16, y + 40, x + 16, y + 58).line('#6b5a78', 2, x + 42, y + 40, x + 42, y + 66);
}

/** 只畫紅扶手。沒有樓梯間的樓層也有它，從頂樓一路折到十八樓 */
export function handrail(p: Pen, c = '#d2402c', w = 6, dash: number[] = []): void {
  p.g.setLineDash(dash);
  p.line(c, w, LEFT - 6, -50, RIGHT + 4, MID - 36, LEFT - 6, 202, RIGHT + 4, 328);
  p.g.setLineDash([]);
}
