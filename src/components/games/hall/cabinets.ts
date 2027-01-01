/**
 * 每台機器長什麼樣子。一種外形一個函式，名字就是 machines.ts 裡的 `shape`。
 * 座標：公尺、y 向上、正面朝 +z；機台前緣大約在 z = 0.4，背面靠牆在 z = -0.45。
 * 標題一律用傳進來的 title（來自 works.ts），不要寫死。
 */
import { CylinderGeometry, PlaneGeometry, RepeatWrapping, type Texture } from 'three';
import { dice, letters, Model, paint, puff, type Pen } from './parts';

export interface Brief { title: string; color: string }
type Build = (m: Model, b: Brief) => void;
type Spot = [number, number];

/** 招牌用字。要加字體，index.astro 的 FONTS 也要加（Google Fonts 只下載標題用到的字）。 */
export const FONT = {
  block: '"Dela Gothic One"',
  brush: '"Yuji Boku"',
  serif: '"Noto Serif TC"',
  kai: '"LXGW WenKai TC"',
  hand: '"Iansui"',
  round: '"Chiron GoRound TC"',
  sans: '"Noto Sans TC"',
};

const INK = '#17151f';
const MM = 0.004;

/** 輪廓上的一段斜面：給兩端 [z, y]（下、上），算出貼圖要放哪、轉幾度 */
function slope(a: Spot, b: Spot, off = MM) {
  const dz = b[0] - a[0], dy = b[1] - a[1];
  const h = Math.hypot(dz, dy), rx = Math.atan2(dz, dy);
  return { h, rx, y: (a[1] + b[1]) / 2 - Math.sin(rx) * off, z: (a[0] + b[0]) / 2 + Math.cos(rx) * off };
}

function screw(m: Model, x: number, y: number, z: number, color = '#8b8f97') {
  m.add(new CylinderGeometry(0.009, 0.009, 0.006, 8), color, { gloss: 0.8, rx: Math.PI / 2 }, x, y, z);
}

/** 投幣口：兩個會發紅光的退幣鈕 */
function coins(m: Model, y: number, z: number, x = 0) {
  m.box(0.3, 0.24, 0.02, x, y, z, '#1d1d22', { gloss: 0.6 });
  for (const side of [-1, 1]) {
    m.box(0.055, 0.075, 0.016, x + side * 0.068, y + 0.125, z + 0.012, '#d7281a', { gloss: 0.7, glow: 1.5 });
    m.box(0.07, 0.07, 0.01, x + side * 0.068, y + 0.03, z + 0.008, '#0b0b0d', { gloss: 0.3 });
    m.box(0.008, 0.034, 0.014, x + side * 0.068, y + 0.147, z + 0.016, '#ffd9c8', { glow: 1.2 });
  }
}

function button(m: Model, x: number, y: number, z: number, color: string, r = 0.022, tilt = 0, glow = 0.35) {
  m.add(new CylinderGeometry(r * 1.35, r * 1.35, 0.008, 18), '#0e0d12', { gloss: 0.6, rx: tilt }, x, y + 0.004, z);
  m.add(new CylinderGeometry(r, r, 0.02, 18), color, { gloss: 0.85, glow, rx: tilt }, x, y + 0.013, z);
}

function joystick(m: Model, x: number, y: number, z: number, color: string) {
  m.cyl(0.04, 0.045, 0.01, x, y, z, '#101014', { gloss: 0.6 });
  m.cyl(0.008, 0.01, 0.085, x, y, z, '#b9bcc4', { gloss: 0.9 }, 8);
  m.ball(0.026, x, y + 0.1, z, color, { gloss: 0.95, glow: 0.15 });
}

function bulbs(m: Model, points: [number, number, number][], color = '#ffd36b', r = 0.013, glow = 3) {
  for (const [x, y, z] of points) m.ball(r, x, y, z, color, { glow, gloss: 0.6 }, [1, 1, 1], 8);
}

/* ================= 標準立式（沒有專屬外形的新遊戲也用這個） ================= */

const UPRIGHT: Spot[] = [
  [0.36, 0], [0.36, 0.09], [0.33, 0.1], [0.33, 0.8], [0.45, 0.875], [0.455, 0.92], [0.23, 1.0], [0.05, 1.56],
  [0.2, 1.6], [0.31, 1.65], [0.31, 1.89], [0.24, 1.93], [-0.38, 1.93], [-0.42, 1.8], [-0.42, 0],
];

interface UprightLook { trim: string; panel: string; art: Texture; front: Texture; marquee: Texture; screen: [number, number]; width?: number }

function upright(m: Model, look: UprightLook) {
  const w = look.width ?? 0.72;
  m.side(UPRIGHT, w - 0.05, '#15141a', { gloss: 0.4 });
  // 兩側的木板比機身凸一點，外緣包一條色條
  const wing = UPRIGHT.map(([z, y]): Spot => [z > 0 ? z + 0.045 : z, y > 1.9 ? y + 0.02 : y]);
  wing[6] = [0.33, 1.03];
  wing[7] = [0.17, 1.55];
  for (const s of [-1, 1]) m.side(wing, 0.03, look.trim, { gloss: 0.7 }, (s * (w - 0.02)) / 2);
  m.sideArt(wing.map(([z, y]): Spot => [z - 0.008, y]), w + 0.012, look.art, { gloss: 0.45 });
  const front = slope([0.33, 0.1], [0.33, 0.8]);
  m.sign(w - 0.05, front.h, 0, front.y, front.z, look.front, { gloss: 0.35 });
  coins(m, 0.2, 0.335);
  const deck = slope([0.455, 0.92], [0.23, 1.0]);
  m.box(w - 0.05, 0.012, deck.h, 0, deck.y - 0.004, deck.z, look.panel, { gloss: 0.55, rx: 0.34 });
  const [sw, sh] = look.screen;
  const glass = slope([0.23, 1.0], [0.05, 1.56], 0.03);
  m.place(sw, sh, 0, glass.y, glass.z, { tilt: -glass.rx });
  // 螢幕外框
  for (const s of [-1, 1]) m.box(0.03, 0.6, 0.02, s * (sw / 2 + 0.014), 0.99, 0.232, '#0a0a0c', { gloss: 0.5, rx: glass.rx });
  const speaker = slope([0.05, 1.56], [0.31, 1.65]);
  m.box(w - 0.06, 0.01, speaker.h, 0, speaker.y, speaker.z, '#0c0c10', { rx: -0.33 });
  m.sign(w - 0.05, 0.235, 0, 1.77, 0.318, look.marquee, { glow: 1.05, gloss: 0.4 });
  m.box(w - 0.02, 0.012, 0.03, 0, 1.648, 0.315, look.trim, { gloss: 0.8 });
  m.box(w - 0.02, 0.012, 0.03, 0, 1.885, 0.315, look.trim, { gloss: 0.8 });
}

const standard: Build = (m, { title, color }) => {
  const stripes = (g: Pen, w: number, h: number) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.28)';
    for (let i = -4; i < 10; i += 2) {
      g.beginPath();
      g.moveTo(i * w * 0.2, h);
      g.lineTo((i + 1) * w * 0.2, h);
      g.lineTo((i + 4) * w * 0.2, 0);
      g.lineTo((i + 3) * w * 0.2, 0);
      g.fill();
    }
  };
  upright(m, {
    trim: '#e9e6dc', panel: INK, screen: [0.62, 0.4],
    art: paint(256, 512, stripes),
    front: paint(256, 256, stripes),
    marquee: paint(768, 256, (g, w, h) => {
      stripes(g, w, h);
      letters(g, title, 0, 0, w, h, { font: FONT.block, fill: '#fff', outline: [[INK, 0.2]], fit: 0.76 });
    }),
  });
  joystick(m, -0.17, 0.945, 0.35, '#e2321f');
  button(m, 0.1, 0.95, 0.35, '#ffc61a', 0.024, 0.34);
  button(m, 0.19, 0.955, 0.34, '#ffc61a', 0.024, 0.34);
};

/* ================= 打磚塊：整台是磚砌的 ================= */

const YELLOW = '#ffc61a';

function wall(g: Pen, w: number, h: number, bw: number, bh: number, gone: (x: number, y: number) => boolean, colors = [INK]) {
  const roll = dice(7);
  for (let row = 0; row * bh < h; row++) {
    for (let col = -1; col * bw < w; col++) {
      const x = col * bw + (row % 2) * bw * 0.5, y = row * bh;
      const c = colors[Math.floor(roll() * colors.length)];
      if (gone(x + bw / 2, y + bh / 2)) continue;
      g.fillStyle = c;
      g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    }
  }
}

const breakout: Build = (m, { title }) => {
  const hole = (cx: number, cy: number, r: number) => (x: number, y: number) => {
    const a = Math.atan2(y - cy, x - cx);
    return Math.hypot(x - cx, (y - cy) * 1.05) < r * (1 + 0.22 * Math.sin(a * 5 + 1) + 0.12 * Math.sin(a * 11));
  };
  upright(m, {
    trim: YELLOW, panel: YELLOW, screen: [0.64, 0.453],
    art: paint(384, 1024, (g, w, h) => {
      g.fillStyle = YELLOW;
      g.fillRect(0, 0, w, h);
      wall(g, w, h, 58, 27, hole(w * 0.55, h * 0.42, 132), [INK, INK, INK, '#2b2740']);
      g.strokeStyle = '#e2321f';
      g.lineWidth = 9;
      g.setLineDash([3, 26]);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(w * 0.05, h * 0.9);
      g.lineTo(w * 0.62, h * 0.46);
      g.stroke();
      g.fillStyle = '#e2321f';
      g.beginPath();
      g.arc(w * 0.64, h * 0.44, 34, 0, 7);
      g.fill();
    }),
    front: paint(384, 384, (g, w, h) => {
      g.fillStyle = YELLOW;
      g.fillRect(0, 0, w, h);
      wall(g, w, h, 64, 32, (x, y) => y < 150 + 40 * Math.sin(x * 0.03), [INK]);
    }),
    // 招牌的字也是磚砌的：先寫實心的字，再把磚縫刻出來
    marquee: paint(1024, 358, (g, w, h) => {
      letters(g, title, 0, 0, w, h, { font: FONT.sans, fill: INK, fit: 0.9 });
      g.globalCompositeOperation = 'destination-out';
      const bw = 44, bh = 21;
      for (let y = 0, row = 0; y < h; y += bh, row++) {
        g.fillRect(0, y, w, 3.4);
        for (let x = (row % 2) * bw * 0.5; x < w; x += bw) g.fillRect(x, y, 3.4, bh);
      }
      g.globalCompositeOperation = 'destination-over';
      g.fillStyle = YELLOW;
      g.fillRect(0, 0, w, h);
    }),
  });
  // 旋鈕與發球鈕
  m.cyl(0.052, 0.056, 0.035, -0.12, 0.945, 0.35, '#e2321f', { gloss: 0.9, rx: 0.34 }, 28);
  m.box(0.008, 0.006, 0.045, -0.12, 0.983, 0.352, '#fff', { rx: 0.34 });
  button(m, 0.15, 0.953, 0.345, INK, 0.03, 0.34);
  // 打下來的磚：機頂留一排、地上散一堆
  const roll = dice(31);
  const brick = (x: number, y: number, z: number, look: { ry?: number; rz?: number; rx?: number } = {}) => m.box(0.15, 0.06, 0.07, x, y, z, INK, { gloss: 0.35, ...look });
  for (let i = 0; i < 4; i++) brick(-0.25 + i * 0.165, 1.95, 0.05);
  for (let i = 0; i < 3; i++) brick(-0.24 + i * 0.165, 2.015, 0.05);
  brick(-0.16, 2.08, 0.05);
  brick(0.13, 2.085, 0.06, { rz: 0.42, ry: 0.3 });
  for (let i = 0; i < 15; i++) brick(-0.5 + roll() * 0.62 - 0.12, i < 9 ? 0 : 0.058, 0.5 + roll() * 0.42, { ry: roll() * 3, rz: i < 9 ? 0 : (roll() - 0.5) * 0.7 });
  for (let i = 0; i < 4; i++) m.box(0.15, 0.06, 0.07, 0.34 + roll() * 0.34, 0, 0.52 + roll() * 0.5, YELLOW, { gloss: 0.35, ry: roll() * 3 });
  m.ball(0.035, 0.14, 0.035, 0.62, '#e2321f', { gloss: 0.9, glow: 0.3 });
};

/* ================= 神諭：石龕 ================= */

