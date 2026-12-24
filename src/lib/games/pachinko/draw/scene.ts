/**
 * 整台機器的畫面。版面算一次，不會動的先畫在快取裡，每一格只疊會動的。
 *   drawFace(g, …)   正面：壓克力、彩燈、液晶、鋼珠
 *   drawFilm(g, …)   看穿之後：同一台機器的 X 光片
 */
import { SCREEN } from '../boards';
import { BALL, CX, CY, LANE, PIN, R, type Ball, type Segment, type Vec } from '../physics';
import type { Session, Ticket } from '../session';
import { drawBackstage, drawScreen, text } from './screen';
import { bulb, drawSign, drawSignFilm, drawSignLive, haloSprite } from './sign';
import { FILM, INK, THEMES } from './theme';

type G = CanvasRenderingContext2D;
type Make = (w: number, h: number) => HTMLCanvasElement;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  w: number;
  h: number;
  wide: boolean;
  /** 盤面座標 → 畫面：x = bx + 盤面x * k */
  bx: number;
  by: number;
  k: number;
  /** 珠盤（放鋼珠的那一槽） */
  tray: Box;
  /** 招牌 */
  sign: Box;
  /** 招牌以下、給按鈕和劇本用的地方。頁面的 CSS 也照這個排 */
  panel: Box;
  /** 桌機版按鈕與字要放大幾倍（1280×800 是 1） */
  unit: number;
}

/** 頂端細條的高度，和 shell.css 的 --shell-bar-h 一致 */
const BAR = 52;

export function layoutOf(w: number, h: number): Layout {
  const wide = w >= 700 && w > h * 1.05;
  if (wide) {
    // 手機橫著拿：高度只夠放盤面，招牌省掉、珠盤壓扁
    const low = h < 520;
    const trayH = low ? 34 : 66;
    const d = Math.min(h - BAR - trayH - (low ? 24 : 34), w * 0.53, 980);
    const k = d / (2 * R);
    // 太寬的螢幕就把整台機器放中間
    const side = Math.min(w * 0.4, d * (low ? 1.25 : 0.86));
    const gap = Math.max(34, w * 0.03);
    const cx = Math.max(d / 2 + 34, (w - d - gap - side) / 2 + d / 2);
    const cy = BAR + d / 2 + 2;
    const x = cx + d / 2 + gap;
    const pw = Math.min(side, w - x - 24);
    const signH = low ? 0 : Math.min(h * 0.19, pw * 0.33);
    const y = low ? BAR + 4 : BAR + 12 + signH + 18;
    return {
      w, h, wide, k,
      bx: cx - CX * k,
      by: cy - CY * k,
      tray: { x: cx - d / 2 - 6, y: h - trayH - 6, w: d + 12, h: trayH - 10 },
      sign: { x, y: BAR + 12, w: pw, h: signH },
      panel: { x, y, w: pw, h: h - y },
      unit: Math.min(pw / 512, (h - y - 92) / 420, 1.4),
    };
  }
  // 盤面外還有一圈燈座（約盤面的 8%），兩邊都要留得下，上面也不要頂到換機台的按鈕
  const ring = 0.0425;
  const top = BAR + 46;
  const d = Math.min((w - 6) / (1 + ring * 2), (h - top - Math.max(276, h * 0.3)) / (1 + ring));
  const k = d / (2 * R);
  const cy = top + d * (ring + 0.5);
  const trayY = cy + d / 2 + 13;
  return {
    w, h, wide, k,
    bx: w / 2 - CX * k,
    by: cy - CY * k,
    tray: { x: 12, y: trayY, w: w - 24, h: 24 },
    sign: { x: 12, y: BAR - 2, w: w < 350 ? 92 : 138, h: 42 },
    panel: { x: 12, y: trayY + 34, w: w - 24, h: h - trayY - 34 },
    unit: 1,
  };
}

const circle = (g: G, x: number, y: number, r: number) => {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
};
const poly = (g: G, points: Vec[], close = true) => {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (close) g.closePath();
};
const lineOf = (g: G, s: Segment) => {
  g.moveTo(s.a[0], s.a[1]);
  g.lineTo(s.b[0], s.b[1]);
};
const angle = (deg: number) => (deg * Math.PI) / 180;

/** 道釘排成一排的每一根 */
const fencePins = ([a, b]: [Vec, Vec]): Vec[] => {
  const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6.4);
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
};

// ─────────────────────────── 外殼 ───────────────────────────

function cabinet(g: G, l: Layout, session: Session) {
  const th = THEMES[session.id];
  const cx = l.bx + CX * l.k;
  const cy = l.by + CY * l.k;
  const r = R * l.k;
  // 壓克力底：中央亮、往外暗，像背後有燈管
  const glow = g.createRadialGradient(cx, cy, r * 0.8, cx, cy, Math.max(l.w, l.h) * 0.85);
  glow.addColorStop(0, th.shellLight);
  glow.addColorStop(0.35, th.shell);
  glow.addColorStop(1, th.shellDark);
  g.fillStyle = glow;
  g.fillRect(0, 0, l.w, l.h);

  g.save();
  if (session.id === 'digipachi') coinPattern(g, l);
  else if (session.id === 'hanemono') wavePattern(g, l);
  else speakerPattern(g, l);
  g.restore();

  const top = g.createLinearGradient(0, 0, 0, BAR + 24);
  top.addColorStop(0, 'rgba(40,4,6,.62)');
  top.addColorStop(0.6, 'rgba(40,4,6,.36)');
  top.addColorStop(1, 'rgba(40,4,6,0)');
  g.fillStyle = top;
  g.fillRect(0, 0, l.w, BAR + 24);

  // 盤面外的一圈：金屬環、燈座
  circle(g, cx, cy, r + 20 * Math.min(l.k, 1.2));
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.fill();
  const ring = r + 9 * Math.min(l.k, 1.3);
  const chrome = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  ['#fff7dc', '#b98a3a', '#ffe9a8', '#7a5216', '#ffdf8f', '#8a5f1e'].forEach((c, i) => chrome.addColorStop(i / 5, c));
  circle(g, cx, cy, ring);
  g.lineWidth = 15 * Math.min(l.k, 1.3);
  g.strokeStyle = session.id === 'mix' ? '#0c0910' : chrome;
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = INK;
  circle(g, cx, cy, ring + 7.5 * Math.min(l.k, 1.3));
  g.stroke();
  tray(g, l, session);
  if (l.sign.h) drawSign(g, session.id, l.sign);
}

/** 銅錢紋（財神到） */
function coinPattern(g: G, l: Layout) {
  const s = l.wide ? 74 : 54;
  g.strokeStyle = 'rgba(255,196,84,.17)';
  g.lineWidth = 2;
  for (let y = -s; y < l.h + s; y += s) {
    for (let x = -s; x < l.w + s; x += s) {
      for (const [dx, dy] of [[0, 0], [s / 2, s / 2]]) {
        circle(g, x + dx, y + dy, s / 2);
        g.stroke();
      }
    }
  }
}

