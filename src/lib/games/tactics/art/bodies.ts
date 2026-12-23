/** 偶身：一口布袋、寬袖、木頭手、兵器，還有背後插的東西。原點在腳底，肩膀在 y = -66 */
import { GOLD, INK, curl, dot, gilt, line, linear, path, pompom, radial, shape, type G } from './brush';
import type { Role, Turn } from './heads';

interface Cloth {
  main: string;
  dark: string;
  light: string;
  trim: string;
  lining: string;
  skin: string;
  /** 胖瘦 */
  wide?: number;
  boots?: string;
}

export const CLOTH: Record<Role, Cloth> = {
  hero: { main: '#ffc61a', dark: '#b86e00', light: '#ffe27a', trim: '#1c1a2b', lining: '#fff6dc', skin: '#f1c190', boots: '#1c1a2b' },
  blade: { main: '#2b2026', dark: '#0e090c', light: '#5d4650', trim: '#c22413', lining: '#d8a43a', skin: '#f3dcc0' },
  spear: { main: '#eef3f7', dark: '#8ea3b5', light: '#ffffff', trim: '#2d6ea8', lining: '#bfe0f5', skin: '#fbe3cf' },
  dart: { main: '#e23d78', dark: '#83123f', light: '#ff96b8', trim: '#15a29a', lining: '#ffe3ec', skin: '#ffeadd' },
  ram: { main: '#8a4a24', dark: '#4a2210', light: '#c47c45', trim: '#3a2015', lining: '#d9b07a', skin: '#c98a5c', wide: 1.16 },
  palm: { main: '#33489e', dark: '#161f55', light: '#6f86d8', trim: '#e9eef2', lining: '#ffffff', skin: '#efb99b' },
  spin: { main: '#5b2a72', dark: '#2a0f3a', light: '#9a5cb8', trim: '#ee7a1c', lining: '#ffcf7a', skin: '#3fae9e' },
  bomb: { main: '#d62a16', dark: '#7c110a', light: '#ff7a5a', trim: '#ffcf3d', lining: '#ffe9b0', skin: '#ffe4d0' },
};

const ROBE = 'M-16,-71 C-25,-69 -30,-60 -30,-50 C-30,-34 -35,-20 -38,-8 Q-19,1 0,1 Q19,1 38,-8 C35,-20 30,-34 30,-50 C30,-60 25,-69 16,-71 Q0,-66 -16,-71 Z';
const HEM = 'M-40,-6 Q0,6 40,-6 L36,-19 Q0,-8 -36,-19 Z';

export function boots(g: G, role: Role, step: number): void {
  const color = CLOTH[role].boots ?? '#17100f';
  for (const s of [-1, 1]) {
    const lift = Math.max(0, Math.sin(step + (s > 0 ? Math.PI : 0))) * 6;
    g.save();
    g.translate(s * 12, 4 - lift);
    shape(g, 'M-7,-12 L6,-12 L7,-3 Q14,-2 13,3 L-8,3 Z', color, 1.8);
    shape(g, 'M-8,3 L13,3 L12,6 L-8,6 Z', '#fff7e6', 1.4);
    g.restore();
  }
}

