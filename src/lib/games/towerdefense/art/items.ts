/** 桌上那六樣東西和藍白拖。x, y 是底部中心；level 0～2 會越來越大、越來越花俏。 */
import { ITEMS } from '../config';
import type { ItemKind } from '../types';
import { FONT, TAU, blob, cast, loop, noise, oval, rounded, trace, type Ctx } from './pen';

export interface ItemPose {
  kind: ItemKind;
  x: number;
  y: number;
  level: number;
  /** 秒，讓會動的動 */
  t: number;
  /** 剛擺下去的彈跳 1 是正常大小 */
  scale?: number;
  angle?: number;
  /** 電蚊拍 0～1；鹽罐灑的那一下 0～1 */
  charge?: number;
  /** 鹽罐往哪邊倒、電風扇正在吹 */
  act?: number;
  aim?: number;
  toppled?: boolean;
  /** 方糖剩幾成 */
  left?: number;
  id?: number;
  /** 不畫影子（剪影只要東西本身的形狀） */
  bare?: boolean;
}

const GROW = [1, 1.14, 1.3];

/** 地上的那一層：醬油漬、辣椒碎、灑出來的糖。一定先畫，螞蟻走在上面 */
/** 醬油滲進布裡，格子要透得出來。所有的一次填完，疊在一起的地方才不會變黑 */
export function drawPuddles(g: Ctx, list: ItemPose[]) {
  const soak = (color: string, grow: number, dx = 0, dy = 0) => {
    g.beginPath();
    for (const p of list) {
      const r = ITEMS.soy.tiers[p.level].range * (p.scale ?? 1) + grow;
      if (r > 1) trace(g, blob(p.x + dx, p.y + dy, r, p.id ?? 1, 0.07));
    }
    g.fillStyle = color;
    g.fill();
  };
  g.save();
  g.globalCompositeOperation = 'multiply';
  soak('rgb(216,176,150)', 4, 0, 1);
  soak('rgb(196,128,82)', 0);
  soak('rgb(214,170,136)', -7, -1, -1);
  g.globalCompositeOperation = 'source-over';
  for (const p of list) {
    const seed = p.id ?? 1;
    const r = ITEMS.soy.tiers[p.level].range * (p.scale ?? 1);
    for (let i = 0; i < 6; i++) {
      const a = noise(seed + i * 1.7) * TAU;
      const d = r * (1.1 + noise(seed + i * 2.3) * 0.16);
      g.fillStyle = '#5a2410';
      oval(g, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1.6 + noise(seed + i) * 3.4);
      g.fill();
    }
  }
  g.restore();
}

export function drawGround(g: Ctx, p: ItemPose) {
  const range = ITEMS[p.kind].tiers[p.level].range;
  const s = p.scale ?? 1;
  const seed = p.id ?? 1;
  if (p.kind === 'soy') drawPuddles(g, [p]);
  else if (p.kind === 'chili') {
    const n = 26 + p.level * 12;
    for (let i = 0; i < n; i++) {
      const a = noise(seed * 3 + i) * TAU;
      const d = Math.sqrt(noise(seed + i * 5.1)) * range * s;
      const [x, y] = [p.x + Math.cos(a) * d, p.y + Math.sin(a) * d];
      g.fillStyle = 'rgba(60,10,10,.4)';
      oval(g, x + 1, y + 1.4, 2.6, 1.7, a);
      g.fill();
      g.fillStyle = i % 5 === 0 ? '#ffd27a' : i % 2 ? '#c3160f' : '#8f0e0c';
      oval(g, x, y, i % 5 === 0 ? 1.7 : 2.8, i % 5 === 0 ? 1.4 : 1.7, a);
      g.fill();
    }
  } else if (p.kind === 'sugar') {
    for (let i = 0; i < 22; i++) {
      const a = noise(seed * 3 + i) * TAU;
      const d = 14 + noise(seed + i * 5.1) * 20;
      g.fillStyle = '#fff';
      g.fillRect(p.x + Math.cos(a) * d * s, p.y + Math.sin(a) * d * s * 0.9, 1.8, 1.8);
    }
  }
}

