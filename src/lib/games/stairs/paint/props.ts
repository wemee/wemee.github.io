/** 家具與雜物。座標都是「放在地上的那一點」：x 是中間（或左緣，看註解），y 是底 */
import { HAND, INK, type Pen, mix, noise } from './pen';

/** 一個剪影小人。pose：站、坐、舉手、彎腰做事 */
export function person(
  p: Pen,
  x: number,
  y: number,
  o: { top?: string; bottom?: string; hair?: string; skin?: string; h?: number; pose?: 'stand' | 'sit' | 'work' | 'wave' | 'sing'; flip?: boolean; bun?: boolean } = {},
) {
  const { top = '#d8573c', bottom = '#2f3a5c', hair = '#241b2c', skin = '#efb98d', h = 78, pose = 'stand', flip = false, bun = false } = o;
  p.at(x, y, () => {
    const hip = pose === 'sit' ? -24 : -34;
    const neck = hip - 24;
    if (pose === 'sit') {
      p.line(bottom, 11, 0, hip + 2, 17, hip + 3, 18, -5);
      p.box(12, -5, 15, 5, INK, 2);
    } else {
      p.line(bottom, 9, -4, hip, -5, -4).line(bottom, 9, 4, hip, 6, -4);
      p.box(-10, -5, 11, 5, INK, 2).box(2, -5, 12, 5, INK, 2);
    }
    p.path(`M-10 ${hip + 4}Q-12 ${neck + 2} -4 ${neck}H5Q12 ${neck + 2} 10 ${hip + 4}Z`, top);
    const arm = mix(top, '#1d1829', 0.16);
    if (pose === 'wave') p.line(arm, 6, 6, neck + 6, 15, neck - 4, 17, neck - 18).disc(17, neck - 21, 3.6, skin);
    else if (pose === 'work') p.line(arm, 6, 4, neck + 7, 14, neck + 15, 24, neck + 10).disc(26, neck + 10, 3.6, skin);
    else if (pose === 'sing') p.line(arm, 6, 4, neck + 7, 16, neck + 9, 13, neck - 5).disc(12, neck - 7, 3.6, skin);
    else if (pose === 'sit') p.line(arm, 6, 3, neck + 7, 8, neck + 18, 18, hip - 4).disc(19, hip - 4, 3.4, skin);
    else p.line(arm, 6, 0, neck + 7, -1, hip + 2).disc(-1, hip + 5, 3.4, skin);
    p.box(-2.5, neck - 5, 6, 8, mix(skin, '#8a4a30', 0.25));
    p.disc(1, neck - 13, 9.5, skin, 10.5);
    p.path(`M-9 ${neck - 12}Q-11 ${neck - 26} 2 ${neck - 25}Q12 ${neck - 24} 11 ${neck - 16}Q4 ${neck - 20} -2 ${neck - 18}Q-4 ${neck - 12} -9 ${neck - 12}Z`, hair);
    if (bun) p.disc(-7, neck - 23, 5, hair);
    p.disc(6.5, neck - 13, 1.2, INK);
  }, { scale: h / 81, flip });
}

export function plant(p: Pen, x: number, y: number, s = 1, pot = '#b5573a', leaf = '#4f8a56') {
  p.at(x, y, () => {
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (i - 4) * 0.3;
      const r = 26 + noise(i + x) * 14;
      const [ex, ey] = [Math.cos(a) * r, -14 + Math.sin(a) * r];
      p.path(`M0 -14Q${ex * 0.3 - 5} ${ey * 0.7} ${ex} ${ey}Q${ex * 0.6 + 4} ${ey * 0.5} 0 -14`, i % 2 ? leaf : mix(leaf, '#1d1829', 0.2));
    }
    p.poly(pot, -11, -16, 11, -16, 8, 0, -8, 0).box(-13, -19, 26, 5, mix(pot, '#ffffff', 0.16), 1);
  }, { scale: s });
}

export function crt(p: Pen, x: number, y: number, w = 62, body = '#5b3d2e') {
  const h = w * 0.76;
  p.box(x - w / 2, y - h, w, h, body, 4).box(x - w / 2 + 4, y - h + 4, w * 0.72, h - 8, INK, 7);
  p.box(x - w / 2 + 6, y - h + 6, w * 0.72 - 4, h - 12, '#8fd3d1', 6);
  p.disc(x + w / 2 - 8, y - h + 12, 3.5, '#d9c7a3').disc(x + w / 2 - 8, y - h + 23, 3.5, '#d9c7a3');
  for (let i = 0; i < 4; i++) p.box(x + w / 2 - 12, y - 16 + i * 3, 8, 1, INK);
}