/** 磨石子（藍鵲號） */
function wavePattern(g: G, l: Layout) {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const colors = ['rgba(255,250,236,.2)', 'rgba(4,46,56,.22)', 'rgba(244,164,96,.26)', 'rgba(255,255,255,.14)'];
  for (let i = 0; i < (l.w * l.h) / 900; i++) {
    const x = next() * l.w;
    const y = next() * l.h;
    const r = 2 + next() * 7;
    const a = next() * 6;
    g.beginPath();
    for (let k = 0; k < 5; k++) {
      const t = a + (k / 5) * Math.PI * 2;
      const q = r * (0.6 + next() * 0.6);
      g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q);
    }
    g.closePath();
    g.fillStyle = colors[Math.floor(next() * colors.length)];
    g.fill();
  }
}

/** 喇叭網孔（三太子） */
function speakerPattern(g: G, l: Layout) {
  g.fillStyle = 'rgba(0,0,0,.5)';
  for (let y = 6, row = 0; y < l.h; y += 9, row++) {
    for (let x = row % 2 ? 6 : 12; x < l.w; x += 12) {
      g.beginPath();
      g.arc(x, y, 2.7, 0, 7);
      g.fill();
    }
  }
}

function tray(g: G, l: Layout, session: Session) {
  const th = THEMES[session.id];
  const { x, y, w, h } = l.tray;
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  const deep = g.createLinearGradient(0, y, 0, y + h);
  deep.addColorStop(0, '#0d0709');
  deep.addColorStop(1, '#33191a');
  g.fillStyle = deep;
  g.fill();
  g.lineWidth = l.wide ? 6 : 4;
  g.strokeStyle = th.trim;
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = INK;
  g.beginPath();
  g.roundRect(x - 4, y - 4, w + 8, h + 8, h / 2 + 4);
  g.stroke();
}

// ─────────────────────────── 盤面 ───────────────────────────

function field(g: G, session: Session) {
  const th = THEMES[session.id];
  g.save();
  circle(g, CX, CY, R + 0.5);
  g.clip();
  g.fillStyle = th.field;
  g.fillRect(0, 0, 440, 450);
  if (session.id === 'digipachi') fieldCai(g);
  else if (session.id === 'mix') fieldNezha(g);
  else fieldMagpie(g);

  // 軌道
  g.beginPath();
  g.arc(CX, CY, R, angle(LANE.from), angle(LANE.to + 3));
  g.arc(CX, CY, LANE.r, angle(LANE.to + 3), angle(LANE.from), true);
  g.closePath();
  g.fillStyle = 'rgba(30,10,8,.5)';
  g.fill();
  g.restore();

  // 外軌的內側陰影，盤面看起來才是凹的
  const shade = g.createRadialGradient(CX - 6, CY - 10, R * 0.86, CX, CY, R + 1);
  shade.addColorStop(0, 'rgba(20,4,4,0)');
  shade.addColorStop(1, 'rgba(20,4,4,.55)');
  circle(g, CX, CY, R + 0.5);
  g.fillStyle = shade;
  g.fill();
}

function sun(g: G, x: number, y: number, n: number, color: string, turn = 0) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * Math.PI * 2;
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * 420, y + Math.sin(a) * 420);
    g.lineTo(x + Math.cos(a + Math.PI / n) * 420, y + Math.sin(a + Math.PI / n) * 420);
  }
  g.fill();
}

function cloud(g: G, x: number, y: number, s: number, fill: string, line: string) {
  g.save();
  g.translate(x, y);
  g.scale(s, Math.abs(s));
  g.beginPath();
  g.moveTo(-40, 12);
  g.arc(-28, 2, 13, Math.PI * 0.8, Math.PI * 1.75);
  g.arc(-4, -7, 17, Math.PI * 1.1, Math.PI * 1.9);
  g.arc(23, 1, 13, Math.PI * 1.3, Math.PI * 2.2);
  g.lineTo(52, 12);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = line;
  g.lineWidth = 2.6;
  g.lineJoin = 'round';
  g.stroke();
  g.beginPath();
  g.arc(-27, 3, 6, Math.PI * 1.9, Math.PI * 1.1, true);
  g.moveTo(5, -4);
  g.arc(-3, -5, 8, 0.1, Math.PI * 1.2, true);
  g.stroke();
  g.restore();
}

function fieldCai(g: G) {
  sun(g, CX, 165, 20, '#c1261a', 0.08);
  // 光環
  for (const [r, w, c] of [[176, 1.5, 'rgba(255,205,96,.5)'], [170, 5, 'rgba(255,205,96,.28)']] as const) {
    circle(g, CX, CY - 8, r);
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  }
  cloud(g, 66, 402, 1.05, '#ffe2a6', '#7d1210');
  cloud(g, 372, 402, -1.05, '#ffe2a6', '#7d1210');
  cloud(g, 124, 424, 0.9, '#fff1cf', '#7d1210');
  cloud(g, 318, 424, -0.9, '#fff1cf', '#7d1210');
  cloud(g, 44, 268, 0.62, '#f3a63b', '#7d1210');
  cloud(g, 398, 330, -0.62, '#f3a63b', '#7d1210');
  // 元寶堆在中央洞下面
  for (const [x, y, s] of [[186, 414, 0.9], [254, 414, 0.9], [220, 400, 1.15]] as const) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    g.beginPath();
    g.moveTo(-30, -12);
    g.quadraticCurveTo(-17, 0, -13, -4);
    g.quadraticCurveTo(0, -22, 13, -4);
    g.quadraticCurveTo(17, 0, 30, -12);
    g.quadraticCurveTo(28, 17, 0, 17);
    g.quadraticCurveTo(-28, 17, -30, -12);
    g.closePath();
    g.fillStyle = '#ffc83d';
    g.fill();
    g.lineWidth = 2.6;
    g.strokeStyle = '#7d1210';
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.65)';
    g.fillRect(-18, 4, 9, 3.4);
    g.restore();
  }
}

function fieldNezha(g: G) {
  // 喇叭單體
  for (let i = 0; i < 12; i++) {
    circle(g, CX, CY - 40, 214 - i * 15);
    g.fillStyle = i % 2 ? '#2f2239' : '#1c1524';
    g.fill();
  }
  // 閃電
  for (const [x, y, s, c] of [[62, 330, 1, '#ff2d86'], [384, 346, -1, '#2ae6c8'], [66, 96, 0.7, '#2ae6c8'], [384, 210, -0.7, '#ff2d86']] as const) {
    g.save();
    g.translate(x, y);
    g.scale(s, Math.abs(s));
    poly(g, [[-8, -46], [26, -46], [8, -10], [30, -10], [-20, 48], [-4, 6], [-24, 6]]);
    g.fillStyle = c;
    g.fill();
    g.restore();
  }
  // 等化器
  for (let i = 0; i < 17; i++) {
    const h = 5 + Math.round(4 + 3.5 * Math.sin(i * 1.3) + 2.5 * Math.sin(i * 2.9));
    for (let k = 0; k < h; k++) {
      g.fillStyle = k > 9 ? '#ff2d86' : k > 6 ? '#e8ff3a' : '#2ae6c8';
      g.globalAlpha = 0.85;
      g.fillRect(118 + i * 12, 432 - k * 6, 9, 4);
    }
  }
  g.globalAlpha = 1;
}