export function robe(g: G, role: Role, turn: Turn): void {
  const c = CLOTH[role];
  g.save();
  g.scale(c.wide ?? 1, 1);
  shape(g, ROBE, linear(g, 0, -72, 0, 0, c.light, c.main, c.main, c.dark), 0);
  g.save();
  g.clip(path(ROBE));
  // 布褶
  for (const [x, w] of [[-27, 6], [-15, 4], [15, 4], [27, 6]]) {
    shape(g, `M${x * 0.72},-52 Q${x * 0.9},-28 ${x * 1.15},2 L${x * 1.15 + w},2 Q${x * 0.9 + w * 0.4},-28 ${x * 0.72},-52 Z`, c.dark, 0);
  }
  g.fillStyle = linear(g, -40, 0, 40, 0, 'rgba(0,0,0,.35)', 'rgba(0,0,0,0)', 'rgba(255,255,255,.12)', 'rgba(0,0,0,.3)');
  g.fillRect(-45, -75, 90, 80);
  const cx = turn > 0 ? 7 : 0;
  if (turn >= 0) front(g, role, cx);
  else back(g, role);
  // 下襬：海水江崖
  if (role !== 'bomb' && role !== 'hero') {
    shape(g, HEM, c.trim, 1.6);
    g.strokeStyle = GOLD[2];
    g.lineWidth = 1.3;
    for (let x = -32; x <= 32; x += 9) {
      const y = -4 - Math.abs(x) * 0.17;
      g.beginPath();
      g.arc(x, y, 5, Math.PI, 0);
      g.moveTo(x - 2.4, y);
      g.arc(x, y, 2.4, Math.PI, 0);
      g.stroke();
    }
  }
  g.restore();
  shape(g, ROBE, null, 2.4);
  if (role !== 'bomb' && role !== 'ram') collar(g, role, cx, turn);
  g.restore();
}