const oracle: Build = (m, { title }) => {
  const STONE = ['#6a6354', '#5b5548', '#736b5a', '#4f4a40'];
  const roll = dice(11);
  const slab = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    m.box(w, h, d, x, y, z, STONE[Math.floor(roll() * 4)], { gloss: 0.12, ry: (roll() - 0.5) * 0.035, rz: (roll() - 0.5) * 0.012 });
  slab(1.16, 0.14, 0.92, 0, 0, -0.02);
  slab(1.04, 0.14, 0.8, 0, 0.14, -0.05);
  slab(0.94, 0.27, 0.68, 0, 0.28, -0.08);
  slab(0.98, 0.2, 0.7, 0, 0.55, -0.08);
  slab(1.06, 0.075, 0.84, 0, 0.75, -0.03);
  // 柱子一塊一塊疊
  for (const s of [-1, 1]) {
    let y = 0.825;
    for (const h of [0.2, 0.17, 0.22, 0.16, 0.17]) {
      slab(0.17, h, 0.3, s * 0.42, y, -0.02);
      y += h;
    }
  }
  slab(0.72, 0.95, 0.12, 0, 0.82, -0.3);
  slab(1.14, 0.25, 0.42, 0, 1.745, -0.02);
  slab(1.24, 0.09, 0.5, 0, 1.995, -0.02);
  slab(0.86, 0.13, 0.38, 0, 2.085, -0.04);
  slab(0.44, 0.12, 0.3, 0, 2.215, -0.05);
  m.ball(0.075, 0, 2.39, -0.05, '#3f8f84', { gloss: 0.8, glow: 1.1 });
  m.place(0.64, 0.8, 0, 1.295, -0.12, { bulge: 0 });
  m.sign(0.9, 0.2, 0, 1.872, 0.197, paint(720, 160, (g, w, h) => {
    g.fillStyle = '#4a4539';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2c2820';
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    letters(g, title, 0, 0, w, h, { font: FONT.kai, weight: 700, fill: '#e0ab44', outline: [['#241d10', 0.12]], fit: 0.78, track: 0.7 });
  }), { glow: 0.55, gloss: 0.2 });
  // 香案：油燈兩盞、筊一對
  for (const s of [-1, 1]) {
    m.lathe([[0.001, 0], [0.05, 0.004], [0.062, 0.03], [0.05, 0.036], [0.044, 0.026], [0.001, 0.02]], s * 0.39, 0.825, 0.27, '#7a4a22', { gloss: 0.6 });
    m.group.add(puff('flame', m.power, '#ffc27a', 0.11, 0.2, s * 0.39, 0.93, 0.27), puff('halo', m.power, '#ff8a3a', 0.62, 0.62, s * 0.39, 0.91, 0.28));
  }
  for (const [x, z, turn, color] of [[-0.09, 0.3, 0.5, '#c8281a'], [0.1, 0.28, -0.7, '#c8281a']] as const) {
    m.tube([0, 1, 2, 3, 4, 5, 6].map((i) => {
      const a = turn + (Math.PI * i) / 6;
      return [x + Math.cos(a) * 0.055, 0.84, z + Math.sin(a) * 0.045] as [number, number, number];
    }), (t) => 0.004 + 0.019 * Math.sin(Math.PI * t), color, { gloss: 0.85, glow: 0.12 }, 24, 10);
  }
  // 投幣算命：功德箱
  m.box(0.34, 0.2, 0.1, 0, 0.44, 0.27, '#5a1510', { gloss: 0.5 });
  m.box(0.16, 0.014, 0.05, 0, 0.632, 0.3, '#0a0606');
  m.sign(0.3, 0.1, 0, 0.53, 0.322, paint(300, 100, (g, w, h) => {
    g.fillStyle = '#5a1510';
    g.fillRect(0, 0, w, h);
    letters(g, '投幣問事', 0, 0, w, h, { font: FONT.kai, weight: 700, fill: '#e8b54e', fit: 0.8 });
  }), { glow: 0.3 });
};

/* ================= 柏青哥 ================= */

const pachinko: Build = (m, { title }) => {
  const RED = '#b3150f', GOLD = '#d99a2b';
  m.box(0.86, 0.72, 0.62, 0, 0, -0.1, '#26070a', { gloss: 0.4 });
  m.box(0.9, 0.05, 0.66, 0, 0.72, -0.1, GOLD, { gloss: 0.85 });
  // 機身：上緣是圓的
  const arch: Spot[] = [[-0.42, 0.77], [0.42, 0.77], [0.42, 1.72]];
  for (let i = 1; i < 20; i++) { const a = (Math.PI * i) / 20; arch.push([Math.cos(a) * 0.42, 1.72 + Math.sin(a) * 0.3]); }
  arch.push([-0.42, 1.72]);
  m.front(arch, 0.44, -0.4, RED, { gloss: 0.75 });
  m.front(arch.map(([x, y]): Spot => [x * 1.05, 1.36 + (y - 1.36) * 1.04]), 0.05, -0.36, GOLD, { gloss: 0.9 });
  // 圓窗
  const cy = 1.33, R = 0.335;
  m.add(new CylinderGeometry(R + 0.045, R + 0.05, 0.07, 48, 1, true), GOLD, { gloss: 0.95, rx: Math.PI / 2 }, 0, cy, 0.075);
  const ring: Spot[] = [];
  for (let i = 0; i < 48; i++) ring.push([Math.cos((i / 48) * 6.2832) * (R + 0.05), cy + Math.sin((i / 48) * 6.2832) * (R + 0.05)]);
  m.front(ring, 0.012, 0.035, '#6d0d0a', { gloss: 0.6 });
  m.place(R * 2, R * 2, 0, cy, 0.068, { round: true, bulge: 0.02 });
  bulbs(m, Array.from({ length: 28 }, (_, i) => [Math.cos((i / 28) * 6.2832) * (R + 0.047), cy + Math.sin((i / 28) * 6.2832) * (R + 0.047), 0.115] as [number, number, number]), '#ffcf5a', 0.0125, 2.6);
  // 兩側燈條
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) m.box(0.022, 0.07, 0.02, s * 0.398, 0.86 + i * 0.094, 0.045, i % 2 ? '#ff5a2a' : '#ffd05a', { glow: 1.3, gloss: 0.6 });
  // 招牌：一片往前伸的金匾
  m.box(0.74, 0.27, 0.05, 0, 1.79, 0.07, GOLD, { gloss: 0.9, rx: 0.12 });
  m.sign(0.7, 0.23, 0, 1.924, 0.115, paint(900, 296, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#8e0f0c');
    sky.addColorStop(1, '#d1281a');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,210,90,.35)';
    g.lineWidth = 3;
    for (let i = 0; i < 40; i++) { const a = (i / 40) * 6.2832; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + Math.cos(a) * w, h / 2 + Math.sin(a) * w); g.stroke(); }
    letters(g, title, 0, 0, w, h, { font: FONT.block, weight: 400, fill: '#ffe28a', shadow: ['#5d0705', 0.07], outline: [['#5d0705', 0.1]], fit: 0.9 });
  }), { glow: 0.95, gloss: 0.6, rx: 0.12 });
  // 珠盤：一整槽鋼珠
  m.box(0.72, 0.03, 0.2, 0, 0.77, 0.15, '#7d0e0b', { gloss: 0.7 });
  m.box(0.74, 0.075, 0.02, 0, 0.77, 0.25, GOLD, { gloss: 0.9 });
  const roll = dice(5);
  for (let i = 0; i < 46; i++) m.ball(0.015, -0.33 + (i % 23) * 0.0295 + roll() * 0.006, 0.815 + (i > 22 ? 0.022 : 0), 0.13 + roll() * 0.1, '#c9ced8', { gloss: 1 }, [1, 1, 1], 7);
  // 把手
  m.add(new CylinderGeometry(0.075, 0.082, 0.05, 28), '#2a0c0c', { gloss: 0.7, rx: Math.PI / 2 }, 0.28, 0.6, 0.23);
  m.add(new CylinderGeometry(0.058, 0.062, 0.06, 28), '#cfd3da', { gloss: 1, rx: Math.PI / 2 }, 0.28, 0.6, 0.27);
  m.box(0.02, 0.05, 0.03, 0.28, 0.65, 0.285, '#e2321f', { gloss: 0.8, rz: -0.6 });
  // 下半身的錢紋
  m.sign(0.84, 0.66, 0, 0.36, 0.215, paint(420, 330, (g, w, h) => {
    g.fillStyle = '#2b080b';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8d6420';
    g.lineWidth = 3;
    for (let y = 0; y <= h + 40; y += 42) for (let x = (y / 42) % 2 ? 0 : 42; x <= w + 40; x += 84) for (const r of [40, 29, 18]) { g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.stroke(); }
  }), { gloss: 0.5 });
  m.stool(-0.12, 0.86, '#c8201c', 0.3);
};

/* ================= 下樓梯：一棟縮小的老公寓 ================= */

