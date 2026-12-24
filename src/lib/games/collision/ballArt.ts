/** 第三站的畫法：花紋鋼板和四種材質的球。光一樣從右上方來 */
import { createRng } from '../../kit/rng';
import type { Ball, Material } from './BallsCore';

type Ctx = CanvasRenderingContext2D;

function sheet(w: number, h: number, dpr: number): [HTMLCanvasElement, Ctx] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(w * dpr);
  canvas.height = Math.ceil(h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  return [canvas, ctx];
}

/** 花紋鋼板：一顆顆斜的凸點，左斜右斜交錯 */
export function paintPlate(w: number, h: number, dpr: number): HTMLCanvasElement {
  const rng = createRng(11);
  const [canvas, ctx] = sheet(w, h, dpr);
  const base = ctx.createLinearGradient(w, 0, 0, h);
  base.addColorStop(0, '#5a666d');
  base.addColorStop(0.5, '#434d54');
  base.addColorStop(1, '#2f373d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const x = rng.next() * w;
    const y = rng.next() * h;
    const r = 60 + rng.next() * 180;
    const tint = rng.pick(['150,96,58', '200,214,220', '12,16,20']);
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `rgba(${tint},0.10)`);
    glow.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const pitch = 34;
  for (let row = 0; row * pitch < h + pitch; row++) {
    for (let col = 0; col * pitch < w + pitch; col++) {
      const wear = rng.next();
      ctx.save();
      ctx.translate(col * pitch + 8, row * pitch + 8);
      ctx.rotate((row + col) % 2 ? Math.PI / 4 : -Math.PI / 4);
      lozenge(ctx, -1, 1.6, 'rgba(8,12,16,0.5)');
      lozenge(ctx, 0, 0, `rgba(122,136,144,${0.5 + wear * 0.3})`);
      lozenge(ctx, 0.5, -0.8, `rgba(214,226,230,${0.1 + wear * 0.32})`, 0.6);
      ctx.restore();
    }
  }
  for (let i = 0; i < 46; i++) {
    ctx.strokeStyle = `rgba(226,234,236,${rng.next() * 0.16})`;
    ctx.lineWidth = 0.8;
    const x = rng.next() * w;
    const y = rng.next() * h;
    const angle = rng.next() * Math.PI;
    const length = 30 + rng.next() * 160;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  return canvas;
}

function lozenge(ctx: Ctx, dx: number, dy: number, color: string, scale = 1) {
  const a = 11.5 * scale;
  const b = 3.5 * scale;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(dx - a, dy);
  ctx.quadraticCurveTo(dx, dy - b * 2, dx + a, dy);
  ctx.quadraticCurveTo(dx, dy + b * 2, dx - a, dy);
  ctx.fill();
}

const sprites = new Map<string, HTMLCanvasElement>();
let spriteDpr = 0;

/** 同材質同大小只畫一次 */
function sprite(material: Material, r: number, dpr: number): HTMLCanvasElement {
  if (dpr !== spriteDpr) sprites.clear();
  spriteDpr = dpr;
  const key = `${material}${r.toFixed(1)}`;
  let made = sprites.get(key);
  if (!made) {
    if (sprites.size > 160) sprites.clear();
    made = paintBall(material, r, dpr);
    sprites.set(key, made);
  }
  return made;
}

export function paintBall(material: Material, r: number, dpr: number): HTMLCanvasElement {
  const rng = createRng(Math.round(r * 10) + material.length * 1000);
  const [canvas, ctx] = sheet(r * 2 + 2, r * 2 + 2, dpr);
  ctx.translate(r + 1, r + 1);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  const lit = (stops: [number, string][], x = 0.38, y = -0.42) => {
    const shade = ctx.createRadialGradient(r * x, r * y, r * 0.04, r * 0.1, -r * 0.1, r * 1.18);
    for (const [at, color] of stops) shade.addColorStop(at, color);
    ctx.fillStyle = shade;
    ctx.fillRect(-r, -r, r * 2, r * 2);
  };
  if (material === 'steel') {
    // 磨亮的鋼珠會映出天空、地平線和暗的地面
    const mirror = ctx.createLinearGradient(-r * 0.3, -r, r * 0.3, r);
    mirror.addColorStop(0, '#f7fbfb');
    mirror.addColorStop(0.36, '#aebabf');
    mirror.addColorStop(0.5, '#6d7a80');
    mirror.addColorStop(0.56, '#2b3338');
    mirror.addColorStop(0.78, '#5b676d');
    mirror.addColorStop(1, '#a9b5b9');
    ctx.fillStyle = mirror;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    lit([[0, 'rgba(255,255,255,0.75)'], [0.3, 'rgba(255,255,255,0)'], [0.8, 'rgba(10,16,20,0.12)'], [1, 'rgba(10,16,20,0.62)']]);
    glint(ctx, r, 0.95);
  } else if (material === 'lead') {
    lit([[0, '#8a8c96'], [0.25, '#5f616c'], [0.7, '#36373f'], [1, '#17171c']]);
    for (let i = 0; i < r * 2.2; i++) {
      ctx.fillStyle = `rgba(${rng.next() < 0.5 ? '210,214,226' : '10,10,14'},${rng.next() * 0.16})`;
      dot(ctx, (rng.next() - 0.5) * 2 * r, (rng.next() - 0.5) * 2 * r, 0.6 + rng.next() * r * 0.09);
    }
    glint(ctx, r, 0.25);
  } else if (material === 'wood') {
    ctx.fillStyle = '#c98f4e';
    ctx.fillRect(-r, -r, r * 2, r * 2);
    for (let k = 1; k < 9; k++) {
      ctx.strokeStyle = `rgba(104,58,20,${0.2 + rng.next() * 0.3})`;
      ctx.lineWidth = r * (0.03 + rng.next() * 0.05);
      ctx.beginPath();
      ctx.ellipse(-r * 0.35, r * 0.2, k * r * 0.17, k * r * 0.26, 0.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    lit([[0, 'rgba(255,240,206,0.75)'], [0.3, 'rgba(255,236,196,0.1)'], [0.7, 'rgba(66,30,8,0.2)'], [1, 'rgba(46,18,4,0.72)']]);
  } else {
    lit([[0, '#ffffff'], [0.5, '#f3f2ec'], [0.85, '#cfcdc6'], [1, '#97958f']]);
    // 保麗龍是一粒一粒擠在一起的
    ctx.strokeStyle = 'rgba(120,118,110,0.28)';
    ctx.lineWidth = 0.8;
    const cell = Math.max(5, r * 0.17);
    for (let y = -r; y < r + cell; y += cell * 0.86) {
      for (let x = -r + (Math.round(y / cell) % 2 ? cell / 2 : 0); x < r + cell; x += cell) {
        ctx.beginPath();
        ctx.arc(x + (rng.next() - 0.5) * cell * 0.3, y + (rng.next() - 0.5) * cell * 0.3, cell * 0.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  return canvas;
}

function glint(ctx: Ctx, r: number, alpha: number) {
  ctx.save();
  ctx.translate(r * 0.38, -r * 0.45);
  ctx.rotate(0.7);
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.2, r * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function dot(ctx: Ctx, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function drawBall(ctx: Ctx, ball: Pick<Ball, 'x' | 'y' | 'r' | 'material'>, dpr: number, lift = 0) {
  const { x, y, r, material } = ball;
  const away = r * 0.34 + lift;
  const shade = ctx.createRadialGradient(x - away, y + away, r * 0.55, x - away, y + away, r * 1.18);
  shade.addColorStop(0, 'rgba(6,9,12,0.62)');
  shade.addColorStop(1, 'rgba(6,9,12,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(x - away - r * 1.2, y + away - r * 1.2, r * 2.4, r * 2.4);
  ctx.drawImage(sprite(material, r, dpr), x - r - 1, y - r - 1 - lift * 0.4, r * 2 + 2, r * 2 + 2);
}

/* ---------------- 火花 ---------------- */

export interface Spark {
  x: number;
  y: number;
  size: number;
  /** 還會亮幾秒 */
  left: number;
}

const SPARK_LIFE = 0.12;
const MAX_SPARKS = 12;
/** 火花最大半徑 18，隔這麼遠就不會連成一條 */
const SPARK_GAP = 28;

/** 火花是加亮疊上去的。球擠在一起時一步能撞上百下，同一個地方只亮一個，不然會疊成一條白光把球蓋掉 */
export function spark(sparks: Spark[], x: number, y: number, size: number) {
  if (sparks.length >= MAX_SPARKS || sparks.some((s) => Math.hypot(s.x - x, s.y - y) < SPARK_GAP)) return;
  sparks.push({ x, y, size, left: SPARK_LIFE });
}

export function drawSparks(ctx: Ctx, sparks: Spark[]) {
  ctx.globalCompositeOperation = 'lighter';
  for (const { x, y, size, left } of sparks) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, size);
    glow.addColorStop(0, `rgba(255,232,170,${(0.9 * left) / SPARK_LIFE})`);
    glow.addColorStop(1, 'rgba(255,180,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - size, y - size, size * 2, size * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
}