function front(g: G, role: Role, x: number): void {
  const c = CLOTH[role];
  if (role === 'hero') {
    // 補丁衣：兩塊布、一排亂縫
    shape(g, `M${x - 3},-72 L${x + 3},-30 L${x + 1},4`, null, 1.6, c.dark);
    shape(g, 'M-24,-40 L-9,-43 L-7,-26 L-23,-23 Z', '#e2321f', 1.6);
    shape(g, 'M10,-26 L25,-30 L28,-14 L12,-10 Z', '#2f7d74', 1.6);
    for (const [a, b] of [[-26, -36], [-25, -29], [-6, -38], [-5, -31]]) line(g, `M${a - 2},${b} l5,-1`, '#fff6dc', 1.4);
    for (const [a, b] of [[14, -30], [20, -31], [14, -7], [21, -9]]) line(g, `M${a},${b - 2} l1,5`, '#fff6dc', 1.4);
    // 草繩腰帶
    shape(g, 'M-33,-47 Q0,-38 33,-47 L33,-41 Q0,-32 -33,-41 Z', '#1c1a2b', 1.4);
    shape(g, `M${x + 6},-41 q6,3 5,16 l-5,-1 q-1,-9 -4,-14 Z`, '#1c1a2b', 1.2);
    return;
  }
  if (role === 'ram') {
    // 露一邊肩膀的僧袍，肚子很大
    shape(g, 'M-16,-74 C-2,-70 18,-66 32,-34 L34,-76 Z', c.skin, 1.8);
    line(g, 'M7,-57 q7,-2 9,5', '#8d5530', 1.6);
    line(g, 'M-20,-70 C0,-66 20,-54 30,-32', c.light, 2.4);
    dot(g, x, -28, 20, radial(g, x - 5, -34, 24, 'rgba(255,220,170,.5)', 'rgba(255,220,170,0)'));
    shape(g, 'M-34,-22 Q0,-10 34,-22 L35,-15 Q0,-3 -35,-15 Z', '#3a2015', 1.4);
    shape(g, `M${x - 5},-15 q5,-7 10,0 q-5,6 -10,0 Z`, GOLD[1], 1.4);
    // 大佛珠
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (0.02 + (i / 10) * 0.96);
      dot(g, x * 0.5 + Math.cos(a) * 21, -66 + Math.sin(a) * 25, 4, radial(g, Math.cos(a) * 21 - 1, -67 + Math.sin(a) * 25, 5, '#e8b27a', '#6b2a12'), 1.3);
    }
    return;
  }
  if (role === 'bomb') {
    // 紅肚兜
    shape(g, 'M-40,-76 L40,-76 L40,4 L-40,4 Z', c.skin, 0);
    shape(g, 'M-44,-20 Q0,-10 44,-20 L44,6 L-44,6 Z', '#2f7d74', 1.6);
    line(g, 'M0,-14 L0,4', '#17443f', 2);
    shape(g, `M${x - 13},-66 L${x + 13},-66 C${x + 30},-50 ${x + 32},-26 ${x + 4},0 L${x - 4},0 C${x - 32},-26 ${x - 30},-50 ${x - 13},-66 Z`, linear(g, 0, -66, 0, 0, c.light, c.main, c.dark), 2);
    return;
  }
  if (role === 'spin') {
    // 虎皮裙
    shape(g, 'M-40,-36 Q0,-24 40,-36 L44,4 L-44,4 Z', '#f0a232', 1.6);
    for (const [a, b, r] of [[-25, -20, 8], [-10, -24, 7], [8, -22, 8], [23, -21, 7], [-16, -10, 7], [1, -10, 7], [17, -10, 7]]) line(g, `M${a - r / 2},${b} q${r / 2},4 ${r},-1`, INK, 2.6);
    shape(g, 'M-34,-41 Q0,-30 34,-41 L34,-33 Q0,-22 -34,-33 Z', '#a81c10', 1.4);
    shape(g, `M${x - 8},-36 q8,-7 16,0 q0,10 -8,11 q-8,-1 -8,-11 Z`, gilt(g, -40, -24), 1.4);
    return;
  }
  // 官袍：中線、玉帶、胸前團花
  shape(g, `M${x - 9},-72 L${x + 9},-72 L${x + 12},3 L${x - 12},3 Z`, c.trim, 1.4);
  g.strokeStyle = GOLD[2];
  g.lineWidth = 1.2;
  for (const y of [-24, -14]) {
    curl(g, x - 5, y, 4, 1);
    curl(g, x + 5, y, 4, -1, Math.PI);
  }
  shape(g, 'M-34,-41 Q0,-31 34,-41 L34,-33 Q0,-23 -34,-33 Z', role === 'spear' ? '#2d6ea8' : role === 'dart' ? '#15a29a' : '#8f1a0e', 1.4);
  for (const k of [-22, -12, 12, 22]) shape(g, `M${k + x - 3.4},${-37 + 5 - Math.abs(k) * 0.16} h7 v6 h-7 Z`, gilt(g, -38, -26), 1.1);
  dot(g, x, -32, 6.5, gilt(g, -39, -25), 1.4);
  dot(g, x, -32, 3, role === 'palm' ? '#2fae8a' : '#c22413', 1);
  dot(g, x, -51, 9.5, role === 'blade' ? '#8f1a0e' : c.lining, 1.4);
  g.strokeStyle = role === 'blade' ? GOLD[2] : c.main === '#eef3f7' ? '#2d6ea8' : c.main;
  g.lineWidth = 1.4;
  curl(g, x, -51, 6.5, 1);
}

function back(g: G, role: Role): void {
  const c = CLOTH[role];
  if (role === 'bomb') {
    shape(g, 'M-40,-76 L40,-76 L40,4 L-40,4 Z', c.skin, 0);
    shape(g, 'M-34,-44 Q0,-34 34,-44 L34,-38 Q0,-28 -34,-38 Z', c.main, 1.4);
    shape(g, 'M-3,-40 l-9,-7 l1,12 Z M3,-40 l9,-7 l-1,12 Z', c.main, 1.4);
    shape(g, 'M-44,-20 Q0,-10 44,-20 L44,6 L-44,6 Z', '#2f7d74', 1.6);
    return;
  }
  if (role === 'hero') {
    shape(g, 'M-8,-62 L14,-60 L12,-44 L-9,-46 Z', '#2f7d74', 1.6);
    shape(g, 'M-33,-47 Q0,-38 33,-47 L33,-41 Q0,-32 -33,-41 Z', '#1c1a2b', 1.4);
    return;
  }
  dot(g, 0, -44, 13, c.trim, 1.4);
  g.strokeStyle = GOLD[2];
  g.lineWidth = 1.5;
  curl(g, 0, -44, 9, 1);
  line(g, 'M0,-30 L0,2', c.dark, 1.8);
}

