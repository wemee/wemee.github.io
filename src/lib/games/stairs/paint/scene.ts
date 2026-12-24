/**
 * 把一個瞬間畫出來。座標是樓梯間的世界座標（x 0～400 是樓梯間，兩邊是住家）。
 * 樓層底圖第一次看到時畫到離屏畫布存起來，之後只搬圖。
 */
import { STOREY, storeyName } from '../building';
import { INK, Pen, type Ctx, mix, noise } from './pen';
import { ABOVE } from './above';
import { BELOW } from './below';
import { DEEP } from './deep';
import type { Outside, StoreyArt } from './types';

export const ROOM = 300;
/** 牆厚 */
export const WALL = 14;
const L = -WALL - ROOM;
const R = 400 + WALL;

export interface View {
  /** 世界座標裡看得到的範圍 */
  left: number;
  right: number;
  /** 一個世界單位幾個實際像素 */
  scale: number;
}

const ARTS: StoreyArt[] = [...ABOVE, ...BELOW, ...DEEP];
export const artOf = (storey: number): StoreyArt => ARTS[storey % ARTS.length];
/** 十九樓以下又是頂樓，只是半夜三點 */
export const isNight = (storey: number) => storey >= ARTS.length;

/** 半夜的樓層整層乘上這個顏色 */
export const NIGHT = '#5a62a8';

/** 頂樓上面還有天空，所以第 0 層的圖多往上留 */
const SKY = 330;

export function paintStorey(p: Pen, storey: number, view: View): void {
  const art = artOf(storey);
  const roof = art === ARTS[0];
  // 晚上的樓層字等整層染暗之後再寫，不然看不見
  p.label = isNight(storey) ? '' : storeyName(storey);
  p.narrow = view.right - view.left < 560;
  // 最上面的頂樓不裁切，招牌和鴿舍才能伸進天空裡
  const cut = (x: number, w: number, h: number, draw: () => void) => (storey ? p.clip(x, 0, w, h, draw) : draw());

  if (roof && storey) sky(p, view, 0, STOREY, 0);
  else if (storey) outside(p, art.outside, storey, view);
  if (art.wide) art.wide(p);
  else {
    // 樓板與牆：剖面圖塗實的部分
    const top = roof ? 210 : 0;
    p.box(L - WALL, top, ROOM + WALL * 2, STOREY - top, INK).box(R - WALL, top, ROOM + WALL * 2, STOREY - top, INK);
  }
  if (art.left) p.at(L, 0, () => cut(0, ROOM, 240, () => art.left!(p)));
  // 一樓右邊是馬路，沒有外牆
  if (art.right) p.at(R, 0, () => cut(0, art.outside === 'street' ? ROOM + 500 : ROOM, 240, () => art.right!(p)));
  if (art.shaft) cut(0, 400, STOREY, () => art.shaft!(p));
  if (isNight(storey)) {
    p.g.save();
    p.g.globalCompositeOperation = 'multiply';
    p.box(view.left, 0, view.right - view.left, STOREY, NIGHT);
    p.g.restore();
    if (roof) p.text(storeyName(storey), 316, 176, 50, '#fff3c0');
    else p.text(storeyName(storey), 14, 22, 40, '#fff3c0', { align: 'left' });
  }
}

/** 樓梯間兩邊的牆。每一層都有，不管外面是海還是貓，人都知道自己被關在哪裡 */
export function shaftWalls(p: Pen, top: number, bottom: number): void {
  const h = bottom - top;
  if (h <= 0) return;
  p.box(-WALL, top, WALL, h, INK).box(400, top, WALL, h, INK);
  p.box(0, top, 18, h, p.side(0, 18, 'rgba(38,20,66,.34)', 'rgba(38,20,66,0)')).box(386, top, 14, h, p.side(386, 400, 'rgba(38,20,66,0)', 'rgba(38,20,66,.2)'));
}

function outside(p: Pen, kind: Outside, storey: number, view: View) {
  const w = view.right - view.left;
  if (kind === 'dusk' || kind === 'late' || kind === 'street') {
    const at = (y: number) => mix('#8a4f86', '#3a2f63', Math.min(1, ((storey - 1) * STOREY + y) / (5 * STOREY)));
    p.box(view.left, 0, w, STOREY, p.fade(0, STOREY, at(0), at(STOREY)));
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const x = side < 0 ? L - 90 - i * 150 : R + ROOM + 34 + i * 150;
        const top = noise(i + 3) * 500;
        const y = Math.max(0, top - (storey - 1) * STOREY);
        if (y >= STOREY) continue;
        const c = mix('#33254a', '#4f3a66', noise(i + side + 4));
        p.box(x - (side < 0 ? 60 : 0), y, 110, STOREY - y, c);
        for (let k = 0; k < 8; k++) if (noise(k + storey * 5 + i * 11) > 0.45) p.box(x - (side < 0 ? 60 : 0) + 14 + (k % 4) * 24, y + 22 + Math.floor(k / 4) * 92, 11, 16, noise(k + i) > 0.5 ? '#ffd97a' : '#ff9d6b');
      }
    }
  } else if (kind === 'earth') {
    p.box(view.left, 0, w, STOREY, p.fade(0, STOREY, '#5a3a3f', '#4a2f3d'));
    for (let i = 0; i < 60; i++) p.disc(view.left + noise(i + storey * 9) * w, noise(i * 3 + storey) * STOREY, 2 + noise(i) * 8, i % 3 ? '#6b4748' : '#3d2634', 2 + noise(i + 2) * 5);
  }
}

