/**
 * 坐在亭子裡示範的人。整個用畫的，不用任何人的照片。
 * 笑點只有一個：被退件的每一張都很開心，過關的那張永遠是證件照臉。
 * 純函式：同一個姿勢永遠畫出同一張圖，所以可以當成一張照片丟進後面的流程。
 */
import type { Head } from './fit';

export interface Pose {
  /** 離鏡頭多近，1 是剛好 */
  near: number;
  /** 左右、上下移動，單位是一個頭長 */
  dx: number;
  dy: number;
  /** 往右歪，弧度 */
  tilt: number;
  /** 眼睛看哪裡 -1..1 */
  lookX: number;
  lookY: number;
  /** 眼皮：0 睜大、0.5 證件照臉、1 閉上 */
  lid: number;
  /** 嘴巴：0 閉著，1 張開大笑 */
  grin: number;
  /** 舌頭伸多長 0..1 */
  tongue: number;
  /** 眉毛抬多高 */
  brow: number;
  /** 比耶的手舉多高 0..1 */
  peace: number;
  /** 墨鏡：0 沒戴，1 戴好 */
  shades: number;
  /** 頭上翹起來的那撮毛往哪邊倒，弧度 */
  tuft: number;
}

export const STILL: Pose = { near: 1, dx: 0, dy: 0, tilt: 0, lookX: 0, lookY: 0, lid: 0.46, grin: 0, tongue: 0, brow: 0, peace: 0, shades: 0, tuft: 0 };
export const SITTER = { w: 1200, h: 1440 };
/** 剛好的時候，頭有多長 */
const HEAD = 560;
const HOME = { x: 600, y: 560 };

export function sitterHead(p: Pose): Head {
  return { x: HOME.x + p.dx * HEAD, y: HOME.y + p.dy * HEAD, length: HEAD * p.near, tilt: p.tilt };
}

const INK = '#1c1a2b';
const SKIN = '#f2bf95';
const SKIN_DARK = '#dc9a6c';
const HAIR = '#1f1c2c';
const HAIR_LIGHT = '#4a4463';
const SUIT = '#33374f';
const SUIT_DARK = '#23263a';

