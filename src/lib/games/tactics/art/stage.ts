/**
 * 彩樓：夜裡的廟口、屋頂、金漆木雕、台板、柱子、台裙。
 * 全部是不會動的東西，換尺寸時畫一次存起來；會動的（燈籠、觀眾）在 scene.ts。
 */
import { createRng } from '@/lib/kit/rng';
import { COLS, ROWS, type Pos } from '../core';
import { GOLD, INK, curl, dot, gilt, linear, radial, type G } from './brush';
import { project, quad, type Layout } from './layout';

const RED = ['#5a0d08', '#8f1a0e', '#c22b18'] as const;

/** 金箔木雕：同一組捲草描三次——陰影、本色、反光——就會浮起來 */
export function carve(g: G, x: number, y: number, w: number, h: number, seed: number, size = h * 0.42, base = '#3a0a08'): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = base;
  g.fillRect(x, y, w, h);
  const n = Math.max(2, Math.round(w / (size * 1.5)));
  const rows = Math.max(1, Math.round(h / (size * 2)));
  const strokes: [number, number, number, number, number][] = [];
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i <= n; i++) {
      // 左右對稱，廟裡的東西都是對稱的
      const k = i / n;
      const side = k < 0.5 ? 1 : -1;
      const wob = createRng(seed + r * 50 + Math.round(Math.min(k, 1 - k) * n)).next();
      strokes.push([x + k * w, y + ((r + 0.5) / rows) * h + (i % 2 ? 1 : -1) * size * 0.16, size * (0.78 + wob * 0.34), side * (i % 2 ? 1 : -1), side > 0 ? wob * 2 : Math.PI - wob * 2]);
    }
  }
  const pass = (dx: number, dy: number, width: number, color: string | CanvasGradient) => {
    g.save();
    g.translate(dx, dy);
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = width;
    g.lineCap = 'round';
    for (const [cx, cy, r, t, a] of strokes) {
      curl(g, cx, cy, r, t, a);
      g.beginPath();
      g.ellipse(cx + Math.cos(a) * r * 1.15, cy + Math.sin(a) * r * 0.9, r * 0.34, r * 0.17, a + 0.6 * t, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  };
  const u = size / 10;
  pass(u * 0.9, u * 1.3, u * 3, '#1c0403');
  pass(0, 0, u * 2.5, linear(g, 0, y, 0, y + h, GOLD[2], GOLD[1], '#8d5518'));
  pass(-u * 0.5, -u * 0.6, u * 0.7, GOLD[3]);
    g.restore();
}

/** 金色凸邊的長條 */
function beam(g: G, x: number, y: number, w: number, h: number): void {
  g.fillStyle = linear(g, 0, y, 0, y + h, GOLD[0], GOLD[3], GOLD[2], GOLD[1], '#5d300b');
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(28,8,4,.75)';
  g.fillRect(x, y + h, w, Math.max(1, h * 0.22));
}

function framed(g: G, x: number, y: number, w: number, h: number, seed: number, rim: number, size?: number): void {
  g.fillStyle = linear(g, 0, y, 0, y + h, GOLD[3], GOLD[1], GOLD[0]);
  g.fillRect(x, y, w, h);
  carve(g, x + rim, y + rim, w - rim * 2, h - rim * 2, seed, size);
}

// ── 夜空與廟埕 ──

function night(g: G, l: Layout): void {
  const { width: w, height: h } = l;
  g.fillStyle = linear(g, 0, 0, 0, h, '#0b0a1c', '#1a1230', '#3a1626', '#1c0a10');
  g.fillRect(0, 0, w, h);
  const glow = radial(g, l.cx, h * 0.48, Math.max(w, h) * 0.62, 'rgba(255,140,50,.55)', 'rgba(196,52,30,.28)', 'rgba(60,14,30,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, w, h);
  const rng = createRng(20);
  if (l.pillar) for (const side of [-1, 1]) street(g, l, side);
  // 一串一串的燈泡，失焦
  for (const [y0, sag, n] of [[0.13, 0.1, 26], [0.27, 0.09, 22]] as const) {
    for (let i = 0; i <= n; i++) {
      const k = i / n;
      const x = k * w;
      const y = h * (y0 + sag * Math.sin(((k * 3) % 1) * Math.PI));
      const r = (l.tall ? 5 : 9) * (0.6 + rng.next() * 0.9);
      const c = rng.pick(['255,196,90', '255,120,60', '255,226,150', '120,220,200']);
      dot(g, x, y, r * 2.4, radial(g, x, y, r * 2.4, `rgba(${c},.5)`, `rgba(${c},.14)`, `rgba(${c},0)`));
      dot(g, x, y, r * 0.8, `rgba(${c},.5)`);
    }
  }
}

/** 戲台兩邊的透天厝：頂樓加蓋、水塔、還沒睡的窗戶 */
function street(g: G, l: Layout, side: number): void {
  const { width: w, height: h } = l;
  const u = l.unit;
  const rng = createRng(side < 0 ? 31 : 48);
  const edge = side < 0 ? l.mouth.left : w - l.mouth.right;
  for (const [far, base, color] of [[1, 0.5, '#241229'], [0, 0.6, '#170a18']] as const) {
    for (let x = -30 * u; x < edge; ) {
      const bw = rng.range(58, 96) * u;
      const top = h * (base + rng.range(-0.055, 0.05));
      const at = (a: number) => (side < 0 ? a : w - a);
      const box = (a: number, y: number, ww: number, hh: number) => g.fillRect(side < 0 ? at(a) : at(a) - ww, y, ww, hh);
      g.fillStyle = color;
      box(x, top, bw + 1, h - top);
      box(x - 2 * u, top, bw + 4 * u, 5 * u);
      const roof = rng.int(0, 2);
      if (roof === 0) {
        // 不鏽鋼水塔
        box(x + bw * 0.24, top - 27 * u, 24 * u, 22 * u);
        box(x + bw * 0.24 + 2 * u, top - 31 * u, 20 * u, 5 * u);
        for (const k of [2, 20]) box(x + bw * 0.24 + k * u, top - 6 * u, 2 * u, 7 * u);
      } else if (roof === 1) {
        // 鐵皮加蓋
        box(x + bw * 0.12, top - 20 * u, bw * 0.7, 21 * u);
        box(x + bw * 0.06, top - 23 * u, bw * 0.82, 4 * u);
      } else {
        box(x + bw * 0.6, top - 40 * u, 2 * u, 41 * u);
        box(x + bw * 0.6 - 9 * u, top - 38 * u, 20 * u, 2 * u);
        box(x + bw * 0.6 - 6 * u, top - 31 * u, 14 * u, 2 * u);
      }
      const cols = Math.max(2, Math.round(bw / (24 * u)));
      for (let r = 0; r < 9; r++) {
        for (let c = 0; c < cols; c++) {
          if (!rng.chance(far ? 0.3 : 0.24)) continue;
          const wx = x + ((c + 0.5) / cols) * bw - 6 * u;
          const wy = top + (18 + r * 26) * u;
          g.fillStyle = rng.pick(['rgba(255,190,96,.6)', 'rgba(255,150,70,.5)', 'rgba(170,214,206,.38)']);
          box(wx, wy, 12 * u, 13 * u);
          // 鐵窗
          g.fillStyle = color;
          box(wx + 5.4 * u, wy, 1.2 * u, 13 * u);
          box(wx, wy + 6 * u, 12 * u, 1.2 * u);
        }
      }
      x += bw + 2 * u;
    }
  }
}

// ── 屋頂 ──

function roof(g: G, l: Layout): void {
  const { cx } = l;
  const half = (l.mouth.right - l.mouth.left) / 2;
  const top = l.roof;
  const eave = l.mouth.top - (l.tall ? 34 : l.unit * 52);
  const H = eave - top;
  if (H < 20) return;
  const W = half * (l.tall ? (l.pillar ? 1.1 : 1.02) : 1.16);
  const lift = H * 0.42;
  /** 屋脊半寬。桌機要讓開右上角的選單 */
  const span = l.tall ? 0.84 : 0.64;
  const top0 = span - 0.2;
  const slope = () => {
    g.beginPath();
    g.moveTo(cx - W * top0, top + H * 0.36);
    g.quadraticCurveTo(cx, top + H * 0.56, cx + W * top0, top + H * 0.36);
    g.quadraticCurveTo(cx + W * (top0 + 0.18), top + H * 0.74, cx + W * 1.08, eave - lift * 0.72);
    g.quadraticCurveTo(cx + W * 0.9, eave + 2, cx, eave);
    g.quadraticCurveTo(cx - W * 0.9, eave + 2, cx - W * 1.08, eave - lift * 0.72);
    g.quadraticCurveTo(cx - W * (top0 + 0.18), top + H * 0.74, cx - W * top0, top + H * 0.36);
    g.closePath();
  };
  // 琉璃瓦
  slope();
  g.fillStyle = linear(g, 0, top + H * 0.36, 0, eave, '#7c1f10', '#d8551f', '#f39a3a', '#a53a14');
  g.fill();
  g.save();
  slope();
  g.clip();
  const n = l.tall ? 30 : 44;
  for (let i = 0; i <= n; i++) {
    const k = (i / n) * 2 - 1;
    const x0 = cx + k * W * top0;
    const x1 = cx + k * W * 1.08;
    g.strokeStyle = 'rgba(70,14,6,.75)';
    g.lineWidth = W / n * 0.5;
    g.beginPath();
    g.moveTo(x0, top + H * 0.3);
    g.quadraticCurveTo(cx + k * W * (top0 + 0.16), top + H * 0.72, x1, eave + 6);
    g.stroke();
    g.strokeStyle = 'rgba(255,214,130,.55)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x0 + (W / n) * 0.55, top + H * 0.3);
    g.quadraticCurveTo(cx + k * W * (top0 + 0.16) + (W / n) * 0.55, top + H * 0.72, x1 + (W / n) * 0.55, eave + 6);
    g.stroke();
  }
  g.restore();
  // 瓦當：屋簷邊一排金圓點
  for (let i = 0; i <= n; i++) {
    const k = (i / n) * 2 - 1;
    const a = Math.abs(k);
    const x = cx + k * W * 1.05;
    const y = eave - lift * 0.72 * Math.max(0, (a - 0.55) / 0.45) ** 2 + 1;
    dot(g, x, y, (W / n) * 0.72, radial(g, x - 1, y - 1, (W / n) * 0.9, GOLD[3], GOLD[1], GOLD[0]), 0.8, '#4a1a08');
  }
  // 燕尾脊：兩端翹起來再分岔
  const ridge = (y: number, t: number, spread: number, fill: string | CanvasGradient) => {
    g.beginPath();
    g.moveTo(cx - W * spread, y - lift * 0.86);
    g.quadraticCurveTo(cx - W * span * 0.71, y + t * 0.5, cx, y + t * 0.9);
    g.quadraticCurveTo(cx + W * span * 0.71, y + t * 0.5, cx + W * spread, y - lift * 0.86);
    g.lineTo(cx + W * (spread - 0.055), y - lift * 0.42);
    g.lineTo(cx + W * (spread + 0.012), y - lift * 0.3);
    g.quadraticCurveTo(cx + W * span * 0.71, y + t * 1.7, cx, y + t * 2.1);
    g.quadraticCurveTo(cx - W * span * 0.71, y + t * 1.7, cx - W * (spread + 0.012), y - lift * 0.3);
    g.lineTo(cx - W * (spread - 0.055), y - lift * 0.42);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = INK;
    g.stroke();
  };
  const ry = top + H * 0.32;
  ridge(ry, H * 0.13, span, linear(g, 0, ry - lift, 0, ry + H * 0.26, '#2aa092', '#17605a', '#0b3532'));
  ridge(ry, H * 0.06, span, gilt(g, ry - lift * 0.4, ry + H * 0.14));
  // 剪黏：一對龍護著寶珠
  for (const s of [-1, 1]) {
    g.save();
    const size = Math.min(H / 100, (W * (l.tall ? 0.86 : 0.7)) / 118);
    g.translate(cx + s * W * 0.03, ry - H * 0.02);
    g.scale(s * size, size);
    dragon(g);
    g.restore();
  }
  dot(g, cx, ry - H * 0.12, H * 0.16, radial(g, cx, ry - H * 0.12, H * 0.16, 'rgba(255,160,60,.9)', 'rgba(255,80,30,0)'));
  dot(g, cx, ry - H * 0.1, H * 0.075, radial(g, cx - 2, ry - H * 0.13, H * 0.1, '#fff2c0', '#ff7a2a', '#b81c0c'), 1.6);
}

/** 一條龍，頭朝左下的寶珠，身體往右邊屋脊爬，越後面越細。大約 110×45 */
function dragon(g: G): void {
  const spine: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i <= 34; i++) {
    const t = i / 34;
    spine.push({ x: 16 + t * 104, y: -20 + Math.sin(t * 10.5 + 0.5) * 11 * (1 - t * 0.45) - t * 9, r: 7.4 * (1 - t) ** 0.7 + 0.8 });
  }
  const tube = (extra: number, fill: string) => {
    g.fillStyle = fill;
    for (const p of spine) {
      g.beginPath();
      g.arc(p.x, p.y, p.r + extra, 0, Math.PI * 2);
      g.fill();
    }
  };
  // 背鰭像火焰
  spine.forEach((p, i) => {
    if (i % 2 || i > 32) return;
    g.beginPath();
    g.moveTo(p.x - 3.6, p.y - p.r * 0.5);
    g.quadraticCurveTo(p.x + 2, p.y - p.r - 4, p.x + 6, p.y - p.r - 9 + i * 0.12);
    g.quadraticCurveTo(p.x + 5, p.y - p.r, p.x + 4, p.y - p.r * 0.4);
    g.fillStyle = i % 4 ? '#ffcf5a' : '#f0482a';
    g.fill();
    g.lineWidth = 1.2;
    g.strokeStyle = INK;
    g.stroke();
  });
  tube(1.6, INK);
  tube(0, '#178a7a');
  for (const p of spine) dot(g, p.x + 0.5, p.y + p.r * 0.42, p.r * 0.46, '#f6d98a');
  g.strokeStyle = 'rgba(4,50,48,.7)';
  g.lineWidth = 1;
  spine.forEach((p, i) => {
    if (i % 2) return;
    g.beginPath();
    g.arc(p.x, p.y - p.r * 0.3, p.r * 0.6, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
  });
  const part = (d: string, fill: string, width = 1.7) => {
    const q = new Path2D(d);
    g.fillStyle = fill;
    g.fill(q);
    g.lineWidth = width;
    g.strokeStyle = INK;
    g.lineJoin = 'round';
    g.stroke(q);
  };
  g.save();
  g.translate(13, -20);
  part('M4,-6 C14,-16 18,-22 28,-22 C22,-17 22,-13 24,-8 C28,-9 31,-7 33,-4 C26,-3 22,0 19,6 C16,10 8,10 4,6 Z', '#f0482a');
  part('M0,-9 C2,-19 9,-25 15,-26 C11,-20 10,-15 9,-8 Z', '#ffe08a');
  part('M10,-8 C2,-14 -8,-10 -10,-6 C-16,-9 -23,-8 -24,-3 C-23,1 -16,1 -12,1 L-19,7 C-14,12 -3,12 4,9 C12,7 15,-2 10,-8 Z', '#1fa08d');
  part('M-13,1.4 L-17,6.4 C-12,8 -8,5 -5,1.6 Z', '#7d1410', 1.2);
  for (const x of [-20, -16]) part(`M${x},0 l1.4,4 l2,-3.6 Z`, '#fff', 0.8);
  dot(g, -3, -5.4, 3.5, '#fff', 1.3);
  dot(g, -4, -5, 1.6, INK);
  dot(g, -21, -5, 1.5, INK);
  g.strokeStyle = '#ffe08a';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-20, 1);
  g.bezierCurveTo(-30, 2, -30, 10, -36, 5);
  g.stroke();
  g.restore();
}

// ── 後台的牆 ──

function backWall(g: G, l: Layout): void {
  const { left, right, top } = l.mouth;
  const y1 = l.back;
  const H = y1 - top;
  const W = right - left;
  g.fillStyle = linear(g, 0, top, 0, y1, '#2c0706', RED[0], '#7a160c');
  g.fillRect(left, top, W, H + 2);
  const u = l.unit;
  const base = y1 - H * 0.09;
  // 中堂：海水江崖捧日
  const cw = W * (l.tall ? 0.36 : 0.38);
  const x0 = l.cx - cw / 2;
  const y0 = top + H * 0.18;
  g.fillStyle = gilt(g, y0, base);
  g.fillRect(x0 - 4 * u, y0 - 4 * u, cw + 8 * u, base - y0 + 4 * u);
  g.save();
  g.beginPath();
  g.rect(x0, y0, cw, base - y0);
  g.clip();
  g.fillStyle = linear(g, 0, y0, 0, base, '#0f3a3c', '#1f6a63', '#7a5a22');
  g.fillRect(x0, y0, cw, base - y0);
  const sun = (base - y0) * 0.3;
  const sy = base - (base - y0) * 0.5;
  g.strokeStyle = 'rgba(255,214,120,.5)';
  g.lineWidth = 1.4 * u;
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    g.beginPath();
    g.moveTo(l.cx + Math.cos(a) * sun * 1.15, sy + Math.sin(a) * sun * 1.15);
    g.lineTo(l.cx + Math.cos(a) * sun * (i % 2 ? 1.5 : 1.95), sy + Math.sin(a) * sun * (i % 2 ? 1.5 : 1.95));
    g.stroke();
  }
  dot(g, l.cx, sy, sun, radial(g, l.cx - sun * 0.3, sy - sun * 0.3, sun * 1.4, '#ff8a4a', '#d02c14', '#8c140b'), 2 * u, GOLD[2]);
  for (let r = 0; r < 4; r++) {
    const wy = base - (3 - r) * sun * 0.27;
    const size = sun * 0.42;
    for (let x = x0 - size + (r % 2) * size; x < x0 + cw + size; x += size * 2) {
      for (const [k, c] of [[1, r % 2 ? '#145f63' : '#1c7a78'], [0.68, '#f0d89a'], [0.5, '#1c7a78'], [0.26, '#f0c04c']] as const) {
        g.beginPath();
        g.arc(x, wy + size * 0.45, size * k, 0, Math.PI * 2);
        g.fillStyle = c;
        g.fill();
      }
    }
  }
  g.restore();
  // 出將、入相：兩扇門掛繡簾
  for (const s of [-1, 1]) {
    const dw = W * (l.tall ? 0.2 : 0.19);
    const dx = l.cx + s * W * (l.tall ? 0.335 : 0.345) - dw / 2;
    const dy = top + H * 0.46;
    g.fillStyle = gilt(g, dy - 6 * u, base);
    g.fillRect(dx - 5 * u, dy - 5 * u, dw + 10 * u, base - dy + 5 * u);
    g.fillStyle = linear(g, dx, 0, dx + dw, 0, '#8f1a0e', '#d8371f', '#a81f10', '#d8371f', '#8f1a0e');
    g.fillRect(dx, dy, dw, base - dy);
    g.strokeStyle = 'rgba(60,6,4,.55)';
    g.lineWidth = 2 * u;
    for (let i = 1; i < 6; i++) {
      g.beginPath();
      g.moveTo(dx + (dw * i) / 6, dy);
      g.quadraticCurveTo(dx + (dw * i) / 6 + 3 * u * (i % 2 ? 1 : -1), (dy + base) / 2, dx + (dw * i) / 6, base);
      g.stroke();
    }
    g.strokeStyle = GOLD[2];
    g.lineWidth = 2 * u;
    curl(g, dx + dw / 2 - 9 * u, (dy + base) / 2, 9 * u, 1, 0);
    curl(g, dx + dw / 2 + 9 * u, (dy + base) / 2, 9 * u, -1, Math.PI);
    fringe(g, dx, dx + dw, base - 5 * u, 6 * u, 0);
  }
  // 牆腳與金線
  carve(g, left, base, W, y1 - base, 9, (y1 - base) * 0.5);
  beam(g, left, base - 2 * u, W, 3 * u);
  // 後面暗下來，前面的戲偶才跳得出來
  g.fillStyle = linear(g, 0, top, 0, y1, 'rgba(20,4,6,.72)', 'rgba(20,4,6,.3)', 'rgba(20,4,6,.38)');
  g.fillRect(left, top, W, H);
}