/** 整片天空：頂樓看得到的部分 */
export function sky(p: Pen, view: View, top: number, bottom: number, y0: number): void {
  const w = view.right - view.left;
  p.box(view.left, top, w, bottom - top, p.fade(y0 - 330, y0 + 210, '#3f3673', '#8a4f8c', '#e8705a', '#ffb866', '#ffe0a0'));
  const mid = (view.left + view.right) / 2;
  p.disc(mid + 40, y0 + 150, 74, '#fff0c4').glow(mid + 40, y0 + 150, 330, 'rgba(255,190,110,.55)');
  // 遠處的雲，一層一層
  const clouds: [number, number, number, string][] = [[-240, -40, 190, '#a85f8a'], [330, -96, 230, '#8a5490'], [120, 20, 260, '#f08a6a'], [560, 44, 210, '#f7a070'], [-420, 60, 240, '#f59a6a']];
  for (const [cx, cy, cw, c] of clouds) {
    p.box(mid - 200 + cx, y0 + cy, cw, 9, c, 5).box(mid - 200 + cx + cw * 0.2, y0 + cy - 8, cw * 0.5, 10, c, 5).box(mid - 200 + cx - cw * 0.12, y0 + cy + 7, cw * 0.6, 7, c, 4);
  }
  // 城市的剪影
  for (let layer = 0; layer < 2; layer++) {
    const c = layer ? '#5a3a6b' : '#b5607a';
    for (let i = 0; i < 40; i++) {
      const bw = 26 + noise(i + layer * 50) * 40;
      const x = view.left - 30 + i * 44 + noise(i * 2 + layer) * 20;
      if (x > view.right) break;
      const h = (layer ? 26 : 56) + noise(i * 7 + layer * 13) * (layer ? 60 : 78);
      p.box(x, y0 + 214 - h, bw, h + 60, c);
      if (noise(i + 90) > 0.6) p.box(x + bw * 0.3, y0 + 204 - h, 9, 12, c).line(c, 1.6, x + bw * 0.7, y0 + 214 - h, x + bw * 0.7, y0 + 196 - h);
      if (layer) for (let k = 0; k < 5; k++) if (noise(i * 5 + k) > 0.5) p.box(x + 5 + (k % 3) * 9, y0 + 224 - h + Math.floor(k / 3) * 13, 4, 6, '#ffc46b');
    }
  }
}

type Sheet = { canvas: HTMLCanvasElement | OffscreenCanvas; key: string };

/** 樓層底圖的快取：看得到的加上前後各一層 */
export class Backdrop {
  private sheets = new Map<number, Sheet>();

  clear(): void {
    this.sheets.clear();
  }

  prepare(storey: number, view: View): Sheet {
    const key = `${view.left.toFixed(1)}:${view.right.toFixed(1)}:${view.scale.toFixed(3)}`;
    const had = this.sheets.get(storey);
    if (had?.key === key) return had;
    const above = storey === 0 ? SKY : 0;
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((view.right - view.left) * view.scale);
    canvas.height = Math.ceil((STOREY + above) * view.scale);
    const g = canvas.getContext('2d')!;
    g.scale(view.scale, view.scale);
    g.translate(-view.left, above);
    paintStorey(new Pen(g as Ctx), storey, view);
    const sheet = { canvas, key };
    this.sheets.set(storey, sheet);
    for (const n of this.sheets.keys()) if (Math.abs(n - storey) > 4) this.sheets.delete(n);
    return sheet;
  }

  draw(g: Ctx, storey: number, view: View): void {
    const { canvas } = this.prepare(storey, view);
    const above = storey === 0 ? SKY : 0;
    // 底圖的像素要對齊螢幕，捲動時線條才不會忽粗忽細
    g.drawImage(canvas as HTMLCanvasElement, view.left, storey * STOREY - above, canvas.width / view.scale, canvas.height / view.scale);
  }
}