/** 醬油的反光，畫在所有醬油漬之後，連在一起的幾灘才不會有接縫 */
export function drawGloss(g: Ctx, p: ItemPose) {
  if (p.kind !== 'soy') return;
  const r = ITEMS.soy.tiers[p.level].range * (p.scale ?? 1);
  g.save();
  g.globalCompositeOperation = 'screen';
  g.fillStyle = 'rgba(255,200,150,.2)';
  g.beginPath();
  g.ellipse(p.x - r * 0.38, p.y - r * 0.5, r * 0.42, r * 0.13, -0.5, 0, TAU);
  g.fill();
  g.fillStyle = 'rgba(255,240,220,.5)';
  g.beginPath();
  g.ellipse(p.x - r * 0.5, p.y - r * 0.53, r * 0.16, r * 0.045, -0.62, 0, TAU);
  g.fill();
  g.strokeStyle = 'rgba(255,170,110,.22)';
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(p.x, p.y, r * 0.86, r * 0.84, 0, 0.3, 1.5);
  g.stroke();
  g.restore();
}

export function drawItem(g: Ctx, p: ItemPose) {
  const k = GROW[p.level] * (p.scale ?? 1);
  g.save();
  g.translate(p.x, p.y);
  g.scale(k, k);
  if (p.toppled) {
    g.translate(0, 4);
    g.rotate(1.25);
  }
  DRAW[p.kind](g, p);
  g.restore();
}

const DRAW: Record<ItemKind, (g: Ctx, p: ItemPose) => void> = { soy, zapper, salt, chili, sugar, fan };

/** 便當裡的小魚醬油 */
function soy(g: Ctx, p: ItemPose) {
  g.save();
  g.rotate(-0.55);
  g.fillStyle = 'rgba(20,4,8,.4)';
  oval(g, 3, 6, 21, 9);
  if (!p.bare) g.fill();
  const fish = () => {
    g.beginPath();
    g.moveTo(19, -2.5);
    g.bezierCurveTo(12, -12, -6, -12, -13, -3);
    g.lineTo(-23, -9);
    g.quadraticCurveTo(-20, 0, -23, 9);
    g.lineTo(-13, 3);
    g.bezierCurveTo(-6, 12, 12, 12, 19, 2.5);
    g.closePath();
  };
  fish();
  const body = g.createLinearGradient(0, -11, 0, 11);
  body.addColorStop(0, '#b98a62');
  body.addColorStop(0.4, '#6b3418');
  body.addColorStop(1, '#3a150a');
  g.fillStyle = body;
  g.fill();
  g.strokeStyle = 'rgba(255,240,220,.85)';
  g.lineWidth = 1.7;
  g.stroke();
  g.strokeStyle = 'rgba(255,236,210,.45)';
  g.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.arc(-7 + i * 5, 0, 5.5, -1, 1);
    g.stroke();
  }
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(-22, s * 7);
    g.lineTo(-14, s * 2);
    g.stroke();
  }
  oval(g, 11.5, -3.4, 2.2);
  g.fillStyle = '#fff5e2';
  g.fill();
  oval(g, 12, -3.4, 1.1);
  g.fillStyle = '#23100a';
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.65)';
  g.beginPath();
  g.ellipse(0, -7, 8, 1.8, 0.02, 0, TAU);
  g.fill();
  // 紅蓋子
  g.fillStyle = '#e2392f';
  rounded(g, 18, -5, 8.5, 10, 2);
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.45)';
  g.fillRect(19.4, -3.6, 5.4, 1.8);
  g.fillStyle = 'rgba(90,8,10,.35)';
  g.fillRect(19, 2.2, 7, 2);
  g.restore();
  if (p.level > 0) crown(g, 0, -17, p.level);
}