function leaf(g: G, x: number, y: number, len: number, a: number, fill: string) {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.5, -len * 0.34, len, 0);
  g.quadraticCurveTo(len * 0.5, len * 0.34, 0, 0);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = 'rgba(255,250,236,.55)';
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(3, 0);
  g.lineTo(len * 0.9, 0);
  g.stroke();
  g.restore();
}

function fieldMagpie(g: G) {
  // 山與太陽，五〇年代海報的拼貼感
  circle(g, CX, 172, 128);
  g.fillStyle = '#f0b04f';
  g.fill();
  circle(g, CX, 172, 104);
  g.fillStyle = '#ee9340';
  g.fill();
  g.beginPath();
  g.moveTo(-10, 330);
  g.quadraticCurveTo(70, 210, 150, 290);
  g.quadraticCurveTo(230, 350, 300, 262);
  g.quadraticCurveTo(370, 214, 460, 316);
  g.lineTo(460, 460);
  g.lineTo(-10, 460);
  g.fillStyle = '#5fa39a';
  g.fill();
  g.beginPath();
  g.moveTo(-10, 380);
  g.quadraticCurveTo(90, 300, 210, 366);
  g.quadraticCurveTo(320, 420, 460, 340);
  g.lineTo(460, 460);
  g.lineTo(-10, 460);
  g.fillStyle = '#1f6f72';
  g.fill();
  for (const [x, y, len, a, c] of [
    [16, 300, 64, -0.9, '#17595e'], [22, 330, 70, -0.4, '#2d8480'], [30, 356, 74, 0, '#17595e'], [44, 384, 70, 0.3, '#2d8480'],
    [424, 300, 64, Math.PI + 0.9, '#17595e'], [418, 330, 70, Math.PI + 0.4, '#2d8480'], [410, 356, 74, Math.PI, '#17595e'], [396, 384, 70, Math.PI - 0.3, '#2d8480'],
    [20, 140, 44, -0.5, '#5fa39a'], [18, 160, 50, 0.1, '#2d8480'], [420, 140, 44, Math.PI + 0.5, '#5fa39a'], [422, 160, 50, Math.PI - 0.1, '#2d8480'],
  ] as const) leaf(g, x, y, len, a, c);
}

/** 液晶外框（不含裡面的畫面） */
function housing(g: G, session: Session) {
  const { x, y, w, h } = SCREEN;
  const cai = session.id === 'digipachi';
  const line = cai ? '#4c0c0c' : '#0c0910';
  g.save();
  g.lineJoin = 'round';
  g.shadowColor = 'rgba(20,0,0,.5)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 5;
  g.beginPath();
  if (cai) {
    // 廟的屋頂：燕尾脊
    g.moveTo(92, 104);
    g.quadraticCurveTo(116, 100, 128, 84);
    g.lineTo(312, 84);
    g.quadraticCurveTo(324, 100, 348, 104);
    g.lineTo(338, 112);
    g.lineTo(336, 251);
    g.lineTo(104, 251);
    g.lineTo(102, 112);
  } else {
    poly(g, [[104, 104], [124, 81], [316, 81], [336, 104], [336, 251], [104, 251]]);
  }
  g.closePath();
  g.rect(x + w, y, -w, h);
  g.fillStyle = cai ? '#a81a14' : '#ff2d86';
  g.fill('evenodd');
  g.restore();

  g.strokeStyle = line;
  g.lineWidth = 2.4;
  if (cai) {
    g.save();
    // 瓦：只露出液晶上緣以上的一截
    g.beginPath();
    g.moveTo(92, 104);
    g.quadraticCurveTo(116, 100, 128, 82);
    g.quadraticCurveTo(220, 72, 312, 82);
    g.quadraticCurveTo(324, 100, 348, 104);
    g.lineTo(336, 106);
    g.lineTo(330, 88);
    g.lineTo(110, 88);
    g.lineTo(104, 106);
    g.closePath();
    g.fillStyle = '#13a07c';
    g.fill();
    g.stroke();
    // 脊與翹起來的燕尾
    g.beginPath();
    g.moveTo(98, 70);
    g.quadraticCurveTo(116, 82, 140, 78);
    g.quadraticCurveTo(220, 66, 300, 78);
    g.quadraticCurveTo(324, 82, 342, 70);
    g.quadraticCurveTo(328, 92, 300, 85);
    g.quadraticCurveTo(220, 74, 140, 85);
    g.quadraticCurveTo(112, 92, 98, 70);
    g.closePath();
    g.fillStyle = '#ffc83d';
    g.fill();
    g.stroke();
    // 寶珠
    circle(g, 220, 66, 6);
    g.fillStyle = '#ff5a3c';
    g.fill();
    g.stroke();
    g.restore();
    // 柱子
    for (const px of [104, 328]) {
      g.fillStyle = '#d8321f';
      g.fillRect(px, 106, 8, 145);
      g.strokeRect(px, 106, 8, 145);
      g.strokeStyle = '#ffc83d';
      g.lineWidth = 1.8;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(px + 1, 118 + i * 15);
        g.lineTo(px + 7, 112 + i * 15);
        g.stroke();
      }
      g.strokeStyle = line;
      g.lineWidth = 2.4;
    }
  } else {
    // 燈管框
    g.lineWidth = 3;
    g.strokeStyle = '#ffd9ea';
    poly(g, [[108, 106], [126, 85], [314, 85], [332, 106], [332, 247], [108, 247]]);
    g.stroke();
    text(g, '電音', 220, 77, 17, { fill: '#e8ff3a', width: 5, stroke: '#0c0910' });
  }
  g.fillStyle = cai ? '#ffc83d' : '#0c0910';
  g.fillRect(104, 244, 232, 7);
  g.lineWidth = 2;
  g.strokeStyle = line;
  g.strokeRect(104, 244, 232, 7);
  g.strokeRect(x, y, w, h);

  // 左邊的小洞（珠子鑽進去，從下面舞台滾出來）
  if (session.board.spec.warp) {
    const warp = session.board.spec.warp;
    g.beginPath();
    g.roundRect(100, warp.top - 7, 11, warp.bottom - warp.top + 14, 4);
    g.fillStyle = '#1a0708';
    g.fill();
    g.strokeStyle = cai ? '#ffc83d' : '#e8ff3a';
    g.lineWidth = 2.2;
    g.stroke();
  }

  // 舞台
  g.beginPath();
  g.moveTo(106, 270);
  g.lineTo(130, 279);
  g.lineTo(170, 285);
  g.lineTo(204, 288);
  g.lineTo(212.4, 291);
  g.lineTo(210, 299);
  g.lineTo(128, 291);
  g.lineTo(104, 280);
  g.closePath();
  g.moveTo(334, 270);
  g.lineTo(310, 279);
  g.lineTo(270, 285);
  g.lineTo(236, 288);
  g.lineTo(227.6, 291);
  g.lineTo(230, 299);
  g.lineTo(312, 291);
  g.lineTo(336, 280);
  g.closePath();
  g.fillStyle = cai ? '#ffc83d' : '#e8ff3a';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = line;
  g.stroke();
}