/** 雲肩 */
function collar(g: G, role: Role, x: number, turn: Turn): void {
  const c = CLOTH[role];
  if (role === 'hero') {
    if (turn >= 0) shape(g, `M-17,-72 Q${x - 8},-68 ${x},-56 Q${x + 8},-68 17,-72 Q0,-78 -17,-72 Z`, '#fff6dc', 1.8);
    return;
  }
  shape(g, 'M-17,-73 Q0,-66 17,-73 C27,-70 32,-64 32,-56 Q26,-51 21,-57 Q17,-48 10,-54 Q5,-44 0,-51 Q-5,-44 -10,-54 Q-17,-48 -21,-57 Q-26,-51 -32,-56 C-32,-64 -27,-70 -17,-73 Z', linear(g, 0, -74, 0, -46, c.lining, c.trim), 2);
  g.strokeStyle = GOLD[1];
  g.lineWidth = 1.2;
  for (const s of [-1, 1]) {
    curl(g, s * 22 + x * 0.2, -62, 4, s, s > 0 ? 0 : Math.PI);
    curl(g, s * 9 + x * 0.5, -60, 3.6, -s, s > 0 ? Math.PI : 0);
  }
}

// ── 袖子：原點在肩膀，朝 +x 伸出去 ──

export function sleeve(g: G, role: Role): void {
  const c = CLOTH[role];
  if (role === 'ram' || role === 'bomb') {
    // 光手臂
    shape(g, 'M-6,-8 Q14,-11 34,-6 L34,6 Q14,10 -6,8 Z', linear(g, 0, -10, 0, 10, c.skin, c.skin, role === 'ram' ? '#8d5530' : '#e09a7c'), 2);
    if (role === 'ram') shape(g, 'M20,-9 L31,-8 L31,8 L20,9 Z', '#3a2015', 1.6);
    else shape(g, 'M25,-7.5 L30,-7 L30,7 L25,7.5 Z', gilt(g, -8, 8), 1.4);
    return;
  }
  shape(g, 'M-7,-9 C6,-12 18,-13 33,-19 Q39,0 35,20 C20,16 8,13 -5,10 Z', linear(g, 0, -18, 0, 20, c.light, c.main, c.dark), 2.2);
  line(g, 'M6,2 Q18,4 31,11', c.dark, 1.6);
  line(g, 'M8,-4 Q20,-6 32,-6', c.dark, 1.2);
  shape(g, 'M29,-17 L35,-20 Q41,0 37,21 L30,18 Q34,0 29,-17 Z', c.trim, 1.6);
  if (role === 'hero') return;
  // 白水袖
  shape(g, 'M35,-19 L42,-17 Q47,0 43,19 L37,20 Q41,0 35,-19 Z', '#fffaf0', 1.6);
}

/** 木頭手：看得到指節是一塊一塊的 */
export function hand(g: G, role: Role): void {
  const { skin } = CLOTH[role];
  if (role === 'palm') {
    // 白眉仙的招牌：手掌比臉大
    shape(g, 'M-6,-9 L4,-10 L3,-22 Q7,-27 10,-22 L12,-11 L14,-27 Q18,-31 21,-26 L20,-10 L25,-23 Q30,-25 31,-20 L27,-5 L33,-12 Q38,-12 37,-7 L28,8 Q20,17 6,14 L-6,9 Z', linear(g, 0, -28, 0, 16, '#ffd9bf', skin, '#c57a55'), 2.2);
    line(g, 'M7,-3 Q14,-7 22,-2', '#b06a48', 1.5);
    line(g, 'M8,5 Q15,3 21,5', '#b06a48', 1.5);
    return;
  }
  dot(g, 3, 0, 6.6, radial(g, 1, -2, 9, '#ffffff', skin), 1.9);
  line(g, 'M5,-4 q3,1 4,3 M5,0 q3,0 5,1', INK, 1.1);
}

