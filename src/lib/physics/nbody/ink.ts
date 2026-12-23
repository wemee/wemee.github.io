/** 疊在夜空上的細線與小字：丟星星的瞄準線、飛出畫面的箭頭、甲乙丙的名牌 */
import type { Camera } from './Renderer';
import type { Night } from './Night';
import { css, spectrum } from './spectrum';

export const NAMES = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛'];
const FONT = '"LXGW WenKai TC", "PingFang TC", serif';

export function toScreen(cam: Camera, [x, y]: readonly number[]): [number, number] {
  const dx = x - cam.x;
  const dy = y - cam.y;
  return cam.upright ? [cam.cx - dy * cam.scale, cam.cy - dx * cam.scale] : [cam.cx + dx * cam.scale, cam.cy - dy * cam.scale];
}

export function toWorld(cam: Camera, px: number, py: number): [number, number] {
  const a = (px - cam.cx) / cam.scale;
  const b = (cam.cy - py) / cam.scale;
  return cam.upright ? [cam.x + b, cam.y - a] : [cam.x + a, cam.y + b];
}

export function names(g: CanvasRenderingContext2D, cam: Camera, night: Night, head: number, alpha: number): void {
  if (alpha <= 0) return;
  g.globalAlpha = alpha;
  g.font = `15px ${FONT}`;
  g.fillStyle = '#f3ead8';
  g.textAlign = 'center';
  for (let i = 0; i < night.count; i++) {
    const [x, y] = toScreen(cam, night.at(0, i, head));
    g.fillText(NAMES[i], x, y - 18);
  }
  g.globalAlpha = 1;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 飛出畫面的星星，在邊上留一個箭頭。sky 是看得到的天空，words 是說明那一塊，箭頭要讓開 */
export function strays(g: CanvasRenderingContext2D, cam: Camera, night: Night, head: number, sky: Box, words: Box): void {
  const colors = spectrum(night.copies);
  const apart = night.splitTick >= 0 && head >= night.splitTick;
  const marks: { x: number; y: number; angle: number; who: string; u: number }[] = [];
  for (let u = 0; u < (apart ? night.copies : 1); u++) {
    for (let i = 0; i < night.count; i++) {
      const [x, y] = toScreen(cam, night.at(u, i, head));
      if (x > sky.left - 16 && x < sky.right + 16 && y > -16 && y < sky.bottom + 60) continue;
      let ex = Math.min(Math.max(x, sky.left + 24), sky.right - 24);
      let ey = Math.min(Math.max(y, sky.top + 22), sky.bottom - 22);
      const angle = Math.atan2(y - ey, x - ex);
      if (ex < words.right && ex > words.left && ey > words.top && ey < words.bottom) {
        if (y > words.bottom) ex = words.right + 24;
        else ey = words.top > sky.top + 60 ? words.top - 16 : words.bottom + 16;
      }
      // 一起飛走的雙星共用一個箭頭；兩個宇宙的同一顆還黏在一起，也共用一個（白的）
      const near = marks.filter((m) => Math.hypot(m.x - ex, m.y - ey) < 34);
      const twin = near.find((m) => m.who === NAMES[i]);
      const pair = near.find((m) => m.u === u);
      if (twin) twin.u = -1;
      else if (pair) pair.who += NAMES[i];
      else {
        if (near.length) ey += ey > (sky.top + sky.bottom) / 2 ? -40 : 40;
        marks.push({ x: ex, y: ey, angle, who: NAMES[i], u });
      }
    }
  }
  g.font = `16px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  for (const { x, y, angle, who, u } of marks) {
    const color = apart && u >= 0 ? css(colors[u], 0.12) : '#f3ead8';
    g.save();
    g.translate(x, y);
    const [tx, ty] = [-Math.cos(angle) * (9 + who.length * 8), -Math.sin(angle) * 18];
    // 底下常常就是它自己的光尾，先壓一圈夜色才讀得到
    g.strokeStyle = '#070d13';
    g.lineWidth = 6;
    g.strokeText(who, tx, ty);
    g.fillStyle = color;
    g.fillText(who, tx, ty);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(5, -6);
    g.lineTo(12, 0);
    g.lineTo(5, 6);
    g.stroke();
    g.strokeStyle = color;
    g.lineWidth = 1.8;
    g.stroke();
    g.restore();
  }
  g.textBaseline = 'alphabetic';
}

export interface Aim {
  from: [number, number];
  to: [number, number];
  mass: number;
}

/** 丟星星：實線是方向與速度，虛線是它接下來會走的路 */
export function aim(g: CanvasRenderingContext2D, { from, to, mass }: Aim, path: [number, number][]): void {
  const r = 5 + 9 * Math.sqrt(mass);
  g.strokeStyle = g.fillStyle = '#f3ead8';
  g.lineWidth = 1.4;
  g.beginPath();
  g.arc(from[0], from[1], r, 0, Math.PI * 2);
  g.stroke();
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length > r + 4) {
    const ux = (to[0] - from[0]) / length;
    const uy = (to[1] - from[1]) / length;
    g.beginPath();
    g.moveTo(from[0] + ux * r, from[1] + uy * r);
    g.lineTo(to[0], to[1]);
    g.moveTo(to[0] - ux * 9 - uy * 5, to[1] - uy * 9 + ux * 5);
    g.lineTo(to[0], to[1]);
    g.lineTo(to[0] - ux * 9 + uy * 5, to[1] - uy * 9 - ux * 5);
    g.stroke();
  }
  g.setLineDash([1, 7]);
  g.lineCap = 'round';
  g.lineWidth = 2.6;
  g.globalAlpha = 0.85;
  g.beginPath();
  g.moveTo(from[0], from[1]);
  for (const [x, y] of path) g.lineTo(x, y);
  g.stroke();
  g.setLineDash([]);
  g.lineCap = 'butt';
  g.globalAlpha = 1;
}