const stairs: Build = (m, { title }) => {
  const w = 0.84;
  m.box(w, 2.06, 0.62, 0, 0, -0.12, '#c9b48e', { gloss: 0.15 });
  m.sign(w - 0.004, 2.05, 0, 1.03, 0.193, paint(512, 1250, (g, W, H) => {
    // 二丁掛：老公寓外牆那種小磁磚
    g.fillStyle = '#a8906c';
    g.fillRect(0, 0, W, H);
    const roll = dice(3);
    for (let y = 0; y < H; y += 13) for (let x = -((y / 13) % 2) * 20; x < W; x += 40) {
      const k = 0.88 + roll() * 0.2;
      g.fillStyle = `rgb(${212 * k | 0},${190 * k | 0},${150 * k | 0})`;
      g.fillRect(x + 1, y + 1, 38, 11);
    }
    // 每戶一扇窗，有的亮有的暗，外面加鐵窗
    const flats: [number, number, number, number, string][] = [
      [26, 60, 128, 120, '#ffcf6e'], [358, 60, 128, 120, '#3a4a66'],
      [22, 900, 210, 130, '#8fd6c0'], [280, 900, 210, 130, '#ffbe5c'],
    ];
    for (const [x, y, fw, fh, light] of flats) {
      g.fillStyle = '#4c3f33';
      g.fillRect(x - 6, y - 6, fw + 12, fh + 12);
      g.fillStyle = light;
      g.fillRect(x, y, fw, fh);
      g.fillStyle = 'rgba(20,16,30,.55)';
      if (light !== '#3a4a66') { g.beginPath(); g.arc(x + fw * 0.62, y + fh * 0.56, 15, 0, 7); g.fill(); g.fillRect(x + fw * 0.62 - 22, y + fh * 0.68, 44, 60); }
      g.strokeStyle = '#2b3b40';
      g.lineWidth = 4;
      for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x + (fw * i) / 6, y); g.lineTo(x + (fw * i) / 6, y + fh); g.stroke(); }
      for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(x, y + (fh * i) / 3); g.lineTo(x + fw, y + (fh * i) / 3); g.stroke(); }
      g.beginPath();
      g.arc(x + fw / 2, y + fh / 2, 22, 0, 7);
      g.stroke();
    }
    // 樓層帶
    g.fillStyle = '#7b6a4f';
    for (const y of [22, 212, 868, 1062]) g.fillRect(0, y, W, 12);
    // 一樓：紅色大門
    g.fillStyle = '#5c1712';
    g.fillRect(196, 1086, 120, 164);
    g.fillStyle = '#9c2b1f';
    for (const x of [204, 260]) g.fillRect(x, 1094, 48, 156);
    g.fillStyle = '#e8b54e';
    g.fillRect(247, 1160, 6, 18);
    g.fillRect(259, 1160, 6, 18);
  }), { gloss: 0.18, glow: 0.0 });
  // 亮著的窗真的會亮
  const lit: [number, number, string][] = [[-0.265, 1.852, '#ffcf6e'], [-0.215, 0.465, '#7ad0b6'], [0.215, 0.465, '#ffbe5c']];
  for (const [x, y, c] of lit) m.group.add(puff('halo', m.power, c, 0.42, 0.42, x, y, 0.21));
  m.box(0.6, 0.76, 0.05, 0, 0.72, 0.17, '#1d1829', { gloss: 0.4 });
  m.place(0.54, 0.702, 0, 1.1, 0.222);
  // 冷氣、雨遮、花盆
  m.box(0.16, 0.1, 0.1, 0.32, 1.52, 0.22, '#d8d3c4', { gloss: 0.3 });
  m.box(0.12, 0.07, 0.004, 0.32, 1.535, 0.272, '#6f6d66');
  for (const s of [-1, 1]) m.box(0.25, 0.012, 0.11, s * 0.27, 1.965, 0.235, s < 0 ? '#2f7d63' : '#b5402e', { gloss: 0.5, rx: 0.35 });
  m.box(0.9, 0.05, 0.7, 0, 2.06, -0.12, '#8b7856', { gloss: 0.2 });
  for (const [x, z, bw, bd] of [[0, 0.2, 0.9, 0.03], [-0.435, -0.12, 0.03, 0.64], [0.435, -0.12, 0.03, 0.64]] as const) m.box(bw, 0.09, bd, x, 2.11, z, '#b39c74', { gloss: 0.15 });
  // 水塔兩顆、頂樓加蓋、天線
  for (const [x, r, h] of [[0.2, 0.13, 0.28], [-0.05, 0.1, 0.23]] as const) {
    for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.rod([x + dx * r * 0.7, 2.11, -0.1 + dz * r * 0.7], [x + dx * r * 0.7, 2.27, -0.1 + dz * r * 0.7], 0.009, '#5b5f66', {}, 6);
    m.lathe([[0.001, 0], [r, 0.01], [r, h * 0.3], [r * 1.03, h * 0.31], [r, h * 0.33], [r, h * 0.66], [r * 1.03, h * 0.67], [r, h * 0.69], [r, h], [r * 0.35, h + r * 0.45], [0.001, h + r * 0.5]], x, 2.26, -0.1, '#b9c0c8', { gloss: 0.95 });
  }
  m.box(0.24, 0.2, 0.3, -0.3, 2.11, -0.18, '#2f7d63', { gloss: 0.25 });
  m.box(0.29, 0.02, 0.36, -0.3, 2.31, -0.18, '#a8402e', { gloss: 0.3, rz: 0.12 });
  m.rod([0.38, 2.1, -0.3], [0.38, 2.75, -0.3], 0.007, '#9aa0a8', {}, 6);
  for (const [y, l] of [[2.7, 0.12], [2.63, 0.17], [2.56, 0.21]]) m.rod([0.38 - l / 2, y, -0.3], [0.38 + l / 2, y, -0.3], 0.005, '#9aa0a8', {}, 5);
  // 側掛的直招牌，一字一塊
  const chars = [...title];
  const step = Math.min(0.27, 1.1 / chars.length);
  chars.forEach((c, i) => {
    const y = 1.72 - i * step, x = 0.555 + (i % 2) * 0.03;
    m.box(step * 0.94, step * 0.94, 0.05, x, y - step * 0.47, 0.2, '#fff3d2', { gloss: 0.4, rz: (i % 2 ? -1 : 1) * 0.05 });
    m.sign(step * 0.9, step * 0.9, x, y, 0.2285, paint(256, 256, (g, W, H) => {
      g.fillStyle = '#fff3d2';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#c4271b';
      g.lineWidth = 12;
      g.strokeRect(14, 14, W - 28, H - 28);
      letters(g, c, 0, 0, W, H, { font: FONT.sans, fill: '#d6301f', fit: 0.74 });
    }), { glow: 0.95, gloss: 0.4, rz: (i % 2 ? -1 : 1) * 0.05 });
  });
  m.rod([0.42, 1.7, 0.16], [0.6, 1.86, 0.16], 0.008, '#6b6f76', {}, 6);
  // 操作台是一樓的雨遮
  m.box(0.62, 0.05, 0.2, 0, 0.66, 0.29, '#8f9aa3', { gloss: 0.7, rx: 0.16 });
  button(m, -0.13, 0.7, 0.32, '#ffc61a', 0.032, 0.16);
  button(m, 0.13, 0.7, 0.32, '#ffc61a', 0.032, 0.16);
  // 等著倒的垃圾
  m.ball(0.12, -0.52, 0.1, 0.42, '#f08db0', { gloss: 0.75 }, [1, 0.86, 0.92]);
  m.add(new CylinderGeometry(0.03, 0.045, 0.07, 10), '#f08db0', { gloss: 0.7, rz: 0.2 }, -0.52, 0.225, 0.42);
};

/* ================= 推演：布袋戲彩樓 ================= */

const tactics: Build = (m, { title }) => {
  const GOLD = '#d8962a', RED = '#a01c16';
  m.box(1.36, 0.06, 0.86, 0, 0, -0.02, '#3a0d10', { gloss: 0.3 });
  m.box(1.26, 0.68, 0.74, 0, 0.06, -0.04, '#4b1013', { gloss: 0.3 });
  m.sign(1.24, 0.66, 0, 0.4, 0.335, paint(800, 426, (g, w, h) => {
    const cloth = g.createLinearGradient(0, 0, 0, h);
    cloth.addColorStop(0, '#c42a1d');
    cloth.addColorStop(1, '#7d120f');
    g.fillStyle = cloth;
    g.fillRect(0, 0, w, h);
    // 桌裙：流蘇與雲紋
    g.strokeStyle = '#e8b04a';
    g.lineWidth = 6;
    for (let i = 0; i < 5; i++) {
      const x = 80 + i * 160;
      for (const r of [54, 38, 22]) { g.beginPath(); g.arc(x, 210, r, 0.3, 5.4); g.stroke(); }
      g.beginPath(); g.moveTo(x - 80, 292); g.quadraticCurveTo(x, 336, x + 80, 292); g.stroke();
    }
    g.fillStyle = '#e8b04a';
    g.fillRect(0, 0, w, 24);
    g.fillRect(0, 44, w, 6);
    for (let x = 4; x < w; x += 13) g.fillRect(x, 352, 6, 62);
  }), { gloss: 0.3, glow: 0.12 });
  m.box(1.4, 0.055, 0.88, 0, 0.74, -0.02, GOLD, { gloss: 0.85 });
  // 台口與柱子
  m.box(1.2, 0.98, 0.08, 0, 0.79, -0.32, '#1c0709');
  for (const s of [-1, 1]) {
    for (let i = 0; i < 7; i++) m.cyl(0.05, 0.05, 0.128, s * 0.58, 0.795 + i * 0.128, 0.26, i % 2 ? GOLD : RED, { gloss: 0.75 }, 16);
    m.cyl(0.075, 0.075, 0.04, s * 0.58, 0.795, 0.26, GOLD, { gloss: 0.9 }, 16);
    m.box(0.1, 0.95, 0.3, s * 0.6, 0.795, -0.12, '#6b1512', { gloss: 0.4 });
  }
  m.place(1.02, 0.816, 0, 1.235, -0.02, { bulge: 0.004 });
  m.box(1.32, 0.11, 0.5, 0, 1.69, 0.02, GOLD, { gloss: 0.85 });
  m.box(1.2, 0.05, 0.03, 0, 1.655, 0.28, RED, { gloss: 0.5, glow: 0.2 });
  // 燕尾屋頂：兩層翹起來的簷
  const eave = (half: number, y: number, up: number, thick: number): Spot[] => {
    const o: Spot[] = [];
    for (let i = 0; i <= 24; i++) { const t = (i / 24) * 2 - 1; o.push([t * half, y + up * Math.abs(t) ** 3.2]); }
    for (let i = 24; i >= 0; i--) { const t = (i / 24) * 2 - 1; o.push([t * half * 0.94, y + thick + up * 0.82 * Math.abs(t) ** 4]); }
    return o;
  };
  m.front(eave(0.88, 1.8, 0.17, 0.08), 0.62, -0.28, '#c35a1c', { gloss: 0.6 });
  m.front(eave(0.89, 1.79, 0.175, 0.03), 0.03, 0.335, '#ffcf62', { gloss: 0.9, glow: 0.55 });
  m.box(0.96, 0.17, 0.4, 0, 1.88, -0.04, RED, { gloss: 0.5 });
  m.front(eave(0.62, 2.04, 0.15, 0.09), 0.46, -0.24, '#c35a1c', { gloss: 0.6 });
  m.front(eave(0.63, 2.03, 0.155, 0.03), 0.03, 0.215, '#ffcf62', { gloss: 0.9, glow: 0.55 });
  // 屋脊上的火珠
  m.ball(0.06, 0, 2.2, 0, '#ff8a2a', { gloss: 0.9, glow: 1.6 });
  for (const s of [-1, 1]) m.tube([[s * 0.09, 2.14, 0], [s * 0.2, 2.2, 0], [s * 0.3, 2.15, 0], [s * 0.42, 2.24, 0]], (t) => 0.024 * (1 - t * 0.8), '#2f9a86', { gloss: 0.8, glow: 0.2 }, 30, 8);
  // 匾額
  m.box(0.54, 0.26, 0.04, 0, 1.78, 0.36, '#e6ae3c', { gloss: 0.95 });
  m.sign(0.5, 0.22, 0, 1.91, 0.384, paint(640, 282, (g, w, h) => {
    g.fillStyle = '#1b0d10';
    g.fillRect(0, 0, w, h);
    letters(g, title, 0, 0, w, h, { font: FONT.brush, weight: 400, fill: '#ffcf55', outline: [['#5d3408', 0.08]], fit: 0.8, track: 0.35 });
  }), { glow: 0.95, gloss: 0.5 });
  // 燈籠
  for (const s of [-1, 1]) {
    m.rod([s * 0.79, 1.9, 0.3], [s * 0.79, 1.74, 0.3], 0.005, '#2a0a08', {}, 5);
    m.ball(0.095, s * 0.79, 1.63, 0.3, '#ff3a1e', { glow: 0.95, gloss: 0.4 }, [1, 1.12, 1], 18);
    m.cyl(0.035, 0.035, 0.02, s * 0.79, 1.73, 0.3, GOLD, { gloss: 0.8 }, 10);
    m.cyl(0.012, 0.022, 0.09, s * 0.79, 1.43, 0.3, GOLD, { gloss: 0.6 }, 8);
    m.group.add(puff('halo', m.power, '#ff4a22', 0.75, 0.75, s * 0.79, 1.63, 0.31));
  }
};

/* ================= 俄羅斯方塊：機身自己就是疊出來的 ================= */

const tetris: Build = (m, { title }) => {
  const U = 0.19, RED = '#d9301a', CREAM = '#ece2c8', BLACK = '#1b1917', GREY = '#8d8675';
  const cell = (cx: number, cy: number, color: string, depth = 0.62, front = 0.2) => {
    m.box(U - 0.008, U - 0.008, depth, (cx + 0.5) * U, cy * U + 0.004, front - depth / 2, color, { gloss: 0.45 });
    m.box(U - 0.06, U - 0.06, 0.012, (cx + 0.5) * U, cy * U + 0.03, front + 0.006, color, { gloss: 0.6 });
  };
  // 由下往上，每格一個字母；. 是空的，S 是螢幕佔掉的地方
  const plan = [
    'BBBCCC', 'BGGCRR', 'GGBBRR', 'CCCBGG', 'CSSSSS', 'RSSSSS', 'RSSSSS', 'RKKKKK', 'RKKKKK', 'BB..I.', 'BB..I.', '....I.',
  ];
  const paintOf: Record<string, string> = { B: BLACK, C: CREAM, G: GREY, R: RED, I: RED, K: BLACK };
  plan.forEach((row, y) => [...row].forEach((c, x) => paintOf[c] && cell(x - 3, y, paintOf[c], c === 'I' ? 0.19 : 0.62, c === 'I' ? 0.02 : 0.2)));
  // 螢幕塞在缺口裡
  m.box(U * 5, U * 3, 0.1, U * 0.5, U * 4, -0.02, '#0c0b0a');
  m.place(U * 5 - 0.05, (U * 5 - 0.05) * 0.625, U * 0.5, U * 5.5, 0.09);
  // 招牌是一條斜的紅楔子
  m.sign(U * 5 - 0.02, U * 2 - 0.02, U * 0.5, U * 8, 0.216, paint(1000, 400, (g, w, h) => {
    g.fillStyle = BLACK;
    g.fillRect(0, 0, w, h);
    g.fillStyle = RED;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, h * 0.3);
    g.lineTo(w, h * 0.42);
    g.lineTo(0, h);
    g.fill();
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(-0.055);
    letters(g, title, -w / 2, -h / 2, w, h, { font: FONT.block, weight: 400, fill: CREAM, outline: [[BLACK, 0.2]], fit: 0.92 });
    g.restore();
  }), { glow: 0.9, gloss: 0.4 });
  // 操作台：另一塊方塊伸出來
  for (let i = -2; i < 3; i++) m.box(U - 0.008, 0.1, 0.24, (i + 0.5) * U, U * 4 - 0.12, 0.32, i === 0 ? RED : CREAM, { gloss: 0.5 });
  joystick(m, -0.2, U * 4 - 0.02, 0.33, BLACK);
  button(m, 0.12, U * 4 - 0.02, 0.33, BLACK, 0.03);
  button(m, 0.24, U * 4 - 0.02, 0.33, BLACK, 0.03);
  // 掉錯的那一塊
  for (const [x, y] of [[0, 0], [1, 0], [1, 1], [2, 1]]) m.box(U - 0.01, U - 0.01, U - 0.01, -0.95 + x * U, y * U, 0.5, CREAM, { gloss: 0.5, ry: 0 });
};

