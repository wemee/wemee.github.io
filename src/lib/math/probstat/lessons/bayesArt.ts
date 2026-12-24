/** 小人怎麼畫。腳底在 (0, 0)，身高 1，全部用比例寫，再放大到需要的 px */
import { HAND, PAPER, PENS, YELLOW, type PenName } from '@/lib/math/paper/pen';
import type { Plot } from '@/lib/math/paper/plot';

export type Look = 'plain' | 'strip' | 'fine' | 'sick' | 'faint' | 'gone' | 'you';

type G = CanvasRenderingContext2D;

/** 幾種髮型。身材也跟著它變 */
export const HAIRS = 10;

const INK = PENS.ink.color;
const RED = PENS.red.color;

export interface PersonOptions {
  look: Look;
  /** 0～HAIRS-1 */
  hair: number;
  /** 走路的相位，0 是站好 */
  step?: number;
  /** 0 沒事～1 快昏倒，只有 you 會用 */
  worry?: number;
  /** 線的粗細，px。不給就看身高 */
  line?: number;
}

export function drawPerson(g: G, x: number, y: number, h: number, o: PersonOptions): void {
  const { look, hair, step = 0, worry = 0 } = o;
  const color = look === 'sick' ? RED : look === 'faint' ? '#7d879b' : look === 'gone' ? '#b4c1d6' : INK;
  const lw = (o.line ?? Math.min(Math.max(0.5 + h * 0.028, 1), 3)) / h;
  const wide = 1 + ((hair * 7) % 5) * 0.05;
  const swing = Math.sin(step) * 0.09;
  g.save();
  g.translate(x, y);
  g.scale(h, h);
  g.rotate(Math.sin(step) * 0.07);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = color;
  g.lineWidth = lw;

  // 腿
  g.beginPath();
  g.moveTo(-0.065, -0.2);
  g.lineTo(-0.075 - swing * 0.6, Math.min(swing, 0) * 0.5);
  g.moveTo(0.065, -0.2);
  g.lineTo(0.075 - swing * 0.6, Math.min(-swing, 0) * 0.5);
  g.stroke();

  // 身體
  const b = 0.15 * wide;
  const body = new Path2D();
  body.moveTo(-b * 1.15, -0.17);
  body.quadraticCurveTo(-b * 1.05, -0.46, -0.05, -0.5);
  body.lineTo(0.05, -0.5);
  body.quadraticCurveTo(b * 1.05, -0.46, b * 1.15, -0.17);
  body.closePath();
  g.fillStyle = look === 'you' ? YELLOW : PAPER;
  g.fill(body);
  if (look === 'sick') shirt(g, body, RED, h);
  else if (look !== 'gone' && look !== 'faint' && look !== 'you' && hair % 3 === 0) shirt(g, body, INK, h);
  g.stroke(body);

  arms(g, look, b, worry);
  head(g, look, hair, color, lw, worry);
  g.restore();
}

/** 衣服：大的用色鉛筆斜斜塗，小到看不見筆畫的就平塗 */
function shirt(g: G, body: Path2D, color: string, h: number): void {
  g.save();
  g.fillStyle = g.strokeStyle = color;
  if (h < 30) {
    g.globalAlpha *= 0.28;
    g.fill(body);
  } else {
    g.clip(body);
    g.globalAlpha *= 0.13;
    g.fill(body);
    g.globalAlpha *= 3.6;
    g.lineWidth = Math.max(1.7, h * 0.024) / h;
    g.beginPath();
    for (let x = -0.45; x < 0.3; x += Math.max(3.4, h * 0.05) / h) {
      g.moveTo(x, -0.1);
      g.lineTo(x + 0.26, -0.55);
    }
    g.stroke();
  }
  g.restore();
}

function arms(g: G, look: Look, b: number, worry: number): void {
  g.beginPath();
  if (look === 'fine') {
    g.moveTo(-b * 0.9, -0.42);
    g.lineTo(-0.3, -0.66);
    g.moveTo(b * 0.9, -0.42);
    g.lineTo(0.3, -0.66);
  } else if (look === 'sick') {
    g.moveTo(-b * 0.9, -0.4);
    g.quadraticCurveTo(-0.27, -0.28, -0.08, -0.25);
    g.moveTo(b * 0.9, -0.4);
    g.quadraticCurveTo(0.27, -0.28, 0.08, -0.25);
  } else if (look === 'strip' || look === 'you') {
    const up = look === 'you' ? worry : 0;
    // 慌起來，另一隻手抱頭
    g.moveTo(-b * 0.9, -0.42);
    if (up > 0.6) g.quadraticCurveTo(-0.4, -0.52, -0.2, -0.76);
    else g.quadraticCurveTo(-0.24, -0.32, -0.21, -0.2);
    g.moveTo(b * 0.9, -0.42);
    g.lineTo(0.27, -0.5);
  } else {
    g.moveTo(-b * 0.9, -0.42);
    g.quadraticCurveTo(-0.23, -0.32, -0.2, -0.19);
    g.moveTo(b * 0.9, -0.42);
    g.quadraticCurveTo(0.23, -0.32, 0.2, -0.19);
  }
  g.stroke();
  if (look === 'strip' || look === 'you') strip(g);
}