/** 藍鵲：身體、頭、肚子的窗。翅膀會動，另外畫 */
function bird(g: G) {
  const line = '#0c2230';
  g.save();
  g.lineJoin = g.lineCap = 'round';
  g.shadowColor = 'rgba(10,30,40,.45)';
  g.shadowBlur = 9;
  g.shadowOffsetY = 5;
  // 長尾巴
  for (const [a, len, c] of [[-0.24, 104, '#1b4f9c'], [0.24, 104, '#1b4f9c'], [0, 118, '#2a6fd0']] as const) {
    g.save();
    g.translate(220, 268);
    g.rotate(a);
    g.beginPath();
    g.moveTo(-9, 0);
    g.lineTo(-11, len - 16);
    g.quadraticCurveTo(0, len, 11, len - 16);
    g.lineTo(9, 0);
    g.closePath();
    g.fillStyle = c;
    g.fill();
    g.beginPath();
    g.moveTo(-11, len - 22);
    g.quadraticCurveTo(0, len + 4, 11, len - 22);
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    g.restore();
  }
  // 身體外殼
  g.beginPath();
  g.moveTo(166, 148);
  g.quadraticCurveTo(156, 190, 176, 216);
  g.lineTo(190, 234);
  g.lineTo(190, 266);
  g.quadraticCurveTo(204, 286, 220, 286);
  g.quadraticCurveTo(236, 286, 250, 266);
  g.lineTo(250, 234);
  g.lineTo(264, 216);
  g.quadraticCurveTo(284, 190, 274, 148);
  g.closePath();
  g.fillStyle = '#2a6fd0';
  g.fill();
  g.restore();
  g.lineWidth = 3;
  g.strokeStyle = line;
  g.stroke();
  // 肚子裡面
  g.beginPath();
  g.moveTo(171, 146);
  g.lineTo(168, 194);
  g.lineTo(203, 219);
  g.lineTo(194, 232);
  g.lineTo(194, 264);
  g.lineTo(220, 280);
  g.lineTo(246, 264);
  g.lineTo(246, 232);
  g.lineTo(237, 219);
  g.lineTo(272, 194);
  g.lineTo(269, 146);
  g.closePath();
  g.fillStyle = '#0d2b45';
  g.fill();
  g.lineWidth = 2;
  g.stroke();
  // 裡面的羽毛，一排一排疊下來
  g.save();
  g.clip();
  for (let row = 0; row < 9; row++) {
    const y = 262 - row * 15;
    for (let i = -4; i <= 4; i++) {
      const x = 220 + i * 17 + (row % 2 ? 8.5 : 0);
      g.beginPath();
      g.arc(x, y, 11, 0, Math.PI);
      g.closePath();
      g.fillStyle = row % 3 === 0 ? '#1d5fae' : row % 3 === 1 ? '#174a86' : '#123a69';
      g.fill();
      g.lineWidth = 1.2;
      g.strokeStyle = '#0d2b45';
      g.stroke();
    }
  }
  // 地板的漏洞兩側與輪子的座
  g.fillStyle = '#0d2b45';
  circle(g, 220, 250, 25);
  g.fill();
  g.restore();
  text(g, '滾到 V 才算', 220, 160, 13, { fill: '#ffd23a', stroke: '#0d2b45', width: 4 });
}

function birdHead(g: G, look: number, open: boolean) {
  const line = '#0c2230';
  g.save();
  g.lineJoin = 'round';
  g.translate(220, 104);
  g.rotate(look * 0.06);
  g.beginPath();
  g.ellipse(0, -4, 21, 19, 0, 0, Math.PI * 2);
  g.fillStyle = '#14141c';
  g.fill();
  g.lineWidth = 2.6;
  g.strokeStyle = line;
  g.stroke();
  // 後腦白斑
  g.beginPath();
  g.arc(0, -4, 17, -2.2, -0.95);
  g.lineWidth = 4;
  g.strokeStyle = '#eef4fb';
  g.stroke();
  for (const s of [-1, 1]) {
    circle(g, s * 9, -5, 5.6);
    g.fillStyle = '#ffd23a';
    g.fill();
    circle(g, s * 9 + look * 1.6, -5 + (open ? -1.4 : 0), 2.7);
    g.fillStyle = '#14141c';
    g.fill();
  }
  // 紅嘴
  g.beginPath();
  g.moveTo(-7, 3);
  g.lineTo(7, 3);
  g.lineTo(0, open ? 21 : 17);
  g.closePath();
  g.fillStyle = '#e63a24';
  g.fill();
  g.lineWidth = 2.2;
  g.strokeStyle = line;
  g.stroke();
  if (open) {
    g.beginPath();
    g.moveTo(-3, 6);
    g.lineTo(3, 6);
    g.lineTo(0, 13);
    g.closePath();
    g.fillStyle = '#5c0f0a';
    g.fill();
  }
  g.restore();
}

/** open 0～1 */
function wing(g: G, side: 1 | -1, open: number, ghost = false) {
  const closed = Math.atan2(107 - 150, 43);
  const opened = Math.atan2(112 - 150, -48);
  const a = closed + (opened - closed) * open;
  g.save();
  g.translate(220 - side * 50, 150);
  g.scale(side, 1);
  g.rotate(a);
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(-6, 0);
  g.quadraticCurveTo(26, -7, 61, -1);
  g.quadraticCurveTo(63, 8, 55, 9);
  g.quadraticCurveTo(56, 16, 45, 15);
  g.quadraticCurveTo(44, 21, 33, 18);
  g.quadraticCurveTo(28, 24, 18, 18);
  g.quadraticCurveTo(2, 18, -6, 0);
  g.closePath();
  if (ghost) {
    g.strokeStyle = FILM.line;
    g.lineWidth = 1.4;
    g.stroke();
    g.restore();
    return;
  }
  g.fillStyle = '#3f8bf0';
  g.fill();
  g.lineWidth = 2.6;
  g.strokeStyle = '#0c2230';
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = '#eef4fb';
  g.beginPath();
  for (const [x, y] of [[54, 5], [43, 11], [31, 14]] as const) {
    g.moveTo(x - 6, y - 3);
    g.lineTo(x, y);
  }
  g.stroke();
  circle(g, 0, 3, 4.4);
  g.fillStyle = '#ffd23a';
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = '#0c2230';
  g.stroke();
  g.restore();
}