/* ================= 防線：鋪桌布的餐桌，桌上有蛋糕 ================= */

const defense: Build = (m, { title }) => {
  const cloth = paint(512, 512, (g, w) => {
    g.fillStyle = '#f3ece1';
    g.fillRect(0, 0, w, w);
    g.fillStyle = 'rgba(196,48,34,.62)';
    for (let i = 0; i < 8; i++) { g.fillRect(i * 64, 0, 32, w); g.fillRect(0, i * 64, w, 32); }
    g.fillStyle = 'rgba(0,0,0,.05)';
    for (let i = 0; i < w; i += 4) g.fillRect(i, 0, 1, w);
  });
  const TOP = 0.76, W = 1.34, D = 0.86;
  for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) m.rod([x * 0.52, 0, z * 0.3 - 0.02], [x * 0.55, TOP, z * 0.34 - 0.02], 0.024, '#6e4022', { gloss: 0.4 });
  m.skin(new PlaneGeometry(W, D), cloth, { gloss: 0.2, rx: -Math.PI / 2 }, 0, TOP + 0.012, -0.02);
  // 垂下來的布：下緣有波浪，正面與兩側
  const drape = (width: number, waves: number) => {
    const g = new PlaneGeometry(width, 0.36, waves * 8, 6);
    const p = g.getAttribute('position'), uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / width + 0.5, v = 0.5 - p.getY(i) / 0.36;
      p.setZ(i, Math.sin(u * waves * 6.2832) * 0.035 * v + 0.02 * v);
      p.setY(i, p.getY(i) + Math.cos(u * waves * 6.2832) * 0.012 * v + (Math.abs(u - 0.5) * 2) ** 6 * -0.05 * v);
      uv.setXY(i, u * (width / 0.67), 1 - v * 0.54);
    }
    g.computeVertexNormals();
    return g;
  };
  cloth.wrapS = cloth.wrapT = RepeatWrapping;
  m.skin(drape(W, 5), cloth, { gloss: 0.15, double: true }, 0, TOP - 0.168, D / 2 - 0.02);
  for (const s of [-1, 1]) m.skin(drape(D, 3), cloth, { gloss: 0.15, double: true, ry: s * Math.PI / 2 }, s * W / 2, TOP - 0.168, -0.02);
  // 螢幕像相框一樣架在桌上
  const tilt = 0.5;
  m.box(1.16, 0.62, 0.045, 0, TOP + 0.03, 0.21, '#6e3b1d', { gloss: 0.55, rx: -tilt });
  m.place(1.08, 0.574, 0, TOP + 0.03 + Math.cos(tilt) * 0.31 + Math.sin(tilt) * 0.03, 0.21 - Math.sin(tilt) * 0.31 + Math.cos(tilt) * 0.03, { tilt });
  // 蛋糕
  const cy = 1.42, cz = -0.26;
  m.lathe([[0.001, 0], [0.13, 0.0], [0.1, 0.02], [0.028, 0.05], [0.028, 0.6], [0.05, 0.63], [0.34, 0.65], [0.35, 0.665], [0.001, 0.665]], 0, TOP + 0.012, cz, '#dfe7ea', { gloss: 0.9 }, 36);
  m.cyl(0.27, 0.27, 0.19, 0, cy + 0.02, cz, '#fff7ea', { gloss: 0.4, glow: 0.12 }, 40);
  m.cyl(0.272, 0.272, 0.022, 0, cy + 0.095, cz, '#e9465a', { gloss: 0.5, glow: 0.1 }, 40);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * 6.2832;
    m.ball(0.042, Math.cos(a) * 0.215, cy + 0.215, cz + Math.sin(a) * 0.215, '#fffaf0', { gloss: 0.4, glow: 0.12 }, [1, 0.72, 1], 10);
    m.lathe([[0.001, 0.055], [0.017, 0.045], [0.027, 0.015], [0.02, 0], [0.001, 0]], Math.cos(a) * 0.215, cy + 0.236, cz + Math.sin(a) * 0.215, '#d8202c', { gloss: 0.85, glow: 0.14 }, 10);
  }
  m.lathe([[0.001, 0.12], [0.03, 0.1], [0.055, 0.03], [0.04, 0], [0.001, 0]], 0, cy + 0.21, cz, '#d8202c', { gloss: 0.9, glow: 0.18 }, 16);
  // 插在蛋糕上的旗子
  m.rod([0, cy + 0.2, cz], [0.02, cy + 0.72, cz], 0.006, '#d9b98a', {}, 6);
  m.sign(0.44, 0.2, 0.235, cy + 0.6, cz + 0.004, paint(560, 256, (g, w, h) => {
    g.fillStyle = '#fbf6e8';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(196,48,34,.2)';
    for (let i = 0; i < 9; i++) g.fillRect(i * 64, 0, 32, h);
    letters(g, title, 0, 0, w, h, { font: FONT.hand, weight: 400, fill: '#22356e', outline: [['#fbf6e8', 0.16]], fit: 0.86, track: 0.1 });
  }), { glow: 0.62, gloss: 0.2, double: true, rz: 0.05 });
  // 螞蟻排隊爬上桌
  const ants: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i < 15; i++) {
    const t = i / 14;
    ants.push(t < 0.45 ? { x: -0.95 + t * 0.9, y: 0.012, z: 0.72 - t * 0.35 } : { x: -0.56 + (t - 0.45) * 0.12, y: 0.03 + (t - 0.45) * 1.32, z: 0.452 });
  }
  for (const { x, y, z } of ants) for (const [k, r] of [[-0.02, 0.013], [0, 0.009], [0.018, 0.011]]) {
    const up = y > 0.02;
    m.ball(r, x + (up ? 0 : k), y + (up ? k : 0), z, '#120c0a', { gloss: 0.7 }, [1, 1, 1], 6);
  }
  m.stool(-0.42, 0.98, '#c8201c', 0.5);
  m.stool(0.56, 0.9, '#1f5fae', 0.2);
};

/* ================= 貪吃蛇：機台被蛇纏住 ================= */

const flower = (g: Pen, x: number, y: number, s: number, [bg, a, b, c]: [string, string, string, string]) => {
  g.fillStyle = bg;
  g.fillRect(x, y, s, s);
  g.save();
  g.translate(x + s / 2, y + s / 2);
  g.fillStyle = a;
  for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); g.beginPath(); g.arc(s / 2, s / 2, s * 0.3, Math.PI, Math.PI * 1.5); g.lineTo(s / 2, s / 2); g.fill(); }
  g.fillStyle = b;
  for (let i = 0; i < 8; i++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -s * 0.2, s * 0.075, s * 0.16, 0, 0, 7); g.fill(); }
  g.fillStyle = c;
  g.beginPath();
  g.arc(0, 0, s * 0.085, 0, 7);
  g.fill();
  g.restore();
  g.strokeStyle = 'rgba(60,40,30,.55)';
  g.lineWidth = 2;
  g.strokeRect(x, y, s, s);
};

const snake: Build = (m, { title }) => {
  const TILE: [string, string, string, string] = ['#d9ccae', '#9c3a28', '#2f6470', '#d2a13a'];
  const tiles = (cols: number, rows: number) => paint(cols * 96, rows * 96, (g) => {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) flower(g, x * 96, y * 96, 96, TILE);
  });
  const w = 0.76, body: Spot[] = [[0.3, 0], [0.3, 0.78], [0.42, 0.86], [0.42, 0.9], [0.22, 0.97], [0.06, 1.62], [0.16, 1.66], [0.16, 1.9], [-0.36, 1.9], [-0.4, 0]];
  m.side(body, w - 0.02, '#26352e', { gloss: 0.5 });
  m.sideArt(body, w, tiles(4, 10), { gloss: 0.75 });
  m.sign(w - 0.04, 0.76, 0, 0.39, 0.304, tiles(4, 4), { gloss: 0.75 });
  const glass = slope([0.22, 0.97], [0.06, 1.62], 0.025);
  m.box(0.7, 0.65, 0.02, 0, 0.972, 0.222, '#59271b', { gloss: 0.6, rx: glass.rx });
  m.place(0.6, 0.6, 0, glass.y, glass.z, { tilt: -glass.rx });
  m.sign(0.72, 0.235, 0, 1.78, 0.166, paint(960, 313, (g, W, H) => {
    g.fillStyle = '#12372b';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#caa24a';
    g.lineWidth = 9;
    g.strokeRect(18, 18, W - 36, H - 36);
    letters(g, title, 0, 0, W, H, { font: FONT.block, weight: 400, fill: '#f0dfb0', shadow: ['#071b14', 0.05], fit: 0.68, track: 0.12 });
  }), { glow: 0.85, gloss: 0.5 });
  joystick(m, 0, 0.93, 0.34, '#e8a11e');
  // 赤尾青竹絲：從地上繞兩圈半，頭擱在機頂往外看
  const path: [number, number, number][] = [];
  path.push([0.86, 0.045, 0.82], [0.6, 0.05, 0.96], [0.2, 0.05, 0.84], [-0.2, 0.055, 0.72]);
  const turns = 2.35;
  for (let i = 0; i <= 26; i++) {
    const t = i / 26, a = Math.PI * 0.98 + t * turns * 6.2832;
    // 沿著機台的方形截面繞，不是圓：離機身近才像真的纏著
    const c = Math.cos(a), s = Math.sin(a), k = 1 / Math.max(Math.abs(c), Math.abs(s)) ** 0.82;
    const y = 0.13 + t * 1.68;
    const lean = y > 1 ? 0.1 : 0;
    path.push([c * k * 0.445, y, -0.02 - lean * 0.6 + s * k * (0.43 - lean * 0.75)]);
  }
  path.push([0.33, 1.99, 0.02], [0.05, 2.03, -0.08], [-0.2, 2.02, 0.0], [-0.24, 2.05, 0.18], [-0.1, 2.06, 0.32], [0.08, 2.04, 0.42]);
  const thick = (t: number) => t < 0.12 ? 0.008 + 0.05 * (t / 0.12) ** 0.7 : t > 0.965 ? 0.058 + 0.016 * Math.sin(((t - 0.965) / 0.035) * Math.PI * 0.9) - Math.max(0, t - 0.985) * 2.2 : 0.058;
  m.tube(path, thick, (t, a) => {
    if (t < 0.13) return '#a8431c';
    // 腹部亮、背上深，中間一條黃線
    const side = Math.abs(((a + 0.25) % 1) - 0.5) * 2;
    const band = Math.floor(t * 150) % 2 ? 0 : 10;
    return side > 0.8 ? `rgb(${168 + band},${190 + band},60)` : `rgb(${46 + band},${132 + band * 2},${40 + band})`;
  }, { gloss: 0.95 }, 420, 14);
  // 頭：眼睛與吐信
  const [hx, hy, hz] = [0.09, 2.045, 0.43];
  for (const s of [-1, 1]) {
    m.ball(0.021, hx + s * 0.042 - 0.012, hy + 0.036, hz - 0.015, '#ffd23a', { gloss: 1, glow: 0.7 }, [1, 1, 1], 12);
    m.ball(0.0115, hx + s * 0.047 - 0.008, hy + 0.04, hz + 0.0, '#0a0a0a', { gloss: 1 }, [0.7, 1.4, 1], 8);
  }
  m.rod([hx + 0.01, hy - 0.012, hz + 0.02], [hx + 0.03, hy - 0.03, hz + 0.11], 0.005, '#e2321f', { glow: 0.4 }, 5);
  m.rod([hx + 0.03, hy - 0.03, hz + 0.11], [hx + 0.018, hy - 0.024, hz + 0.145], 0.0035, '#e2321f', { glow: 0.4 }, 4);
  m.rod([hx + 0.03, hy - 0.03, hz + 0.11], [hx + 0.055, hy - 0.03, hz + 0.142], 0.0035, '#e2321f', { glow: 0.4 }, 4);
};

/* ================= 辦公室亂砸：一張已經被砸過的辦公桌 ================= */

