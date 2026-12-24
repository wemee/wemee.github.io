/** 字的形狀：把字拉到指定大小、切好字模的橋。鐵板上的洞和地上的漆用的是同一個形狀 */
import { bridges } from '../stencil';

export type Ctx = CanvasRenderingContext2D;

export const ROAD_FONT = "'Road', 'Road Han', 'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif";
/** 量字與切橋用的字級，跟最後畫多大無關 */
const EM = 200;
const isHan = (ch: string) => /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef\u3000-\u30ff]/.test(ch);

export const canvas = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

interface Face { advance: number; top: number; height: number; font: string }

let faces = new Map<string, Face>();
let masks = new Map<string, HTMLCanvasElement>();
let ruler: Ctx | undefined;

/** 字型載好以後要叫一次，之前量的都是備用字型的寬度 */
export function forgetLetters() {
  faces = new Map();
  masks = new Map();
}

function face(ch: string): Face {
  const known = faces.get(ch);
  if (known) return known;
  ruler ??= canvas(8, 8).getContext('2d', { willReadFrequently: true })!;
  const font = `${isHan(ch) ? 900 : 800} ${EM}px ${ROAD_FONT}`;
  ruler.font = font;
  // 英數字對齊大寫字高，中文用整個字身：混在一行才會一樣高
  const box = isHan(ch) ? { top: 0.845 * EM, height: 0.92 * EM } : { top: ruler.measureText('H').actualBoundingBoxAscent, height: ruler.measureText('H').actualBoundingBoxAscent };
  const made = { advance: ruler.measureText(ch).width, ...box, font };
  faces.set(ch, made);
  return made;
}

/** 字寬 ÷ 字高 */
export const advance = (ch: string) => face(ch).advance / face(ch).height;

/** 白色的字、透明的底，填滿 w×h。四周多留 pad（圓頭的字、Q 的尾巴會凸出來） */
export function letterMask(ch: string, w: number, h: number): { mask: HTMLCanvasElement; pad: number } {
  const pw = Math.max(1, Math.round(w)), ph = Math.max(1, Math.round(h));
  const pad = Math.ceil(ph * 0.08) + 1;
  const key = `${ch}/${pw}/${ph}`;
  let mask = masks.get(key);
  if (!mask) {
    if (masks.size > 240) masks.clear();
    const f = face(ch);
    mask = canvas(pw + pad * 2, ph + pad * 2);
    const draw = (g: Ctx, sx: number, sy: number, left: number, up: number) => {
      g.save();
      g.translate(left, up);
      g.scale(sx, sy);
      g.font = f.font;
      g.fillStyle = '#fff';
      g.fillText(ch, 0, f.top);
      g.restore();
    };
    const g = mask.getContext('2d')!;
    draw(g, pw / f.advance, ph / f.height, pad, pad);

    // 找橋在小圖上做就夠了
    const k = Math.min(1, 170 / ph);
    const small = canvas((pw + pad * 2) * k, (ph + pad * 2) * k);
    const s = small.getContext('2d', { willReadFrequently: true })!;
    draw(s, (pw * k) / f.advance, (ph * k) / f.height, pad * k, pad * k);
    const pixels = s.getImageData(0, 0, small.width, small.height).data;
    const alpha = new Uint8Array(small.width * small.height);
    for (let i = 0; i < alpha.length; i++) alpha[i] = pixels[i * 4 + 3];
    const han = isHan(ch);
    const bar = Math.max(1.4, Math.min(pw, ph) * (han ? 0.034 : 0.058) * k);
    for (const c of bridges(alpha, small.width, small.height, bar, !han)) g.clearRect(c.x / k, (c.y - 1.3) / k, c.w / k, (c.h + 2.6) / k);
    masks.set(key, mask);
  }
  return { mask, pad };
}