/** 有 V 缺口的輪子。turn：轉了幾圈 */
function wheel(g: G, session: Session, ghost = false) {
  const w = session.board.spec.wheel;
  if (!w) return;
  const turn = -session.board.wheel * Math.PI * 2 - Math.PI / 2;
  // V 段在角度 [turn, turn + v 圈)，珠子從正上方掉下來
  const v = w.v * Math.PI * 2;
  g.save();
  g.translate(w.x, w.y);
  circle(g, 0, 0, w.r);
  if (!ghost) {
    g.fillStyle = session.id === 'mix' ? '#3a2d45' : '#e8dcc0';
    g.fill();
  }
  g.beginPath();
  g.moveTo(0, 0);
  g.arc(0, 0, w.r, turn, turn + v);
  g.closePath();
  g.fillStyle = ghost ? 'rgba(255,198,26,.85)' : '#ff2d4a';
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = ghost ? FILM.line : INK;
  g.beginPath();
  for (let i = 0; i < 11; i++) {
    const a = turn + v + ((Math.PI * 2 - v) * i) / 10;
    g.moveTo(Math.cos(a) * w.r * 0.45, Math.sin(a) * w.r * 0.45);
    g.lineTo(Math.cos(a) * w.r, Math.sin(a) * w.r);
  }
  g.stroke();
  circle(g, 0, 0, w.r);
  g.lineWidth = 2;
  g.stroke();
  circle(g, 0, 0, w.r * 0.36);
  g.fillStyle = ghost ? FILM.mid : '#fff6d8';
  g.fill();
  g.stroke();
  const m = turn + v / 2;
  if (v < 1.5) text(g, 'V', Math.cos(m) * w.r * 0.74, Math.sin(m) * w.r * 0.74, 9, { width: 0, fill: ghost ? '#04161b' : '#fff' });
  else text(g, 'V', 0, 0.5, 9, { width: 0, fill: ghost ? FILM.hot : '#ff2d4a' });
  g.restore();
}

function pins(g: G, session: Session) {
  const { spec } = session.board;
  const all = [...spec.pins, ...spec.fences.flatMap(fencePins)];
  // 影子一次畫完，再畫釘頭
  g.fillStyle = 'rgba(30,6,4,.42)';
  g.beginPath();
  for (const [x, y] of all) {
    g.moveTo(x + 7, y + 7.5);
    g.ellipse(x + 3.6, y + 4.4, 3.8, 1.7, 0.86, 0, Math.PI * 2);
  }
  g.fill();
  for (const [x, y] of all) {
    const shine = g.createRadialGradient(x - 0.9, y - 1, 0.2, x, y, PIN + 0.9);
    shine.addColorStop(0, '#fffbe6');
    shine.addColorStop(0.45, '#e9b949');
    shine.addColorStop(1, '#7c4d0d');
    circle(g, x, y, PIN + 0.7);
    g.fillStyle = shine;
    g.fill();
  }
}

function cups(g: G, session: Session) {
  const { spec } = session.board;
  const cai = session.id === 'digipachi';
  for (const p of spec.pockets) {
    if (p.port === 'drain') continue;
    const s = p.w / 2 + 3;
    g.save();
    g.translate(p.x, p.y);
    g.beginPath();
    g.moveTo(-s - 2, -2);
    g.lineTo(-s + 3, 21);
    g.quadraticCurveTo(0, 27, s - 3, 21);
    g.lineTo(s + 2, -2);
    g.lineTo(s - 3, -2);
    g.lineTo(s - 5, 8);
    g.lineTo(-s + 5, 8);
    g.lineTo(-s + 3, -2);
    g.closePath();
    g.fillStyle = cai ? '#ffc83d' : session.id === 'mix' ? '#e8ff3a' : '#e4572e';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = '#1a0708';
    g.fillRect(-s + 5, -1, s * 2 - 10, 9);
    circle(g, 0, 16, 3.4);
    g.fillStyle = cai ? '#13a07c' : '#fff';
    g.fill();
    g.restore();
  }
  g.fillStyle = '#120608';
  g.beginPath();
  g.ellipse(CX, 430, 15, 5, 0, 0, Math.PI * 2);
  g.fill();
}

// ─────────────────────────── 會動的 ───────────────────────────

export interface Anim {
  /** 開合的程度 0～1，畫面自己平滑 */
  tulip: number;
  attacker: number;
  wings: number;
  /** 中央洞剛收到珠子，1 → 0 */
  pocket: number;
  /** 籤剛抽好，1 → 0，X 光片上的感應線用 */
  pulse: number;
  /** 珠盤裡現在畫幾顆（追著帳本跑） */
  shown: number;
  /** 減少動態 */
  still: boolean;
}

function devices(g: G, session: Session, a: Anim, t: number, ghost = false) {
  const { spec } = session.board;
  for (const d of spec.devices) {
    if (d.id === 'tulip') {
      const p = d.pockets![0];
      const k = a.tulip;
      g.save();
      g.translate(p.x, p.y - 2);
      for (const s of [-1, 1]) {
        g.save();
        g.translate(s * 8, 11);
        g.rotate(s * (-0.36 + k * 1.02));
        g.beginPath();
        g.moveTo(s * -3, 2);
        g.quadraticCurveTo(s * 10, -8, 0, -27);
        g.quadraticCurveTo(s * -9, -10, s * -3, 2);
        if (ghost) {
          g.strokeStyle = FILM.line;
          g.lineWidth = 1.4;
          g.stroke();
        } else {
          g.fillStyle = session.id === 'mix' ? '#2ae6c8' : '#ff9ab0';
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = INK;
          g.stroke();
        }
        g.restore();
      }
      g.beginPath();
      g.roundRect(-11, 6, 22, 15, 5);
      if (ghost) {
        g.strokeStyle = FILM.line;
        g.lineWidth = 1.4;
        g.stroke();
      }
      else {
        g.fillStyle = k > 0.5 ? '#fff36b' : '#13a07c';
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = INK;
        g.stroke();
      }
      g.restore();
    } else if (d.id === 'attacker') {
      const p = d.pockets![0];
      const k = a.attacker;
      const x = p.x - p.w / 2 - 3;
      const y = p.y - 6;
      const w = Math.min(p.w + 6, 78);
      g.save();
      if (ghost) {
        g.strokeStyle = FILM.line;
        g.lineWidth = 1.4;
        g.strokeRect(x, y, w, 20);
        g.restore();
        continue;
      }
      g.beginPath();
      g.roundRect(x, y, w, 24, 4);
      g.fillStyle = '#1a0708';
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = INK;
      g.stroke();
      // 門：打開時往下翻
      g.beginPath();
      g.roundRect(x + 1, y + 1 + k * 15, w - 2, 21 - k * 13, 3);
      g.fillStyle = session.id === 'mix' ? '#ff2d86' : '#ffc83d';
      g.fill();
      g.stroke();
      if (k < 0.4) text(g, session.id === 'mix' ? 'V' : '大', x + w / 2, y + 12.5, 17, { fill: INK, width: 0 });
      else if (Math.sin(t * 14) > 0) {
        g.strokeStyle = '#fff36b';
        g.lineWidth = 2.4;
        g.beginPath();
        g.roundRect(x - 2, y - 2, w + 4, 28, 5);
        g.stroke();
      }
      g.restore();
    }
  }
}