const office: Build = (m, { title }) => {
  const roll = dice(23);
  // 隔板
  m.box(1.5, 1.42, 0.05, 0, 0.1, -0.4, '#5f7480', { gloss: 0.08 });
  m.box(1.54, 0.04, 0.07, 0, 1.52, -0.4, '#b7bdc2', { gloss: 0.7 });
  for (const s of [-1, 1]) m.box(0.04, 1.54, 0.07, s * 0.77, 0, -0.4, '#b7bdc2', { gloss: 0.7 });
  // 桌子
  m.box(1.44, 0.04, 0.74, 0, 0.72, -0.02, '#b98a52', { gloss: 0.5 });
  m.box(0.4, 0.68, 0.62, 0.48, 0.03, -0.05, '#c3c6c4', { gloss: 0.45 });
  for (const y of [0.08, 0.29, 0.5]) { m.box(0.37, 0.19, 0.02, 0.48, y, 0.262, '#d5d7d4', { gloss: 0.5 }); m.box(0.12, 0.014, 0.02, 0.48, y + 0.14, 0.278, '#6d7072', { gloss: 0.8 }); }
  m.box(0.04, 0.72, 0.66, -0.68, 0, -0.03, '#a77a45', { gloss: 0.3 });
  // 大頭螢幕
  m.box(0.3, 0.03, 0.26, 0, 0.76, 0, '#c9c2ab', { gloss: 0.4 });
  m.cyl(0.07, 0.1, 0.05, 0, 0.785, 0, '#b9b299', { gloss: 0.4 });
  const tube: Spot[] = [[0.24, 0], [0.24, 0.56], [0.2, 0.58], [-0.12, 0.5], [-0.26, 0.42], [-0.26, 0.08], [0.2, 0]];
  m.side(tube.map(([z, y]): Spot => [z, y + 0.83]), 0.7, '#d9d2ba', { gloss: 0.45 });
  m.box(0.64, 0.5, 0.012, 0, 0.862, 0.246, '#a59d84', { gloss: 0.4 });
  m.box(0.6, 0.465, 0.014, 0, 0.88, 0.25, '#0b0b0c', { gloss: 0.6 });
  m.place(0.56, 0.42, 0, 1.112, 0.268, { bulge: 0.02 });
  m.ball(0.007, 0.29, 0.855, 0.256, '#5bff6a', { glow: 3 }, [1, 1, 1], 6);
  // 鍵盤，缺了幾顆鍵
  m.box(0.46, 0.025, 0.16, -0.04, 0.76, 0.36, '#cfc8b0', { gloss: 0.4, rx: 0.06, ry: 0.07 });
  for (let r = 0; r < 4; r++) for (let c = 0; c < 13; c++) if (roll() > 0.14) m.box(0.026, 0.014, 0.026, -0.235 + c * 0.0325 + r * 0.004, 0.783 - r * 0.002, 0.305 + r * 0.034 - c * 0.0022, '#ece6d2', { gloss: 0.4, ry: 0.07 });
  for (let i = 0; i < 9; i++) m.box(0.026, 0.014, 0.026, -0.8 + roll() * 1.6, 0.0, 0.5 + roll() * 0.5, '#ece6d2', { gloss: 0.4, ry: roll() * 3 });
  // 標題：一張 A4 一個字，用膠帶貼在隔板上
  const chars = [...title];
  const step = Math.min(0.27, 1.38 / chars.length);
  chars.forEach((c, i) => {
    const x = (i - (chars.length - 1) / 2) * step, rz = (roll() - 0.5) * 0.2;
    m.sign(step * 0.93, step * 1.2, x, 1.71 + (roll() - 0.5) * 0.05, -0.355, paint(256, 330, (g, w, h) => {
      g.fillStyle = '#f6f4ec';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,.06)';
      g.fillRect(0, h * 0.48, w, 3);
      letters(g, c, 0, 0, w, h, { font: FONT.sans, fill: i === chars.length - 1 ? '#d9261a' : '#16161a', fit: 0.94 });
      g.fillStyle = 'rgba(224,205,140,.85)';
      g.save(); g.translate(w / 2, 8); g.rotate(rz * 2); g.fillRect(-44, -12, 88, 30); g.restore();
    }), { glow: 0.5, gloss: 0.1, rz });
  });
  // 便利貼、馬克杯、檔案夾、滿地的紙
  for (let i = 0; i < 7; i++) m.box(0.1, 0.1, 0.003, -0.64 + roll() * 0.22 + (i % 2) * 1.05, 0.9 + roll() * 0.46, -0.37, ['#ffe066', '#ff9db5', '#8fe0c8'][i % 3], { rz: (roll() - 0.5) * 0.3, glow: 0.05 });
  m.lathe([[0.001, 0], [0.036, 0], [0.038, 0.085], [0.032, 0.085], [0.03, 0.01], [0.001, 0.01]], 0.56, 0.76, 0.2, '#e8e4d8', { gloss: 0.8 });
  for (let i = 0; i < 4; i++) m.box(0.055, 0.28, 0.2, -0.62 + i * 0.062, 0.76, -0.2, ['#284f8f', '#a3282c', '#284f8f', '#2f6d4a'][i], { gloss: 0.4, rz: i === 3 ? -0.18 : 0 });
  for (let i = 0; i < 24; i++) m.box(0.15, 0.002, 0.21, -0.95 + roll() * 1.9, 0.001 + i * 0.0014, 0.44 + roll() * 0.66, '#eeece2', { ry: roll() * 3, rz: (roll() - 0.5) * 0.1, rx: (roll() - 0.5) * 0.14 });
  // 兇器
  const bat = (t: number): number => (t < 0.06 ? 0.021 : t < 0.42 ? 0.0135 : 0.0135 + 0.021 * Math.min(1, (t - 0.42) / 0.4));
  m.tube([[0.93, 0.02, 0.62], [0.84, 0.46, 0.42], [0.755, 0.9, 0.22]], bat, (t) => (t < 0.34 ? '#26262a' : '#d8a763'), { gloss: 0.7 }, 60, 14);
  m.ball(0.033, 0.755, 0.9, 0.22, '#d8a763', { gloss: 0.7 }, [1, 1, 1], 12);
};

/* ================= 彈道對決：點了燈的剪紙盒 ================= */

const artillery: Build = (m, { title }) => {
  const DARK = '#2a1020';
  m.box(1.2, 0.86, 0.6, 0, 0, -0.1, DARK, { gloss: 0.3 });
  // 正面一層層的紙山，後面透光
  const ridge = (seed: number, base: number, amp: number): Spot[] => {
    const o: Spot[] = [[-0.61, 0], [0.61, 0]];
    for (let i = 24; i >= 0; i--) {
      const x = -0.61 + (i / 24) * 1.22;
      o.push([x, base + amp * (Math.sin(x * 4.2 + seed) * 0.6 + Math.sin(x * 9.3 + seed * 2.1) * 0.26 + Math.sin(x * 17 + seed) * 0.08)]);
    }
    return o;
  };
  m.sign(1.18, 0.7, 0, 0.5, 0.204, paint(256, 160, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#ffd98a');
    sky.addColorStop(1, '#ec6b2f');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
  }), { glow: 0.8 });
  ([['#c8502c', 0.62, 0.12, 0.215, 1], ['#93312c', 0.47, 0.12, 0.25, 2.6], ['#5c1d2b', 0.33, 0.1, 0.285, 4.4], ['#2f0f1e', 0.17, 0.07, 0.32, 0.4]] as const)
    .forEach(([c, base, amp, z, seed]) => m.front(ridge(seed, base, amp), 0.012, z, c, { gloss: 0.15 }));
  // 上半：螢幕四周也是剪出來的洞
  m.box(1.2, 0.76, 0.4, 0, 0.86, -0.2, DARK, { gloss: 0.3 });
  m.place(1.08, 0.54, 0, 1.24, 0.012);
  const frame: Spot[] = [];
  for (let i = 0; i <= 30; i++) { const t = i / 30; frame.push([-0.6 + t * 1.2, 0.99 + 0.02 * Math.sin(t * 26) + 0.03 * Math.sin(t * 5)]); }
  m.front([...frame, [0.6, 0.86], [-0.6, 0.86]], 0.02, 0.03, '#1d0914', { gloss: 0.2 });
  // 頂上的太陽與山，剪影
  const sun: Spot[] = Array.from({ length: 40 }, (_, i) => [Math.cos((i / 40) * 6.2832) * 0.36 + 0.12, 1.72 + Math.sin((i / 40) * 6.2832) * 0.36] as Spot);
  m.front(sun, 0.02, -0.24, '#ffdf9a', { glow: 1.25 });
  m.group.add(puff('halo', m.power, '#ff9a3c', 1.7, 1.7, 0.12, 1.74, -0.26));
  const peaks = (base: number, amp: number, seed: number, z: number, c: string) => {
    const o: Spot[] = [[-0.6, 1.58], [0.6, 1.58]];
    for (let i = 24; i >= 0; i--) { const x = -0.6 + (i / 24) * 1.2; o.push([x, base + amp * (Math.sin(x * 5 + seed) * 0.6 + Math.sin(x * 11 + seed * 1.7) * 0.3)]); }
    m.front(o, 0.014, z, c, { gloss: 0.15 });
  };
  peaks(1.83, 0.11, 0.8, -0.12, '#a83a2b');
  peaks(1.74, 0.09, 2.9, -0.06, '#5a1a29');
  peaks(1.66, 0.05, 4.6, 0.0, '#210a16');
  // 直排題字，立在左邊的燈籠
  const tall = 0.66;
  m.box(0.2, tall + 0.04, 0.12, -0.72, 1.0, 0.06, '#1d0914', { gloss: 0.3 });
  m.sign(0.17, tall, -0.72, 1.0 + tall / 2 + 0.02, 0.124, paint(180, 700, (g, w, h) => {
    g.fillStyle = '#ffe3ad';
    g.fillRect(0, 0, w, h);
    letters(g, title, 0, 0, w, h, { font: FONT.serif, fill: '#5a1220', vertical: true, fit: 0.86, track: 0.12 });
  }), { glow: 0.9 });
  // 真的小砲
  const cannon = (x: number, z: number) => {
    m.box(0.13, 0.05, 0.2, x, 0.87, z, '#4a2a18', { gloss: 0.4 });
    for (const s of [-1, 1]) m.add(new CylinderGeometry(0.062, 0.062, 0.022, 20), '#7a4a22', { gloss: 0.5, rz: Math.PI / 2 }, x + s * 0.08, 0.92, z + 0.01);
    m.tube([[x - 0.09, 0.915, z + 0.02], [x + 0.02, 1.0, z + 0.05], [x + 0.13, 1.08, z + 0.08]], (t) => 0.04 - t * 0.012, '#c8963a', { gloss: 1 }, 20, 16);
  };
  cannon(0.4, 0.12);
  m.box(0.7, 0.03, 0.18, -0.16, 0.86, 0.13, '#4b1a2a', { gloss: 0.5 });
  button(m, -0.02, 0.892, 0.14, '#e8412a', 0.035);
  joystick(m, -0.26, 0.89, 0.13, '#ffd98a');
};

/* ================= 狼煙：掛起來的手卷，旁邊一盆火 ================= */