// ── 兵器：原點在手，朝 +x ──

const steel = (g: G, y0: number, y1: number) => linear(g, 0, y0, 0, y1, '#ffffff', '#cfdbe2', '#7b8d98', '#4a5a64');

export function weapon(g: G, role: Role): void {
  if (role === 'blade') {
    shape(g, 'M-16,-3 L20,-3 L20,3 L-16,3 Z', '#8f1a0e', 1.8);
    pompom(g, -18, 0, 4.6, '#d62a16', '#ffb08a');
    shape(g, 'M22,-6 C40,-9 58,-19 80,-21 C84,-8 78,9 62,15 C46,18 32,10 22,7 Z', steel(g, -20, 15), 2.4);
    line(g, 'M28,2 C44,3 58,-3 76,-15', '#5c6d77', 1.5);
    for (const [x, y] of [[40, -8], [51, -12], [62, -16]]) dot(g, x, y + 2, 2.4, GOLD[2], 1.2);
    shape(g, 'M17,-10 L25,-9 L25,10 L17,11 Z', gilt(g, -10, 11), 1.8);
  } else if (role === 'spear') {
    shape(g, 'M-44,-2.2 L62,-2.2 L62,2.2 L-44,2.2 Z', linear(g, 0, -3, 0, 3, '#e7564a', '#7c110a'), 1.6);
    shape(g, 'M62,-6 L70,-7 L94,0 L70,7 L62,6 Z', steel(g, -7, 7), 2);
    line(g, 'M66,0 L88,0', '#5c6d77', 1.2);
    // 紅纓
    shape(g, 'M58,-4 Q50,4 54,17 L58,12 L61,19 L64,12 L69,16 Q70,4 65,-4 Z', '#d62a16', 1.6);
    shape(g, 'M56,-5 L66,-5 L66,5 L56,5 Z', gilt(g, -5, 5), 1.5);
  } else if (role === 'dart') {
    for (const a of [-0.5, 0, 0.5]) {
      g.save();
      g.rotate(a);
      shape(g, 'M8,-3.2 L14,-4 L36,0 L14,4 L8,3.2 Z', steel(g, -4, 4), 1.7);
      shape(g, 'M5,-2 L10,-2 L10,2 L5,2 Z', '#15a29a', 1.1);
      g.restore();
    }
    line(g, 'M4,4 q-6,6 -3,14 q4,5 0,10', '#15a29a', 2.2);
  } else if (role === 'spin') {
    shape(g, 'M-12,-2.6 L34,-2.6 L34,2.6 L-12,2.6 Z', '#6b3a1c', 1.7);
    shape(g, 'M20,-3 C18,-14 24,-22 36,-25 C46,-14 46,14 36,25 C24,22 18,14 20,3 Z', steel(g, -25, 25), 2.3);
    line(g, 'M36,-20 Q42,0 36,20', '#ffffff', 1.6);
    dot(g, 26, 0, 3.4, GOLD[2], 1.4);
  }
}