function windmills(g: G, session: Session, ghost = false) {
  session.board.spec.windmills.forEach((m, i) => {
    g.save();
    g.translate(m.x, m.y);
    if (!ghost) {
      circle(g, 3, 4, m.r + 1);
      g.fillStyle = 'rgba(30,6,4,.35)';
      g.fill();
    }
    g.rotate(session.board.mills[i].angle);
    for (let k = 0; k < 4; k++) {
      g.rotate(Math.PI / 2);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(m.r + 2, -4);
      g.quadraticCurveTo(m.r + 5, 2, m.r - 1, 6);
      g.closePath();
      if (ghost) {
        g.strokeStyle = FILM.line;
        g.lineWidth = 1.2;
        g.stroke();
      } else {
        g.fillStyle = k % 2 ? '#fff1cf' : '#ff5a3c';
        g.fill();
        g.lineWidth = 1.6;
        g.strokeStyle = INK;
        g.stroke();
      }
    }
    circle(g, 0, 0, 3);
    g.fillStyle = ghost ? FILM.bright : '#ffc83d';
    g.fill();
    g.restore();
  });
}

/** 一顆鋼珠的貼圖：上面映著燈管，下面映著盤面的顏色 */
function ballSprite(make: Make, px: number, tint: string): HTMLCanvasElement {
  const s = Math.ceil(px * 2.6);
  const c = make(s, s);
  const g = c.getContext('2d')!;
  const m = s / 2;
  const base = g.createRadialGradient(m - px * 0.34, m - px * 0.42, px * 0.08, m, m, px);
  base.addColorStop(0, '#ffffff');
  base.addColorStop(0.24, '#e4e8ee');
  base.addColorStop(0.55, '#8c949f');
  base.addColorStop(0.82, '#3b4149');
  base.addColorStop(1, '#15181c');
  circle(g, m, m, px);
  g.fillStyle = base;
  g.fill();
  g.save();
  g.clip();
  const low = g.createLinearGradient(0, m, 0, m + px);
  low.addColorStop(0, 'rgba(0,0,0,0)');
  low.addColorStop(0.75, tint);
  low.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.6;
  g.fillStyle = low;
  g.fillRect(0, 0, s, s);
  g.globalAlpha = 1;
  g.fillStyle = 'rgba(255,255,255,.95)';
  g.beginPath();
  g.ellipse(m - px * 0.34, m - px * 0.46, px * 0.26, px * 0.15, -0.6, 0, Math.PI * 2);
  g.fill();
  g.restore();
  return c;
}

const place = (b: Ball, alpha: number): Vec => [b.px + (b.x - b.px) * alpha, b.py + (b.y - b.py) * alpha];

function ballsOn(g: G, session: Session, sprite: HTMLCanvasElement, alpha: number) {
  const s = BALL * 2.6;
  g.fillStyle = 'rgba(25,4,4,.38)';
  g.beginPath();
  for (const b of session.board.balls) {
    if (b.tube) continue;
    const [x, y] = place(b, alpha);
    g.moveTo(x + 9, y + 6);
    g.ellipse(x + 4, y + 6, BALL, BALL * 0.8, 0.8, 0, Math.PI * 2);
  }
  g.fill();
  for (const b of session.board.balls) {
    if (b.tube) continue;
    const [x, y] = place(b, alpha);
    // 飛得快的拖一點影子
    const v = Math.hypot(b.vx, b.vy);
    if (v > 420 && !b.riding) {
      const len = Math.min(v / 60, 15);
      const tail = g.createLinearGradient(x, y, x - (b.vx / v) * len, y - (b.vy / v) * len);
      tail.addColorStop(0, 'rgba(255,255,255,.6)');
      tail.addColorStop(1, 'rgba(255,255,255,0)');
      g.strokeStyle = tail;
      g.lineWidth = BALL * 1.5;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - (b.vx / v) * len, y - (b.vy / v) * len);
      g.stroke();
    }
    g.drawImage(sprite, x - s / 2, y - s / 2, s, s);
  }
}

/** 珠盤裡的鋼珠多大 */
const pearl = (l: Layout) => (l.tray.h > 40 ? 7.4 : 5);

/** 珠盤裡的鋼珠：一層一層疊，數量跟著帳本 */
function trayBalls(g: G, l: Layout, sprite: HTMLCanvasElement, count: number, r: number, flat = false) {
  const { x, y, w, h } = l.tray;
  g.save();
  g.beginPath();
  g.roundRect(x + 3, y + 3, w - 6, h - 6, h / 2);
  g.clip();
  const step = r * 2.02;
  const per = Math.floor((w - h * 0.5) / step);
  const rows = Math.ceil(h / (step * 0.88));
  // 一盤裝得下的就一顆畫一顆；再多就只是滿
  const n = Math.min(Math.round(count), per * rows);
  const slope = 0.02;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / per);
    const col = i % per;
    const bx = x + h * 0.25 + r + col * step + (row % 2 ? r : 0);
    const by = y + h - r - 4 - row * step * 0.88 - (bx - x) * slope + Math.sin(col * 12.9 + row * 4.1) * 1.2;
    if (flat) {
      circle(g, bx, by, r * 0.9);
      g.fillStyle = FILM.bright;
      g.globalAlpha = 0.75;
      g.fill();
    } else g.drawImage(sprite, bx - r * 1.3, by - r * 1.3, r * 2.6, r * 2.6);
  }
  g.restore();
}

/** 燈泡一圈 */
function bulbs(g: G, l: Layout, session: Session, t: number, mood: number, still: boolean, halos: HTMLCanvasElement[]) {
  const th = THEMES[session.id];
  const cx = l.bx + CX * l.k;
  const cy = l.by + CY * l.k;
  const r = R * l.k + 9 * Math.min(l.k, 1.3);
  const n = l.wide ? 40 : 30;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const on = still ? 0.7 : mood > 1 ? (Math.floor(t * 5) + i) % 2 : 0.5 + 0.5 * Math.sin(t * (mood ? 7 : 2.2) - i * (mood ? Math.PI / 3 : Math.PI / 5));
    bulb(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, l.wide ? 5 : 3.2, on, i % 2 ? th.bulb : th.bulb2, halos[i % 2]);
  }
}

/** 等著演的籤：中央洞旁邊的四顆燈 */
function holds(g: G, session: Session, a: Anim) {
  if (!session.cast) return;
  const n = session.queue.length;
  for (let i = 0; i < 4; i++) {
    const x = 220 + (i - 1.5) * 15;
    circle(g, x, 376, 5.4);
    g.fillStyle = i < n ? '#fff36b' : 'rgba(30,6,6,.55)';
    g.fill();
    g.lineWidth = 1.8;
    g.strokeStyle = INK;
    g.stroke();
  }
  if (n > 4) text(g, `+${n - 4}`, 220 + 2.5 * 15 + 2, 377, 15, { width: 4, align: 'left' });
  // 洞口：剛進了一顆會亮一下，沒事時用箭頭指著它
  if (a.pocket > 0) {
    g.globalAlpha = a.pocket;
    circle(g, 220, 338, 16 + (1 - a.pocket) * 34);
    g.lineWidth = 5 * a.pocket;
    g.strokeStyle = '#fff36b';
    g.stroke();
    g.globalAlpha = 1;
  }
}

