/** 疊在夜空上的細線與小字：丟星星的瞄準線、飛出畫面的箭頭、甲乙丙的名牌 */
import { clamp } from '@/lib/kit/juice';
import type { Camera } from './Lookout';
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

/** 一塊名牌：(x, y) 是字的中心，箭頭朝 angle */
export interface Tag extends Box {
  x: number;
  y: number;
  angle: number;
  who: string;
  /** 哪個宇宙的；兩邊都是它就是 −1（白的） */
  u: number;
}

const hits = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * 飛出畫面的星星，在邊上留一塊名牌。一起飛走的合成一塊，兩個宇宙的同一群還黏在一起就共用一塊白的。
 * 名牌不互相疊住，也不壓到 blocks（說明、讀數、圓頂）。
 */
export class Strays {
  /** 上一幀合在一起的。分開的門檻比合起來高，才不會在兩種樣子之間跳 */
  private bonds = new Set<string>();

  tags(cam: Camera, night: Night, head: number, sky: Box, blocks: readonly Box[]): Tag[] {
    const apart = night.splitTick >= 0 && head >= night.splitTick;
    const bonds = new Set<string>();
    const bonded = (key: string, distance: number, near: number): boolean => {
      const yes = distance < (this.bonds.has(key) ? near * 2 : near);
      if (yes) bonds.add(key);
      return yes;
    };
    const edge = ([x, y]: readonly number[]): [number, number] => [clamp(x, sky.left, sky.right), clamp(y, sky.top, sky.bottom)];
    const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

    interface Flock {
      u: number;
      who: number[];
      /** 真正的位置，在畫面外 */
      spot: [number, number];
    }
    const flocks: Flock[] = [];
    for (let u = 0; u < (apart ? night.copies : 1); u++) {
      const mine: Flock[] = [];
      for (let i = 0; i < night.count; i++) {
        if (night.births[i] > head) continue;
        const spot = toScreen(cam, night.at(u, i, head));
        const [x, y] = spot;
        if (x > sky.left - 14 && x < sky.right + 14 && y > sky.top - 74 && y < sky.bottom + 20) continue;
        const mate = mine.find((f) => bonded(`${u}:${f.who[0]}-${i}`, gap(edge(f.spot), edge(spot)), 64));
        if (!mate) mine.push({ u, who: [i], spot });
        else {
          const n = mate.who.push(i);
          mate.spot = [mate.spot[0] + (x - mate.spot[0]) / n, mate.spot[1] + (y - mate.spot[1]) / n];
        }
      }
      for (const flock of mine) {
        const twin = u > 0 && flocks.find((f) => f.u === 0 && f.who.join() === flock.who.join() && bonded(`twin${f.who.join()}`, gap(edge(f.spot), edge(flock.spot)), 26));
        if (twin) twin.u = -1;
        else flocks.push(flock);
      }
    }
    this.bonds = bonds;

    const placed: Tag[] = [];
    for (const { u, who, spot } of flocks) {
      const name = who.map((i) => NAMES[i]).join('');
      const [ex, ey] = edge(spot);
      const angle = Math.atan2(spot[1] - ey, spot[0] - ex);
      const half = [name.length * 8 + 3 + 15 * Math.abs(Math.cos(angle)), 10 + 15 * Math.abs(Math.sin(angle))];
      const [x0, x1, y0, y1] = [sky.left + half[0], sky.right - half[0], sky.top + half[1], sky.bottom - half[1]];
      const [cx, cy] = [clamp(ex, x0, x1), clamp(ey, y0, y1)];
      // 從該在的地方沿著天空的邊往兩旁找，再不行就往裡面找
      let best: Tag | undefined;
      let closest = Infinity;
      const attempt = (x: number, y: number) => {
        const far = Math.hypot(x - cx, y - cy);
        if (far >= closest || x < x0 || x > x1 || y < y0 || y > y1) return;
        const tag: Tag = { x, y, angle, who: name, u, left: x - half[0], right: x + half[0], top: y - half[1], bottom: y + half[1] };
        if (blocks.some((b) => hits(tag, b)) || placed.some((b) => hits(tag, b))) return;
        [best, closest] = [tag, far];
      };
      attempt(cx, cy);
      for (let d = 4; d < Math.max(x1 - x0, y1 - y0) && d < closest; d += 4) {
        for (const s of [d, -d]) {
          if (cy === y0 || cy === y1) attempt(cx + s, cy);
          if (cx === x0 || cx === x1) attempt(cx, cy + s);
        }
      }
      if (!best) for (let y = y0; y <= y1; y += 8) for (let x = x0; x <= x1; x += 12) attempt(x, y);
      if (best) placed.push(best);
    }
    return placed;
  }
}

export function strays(g: CanvasRenderingContext2D, tags: readonly Tag[], copies: number, apart: boolean): void {
  const colors = spectrum(copies);
  g.font = `16px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  for (const { x, y, angle, who, u } of tags) {
    const color = apart && u >= 0 ? css(colors[u], 0.12) : '#f3ead8';
    g.save();
    g.translate(x, y);
    // 底下常常就是它自己的光尾，先壓一圈夜色才讀得到
    g.strokeStyle = '#070d13';
    g.lineWidth = 6;
    g.strokeText(who, 0, 0);
    g.fillStyle = color;
    g.fillText(who, 0, 0);
    g.translate(Math.cos(angle) * (who.length * 8 + 5), Math.sin(angle) * 13);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(1, -6);
    g.lineTo(8, 0);
    g.lineTo(1, 6);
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
