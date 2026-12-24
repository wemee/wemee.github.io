/** 樹人：這個模組裡每一棵決策樹都是一個角色。只畫圖，不管牠在做什麼。 */
import { INK, mix } from '../colors';
import type { Ctx } from '../plot';

export const BARK = '#a8764f';
const FACE = '#0a2f38';

export type Mood = 'calm' | 'happy' | 'worry' | 'wow' | 'sleep';
export interface Folk {
  /** 腳底中點 */
  x: number;
  y: number;
  /** 身高 px */
  h: number;
  /** 樹冠的顏色 */
  color?: string;
  /** 樹冠長相：0 圓、1 尖、2 雲、3 高 */
  kind?: number;
  mood?: Mood;
  /** 手舉多高 0～1；both 是兩隻手都舉 */
  up?: number;
  both?: boolean;
  /** 走路的相位（弧度），不走就不給 */
  stride?: number;
  /** 面向：1 右、-1 左、0 正面 */
  look?: number;
  lean?: number;
  /** 上下壓扁 0～1，落地用 */
  squash?: number;
  /** 描邊，擠在一起時前後才分得開 */
  edge?: string | null;
}

/** 樹冠外形，座標是身高 100、腳底在 (0, 0) */
function crown(ctx: Ctx, kind: number) {
  ctx.beginPath();
  if (kind === 1) {
    ctx.moveTo(-8, -92);
    ctx.quadraticCurveTo(0, -106, 8, -92);
    ctx.lineTo(32, -46);
    ctx.quadraticCurveTo(36, -34, 24, -34);
    ctx.lineTo(-24, -34);
    ctx.quadraticCurveTo(-36, -34, -32, -46);
  } else if (kind === 2) {
    ctx.arc(-15, -53, 19, 0.35 * Math.PI, 1.35 * Math.PI);
    ctx.arc(0, -76, 21, 1.02 * Math.PI, 1.98 * Math.PI);
    ctx.arc(15, -53, 19, 1.65 * Math.PI, 0.65 * Math.PI);
  } else if (kind === 3) {
    ctx.ellipse(0, -66, 25, 34, 0, 0, Math.PI * 2);
  } else {
    ctx.arc(0, -63, 31, 0, Math.PI * 2);
  }
  ctx.closePath();
}

function face(ctx: Ctx, mood: Mood, look: number, kind: number) {
  const y = kind === 1 ? -54 : -60;
  const dx = look * 7;
  ctx.fillStyle = ctx.strokeStyle = FACE;
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (mood === 'sleep') {
    for (const s of [-1, 1]) {
      ctx.moveTo(dx + s * 10 - 4.5, y);
      ctx.quadraticCurveTo(dx + s * 10, y + 4, dx + s * 10 + 4.5, y);
    }
    ctx.stroke();
  } else {
    const r = mood === 'wow' ? 4.6 : 3.8;
    for (const s of [-1, 1]) {
      ctx.moveTo(dx + s * 10 + r, y);
      ctx.arc(dx + s * 10, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
  ctx.beginPath();
  if (mood === 'wow') {
    ctx.ellipse(dx, y + 13, 4, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'worry') {
    ctx.arc(dx, y + 17, 6.5, 1.2 * Math.PI, 1.8 * Math.PI);
    ctx.stroke();
  } else {
    const r = mood === 'happy' ? 8 : 6;
    ctx.arc(dx, y + (mood === 'happy' ? 6 : 7), r, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();
  }
}

export function folk(ctx: Ctx, o: Folk) {
  const { x, y, h, color = INK.green, kind = 0, mood = 'calm', up = 0, both = false, stride, look = 0, lean = 0, squash = 0, edge = null } = o;
  if (h < 1) return;
  const u = h / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(lean);
  ctx.scale(u * (1 + squash * 0.35), u * (1 - squash * 0.4));

  // 小到看不清楚就只留樹冠和樹幹，兩百個一起畫也不卡
  const tiny = h < 26;
  const swing = stride === undefined ? 0 : Math.sin(stride);
  const bob = stride === undefined ? 0 : Math.abs(Math.cos(stride)) * 4;

  ctx.lineCap = 'round';
  ctx.strokeStyle = BARK;
  if (!tiny) {
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (const s of [-1, 1]) {
      const foot = s * 7 + swing * s * 11;
      ctx.moveTo(s * 5, -18 - bob);
      ctx.lineTo(foot, -3 - Math.max(0, swing * s) * 5);
      ctx.lineTo(foot + 5 * (look || s), -3 - Math.max(0, swing * s) * 5);
    }
    ctx.stroke();
  }
  ctx.translate(0, -bob);
  if (!tiny) {
    // 手：平常垂著，舉起來會超過樹冠
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    for (const s of [-1, 1]) {
      const k = s === 1 || both ? up : 0;
      const sway = s * swing * 5;
      ctx.moveTo(s * 9, -30);
      ctx.quadraticCurveTo(s * (30 + 4 * k), -26 - 14 * k, s * (31 + 9 * k) + sway, -14 - 72 * k);
    }
    ctx.stroke();
  }
  ctx.fillStyle = BARK;
  ctx.beginPath();
  if (tiny) ctx.rect(-7, -40, 14, 40);
  else {
    ctx.moveTo(-9, -42);
    ctx.lineTo(9, -42);
    ctx.lineTo(10, -15);
    ctx.quadraticCurveTo(0, -11, -10, -15);
  }
  ctx.fill();

  crown(ctx, kind);
  ctx.fillStyle = color;
  ctx.fill();
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = Math.max(4, 1.2 / u);
    ctx.stroke();
  }
  if (!tiny) {
    // 樹冠下緣暗一點，再放一片亮的，才不會像一顆球
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#001c24';
    ctx.beginPath();
    ctx.ellipse(-4, -26, 44, 17, 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.ellipse(-13, kind === 1 ? -70 : -82, 8, 4, -0.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  if (h >= 22) face(ctx, mood, look, kind);
  ctx.restore();
}

/** 一群樹人每個綠都差一點，才像一片林子。k 是第幾個 */
export const leafGreen = (k: number): string => mix(INK.green, ['#c9cf4a', '#6fae4a', '#8f9d1c', '#4fa36a'][k % 4], ((k * 37) % 100) / 160);

/** 資料：一顆一顆的橡實。小的時候就是一個點 */
export function acorn(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