/** 羽根機身上的小牌子：現在第幾回合、接了幾顆 */
function birdPlate(g: G, session: Session) {
  const s = session.core.state;
  if (s.phase !== 'JACKPOT') return;
  g.beginPath();
  g.roundRect(138, 292, 164, 24, 5);
  g.fillStyle = '#14141c';
  g.fill();
  text(g, `${s.round}/${s.totalRounds} 回合`, 145, 304.5, 15.5, { width: 0, align: 'left', fill: '#ffd23a' });
  text(g, s.vThisRound ? 'V!' : `${s.ballsInRound}/10`, 295, 304.5, 15.5, { width: 0, align: 'right', fill: s.vThisRound ? '#ff7a5c' : '#fff' });
}

/** 玻璃的反光 */
function glass(g: G) {
  g.save();
  circle(g, CX, CY, R);
  g.clip();
  const shine = g.createLinearGradient(40, 0, 260, 330);
  shine.addColorStop(0, 'rgba(255,255,255,.2)');
  shine.addColorStop(0.5, 'rgba(255,255,255,.03)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  poly(g, [[-20, 210], [210, -20], [292, -20], [-20, 292]]);
  g.fill();
  g.globalAlpha = 0.5;
  poly(g, [[-20, 310], [310, -20], [330, -20], [-20, 330]]);
  g.fill();
  g.restore();
}

// ─────────────────────────── 組起來 ───────────────────────────

export function createPainter(make: Make) {
  let key = '';
  let back: HTMLCanvasElement;
  let front: HTMLCanvasElement;
  let film: HTMLCanvasElement | null = null;
  let sprite: HTMLCanvasElement;
  let small: HTMLCanvasElement;
  let halos: HTMLCanvasElement[];

  const layer = (l: Layout, dpr: number, paint: (g: G) => void) => {
    const c = make(Math.ceil(l.w * dpr), Math.ceil(l.h * dpr));
    const g = c.getContext('2d')!;
    g.scale(dpr, dpr);
    paint(g);
    return c;
  };
  const onBoard = (g: G, l: Layout, paint: () => void) => {
    g.save();
    g.translate(l.bx, l.by);
    g.scale(l.k, l.k);
    paint();
    g.restore();
  };

  const prepare = (l: Layout, dpr: number, session: Session, ready: boolean) => {
    const next = `${session.id}:${l.w}x${l.h}@${dpr}:${ready}`;
    if (next === key) return;
    key = next;
    film = null;
    const th = THEMES[session.id];
    sprite = ballSprite(make, BALL * l.k * dpr, th.field);
    small = ballSprite(make, pearl(l) * dpr, th.shell);
    halos = [haloSprite(make, th.bulb2), haloSprite(make, th.bulb)];
    back = layer(l, dpr, (g) => {
      cabinet(g, l, session);
      onBoard(g, l, () => {
        field(g, session);
        if (session.id === 'hanemono') bird(g);
      });
    });
    front = layer(l, dpr, (g) => {
      onBoard(g, l, () => {
        if (session.cast) housing(g, session);
        cups(g, session);
        pins(g, session);
      });
    });
  };

  return {
    /** ready：字體載好了沒；載好要重畫一次快取 */
    face(g: G, l: Layout, dpr: number, session: Session, a: Anim, t: number, alpha: number, ready = true) {
      prepare(l, dpr, session, ready);
      const s = session.core.state;
      g.drawImage(back, 0, 0, l.w, l.h);
      onBoard(g, l, () => {
        if (session.cast) drawScreen(g, session, t, a.still);
      });
      g.drawImage(front, 0, 0, l.w, l.h);
      onBoard(g, l, () => {
        if (session.id === 'hanemono') wheel(g, session);
        else if (session.id === 'mix') wheel(g, session);
        devices(g, session, a, t);
        windmills(g, session);
        holds(g, session, a);
        ballsOn(g, session, sprite, alpha);
        if (session.id === 'hanemono') {
          wing(g, 1, a.wings);
          wing(g, -1, a.wings);
          birdHead(g, a.still ? 0 : Math.sin(t * 0.8), a.wings > 0.5);
          birdPlate(g, session);
        }
        glass(g);
      });
      const hot = s.phase !== 'NORMAL' ? 2 : session.show?.ticket.play.reach != null ? 1 : 0;
      bulbs(g, l, session, t, hot, a.still, halos);
      drawSignLive(g, session.id, l.sign, t, hot, a.still, halos[1]);
      trayBalls(g, l, small, a.shown, pearl(l));
    },

    film(g: G, l: Layout, dpr: number, session: Session, a: Anim, t: number, alpha: number, ready = true) {
      prepare(l, dpr, session, ready);
      film ??= layer(l, dpr, (f) => xray(f, l, session, onBoard));
      g.drawImage(film, 0, 0, l.w, l.h);
      onBoard(g, l, () => {
        if (session.cast) drawBackstage(g, session, t);
        wheel(g, session, true);
        devices(g, session, a, t, true);
        windmills(g, session, true);
        if (session.id === 'hanemono') {
          wing(g, 1, a.wings, true);
          wing(g, -1, a.wings, true);
        }
        wires(g, l, session, a);
        // 鋼珠在 X 光片上是最亮的
        for (const b of session.board.balls) {
          const [x, y] = place(b, alpha);
          circle(g, x, y, BALL + 3);
          g.fillStyle = 'rgba(190,245,250,.22)';
          g.fill();
          circle(g, x, y, BALL);
          g.fillStyle = b.tube ? FILM.hot : '#fff';
          g.fill();
        }
      });
      trayBalls(g, l, small, a.shown, pearl(l), true);
    },
  };
}

// ─────────────────────────── X 光片 ───────────────────────────

function xray(g: G, l: Layout, session: Session, onBoard: (g: G, l: Layout, paint: () => void) => void) {
  const cx = l.bx + CX * l.k;
  const cy = l.by + CY * l.k;
  const bg = g.createRadialGradient(cx, cy, 40, cx, cy, Math.max(l.w, l.h) * 0.8);
  bg.addColorStop(0, '#0f3c46');
  bg.addColorStop(0.5, FILM.mid);
  bg.addColorStop(1, FILM.bg);
  g.fillStyle = bg;
  g.fillRect(0, 0, l.w, l.h);
  // 底片的顆粒與刻度
  let seed = 11;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = 'rgba(200,245,250,.05)';
  for (let i = 0; i < (l.w * l.h) / 260; i++) g.fillRect(next() * l.w, next() * l.h, 1.4, 1.4);

  g.strokeStyle = 'rgba(169,228,234,.35)';
  g.lineWidth = 1.4;
  const r = R * l.k;
  circle(g, cx, cy, r + 17 * Math.min(l.k, 1.3));
  g.stroke();
  const { x, y, w, h } = l.tray;
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  g.stroke();
  if (l.wide && l.sign.h) drawSignFilm(g, session.id, l.sign);
  // 燈泡只剩座子和一圈線
  const n = l.wide ? 36 : 28;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const q = r + 9 * Math.min(l.k, 1.3);
    circle(g, cx + Math.cos(a) * q, cy + Math.sin(a) * q, l.wide ? 4 : 2.6);
    g.stroke();
  }

  onBoard(g, l, () => {
    const { spec } = session.board;
    circle(g, CX, CY, R);
    g.lineWidth = 3;
    g.strokeStyle = FILM.line;
    g.stroke();
    g.beginPath();
    g.arc(CX, CY, LANE.r, angle(LANE.from), angle(LANE.to));
    g.lineWidth = 1.6;
    g.stroke();

    // 後面的電路板
    g.save();
    circle(g, CX, CY, R - 2);
    g.clip();
    g.strokeStyle = 'rgba(169,228,234,.16)';
    g.lineWidth = 1;
    g.beginPath();
    for (let i = 0; i < 26; i++) {
      const yy = 30 + i * 16;
      const bend = 60 + next() * 300;
      g.moveTo(0, yy);
      g.lineTo(bend, yy);
      g.lineTo(bend + 8, yy + 8);
      g.lineTo(440, yy + 8);
    }
    g.stroke();
    for (const [bx, by, bw, bh] of [[30, 330, 40, 26], [366, 118, 30, 44], [150, 392, 44, 18], [54, 150, 24, 40], [260, 396, 30, 20]]) {
      g.fillStyle = 'rgba(169,228,234,.12)';
      g.fillRect(bx, by, bw, bh);
      g.strokeStyle = 'rgba(169,228,234,.4)';
      g.strokeRect(bx, by, bw, bh);
    }
    g.restore();

    // 釘子是釘進板子裡的，X 光下看得到整根
    const all = [...spec.pins, ...spec.fences.flatMap(fencePins)];
    g.strokeStyle = 'rgba(169,228,234,.5)';
    g.lineWidth = 1.7;
    g.lineCap = 'round';
    g.beginPath();
    for (const [px, py] of all) {
      const dx = (px - CX) / R;
      const dy = (py - CY) / R;
      g.moveTo(px, py);
      g.lineTo(px + dx * 9 + 1, py + dy * 9 + 1.5);
    }
    g.stroke();
    g.fillStyle = FILM.bright;
    g.beginPath();
    for (const [px, py] of all) {
      g.moveTo(px + PIN, py);
      g.arc(px, py, PIN + 0.4, 0, Math.PI * 2);
    }
    g.fill();

    g.strokeStyle = FILM.line;
    g.lineWidth = 1.5;
    g.beginPath();
    for (const s of spec.walls) lineOf(g, s);
    g.stroke();
    if (spec.warp) {
      g.setLineDash([3, 3]);
      poly(g, [[104, 198], ...spec.warp.path], false);
      g.stroke();
      g.setLineDash([]);
    }
    if (session.cast) {
      g.strokeStyle = 'rgba(169,228,234,.55)';
      g.strokeRect(SCREEN.x, SCREEN.y, SCREEN.w, SCREEN.h);
    }
  });
}