type Ctx = CanvasRenderingContext2D;
/** 座標以頭的中心為原點，頭長 100：頭頂 -50、下巴 50 */
const shape = (g: Ctx, d: string, fill: string) => {
  g.fillStyle = fill;
  g.fill(new Path2D(d));
};
const line = (g: Ctx, d: string, stroke: string, width: number) => {
  g.strokeStyle = stroke;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.stroke(new Path2D(d));
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function drawSitter(g: Ctx, pose: Pose): void {
  const { w, h } = SITTER;
  const head = sitterHead(pose);
  const wall = g.createRadialGradient(w / 2, h * 0.36, 60, w / 2, h * 0.42, w * 0.9);
  wall.addColorStop(0, '#fcfcfb');
  wall.addColorStop(1, '#e2e4e6');
  g.fillStyle = wall;
  g.fillRect(0, 0, w, h);

  g.save();
  g.translate(head.x, head.y);
  g.scale(head.length / 100, head.length / 100);

  /* 身體：跟著頭移動，但只歪三成。脖子很短，領帶勒到最緊 */
  g.save();
  g.translate(0, 50);
  g.rotate(pose.tilt * 0.3);
  shape(g, 'M-110 190C-112 70-100 34-66 24C-46 18-30 14-18 4H18C30 14 48 19 68 27C102 40 112 74 110 190Z', SUIT);
  shape(g, 'M-110 190C-112 70-100 34-66 24C-82 50-88 96-86 190ZM110 190C112 74 102 40 68 27C84 54 88 98 86 190Z', SUIT_DARK);
  shape(g, 'M-22 2 0 92 22 2Z', '#fff');
  shape(g, 'M-19-16H19V6L0 16-19 6Z', SKIN_DARK);
  shape(g, 'M-20-4-27 9-9 25 0 11ZM20-4 27 9 9 25 0 11Z', '#fff');
  line(g, 'M-26.5 9-9 25 0 11 9 25 26.5 9', '#bfc5cf', 1.1);
  shape(g, 'M-6.5 12Q0 8 6.5 12L4.6 23H-4.6Z', '#ffc61a');
  shape(g, 'M-4.6 23H4.6L10 78 0 92-10 78Z', '#ffc61a');
  shape(g, 'M-4.6 23H4.6L4.2 27H-4.2ZM4.6 23 10 78 0 92 2 34Z', '#dfa200');
  shape(g, 'M-26 6-40 22-32 34-38 44 0 140-9 92ZM26 6 40 22 32 34 38 44 0 140 9 92Z', SUIT);
  line(g, 'M-26 6-40 22-32 34-38 44 0 140M26 6 40 22 32 34 38 44 0 140', SUIT_DARK, 1.8);
  g.restore();

  g.save();
  g.rotate(pose.tilt);
  drawHead(g, pose);
  g.restore();
  if (pose.peace > 0.02) drawPeace(g, pose.peace);
  g.restore();
}

function drawHead(g: Ctx, p: Pose): void {
  const look = { x: p.lookX * 3, y: p.lookY * 1.8 };
  const joy = Math.max(p.grin, p.tongue);
  /* 耳朵：很大，而且一定會露出來 */
  for (const s of [-1, 1]) {
    g.save();
    g.scale(s, 1);
    shape(g, 'M30-8C36-17 47-13 46-1C45 11 40 20 31 17Z', s > 0 ? '#e8ac80' : SKIN);
    line(g, 'M36-6C41-8 41 1 37 7', SKIN_DARK, 2);
    g.restore();
  }
  /* 臉 */
  const face = new Path2D('M-34-14C-34-36-20-46 0-46S34-36 34-14C34 4 35 19 30 31C24 44 12 50 0 50S-24 44-30 31C-35 19-34 4-34-14Z');
  g.fillStyle = SKIN;
  g.fill(face);
  g.save();
  g.clip(face);
  shape(g, 'M40-40V60H-6C16 48 26 34 25 6C25-8 30-18 40-40Z', '#e8ac80');
  // 刮不乾淨的鬍子
  shape(g, 'M-40 22C-22 30-16 24 0 24S22 30 40 22V60H-40Z', 'rgba(58,60,96,.13)');
  g.restore();

  /* 眼睛 */
  const lid = Math.min(1, Math.max(0, p.lid * (1 - joy * 0.6)));
  for (const s of [-1, 1]) {
    const x = s * 14.6;
    const y = -2;
    const [rx, ry] = [8.4, 7.2];
    if (lid < 0.93) {
      g.save();
      g.beginPath();
      g.ellipse(x, y, rx, ry, 0, 0, 7);
      g.fillStyle = '#fff';
      g.fill();
      g.clip();
      g.fillStyle = INK;
      g.beginPath();
      g.arc(x + look.x, y + 0.9 + look.y, 4.1, 0, 7);
      g.fill();
      const edge = y - ry + lid * ry * 2;
      g.fillStyle = SKIN_DARK;
      g.fillRect(x - rx, y - ry - 1, rx * 2, edge - y + ry + 1);
      g.fillStyle = INK;
      g.fillRect(x - rx, edge - 1, rx * 2, 2.1);
      g.restore();
    } else line(g, `M${x - 7} ${y + 3}C${x - 3} ${y + 5.6} ${x + 3} ${y + 5.6} ${x + 7} ${y + 3}`, INK, 2.2);
    // 眼袋
    line(g, `M${x - 6} ${y + 10}C${x - 2} ${y + 12.4} ${x + 3} ${y + 12.2} ${x + 6.5} ${y + 9.6}`, SKIN_DARK, 1.5);
    const lift = p.brow * 6 + (s > 0 ? 1.8 : 0);
    g.save();
    g.translate(x, -15.5 - lift);
    g.scale(s, 1);
    g.rotate(mix(0.05, -0.14, Math.min(1, p.brow + joy * 0.5)));
    shape(g, 'M-9-1.8C-4-3.6 5-3.4 10.5 1.4C5 .8-3 1.6-9 2.8Z', HAIR);
    g.restore();
  }

  /* 鼻子 */
  shape(g, 'M-3.4-2C-3.4 7-10 13-9.4 18.4C-9 22.6-3.6 22.4 0 22.4S9.4 22.4 9.6 17.8C9.8 12 3.6 7 3.4-2Z', '#e9a97b');
  shape(g, 'M3.4-2C3.6 7 9.8 12 9.6 17.8C9.4 22.4 3.6 22.4 0 22.4C5 20 5 14 2.4 8Z', SKIN_DARK);
  line(g, 'M-6 20.4C-4.6 19.2-3 19.4-2.2 20.8M2.2 20.8C3.2 19.4 4.8 19.2 6 20.4', '#a75f3f', 1.5);

  /* 嘴巴 */
  const m = Math.max(p.grin, p.tongue * 0.55);
  if (m > 0.06) {
    const half = 9 + 9 * p.grin;
    const drop = 4 + 11 * m;
    const mouth = new Path2D(`M${-half} 29C${-half * 0.5} ${30.5 - p.grin * 1.5} ${half * 0.5} ${30.5 - p.grin * 1.5} ${half} 29C${half * 0.85} ${29 + drop * 1.2} ${-half * 0.85} ${29 + drop * 1.2} ${-half} 29Z`);
    g.fillStyle = '#5c1826';
    g.fill(mouth);
    g.save();
    g.clip(mouth);
    shape(g, `M${-half} 26H${half}V${29 + drop * 0.34}H${-half}Z`, '#fff');
    // 少一顆門牙的縫
    line(g, `M0 27V${29 + drop * 0.34}`, '#cfd3da', 0.8);
    if (p.tongue < 0.1) shape(g, `M-9 ${31 + drop * 0.85}C-6 ${27 + drop * 0.7} 6 ${27 + drop * 0.7} 9 ${31 + drop * 0.85}V60H-9Z`, '#e2596c');
    g.restore();
    if (p.tongue >= 0.1) {
      const t = 32 + 17 * p.tongue;
      shape(g, `M-7 31.5H7V${t - 7}C7 ${t + 2}-7 ${t + 2}-7 ${t - 7}Z`, '#ea6d7f');
      line(g, `M0 33V${t - 8}`, '#c44a5e', 1.3);
    }
  } else {
    line(g, 'M-10.5 32.4C-4 31.2 4 31.4 10.5 33.2', '#8d4636', 2.5);
    line(g, 'M-4 38.4C-1.5 39.2 2 39.2 4.4 38.6', SKIN_DARK, 1.7);
  }

  /* 頭髮：為了拍照沾水梳過，一條一條的 */
  shape(g, 'M-36-1C-41-22-38-41-22-46.5C-8-51 17-51 28-44.5C40-37 40-20 36-1C34.6-9 33.6-15 31.6-20.5C17-20-1-23-14-31.5C-22-28-32-21-36-1Z', HAIR);
  line(g, 'M-12.5-34C-3-42.5 12-45.6 24-42M-9-31C2-37.6 17-39.6 30-33.6M-2-28.4C9-32 22-32.4 33-26.4M-17-34.6C-24-32-30-27-33.6-19', HAIR_LIGHT, 1.3);
  /* 壓不下去的那撮 */
  g.save();
  g.translate(9, -47);
  g.rotate(p.tuft);
  shape(g, 'M-5 3C-5-3-3-8 5-12C3-8 4-6 9-7C6-3 5 0 5.4 4Z', HAIR);
  g.restore();

  if (p.shades > 0.02) {
    g.save();
    g.translate(0, -40 * (1 - p.shades) - 1);
    g.rotate(-0.12 * (1 - p.shades));
    shape(g, 'M-28-8H-3C-2 7-6 14-15 14S-29 7-28-8ZM28-8H3C2 7 6 14 15 14S29 7 28-8Z', INK);
    shape(g, 'M-4-8H4V-3.6C2-5-2-5-4-3.6ZM-28-8-38-5V-1.6L-27-3ZM28-8 38-5V-1.6L27-3Z', INK);
    line(g, 'M-22-3-17 8M9-3 13 6', 'rgba(255,255,255,.4)', 2.6);
    g.restore();
  }
}

function drawPeace(g: Ctx, up: number): void {
  g.save();
  g.translate(37, mix(130, 46, up));
  g.rotate(0.16);
  shape(g, 'M-15 30H15L20 90H-20Z', SUIT_DARK);
  shape(g, 'M-14 22H14V33H-14Z', '#fff');
  line(g, 'M-6 0-13-31M5 0 12-32', SKIN_DARK, 13.4);
  line(g, 'M-6 0-13-31M5 0 12-32', SKIN, 10.6);
  shape(g, 'M-15-2C-15-10 14-10 15-2C16 12 12 25 8 26H-9C-13 24-16 10-15-2Z', SKIN);
  line(g, 'M-13 4C-6 9 2 9 9 4M-1 9C3 12 8 12 13 8', SKIN_DARK, 1.7);
  g.restore();
}
