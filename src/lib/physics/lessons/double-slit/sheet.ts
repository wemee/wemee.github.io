/** 一張底片：記得每一顆落在哪，負責畫出來。只碰 2D context，不碰 DOM 版面。 */
import { createRng } from '@/lib/kit/rng';
import { glowDot } from '@/lib/physics/bench/phosphor';
import { HALF, type Setup } from './optics';

type G = CanvasRenderingContext2D;
export type RGB = [number, number, number];
export const WAXY = '#ff9d1f';

/** 一張最多收幾顆。再多眼睛也看不出差別，只會整片過曝 */
export const FULL = 20000;

const css = ([r, g, b]: RGB, a = 1) => `rgb(${r} ${g} ${b} / ${a})`;

/** 落點。x、y 都是 0～1 */
export class Sheet {
  readonly xs = new Float32Array(FULL);
  readonly ys = new Float32Array(FULL);
  count = 0;
  /** 落在蠟筆塗過的地方有幾顆 */
  hits = 0;
  left = 0;
  right = 0;

  constructor(readonly setup: Setup, readonly color: RGB) {}

  /** y 沒有條紋，哪裡都一樣可能 */
  add(mm: number, y: number): number {
    this.xs[this.count] = (mm + HALF) / (HALF * 2);
    this.ys[this.count] = y;
    return this.count++;
  }
}

/** 第 i 顆畫多大、多亮。前面幾十顆大一點，才看得出是一顆一顆；後面越來越細，條紋才不會糊成一片白 */
export function grain(i: number, w: number, h: number): { r: number; a: number } {
  const size = Math.min(1.75, Math.max(0.85, Math.sqrt(w * h) / 360));
  // 手機繩子上的小張只有拇指大，同樣的顆數擠在一起會整片燒白：點縮小，也沖淡
  const thumb = Math.min(1, Math.sqrt(w * h) / 150);
  const early = Math.exp(-i / 90);
  return { r: size * Math.max(0.66, thumb) * (1 + early * 0.95), a: thumb * Math.min(1, (0.62 + early * 0.38) * Math.min(1, (4200 / (i + 1)) ** 0.6)) };
}

/** 把第 from 顆到第 to 顆落點疊到畫布上 */
export function expose(g: G, sheet: Sheet, w: number, h: number, from = 0, to = sheet.count) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = css(sheet.color);
  for (let i = from; i < to; i++) {
    const { r, a } = grain(i, w, h);
    g.globalAlpha = a;
    g.beginPath();
    g.arc(sheet.xs[i] * w, sheet.ys[i] * h, r, 0, 7);
    g.fill();
  }
  g.restore();
}

/** 光暈：同樣的落點疊在一張很小的圖上，放大之後就是柔的。w、h 是小圖的大小 */
export function haze(g: G, sheet: Sheet, w: number, h: number, from = 0, to = sheet.count) {
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = css(sheet.color);
  for (let i = from; i < to; i++) {
    g.globalAlpha = 0.05 * Math.min(1, (3000 / (i + 1)) ** 0.8);
    g.fillRect(Math.floor(sheet.xs[i] * w), Math.floor(sheet.ys[i] * h), 1, 1);
  }
  g.restore();
}

/** 還沒曝光的底片：幾乎全黑，斜斜反著一點安全燈的紅。lamp 是燈在哪一側（0 左、1 右） */
export function blank(g: G, w: number, h: number, lamp = 0.94) {
  g.fillStyle = '#0a0504';
  g.fillRect(0, 0, w, h);
  const red = g.createRadialGradient(w * lamp, -h * 0.5, h * 0.1, w * lamp, -h * 0.5, Math.max(w * 0.95, h * 2));
  red.addColorStop(0, 'rgb(166 26 10 / 0.5)');
  red.addColorStop(0.45, 'rgb(96 12 6 / 0.24)');
  red.addColorStop(1, 'rgb(40 4 2 / 0)');
  g.fillStyle = red;
  g.fillRect(0, 0, w, h);
}

/** 蠟筆的顆粒：蠟沒有填滿底片的毛孔。整張底片共用同一塊圖樣，疊著塗也不會換位置 */
export function waxPattern(g: G, dense: number): CanvasPattern {
  const N = 192;
  const tile = document.createElement('canvas');
  tile.width = tile.height = N;
  const t = tile.getContext('2d')!;
  const rng = createRng(dense * 1000);
  t.fillStyle = WAXY;
  for (let i = 0; i < ((N * N) / 5) * dense; i++) {
    t.globalAlpha = 0.45 + rng.next() * 0.55;
    const x = rng.next() * N;
    const y = rng.next() * N;
    const w = 1.6 + rng.next() * 4.2;
    const h = 1 + rng.next() * 1.8;
    // 跨過邊的那一半從另一邊補回來，拼起來才沒有縫
    for (const dx of [0, -N]) for (const dy of [0, -N]) t.fillRect(x + dx, y + dy, w, h);
  }
  return g.createPattern(tile, 'repeat')!;
}

export interface Flash {
  x: number;
  y: number;
  age: number;
}
export const FLASH = 0.5;

/** 剛落下的那幾顆：亮一下，外面一圈往外散 */
export function flash(g: G, f: Flash, w: number, h: number, color: RGB) {
  const t = f.age / FLASH;
  const x = f.x * w;
  const y = f.y * h;
  g.save();
  g.globalAlpha = (1 - t) ** 2;
  glowDot(g, x, y, 4.2 - 2 * t, '#ffffff', 1);
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = css(color);
  g.lineWidth = 1.6 * (1 - t);
  g.beginPath();
  g.arc(x, y, 5 + 26 * (1 - (1 - t) ** 3), 0, 7);
  g.stroke();
  g.restore();
}

/** 整張一次畫好，給曬片繩上的小張和存出去的圖用 */
export function develop(g: G, sheet: Sheet, w: number, h: number, wax?: CanvasImageSource) {
  blank(g, w, h, 0.5);
  if (wax) {
    g.save();
    g.globalAlpha = 0.6;
    g.drawImage(wax, 0, 0, w, h);
    g.restore();
  }
  const small = document.createElement('canvas');
  small.width = 60;
  small.height = 24;
  haze(small.getContext('2d')!, sheet, 60, 24);
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.5;
  g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, w, h);
  g.restore();
  expose(g, sheet, w, h);
}