/** 一整串比他還大的鞭炮 */
export function crackers(g: G, glow: number): void {
  const red = (x: number, y: number) => linear(g, x - 6, y, x + 6, y, '#ff8a6a', '#d62a16', '#8c140b');
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = -19 + col * 12.6 + (row % 2) * 2;
      const y = -50 + row * 11.5;
      shape(g, `M${x - 5.6},${y - 7} L${x + 5.6},${y - 6} L${x + 5.6},${y + 7} L${x - 5.6},${y + 6} Z`, red(x, y), 1.7);
      line(g, `M${x - 5.4},${y - 3.6} l11,1 M${x - 5.4},${y + 3} l11,1`, GOLD[2], 1.4);
    }
  }
  // 引信
  line(g, 'M18,-56 q8,-8 4,-17 q-3,-8 5,-13', '#3a2015', 3.4);
  line(g, 'M18,-56 q8,-8 4,-17 q-3,-8 5,-13', '#e8c88a', 1.6);
  const r = 5 + glow * 3;
  dot(g, 27, -87, r * 1.9, radial(g, 27, -87, r * 1.9, 'rgba(255,240,170,.95)', 'rgba(255,150,30,.55)', 'rgba(255,90,0,0)'));
  g.fillStyle = '#fffbe0';
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + glow * 2;
    const q = i % 2 ? r * 0.4 : r * (1 + ((i * 7) % 5) * 0.1);
    g.lineTo(27 + Math.cos(a) * q, -87 + Math.sin(a) * q);
  }
  g.fill();
}

/** 背後插的：靠旗、翎子、飄帶、大葫蘆 */
export function backdrop(g: G, role: Role, sway: number): void {
  if (role === 'blade') {
    for (const [a, l] of [[-0.95, 62], [-0.36, 72], [0.36, 72], [0.95, 62]]) {
      g.save();
      g.translate(a * 6, -62);
      g.rotate(a + sway * 0.06 * (1 + Math.abs(a)));
      line(g, `M0,0 L0,${-l}`, INK, 3.4);
      line(g, `M0,0 L0,${-l}`, GOLD[2], 1.6);
      const s = a < 0 ? -1 : 1;
      shape(g, `M0,${-l} L${s * 26},${-l + 13 + sway * 2} L0,${-l + 36} Z`, linear(g, 0, -l, 0, -l + 34, '#ee4a2c', '#a81c10'), 2);
      line(g, `M${s * 3},${-l + 6} L${s * 18},${-l + 13 + sway * 1.4} L${s * 3},${-l + 28}`, GOLD[2], 1.7);
      g.restore();
    }
  } else if (role === 'spear') {
    // 雉尾翎：兩根長長彎出去
    for (const s of [-1, 1]) {
      const tip = `${s * (52 + sway * 3)},${-128 + sway * 3 * s}`;
      const d = `M${s * 8},-132 C${s * 16},-176 ${s * 46},-172 ${tip}`;
      line(g, d, INK, 6.4);
      line(g, d, '#a9572a', 4);
      g.setLineDash([2.4, 5]);
      line(g, d, '#fff0cf', 4);
      g.setLineDash([]);
    }
    shape(g, 'M-24,-66 C-42,-46 -46,-20 -42,-2 L42,-2 C46,-20 42,-46 24,-66 Z', linear(g, 0, -66, 0, 0, '#4d92cc', '#1c4a78'), 2.2);
  } else if (role === 'dart') {
    for (const s of [-1, 1]) {
      const d = `M${s * 18},-64 C${s * 44},-70 ${s * (40 + sway * 5)},-34 ${s * 50},-22 C${s * 56},-12 ${s * (44 - sway * 5)},-4 ${s * 54},4`;
      line(g, d, INK, 9);
      line(g, d, '#15a29a', 6);
      line(g, d, '#8fe8dd', 1.6);
    }
  } else if (role === 'ram') {
    // 背一顆酒葫蘆
    shape(g, 'M-36,-62 q-8,-8 0,-14 q9,-3 11,5 q10,4 8,17 q-3,13 -16,12 q-13,-3 -12,-13 q2,-6 9,-7 Z', linear(g, -46, 0, -18, 0, '#e08a3a', '#a04a16'), 2.1);
    line(g, 'M-40,-56 q10,6 22,2', '#c22413', 3);
  } else if (role === 'palm') {
    shape(g, 'M-22,-66 C-40,-48 -46,-22 -44,0 L44,0 C46,-22 40,-48 22,-66 Z', linear(g, 0, -66, 0, 0, '#dfe6ec', '#92a2b2'), 2.2);
  }
}