/** 抽籤晶片。就在中央洞的正下方 */
const CHIP: Box = { x: 180, y: 394, w: 80, h: 27 };

/** 數字機的連莊區：一秒抽三張多。這時候晶片不閃，直接亮剛抽到的號碼 */
export const rapid = (session: Session) => session.id === 'digipachi' && session.core.state.phase === 'ST' && !session.judge;

/** 感應線：洞口 → 晶片 → 劇本（往右，手機是往下）；晶片 → 液晶 */
function wires(g: G, l: Layout, session: Session, a: Anim) {
  if (!session.cast) return;
  const hot = a.pulse;
  const fast = rapid(session);
  const run = (points: Vec[], k: number) => {
    g.lineJoin = 'round';
    g.lineWidth = 2.2;
    g.strokeStyle = 'rgba(255,198,26,.72)';
    poly(g, points, false);
    g.stroke();
    if (k <= 0 || k >= 1) return;
    // 訊號在線上跑
    const total = points.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
    let left = total * k;
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1];
      const [bx, by] = points[i];
      const len = Math.hypot(bx - ax, by - ay);
      if (left <= len) {
        const x = ax + ((bx - ax) * left) / len;
        const y = ay + ((by - ay) * left) / len;
        const glow = g.createRadialGradient(x, y, 0, x, y, 16);
        glow.addColorStop(0, '#fff');
        glow.addColorStop(0.3, FILM.hot);
        glow.addColorStop(1, 'rgba(255,198,26,0)');
        g.fillStyle = glow;
        circle(g, x, y, 16);
        g.fill();
        return;
      }
      left -= len;
    }
  };
  const t = 1 - hot;
  run([[220, 354], [220, CHIP.y]], hot > 0 ? t * 4 : 0);
  // 紙的左邊緣，換算回盤面座標
  const paper = (l.panel.x - l.bx) / l.k + 4;
  const out: Vec[] = l.wide
    ? [[CHIP.x + CHIP.w, 408], [372, 408], [paper - 18, 408 - (paper - 18 - 372)], [paper - 18, 150], [paper, 150]]
    : [[220, CHIP.y + CHIP.h], [220, 460]];
  run(out, hot > 0 ? (t - 0.3) * 2 : 0);
  run([[CHIP.x, 408], [98, 408], [98, 262], [110, 262], [110, 240]], hot > 0 ? (t - 0.3) * 1.5 : 0);

  // 線圈
  g.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    g.ellipse(220, 340 + i * 4.5, 13, 3.4, 0, 0, Math.PI * 2);
    g.strokeStyle = !fast && hot > 0.7 ? '#fff' : FILM.hot;
    g.stroke();
  }
  // 晶片
  g.strokeStyle = FILM.hot;
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i < 9; i++) {
    const x = CHIP.x + 8 + i * 8;
    g.moveTo(x, CHIP.y - 4);
    g.lineTo(x, CHIP.y);
    g.moveTo(x, CHIP.y + CHIP.h);
    g.lineTo(x, CHIP.y + CHIP.h + 4);
  }
  g.stroke();
  g.fillStyle = !fast && hot > 0.55 && hot < 0.8 ? '#fff' : FILM.hot;
  g.fillRect(CHIP.x, CHIP.y, CHIP.w, CHIP.h);
  g.fillStyle = FILM.bg;
  g.font = '700 16px ui-monospace, Menlo, monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  // 剛抽的先亮一下，之後換回正在演的那張，和紙上的號碼才對得起來
  const n = hot > 0.6 && !fast ? Math.floor(hot * 7919 * 13) % 65536 : (hot > 0 || fast ? session.lastDraw : session.onStage)?.draw.n;
  g.fillText(n === undefined ? '-----' : String(n).padStart(5, '0'), CHIP.x + CHIP.w / 2, CHIP.y + CHIP.h / 2 + 1);

  // 排隊的籤：還沒演，也早就定了。照上台的順序排，連莊時平常抽到的要等到最後
  const { phase } = session.core.state;
  const later = (ticket: Ticket) => Number(ticket.draw.phase !== phase);
  [...session.queue].sort((p, q) => later(p) - later(q)).slice(0, 4).forEach((ticket, i) => {
    const x = 128 + (i % 2) * 24;
    const y = 372 - Math.floor(i / 2) * 20;
    g.fillStyle = ticket.draw.hit ? FILM.hot : FILM.bright;
    g.fillRect(x, y, 21, 16);
    text(g, ticket.draw.hit ? '中' : '沒', x + 10.5, y + 8.5, 14, { fill: FILM.bg, width: 0 });
  });
}