/** 門楣上的字，等字型載好再畫 */
export function doorNames(g: G, l: Layout, font: string): void {
  const { top, left, right } = l.mouth;
  const H = l.back - top;
  const W = right - left;
  const size = Math.max(10, H * 0.105);
  g.font = `700 ${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const [s, text] of [[-1, '出將'], [1, '入相']] as const) {
    const x = l.cx + s * W * (l.tall ? 0.335 : 0.345);
    g.fillStyle = 'rgba(255,214,120,.92)';
    g.fillText(text, x, top + H * 0.375);
  }
}

export function fringe(g: G, x0: number, x1: number, y: number, h: number, wave: number): void {
  g.lineWidth = Math.max(1, h * 0.13);
  g.strokeStyle = GOLD[1];
  const gap = Math.max(2.4, h * 0.24);
  g.beginPath();
  for (let x = x0; x <= x1; x += gap) {
    const s = wave * Math.sin((x - x0) * 0.05);
    g.moveTo(x, y + s);
    g.lineTo(x + s * 0.3, y + h + s);
  }
  g.stroke();
  g.strokeStyle = GOLD[3];
  g.lineWidth = Math.max(1, h * 0.09);
  g.beginPath();
  for (let x = x0 + gap / 2; x <= x1; x += gap * 2) {
    const s = wave * Math.sin((x - x0) * 0.05);
    g.moveTo(x, y + s);
    g.lineTo(x + s * 0.3, y + h * 0.8 + s);
  }
  g.stroke();
}

// ── 台板 ──

const poly = (g: G, pts: { x: number; y: number }[]) => {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
  g.closePath();
};

function floor(g: G, l: Layout): void {
  const { left, right } = l.mouth;
  const u = l.unit;
  // 台板兩側是空的，看得到底下黑黑的戲箱
  g.fillStyle = linear(g, 0, l.back, 0, l.front, '#160405', '#0b0203');
  g.fillRect(left, l.back, right - left, l.front - l.back + 4);
  const a = project(l, 0, 0);
  const b = project(l, COLS, 0);
  const c = project(l, COLS, ROWS);
  const d = project(l, 0, ROWS);
  // 側面的厚度
  poly(g, [a, d, { x: d.x - 0, y: d.y + 10 * u }, { x: a.x - 6 * u, y: a.y + 8 * u }]);
  poly(g, [{ x: a.x - 5 * u, y: a.y }, { x: b.x + 5 * u, y: b.y }, { x: c.x + 6 * u, y: c.y }, { x: d.x - 6 * u, y: d.y }]);
  g.fillStyle = linear(g, 0, l.back, 0, l.front, GOLD[0], GOLD[1], GOLD[2]);
  g.fill();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const q = quad(l, { x, y });
      poly(g, q);
      const odd = (x + y) % 2;
      g.fillStyle = linear(g, 0, q[0].y, 0, q[2].y, odd ? '#1f6963' : '#195a56', odd ? '#267770' : '#206a64');
      g.fill();
      // 描金的如意紋，淡淡的，不能搶標記
      const m = project(l, x + 0.5, y + 0.5);
      const w = (q[1].x - q[0].x) * 0.3;
      const h = (q[2].y - q[0].y) * 0.3;
      g.strokeStyle = 'rgba(214,240,214,.13)';
      g.lineWidth = 1.5 * u;
      g.beginPath();
      g.moveTo(m.x - w, m.y);
      g.quadraticCurveTo(m.x, m.y, m.x, m.y - h);
      g.quadraticCurveTo(m.x, m.y, m.x + w, m.y);
      g.quadraticCurveTo(m.x, m.y, m.x, m.y + h);
      g.quadraticCurveTo(m.x, m.y, m.x - w, m.y);
      g.stroke();
    }
  }
  // 格線：金線嵌在漆裡
  g.strokeStyle = 'rgba(8,38,38,.75)';
  g.lineWidth = 3 * u;
  const lines = (off: number) => {
    g.beginPath();
    for (let x = 0; x <= COLS; x++) {
      const p = project(l, x, 0);
      const q = project(l, x, ROWS);
      g.moveTo(p.x + off, p.y);
      g.lineTo(q.x + off, q.y);
    }
    for (let y = 0; y <= ROWS; y++) {
      const p = project(l, 0, y);
      const q = project(l, COLS, y);
      g.moveTo(p.x, p.y + off);
      g.lineTo(q.x, q.y + off);
    }
    g.stroke();
  };
  lines(0);
  g.strokeStyle = 'rgba(240,206,120,.5)';
  g.lineWidth = 1.1 * u;
  lines(-0.6 * u);
  // 燈打在台中間
  g.save();
  poly(g, [a, b, c, d]);
  g.clip();
  g.globalCompositeOperation = 'soft-light';
  g.fillStyle = radial(g, l.cx, l.back + (l.front - l.back) * 0.5, l.halfFront * 1.15, 'rgba(255,236,180,.85)', 'rgba(255,200,120,.25)', 'rgba(0,10,30,.75)');
  g.fillRect(left, l.back, right - left, l.front - l.back);
  g.globalCompositeOperation = 'source-over';
  // 後牆的影子
  g.fillStyle = linear(g, 0, l.back, 0, l.back + 34 * u, 'rgba(4,14,16,.6)', 'rgba(4,14,16,0)');
  g.fillRect(left, l.back, right - left, 34 * u);
  g.restore();
}

export function rock(g: G, l: Layout, p: Pos): void {
  // 一座小假山，戲台上常見的砌末
  const f = project(l, p.x + 0.5, p.y + 0.72);
  const s = l.unit * f.scale;
  g.save();
  g.translate(f.x, f.y);
  g.scale(s, s);
  dot(g, 0, 2, 46, 'rgba(4,14,16,.45)', 0, INK, 13);
  g.lineJoin = 'round';
  const peak = (d: string, a: string, b: string) => {
    const path = new Path2D(d);
    g.fillStyle = linear(g, 0, -80, 0, 6, a, b);
    g.fill(path);
    g.lineWidth = 2.6;
    g.strokeStyle = INK;
    g.stroke(path);
  };
  peak('M-44,4 C-46,-18 -38,-34 -28,-40 C-24,-58 -14,-74 -2,-78 C6,-66 12,-60 14,-44 C28,-44 40,-24 44,4 Z', '#7fb3a4', '#1d4f58');
  peak('M-44,4 C-40,-14 -30,-18 -22,-14 C-14,-28 2,-26 6,-12 C18,-22 36,-14 44,4 Z', '#3f8f86', '#123b44');
  g.strokeStyle = GOLD[2];
  g.lineWidth = 2;
  for (const d of ['M-26,-38 C-16,-40 -12,-50 -4,-74', 'M-14,-30 C-2,-34 4,-44 8,-54', 'M14,-42 C18,-32 26,-26 34,-22', 'M-40,-6 C-32,-12 -26,-10 -20,-4', 'M8,-8 C16,-14 24,-12 32,-4']) g.stroke(new Path2D(d));
  dot(g, 20, -48, 8, radial(g, 18, -51, 11, '#c9e06a', '#3f7a2c'), 1.8);
  dot(g, 10, -54, 7, radial(g, 8, -57, 10, '#c9e06a', '#3f7a2c'), 1.8);
  g.restore();
}

export function hole(g: G, l: Layout, p: Pos): void {
  // 台板的活門開著，看得到下面操偶師的手電筒光
  const q = quad(l, p, 0.07);
  const i = quad(l, p, 0.13);
  poly(g, q);
  g.fillStyle = gilt(g, q[0].y, q[2].y);
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = INK;
  g.stroke();
  poly(g, i);
  g.fillStyle = linear(g, 0, i[0].y, 0, i[2].y, '#050102', '#1c0606', '#3f120a');
  g.fill();
  g.save();
  g.clip();
  // 前面那片木板的厚度
  g.fillStyle = '#6b3414';
  g.fillRect(i[0].x - 10, i[0].y, i[2].x - i[0].x + 40, (i[2].y - i[0].y) * 0.2);
  g.fillStyle = 'rgba(255,190,90,.35)';
  g.fillRect(i[0].x - 10, i[0].y + (i[2].y - i[0].y) * 0.2, i[2].x - i[0].x + 40, 1.5);
  g.restore();
  // 掀起來的門板
  const [a, b] = quad(l, p, 0.07);
  const h = (q[2].y - q[0].y) * 0.52;
  poly(g, [a, b, { x: b.x + 4 * l.unit, y: b.y - h }, { x: a.x - 4 * l.unit, y: a.y - h }]);
  g.fillStyle = linear(g, 0, a.y - h, 0, a.y, '#1f5f59', '#12403d');
  g.fill();
  g.stroke();
}

// ── 前景：柱子、簾子、台裙 ──

export function paintFront(g: G, l: Layout): void {
  const { left, right, top, bottom } = l.mouth;
  const u = l.unit;
  const W = right - left;
  const side = l.pillar || Math.max(0, left);
  /** 橫眉比柱子再寬一點，像真的架在上面 */
  const over = l.pillar ? 10 * u : 0;

  // 台裙。手機的台裙是操作台，要鋪滿整個寬度
  const skirt = l.tall ? Math.max(0, left) : side;
  const y0 = l.front;
  const lipH = (bottom - y0) * (l.tall ? 1 : 0.42);
  beam(g, left - skirt, y0, W + skirt * 2, 5 * u);
  carve(g, left - skirt, y0 + 5 * u, W + skirt * 2, lipH - 5 * u, 31, (lipH - 5 * u) * 0.46);
  beam(g, left - skirt, y0 + lipH - 2 * u, W + skirt * 2, 4 * u);
  {
    // 桌圍。手機上它就是操作台的底
    const y1 = y0 + lipH + 2 * u;
    const y2 = l.height + 4;
    g.fillStyle = linear(g, left, 0, right, 0, '#6b120a', '#b32614', '#8f1a0e', '#c22b18', '#8f1a0e', '#b32614', '#6b120a');
    g.fillRect(left - skirt, y1, W + skirt * 2, y2 - y1);
    g.strokeStyle = 'rgba(40,4,4,.5)';
    g.lineWidth = 3 * u;
    for (let i = 1; i < 18; i++) {
      const x = left - skirt + ((W + skirt * 2) * i) / 18;
      g.beginPath();
      g.moveTo(x, y1);
      g.quadraticCurveTo(x + (i % 2 ? 5 : -5) * u, (y1 + y2) / 2, x, y2);
      g.stroke();
    }
    g.fillStyle = linear(g, 0, y1, 0, y1 + 16 * u, 'rgba(20,2,2,.7)', 'rgba(20,2,2,0)');
    g.fillRect(left - skirt, y1, W + skirt * 2, 16 * u);
    if (l.tall) {
      g.fillStyle = linear(g, 0, y1, 0, y2, 'rgba(24,4,6,.35)', 'rgba(24,4,6,.72)');
      g.fillRect(left - skirt, y1, W + skirt * 2, y2 - y1);
    }
    fringe(g, left - skirt, right + skirt, y1, (l.tall ? 14 : 9) * u, 0);
  }

  // 龍柱
  if (l.pillar) {
    for (const s of [-1, 1]) pillar(g, s < 0 ? left - side : right, top - 8 * u, side, y0 - top + 10 * u, s, u);
  }

  // 橫眉：雕花、吊筒、繡幔
  const beamH = l.tall ? 26 : 46 * u;
  const by = top - beamH;
  const bx = left - side - over;
  const bw = W + side * 2 + over * 2;
  const n = l.tall ? 5 : 7;
  if (l.short) {
    // 手機橫放時這裡是網站選單，留一塊暗的給字
    g.fillStyle = linear(g, 0, 0, 0, top, '#0e0510', '#2a0a0c');
    g.fillRect(bx, 0, bw, top);
  } else {
    for (let i = 0; i < n; i++) framed(g, bx + (bw * i) / n, by, bw / n + 0.5, beamH, 60 + Math.min(i, n - 1 - i), 3 * u, beamH * 0.3);
    beam(g, bx - 4 * u, by - 4 * u, bw + 8 * u, 6 * u);
  }
  beam(g, bx - 4 * u, top - 3 * u, bw + 8 * u, 6 * u);

  const drop = l.tall ? 20 : 34 * u;
  const waves = l.tall ? 6 : 8;
  for (let i = 0; i < waves; i++) {
    const x0 = left + (W * i) / waves;
    const x1 = left + (W * (i + 1)) / waves;
    g.beginPath();
    g.moveTo(x0, top + 2 * u);
    g.lineTo(x1, top + 2 * u);
    g.quadraticCurveTo((x0 + x1) / 2, top + drop * 2, x0, top + 2 * u);
    g.fillStyle = linear(g, 0, top, 0, top + drop, '#8f1a0e', '#e2432a', '#a81f10');
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = INK;
    g.stroke();
    // 金穗沿著弧線垂下來
    g.strokeStyle = GOLD[2];
    g.lineWidth = 1.5 * u;
    g.beginPath();
    for (let k = 0.05; k < 1; k += 0.05) {
      const px = x0 + (x1 - x0) * k;
      const py = top + 2 * u + 2 * k * (1 - k) * (drop * 2 - 2 * u);
      g.moveTo(px, py);
      g.lineTo(px, py + 7 * u);
    }
    g.stroke();
    g.lineWidth = 1.6 * u;
    curl(g, (x0 + x1) / 2 - 7 * u, top + drop * 0.42, 6 * u, 1);
    curl(g, (x0 + x1) / 2 + 7 * u, top + drop * 0.42, 6 * u, -1, Math.PI);
  }
  // 吊筒：倒掛的蓮花
  for (let i = 0; i <= waves; i++) {
    const x = left + (W * i) / waves;
    const s = (l.tall ? 0.62 : 1) * u;
    g.save();
    g.translate(x, top - 2 * u);
    g.scale(s, s);
    for (const [px, r] of [[-9, 0.5], [9, -0.5], [0, 0]]) {
      g.save();
      g.translate(px * 0.6, 16);
      g.rotate(r);
      g.beginPath();
      g.moveTo(0, -14);
      g.quadraticCurveTo(12, 2, 0, 20);
      g.quadraticCurveTo(-12, 2, 0, -14);
      g.fillStyle = gilt(g, -14, 20);
      g.fill();
      g.lineWidth = 1.8;
      g.strokeStyle = INK;
      g.stroke();
      g.restore();
    }
    dot(g, 0, 40, 5, radial(g, -1, 38, 7, '#ff9d7a', '#c22413'), 1.6);
    g.restore();
  }
}

function pillar(g: G, x: number, y: number, w: number, h: number, s: number, u: number): void {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = linear(g, x, 0, x + w, 0, '#4a0a06', '#c22b18', '#e8573a', '#a81f10', '#3a0705');
  g.fillRect(x, y, w, h);
  // 盤龍：一條金帶子繞著柱子往上，背鰭朝外
  const turns = h / (w * 2.1);
  for (const [dx, dy, width, color] of [
    [2.4, 3.4, 15, '#2a0503'],
    [0, 0, 13, GOLD[1]],
    [-1.6, -2, 5, GOLD[3]],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = width * u;
    g.lineCap = 'round';
    for (let t = 0; t < turns; t++) {
      const y0 = y + h - t * w * 2.1;
      g.beginPath();
      g.moveTo(x - 6 * u + dx * u, y0 + dy * u);
      g.bezierCurveTo(x + w * 0.4 + dx * u, y0 - w * 0.1, x + w * 0.6, y0 - w * 0.8, x + w + 6 * u + dx * u, y0 - w * 0.95 + dy * u);
      g.stroke();
    }
  }
  g.fillStyle = GOLD[2];
  for (let t = 0; t < turns; t++) {
    const y0 = y + h - t * w * 2.1;
    for (let i = 0; i < 6; i++) {
      const k = (i + 0.5) / 6;
      const px = x + w * k;
      const py = y0 - w * (0.06 + 0.9 * k * k * (3 - 2 * k)) - 7 * u;
      g.beginPath();
      g.moveTo(px - 4 * u, py + 3 * u);
      g.lineTo(px + 1 * u, py - 8 * u);
      g.lineTo(px + 5 * u, py + 1 * u);
      g.fill();
    }
    g.strokeStyle = GOLD[2];
    g.lineWidth = 2.2 * u;
    curl(g, x + w * 0.5, y0 - w * 1.52, 10 * u, s, s > 0 ? 0 : Math.PI);
  }
  g.fillStyle = linear(g, x, 0, x + w, 0, 'rgba(20,0,0,.6)', 'rgba(0,0,0,0)', 'rgba(255,220,160,.12)', 'rgba(20,0,0,.6)');
  g.fillRect(x, y, w, h);
  g.restore();
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.strokeRect(x, y, w, h);
  beam(g, x - 5 * u, y + h - 20 * u, w + 10 * u, 8 * u);
  beam(g, x - 8 * u, y + h - 10 * u, w + 16 * u, 10 * u);
}

export function paintBack(g: G, l: Layout, holes: Pos[]): void {
  night(g, l);
  roof(g, l);
  backWall(g, l);
  floor(g, l);
  for (const p of holes) hole(g, l, p);
}