/** 三夾板隔間那種直條木紋 */
export function planks(p: Pen, x: number, y: number, w: number, h: number, c: string, step = 18) {
  p.box(x, y, w, h, c);
  for (let i = 0; i * step < w; i++) {
    p.box(x + i * step, y, 1.4, h, mix(c, INK, 0.28));
    p.box(x + i * step + 3 + noise(i) * 9, y + noise(i + 9) * h * 0.6, 1, 18 + noise(i + 4) * 40, mix(c, INK, 0.12));
  }
}

export function tiles(p: Pen, x: number, y: number, w: number, h: number, c: string, size = 15, gap = '#ffffff') {
  p.box(x, y, w, h, c);
  const { g } = p;
  g.strokeStyle = gap;
  g.lineWidth = 1;
  g.beginPath();
  for (let i = x + size; i < x + w; i += size) {
    g.moveTo(i, y);
    g.lineTo(i, y + h);
  }
  for (let j = y + size; j < y + h; j += size) {
    g.moveTo(x, j);
    g.lineTo(x + w, j);
  }
  g.stroke();
}

/** 日光燈管 */
export function tube(p: Pen, x: number, y: number, w = 90) {
  p.box(x - w / 2, y, w, 5, '#cfd4cc', 1).box(x - w / 2 + 4, y + 5, w - 8, 4, '#ffffff', 2);
}

export function bulb(p: Pen, x: number, y: number, len: number, c = '#ffe3a0') {
  p.line(INK, 1.4, x, y, x, y + len).disc(x, y + len + 5, 5, c).box(x - 2.5, y + len - 3, 5, 5, '#6d5a4d');
}

export function lampshade(p: Pen, x: number, y: number, len: number, c = '#c8452f') {
  p.line(INK, 1.6, x, y, x, y + len).path(`M${x - 17} ${y + len + 14}Q${x - 14} ${y + len} ${x} ${y + len}Q${x + 14} ${y + len} ${x + 17} ${y + len + 14}Z`, c);
  p.box(x - 8, y + len + 14, 16, 3, '#fff3c9', 2);
}

export function calendar(p: Pen, x: number, y: number, n = '24', c = '#c8321f') {
  p.box(x, y, 30, 40, '#fbf5e6').box(x, y, 30, 9, c).text(n, x + 15, y + 25, 17, c);
}

/** 廟裡、店裡都有的紅燈籠 */
export function lantern(p: Pen, x: number, y: number, s = 1, word = '', c = '#d6321f') {
  p.at(x, y, () => {
    p.line(INK, 1.2, 0, -10, 0, 0).disc(0, 13, 14, c, 13);
    p.ring(0, 13, 7, mix(c, INK, 0.22), 1.2, 13).ring(0, 13, 13, mix(c, INK, 0.22), 1.2, 13);
    p.box(-6, -1, 12, 4, '#e8b53c').box(-6, 24, 12, 4, '#e8b53c').line('#e8b53c', 1.4, 0, 28, 0, 38);
    if (word) p.text(word, 0, 13, 13, '#ffe9b0');
  }, { scale: s });
}

export function gas(p: Pen, x: number, y: number, c = '#8d9aa6') {
  p.box(x - 10, y - 40, 20, 40, c, 6).box(x - 10, y - 28, 20, 9, '#c8452f').box(x - 5, y - 46, 10, 7, mix(c, INK, 0.3), 2).box(x - 9, y - 40, 3, 36, mix(c, '#ffffff', 0.35), 2);
}

export function scooter(p: Pen, x: number, y: number, c = '#c8452f', flip = false) {
  p.at(x, y, () => {
    p.disc(-24, -9, 9, INK).disc(-24, -9, 4, '#9aa0a8').disc(24, -9, 9, INK).disc(24, -9, 4, '#9aa0a8');
    p.path('M-34 -16Q-34 -33 -18 -34H-4L0 -16H16L20 -44H26L30 -20Q22 -22 14 -10H-16Q-18 -20 -34 -16Z', c);
    p.box(-32, -38, 30, 6, INK, 3).line(INK, 3, 20, -44, 14, -50).disc(27, -40, 3.4, '#ffe9a8');
    p.line('#7e8791', 1.6, 18, -48, 13, -60).disc(12, -61, 4, '#7e8791', 3);
  }, { flip });
}

export function car(p: Pen, x: number, y: number, c = '#3f6ea5', flip = false) {
  p.at(x, y, () => {
    p.path('M-58 -12Q-60 -28 -44 -30L-28 -48Q-25 -51 -18 -51H14Q20 -51 24 -47L38 -31Q58 -29 58 -14V-9H-58Z', c);
    p.path('M-36 -30L-24 -45H-6V-30Z', '#2b3346').path('M-1 -30V-45H13Q17 -45 20 -42L31 -30Z', '#2b3346');
    p.path('M-58 -12H58V-7H-58Z', mix(c, INK, 0.4)).box(48, -25, 9, 6, '#ffe9a8', 2).box(-58, -25, 6, 7, '#d6321f', 2);
    for (const wx of [-34, 34]) p.disc(wx, -9, 11, INK).disc(wx, -9, 5, '#aab1b8');
    p.line(mix(c, INK, 0.35), 1.2, -3.5, -45, -3.5, -14).box(-20, -26, 8, 2, mix(c, INK, 0.45)).box(6, -26, 8, 2, mix(c, INK, 0.45));
  }, { flip });
}