/** 手上那支：兩條線 */
function strip(g: G): void {
  g.save();
  g.translate(0.285, -0.52);
  g.rotate(0.12);
  g.beginPath();
  g.rect(-0.052, -0.27, 0.104, 0.3);
  g.fillStyle = PAPER;
  g.fill();
  g.lineWidth *= 0.8;
  g.stroke();
  g.strokeStyle = RED;
  g.lineWidth *= 1.35;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(-0.042, -0.185);
  g.lineTo(0.042, -0.185);
  g.moveTo(-0.042, -0.105);
  g.lineTo(0.042, -0.105);
  g.stroke();
  g.restore();
}

function head(g: G, look: Look, hair: number, color: string, lw: number, worry: number): void {
  const r = 0.2;
  const cy = -0.7;
  g.save();
  g.translate(0, cy);
  if (look === 'sick') g.rotate(-0.1);
  g.beginPath();
  g.ellipse(0, 0, r * 1.02, r, 0, 0, 7);
  g.fillStyle = PAPER;
  g.fill();
  if (look === 'sick') {
    g.fillStyle = 'rgba(226, 50, 31, 0.16)';
    g.fill();
  }
  g.stroke();

  g.fillStyle = color;
  hairdo(g, hair, r);

  // 臉
  const e = 0.024;
  if (look === 'gone') return g.restore();
  if (look === 'fine') {
    g.beginPath();
    g.arc(-0.072, 0.02, 0.034, Math.PI * 1.1, Math.PI * 1.9);
    g.moveTo(0.04, 0.0095);
    g.arc(0.072, 0.02, 0.034, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
    g.beginPath();
    g.arc(0, 0.055, 0.062, 0.15, Math.PI - 0.15);
    g.stroke();
  } else if (look === 'sick') {
    // 眼睛是叉叉，嘴巴歪掉，頭上一個冰袋
    g.beginPath();
    for (const x of [-0.075, 0.075]) {
      g.moveTo(x - 0.03, -0.02);
      g.lineTo(x + 0.03, 0.04);
      g.moveTo(x + 0.03, -0.02);
      g.lineTo(x - 0.03, 0.04);
    }
    g.stroke();
    g.beginPath();
    g.moveTo(-0.07, 0.11);
    g.quadraticCurveTo(-0.035, 0.08, 0, 0.11);
    g.quadraticCurveTo(0.035, 0.14, 0.07, 0.11);
    g.stroke();
    // 體溫計
    g.lineWidth = lw * 1.1;
    g.beginPath();
    g.moveTo(0.06, 0.11);
    g.lineTo(0.22, 0.17);
    g.stroke();
  } else {
    const wide = look === 'you' ? 1 + worry * 0.9 : look === 'strip' ? 1.2 : 1;
    g.beginPath();
    g.arc(-0.072, 0.01, e * wide, 0, 7);
    g.arc(0.072, 0.01, e * wide, 0, 7);
    g.fill();
    g.beginPath();
    if (look === 'you') {
      if (worry < 0.35) g.arc(0, 0.06, 0.05, 0.3 + worry, Math.PI - 0.3 - worry);
      else if (worry < 0.7) {
        g.moveTo(-0.055, 0.105);
        g.quadraticCurveTo(-0.02, 0.08, 0, 0.105);
        g.quadraticCurveTo(0.025, 0.13, 0.055, 0.1);
      } else g.ellipse(0, 0.11, 0.045, 0.04 + 0.03 * worry, 0, 0, 7);
    } else if (look === 'strip') g.arc(0, 0.135, 0.045, Math.PI + 0.4, -0.4);
    else {
      g.moveTo(-0.035, 0.095);
      g.lineTo(0.035, 0.095);
    }
    g.stroke();
    // 冷汗
    if (look === 'you' && worry > 0.5) {
      g.fillStyle = PENS.print.color;
      for (const [x, y] of [[-0.29, -0.06], [0.3, -0.12]].slice(0, worry > 0.75 ? 2 : 1)) {
        g.beginPath();
        g.moveTo(x, y - 0.06);
        g.quadraticCurveTo(x + 0.045, y + 0.03, x, y + 0.035);
        g.quadraticCurveTo(x - 0.045, y + 0.03, x, y - 0.06);
        g.fill();
      }
    }
  }
  g.restore();
}

function hairdo(g: G, kind: number, r: number): void {
  const cap = (from: number, to: number, dip: number) => {
    g.beginPath();
    g.arc(0, 0, r * 1.04, Math.PI * from, Math.PI * to);
    g.quadraticCurveTo(0, dip, Math.cos(Math.PI * from) * r, Math.sin(Math.PI * from) * r);
    g.fill();
  };
  g.beginPath();
  switch (kind) {
    case 0: // 平頭
      return cap(1.08, 1.92, -0.13);
    case 1: // 光頭，一根毛
      g.moveTo(0, -r);
      g.quadraticCurveTo(0.02, -r - 0.09, 0.08, -r - 0.07);
      return g.stroke();
    case 2: // 馬尾
      cap(1.02, 1.95, -0.1);
      g.beginPath();
      g.ellipse(-r - 0.055, -0.02, 0.05, 0.12, 0.35, 0, 7);
      return g.fill();
    case 3: // 刺蝟
      cap(1.1, 1.9, -0.1);
      g.beginPath();
      for (let i = 0; i < 6; i++) {
        const t = Math.PI * (1.13 + i * 0.148);
        g.moveTo(Math.cos(t - 0.12) * r, Math.sin(t - 0.12) * r);
        g.lineTo(Math.cos(t) * (r + 0.1), Math.sin(t) * (r + 0.1));
        g.lineTo(Math.cos(t + 0.12) * r, Math.sin(t + 0.12) * r);
      }
      return g.fill();
    case 4: // 妹妹頭
      g.arc(0, -0.01, r * 1.12, Math.PI * 0.86, Math.PI * 0.14);
      g.lineTo(r * 0.8, -0.05);
      g.quadraticCurveTo(0, -0.12, -r * 0.8, -0.05);
      return g.fill();
    case 5: // 帽子
      g.arc(0, -0.04, r * 0.98, Math.PI, 0);
      g.fill();
      g.beginPath();
      g.moveTo(-r * 0.6, -0.045);
      g.lineTo(r * 1.55, -0.045);
      return g.stroke();
    case 6: // 丸子頭
      cap(1.05, 1.95, -0.11);
      g.beginPath();
      g.arc(0, -r - 0.06, 0.075, 0, 7);
      return g.fill();
    case 7: // 旁分
      g.moveTo(-r * 1.02, -0.02);
      g.quadraticCurveTo(-r * 0.9, -r * 1.35, 0.03, -r * 1.12);
      g.quadraticCurveTo(r * 1.2, -r * 1.1, r * 1.02, 0);
      g.quadraticCurveTo(r * 0.55, -0.09, -0.06, -0.14);
      g.quadraticCurveTo(-r * 0.7, -0.1, -r * 1.02, -0.02);
      return g.fill();
    case 8: // 捲毛
      for (let i = 0; i < 7; i++) {
        const t = Math.PI * (1.02 + i * 0.16);
        g.moveTo(Math.cos(t) * r * 1.02 + 0.062, Math.sin(t) * r * 1.02);
        g.arc(Math.cos(t) * r * 1.02, Math.sin(t) * r * 1.02, 0.062, 0, 7);
      }
      return g.fill();
    default: // 兩條辮子
      cap(1.02, 1.98, -0.1);
      g.beginPath();
      g.ellipse(-r - 0.02, 0.1, 0.042, 0.11, 0.2, 0, 7);
      g.ellipse(r + 0.02, 0.1, 0.042, 0.11, -0.2, 0, 7);
      return g.fill();
  }
}

/* ---------------------------------------------- 一千個人每一幀都重畫，所以先畫好貼上去 */

export class Sprites {
  private readonly made = new Map<string, HTMLCanvasElement>();
  constructor(private readonly dpr = Math.min(globalThis.devicePixelRatio || 1, 3)) {}

  /** 站在 (x, y)、身高 h。size 是備好的那一張的身高，走路時 h 會在大小之間變 */
  draw(g: G, x: number, y: number, h: number, size: number, look: Look, hair: number, step = 0): void {
    // 小於 1px 看不見，備圖的寬高還會變成 0，瀏覽器每畫一次就報一次錯
    if (!(size >= 1 && h > 0)) return;
    const key = `${look}${hair}@${size}`;
    let s = this.made.get(key);
    if (!s) {
      s = document.createElement('canvas');
      s.width = Math.ceil(size * 1.1 * this.dpr);
      s.height = Math.ceil(size * 1.35 * this.dpr);
      const c = s.getContext('2d')!;
      c.scale(this.dpr, this.dpr);
      drawPerson(c, size * 0.55, size * 1.28, size, { look, hair });
      this.made.set(key, s);
    }
    const k = h / size;
    const [w, t] = [size * 1.1 * k, size * 1.35 * k];
    if (!step) return g.drawImage(s, x - w / 2, y - size * 1.28 * k, w, t);
    // 走路：左搖右晃，一步一跳
    g.save();
    g.translate(x, y - Math.abs(Math.sin(step)) * h * 0.12);
    g.rotate(Math.sin(step) * 0.1);
    g.drawImage(s, -w / 2, -size * 1.28 * k, w, t);
    g.restore();
  }
}

/* ---------------------------------------------- 旗子 */

/** 插在人群裡的小旗，(x, y) 是旗桿底 */
export function drawFlag(g: G, x: number, y: number, h: number, word: string, color: string, left = false): void {
  const s = left ? -1 : 1;
  const [w, t] = [h * 0.62, h * 0.52];
  g.save();
  g.translate(x, y);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = 2.4;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, -h);
  g.stroke();
  g.beginPath();
  g.moveTo(0, -h);
  g.quadraticCurveTo(s * w * 0.4, -h - 3, s * w, -h + 1);
  g.lineTo(s * w, -h + t);
  g.quadraticCurveTo(s * w * 0.5, -h + t - 3, 0, -h + t);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 1.6;
  g.stroke();
  g.fillStyle = PAPER;
  g.font = `${t * 0.86}px ${HAND}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(word, (s * w) / 2, -h + t * 0.52);
  g.restore();
}

/* ---------------------------------------------- 圖釘與正字 */

const HEAD = 1;
const PIN = 1.55;
/** 躺著的時候，針和水平夾多少：針尖和釘帽邊都碰到地 */
const LEAN = Math.atan(HEAD / PIN);

/** 站好或躺好時的角度，和釘帽中心離地多高（釘帽半徑的倍數） */
export const tackRest = (up: boolean): { turn: number; lift: number } => (up ? { turn: 0, lift: 0.16 } : { turn: Math.PI / 2 + LEAN, lift: PIN * Math.sin(LEAN) });

/** (x, y) 是釘帽中心，r 是釘帽半徑，turn 0 是針朝上 */
export function drawTack(g: G, x: number, y: number, r: number, turn: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(r, r);
  g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = INK;
  // 針
  g.beginPath();
  g.moveTo(-0.07, -0.1);
  g.lineTo(0, -PIN);
  g.lineTo(0.07, -0.1);
  g.closePath();
  g.fillStyle = '#dfe6f1';
  g.fill();
  g.lineWidth = 2 / r;
  g.stroke();
  // 釘帽：一個扁扁的圓頂
  g.beginPath();
  g.moveTo(-HEAD, -0.02);
  g.quadraticCurveTo(-HEAD * 0.95, 0.24, 0, 0.26);
  g.quadraticCurveTo(HEAD * 0.95, 0.24, HEAD, -0.02);
  g.ellipse(0, -0.02, HEAD, 0.17, 0, 0, Math.PI, true);
  g.closePath();
  g.fillStyle = YELLOW;
  g.fill();
  g.lineWidth = 2.6 / r;
  g.stroke();
  g.beginPath();
  g.ellipse(0, -0.02, HEAD, 0.17, 0, 0, Math.PI);
  g.lineWidth = 1.4 / r;
  g.stroke();
  g.restore();
}

/** 「正」的五筆，座標是一格寬高的比例，照筆順 */
const STROKES: [number, number, number, number][] = [
  [0.1, 0.12, 0.9, 0.1],
  [0.5, 0.12, 0.5, 0.9],
  [0.5, 0.5, 0.84, 0.48],
  [0.22, 0.45, 0.22, 0.9],
  [0.02, 0.92, 0.98, 0.9],
];

/** 用正字記 n 次。每五筆一格，回傳寫完之後的 x */
export function drawTally(p: Plot, x: number, y: number, n: number, cell: number, pen: PenName, part?: string): number {
  const w = cell * 0.86;
  const end = x + Math.ceil(n / 5) * cell;
  // 亮起來的底色鋪一整塊；一筆一筆亮會疊成橘色
  if (part && n) p.fillPx([[x - 3, y - 4], [end, y - 4], [end, y + cell], [x - 3, y + cell]], pen, { part, alpha: 0 });
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by] = STROKES[i % 5];
    const left = x + Math.floor(i / 5) * cell;
    p.ink([[left + ax * w, y + ay * w], [left + bx * w, y + by * w]], { pen, width: Math.max(cell * 0.085, 1.3), seed: i * 3 + 1, wobble: 0.5, taper: 0.2 });
  }
  return end;
}
