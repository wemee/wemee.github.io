/** 第二站的畫法：模板上的釘子和棉線。純函式，不碰 DOM 事件 */
import { createRng } from '../../kit/rng';
import type { Trace } from './PiCore';

type Ctx = CanvasRenderingContext2D;

export interface NailLayout {
  w: number;
  h: number;
  /** 圓心與半徑 */
  cx: number;
  cy: number;
  r: number;
}

const INK = '#23212b';
const THREAD = '#c2281a';

/** 整面模板：木紋與釘在一起的接縫。seams 是接縫的 x，躲開文字用 */
export function paintPlywood(w: number, h: number, dpr: number, seams: number[]): HTMLCanvasElement {
  const rng = createRng(21);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * dpr);
  canvas.height = Math.ceil(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const edges = [0, ...seams, w];
  for (let i = 0; i < edges.length - 1; i++) {
    const x0 = edges[i];
    const sheetW = edges[i + 1] - x0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, sheetW, h);
    ctx.clip();
    ctx.fillStyle = i % 2 ? '#cf9f5f' : '#d6aa69';
    ctx.fillRect(x0, 0, sheetW, h);
    // 旋切木皮的山形紋：一圈一圈壓扁的橢圓，中心在板子外面一點
    const cx = x0 + sheetW * (0.3 + rng.next() * 0.4);
    const cy = h * (0.2 + rng.next() * 0.6);
    const waves = [rng.next() * 6, rng.next() * 6, rng.next() * 6];
    for (let k = 0; k < 90; k++) {
      const a = 8 + k * (6 + rng.next() * 3);
      ctx.strokeStyle = `rgba(118,72,28,${0.07 + rng.next() * 0.17})`;
      ctx.lineWidth = 0.6 + rng.next() * 2.2;
      ctx.beginPath();
      for (let s = 0; s <= 90; s++) {
        const u = (s / 90) * Math.PI * 2;
        const wobble = 1 + 0.05 * Math.sin(u * 3 + waves[0]) + 0.04 * Math.sin(u * 5 + waves[1] + k * 0.03) + 0.03 * Math.sin(u * 9 + waves[2]);
        const x = cx + Math.cos(u) * a * 0.62 * wobble;
        const y = cy + Math.sin(u) * a * 3.4 * wobble;
        if (s) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    for (let k = 0; k < sheetW * 1.1; k++) {
      ctx.fillStyle = `rgba(92,52,18,${rng.next() * 0.13})`;
      ctx.fillRect(x0 + rng.next() * sheetW, rng.next() * h, 1, 14 + rng.next() * 60);
    }
    ctx.restore();
    if (!i) continue;
    ctx.fillStyle = 'rgba(56,30,12,0.55)';
    ctx.fillRect(x0 - 1, 0, 2, h);
    ctx.fillStyle = 'rgba(255,232,190,0.35)';
    ctx.fillRect(x0 + 1, 0, 1, h);
    for (let y = 70; y < h; y += 150) {
      screw(ctx, x0 + 13, y);
      screw(ctx, x0 - 13, y + 8);
    }
  }
  const light = ctx.createLinearGradient(w, 0, 0, h);
  light.addColorStop(0, 'rgba(255,240,208,0.30)');
  light.addColorStop(0.5, 'rgba(255,240,208,0)');
  light.addColorStop(1, 'rgba(70,34,12,0.20)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, h);
  const top = ctx.createLinearGradient(0, 0, 0, 46);
  top.addColorStop(0, 'rgba(20,8,4,0.5)');
  top.addColorStop(1, 'rgba(20,8,4,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, 46);
  return canvas;
}

function screw(ctx: Ctx, x: number, y: number) {
  ctx.fillStyle = 'rgba(60,30,12,0.5)';
  dot(ctx, x, y + 1, 4.4);
  ctx.fillStyle = '#8d8478';
  dot(ctx, x, y, 3.6);
  ctx.strokeStyle = '#3b342e';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(x - 2, y - 2);
  ctx.lineTo(x + 2, y + 2);
  ctx.moveTo(x + 2, y - 2);
  ctx.lineTo(x - 2, y + 2);
  ctx.stroke();
}

function dot(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export interface NailState {
  trace: Trace;
  /** 釘到第幾根，小數是線正拉過去 */
  at: number;
  /** 最後一根釘子剛敲下去的彈跳，0～1 */
  knock: number;
  /** 大的是小的幾倍重，畫小示意圖用 */
  ratio: number;
  /** 寫出來的次數。撞不完的時候會比釘子多，一直往上跳 */
  count: number;
  /** 永遠撞不完，而且釘子已經釘到擠成一點了 */
  endless: boolean;
  /** 減少動態：數字不能跳，就不寫數字 */
  still: boolean;
  digits: string;
  gothic: string;
}

export function drawNails(ctx: Ctx, l: NailLayout, s: NailState) {
  const { cx, cy, r } = l;
  const { points, hits } = s.trace;
  const px = (i: number) => cx + points[i].x * r;
  // 往上是小的往右（離開牆），畫布的 y 朝下所以反過來
  const py = (i: number) => cy - points[i].y * r;
  const done = Math.min(Math.floor(s.at), points.length - 1);
  const nail = Math.max(1.5, Math.min(5.5, (r * 2 * Math.PI) / Math.max(hits, 1) / 3));

  // 木工鉛筆畫的十字和圓
  ctx.strokeStyle = 'rgba(44,38,40,0.5)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 1.12, cy);
  ctx.lineTo(cx + r * 1.12, cy);
  ctx.moveTo(cx, cy - r * 1.1);
  ctx.lineTo(cx, cy + r * 1.1);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(44,38,40,0.72)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(44,38,40,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx + 1.5, cy - 1, r + 1.6, 0.4, Math.PI * 1.7);
  ctx.stroke();

  // 座標的意思寫在圓外面，線才不會壓到字；左右兩邊直著寫
  ctx.fillStyle = INK;
  const label = Math.max(13, r * 0.054);
  ctx.font = `${label}px ${s.gothic}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('小的往右 ↑', cx, cy - r - label * 1.3);
  ctx.fillText('小的往左 ↓', cx, cy + r + label * 1.3);
  for (const [text, side] of [['大的往左', -1], ['大的往右', 1]] as const) {
    [...text].forEach((ch, i) => ctx.fillText(ch, cx + side * (r + label * 1.2), cy + (i - 1.5) * label * 1.16));
  }
  ctx.textAlign = 'left';

  // 棉線：先影子再線
  const upTo = Math.min(s.at, points.length - 1);
  const string = (dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(px(0) + dx, py(0) + dy);
    for (let i = 1; i <= done; i++) ctx.lineTo(px(i) + dx, py(i) + dy);
    const part = upTo - done;
    if (part > 0) ctx.lineTo(px(done) + (px(done + 1) - px(done)) * part + dx, py(done) + (py(done + 1) - py(done)) * part + dy);
    ctx.stroke();
  };
  const thread = hits > 200 ? 0.8 : hits > 60 ? 1.2 : 2.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(60,26,10,0.26)';
  ctx.lineWidth = thread * 1.2;
  string(-thread * 1.6, thread * 2);
  ctx.strokeStyle = THREAD;
  ctx.lineWidth = thread;
  string(0, 0);

  // 相鄰兩根釘子之間的弧，永遠一樣長：剛釘好的那一段描紅
  if (done > 0 && Math.hypot(points[done].x, points[done].y) > 0.999) {
    const a = Math.atan2(-points[done].y, points[done].x);
    const before = done > 1 ? points[done - 2] : points[0];
    const b = Math.atan2(-before.y, before.x);
    ctx.strokeStyle = '#ffd84a';
    ctx.lineWidth = Math.max(4, nail * 1.8);
    ctx.lineCap = 'round';
    ctx.beginPath();
    let sweep = a - b;
    if (sweep > Math.PI) sweep -= Math.PI * 2;
    if (sweep < -Math.PI) sweep += Math.PI * 2;
    ctx.arc(cx, cy, r, b, b + sweep, sweep < 0);
    ctx.stroke();
    ctx.lineCap = 'butt';
  }

  for (let i = 0; i <= done; i++) {
    const x = px(i);
    const y = py(i);
    const size = i === done ? nail * (1 + s.knock * 0.9) : nail;
    ctx.fillStyle = 'rgba(48,22,8,0.42)';
    dot(ctx, x - size * 0.7, y + size * 0.8, size * 0.95);
    ctx.fillStyle = '#55595e';
    dot(ctx, x, y, size);
    ctx.fillStyle = '#d9dee0';
    dot(ctx, x + size * 0.2, y - size * 0.24, size * 0.56);
  }

  ctx.textBaseline = 'alphabetic';
  // 被摩擦力停住的，最後兩塊都不動了
  const stopped = s.trace.end === 'rest' && s.at >= hits;
  drawPair(ctx, l, s, stopped ? { x: 0, y: 0 } : points[done]);
}

/** 圓下面：左邊是現在兩塊各往哪邊、多快，右邊是撞了幾下 */
function drawPair(ctx: Ctx, l: NailLayout, s: NailState, p: { x: number; y: number }) {
  const { cx, cy, r } = l;
  const y = cy + r * 1.62;
  const unit = r * 0.13;
  const left = cx - r;
  const right = cx + r * 0.16;
  ctx.fillStyle = 'rgba(44,38,40,0.8)';
  ctx.fillRect(left, y, right - left, 3);
  ctx.fillRect(left, y - unit * 2.4, 6, unit * 2.4);
  const small = left + r * 0.3;
  const big = left + r * 0.7;
  const bigSize = unit * (s.ratio > 1000 ? 2 : s.ratio > 1 ? 1.5 : 1);
  ctx.fillStyle = '#7d868c';
  ctx.fillRect(small, y - unit, unit, unit);
  ctx.fillStyle = '#93402b';
  ctx.fillRect(big, y - bigSize, bigSize, bigSize);
  arrow(ctx, small + unit / 2, y - unit * 1.5, p.y * r * 0.26);
  arrow(ctx, big + bigSize / 2, y - bigSize - unit * 0.5, p.x * r * 0.3);

  // 右邊留給次數：從示意圖的地面線右邊一點，到圓的右緣
  const edge = cx + r;
  const room = edge - right - r * 0.08;
  const word = r * 0.17;
  ctx.textAlign = 'right';
  ctx.fillStyle = INK;
  if (s.endless && s.still) {
    ctx.font = `${r * 0.24}px ${s.gothic}`;
    ctx.fillText('撞不完', edge, y + 3);
  } else {
    if (s.endless) {
      ctx.fillStyle = '#a51d10';
      ctx.font = `${word}px ${s.gothic}`;
      ctx.fillText('還在撞', edge, y - r * 0.36);
      ctx.fillStyle = INK;
    }
    ctx.font = `${word}px ${s.gothic}`;
    ctx.fillText('下', edge, y + 3);
    // 先用最大的字量寬度，放不下就縮；用一樣多個 0 量，數字在跳的時候大小才不會跟著抖
    const wide = room - word * 1.2;
    const most = r * 0.46;
    ctx.font = `${most}px ${s.digits}`;
    const size = Math.min(most, (most * wide) / ctx.measureText('0'.repeat(String(s.count).length)).width);
    ctx.font = `${size}px ${s.digits}`;
    ctx.fillText(String(s.count), edge - word * 1.2, y + 3);
  }
  ctx.textAlign = 'left';
}

function arrow(ctx: Ctx, x: number, y: number, length: number) {
  const way = Math.sign(length);
  if (Math.abs(length) < 2) {
    ctx.fillStyle = INK;
    dot(ctx, x, y, 2.5);
    return;
  }
  ctx.strokeStyle = ctx.fillStyle = INK;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + length, y);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + length + way * 6, y);
  ctx.lineTo(x + length - way * 2, y - 5);
  ctx.lineTo(x + length - way * 2, y + 5);
  ctx.fill();
}
