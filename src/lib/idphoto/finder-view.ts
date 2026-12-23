/** 亭子的取景窗：照片、裁切框、從頭頂垂下來的皮尺。純函式，給什麼狀態就畫什麼。 */
import { crown, chin, headRange, toPhoto, type Head, type View } from './fit';
import type { Line } from './head';
import type { Spec } from './specs';

export interface Frame {
  x: number;
  y: number;
  w: number;
  h: number;
  /** 一公釐幾個畫面像素 */
  k: number;
}

/** 左邊讓給布簾，右邊讓給皮尺和兩個標籤 */
export function frameFor(spec: Spec, W: number, H: number, left: number, right: number, pad: number): Frame {
  const k = Math.min((H - pad * 2) / spec.h, (W - left - right) / spec.w);
  const [w, h] = [spec.w * k, spec.h * k];
  return { x: left + (W - left - right - w) / 2, y: (H - h) / 2, w, h, k };
}

/** 參考線比規定的頭小一點：照著坐，四周才留得下裁切的空間 */
const GUIDE = 0.86;

export interface Scene {
  image: CanvasImageSource | null;
  view: View;
  head: Head | null;
  /** 0 還沒對準、1 對準了，中間是過場 */
  good: number;
  /** 橢圓參考線多明顯，鏡頭模式用 */
  guide: number;
  /** 皮尺多明顯 */
  tape: number;
  /** 前鏡頭的預覽要像照鏡子；輸出不會翻 */
  mirror?: boolean;
  /** 放大鏡壓在哪條線上，open 0–1 */
  loupe?: { line: Line; open: number };
}

const INK = '#1c1a2b';
const DARK = '#24222f';
const YELLOW = '#ffc61a';

export function drawFinder(g: CanvasRenderingContext2D, W: number, H: number, f: Frame, spec: Spec, s: Scene): void {
  g.save();
  g.fillStyle = DARK;
  g.fillRect(0, 0, W, H);

  const picture = () => {
    if (!s.image) return;
    g.save();
    g.translate(f.x + f.w / 2, f.y + f.h / 2);
    if (s.mirror) g.scale(-1, 1);
    g.rotate(-s.view.turn);
    g.scale(f.k / s.view.perMm, f.k / s.view.perMm);
    g.translate(-s.view.x, -s.view.y);
    g.drawImage(s.image, 0, 0);
    g.restore();
  };
  picture();

  /* 框外壓暗 */
  g.beginPath();
  g.rect(0, 0, W, H);
  g.rect(f.x, f.y, f.w, f.h);
  g.fillStyle = 'rgba(30,28,42,.8)';
  g.fill('evenodd');

  /* 參考用的頭型 */
  if (s.guide > 0.01) {
    const len = spec.aim.head * GUIDE * f.k;
    g.save();
    g.globalAlpha = s.guide;
    g.beginPath();
    g.ellipse(f.x + f.w / 2, f.y + (spec.aim.top + spec.aim.head / 2) * f.k, len * 0.375, len / 2, 0, 0, Math.PI * 2);
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(28,26,43,.55)';
    g.stroke();
    g.lineWidth = 2.5;
    g.setLineDash([10, 8]);
    g.strokeStyle = s.good > 0.5 ? YELLOW : '#fff';
    g.stroke();
    g.restore();
  }

  /* 框 */
  const line = 2 + 4 * s.good;
  g.lineWidth = line;
  g.strokeStyle = s.good > 0.02 ? YELLOW : '#fff';
  g.strokeRect(f.x - line / 2, f.y - line / 2, f.w + line, f.h + line);

  if (s.head && s.tape > 0.01) drawTape(g, f, spec, s, s.head);
  if (s.head && s.loupe && s.loupe.open > 0.02) {
    const at = toPhoto(s.view, spec, (s.loupe.line === 'chin' ? chin : crown)(s.head));
    drawLoupe(g, f.x + at.x * f.k, f.y + at.y * f.k, Math.min(f.w, f.h) * 0.3 * s.loupe.open, H, picture);
  }
  g.restore();
}

const ZOOM = 2.6;
/** 就地放大：線不動，照片繞著它放大，壓在哪裡看得一清二楚。鏡片不會跑出畫面 */
function drawLoupe(g: CanvasRenderingContext2D, x: number, y: number, r: number, H: number, picture: () => void): void {
  const mid = Math.min(Math.max(y, r + 5), H - r - 5);
  const half = Math.sqrt(Math.max(0, r * r - (y - mid) ** 2));
  g.save();
  g.beginPath();
  g.arc(x, mid, r, 0, Math.PI * 2);
  g.save();
  g.clip();
  g.fillStyle = DARK;
  g.fillRect(x - r, mid - r, r * 2, r * 2);
  g.translate(x, y);
  g.scale(ZOOM, ZOOM);
  g.translate(-x, -y);
  picture();
  g.restore();
  g.lineWidth = 9;
  g.strokeStyle = INK;
  g.stroke();
  g.lineWidth = 5;
  g.strokeStyle = YELLOW;
  g.stroke();
  for (const [width, color] of [[4, 'rgba(28,26,43,.55)'], [2, YELLOW]] as const) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(x - half, y);
    g.lineTo(x + half, y);
    g.stroke();
  }
  g.restore();
}

/** 皮尺的零對著頭頂，下巴落在黃色那段就是合規定 */
function drawTape(g: CanvasRenderingContext2D, f: Frame, spec: Spec, s: Scene, head: Head): void {
  const top = f.y + toPhoto(s.view, spec, crown(head)).y * f.k;
  const end = f.y + toPhoto(s.view, spec, chin(head)).y * f.k;
  const [min, max] = headRange(spec);
  const x = f.x + f.w + 12;
  const wide = 30;
  const last = Math.ceil(Math.max(max, spec.aim.head) / 10 + 0.4) * 10;

  g.save();
  g.globalAlpha = s.tape;
  g.fillStyle = '#fbfaf5';
  g.fillRect(x, top, wide, last * f.k);
  g.fillStyle = YELLOW;
  g.fillRect(x, top + min * f.k, wide, (max - min) * f.k);
  g.strokeStyle = INK;
  g.fillStyle = INK;
  g.lineWidth = 1;
  g.beginPath();
  for (let mm = 0; mm <= last; mm++) {
    if (f.k < 5 && mm % 5 && mm % 2) continue;
    const y = Math.round(top + mm * f.k) + 0.5;
    g.moveTo(x, y);
    g.lineTo(x + (mm % 10 === 0 ? 13 : mm % 5 === 0 ? 9 : 5), y);
  }
  g.stroke();
  g.font = '800 13px ui-sans-serif, system-ui, sans-serif';
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (let n = 1; n * 10 < last; n++) g.fillText(String(n), x + wide - 4, top + n * 10 * f.k);
  /* 尺頭的鐵片 */
  g.fillStyle = '#b9bdc9';
  g.fillRect(x - 3, top - 5, wide + 6, 6);

  /* 頭頂、下巴兩條線 */
  for (const y of [top, end]) {
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(28,26,43,.5)';
    g.beginPath();
    g.moveTo(f.x, y);
    g.lineTo(x + wide + 8, y);
    g.stroke();
    g.lineWidth = 2;
    g.strokeStyle = s.good > 0.5 ? YELLOW : '#fff';
    g.beginPath();
    g.moveTo(f.x, y);
    g.lineTo(f.x + f.w, y);
    g.stroke();
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + wide + 8, y);
    g.stroke();
  }
  g.restore();
}