const beacon: Build = (m, { title }) => {
  const WOOD = '#4a2c1a', PAPER = '#e6dcc4';
  for (const s of [-1, 1]) {
    m.box(0.09, 0.08, 0.6, s * 0.74, 0, 0, WOOD, { gloss: 0.5 });
    m.box(0.06, 1.98, 0.06, s * 0.74, 0.06, 0, WOOD, { gloss: 0.5 });
    m.front([[s * 0.74 - 0.03, 0.08], [s * 0.74 + 0.03, 0.08], [s * 0.74 + 0.03, 0.4], [s * 0.74 - 0.03, 0.4]], 0.24, -0.12, '#38200f', { gloss: 0.5 });
  }
  m.rod([-0.86, 1.98, 0], [0.86, 1.98, 0], 0.034, WOOD, { gloss: 0.6 }, 14);
  for (const s of [-1, 1]) m.ball(0.05, s * 0.88, 1.98, 0, '#8a1c12', { gloss: 0.8 });
  // 捲軸：天地桿、裱綾、畫心
  const top = 1.93, bottom = 0.5;
  for (const y of [top, bottom]) { m.rod([-0.7, y, 0.03], [0.7, y, 0.03], 0.03, '#2b170c', { gloss: 0.7 }, 14); for (const s of [-1, 1]) m.rod([s * 0.7, y, 0.03], [s * 0.76, y, 0.03], 0.024, '#e8dfc8', { gloss: 0.9 }, 12); }
  m.sign(1.3, top - bottom, 0, (top + bottom) / 2, 0.034, paint(1040, 1144, (g, w, h) => {
    g.fillStyle = '#75664a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(40,30,16,.14)';
    for (let y = 0; y < h; y += 34) for (let x = (y / 34) % 2 ? 0 : 34; x < w; x += 68) { g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); }
    g.fillStyle = PAPER;
    g.fillRect(36, 96, w - 72, h - 236);
    // 畫心上方題字、下方遠山淡墨
    letters(g, title, 70, 112, 520, 250, { font: FONT.brush, weight: 400, fill: '#17161a', fit: 0.96, track: 0.12 });
    g.fillStyle = '#b8261a';
    g.fillRect(620, 236, 66, 66);
    letters(g, '勇', 620, 236, 66, 66, { font: FONT.kai, weight: 700, fill: PAPER, fit: 0.8 });
    const roll = dice(9);
    for (let k = 0; k < 4; k++) {
      g.fillStyle = `rgba(30,30,36,${0.1 + k * 0.09})`;
      g.beginPath();
      g.moveTo(36, h - 140);
      for (let x = 36; x <= w - 36; x += 10) g.lineTo(x, h - 236 + k * 24 - 46 * Math.abs(Math.sin(x * 0.006 + k * 1.9)) - roll() * 5);
      g.lineTo(w - 36, h - 140);
      g.fill();
    }
  }), { glow: 0.16, gloss: 0.08 });
  m.place(1.16, 0.553, 0, 1.13, 0.045, { bulge: 0 });
  // 烽火盆
  m.lathe([[0.001, 0], [0.13, 0], [0.11, 0.03], [0.045, 0.08], [0.045, 0.62], [0.09, 0.67], [0.19, 0.76], [0.2, 0.82], [0.17, 0.82], [0.12, 0.74], [0.001, 0.72]], 1.0, 0, 0.24, '#2c2a2e', { gloss: 0.55 }, 24);
  for (let i = 0; i < 6; i++) m.rod([1.0 + Math.cos(i) * 0.12, 0.78, 0.24 + Math.sin(i) * 0.12], [1.0 - Math.cos(i) * 0.05, 0.92, 0.24 - Math.sin(i) * 0.05], 0.018, '#3a2114', {}, 6);
  m.group.add(puff('flame', m.power, '#ff9a4a', 0.4, 0.62, 1.0, 1.08, 0.24), puff('flame', m.power, '#ffb45a', 0.26, 0.42, 1.04, 1.0, 0.27), puff('halo', m.power, '#ff5a1e', 1.7, 1.7, 1.0, 1.05, 0.25));
  // 兵器架上的三顆印
  m.box(0.8, 0.05, 0.28, -0.1, 0.44, 0.3, WOOD, { gloss: 0.6 });
  for (const s of [-1, 1]) m.box(0.05, 0.44, 0.22, -0.1 + s * 0.34, 0, 0.3, WOOD, { gloss: 0.5 });
  ['盾', '弓', '騎'].forEach((c, i) => {
    const x = -0.3 + i * 0.2;
    m.box(0.11, 0.11, 0.11, x, 0.49, 0.3, '#8e2318', { gloss: 0.75 });
    m.sign(0.1, 0.1, x, 0.545, 0.357, paint(96, 96, (g, w, h) => { g.fillStyle = '#8e2318'; g.fillRect(0, 0, w, h); letters(g, c, 0, 0, w, h, { font: FONT.kai, weight: 700, fill: '#f2dfc0', fit: 0.86 }); }), { glow: 0.3 });
  });
};

/* ================= 現打果汁：攤子、一台大果汁機、一顆讓你打的鈕 ================= */