export function cat(p: Pen, x: number, y: number, c = '#e0913f', flip = false, s = 1) {
  p.at(x, y, () => {
    p.path('M-14 0Q-16 -20 -2 -22Q8 -22 10 -10V0Z', c).line(c, 4, -13, -3, -24, -5, -25, -16);
    p.disc(8, -23, 8.5, c, 7.5).poly(c, 0, -26, 2, -36, 8, -29).poly(c, 9, -29, 15, -35, 16, -25);
    p.disc(6, -24, 1.2, INK).disc(12, -24, 1.2, INK).line(INK, 0.9, 7, -20, 9, -19, 11, -20);
  }, { flip, scale: s });
}

export function bag(p: Pen, x: number, y: number, c = '#f09bb0', s = 1) {
  p.at(x, y, () => {
    p.path('M-13 -2Q-18 -16 -5 -21L-7 -27L0 -24L7 -28L5 -21Q18 -16 13 -2Q0 2 -13 -2Z', c);
    p.path('M-4 -20Q-10 -12 -9 -3M5 -20Q10 -12 8 -4', null, mix(c, INK, 0.22), 1.3).path('M-9 -14Q-11 -9 -9 -6', null, mix(c, '#ffffff', 0.6), 1.8);
  }, { scale: s });
}

export function carton(p: Pen, x: number, y: number, w: number, h: number, c = '#c99a62') {
  p.box(x, y - h, w, h, c).box(x + w * 0.42, y - h, w * 0.16, h, mix(c, '#fff2d0', 0.45)).box(x, y - h, w, 2, mix(c, '#ffffff', 0.35));
  p.box(x + w - 2.5, y - h, 2.5, h, mix(c, INK, 0.2)).box(x + 4, y - 10, w * 0.22, 5, mix(c, INK, 0.35));
}

export function fan(p: Pen, x: number, y: number, c = '#7fb7b0') {
  p.box(x - 13, y - 4, 26, 4, mix(c, INK, 0.25), 2).line(mix(c, INK, 0.25), 4, x, y - 4, x, y - 40);
  p.ring(x, y - 54, 16, mix(c, INK, 0.15), 1.5).disc(x, y - 54, 4, mix(c, INK, 0.3));
  for (let i = 0; i < 8; i++) p.line(mix(c, INK, 0.15), 0.8, x, y - 54, x + Math.cos(i * 0.785) * 16, y - 54 + Math.sin(i * 0.785) * 16);
}

/** 貼在牆上的手寫告示 */
export const paperSize = (lines: string[], size: number) => ({
  w: Math.max(...lines.map((l) => [...l].length)) * size * 1.02 + 18,
  h: lines.length * size * 1.32 + 14,
});

/** 貼在牆上的一張紙。x 是中間，y 是上緣 */
export function notice(p: Pen, x: number, y: number, lines: string[], o: { paper?: string; ink?: string; angle?: number; size?: number } = {}) {
  const { paper = '#fffbe9', ink = '#b3271a', angle = -0.03, size = 13 } = o;
  const { w, h } = paperSize(lines, size);
  p.at(x, y, () => {
    p.box(-w / 2 + 2, 3, w, h, 'rgba(40,25,50,.22)').box(-w / 2, 0, w, h, paper);
    p.poly('rgba(120,90,60,.10)', w / 2, h, w / 2 - 13, h, w / 2, h - 13);
    p.box(-15, -4, 30, 9, 'rgba(230,205,130,.75)');
    lines.forEach((l, i) => p.text(l, 0, 13 + size * 0.3 + i * size * 1.32, size, ink, { font: HAND }));
  }, { angle });
}

/** 房間的燈光：先壓暗四周，再從燈的位置亮起來 */
export function light(p: Pen, w: number, h: number, x: number, y: number, r: number, warm = 'rgba(255,214,140,.55)', dark = 'rgba(38,20,66,.62)') {
  const { g } = p;
  const f = g.createRadialGradient(x, y, r * 0.25, x, y, r * 1.55);
  f.addColorStop(0, 'rgba(255,255,255,0)');
  f.addColorStop(1, dark);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = f;
  g.fillRect(0, 0, w, h);
  g.restore();
  p.clip(0, 0, w, h, () => p.glow(x, y, r, warm, 'soft-light').glow(x, y, r * 0.5, warm.replace(/[\d.]+\)$/, '.3)'), 'screen'));
}