/** 電蚊拍：黃框、三層網、紅燈 */
function zapper(g: Ctx, p: ItemPose) {
  const charge = p.charge ?? 1;
  const lift = 9;
  g.save();
  g.rotate(-0.5);
  // 影子
  g.save();
  g.rotate(0.5);
  g.translate(10, 9);
  g.rotate(-0.5);
  g.fillStyle = `rgba(46,18,52,${p.bare ? 0 : 0.32})`;
  oval(g, 0, -4, 21, 26);
  g.fill();
  g.fillRect(-4.5, 18, 9, 28);
  g.restore();
  g.translate(-2, -lift);
  // 握把
  const grip = g.createLinearGradient(-5, 0, 5, 0);
  grip.addColorStop(0, '#ffd84f');
  grip.addColorStop(0.55, '#f0b01f');
  grip.addColorStop(1, '#b97a10');
  g.fillStyle = grip;
  g.beginPath();
  g.moveTo(-8, 18);
  g.lineTo(8, 18);
  g.lineTo(5, 28);
  g.lineTo(5, 47);
  g.quadraticCurveTo(0, 52, -5, 47);
  g.lineTo(-5, 28);
  g.closePath();
  g.fill();
  g.fillStyle = '#3a3142';
  rounded(g, -3.6, 33, 7.2, 13, 3);
  g.fill();
  // 紅燈：充飽才亮
  const on = charge >= 1;
  g.fillStyle = on ? '#ff3b30' : '#7a2620';
  oval(g, 0, 24, 2.6);
  g.fill();
  if (on) {
    g.fillStyle = 'rgba(255,80,60,.35)';
    oval(g, 0, 24, 5.5 + Math.sin(p.t * 9) * 0.8);
    g.fill();
  }
  // 網面
  oval(g, 0, -4, 19, 24);
  g.fillStyle = on ? 'rgba(176,214,255,.5)' : 'rgba(226,230,240,.42)';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = on ? 'rgba(236,246,255,.95)' : 'rgba(96,100,120,.75)';
  g.lineWidth = 0.85;
  g.beginPath();
  for (let i = -20; i <= 20; i += 4.4) {
    g.moveTo(i, -30);
    g.lineTo(i, 22);
  }
  for (let i = -28; i <= 22; i += 4.4) {
    g.moveTo(-20, i);
    g.lineTo(20, i);
  }
  g.stroke();
  g.fillStyle = `rgba(120,190,255,${0.4 * Math.min(charge, 1)})`;
  // 電力像水一樣往上滿
  g.fillRect(-20, 20 - 48 * Math.min(charge, 1), 40, 50);
  if (on) {
    // 網上的小火花
    g.strokeStyle = '#fff';
    g.lineWidth = 1.1;
    const f = Math.floor(p.t * 14);
    for (let k = 0; k < 2; k++) {
      let x = (noise(f + k * 9) - 0.5) * 24;
      let y = -4 + (noise(f * 1.3 + k * 5) - 0.5) * 30;
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 0; i < 4; i++) {
        x += (noise(f + i * 3 + k) - 0.5) * 11;
        y += (noise(f + i * 7 + k) - 0.5) * 11;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  g.restore();
  oval(g, 0, -4, 20, 25);
  g.strokeStyle = '#a86c0c';
  g.lineWidth = 5.6;
  g.stroke();
  g.strokeStyle = '#ffc92e';
  g.lineWidth = 4;
  g.stroke();
  g.strokeStyle = 'rgba(255,250,214,.85)';
  g.lineWidth = 1.3;
  g.beginPath();
  g.ellipse(0, -4, 20.6, 25.6, 0, 3.4, 4.9);
  g.stroke();
  g.restore();
  if (p.level > 0) crown(g, -2, -42, p.level);
}

function salt(g: Ctx, p: ItemPose) {
  const act = p.act ?? 0;
  if (!p.bare) cast(g, 0, 0, 13.5, 32, 0.3);
  g.save();
  const lean = Math.cos(p.aim ?? 0) * act * 0.5;
  g.translate(0, -Math.abs(act) * 5);
  g.rotate(lean);
  const glass = g.createLinearGradient(-14, 0, 14, 0);
  glass.addColorStop(0, '#dfeaf0');
  glass.addColorStop(0.35, '#ffffff');
  glass.addColorStop(1, '#a9bccb');
  // 玻璃罐身，上面看下去是往上縮的
  g.beginPath();
  g.moveTo(-13.5, 0);
  g.quadraticCurveTo(0, 13, 13.5, 0);
  g.lineTo(11, -25);
  g.lineTo(-11, -25);
  g.closePath();
  g.fillStyle = glass;
  g.fill();
  g.save();
  g.clip();
  g.fillStyle = '#fff';
  g.fillRect(-14, -14, 28, 26);
  g.fillStyle = 'rgba(120,145,170,.35)';
  g.fillRect(-14, -15, 28, 2);
  for (let i = 0; i < 24; i++) {
    g.fillStyle = 'rgba(130,150,180,.5)';
    g.fillRect(-12 + noise(i) * 24, -12 + noise(i + 0.4) * 20, 1.1, 1.1);
  }
  g.restore();
  g.strokeStyle = 'rgba(80,100,130,.55)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(-13.5, 0);
  g.quadraticCurveTo(0, 13, 13.5, 0);
  g.lineTo(11, -25);
  g.moveTo(-13.5, 0);
  g.lineTo(-11, -25);
  g.stroke();
  // 貼紙
  g.fillStyle = '#2f6fb4';
  rounded(g, -8, -14, 16, 15, 2);
  g.fill();
  g.fillStyle = '#fff';
  g.font = `12.5px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('鹽', 0, -6);
  // 鐵蓋
  const steel = g.createLinearGradient(-13, 0, 13, 0);
  steel.addColorStop(0, '#eef1f5');
  steel.addColorStop(0.5, '#c3cad4');
  steel.addColorStop(1, '#7c8798');
  g.fillStyle = steel;
  g.beginPath();
  g.moveTo(-12.6, -24);
  g.quadraticCurveTo(0, -14, 12.6, -24);
  g.lineTo(12, -32);
  g.lineTo(-12, -32);
  g.closePath();
  g.fill();
  oval(g, 0, -32, 12, 9.4);
  g.fillStyle = '#dfe4ea';
  g.fill();
  g.strokeStyle = 'rgba(90,100,120,.5)';
  g.lineWidth = 0.9;
  g.stroke();
  g.fillStyle = '#4a5264';
  for (const [hx, hy] of [[0, 0], [5, 0], [-5, 0], [2.5, 3.8], [-2.5, 3.8], [2.5, -3.8], [-2.5, -3.8]]) {
    oval(g, hx, -32 + hy, 1.25, 1.05);
    g.fill();
  }
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.beginPath();
  g.ellipse(-6, -36, 3.4, 1.4, -0.6, 0, TAU);
  g.fill();
  g.fillRect(-10.4, -22, 2, 17);
  g.restore();
  if (p.level > 0) crown(g, 0, -47, p.level);
}

function chili(g: Ctx, p: ItemPose) {
  const one = (angle: number, len: number, dy: number) => {
    g.save();
    g.translate(0, dy);
    g.rotate(angle);
    const shape = () => {
      g.beginPath();
      g.moveTo(-len * 0.5, -4.6);
      g.bezierCurveTo(-len * 0.1, -8.4, len * 0.34, -6, len * 0.62, 3.5);
      g.bezierCurveTo(len * 0.3, 1, -len * 0.05, 6.6, -len * 0.5, 4.6);
      g.quadraticCurveTo(-len * 0.58, 0, -len * 0.5, -4.6);
      g.closePath();
    };
    g.save();
    g.rotate(-angle);
    g.translate(4, 5);
    g.rotate(angle);
    shape();
    g.fillStyle = 'rgba(46,10,30,.32)';
    if (!p.bare) g.fill();
    g.restore();
    shape();
    const skin = g.createLinearGradient(0, -8, 0, 7);
    skin.addColorStop(0, '#ff5a3c');
    skin.addColorStop(0.45, '#dd1d17');
    skin.addColorStop(1, '#8c0b12');
    g.fillStyle = skin;
    g.fill();
    g.strokeStyle = 'rgba(80,4,10,.55)';
    g.lineWidth = 0.9;
    g.stroke();
    g.fillStyle = 'rgba(255,240,220,.85)';
    g.beginPath();
    g.ellipse(-len * 0.05, -4.3, len * 0.22, 1.2, 0.1, 0, TAU);
    g.fill();
    g.fillStyle = '#4c9a3f';
    oval(g, -len * 0.52, 0, 3.4, 5);
    g.fill();
    g.strokeStyle = '#3c7d33';
    g.lineCap = 'round';
    g.lineWidth = 2.6;
    g.beginPath();
    g.moveTo(-len * 0.55, 0);
    g.quadraticCurveTo(-len * 0.72, -2, -len * 0.78, -7);
    g.stroke();
    g.restore();
  };
  one(2.5, 30, -5);
  one(0.35, 32, 5);
  one(-0.5, 34, -2);
  // 熱氣
  for (let i = 0; i < 2 + p.level; i++) {
    const u = (p.t * 0.7 + i / (2 + p.level)) % 1;
    flame(g, (noise(i + 3) - 0.5) * 26, -8 - u * 16, 5.2 * (1 - u), p.t * 9 + i * 4, 0.75 * (1 - u));
  }
  if (p.level > 0) crown(g, 0, -24, p.level);
}

/** 一小朵火。t 只是讓它晃 */
export function flame(g: Ctx, x: number, y: number, r: number, t: number, alpha = 1) {
  if (r <= 0) return;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(x, y);
  const lean = Math.sin(t) * r * 0.5;
  for (const [k, c] of [[1, '#ff7a1f'], [0.68, '#ffc02e'], [0.36, '#fff3b8']] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(-r * k, 0);
    g.bezierCurveTo(-r * k * 1.2, -r * k * 1.2, lean * k - r * 0.2, -r * k * 1.4, lean * k, -r * k * 2.6);
    g.bezierCurveTo(lean * k + r * 0.35, -r * k * 1.4, r * k * 1.2, -r * k * 1.1, r * k, 0);
    g.bezierCurveTo(r * k * 0.8, r * k * 0.8, -r * k * 0.8, r * k * 0.8, -r * k, 0);
    g.fill();
  }
  g.restore();
}

function sugar(g: Ctx, p: ItemPose) {
  const left = p.left ?? 1;
  g.fillStyle = 'rgba(46,18,52,.28)';
  oval(g, 6, 6, 23, 15);
  if (!p.bare) g.fill();
  // 藍色包裝紙
  g.save();
  g.rotate(-0.2);
  g.fillStyle = '#2d6db5';
  g.beginPath();
  g.moveTo(-23, -10);
  g.lineTo(-16, -15);
  g.lineTo(18, -14);
  g.lineTo(24, -8);
  g.lineTo(21, 12);
  g.lineTo(-19, 14);
  g.closePath();
  g.fill();
  g.fillStyle = '#4b8fd6';
  g.beginPath();
  g.moveTo(-23, -10);
  g.lineTo(-16, -15);
  g.lineTo(-13, 12);
  g.lineTo(-19, 14);
  g.closePath();
  g.fill();
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 1.2;
  g.strokeRect(-9, -11, 26, 21);
  g.restore();
  const cube = (x: number, y: number, s: number) => {
    g.fillStyle = '#c4cde0';
    g.beginPath();
    g.moveTo(x - s, y - s * 0.5);
    g.lineTo(x, y);
    g.lineTo(x, y + s);
    g.lineTo(x - s, y + s * 0.5);
    g.fill();
    g.fillStyle = '#9fabc6';
    g.beginPath();
    g.moveTo(x + s, y - s * 0.5);
    g.lineTo(x, y);
    g.lineTo(x, y + s);
    g.lineTo(x + s, y + s * 0.5);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - s, y - s * 0.5);
    g.lineTo(x, y - s);
    g.lineTo(x + s, y - s * 0.5);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(80,96,140,.4)';
    g.lineWidth = 0.8;
    g.stroke();
  };
  const spots: [number, number][] = [[-8, -2], [8, -2], [0, 4], [0, -7], [0, -15]];
  const n = left <= 0 ? 0 : Math.max(1, Math.ceil(left * (3 + p.level)));
  for (let i = 0; i < Math.min(n, spots.length); i++) cube(spots[i][0], spots[i][1], 8.6);
  if (n && left > 0.5) {
    const tw = (p.t * 0.8) % 1;
    g.fillStyle = `rgba(255,255,255,${Math.sin(tw * Math.PI)})`;
    star(g, -9 + 14 * noise(Math.floor(p.t * 0.8)), -14, 5 * Math.sin(tw * Math.PI));
  }
  if (p.level > 0) crown(g, 0, -34, p.level);
}

export function star(g: Ctx, x: number, y: number, r: number, points = 4, inner = 0.24, turn = 0) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * TAU + turn;
    const k = i % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.closePath();
  g.fill();
}

/** 薄荷綠的老式桌扇，頭朝著吹的方向 */
function fan(g: Ctx, p: ItemPose) {
  const a = p.angle ?? 0;
  const act = p.act ?? 0;
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  if (!p.bare) cast(g, 0, 2, 15, 26, 0.28);
  // 底座
  oval(g, 0, 3, 15, 11);
  g.fillStyle = '#3f7f73';
  g.fill();
  oval(g, 0, 0.5, 15, 11);
  g.fillStyle = '#8fd3c1';
  g.fill();
  oval(g, 0, 0.5, 10, 7);
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 1.2;
  g.stroke();
  for (const [i, c] of [[-1, '#f5f0df'], [0, '#e2453a'], [1, '#f5f0df']] as const) {
    g.fillStyle = c;
    oval(g, i * 5, 5.4, 1.7, 1.3);
    g.fill();
  }
  // 頭
  g.save();
  g.translate(dx * 5, dy * 5 - 21);
  g.fillStyle = '#5ea595';
  oval(g, -dx * 8, -dy * 6, 7.5);
  g.fill();
  g.rotate(a);
  const flat = 0.56;
  g.scale(flat, 1);
  oval(g, 0, 0, 20);
  g.fillStyle = 'rgba(230,250,244,.5)';
  g.fill();
  const spin = p.t * (act > 0 ? 34 : 7);
  g.fillStyle = act > 0 ? 'rgba(70,150,140,.55)' : '#58a899';
  for (let i = 0; i < 4; i++) {
    g.save();
    g.rotate(spin + (i / 4) * TAU);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(4, -9, 13, -12, 16, -5);
    g.bezierCurveTo(16, 1, 8, 3, 0, 0);
    g.fill();
    g.restore();
  }
  g.strokeStyle = 'rgba(38,92,84,.75)';
  g.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const b = (i / 16) * TAU;
    g.beginPath();
    g.moveTo(Math.cos(b) * 4, Math.sin(b) * 4);
    g.lineTo(Math.cos(b + 0.22) * 19.5, Math.sin(b + 0.22) * 19.5);
    g.stroke();
  }
  oval(g, 0, 0, 12.5);
  g.stroke();
  oval(g, 0, 0, 20);
  g.strokeStyle = '#3c8172';
  g.lineWidth = 4;
  g.stroke();
  g.strokeStyle = '#b8efe0';
  g.lineWidth = 2.2;
  g.stroke();
  oval(g, 0, 0, 5);
  g.fillStyle = '#e2453a';
  g.fill();
  oval(g, -1.4, -1.6, 1.8);
  g.fillStyle = 'rgba(255,255,255,.8)';
  g.fill();
  g.restore();
  if (p.level > 0) crown(g, 0, -50, p.level);
}

/** 加大過的插一支牙籤小旗，一眼看得出幾級 */
function crown(g: Ctx, x: number, y: number, level: number) {
  g.save();
  g.translate(x, y);
  g.fillStyle = '#c58a4e';
  g.fillRect(-0.8, -10, 1.6, 20);
  g.fillStyle = level > 1 ? '#ffc61a' : '#fff3dc';
  g.strokeStyle = 'rgba(60,20,30,.6)';
  g.lineWidth = 0.9;
  g.beginPath();
  g.moveTo(0.6, -10);
  g.lineTo(17, -8);
  g.lineTo(12, -4);
  g.lineTo(17, 0.5);
  g.lineTo(0.6, 0);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = '#d6322b';
  for (let i = 0; i <= level; i++) {
    oval(g, 3.6 + i * 3.4, -4.8, 1.15);
    g.fill();
  }
  g.restore();
}

/** 藍白拖。toe 朝上，原點在腳掌中間 */
export function drawSlipper(g: Ctx, x: number, y: number, size: number, angle = 0.5, shadow = 10) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size / 100, size / 100);
  const sole = () => {
    g.beginPath();
    g.moveTo(-4, -50);
    g.bezierCurveTo(24, -52, 30, -22, 22, 4);
    g.bezierCurveTo(18, 22, 24, 36, 12, 47);
    g.bezierCurveTo(4, 53, -12, 51, -16, 42);
    g.bezierCurveTo(-22, 26, -18, 14, -22, -6);
    g.bezierCurveTo(-28, -32, -20, -49, -4, -50);
    g.closePath();
  };
  if (shadow) {
    g.save();
    g.rotate(-angle);
    g.translate(shadow, shadow * 0.8);
    g.rotate(angle);
    sole();
    g.fillStyle = 'rgba(30,14,46,.34)';
    g.fill();
    g.restore();
  }
  g.save();
  g.translate(0, 4);
  sole();
  g.fillStyle = '#1d3f86';
  g.fill();
  g.restore();
  sole();
  g.fillStyle = '#f7f8fb';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(70,100,160,.3)';
  g.lineWidth = 1.4;
  for (let i = -50; i < 60; i += 6) {
    g.beginPath();
    g.moveTo(-32, i);
    g.quadraticCurveTo(0, i + 5, 34, i);
    g.stroke();
  }
  g.restore();
  // 藍色鞋面
  g.beginPath();
  g.moveTo(-27, -14);
  g.bezierCurveTo(-24, -34, 22, -38, 29, -20);
  g.bezierCurveTo(30, -10, 27, -2, 24, 4);
  g.bezierCurveTo(12, -8, -12, -6, -23, 8);
  g.bezierCurveTo(-27, 2, -28, -6, -27, -14);
  g.closePath();
  const strap = g.createLinearGradient(-26, -30, 26, 6);
  strap.addColorStop(0, '#4f86e0');
  strap.addColorStop(0.5, '#2a5cc0');
  strap.addColorStop(1, '#173c8c');
  g.fillStyle = strap;
  g.fill();
  g.fillStyle = 'rgba(255,255,255,.5)';
  g.beginPath();
  g.ellipse(-10, -24, 13, 3, -0.14, 0, TAU);
  g.fill();
  g.restore();
}