const juice: Build = (m, { title }) => {
  const PINK = '#ec0a7c', CREAM = '#fff3e0', MINT = '#a8e6cf';
  m.box(1.12, 0.9, 0.6, 0, 0, -0.08, '#7cc9ae', { gloss: 0.4 });
  m.sign(1.11, 0.84, 0, 0.45, 0.224, paint(520, 400, (g, w, h) => {
    for (let y = 0; y < h; y += 40) for (let x = 0; x < w; x += 40) { g.fillStyle = MINT; g.fillRect(x, y, 40, 40); g.strokeStyle = '#6fbf9f'; g.lineWidth = 3; g.strokeRect(x, y, 40, 40); }
    // 噴到的果汁
    const roll = dice(14);
    g.fillStyle = PINK;
    for (let k = 0; k < 4; k++) {
      const cx = 60 + roll() * 400, cy = 40 + roll() * 260, R = 26 + roll() * 34;
      g.beginPath();
      for (let i = 0; i <= 28; i++) { const a = (i / 28) * 6.2832, r = R * (i % 2 ? 1 : 0.5 + roll() * 0.5); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      g.fill();
      g.fillRect(cx - 5, cy, 10, R * 2.1);
    }
  }), { gloss: 0.6 });
  m.box(1.2, 0.04, 0.72, 0, 0.9, -0.04, '#cfd6da', { gloss: 0.95 });
  for (const s of [-1, 1]) m.box(0.045, 1.02, 0.045, s * 0.54, 0.92, 0.18, '#e8e2d4', { gloss: 0.6 });
  m.box(1.1, 1.02, 0.05, 0, 0.92, -0.36, '#2f8c78', { gloss: 0.3 });
  m.box(0.92, 0.58, 0.08, 0, 0.99, -0.02, '#241326', { gloss: 0.4 });
  m.place(0.86, 0.498, 0, 1.28, 0.028);
  // 遮雨棚：一條紅一條白，前緣是半圓
  const n = 10, aw = 1.32;
  for (let i = 0; i < n; i++) {
    const x = -aw / 2 + (i + 0.5) * (aw / n), c = i % 2 ? CREAM : PINK;
    m.box(aw / n, 0.014, 0.74, x, 1.94, 0.12, c, { gloss: 0.35, glow: 0.1, rx: 0.42 });
    m.add(new CylinderGeometry(aw / n / 2, aw / n / 2, 0.012, 20), c, { gloss: 0.35, glow: 0.12, rx: Math.PI / 2 }, x, 1.79, 0.46);
  }
  m.box(1.06, 0.3, 0.05, 0, 2.06, -0.14, '#241326', { gloss: 0.5 });
  m.sign(1.02, 0.26, 0, 2.21, -0.112, paint(1100, 280, (g, w, h) => {
    g.fillStyle = PINK;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = CREAM;
    g.lineWidth = 8;
    g.strokeRect(14, 14, w - 28, h - 28);
    letters(g, title, 0, 0, w, h, { font: FONT.block, weight: 400, fill: CREAM, shadow: ['#7a0440', 0.06], fit: 0.76, track: 0.06 });
  }), { glow: 1, gloss: 0.5 });
  bulbs(m, Array.from({ length: 12 }, (_, i) => [-0.5 + (i % 6) * 0.2, i < 6 ? 2.375 : 2.05, -0.1] as [number, number, number]), '#ffe28a', 0.014, 2.4);
  // 果汁機
  const bx = -0.42, bz = 0.16;
  m.lathe([[0.001, 0], [0.1, 0], [0.105, 0.05], [0.075, 0.13], [0.001, 0.13]], bx, 0.94, bz, '#e9e6df', { gloss: 0.8 });
  m.lathe([[0.001, 0.0], [0.066, 0.0], [0.086, 0.17], [0.001, 0.17]], bx, 1.075, bz, '#ff1c8a', { gloss: 0.7, glow: 0.75 });
  m.lathe([[0.072, 0], [0.098, 0.27], [0.092, 0.27], [0.068, 0]], bx, 1.07, bz, '#e4fbff', { gloss: 1, glow: 0.06 });
  m.cyl(0.095, 0.1, 0.03, bx, 1.34, bz, '#241326', { gloss: 0.7 });
  m.tube([[bx - 0.09, 1.3, bz], [bx - 0.17, 1.27, bz], [bx - 0.17, 1.15, bz], [bx - 0.08, 1.12, bz]], 0.012, '#e4fbff', { gloss: 1 }, 24, 8);
  // 水果
  for (const [x, z, r, c] of [[0.4, 0.2, 0.06, '#ff8a1e'], [0.5, 0.14, 0.055, '#ff8a1e'], [0.45, 0.17, 0.052, '#ffc02e']] as const) m.ball(r, x, 0.94 + (c === '#ffc02e' ? 0.13 : r), z, c, { gloss: 0.6, glow: 0.06 });
  m.ball(0.075, 0.3, 1.01, 0.2, PINK, { gloss: 0.6, glow: 0.08 }, [1, 1.2, 1]);
  for (let i = 0; i < 9; i++) { const a = i * 2.4; m.add(new CylinderGeometry(0.001, 0.014, 0.06, 5), '#7fc43a', { gloss: 0.4, rz: -Math.cos(a) * 1.2, rx: Math.sin(a) * 1.2 }, 0.3 + Math.cos(a) * 0.07, 0.96 + i * 0.013, 0.2 + Math.sin(a) * 0.07); }
  // 那顆鈕
  m.cyl(0.125, 0.135, 0.04, 0.02, 0.94, 0.2, '#241326', { gloss: 0.7 }, 32);
  m.cyl(0.098, 0.106, 0.045, 0.02, 0.975, 0.2, '#f2182e', { gloss: 1, glow: 0.8 }, 32);
};

/* ================= 數獨：早餐店門口的讀報架 ================= */

const newspaper: Build = (m, { title }) => {
  const WOOD = '#7d5a35', MINT = '#8fc7ab';
  const tilt = 0.52;
  for (const s of [-1, 1]) {
    m.rod([s * 0.56, 0, 0.26], [s * 0.56, 0.86, 0.2], 0.026, WOOD, { gloss: 0.4 });
    m.rod([s * 0.56, 0, -0.4], [s * 0.56, 2.0, -0.26], 0.026, WOOD, { gloss: 0.4 });
    m.rod([s * 0.56, 0.3, 0.24], [s * 0.56, 0.3, -0.38], 0.018, WOOD, { gloss: 0.4 });
  }
  m.rod([-0.56, 0.3, -0.38], [0.56, 0.3, -0.38], 0.018, WOOD, { gloss: 0.4 });
  // 斜的板子、壓報紙的木條
  m.box(1.2, 0.84, 0.04, 0, 0.86, 0.2, MINT, { gloss: 0.5, rx: -tilt });
  const along = (d: number, off: number): [number, number] => [0.86 + Math.cos(tilt) * d + Math.sin(tilt) * off, 0.2 - Math.sin(tilt) * d + Math.cos(tilt) * off];
  const [sy, sz] = along(0.44, 0.028);
  m.place(1.0, 0.734, 0, sy, sz, { tilt, bulge: 0 });
  for (const d of [0.035, 0.81]) { const [y, z] = along(d, 0.03); m.box(1.22, 0.04, 0.03, 0, y, z, WOOD, { gloss: 0.5, rx: -tilt }); }
  // 屋頂與日光燈
  m.front([[-0.72, 1.98], [0.72, 1.98], [0.6, 2.16], [-0.6, 2.16]], 0.62, -0.4, '#5f7a6b', { gloss: 0.35 });
  m.box(0.9, 0.03, 0.05, 0, 1.945, 0.08, '#d9ddd4', { gloss: 0.5 });
  m.rod([-0.42, 1.93, 0.08], [0.42, 1.93, 0.08], 0.013, '#f4fff4', { glow: 3 }, 10);
  m.group.add(puff('halo', m.power, '#cfeee0', 1.5, 0.7, 0, 1.92, 0.1));
  // 屋簷招牌
  m.box(0.84, 0.3, 0.03, 0, 2.02, 0.23, '#2c2a26', { gloss: 0.4 });
  m.sign(0.8, 0.26, 0, 2.17, 0.248, paint(860, 280, (g, w, h) => {
    g.fillStyle = '#ddd8c8';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1e1c19';
    g.lineWidth = 10;
    g.strokeRect(16, 16, w - 32, h - 32);
    g.lineWidth = 3;
    g.strokeRect(30, 30, w - 60, h - 60);
    letters(g, title, 0, 0, w, h, { font: FONT.serif, fill: '#1e1c19', fit: 0.74, track: 0.25 });
  }), { glow: 0.75, gloss: 0.15 });
  // 用鐵鍊吊著的紅藍鉛筆，大得很誇張
  const [px, pz] = [0.76, 0.3];
  m.rod([px, 1.9, pz - 0.24], [px, 1.52, pz], 0.004, '#8b8f97', { gloss: 0.8 }, 4);
  m.rod([px, 1.52, pz], [px + 0.02, 1.08, pz + 0.02], 0.038, '#c22a22', { gloss: 0.75 }, 6);
  m.rod([px + 0.02, 1.08, pz + 0.02], [px + 0.04, 0.62, pz + 0.04], 0.038, '#23459c', { gloss: 0.75 }, 6);
  m.add(new CylinderGeometry(0.038, 0.012, 0.1, 6), '#e3c59a', { gloss: 0.4, rz: 0.04 }, px + 0.043, 0.575, pz + 0.043);
  m.add(new CylinderGeometry(0.012, 0.002, 0.035, 6), '#23459c', { rz: 0.04 }, px + 0.046, 0.51, pz + 0.046);
  // 大冰奶
  m.box(0.34, 0.03, 0.24, -0.78, 0.72, 0.2, WOOD, { gloss: 0.4 });
  m.rod([-0.62, 0.72, 0.2], [-0.56, 0.5, 0.18], 0.014, WOOD, {}, 6);
  m.lathe([[0.001, 0], [0.045, 0], [0.06, 0.17], [0.001, 0.17]], -0.78, 0.75, 0.2, '#c99a64', { gloss: 0.7, glow: 0.05 });
  m.cyl(0.062, 0.062, 0.012, -0.78, 0.92, 0.2, '#f4f2ea', { gloss: 0.7 });
  m.rod([-0.78, 0.9, 0.2], [-0.74, 1.06, 0.21], 0.007, '#e2321f', { gloss: 0.6 }, 8);
  m.stool(-0.1, 0.92, '#c8201c', 0.7);
};

/* ================= 基礎碰撞：吊在天車上的鋼箱 ================= */

const steel: Build = (m, { title }) => {
  const RED = '#a8371f', Y = '#f0b41c';
  // 門型架
  for (const s of [-1, 1]) {
    m.box(0.12, 2.12, 0.03, s * 0.68, 0, 0.12, Y, { gloss: 0.5 });
    m.box(0.12, 2.12, 0.03, s * 0.68, 0, -0.12, Y, { gloss: 0.5 });
    m.box(0.03, 2.12, 0.22, s * 0.68, 0, 0, Y, { gloss: 0.5 });
    m.box(0.3, 0.04, 0.6, s * 0.68, 0, 0, '#4a4a4e', { gloss: 0.6 });
    for (const dx of [-0.09, 0.09]) for (const z of [-0.22, 0.22]) m.cyl(0.018, 0.018, 0.03, s * 0.68 + dx, 0.04, z, '#8b8f97', { gloss: 0.8 }, 6);
  }
  m.box(1.62, 0.03, 0.24, 0, 2.12, 0, Y, { gloss: 0.5 });
  m.box(1.62, 0.13, 0.03, 0, 2.15, 0, Y, { gloss: 0.5 });
  m.box(1.62, 0.03, 0.24, 0, 2.28, 0, Y, { gloss: 0.5 });
  // 吊車與鐵鍊
  m.box(0.26, 0.12, 0.2, 0, 2.0, 0, '#3a3b40', { gloss: 0.6 });
  for (let i = 0; i < 5; i++) m.box(0.022, 0.05, 0.022, 0, 1.955 - i * 0.045, 0, '#9fa3ab', { gloss: 0.9, ry: (i % 2) * 0.8 });
  // 鋼箱，離地一點點
  m.box(1.08, 1.26, 0.66, 0, 0.42, -0.04, RED, { gloss: 0.45 });
  for (const x of [-0.5, 0.5]) for (const y of [0.42, 1.62]) m.box(0.1, 0.06, 0.7, x, y, -0.04, '#7c2413', { gloss: 0.5 });
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) screw(m, s * 0.505, 0.52 + i * 0.17, 0.295, '#c0745f');
  m.box(0.98, 0.56, 0.02, 0, 1.0, 0.285, '#1a0f0c', { gloss: 0.3 });
  m.place(0.93, 0.527, 0, 1.282, 0.302);
  // 噴漆字：重量
  m.sign(1.0, 0.5, 0, 0.71, 0.294, paint(800, 400, (g, w, h) => {
    g.fillStyle = RED;
    g.fillRect(0, 0, w, h);
    const roll = dice(2);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${roll() > 0.5 ? '40,10,4' : '220,120,90'},${roll() * 0.1})`; g.fillRect(roll() * w, roll() * h, 3 + roll() * 60, 2 + roll() * 5); }
    letters(g, '3.14159', 0, 16, w, h * 0.74, { font: FONT.block, weight: 400, fill: '#efe6d2', fit: 0.92 });
    // 模板的斷點
    g.fillStyle = RED;
    for (let x = 74; x < w; x += 104) g.fillRect(x, 0, 9, h * 0.8);
    for (let i = -1; i < 20; i++) { g.fillStyle = i % 2 ? '#17151f' : Y; g.beginPath(); g.moveTo(i * 52, h); g.lineTo(i * 52 + 52, h); g.lineTo(i * 52 + 92, h - 52); g.lineTo(i * 52 + 40, h - 52); g.fill(); }
  }), { gloss: 0.4 });
  // 工安看板當招牌
  m.box(1.12, 0.3, 0.03, 0, 1.72, 0.34, '#e8e4d8', { gloss: 0.4 });
  m.sign(1.08, 0.26, 0, 1.87, 0.358, paint(1100, 265, (g, w, h) => {
    g.fillStyle = '#0f7a4a';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(128, h / 2, 82, 0, 7); g.fill();
    g.fillStyle = '#0f7a4a';
    g.fillRect(108, h / 2 - 56, 40, 112);
    g.fillRect(72, h / 2 - 20, 112, 40);
    letters(g, title, 226, 0, w - 250, h, { font: FONT.sans, fill: '#fff', fit: 0.8 });
  }), { glow: 0.8, gloss: 0.4 });
  for (const s of [-1, 1]) m.rod([s * 0.46, 2.02, 0.35], [s * 0.4, 2.12, 0.1], 0.006, '#8b8f97', { gloss: 0.8 }, 5);
  // 被擠到牆邊的 1 公斤
  m.box(0.13, 0.13, 0.13, 0.86, 0, 0.5, '#b8bfc8', { gloss: 0.95, ry: 0.3 });
  // 天車控制盒
  m.rod([0.6, 1.9, 0.3], [0.62, 1.12, 0.36], 0.008, '#141418', {}, 6);
  m.box(0.11, 0.3, 0.08, 0.62, 0.84, 0.36, Y, { gloss: 0.6 });
  for (let i = 0; i < 3; i++) button(m, 0.62, 0.89 + i * 0.075, 0.405, ['#1f9a56', '#e2321f', '#17151f'][i], 0.018, Math.PI / 2, 0.6);
};

/* ================= 往迷宮倒水：一支大水龍頭 ================= */

const faucet: Build = (m, { title }) => {
  const CLAY = '#b0492f', LIGHT = '#dc7350';
  // 陶土盆，表面真的是凸起來的迷宮
  m.box(1.24, 0.72, 0.72, 0, 0, -0.06, CLAY, { gloss: 0.15 });
  m.sign(1.23, 0.71, 0, 0.36, 0.303, paint(660, 380, (g, w, h) => {
    g.fillStyle = CLAY;
    g.fillRect(0, 0, w, h);
    const s = 20, cols = 33, rows = 19, seen = new Uint8Array(cols * rows), roll = dice(77);
    g.fillStyle = '#7a2d1c';
    const stack: [number, number][] = [[1, 1]];
    seen[cols + 1] = 1;
    const open = (x: number, y: number) => g.fillRect(x * s, y * s, s, s);
    open(1, 1);
    while (stack.length) {
      const [x, y] = stack[stack.length - 1];
      const ways = [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([dx, dy]) => x + dx > 0 && y + dy > 0 && x + dx < cols && y + dy < rows && !seen[(y + dy) * cols + x + dx]);
      if (!ways.length) { stack.pop(); continue; }
      const [dx, dy] = ways[Math.floor(roll() * ways.length)];
      seen[(y + dy) * cols + x + dx] = 1;
      open(x + dx / 2, y + dy / 2);
      open(x + dx, y + dy);
      stack.push([x + dx, y + dy]);
    }
  }), { gloss: 0.15 });
  const tilt = 0.62;
  m.box(1.24, 0.72, 0.09, 0, 0.68, 0.24, LIGHT, { gloss: 0.2, rx: -tilt });
  const d = 0.37, off = 0.095;
  m.place(1.12, 0.56, 0, 0.68 + Math.cos(tilt) * d + Math.sin(tilt) * off * 0.5, 0.24 - Math.sin(tilt) * d + Math.cos(tilt) * off * 0.5, { tilt, bulge: 0 });
  // 水管從牆上出來，彎到盆子上面
  const PIPE = '#c9ced4';
  m.tube([[0.34, 0.6, -0.46], [0.34, 1.5, -0.46], [0.34, 1.86, -0.44], [0.3, 2.0, -0.3], [0.16, 2.03, -0.12], [0.02, 1.98, 0.0], [0, 1.82, 0.03]], 0.06, PIPE, { gloss: 1 }, 90, 18);
  m.cyl(0.082, 0.082, 0.06, 0, 1.76, 0.03, '#a7adb5', { gloss: 1 }, 22);
  m.cyl(0.085, 0.085, 0.09, 0.3, 1.93, -0.32, '#a7adb5', { gloss: 1, rx: 0.5 }, 22);
  // 水龍頭把手
  m.cyl(0.02, 0.02, 0.14, 0.26, 2.05, -0.24, PIPE, { gloss: 1 }, 12);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.2832; m.ball(0.052, 0.26 + Math.cos(a) * 0.088, 2.2, -0.24 + Math.sin(a) * 0.088, '#2a6fb8', { gloss: 0.9, glow: 0.12 }, [1, 0.6, 1], 12); }
  m.ball(0.06, 0.26, 2.2, -0.24, '#2a6fb8', { gloss: 0.9 }, [1, 0.6, 1], 12);
  // 水
  m.group.add(puff('water', m.power, '#5fd0e8', 0.1, 0.72, 0, 1.41, 0.03), puff('halo', m.power, '#4ac6e0', 0.7, 0.42, 0, 1.08, 0.08));
  // 招牌：陶片，寫成兩行，讓開水柱
  m.box(0.66, 0.46, 0.05, -0.44, 1.5, -0.3, LIGHT, { gloss: 0.2, rz: 0.04 });
  m.sign(0.62, 0.42, -0.447, 1.73, -0.272, paint(740, 500, (g, w, h) => {
    g.fillStyle = LIGHT;
    g.fillRect(0, 0, w, h);
    const half = Math.ceil(title.length / 2);
    [title.slice(0, half), title.slice(half)].forEach((line, i) => letters(g, line, 0, i * h * 0.48 + 8, w, h * 0.48, { font: FONT.round, fill: '#241a5c', outline: [['#f0a078', 0.1]], fit: 0.92 }));
  }), { glow: 0.62, gloss: 0.2, rz: 0.04 });
  for (const x of [-0.7, -0.18]) m.rod([x, 1.52, -0.33], [x, 0.7, -0.4], 0.015, '#7a2d1c', {}, 6);
};

/* ================= 皮克敏計時器：一朵會倒數的菇 ================= */

const mushroom: Build = (m, { title }) => {
  m.lathe([[0.001, 0], [0.42, 0], [0.4, 0.05], [0.3, 0.09], [0.001, 0.09]], 0, 0, -0.02, '#4a6b2c', { gloss: 0.2 });
  m.lathe([[0.26, 0.05], [0.29, 0.2], [0.27, 0.7], [0.3, 1.1], [0.36, 1.34]], 0, 0, -0.04, '#f0e4cc', { gloss: 0.35 }, 36);
  m.box(0.62, 0.44, 0.1, 0, 0.86, 0.24, '#2c2320', { gloss: 0.6 });
  m.place(0.56, 0.35, 0, 1.085, 0.296);
  // 菇傘與斑點
  const cap: [number, number][] = [[0.3, 1.32], [0.6, 1.36], [0.68, 1.44], [0.64, 1.58], [0.5, 1.76], [0.3, 1.88], [0.001, 1.93]];
  m.lathe(cap, 0, 0, -0.04, '#c9291f', { gloss: 0.75, glow: 0.1 }, 40);
  m.lathe([[0.3, 1.315], [0.6, 1.355]], 0, 0, -0.04, '#f6d9b8', { glow: 0.5 }, 40);
  for (const [a, h, r] of [[1.57, 1.56, 0.1], [0.75, 1.62, 0.075], [2.4, 1.64, 0.085], [1.95, 1.77, 0.06], [1.15, 1.79, 0.065], [0.15, 1.52, 0.07], [3.0, 1.5, 0.065]]) {
    const R = h < 1.6 ? 0.63 : h < 1.7 ? 0.585 : 0.46;
    m.ball(r, Math.cos(a) * R, h, -0.04 + Math.sin(a) * R, '#fff6e4', { gloss: 0.4, glow: 0.2 }, [1, 1, 0.42], 14);
  }
  m.sign(0.62, 0.15, 0, 0.72, 0.285, paint(760, 184, (g, w, h) => {
    g.fillStyle = '#2f5a24';
    g.fillRect(0, 0, w, h);
    letters(g, title, 0, 0, w, h, { font: FONT.round, fill: '#fff6d8', fit: 0.88 });
  }), { glow: 0.6, gloss: 0.4 });
  // 小菇
  for (const [x, z, s] of [[-0.46, 0.34, 0.6], [0.48, 0.28, 0.45], [-0.58, 0.18, 0.38]]) {
    m.cyl(0.05 * s, 0.07 * s, 0.24 * s, x, 0, z, '#f0e4cc', { gloss: 0.3 }, 12);
    m.lathe([[0.17 * s, 0.22 * s], [0.18 * s, 0.26 * s], [0.12 * s, 0.35 * s], [0.001, 0.39 * s]], x, 0, z, '#e0702a', { gloss: 0.6, glow: 0.1 }, 18);
  }
};

/* ================= 停車位置記錄器：繳費機與柵欄 ================= */

const parking: Build = (m, { title }) => {
  const BLUE = '#1d5fc4', Y = '#f2b81d';
  m.box(0.74, 0.09, 0.66, 0, 0, 0, '#8d8a80', { gloss: 0.15 });
  m.box(0.56, 1.36, 0.42, 0, 0.09, -0.02, '#d9dbd8', { gloss: 0.55 });
  m.box(0.6, 0.62, 0.46, 0, 0.92, 0, Y, { gloss: 0.6 });
  m.box(0.52, 0.36, 0.02, 0, 1.13, 0.235, '#121317', { gloss: 0.6 });
  m.place(0.48, 0.3, 0, 1.31, 0.25);
  // 吐票口、投幣口、數字鍵
  m.box(0.18, 0.05, 0.02, -0.14, 1.0, 0.236, '#17181c', { gloss: 0.6 });
  m.box(0.13, 0.002, 0.07, -0.14, 1.028, 0.27, '#f6f4ec', { rx: 0.4, glow: 0.2 });
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m.box(0.03, 0.028, 0.014, 0.08 + c * 0.04, 0.975 + r * 0.038, 0.236, '#e8e8e4', { gloss: 0.5 });
  m.sign(0.52, 0.42, 0, 0.5, 0.194, paint(520, 420, (g, w, h) => {
    g.fillStyle = '#d9dbd8';
    g.fillRect(0, 0, w, h);
    for (let i = -8; i < 12; i++) { g.fillStyle = i % 2 ? '#17181c' : Y; g.beginPath(); g.moveTo(i * 60, h); g.lineTo(i * 60 + 60, h); g.lineTo(i * 60 + 120, h - 60); g.lineTo(i * 60 + 60, h - 60); g.fill(); }
    letters(g, title.length > 4 ? title.slice(0, Math.ceil(title.length / 2)) : title, 0, 20, w, 130, { font: FONT.sans, fill: '#17181c', fit: 0.9 });
    if (title.length > 4) letters(g, title.slice(Math.ceil(title.length / 2)), 0, 160, w, 130, { font: FONT.sans, fill: '#17181c', fit: 0.9 });
  }), { gloss: 0.4, glow: 0.12 });
  // P 字燈箱
  m.rod([0, 1.5, -0.05], [0, 1.72, -0.05], 0.03, '#8b8f97', { gloss: 0.8 });
  m.box(0.5, 0.5, 0.12, 0, 1.7, -0.05, '#e8ecef', { gloss: 0.5 });
  m.sign(0.46, 0.46, 0, 1.95, 0.014, paint(256, 256, (g, w, h) => {
    g.fillStyle = BLUE;
    g.fillRect(0, 0, w, h);
    letters(g, 'P', 0, 0, w, h, { font: 'Arial, Helvetica', fill: '#fff', fit: 0.9 });
  }), { glow: 1.05, gloss: 0.5 });
  // 柵欄
  m.box(0.2, 0.92, 0.24, 0.52, 0.0, -0.04, Y, { gloss: 0.5 });
  const len = 1.5;
  for (let i = 0; i < 8; i++) m.box(len / 8, 0.085, 0.03, 0.62 + (i + 0.5) * (len / 8), 0.84, 0.06, i % 2 ? '#f4f2ea' : '#d8281c', { gloss: 0.5, glow: i % 2 ? 0 : 0.15 });
  m.ball(0.035, 0.62 + len, 0.88, 0.08, '#ff3a22', { glow: 2.2 });
  // 三角錐
  m.box(0.26, 0.02, 0.26, -0.56, 0, 0.42, '#d8481c', { gloss: 0.4 });
  m.cyl(0.022, 0.1, 0.42, -0.56, 0.02, 0.42, '#e85a22', { gloss: 0.45 }, 20);
  m.cyl(0.05, 0.068, 0.09, -0.56, 0.2, 0.42, '#f4f2ea', { gloss: 0.6 }, 20);
};

/* ================= 我看看就好：百貨地下街的一張試吃台 ================= */

const tasting: Build = (m, { title, color }) => {
  const RED = '#d8281c', CREAM = '#fff4df', WOOD = '#c98f52', STEEL = '#d5dade';
  // 黃桌巾：垂到快碰地，下襬是一排圓弧
  m.box(1.24, 0.78, 0.6, 0, 0.1, -0.06, color, { gloss: 0.3, glow: 0.06 });
  m.box(1.3, 0.04, 0.68, 0, 0.88, -0.05, '#ffe27a', { gloss: 0.5, glow: 0.08 });
  for (let i = 0; i < 9; i++) m.add(new CylinderGeometry(0.069, 0.069, 0.012, 20), color, { gloss: 0.3, glow: 0.08, rx: Math.PI / 2 }, -0.55 + i * 0.1375, 0.11, 0.236);
  for (const s of [-1, 1]) m.box(0.05, 0.1, 0.05, s * 0.54, 0, 0.16, '#3a2a1c', {});
  m.sign(0.56, 0.56, 0, 0.52, 0.245, paint(320, 320, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.fillStyle = RED;
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.46, 0, 7);
    g.fill();
    letters(g, '免費', 0, h * 0.12, w, h * 0.34, { font: FONT.round, fill: CREAM, fit: 0.52 });
    letters(g, '試吃', 0, h * 0.44, w, h * 0.46, { font: FONT.round, fill: CREAM, fit: 0.74 });
  }), { gloss: 0.4, glow: 0.16 });
  // 小螢幕電視擱在桌上
  m.box(0.82, 0.62, 0.1, 0, 0.94, -0.12, '#3b2a63', { gloss: 0.6 });
  m.place(0.72, 0.54, 0, 1.25, -0.064);
  // 插著牙籤的試吃盤：肉乾、麻糬、鮮乳、柳丁，照四個攤位的顏色
  const pick = (x: number, z: number, h: number, tip: string) => {
    m.cyl(0.004, 0.004, h, x, 0.93, z, '#f1d9a8', {}, 6);
    m.ball(0.012, x, 0.93 + h, z, tip, { glow: 0.5, gloss: 0.8 }, [1, 1, 1], 8);
  };
  const tray = (x: number, tip: string, food: (x: number, z: number, i: number) => void) => {
    m.cyl(0.13, 0.115, 0.018, x, 0.92, 0.17, STEEL, { gloss: 0.9 }, 28);
    [[-0.055, -0.035], [0.05, -0.045], [0, 0.02], [-0.06, 0.05], [0.062, 0.045]].forEach(([dx, dz], i) => {
      food(x + dx, 0.17 + dz, i);
      if (i < 4) pick(x + dx, 0.17 + dz, 0.085 + (i % 2) * 0.015, tip);
    });
  };
  tray(-0.46, '#ffd23a', (x, z, i) => m.box(0.062, 0.024, 0.048, x, 0.937, z, i % 2 ? '#a8281c' : '#c4391f', { gloss: 0.7, glow: 0.1, ry: i * 0.9 }));
  tray(-0.155, RED, (x, z, i) => m.ball(0.033, x, 0.962, z, i % 2 ? '#ffd8e2' : '#ff8fb0', { gloss: 0.35, glow: 0.12 }, [1, 0.85, 1], 12));
  tray(0.155, '#ffd23a', (x, z) => {
    m.cyl(0.032, 0.025, 0.062, x, 0.938, z, '#2453d6', { gloss: 0.6, glow: 0.1 }, 14);
    m.cyl(0.027, 0.027, 0.006, x, 0.999, z, '#ffffff', { glow: 0.35 }, 14);
  });
  tray(0.46, '#3aa84a', (x, z, i) => {
    m.add(new CylinderGeometry(0.04, 0.04, 0.02, 18), '#ff8a12', { gloss: 0.6, glow: 0.14, rx: 1.15, ry: i * 0.7 }, x, 0.968, z);
    m.add(new CylinderGeometry(0.029, 0.029, 0.022, 18), '#ffc04a', { gloss: 0.6, glow: 0.2, rx: 1.15, ry: i * 0.7 }, x, 0.968, z);
  });
  // 紅白條紋的尖頂遮陽棚，四根細柱
  for (const s of [-1, 1]) for (const z of [-0.3, 0.3]) m.cyl(0.018, 0.018, 2.02, s * 0.68, 0, z, STEEL, { gloss: 0.85 }, 10);
  const half = 0.76, rise = 0.28, eave = 2.01, n = 6, tilt = Math.atan2(rise, half), run = Math.hypot(half, rise);
  const roof = (x: number) => eave + rise * (1 - Math.abs(x) / half);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const x = s * ((i + 0.5) * half) / n, c = i % 2 ? CREAM : RED;
    m.box(run / n + 0.002, 0.022, 0.8, x, roof(x), 0.05, c, { gloss: 0.35, glow: 0.16, rz: -s * tilt });
    // 前緣垂下來的三角旗邊，顏色跟著上面那一條
    const x0 = (s * i * half) / n, x1 = (s * (i + 1) * half) / n;
    const edge: Spot[] = [[x0, roof(x0)], [x1, roof(x1)], [(x0 + x1) / 2, roof((x0 + x1) / 2) - 0.12]];
    m.front(s > 0 ? edge.reverse() : edge, 0.012, 0.445, c, { gloss: 0.35, glow: 0.2 });
  }
  m.ball(0.04, 0, roof(0) + 0.05, 0.05, '#ffd23a', { glow: 0.9, gloss: 0.9 });
  // 招牌掛在棚子下面
  for (const s of [-1, 1]) m.rod([s * 0.4, 1.9, 0.38], [s * 0.4, roof(0.4), 0.38], 0.006, STEEL, { gloss: 0.8 });
  m.box(1.12, 0.3, 0.04, 0, 1.62, 0.36, '#ffffff', { gloss: 0.5 });
  m.sign(1.08, 0.27, 0, 1.77, 0.383, paint(1080, 270, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    letters(g, title, 0, 0, w, h, { font: FONT.round, fill: RED, fit: 0.88 });
  }), { glow: 0.95, gloss: 0.5 });
  bulbs(m, Array.from({ length: 9 }, (_, i) => [-0.52 + i * 0.13, 1.945, 0.39] as [number, number, number]), '#ffe9a0', 0.012, 2.2);
  // 腳邊：花錢買回家的紙袋，旁邊那張百元鈔快飛走了
  for (const [x, z, h, ry] of [[-0.6, 0.38, 0.27, 0.35], [-0.46, 0.46, 0.2, -0.25]]) {
    m.box(0.17, h, 0.1, x, 0, z, WOOD, { gloss: 0.2, ry });
    m.box(0.09, 0.05, 0.008, x, h, z, '#7a5028', { ry });
  }
  m.box(0.2, 0.004, 0.1, 0.52, 0.005, 0.52, '#e4574a', { glow: 0.3, ry: 0.5 });
};

export const SHAPES = { standard, tasting, breakout, oracle, pachinko, stairs, tactics, tetris, defense, snake, office, artillery, beacon, juice, newspaper, steel, faucet, mushroom, parking };
export type ShapeName = keyof typeof SHAPES;

export function build(shape: ShapeName, brief: Brief): Model {
  const m = new Model();
  SHAPES[shape](m, brief);
  return m.build();
}
